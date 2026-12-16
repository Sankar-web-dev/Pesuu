import asyncio
import wave
from datetime import datetime, timedelta, timezone
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from starlette.websockets import WebSocketDisconnect

from app.audio.recorder import SeparateWavRecorder
from app.core.database import SessionLocal
from app.models.entities import CallSession, ConversationRequest
from app.workers.scheduler import cleanup_expired_recordings, run_reminder_and_noshow_checks
from tests.conftest import TEST_REC_DIR, register_and_login


def test_consent_ice_config_end_call_and_websocket_auth(client):
    u1 = register_and_login(client, 20)
    u2 = register_and_login(client, 21)
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    # Schedule 2 minutes from now (within 10-minute join window)
    c = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "Live Voice Test",
            "topic": "Self-introduction",
            "preferred_level": "Beginner",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(minutes=2)).isoformat(),
            "duration_seconds": 600,
        },
    )
    assert c.status_code == 201
    conv_id = c.json()["id"]

    acc = client.post(f"/api/conversations/{conv_id}/accept", headers=h2)
    assert acc.status_code == 200
    session_id = acc.json()["session_id"]

    # Join waiting room
    j1 = client.post(f"/api/conversations/{conv_id}/join", headers=h1)
    j2 = client.post(f"/api/conversations/{conv_id}/join", headers=h2)
    assert j1.status_code == 200
    assert j2.json()["both_joined"] is True

    # ICE config provides ephemeral TURN credentials (not raw secret)
    ice = client.get(f"/api/sessions/{session_id}/ice-config", headers=h1)
    assert ice.status_code == 200
    turn_entry = [s for s in ice.json()["ice_servers"] if s.get("username")]
    assert len(turn_entry) == 1
    assert turn_entry[0]["credential"] != "super-secret-turn-key"

    # Both submit recording consent
    c1 = client.post(f"/api/sessions/{session_id}/consent", headers=h1, json={"accepted": True})
    c2 = client.post(f"/api/sessions/{session_id}/consent", headers=h2, json={"accepted": True})
    assert c1.json()["both_consented"] is False
    assert c2.json()["both_consented"] is True

    # WebSocket rejects invalid token
    try:
        with client.websocket_connect("/ws?token=invalid-jwt"):
            assert False, "Should have rejected invalid WS token"
    except WebSocketDisconnect:
        pass

    # WebSocket accepts valid token and responds to ping
    with client.websocket_connect(f"/ws?token={u1['access_token']}") as ws:
        ws.send_json({"event": "ping", "data": {}})
        assert ws.receive_json()["event"] == "pong"
        ws.send_json({"event": "join_room", "data": {"session_id": session_id}})
        status_msg = ws.receive_json()
        assert status_msg["event"] == "call_status"

    # Withdraw consent ends waiting session
    wd = client.post(f"/api/sessions/{session_id}/withdraw-consent", headers=h2)
    assert wd.status_code == 200
    assert wd.json()["withdrawn"] is True
    assert wd.json()["session_status"] == "ENDED_EARLY"


def test_noshow_grace_period_and_cleanup(client):
    u1 = register_and_login(client, 30)
    u2 = register_and_login(client, 31)
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    c = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "No Show Check",
            "topic": "Hobbies",
            "preferred_level": "Beginner",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(minutes=2)).isoformat(),
            "duration_seconds": 600,
        },
    )
    conv_id = c.json()["id"]
    session_id = client.post(f"/api/conversations/{conv_id}/accept", headers=h2).json()["session_id"]

    # Backdate scheduled_at beyond grace period
    with SessionLocal() as db:
        conv = db.get(ConversationRequest, conv_id)
        conv.scheduled_at = datetime.now(timezone.utc) - timedelta(minutes=15)
        db.commit()

    run_reminder_and_noshow_checks()

    with SessionLocal() as db:
        conv = db.get(ConversationRequest, conv_id)
        sess = db.get(CallSession, session_id)
        assert conv.status == "NO_SHOW"
        assert sess.status == "NO_SHOW"

    assert cleanup_expired_recordings() == 0


def test_separate_wav_recorder_creates_isolated_wav():
    class DummyTrack:
        def __init__(self):
            self.count = 0

        async def recv(self):
            if self.count >= 5:
                raise EOFError("done")
            self.count += 1
            samples = (np.sin(np.linspace(0, 20, 960)) * 8000).astype(np.int16).reshape(1, -1)
            frame = av.AudioFrame.from_ndarray(samples, format="s16", layout="mono")
            frame.sample_rate = 48000
            frame.pts = self.count * 960
            frame.time_base = Fraction(1, 48000)
            return frame

    async def run_rec():
        out_path = TEST_REC_DIR / "unit_sess" / "participant_a.wav"
        rec = SeparateWavRecorder(out_path)
        rec.start(DummyTrack())
        await asyncio.sleep(0.15)
        dur = await rec.stop()
        assert out_path.exists()
        assert dur > 0
        with wave.open(str(out_path), "rb") as wf:
            assert wf.getnchannels() == 1
            assert wf.getframerate() == 16000
            assert wf.getnframes() > 0

    asyncio.run(run_rec())
