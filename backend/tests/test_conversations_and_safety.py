from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from tests.conftest import register_and_login


def _future_iso(minutes: int = 30) -> str:
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()


def test_conversation_lifecycle_overlap_self_accept_and_concurrency(client):
    u1 = register_and_login(client, 1)
    u2 = register_and_login(client, 2)
    u3 = register_and_login(client, 3)

    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}
    h3 = {"Authorization": f"Bearer {u3['access_token']}"}

    # Past schedule rejected
    past = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "Past Call",
            "topic": "General conversation",
            "preferred_level": "Beginner",
            "scheduled_at": (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat(),
            "duration_seconds": 600,
        },
    )
    assert past.status_code == 400

    # Valid creation
    sched_time = _future_iso(45)
    c1 = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "Interview Practice Session",
            "description": "Practise behavioural questions",
            "topic": "Interview preparation",
            "preferred_level": "Beginner",
            "scheduled_at": sched_time,
            "duration_seconds": 600,
        },
    )
    assert c1.status_code == 201
    conv_id = c1.json()["id"]

    # Self-acceptance prevented
    self_acc = client.post(f"/api/conversations/{conv_id}/accept", headers=h1)
    assert self_acc.status_code == 400

    # Concurrent acceptance attempts: exactly 1 succeeds, 1 gets 409
    def do_accept(headers):
        return client.post(f"/api/conversations/{conv_id}/accept", headers=headers).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(do_accept, [h2, h3]))
    assert sorted(results) == [200, 409]

    # Confirmed conversation removed from public explore list
    explore = client.get("/api/conversations", headers=h3)
    assert explore.status_code == 200
    assert all(item["id"] != conv_id for item in explore.json()["items"])

    # Overlapping schedule prevention for creator (u1)
    overlap = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "Overlapping Call",
            "topic": "Technology",
            "preferred_level": "Beginner",
            "scheduled_at": sched_time,
            "duration_seconds": 600,
        },
    )
    assert overlap.status_code == 409

    # Cancel conversation
    cancel = client.post(f"/api/conversations/{conv_id}/cancel", headers=h1)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "CANCELLED"


def test_blocking_and_reporting(client):
    u1 = register_and_login(client, 10)
    u2 = register_and_login(client, 11)
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    c = client.post(
        "/api/conversations",
        headers=h1,
        json={
            "title": "Open Topic",
            "topic": "Travel",
            "preferred_level": "Intermediate",
            "scheduled_at": _future_iso(60),
            "duration_seconds": 600,
        },
    )
    assert c.status_code == 201
    conv_id = c.json()["id"]

    # u2 blocks u1
    blk = client.post(f"/api/users/{u1['user']['id']}/block", headers=h2)
    assert blk.status_code == 201

    # Blocked user's requests hidden in explore and cannot be accepted
    explore = client.get("/api/conversations", headers=h2)
    assert all(item["id"] != conv_id for item in explore.json()["items"])
    assert client.post(f"/api/conversations/{conv_id}/accept", headers=h2).status_code == 403

    # Report user & admin review
    rep = client.post(
        "/api/reports",
        headers=h2,
        json={
            "reported_user_id": u1["user"]["id"],
            "reason": "Inappropriate language",
            "description": "Test report",
        },
    )
    assert rep.status_code == 201
    report_id = rep.json()["id"]

    admin_list = client.get("/api/admin/reports", headers={"X-Admin-Key": "test-admin-key"})
    assert admin_list.status_code == 200
    assert any(r["id"] == report_id for r in admin_list.json()["items"])
