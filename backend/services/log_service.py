from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from models.action_log import ActionLog


class LogService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def record(
        self,
        employee_id: int | None,
        action: str,
        entity_type: str | None = None,
        entity_id: str | int | None = None,
        details: dict[str, Any] | None = None,
        ip_address: str | None = None,
        request_id: str | None = None,
        commit: bool = True,
    ) -> ActionLog:
        entry = ActionLog(
            employee_id=employee_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            details=details or {},
            ip_address=ip_address,
            request_id=request_id,
        )
        self.db.add(entry)
        if commit:
            await self.db.commit()
        else:
            await self.db.flush()
        return entry
