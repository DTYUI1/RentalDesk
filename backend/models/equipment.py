from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, Integer, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database import Base

EQUIPMENT_STATUSES = ("в наличии", "сдана", "на ремонте", "списана")


class Equipment(Base):
    __tablename__ = "equipment"
    __table_args__ = (
        CheckConstraint(
            "status IN ('в наличии','сдана','на ремонте','списана')",
            name="equipment_status_check",
        ),
        CheckConstraint("price_per_day >= 0", name="equipment_price_day_nonneg"),
        CheckConstraint("price_per_hour >= 0", name="equipment_price_hour_nonneg"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    inventory_no: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True, default="")
    price_per_day: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    price_per_hour: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="в наличии", index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    orders = relationship("Order", back_populates="equipment")
