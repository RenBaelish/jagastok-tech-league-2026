import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.config import settings
from app.database import get_db
from app.deterministic import calculate_cooldown_state, calculate_days_to_expiry, calculate_min_safe_price
from app.models import Batch, ExecutionLog, LiquidationProposal, Product, StorePolicy, User
from app.schemas import (
    ProposalDecisionRequest,
    ProposalDecisionResponse,
    ProposalDetailResponse,
    ProposalListResponse,
)
from app.security import get_current_user, get_optional_current_user
from app.seed import ensure_seed_user_and_policy, ensure_user_policy


router = APIRouter(prefix="/proposals", tags=["proposals"])


@router.get("", response_model=ProposalListResponse)
def list_proposals(
    proposal_status: str | None = Query(default=None, alias="status"),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> ProposalListResponse:
    if current_user is None:
        owner, _ = ensure_seed_user_and_policy(db)
        owner_id = owner.id
    else:
        owner_id = current_user.id

    policy = ensure_user_policy(db, owner_id, settings.default_store_id)
    today = date.today()
    now_utc = datetime.now(timezone.utc)
    stmt = (
        select(LiquidationProposal)
        .join(Batch, LiquidationProposal.batch_id == Batch.id)
        .options(joinedload(LiquidationProposal.batch).joinedload(Batch.product))
        .where(Batch.owner_id == owner_id)
        .order_by(LiquidationProposal.decided_at.desc().nulls_first(), LiquidationProposal.id.desc())
    )
    if proposal_status and proposal_status != "ALL":
        stmt = stmt.where(LiquidationProposal.status == proposal_status)
    rows = db.scalars(stmt).all()

    items: list[ProposalDetailResponse] = []
    for row in rows:
        batch = row.batch
        product = batch.product
        p_min = calculate_min_safe_price(product.cost_price, policy.min_margin_pct)
        in_cooldown, _ = calculate_cooldown_state(batch.last_price_change_at, policy.cooldown_hours, now_utc)
        items.append(
            ProposalDetailResponse(
                id=row.id,
                audit_run_id=row.audit_run_id,
                batch_id=row.batch_id,
                batch_code=batch.batch_code,
                sku=product.sku,
                product_name=product.name,
                category=product.category,
                qty=batch.qty,
                expiry_date=batch.expiry_date,
                days_to_expiry=calculate_days_to_expiry(batch.expiry_date, today),
                cost_price=float(product.cost_price),
                normal_price=float(product.normal_price),
                p_min=p_min,
                in_cooldown=in_cooldown,
                recommended_route=row.recommended_route,
                proposed_price=float(row.proposed_price),
                proposed_discount_pct=float(row.proposed_discount_pct),
                return_cost_estimate=float(row.return_cost_estimate),
                discount_margin_loss=float(row.discount_margin_loss),
                rationale=row.rationale,
                status=row.status,
                manager_note=row.manager_note,
                decided_by=row.decided_by,
                decided_at=row.decided_at,
            )
        )
    return ProposalListResponse(items=items, total=len(items))


@router.post("/{proposal_id}/decision", response_model=ProposalDecisionResponse)
def decide_proposal(
    proposal_id: uuid.UUID,
    payload: ProposalDecisionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProposalDecisionResponse:
    policy = ensure_user_policy(db, current_user.id, settings.default_store_id)
    now_utc = datetime.now(timezone.utc)
    today = date.today()

    proposal = db.scalar(
        select(LiquidationProposal)
        .where(LiquidationProposal.id == proposal_id)
        .with_for_update()
    )
    if proposal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal tidak ditemukan.",
        )
    if proposal.status != "PENDING_APPROVAL":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Proposal ini sudah diputuskan sebelumnya dan tidak dapat dieksekusi ulang.",
        )

    batch = db.scalar(
        select(Batch)
        .where(
            Batch.id == proposal.batch_id,
            Batch.owner_id == current_user.id,
        )
        .with_for_update()
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch terkait proposal tidak ditemukan pada akun Anda.",
        )

    product = db.get(Product, batch.product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produk terkait batch tidak ditemukan.",
        )

    clean_note = payload.manager_note.strip() if payload.manager_note else None
    if payload.decision == "REJECT" and not clean_note:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Alasan penolakan wajib diisi.",
        )

    final_route = payload.override_route if payload.decision == "EDIT" and payload.override_route else proposal.recommended_route
    final_price = float(payload.override_price) if payload.decision == "EDIT" and payload.override_price is not None else float(proposal.proposed_price)
    days_to_expiry = calculate_days_to_expiry(batch.expiry_date, today)
    p_min = calculate_min_safe_price(product.cost_price, policy.min_margin_pct)

    if payload.decision in {"APPROVE", "EDIT"}:
        if days_to_expiry < 0 and final_route != "QUARANTINE":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Batch yang sudah kedaluwarsa wajib menggunakan rute QUARANTINE.",
            )
        if final_route == "CLEARANCE_DISCOUNT" and final_price < p_min:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Harga diskon tidak boleh di bawah batas margin aman (Rp{p_min:,.2f}).",
            )

    if payload.decision == "REJECT":
        proposal.status = "REJECTED"
        applied_price = float(batch.current_price)
    else:
        proposal.status = "APPROVED" if payload.decision == "APPROVE" else "EDITED"
        proposal.recommended_route = final_route
        proposal.proposed_price = Decimal(str(final_price)).quantize(Decimal("0.01"))
        normal_price = float(product.normal_price)
        if final_route == "CLEARANCE_DISCOUNT" and normal_price > 0:
            discount_pct = max(0.0, ((normal_price - final_price) / normal_price) * 100.0)
            proposal.proposed_discount_pct = Decimal(str(round(discount_pct, 2))).quantize(Decimal("0.01"))
            batch.current_price = Decimal(str(final_price)).quantize(Decimal("0.01"))
            batch.status = "MARKDOWN_ACTIVE"
            batch.last_price_change_at = now_utc
            applied_price = final_price
        elif final_route == "RETURN_SUPPLIER":
            batch.status = "RETURN_PENDING"
            applied_price = float(batch.current_price)
        else:
            batch.status = "QUARANTINED"
            applied_price = float(batch.current_price)

    proposal.manager_note = clean_note
    proposal.decided_by = current_user.id
    proposal.decided_at = now_utc

    execution_log = ExecutionLog(
        proposal_id=proposal.id,
        action_type=payload.decision,
        payload_json={
            "route": proposal.recommended_route,
            "applied_price": applied_price,
            "batch_status": batch.status,
            "manager_note": clean_note,
        },
        executed_by=current_user.id,
        executed_at=now_utc,
    )
    db.add(execution_log)
    db.commit()

    return ProposalDecisionResponse(
        proposal_id=proposal.id,
        proposal_status=proposal.status,
        batch_status=batch.status,
        applied_price=applied_price,
        execution_log_id=execution_log.id,
        decided_at=now_utc,
    )
