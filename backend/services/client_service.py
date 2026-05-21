from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from core.security import decrypt_field, encrypt_field, make_search_hash
from models.client import Client
from models.order import Order
from schemas.client import ClientCreate


@dataclass
class ClientView:
    id: int
    passport_no: str
    full_name: str
    phone: str
    address: str
    created_at: object


class ClientAlreadyExists(Exception):
    def __init__(self, client_id: int):
        super().__init__("Клиент с таким паспортом уже существует")
        self.client_id = client_id


class ClientService:
    def __init__(self, db: AsyncSession):
        self.db = db

    def _to_view(self, client: Client) -> ClientView:
        return ClientView(
            id=client.id,
            passport_no=decrypt_field(client.passport_no_enc),
            full_name=decrypt_field(client.full_name_enc),
            phone=decrypt_field(client.phone_enc),
            address=decrypt_field(client.address_enc),
            created_at=client.created_at,
        )

    async def find_by_passport(self, passport_no: str) -> ClientView | None:
        search_hash = make_search_hash(passport_no)
        result = await self.db.execute(
            select(Client).where(Client.passport_search_hash == search_hash)
        )
        client = result.scalar_one_or_none()
        if client is None:
            return None
        return self._to_view(client)

    async def get_by_id(self, client_id: int) -> ClientView | None:
        client = await self.db.get(Client, client_id)
        if client is None:
            return None
        return self._to_view(client)

    async def list_recent_by_orders(self, limit: int = 10) -> list[ClientView]:
        # Топ N клиентов по самому свежему заказу: для офлайн-кэша кассы.
        # JOIN (не LEFT JOIN) — клиенты без заказов сюда не попадают.
        result = await self.db.execute(
            select(Client)
            .join(Order, Order.client_id == Client.id)
            .group_by(Client.id)
            .order_by(func.max(Order.created_at).desc())
            .limit(limit)
        )
        clients = result.scalars().all()
        return [self._to_view(client) for client in clients]

    async def upsert(self, data: ClientCreate) -> tuple[ClientView, bool]:
        """
        Идемпотентное создание/обновление клиента по `passport_search_hash`.

        Возвращает (ClientView, created):
          * created=True  — был создан новый клиент;
          * created=False — найден существующий, обновлены ФИО/телефон/адрес.

        Паспорт и его search_hash остаются неизменными.
        """
        search_hash = make_search_hash(data.passport_no)

        # 1) Попробовать найти существующего клиента.
        existing_result = await self.db.execute(
            select(Client).where(Client.passport_search_hash == search_hash)
        )
        existing = existing_result.scalar_one_or_none()
        if existing is not None:
            # Обновляем только редактируемые поля. Паспорт неизменен.
            existing.full_name_enc = encrypt_field(data.full_name)
            existing.phone_enc = encrypt_field(data.phone or "")
            existing.address_enc = encrypt_field(data.address or "")
            await self.db.commit()
            await self.db.refresh(existing)
            return self._to_view(existing), False

        # 2) Иначе создаём.
        client = Client(
            passport_search_hash=search_hash,
            passport_no_enc=encrypt_field(data.passport_no),
            full_name_enc=encrypt_field(data.full_name),
            phone_enc=encrypt_field(data.phone or ""),
            address_enc=encrypt_field(data.address or ""),
        )
        self.db.add(client)
        try:
            await self.db.commit()
        except IntegrityError:
            # Гонка: другой запрос успел вставить клиента между select и commit.
            # Делаем апдейт и возвращаем как existing.
            await self.db.rollback()
            retry_result = await self.db.execute(
                select(Client).where(Client.passport_search_hash == search_hash)
            )
            existing = retry_result.scalar_one_or_none()
            if existing is None:
                # Маловероятно: ошибка целостности по другой причине.
                raise
            existing.full_name_enc = encrypt_field(data.full_name)
            existing.phone_enc = encrypt_field(data.phone or "")
            existing.address_enc = encrypt_field(data.address or "")
            await self.db.commit()
            await self.db.refresh(existing)
            return self._to_view(existing), False

        await self.db.refresh(client)
        return self._to_view(client), True

    async def create(self, data: ClientCreate) -> ClientView:
        """
        Тонкая обёртка для обратной совместимости — делегирует в upsert().
        Возвращает только ClientView (без флага created).
        """
        view, _created = await self.upsert(data)
        return view
