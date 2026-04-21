from datetime import datetime, timedelta, timezone

from redis.asyncio import Redis
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.security import generate_session_id
from models.session import Session as SessionModel


def _redis_key(session_id: str) -> str:
    return f"session:{session_id}"


async def create_session(
    db: AsyncSession,
    redis: Redis,
    employee_id: int,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> tuple[str, datetime]:
    session_id = generate_session_id()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.SESSION_TTL_HOURS)

    db.add(
        SessionModel(
            id=session_id,
            employee_id=employee_id,
            ip_address=ip_address,
            user_agent=user_agent,
            expires_at=expires_at,
        )
    )
    await db.commit()

    await redis.setex(_redis_key(session_id), settings.REDIS_TTL_SESSION, str(employee_id))
    return session_id, expires_at


async def validate_session(
    db: AsyncSession,
    redis: Redis,
    session_id: str,
) -> int | None:
    employee_id = await redis.get(_redis_key(session_id))
    if employee_id:
        return int(employee_id)

    result = await db.execute(
        select(SessionModel).where(SessionModel.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        return None
    if session.revoked_at is not None:
        return None
    if session.expires_at < datetime.now(timezone.utc):
        return None

    ttl = int((session.expires_at - datetime.now(timezone.utc)).total_seconds())
    if ttl > 0:
        await redis.setex(_redis_key(session_id), ttl, str(session.employee_id))
    return session.employee_id


async def revoke_session(
    db: AsyncSession,
    redis: Redis,
    session_id: str,
) -> None:
    await redis.delete(_redis_key(session_id))
    await db.execute(delete(SessionModel).where(SessionModel.id == session_id))
    await db.commit()
