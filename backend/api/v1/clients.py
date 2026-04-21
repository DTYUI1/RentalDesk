from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.permissions import get_current_employee
from models.employee import Employee
from schemas.client import ClientCreate, ClientResponse
from services.client_service import ClientAlreadyExists, ClientService
from services.log_service import LogService

router = APIRouter(prefix="/clients", tags=["clients"])


@router.get("", response_model=ClientResponse)
async def find_client_by_passport(
    passport: str = Query(..., min_length=4, max_length=32),
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    client = await ClientService(db).find_by_passport(passport)
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Клиент не найден",
        )
    return ClientResponse(
        id=client.id,
        passport_no=client.passport_no,
        full_name=client.full_name,
        phone=client.phone,
        address=client.address,
        created_at=client.created_at,
    )


@router.post("", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
async def create_client(
    data: ClientCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    service = ClientService(db)
    try:
        client = await service.create(data)
    except ClientAlreadyExists as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": "client_exists", "client_id": exc.client_id},
        )

    await LogService(db).record(
        employee_id=current_employee.id,
        action="client_create",
        entity_type="client",
        entity_id=client.id,
        details={},
        request_id=request.headers.get("x-request-id"),
    )

    return ClientResponse(
        id=client.id,
        passport_no=client.passport_no,
        full_name=client.full_name,
        phone=client.phone,
        address=client.address,
        created_at=client.created_at,
    )
