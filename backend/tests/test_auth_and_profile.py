from tests.conftest import register_and_login


def test_register_login_refresh_and_logout(client):
    auth = register_and_login(client, 1)
    assert auth["user"]["email"] == "learner1@example.com"
    access_token = auth["access_token"]
    refresh_token = auth["refresh_token"]

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Dup",
            "username": "unique_user",
            "email": "learner1@example.com",
            "password": "Password123!",
            "confirm_password": "Password123!",
        },
    )
    assert dup.status_code == 409

    # Invalid credentials rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"email_or_username": "learner1@example.com", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    # Valid login
    ok_login = client.post(
        "/api/auth/login",
        json={"email_or_username": "learner_1", "password": "Password123!"},
    )
    assert ok_login.status_code == 200

    # Refresh token rotation
    ref = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
    assert ref.status_code == 200
    new_refresh = ref.json()["refresh_token"]
    assert new_refresh != refresh_token

    # Old refresh token must now be revoked
    reused = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
    assert reused.status_code == 401

    # Profile setup / update
    patch = client.patch(
        "/api/users/me",
        headers={"Authorization": f"Bearer {access_token}"},
        json={
            "proficiency_level": "Intermediate",
            "communication_goals": ["Improve fluency", "Interview preparation"],
            "preferred_topics": ["Technology"],
            "timezone": "Asia/Kolkata",
        },
    )
    assert patch.status_code == 200
    assert patch.json()["profile_completed"] is True

    # Data export
    exp = client.get("/api/users/me/export", headers={"Authorization": f"Bearer {access_token}"})
    assert exp.status_code == 200
    assert exp.json()["user"]["username"] == "learner_1"

    # Logout revokes refresh token
    out = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"refresh_token": new_refresh},
    )
    assert out.status_code == 204
    assert client.post("/api/auth/refresh", json={"refresh_token": new_refresh}).status_code == 401

    # Delete account
    del_resp = client.delete("/api/users/me", headers={"Authorization": f"Bearer {access_token}"})
    assert del_resp.status_code == 204
    assert (
        client.post(
            "/api/auth/login",
            json={"email_or_username": "learner1@example.com", "password": "Password123!"},
        ).status_code
        == 401
    )
