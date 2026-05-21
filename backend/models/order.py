import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Integer,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database import Base

ORDER_STATUSES = ("активен", "завершён", "возвращён", "отменён")


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint(
            "rental_unit IN ('day','hour')", name="orders_rental_unit_check"
        ),
        CheckConstraint("rental_duration > 0", name="orders_duration_positive"),
        CheckConstraint(
            "status IN ('активен','завершён','возвращён','отменён')",
            name="orders_status_check",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid()
    )
    order_number: Mapped[int] = mapped_column(
        BigInteger, Identity(start=1), unique=True, nullable=False, index=True
    )
    employee_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("employees.id"), nullable=False, index=True
    )
    client_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("clients.id"), nullable=False, index=True
    )
    equipment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("equipment.id"), nullable=False, index=True
    )
    rental_unit: Mapped[str] = mapped_column(String(10), nullable=False)
    rental_duration: Mapped[int] = mapped_column(Integer, nullable=False)
    price_snapshot: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_cost: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="активен", index=True
    )
    is_saved_to_db: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false"), default=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    returned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Идемпотентный ключ для офлайн-синхронизации: фронт генерирует UUID на клиенте
    # и присылает его при первой и при повторных попытках отправить тот же заказ.
    # NULL разрешён, чтобы исторические заказы и заказы без офлайн-режима не конфликтовали.
    client_order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), unique=True, nullable=True, index=True
    )

    employee = relationship("Employee", back_populates="orders")
    client = relationship("Client", back_populates="orders")
    equipment = relationship("Equipment", back_populates="orders")
