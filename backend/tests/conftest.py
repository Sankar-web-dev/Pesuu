import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated test environment BEFORE importing app modules
TEST_DIR = Path(__file__).parent / ".test_artifacts"
TEST_DIR.mkdir(parents=True, exist_ok=True)
TEST_DB = TEST_DIR / "test_speakmate.db"
TEST_REC_DIR = TEST_DIR / "recordings"
TEST_REC_DIR.mkdir(parents=True, exist_ok=True)

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["RECORDING_DIRECTORY"] = TEST_REC_DIR.as_posix()
os.environ["JWT_SECRET"] = "test-secret-key-at-least-32-characters-long"
os.environ["SPEAKMATE_DISABLE_SCHEDULER"] = "1"
os.environ["TURN_SERVER_URL"] = "turn:turn.example.com:3478"
os.environ["TURN_SHARED_SECRET"] = "super-secret-turn-key"
os.environ["ADMIN_API_KEY"] = "test-admin-key"

from app.core.config import get_settings  # noqa: E402
from app.core.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_database():
    get_settings.cache_clear()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def register_and_login(client: TestClient, idx: int) -> dict:
    payload = {
        "full_name": f"Learner {idx}",
        "username": f"learner_{idx}",
        "email": f"learner{idx}@example.com",
        "password": "Password123!",
        "confirm_password": "Password123!",
    }
    resp = client.post("/api/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()
