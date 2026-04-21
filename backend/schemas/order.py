from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class OrderCreate(BaseModel):
    client_id: int = Field(..., gt=0)
    equipment_id: int = Field(..., gt=0)
    rental_unit: Literal["day", "hour"]
    rental_duration: int = Field(..., gt=0, le=365)


class OrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    order_number: int
    employee_id: int
    client_id: int
    equipment_id: int
    rental_unit: str
    rental_duration: int
    price_snapshot: Decimal
    total_cost: Decimal
    status: str
    created_at: datetime
    returned_at: datetime | None = None


class OrderFull(OrderResponse):
    client_name: str
    client_passport: str
    client_phone: str
    client_address: str
    equipment_name: str
    inventory_no: str
    employee_name: str
    employee_code: str


class OrderListItem(BaseModel):
    order_number: int
    status: str
    rental_unit: str
    rental_duration: int
    total_cost: Decimal
    created_at: datetime
    returned_at: datetime | None = None
    client_name: str
    equipment_name: str
    inventory_no: str
    employee_name: str
