import uuid
from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


CategoryType = Literal["BAKERY", "DAIRY", "PACKAGED", "LONG_SHELF"]
BatchStatusType = Literal[
    "SAFE",
    "EXPIRING_SOON",
    "CRITICAL",
    "EXPIRED",
    "MARKDOWN_ACTIVE",
    "RETURN_PENDING",
    "QUARANTINED",
]
RouteType = Literal["RETURN_SUPPLIER", "CLEARANCE_DISCOUNT", "QUARANTINE"]
ProposalStatusType = Literal["PENDING_APPROVAL", "APPROVED", "EDITED", "REJECTED"]
DecisionActionType = Literal["APPROVE", "EDIT", "REJECT"]


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    role: str
    name: str
    is_demo: bool = False


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=255)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class PolicyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    store_id: str
    min_margin_pct: float
    max_discount_pct: float
    return_charge_pct: float
    cooldown_hours: int


class PolicyUpdateRequest(BaseModel):
    store_id: str = "STORE-01"
    min_margin_pct: float = Field(ge=0.0, lt=100.0)
    max_discount_pct: float = Field(ge=0.0, le=90.0)
    return_charge_pct: float = Field(ge=0.0, le=100.0)
    cooldown_hours: int = Field(ge=0, le=720)


class ProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sku: str
    name: str
    category: CategoryType
    cost_price: float
    normal_price: float


class ProductListResponse(BaseModel):
    items: list[ProductResponse]
    total: int


class BatchResponse(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    sku: str
    product_name: str
    category: CategoryType
    batch_code: str
    qty: int
    cost_price: float
    normal_price: float
    current_price: float
    expiry_date: date
    days_to_expiry: int
    status: BatchStatusType
    last_price_change_at: datetime | None


class BatchListResponse(BaseModel):
    items: list[BatchResponse]
    total: int


class BatchCreateRequest(BaseModel):
    product_id: uuid.UUID
    batch_code: str = Field(min_length=3, max_length=64)
    qty: int = Field(ge=0, le=1000000)
    expiry_date: date
    current_price: float = Field(gt=0.0)


class BatchImportRow(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    product_name: str = Field(min_length=2, max_length=255)
    category: CategoryType
    batch_code: str = Field(min_length=3, max_length=64)
    qty: int = Field(ge=0, le=1000000)
    cost_price: float = Field(gt=0.0)
    normal_price: float = Field(gt=0.0)
    expiry_date: date
    is_returnable: bool = True


class BatchImportRequest(BaseModel):
    rows: list[BatchImportRow] = Field(min_length=1, max_length=500)


class BatchImportResponse(BaseModel):
    inserted_products: int
    inserted_batches: int
    skipped_batches: int
    errors: list[str]


class StatusDistributionItem(BaseModel):
    status: str
    count: int


class AuditRunSummary(BaseModel):
    id: uuid.UUID
    status: str
    created_at: datetime
    summary_json: dict


class DashboardSummaryResponse(BaseModel):
    critical_batches_count: int
    expiring_soon_batches_count: int
    expired_batches_count: int
    total_batches_count: int
    pending_proposals_count: int
    estimated_loss_prevented: float
    wastage_rate_pct: float
    status_distribution: list[StatusDistributionItem]
    latest_audit_run: AuditRunSummary | None


class AuditRunRequest(BaseModel):
    instruction: str = Field(
        default="Prioritaskan evaluasi batch kritis dan kedaluwarsa dengan menjaga margin minimum toko.",
        min_length=3,
        max_length=1500,
    )
    store_id: str = "STORE-01"


class ProposalBriefResponse(BaseModel):
    id: uuid.UUID
    batch_id: uuid.UUID
    batch_code: str
    recommended_route: RouteType
    proposed_price: float
    proposed_discount_pct: float
    return_cost_estimate: float
    discount_margin_loss: float
    rationale: str
    status: ProposalStatusType


class AuditRunResponse(BaseModel):
    audit_run_id: uuid.UUID
    status: str
    execution_mode: str
    scanned_count: int
    created_proposals_count: int
    proposals: list[ProposalBriefResponse]


class ProposalDetailResponse(BaseModel):
    id: uuid.UUID
    audit_run_id: uuid.UUID
    batch_id: uuid.UUID
    batch_code: str
    sku: str
    product_name: str
    category: CategoryType
    qty: int
    expiry_date: date
    days_to_expiry: int
    cost_price: float
    normal_price: float
    p_min: float
    in_cooldown: bool
    recommended_route: RouteType
    proposed_price: float
    proposed_discount_pct: float
    return_cost_estimate: float
    discount_margin_loss: float
    rationale: str
    status: ProposalStatusType
    manager_note: str | None
    decided_by: uuid.UUID | None
    decided_at: datetime | None


class ProposalListResponse(BaseModel):
    items: list[ProposalDetailResponse]
    total: int


class ProposalDecisionRequest(BaseModel):
    decision: DecisionActionType
    override_route: RouteType | None = None
    override_price: float | None = Field(default=None, ge=0.0)
    manager_note: str | None = Field(default=None, max_length=1000)


class ProposalDecisionResponse(BaseModel):
    proposal_id: uuid.UUID
    proposal_status: ProposalStatusType
    batch_status: BatchStatusType
    applied_price: float
    execution_log_id: uuid.UUID
    decided_at: datetime


class DemoResetResponse(BaseModel):
    status: str
    batches_seeded: int
    products_seeded: int
