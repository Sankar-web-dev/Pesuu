import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone
from fractions import Fraction
from pathlib import Path
from typing import Any, Dict, Optional, Set

import av
import numpy as np
from aiortc import (
    MediaStreamTrack,
    RTCIceCandidate,
    RTCIceServer,
    RTCConfiguration,
    RTCPeerConnection,
    RTCSessionDescription,
)
from aiortc.contrib.media import MediaRelay
from aiortc.sdp import candidate_from_sdp
from sqlalchemy import select

from app.audio.recorder import SeparateWavRecorder
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import generate_ephemeral_turn_credentials
from app.models.entities import (
    AnalysisJob,
    AudioRecording,
    CallSession,
    ConversationRequest,
    FeedbackReport,
    RecordingConsent,
)
from app.websocket.manager import ws_manager

logger = logging.getLogger(__name__)


class PartnerAudioProxyTrack(MediaStreamTrack):
    """
    Outgoing audio track attached to a user's RTCPeerConnection.
    Forwards frames from the partner's relayed track when available,
    or emits comfort silence frames while waiting/reconnecting to avoid renegotiation.
    """

    kind = "audio"
    SAMPLE_RATE = 48000
    SAMPLES_PER_FRAME = 960  # 20ms at 48kHz

    def __init__(self) -> None:
        super().__init__()
        self._queue: asyncio.Queue[av.AudioFrame] = asyncio.Queue(maxsize=25)
        self._reader_task: Optional[asyncio.Task] = None
        self._pts = 0
        self._start_time: Optional[float] = None
        self._closed = False

    def set_source(self, track: MediaStreamTrack) -> None:
        if self._reader_task and not self._reader_task.done():
            self._reader_task.cancel()
        while not self._queue.empty():
            try:
                self._queue.get_nowait()
            except asyncio.QueueEmpty:
                break
        self._reader_task = asyncio.create_task(self._pump(track))

    async def _pump(self, track: MediaStreamTrack) -> None:
        try:
            while not self._closed:
                frame = await track.recv()
                if self._queue.full():
                    try:
                        self._queue.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                await self._queue.put(frame)
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    def _make_silence_frame(self) -> av.AudioFrame:
        samples = np.zeros((1, self.SAMPLES_PER_FRAME), dtype=np.int16)
        frame = av.AudioFrame.from_ndarray(samples, format="s16", layout="mono")
        frame.sample_rate = self.SAMPLE_RATE
        frame.pts = self._pts
        frame.time_base = Fraction(1, self.SAMPLE_RATE)
        self._pts += self.SAMPLES_PER_FRAME
        return frame

    async def recv(self) -> av.AudioFrame:
        if self._start_time is None:
            self._start_time = time.monotonic()

        try:
            frame = await asyncio.wait_for(self._queue.get(), timeout=0.025)
            # Keep PTS monotonically increasing for this outgoing track
            pts_step = getattr(frame, "samples", self.SAMPLES_PER_FRAME) or self.SAMPLES_PER_FRAME
            frame.pts = self._pts
            frame.time_base = Fraction(1, getattr(frame, "sample_rate", self.SAMPLE_RATE) or self.SAMPLE_RATE)
            self._pts += pts_step
            return frame
        except asyncio.TimeoutError:
            await asyncio.sleep(0.015)
            return self._make_silence_frame()

    def stop(self) -> None:
        self._closed = True
        if self._reader_task and not self._reader_task.done():
            self._reader_task.cancel()
        super().stop()


