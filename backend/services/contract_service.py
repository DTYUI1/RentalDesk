from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

from core.security import decrypt_field
from models.client import Client
from models.employee import Employee
from models.equipment import Equipment
from models.order import Order

_TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"

_env = Environment(
    loader=FileSystemLoader(str(_TEMPLATES_DIR)),
    autoescape=select_autoescape(enabled_extensions=("html", "htm", "xml")),
    trim_blocks=True,
    lstrip_blocks=True,
)


class ContractService:
    def render(
        self,
        order: Order,
        client: Client,
        equipment: Equipment,
        employee: Employee,
    ) -> str:
        template = _env.get_template("contract.html")
        rental_unit_human = "сут." if order.rental_unit == "day" else "ч."
        return template.render(
            order_number=order.order_number,
            created_at=order.created_at.strftime("%d.%m.%Y %H:%M"),
            employee_name=employee.full_name or employee.username,
            employee_code=employee.employee_code,
            client_name=decrypt_field(client.full_name_enc),
            client_passport=decrypt_field(client.passport_no_enc),
            client_phone=decrypt_field(client.phone_enc),
            client_address=decrypt_field(client.address_enc),
            equipment_name=equipment.name,
            inventory_no=equipment.inventory_no,
            rental_unit=order.rental_unit,
            rental_unit_human=rental_unit_human,
            rental_duration=order.rental_duration,
            price_snapshot=order.price_snapshot,
            total_cost=order.total_cost,
            is_saved_to_db=order.is_saved_to_db,
        )
