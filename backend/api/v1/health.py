from fastapi import APIRouter, Depends
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.redis_client import get_redis

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
async def health_check(
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
):
    pg_ok = "ok"
    redis_ok = "ok"
    try:
        await db.execute(text("SELECT 1"))
    except Exception as exc:
        pg_ok = f"fail: {exc}"
    try:
        await redis.ping()
    except Exception as exc:
        redis_ok = f"fail: {exc}"
    return {
        "status": "ok" if pg_ok == "ok" and redis_ok == "ok" else "degraded",
        "postgres": pg_ok,
        "redis": redis_ok,
    }
