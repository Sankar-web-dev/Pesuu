import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, conversations, feedback, notifications, progress, safety, sessions, users
from app.core.config import get_settings
from app.core.database import Base, engine
from app.core.exceptions import register_exception_handlers
from app.websocket import routes as ws_routes
from app.workers.scheduler import BackgroundCoordinator

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

settings = get_settings()
_run_inline_analysis = os.getenv("SPEAKMATE_EXTERNAL_WORKER", "0") != "1"
_coordinator = BackgroundCoordinator(run_analysis_inline=_run_inline_analysis)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    if os.getenv("SPEAKMATE_DISABLE_SCHEDULER", "0") != "1":
        _coordinator.start()
    yield
    if os.getenv("SPEAKMATE_DISABLE_SCHEDULER", "0") != "1":
        _coordinator.shutdown()


app = FastAPI(
    title="SpeakMate API",
    description="AI-Powered Real-Time English Communication Practice Backend",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(conversations.router)
app.include_router(sessions.router)
app.include_router(feedback.router)
app.include_router(progress.router)
app.include_router(notifications.router)
app.include_router(safety.router)
app.include_router(ws_routes.router)


@app.get("/health", tags=["System"])
def health_check():
    return {"status": "ok", "service": "speakmate-backend", "env": settings.APP_ENV}
