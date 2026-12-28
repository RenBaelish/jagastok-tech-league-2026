import uuid
from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('STORE_MANAGER')", name="ck_users_role"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False, default="STORE_MANAGER")
    name: Mapped[str] = mapped_column(String(120), nullable=False)


class StorePolicy(Base):
    __tablename__ = "store_policies"
    __table_args__ = (
        UniqueConstraint("owner_id", "store_id", name="uq_policy_owner_store"),
        CheckConstraint("min_margin_pct >= 0 AND min_margin_pct < 100", name="ck_policy_min_margin"),
        CheckConstraint("max_discount_pct >= 0 AND max_discount_pct <= 90", name="ck_policy_max_discount"),
        CheckConstraint("return_charge_pct >= 0 AND return_charge_pct <= 100", name="ck_policy_return_charge"),
        CheckConstraint("cooldown_hours >= 0", name="ck_policy_cooldown"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    store_id: Mapped[str] = mapped_column(String(64), nullable=False, default="STORE-01")
    min_margin_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("5.00"))
    max_discount_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("30.00"))
    return_charge_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("2.50"))
    cooldown_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=24)


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        UniqueConstraint("owner_id", "sku", name="uq_product_owner_sku"),
        CheckConstraint("category IN ('BAKERY', 'DAIRY', 'PACKAGED', 'LONG_SHELF')", name="ck_products_category"),
        CheckConstraint("cost_price > 0", name="ck_products_cost_positive"),
        CheckConstraint("normal_price >= cost_price", name="ck_products_normal_gte_cost"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    sku: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    cost_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    normal_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    is_returnable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")

    batches: Mapped[list["Batch"]] = relationship(back_populates="product")


class Batch(Base):
    __tablename__ = "batches"
    __table_args__ = (
        UniqueConstraint("owner_id", "batch_code", name="uq_batch_owner_code"),
        CheckConstraint("qty >= 0", name="ck_batches_qty_non_negative"),
        CheckConstraint("current_price >= 0", name="ck_batches_price_non_negative"),
        CheckConstraint(
            "status IN ('SAFE', 'EXPIRING_SOON', 'CRITICAL', 'EXPIRED', 'MARKDOWN_ACTIVE', 'RETURN_PENDING', 'QUARANTINED')",
            name="ck_batches_status",
        ),
        Index("ix_batches_expiry_status", "expiry_date", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False, index=True)
    batch_code: Mapped[str] = mapped_column(String(64), nullable=False)
    qty: Mapped[int] = mapped_column(Integer, nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    current_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="SAFE")
    last_price_change_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    product: Mapped["Product"] = relationship(back_populates="batches")
    proposals: Mapped[list["LiquidationProposal"]] = relationship(back_populates="batch")


class AuditRun(Base):
    __tablename__ = "audit_runs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    triggered_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    instruction: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="COMPLETED")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    summary_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)

    proposals: Mapped[list["LiquidationProposal"]] = relationship(back_populates="audit_run")


class LiquidationProposal(Base):
    __tablename__ = "liquidation_proposals"
    __table_args__ = (
        CheckConstraint(
            "recommended_route IN ('RETURN_SUPPLIER', 'CLEARANCE_DISCOUNT', 'QUARANTINE')",
            name="ck_proposals_route",
        ),
        CheckConstraint(
            "status IN ('PENDING_APPROVAL', 'APPROVED', 'EDITED', 'REJECTED')",
            name="ck_proposals_status",
        ),
        Index("ix_proposals_status_audit", "status", "audit_run_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    audit_run_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("audit_runs.id"), nullable=False)
    batch_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("batches.id"), nullable=False)
    recommended_route: Mapped[str] = mapped_column(String(32), nullable=False)
    proposed_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    proposed_discount_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    return_cost_estimate: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    discount_margin_loss: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING_APPROVAL")
    manager_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    audit_run: Mapped["AuditRun"] = relationship(back_populates="proposals")
    batch: Mapped["Batch"] = relationship(back_populates="proposals")
    execution_log: Mapped["ExecutionLog | None"] = relationship(back_populates="proposal", uselist=False)


class ExecutionLog(Base):
    __tablename__ = "execution_logs"
    __table_args__ = (
        CheckConstraint("action_type IN ('APPROVE', 'EDIT', 'REJECT')", name="ck_execution_logs_action"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    proposal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("liquidation_proposals.id"),
        unique=True,
        nullable=False,
    )
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    executed_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    proposal: Mapped["LiquidationProposal"] = relationship(back_populates="execution_log")


class RawStockRecord(Base):
    __tablename__ = "raw_stock_records"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    record_code: Mapped[str] = mapped_column(String(64), nullable=False)
    sku: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    cost_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    normal_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    unit_qty: Mapped[int] = mapped_column(Integer, nullable=False)
    is_returnable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    source_note: Mapped[str] = mapped_column(String(120), nullable=False, default="Scan gudang")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
