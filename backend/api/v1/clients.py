from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.permissions import get_current_employee
from models.employee import Employee
from schemas.client import ClientCreate, ClientResponse
from services.client_service import ClientAlreadyExists, ClientService  # noqa: F401  # ClientAlreadyExists сохранён для совместимости импорта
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


@router.get("/recent", response_model=list[ClientResponse])
async def list_recent_clients(
    limit: int = Query(default=10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    clients = await ClientService(db).list_recent_by_orders(limit=limit)
    return [
        ClientResponse(
            id=client.id,
            passport_no=client.passport_no,
            full_name=client.full_name,
            phone=client.phone,
            address=client.address,
            created_at=client.created_at,
        )
        for client in clients
    ]


@router.post("", response_model=ClientResponse)
async def create_client(
    data: ClientCreate,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_employee: Employee = Depends(get_current_employee),
):
    """
    Upsert клиента по `passport_search_hash`.

    * Новый паспорт → 201 Created + action_log `client_create`.
    * Существующий паспорт → 200 OK + action_log `client_update`
      (нужно для офлайн-синхронизации: ФИО/телефон могли быть отредактированы
      на стойке во время недоступности сети).
    """
    service = ClientService(db)
    client, created = await service.upsert(data)

    if created:
        response.status_code = status.HTTP_201_CREATED
        await LogService(db).record(
            employee_id=current_employee.id,
            action="client_create",
            entity_type="client",
            entity_id=client.id,
            details={},
            request_id=request.headers.get("x-request-id"),
        )
    else:
        response.status_code = status.HTTP_200_OK
        await LogService(db).record(
            employee_id=current_employee.id,
            action="client_update",
            entity_type="client",
            entity_id=client.id,
            details={"reason": "offline_sync_or_repeat"},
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
