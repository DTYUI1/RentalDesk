from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from loguru import logger
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.permissions import get_current_employee
from core.rate_limit import check_login_rate_limit, clear_login_rate_limit
from core.redis_client import get_redis
from core.security import verify_password
from core.sessions import create_session, revoke_session
from models.employee import Employee
from schemas.auth import EmployeeResponse, LoginRequest
from services.log_service import LogService

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/login", response_model=EmployeeResponse)
async def login(
    credentials: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
):
    await check_login_rate_limit(request, redis)

    result = await db.execute(
        select(Employee).where(Employee.username == credentials.username)
    )
    employee = result.scalar_one_or_none()

    if employee is None or not employee.is_active or not verify_password(
        credentials.password, employee.password_hash
    ):
        await LogService(db).record(
            employee_id=employee.id if employee else None,
            action="login_failed",
            details={"username": credentials.username},
            ip_address=_client_ip(request),
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный логин или пароль",
        )

    ip = _client_ip(request)
    user_agent = request.headers.get("user-agent", "")[:512]
    session_id, expires_at = await create_session(
        db, redis, employee.id, ip_address=ip, user_agent=user_agent
    )

    await clear_login_rate_limit(request, redis)
    await LogService(db).record(
        employee_id=employee.id,
        action="login",
        details={"username": employee.username},
        ip_address=ip,
        request_id=request.headers.get("x-request-id"),
    )

    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=session_id,
        httponly=settings.SESSION_COOKIE_HTTPONLY,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.SESSION_TTL_HOURS * 3600,
        path="/",
    )
    logger.info(
        "employee_login",
        employee_id=employee.id,
        employee_code=employee.employee_code,
    )
    return EmployeeResponse(
        id=employee.id,
        username=employee.username,
        full_name=employee.full_name,
        employee_code=employee.employee_code,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    session_id: str | None = Cookie(default=None, alias=settings.SESSION_COOKIE_NAME),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_employee: Employee = Depends(get_current_employee),
):
    if session_id:
        await revoke_session(db, redis, session_id)
    await LogService(db).record(
        employee_id=current_employee.id,
        action="logout",
        ip_address=_client_ip(request),
        request_id=request.headers.get("x-request-id"),
    )
    response.delete_cookie(
        key=settings.SESSION_COOKIE_NAME,
        path="/",
        httponly=settings.SESSION_COOKIE_HTTPONLY,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=EmployeeResponse)
async def me(current_employee: Employee = Depends(get_current_employee)):
    return EmployeeResponse(
        id=current_employee.id,
        username=current_employee.username,
        full_name=current_employee.full_name,
        employee_code=current_employee.employee_code,
    )
