from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from models.equipment import Equipment
from schemas.equipment import EquipmentCreate


class EquipmentService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def list(self, status: str | None = None) -> list[Equipment]:
        stmt = select(Equipment).order_by(Equipment.name.asc())
        if status:
            stmt = stmt.where(Equipment.status == status)
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def get(self, equipment_id: int) -> Equipment | None:
        return await self.db.get(Equipment, equipment_id)

    async def create(self, data: EquipmentCreate) -> Equipment:
        equipment = Equipment(
            name=data.name,
            inventory_no=data.inventory_no,
            description=data.description or "",
            price_per_day=data.price_per_day,
            price_per_hour=data.price_per_hour,
            status="в наличии",
        )
        self.db.add(equipment)
        try:
            await self.db.commit()
        except IntegrityError as exc:
            await self.db.rollback()
            raise ValueError("Инвентарный номер уже используется") from exc
        await self.db.refresh(equipment)
        return equipment

    async def set_status(self, equipment_id: int, status: str) -> Equipment:
        equipment = await self.db.get(Equipment, equipment_id)
        if equipment is None:
            raise ValueError("Оборудование не найдено")
        equipment.status = status
        await self.db.commit()
        await self.db.refresh(equipment)
        return equipment
