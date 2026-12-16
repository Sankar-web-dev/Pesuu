"""
Optional development seed helper for local manual testing.
Run: python -m app.utils.seed_dev
Never imported or invoked in production startup.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models.entities import ConversationRequest, User


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        for idx, (name, uname, email, lvl) in enumerate(
            [
                ("Aarav Patel", "aarav_dev", "aarav@example.com", "Intermediate"),
                ("Maya Lin", "maya_dev", "maya@example.com", "Beginner"),
            ],
            start=1,
        ):
            existing = db.scalar(select(User).where(User.email == email))
            if not existing:
                user = User(
                    full_name=name,
                    username=uname,
                    email=email,
                    password_hash=hash_password("SpeakMate123!"),
                    avatar_url=f"avatar_{idx}",
                    proficiency_level=lvl,
                    communication_goals='["Improve fluency", "Interview preparation"]',
                    preferred_topics='["Interview preparation", "Technology"]',
                    timezone="UTC",
                )
                db.add(user)
                db.flush()
                if idx == 1:
                    db.add(
                        ConversationRequest(
                            creator_id=user.id,
                            title="Let's practise interview communication",
                            description="Friendly 10-minute mock interview warm-up.",
                            topic="Interview preparation",
                            preferred_level="Beginner",
                            scheduled_at=datetime.now(timezone.utc) + timedelta(minutes=25),
                            duration_seconds=600,
                            status="OPEN",
                        )
                    )
        db.commit()
    print("Development seed users created (aarav@example.com / maya@example.com, password: SpeakMate123!).")


if __name__ == "__main__":
    seed()