class SessionRoom:
    def __init__(
        self,
        session_id: str,
        participant_a_id: str,
        participant_b_id: str,
        max_duration_seconds: int,
    ) -> None:
        self.session_id = session_id
        self.participant_a_id = participant_a_id
        self.participant_b_id = participant_b_id
        self.max_duration_seconds = min(max_duration_seconds, 600)
        self.relay = MediaRelay()
        self.pcs: Dict[str, RTCPeerConnection] = {}
        self.recorders: Dict[str, SeparateWavRecorder] = {}
        self.proxies: Dict[str, PartnerAudioProxyTrack] = {}
        self.connected_users: Set[str] = set()
        self.started_at: Optional[datetime] = None
        self.timer_task: Optional[asyncio.Task] = None
        self.ended = False
        self._lock = asyncio.Lock()

    def partner_of(self, user_id: str) -> str:
        return self.participant_b_id if user_id == self.participant_a_id else self.participant_a_id

    def role_of(self, user_id: str) -> str:
        return "a" if user_id == self.participant_a_id else "b"

    def _build_rtc_config(self, user_id: str) -> RTCConfiguration:
        settings = get_settings()
        servers = [RTCIceServer(urls=[settings.STUN_SERVER_URL])]
        turn = generate_ephemeral_turn_credentials(user_id)
        if turn:
            servers.append(
                RTCIceServer(
                    urls=turn["urls"],
                    username=turn["username"],
                    credential=turn["credential"],
                )
            )
        return RTCConfiguration(iceServers=servers)

    async def handle_offer(self, user_id: str, sdp: str, sdp_type: str) -> Dict[str, str]:
        async with self._lock:
            if self.ended:
                raise RuntimeError("Call session has already ended.")

            # Close previous peer connection on reconnect
            old_pc = self.pcs.pop(user_id, None)
            if old_pc:
                await old_pc.close()

            pc = RTCPeerConnection(configuration=self._build_rtc_config(user_id))
            self.pcs[user_id] = pc

            # Reuse or create the proxy track carrying partner audio to this user
            if user_id not in self.proxies:
                self.proxies[user_id] = PartnerAudioProxyTrack()
            pc.addTrack(self.proxies[user_id])

            settings = get_settings()
            rec_path = (
                settings.recording_path
                / self.session_id
                / f"participant_{self.role_of(user_id)}.wav"
            )

            @pc.on("track")
            def on_track(track):
                if track.kind != "audio":
                    return
                logger.info("Receiving audio track from user %s in session %s", user_id, self.session_id)

                # Recorder gets its own relay subscription of THIS participant's mic only
                recorder = self.recorders.get(user_id)
                if recorder is None:
                    recorder = SeparateWavRecorder(rec_path)
                    self.recorders[user_id] = recorder
                recorder.start(self.relay.subscribe(track))

                # Partner proxy gets another relay subscription of THIS participant's mic
                partner_id = self.partner_of(user_id)
                if partner_id not in self.proxies:
                    self.proxies[partner_id] = PartnerAudioProxyTrack()
                self.proxies[partner_id].set_source(self.relay.subscribe(track))

            @pc.on("icecandidate")
            async def on_icecandidate(candidate):
                if candidate is not None:
                    await ws_manager.send_to_user(
                        user_id,
                        "ice_candidate",
                        {
                            "session_id": self.session_id,
                            "candidate": candidate.to_sdp() if hasattr(candidate, "to_sdp") else str(candidate),
                            "sdpMid": getattr(candidate, "sdpMid", "0"),
                            "sdpMLineIndex": getattr(candidate, "sdpMLineIndex", 0),
                        },
                    )

            @pc.on("connectionstatechange")
            async def on_connectionstatechange():
                state = pc.connectionState
                logger.info("PC state for user %s in %s: %s", user_id, self.session_id, state)
                await ws_manager.broadcast_to_users(
                    [self.participant_a_id, self.participant_b_id],
                    "call_status",
                    {
                        "session_id": self.session_id,
                        "user_id": user_id,
                        "connection_state": state,
                        "started_at": self.started_at.isoformat() if self.started_at else None,
                    },
                )
                if state == "connected":
                    self.connected_users.add(user_id)
                    if (
                        self.participant_a_id in self.connected_users
                        and self.participant_b_id in self.connected_users
                        and self.started_at is None
                        and not self.ended
                    ):
                        await self._start_call()
                elif state in ("disconnected", "failed", "closed"):
                    self.connected_users.discard(user_id)

            offer = RTCSessionDescription(sdp=sdp, type=sdp_type)
            await pc.setRemoteDescription(offer)
            answer = await pc.createAnswer()
            await pc.setLocalDescription(answer)

            return {
                "sdp": pc.localDescription.sdp,
                "type": pc.localDescription.type,
            }

    async def handle_ice_candidate(self, user_id: str, payload: Dict[str, Any]) -> None:
        pc = self.pcs.get(user_id)
        if not pc:
            return
        cand_str = payload.get("candidate")
        if not cand_str:
            return
        try:
            raw = cand_str.replace("candidate:", "", 1) if cand_str.startswith("candidate:") else cand_str
            cand: RTCIceCandidate = candidate_from_sdp(raw)
            cand.sdpMid = payload.get("sdpMid", "0")
            cand.sdpMLineIndex = payload.get("sdpMLineIndex", 0)
            await pc.addIceCandidate(cand)
        except Exception as exc:
            logger.debug("Ignoring malformed ICE candidate from %s: %s", user_id, exc)

    async def _start_call(self) -> None:
        now = datetime.now(timezone.utc)
        self.started_at = now
        ends_at = now + timedelta(seconds=self.max_duration_seconds)

        with SessionLocal() as db:
            session = db.get(CallSession, self.session_id)
            if session and session.started_at is None:
                session.started_at = now
                session.status = "IN_PROGRESS"
                conv = db.get(ConversationRequest, session.conversation_request_id)
                if conv:
                    conv.status = "IN_PROGRESS"
                db.commit()

        await ws_manager.broadcast_to_users(
            [self.participant_a_id, self.participant_b_id],
            "call_started",
            {
                "session_id": self.session_id,
                "started_at": now.isoformat(),
                "ends_at": ends_at.isoformat(),
                "max_duration_seconds": self.max_duration_seconds,
            },
        )
        self.timer_task = asyncio.create_task(self._run_call_timer())

    async def _run_call_timer(self) -> None:
        one_min_warned = False
        ten_sec_warned = False
        try:
            while not self.ended and self.started_at is not None:
                elapsed = (datetime.now(timezone.utc) - self.started_at).total_seconds()
                remaining = max(0, int(self.max_duration_seconds - elapsed))

                if remaining <= 60 and not one_min_warned and self.max_duration_seconds > 60:
                    one_min_warned = True
                    await ws_manager.broadcast_to_users(
                        [self.participant_a_id, self.participant_b_id],
                        "call_warning",
                        {
                            "session_id": self.session_id,
                            "level": "one_minute",
                            "remaining_seconds": remaining,
                            "message": "1 minute remaining in this practice session.",
                        },
                    )

                if remaining <= 10 and not ten_sec_warned:
                    ten_sec_warned = True
                    await ws_manager.broadcast_to_users(
                        [self.participant_a_id, self.participant_b_id],
                        "call_warning",
                        {
                            "session_id": self.session_id,
                            "level": "ten_seconds",
                            "remaining_seconds": remaining,
                            "message": "10 seconds remaining. Call will end automatically.",
                        },
                    )

                if elapsed >= self.max_duration_seconds:
                    await room_manager.end_session(
                        self.session_id, ended_by_id=None, reason="time_limit_reached"
                    )
                    break

                await asyncio.sleep(1.0)
        except asyncio.CancelledError:
            pass

    async def cleanup(self) -> Dict[str, tuple[Path, float]]:
        self.ended = True
        if self.timer_task and not self.timer_task.done():
            self.timer_task.cancel()

        recorded_files: Dict[str, tuple[Path, float]] = {}
        for uid, rec in list(self.recorders.items()):
            dur = await rec.stop()
            recorded_files[uid] = (rec.output_path, dur)

        for proxy in list(self.proxies.values()):
            try:
                proxy.stop()
            except Exception:
                pass
        self.proxies.clear()

        for pc in list(self.pcs.values()):
            try:
                await pc.close()
            except Exception:
                pass
        self.pcs.clear()
        self.connected_users.clear()
        return recorded_files


