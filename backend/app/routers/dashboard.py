from collections import Counter
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.config import settings
from app.database import get_db
from app.deterministic import classify_batch_status
from app.models import AuditRun, Batch, LiquidationProposal, User
from app.schemas import (
    AuditRunSummary,
    DashboardSummaryResponse,
    DemoResetResponse,
    StatusDistributionItem,
)
from app.security import get_current_user, get_optional_current_user
from app.seed import ensure_seed_user_and_policy, reset_demo_data


router = APIRouter(tags=["dashboard"])

STATUS_ORDER = [
    "SAFE",
    "EXPIRING_SOON",
    "CRITICAL",
    "EXPIRED",
    "MARKDOWN_ACTIVE",
    "RETURN_PENDING",
    "QUARANTINED",
]


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    if current_user is None:
        owner, _ = ensure_seed_user_and_policy(db)
        owner_id = owner.id
    else:
        owner_id = current_user.id

    today = date.today()
    batches = db.scalars(
        select(Batch)
        .options(joinedload(Batch.product))
        .where(Batch.owner_id == owner_id)
    ).all()
    status_counter: Counter[str] = Counter()
    total_inventory_value = 0.0
    at_risk_value = 0.0

    for batch in batches:
        effective_status = classify_batch_status(
            batch.expiry_date,
            batch.product.category,
            today,
            batch.status,
        )
        status_counter[effective_status] += 1
        batch_cost_value = float(batch.product.cost_price) * batch.qty
        total_inventory_value += batch_cost_value
        if effective_status in {"EXPIRED", "QUARANTINED"}:
            at_risk_value += batch_cost_value

    approved_proposals = db.scalars(
        select(LiquidationProposal)
        .join(Batch, LiquidationProposal.batch_id == Batch.id)
        .options(joinedload(LiquidationProposal.batch).joinedload(Batch.product))
        .where(
            Batch.owner_id == owner_id,
            LiquidationProposal.status.in_(["APPROVED", "EDITED"]),
        )
    ).all()

    estimated_loss_prevented = 0.0
    for proposal in approved_proposals:
        if proposal.recommended_route == "QUARANTINE":
            continue
        batch_cost_total = float(proposal.batch.product.cost_price) * proposal.batch.qty
        if proposal.recommended_route == "RETURN_SUPPLIER":
            estimated_loss_prevented += max(0.0, batch_cost_total - float(proposal.return_cost_estimate))
        else:
            estimated_loss_prevented += max(0.0, batch_cost_total - float(proposal.discount_margin_loss))

    pending_proposals = db.scalars(
        select(LiquidationProposal.id)
        .join(Batch, LiquidationProposal.batch_id == Batch.id)
        .where(
            Batch.owner_id == owner_id,
            LiquidationProposal.status == "PENDING_APPROVAL",
        )
    ).all()

    latest_audit = db.scalar(
        select(AuditRun)
        .where(AuditRun.triggered_by == owner_id)
        .order_by(AuditRun.created_at.desc())
        .limit(1)
    )
    wastage_rate_pct = round((at_risk_value / total_inventory_value) * 100.0, 2) if total_inventory_value > 0 else 0.0

    distribution = [
        StatusDistributionItem(status=status_name, count=status_counter.get(status_name, 0))
        for status_name in STATUS_ORDER
        if status_counter.get(status_name, 0) > 0 or status_name in {"SAFE", "EXPIRING_SOON", "CRITICAL", "EXPIRED"}
    ]

    return DashboardSummaryResponse(
        critical_batches_count=status_counter.get("CRITICAL", 0),
        expiring_soon_batches_count=status_counter.get("EXPIRING_SOON", 0),
        expired_batches_count=status_counter.get("EXPIRED", 0),
        total_batches_count=len(batches),
        pending_proposals_count=len(pending_proposals),
        estimated_loss_prevented=round(estimated_loss_prevented, 2),
        wastage_rate_pct=wastage_rate_pct,
        status_distribution=distribution,
        latest_audit_run=AuditRunSummary(
            id=latest_audit.id,
            status=latest_audit.status,
            created_at=latest_audit.created_at,
            summary_json=latest_audit.summary_json,
        )
        if latest_audit is not None
        else None,
    )


@router.post("/demo/reset", response_model=DemoResetResponse)
def demo_reset(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DemoResetResponse:
    if current_user.email.lower() != settings.demo_manager_email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Reset demo hanya tersedia pada akun demo.",
        )
    products_count, batches_count = reset_demo_data(db)
    return DemoResetResponse(
        status="RESET_COMPLETE",
        batches_seeded=batches_count,
        products_seeded=products_count,
    )
