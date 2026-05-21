from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.permissions import get_current_employee
from core.security import decrypt_field
from models.employee import Employee
from schemas.order import OrderCreate, OrderFull, OrderListItem, OrderResponse
from services.log_service import LogService
from services.order_service import OrderError, OrderService

router = APIRouter(prefix="/orders", tags=["orders"])

_STATUS_ALIAS = {
    "active": "активен",
    "returned": "возвращён",
}


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def create_order(
    data: OrderCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    service = OrderService(db)
    try:
        order, is_new = await service.create_order(
            data, employee_id=current_employee.id
        )
    except OrderError as exc:
        raise HTTPException(status_code=exc.http_status, detail=str(exc))
    except Exception as exc:
        logger.error(f"create_order failed: {exc}", employee_id=current_employee.id)
        raise HTTPException(status_code=500, detail="Внутренняя ошибка сервера")

    # Идемпотентный ретрай по client_order_id: заказ уже существовал,
    # оборудование не блокируем повторно, лог не дублируем.
    if not is_new:
        logger.info(
            "order_idempotent_replay",
            employee_id=current_employee.id,
            order_number=order.order_number,
            client_order_id=str(data.client_order_id),
        )
        return OrderResponse.model_validate(order)

    await LogService(db).record(
        employee_id=current_employee.id,
        action="create_order",
        entity_type="order",
        entity_id=order.order_number,
        details={
            "client_id": data.client_id,
            "equipment_id": data.equipment_id,
            "rental_unit": data.rental_unit,
            "rental_duration": data.rental_duration,
            "total_cost": float(order.total_cost),
            "new_status": order.status,
        },
        request_id=request.headers.get("x-request-id"),
    )
    logger.info(
        "order_created",
        employee_id=current_employee.id,
        order_number=order.order_number,
        total_cost=float(order.total_cost),
    )
    return OrderResponse.model_validate(order)


@router.post("/{order_number}/return", response_model=OrderResponse)
async def return_order(
    order_number: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    service = OrderService(db)
    try:
        order = await service.return_order(order_number)
    except OrderError as exc:
        raise HTTPException(status_code=exc.http_status, detail=str(exc))

    await LogService(db).record(
        employee_id=current_employee.id,
        action="return",
        entity_type="order",
        entity_id=order.order_number,
        details={
            "equipment_id": order.equipment_id,
            "old_status": "активен",
            "new_status": order.status,
        },
        request_id=request.headers.get("x-request-id"),
    )
    return OrderResponse.model_validate(order)


def _build_full(order, client, equipment, employee) -> OrderFull:
    return OrderFull(
        order_number=order.order_number,
        employee_id=order.employee_id,
        client_id=order.client_id,
        equipment_id=order.equipment_id,
        rental_unit=order.rental_unit,
        rental_duration=order.rental_duration,
        price_snapshot=order.price_snapshot,
        total_cost=order.total_cost,
        status=order.status,
        is_saved_to_db=order.is_saved_to_db,
        created_at=order.created_at,
        returned_at=order.returned_at,
        client_name=decrypt_field(client.full_name_enc),
        client_passport=decrypt_field(client.passport_no_enc),
        client_phone=decrypt_field(client.phone_enc),
        client_address=decrypt_field(client.address_enc),
        equipment_name=equipment.name,
        inventory_no=equipment.inventory_no,
        employee_name=employee.full_name or employee.username,
        employee_code=employee.employee_code,
    )


def _build_list_item(order, client, equipment, employee) -> OrderListItem:
    return OrderListItem(
        order_number=order.order_number,
        status=order.status,
        rental_unit=order.rental_unit,
        rental_duration=order.rental_duration,
        total_cost=order.total_cost,
        is_saved_to_db=order.is_saved_to_db,
        created_at=order.created_at,
        returned_at=order.returned_at,
        client_name=decrypt_field(client.full_name_enc),
        equipment_name=equipment.name,
        inventory_no=equipment.inventory_no,
        employee_name=employee.full_name or employee.username,
    )


@router.get("/{order_number}", response_model=OrderFull)
async def get_order(
    order_number: int,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    result = await OrderService(db).get_full(order_number)
    if result is None:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    order, client, equipment, employee = result
    return _build_full(order, client, equipment, employee)


@router.get("", response_model=list[OrderListItem])
async def list_orders(
    status_filter: Literal["active", "returned", "all"] | None = Query(
        default="active", alias="status"
    ),
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    status_value = None if status_filter in (None, "all") else _STATUS_ALIAS[status_filter]
    orders = await OrderService(db).list_orders(status=status_value)
    return [_build_list_item(order, client, equipment, employee) for order, client, equipment, employee in orders]
