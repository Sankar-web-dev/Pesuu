"""Standalone Analysis Worker Entrypoint (for Docker Compose `analysis-worker` service or separate CLI)."""
import asyncio
import logging
import signal

from app.core.config import get_settings
from app.workers.analysis_worker import process_due_analysis_jobs, recover_interrupted_analysis_jobs

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("speakmate.worker")


async def main() -> None:
    settings = get_settings()
    semaphore = asyncio.Semaphore(settings.MAX_CONCURRENT_ANALYSIS_JOBS)
    recover_interrupted_analysis_jobs()
    stop_event = asyncio.Event()

    def handle_stop(*_args) -> None:
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, handle_stop)
        except Exception:
            pass

    logger.info("SpeakMate standalone analysis worker running (max_concurrency=%d)", settings.MAX_CONCURRENT_ANALYSIS_JOBS)
    while not stop_event.is_set():
        try:
            await process_due_analysis_jobs(semaphore)
        except Exception:
            logger.exception("Error in worker polling loop")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=3.0)
        except asyncio.TimeoutError:
            pass


if __name__ == "__main__":
    asyncio.run(main())
