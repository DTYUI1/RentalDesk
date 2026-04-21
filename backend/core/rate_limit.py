from fastapi import HTTPException, Request, status
from redis.asyncio import Redis

from core.config import settings


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    if request.client is None:
        return "unknown"
    return request.client.host


async def check_login_rate_limit(request: Request, redis: Redis) -> None:
    ip = _client_ip(request)
    key = f"ratelimit:login:{ip}"
    current = await redis.incr(key)
    if current == 1:
        await redis.expire(key, settings.LOGIN_RATE_LIMIT_WINDOW)
    if current > settings.LOGIN_RATE_LIMIT_ATTEMPTS:
        ttl = await redis.ttl(key)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Слишком много попыток. Повторите через {ttl} с.",
            headers={"Retry-After": str(max(ttl, 1))},
        )


async def clear_login_rate_limit(request: Request, redis: Redis) -> None:
    ip = _client_ip(request)
    await redis.delete(f"ratelimit:login:{ip}")
