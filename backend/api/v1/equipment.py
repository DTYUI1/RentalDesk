from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.permissions import get_current_employee
from models.employee import Employee
from schemas.equipment import EquipmentCreate, EquipmentResponse, EquipmentStatusUpdate
from services.equipment_service import EquipmentService
from services.log_service import LogService

router = APIRouter(prefix="/equipment", tags=["equipment"])

_STATUS_ALIAS = {
    "available": "в наличии",
    "rented": "сдана",
    "repair": "на ремонте",
    "disposed": "списана",
}


@router.get("", response_model=list[EquipmentResponse])
async def list_equipment(
    status_filter: Literal["available", "rented", "repair", "disposed", "all"] | None = Query(
        default=None, alias="status"
    ),
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    if status_filter in (None, "all"):
        items = await EquipmentService(db).list()
    else:
        items = await EquipmentService(db).list(status=_STATUS_ALIAS[status_filter])
    return [EquipmentResponse.model_validate(item) for item in items]


@router.get("/{equipment_id}", response_model=EquipmentResponse)
async def get_equipment(
    equipment_id: int,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    item = await EquipmentService(db).get(equipment_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Оборудование не найдено")
    return EquipmentResponse.model_validate(item)


@router.post("", response_model=EquipmentResponse, status_code=status.HTTP_201_CREATED)
async def create_equipment(
    data: EquipmentCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    try:
        item = await EquipmentService(db).create(data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    await LogService(db).record(
        employee_id=current_employee.id,
        action="equipment_create",
        entity_type="equipment",
        entity_id=item.id,
        details={"inventory_no": item.inventory_no},
        request_id=request.headers.get("x-request-id"),
    )
    return EquipmentResponse.model_validate(item)


@router.patch("/{equipment_id}/status", response_model=EquipmentResponse)
async def patch_equipment_status(
    equipment_id: int,
    data: EquipmentStatusUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    try:
        item = await EquipmentService(db).set_status(equipment_id, data.status)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    await LogService(db).record(
        employee_id=current_employee.id,
        action="equipment_status_change",
        entity_type="equipment",
        entity_id=item.id,
        details={"status": item.status},
        request_id=request.headers.get("x-request-id"),
    )
    return EquipmentResponse.model_validate(item)
