import os
import sys
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from loguru import logger

from api.v1 import api_router
from core.config import settings
from core.database import Base, engine
from core.redis_client import close_redis, init_redis


def _configure_logging() -> None:
    logger.remove()
    logger.add(
        sys.stdout,
        level=settings.LOG_LEVEL,
        serialize=False,
        enqueue=False,
        backtrace=False,
        diagnose=False,
    )


async def _init_models() -> None:
    # Для учебного MVP: автосоздание таблиц при первом запуске.
    # В production стоит использовать Alembic.
    from sqlalchemy import text

    from models import ActionLog, Client, Employee, Equipment, Order, Session  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # Идемпотентный апгрейд существующих БД: добавляем флаг и считаем
        # исторические заказы подтверждёнными (иначе их договоры станут непечатаемыми).
        await conn.execute(
            text(
                "ALTER TABLE orders "
                "ADD COLUMN IF NOT EXISTS is_saved_to_db BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        await conn.execute(
            text("UPDATE orders SET is_saved_to_db = TRUE WHERE is_saved_to_db = FALSE")
        )
        # Идемпотентный ключ заказа от фронта (офлайн-синхронизация).
        # Партикулярный UNIQUE индекс: NULL у исторических заказов не конфликтует
        # с обычным UNIQUE — потому фильтруем `WHERE client_order_id IS NOT NULL`.
        await conn.execute(
            text(
                "ALTER TABLE orders "
                "ADD COLUMN IF NOT EXISTS client_order_id UUID"
            )
        )
        await conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_client_order_id "
                "ON orders(client_order_id) WHERE client_order_id IS NOT NULL"
            )
        )


async def _seed_demo_data() -> None:
    from sqlalchemy import select
    from core.database import AsyncSessionLocal
    from core.security import hash_password
    from models.employee import Employee
    from models.equipment import Equipment

    async with AsyncSessionLocal() as session:
        result = await session.execute(select(Employee).limit(1))
        if result.scalar_one_or_none() is None:
            demo_password = os.getenv("DEMO_EMPLOYEE_PASSWORD", "admin123")
            session.add(
                Employee(
                    username="admin",
                    password_hash=hash_password(demo_password),
                    full_name="Администратор",
                    employee_code="EMP-001",
                    is_active=True,
                )
            )
            logger.info("Создан демо-сотрудник admin/{}", demo_password)

        result = await session.execute(select(Equipment).limit(1))
        if result.scalar_one_or_none() is None:
            demo_items = [
                ("Перфоратор Bosch GBH 2-26", "INV-0001", 500, 80),
                ("Шлифмашина Makita 9558", "INV-0002", 350, 60),
                ("Лестница стремянка 5 ст.", "INV-0003", 200, 40),
                ("Генератор Huter DY4000L", "INV-0004", 1200, 200),
            ]
            for name, inv, day, hour in demo_items:
                session.add(
                    Equipment(
                        name=name,
                        inventory_no=inv,
                        price_per_day=day,
                        price_per_hour=hour,
                        status="в наличии",
                    )
                )
            logger.info("Добавлены демо-единицы оборудования")

        await session.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    _configure_logging()
    await init_redis()
    await _init_models()
    await _seed_demo_data()
    logger.info("API startup complete, env={}", settings.ENVIRONMENT)
    yield
    await close_redis()
    await engine.dispose()
    logger.info("API shutdown complete")


app = FastAPI(
    title="Rental API",
    version="1.0.0",
    description="API учёта аренды оборудования",
    lifespan=lifespan,
    docs_url="/api/docs" if settings.ENVIRONMENT != "production" else None,
    redoc_url=None,
    openapi_url="/api/openapi.json" if settings.ENVIRONMENT != "production" else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if settings.ENVIRONMENT == "development" else [settings.BASE_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex
    request.state.request_id = rid
    try:
        response = await call_next(request)
    except Exception:
        logger.exception("unhandled_exception request_id={}", rid)
        return JSONResponse(
            status_code=500,
            content={"error": "internal_server_error", "request_id": rid},
        )
    response.headers["X-Request-ID"] = rid
    return response


app.include_router(api_router)


@app.get("/", include_in_schema=False)
async def root():
    return {"service": "rental-api", "version": "1.0.0"}
