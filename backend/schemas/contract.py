from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel


class ContractData(BaseModel):
    order_number: int
    created_at: datetime
    employee_name: str
    employee_code: str
    client_name: str
    client_passport: str
    client_phone: str
    client_address: str
    equipment_name: str
    inventory_no: str
    rental_unit: str
    rental_duration: int
    price_snapshot: Decimal
    total_cost: Decimal
