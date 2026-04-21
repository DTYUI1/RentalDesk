from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from core.security import decrypt_field, encrypt_field, make_search_hash
from models.client import Client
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

    async def create(self, data: ClientCreate) -> ClientView:
        search_hash = make_search_hash(data.passport_no)

        existing = await self.db.execute(
            select(Client.id).where(Client.passport_search_hash == search_hash)
        )
        found_id = existing.scalar_one_or_none()
        if found_id is not None:
            raise ClientAlreadyExists(found_id)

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
        except IntegrityError as exc:
            await self.db.rollback()
            existing = await self.db.execute(
                select(Client.id).where(Client.passport_search_hash == search_hash)
            )
            found_id = existing.scalar_one_or_none()
            if found_id is not None:
                raise ClientAlreadyExists(found_id) from exc
            raise
        await self.db.refresh(client)
        return self._to_view(client)