class WebRTCRoomManager:
    """Global coordinator of active aiortc call rooms and post-call handoff."""

    def __init__(self) -> None:
        self._rooms: Dict[str, SessionRoom] = {}
        self._lock = asyncio.Lock()

    async def get_or_create_room(
        self,
        session_id: str,
        participant_a_id: str,
        participant_b_id: str,
        max_duration_seconds: int,
    ) -> SessionRoom:
        async with self._lock:
            room = self._rooms.get(session_id)
            if room is None or room.ended:
                room = SessionRoom(
                    session_id=session_id,
                    participant_a_id=participant_a_id,
                    participant_b_id=participant_b_id,
                    max_duration_seconds=max_duration_seconds,
                )
                self._rooms[session_id] = room
            return room

    def get_room(self, session_id: str) -> Optional[SessionRoom]:
        return self._rooms.get(session_id)

    async def end_session(
        self,
        session_id: str,
        ended_by_id: Optional[str],
        reason: str = "user_ended",
    ) -> Optional[Dict[str, Any]]:
        async with self._lock:
            room = self._rooms.pop(session_id, None)

        recorded_files: Dict[str, tuple[Path, float]] = {}
        if room is not None:
            recorded_files = await room.cleanup()

        now = datetime.now(timezone.utc)
        settings = get_settings()
        expires_at = now + timedelta(hours=settings.RECORDING_RETENTION_HOURS)

        participant_ids: list[str] = []
        final_status = "COMPLETED"
        duration_seconds = 0

        with SessionLocal() as db:
            session = db.get(CallSession, session_id)
            if not session:
                return None

            participant_ids = [session.participant_a_id, session.participant_b_id]
            if session.status in {"COMPLETED", "ENDED_EARLY", "CANCELLED", "NO_SHOW", "FAILED"}:
                return {
                    "session_id": session.id,
                    "status": session.status,
                    "duration_seconds": session.duration_seconds,
                    "end_reason": session.end_reason,
                }

            if session.started_at:
                start_utc = (
                    session.started_at
                    if session.started_at.tzinfo
                    else session.started_at.replace(tzinfo=timezone.utc)
                )
                duration_seconds = max(0, int((now - start_utc).total_seconds()))
                duration_seconds = min(duration_seconds, settings.MAX_CALL_DURATION_SECONDS)
            else:
                duration_seconds = 0

            if reason == "consent_withdrawn":
                final_status = "ENDED_EARLY"
            elif reason == "time_limit_reached" or duration_seconds >= 60:
                final_status = "COMPLETED"
            else:
                final_status = "ENDED_EARLY"

            session.ended_at = now
            session.duration_seconds = duration_seconds
            session.ended_by_id = ended_by_id
            session.end_reason = reason
            session.status = final_status

            conv = db.get(ConversationRequest, session.conversation_request_id)
            if conv and conv.status not in {"COMPLETED", "ENDED_EARLY", "CANCELLED", "NO_SHOW"}:
                conv.status = final_status

            # Check if consent was withdrawn — if so, delete recordings and skip AI analysis
            withdrawn_consent = db.scalar(
                select(RecordingConsent).where(
                    RecordingConsent.session_id == session_id,
                    RecordingConsent.withdrawn_at.is_not(None),
                )
            )

            should_enqueue_analysis = withdrawn_consent is None and session.started_at is not None

            if not should_enqueue_analysis:
                # Immediately unlink any temporary recordings if consent withdrawn or call never connected
                for path, _ in recorded_files.values():
                    try:
                        if path.exists():
                            path.unlink()
                    except Exception:
                        pass
            else:
                for uid in participant_ids:
                    role = "a" if uid == session.participant_a_id else "b"
                    fallback_path = settings.recording_path / session_id / f"participant_{role}.wav"
                    rec_path, rec_dur = recorded_files.get(uid, (fallback_path, float(duration_seconds)))

                    existing_rec = db.scalar(
                        select(AudioRecording).where(
                            AudioRecording.session_id == session_id, AudioRecording.user_id == uid
                        )
                    )
                    if not existing_rec:
                        db.add(
                            AudioRecording(
                                session_id=session_id,
                                user_id=uid,
                                private_file_path=str(rec_path),
                                duration_seconds=rec_dur,
                                processing_status="QUEUED",
                                expires_at=expires_at,
                            )
                        )

                    existing_report = db.scalar(
                        select(FeedbackReport).where(
                            FeedbackReport.session_id == session_id, FeedbackReport.user_id == uid
                        )
                    )
                    if not existing_report:
                        db.add(
                            FeedbackReport(
                                session_id=session_id,
                                user_id=uid,
                                processing_status="PENDING",
                            )
                        )

                    existing_job = db.scalar(
                        select(AnalysisJob).where(
                            AnalysisJob.session_id == session_id, AnalysisJob.user_id == uid
                        )
                    )
                    if not existing_job:
                        db.add(
                            AnalysisJob(
                                session_id=session_id,
                                user_id=uid,
                                status="QUEUED",
                                stage="SAVING",
                                attempts=0,
                                next_attempt_at=now,
                            )
                        )

            db.commit()

        await ws_manager.broadcast_to_users(
            participant_ids,
            "call_ended",
            {
                "session_id": session_id,
                "status": final_status,
                "duration_seconds": duration_seconds,
                "ended_by_id": ended_by_id,
                "reason": reason,
                "analysis_queued": bool(should_enqueue_analysis),
            },
        )

        if should_enqueue_analysis:
            await ws_manager.broadcast_to_users(
                participant_ids,
                "analysis_started",
                {"session_id": session_id, "stage": "SAVING"},
            )

        return {
            "session_id": session_id,
            "status": final_status,
            "duration_seconds": duration_seconds,
            "end_reason": reason,
            "analysis_queued": bool(should_enqueue_analysis),
        }


room_manager = WebRTCRoomManager()
