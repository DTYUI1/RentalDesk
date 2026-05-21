from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from models.client import Client
from models.employee import Employee
from models.equipment import Equipment
from models.order import Order
from schemas.order import OrderCreate

ORDER_NUMBER_LOCK_KEY = 420001


class OrderError(Exception):
    """Базовая ошибка, приводимая к 400/409."""

    http_status: int = 400


class EquipmentUnavailable(OrderError):
    http_status = 409

    def __init__(self) -> None:
        super().__init__("Оборудование уже сдано в аренду")


class OrderNotFound(OrderError):
    http_status = 404

    def __init__(self) -> None:
        super().__init__("Заказ не найден")


class OrderAlreadyClosed(OrderError):
    http_status = 409

    def __init__(self) -> None:
        super().__init__("Заказ уже завершён или возвращён")


class ClientNotFound(OrderError):
    http_status = 404

    def __init__(self) -> None:
        super().__init__("Клиент не найден")


class OrderService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def _allocate_order_number(self) -> int:
        # Existing databases may have `order_number` without a server-side default.
        # Use a transaction-scoped advisory lock so parallel requests cannot pick the same number.
        await self.db.execute(
            text("SELECT pg_advisory_xact_lock(:lock_key)"),
            {"lock_key": ORDER_NUMBER_LOCK_KEY},
        )
        next_number = await self.db.scalar(
            select(func.coalesce(func.max(Order.order_number), 0) + 1)
        )
        return int(next_number or 1)

    async def create_order(
        self, data: OrderCreate, employee_id: int
    ) -> tuple[Order, bool]:
        """
        Создать заказ или вернуть уже существующий (идемпотентный ретрай).

        Возвращает (order, is_new):
          * is_new=True  — заказ только что создан, оборудование переведено в «сдана».
          * is_new=False — найден заказ с тем же `client_order_id`,
            оборудование НЕ трогали, action_log писать НЕ нужно.
        """
        # 1) Идемпотентность по client_order_id — самый первый чек, до любых
        # блокировок оборудования и инкремента order_number.
        if data.client_order_id is not None:
            existing_result = await self.db.execute(
                select(Order).where(Order.client_order_id == data.client_order_id)
            )
            existing_order = existing_result.scalar_one_or_none()
            if existing_order is not None:
                return existing_order, False

        try:
            client = await self.db.get(Client, data.client_id)
            if client is None:
                raise ClientNotFound()

            equipment_result = await self.db.execute(
                select(Equipment)
                .where(Equipment.id == data.equipment_id)
                .with_for_update()
            )
            equipment = equipment_result.scalar_one_or_none()
            if equipment is None:
                raise OrderError("Оборудование не найдено")
            if equipment.status != "в наличии":
                raise EquipmentUnavailable()

            price = (
                equipment.price_per_day
                if data.rental_unit == "day"
                else equipment.price_per_hour
            )
            total_cost: Decimal = Decimal(data.rental_duration) * price
            order_number = await self._allocate_order_number()

            order = Order(
                order_number=order_number,
                employee_id=employee_id,
                client_id=data.client_id,
                equipment_id=data.equipment_id,
                rental_unit=data.rental_unit,
                rental_duration=data.rental_duration,
                price_snapshot=price,
                total_cost=total_cost,
                status="активен",
                # Флаг ставит сервер до commit: при rollback он откатится вместе с заказом.
                is_saved_to_db=True,
                client_order_id=data.client_order_id,
            )
            self.db.add(order)

            equipment.status = "сдана"
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

        await self.db.refresh(order)
        return order, True

    async def return_order(self, order_number: int) -> Order:
        try:
            result = await self.db.execute(
                select(Order)
                .where(Order.order_number == order_number)
                .with_for_update()
            )
            order = result.scalar_one_or_none()
            if order is None:
                raise OrderNotFound()
            if order.status != "активен":
                raise OrderAlreadyClosed()

            order.status = "возвращён"
            order.returned_at = datetime.now(timezone.utc)

            equipment = await self.db.get(Equipment, order.equipment_id)
            if equipment is not None and equipment.status != "списана":
                equipment.status = "в наличии"
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

        await self.db.refresh(order)
        return order

    async def get_full(self, order_number: int) -> tuple[Order, Client, Equipment, Employee] | None:
        result = await self.db.execute(
            select(Order)
            .where(Order.order_number == order_number)
            .options(
                selectinload(Order.client),
                selectinload(Order.equipment),
                selectinload(Order.employee),
            )
        )
        order = result.scalar_one_or_none()
        if order is None:
            return None
        return order, order.client, order.equipment, order.employee

    async def list_orders(
        self, status: str | None = None
    ) -> list[tuple[Order, Client, Equipment, Employee]]:
        query = (
            select(Order)
            .options(
                selectinload(Order.client),
                selectinload(Order.equipment),
                selectinload(Order.employee),
            )
            .order_by(Order.created_at.desc(), Order.order_number.desc())
        )
        if status is not None:
            query = query.where(Order.status == status)

        result = await self.db.execute(query)
        orders = result.scalars().all()
        return [(order, order.client, order.equipment, order.employee) for order in orders]
