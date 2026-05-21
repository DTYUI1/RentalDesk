from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.permissions import get_current_employee
from models.employee import Employee
from services.contract_service import ContractService
from services.order_service import OrderService

router = APIRouter(prefix="/orders", tags=["contract"])


@router.get("/{order_number}/contract", response_class=HTMLResponse)
async def get_contract(
    order_number: int,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    result = await OrderService(db).get_full(order_number)
    if result is None:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    order, client, equipment, employee = result
    if order.is_saved_to_db is False:
        raise HTTPException(
            status_code=409,
            detail="Договор ещё не загружен в базу. Подключитесь к сети и повторите попытку.",
        )
    html = ContractService().render(order, client, equipment, employee)
    return HTMLResponse(content=html, status_code=200)
