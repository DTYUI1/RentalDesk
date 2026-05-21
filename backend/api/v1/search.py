from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.permissions import get_current_employee
from core.security import decrypt_field
from models.employee import Employee
from schemas.order import OrderFull
from services.order_service import OrderService

router = APIRouter(prefix="/orders", tags=["search"])


@router.get("/search", response_model=OrderFull)
async def search_order_by_number(
    q: str = Query(..., description="Номер заказа (с клавиатуры или сканера)", min_length=1, max_length=32),
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    cleaned = q.strip()
    try:
        order_number = int(cleaned)
    except ValueError:
        raise HTTPException(status_code=400, detail="Некорректный номер заказа")

    result = await OrderService(db).get_full(order_number)
    if result is None:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    order, client, equipment, employee = result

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
