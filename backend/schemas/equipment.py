from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class EquipmentCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    inventory_no: str = Field(..., min_length=1, max_length=64)
    description: str = Field(default="", max_length=1024)
    price_per_day: Decimal = Field(..., ge=0)
    price_per_hour: Decimal = Field(..., ge=0)


class EquipmentStatusUpdate(BaseModel):
    status: Literal["в наличии", "сдана", "на ремонте", "списана"]


class EquipmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    inventory_no: str
    description: str | None = ""
    price_per_day: Decimal
    price_per_hour: Decimal
    status: str
    created_at: datetime
