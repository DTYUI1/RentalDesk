from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from models.client import Client
from models.employee import Employee
from models.equipment import Equipment
from models.order import Order
from schemas.order import OrderCreate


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

    async def create_order(self, data: OrderCreate, employee_id: int) -> Order:
        client = await self.db.get(Client, data.client_id)
        if client is None:
            raise ClientNotFound()

        async with self.db.begin():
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

            order = Order(
                employee_id=employee_id,
                client_id=data.client_id,
                equipment_id=data.equipment_id,
                rental_unit=data.rental_unit,
                rental_duration=data.rental_duration,
                price_snapshot=price,
                total_cost=total_cost,
                status="активен",
            )
            self.db.add(order)

            equipment.status = "сдана"

        await self.db.refresh(order)
        return order

    async def return_order(self, order_number: int) -> Order:
        async with self.db.begin():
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
