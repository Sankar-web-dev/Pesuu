import asyncio
import logging
import wave
from pathlib import Path
from typing import Optional

import av

logger = logging.getLogger(__name__)


class SeparateWavRecorder:
    """
    Records a single participant's incoming aiortc audio track into an isolated
    16 kHz mono 16-bit PCM WAV file for Faster Whisper and Librosa analysis.
    """

    TARGET_SAMPLE_RATE = 16000
    TARGET_CHANNELS = 1

    def __init__(self, output_path: Path):
        self.output_path = output_path
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
        self._resampler = av.AudioResampler(
            format="s16",
            layout="mono",
            rate=self.TARGET_SAMPLE_RATE,
        )
        self._wav: Optional[wave.Wave_write] = None
        self._task: Optional[asyncio.Task] = None
        self._running = False
        self._frames_written = 0

    @property
    def duration_seconds(self) -> float:
        return round(self._frames_written / float(self.TARGET_SAMPLE_RATE), 2)

    def _ensure_wav_open(self) -> wave.Wave_write:
        if self._wav is None:
            mode = "wb"
            # If file already exists from before a reconnect, append new PCM frames cleanly
            # by rewriting or keeping existing header? Simplest safe approach: write segment
            # or preserve existing frames if non-empty.
            existing_pcm = b""
            if self.output_path.exists() and self.output_path.stat().st_size > 44:
                try:
                    with wave.open(str(self.output_path), "rb") as prev:
                        existing_pcm = prev.readframes(prev.getnframes())
                except Exception:
                    existing_pcm = b""
            wav_file = wave.open(str(self.output_path), mode)
            wav_file.setnchannels(self.TARGET_CHANNELS)
            wav_file.setsampwidth(2)  # 16-bit PCM
            wav_file.setframerate(self.TARGET_SAMPLE_RATE)
            if existing_pcm:
                wav_file.writeframes(existing_pcm)
                self._frames_written = len(existing_pcm) // 2
            self._wav = wav_file
        return self._wav

    def start(self, track) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
        self._running = True
        self._task = asyncio.create_task(self._consume_track(track))

    async def _consume_track(self, track) -> None:
        wav_file = self._ensure_wav_open()
        try:
            while self._running:
                try:
                    frame = await track.recv()
                except Exception:
                    break
                resampled_frames = self._resampler.resample(frame)
                if not isinstance(resampled_frames, list):
                    resampled_frames = [resampled_frames]
                for rf in resampled_frames:
                    pcm_bytes = bytes(rf.planes[0])
                    if pcm_bytes:
                        wav_file.writeframes(pcm_bytes)
                        self._frames_written += len(pcm_bytes) // 2
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("Audio recorder stopped for %s: %s", self.output_path.name, exc)

    async def stop(self) -> float:
        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        if self._wav is not None:
            try:
                self._wav.close()
            except Exception:
                pass
            self._wav = None
        return self.duration_seconds
