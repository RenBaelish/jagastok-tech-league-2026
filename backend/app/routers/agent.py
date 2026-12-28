from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from app.agent import execute_audit_run
from app.config import settings
from app.database import get_db
from app.models import User
from app.rate_limit import SlidingWindowRateLimiter
from app.schemas import AuditRunRequest, AuditRunResponse, ProposalBriefResponse
from app.security import get_current_user


router = APIRouter(prefix="/agent", tags=["agent"])

audit_limiter = SlidingWindowRateLimiter(
    max_requests=settings.audit_rate_limit_requests,
    window_seconds=settings.audit_rate_limit_window_seconds,
)


@router.post("/audit", response_model=AuditRunResponse)
def run_agent_audit(
    request: Request,
    payload: AuditRunRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuditRunResponse:
    client_ip = request.client.host if request.client else "unknown"
    audit_limiter.check(f"{current_user.id}:{client_ip}")
    audit_run, execution_mode, scanned_count, proposals = execute_audit_run(
        db=db,
        triggered_by=current_user,
        instruction=payload.instruction,
        store_id=payload.store_id,
    )
    return AuditRunResponse(
        audit_run_id=audit_run.id,
        status=audit_run.status,
        execution_mode=execution_mode,
        scanned_count=scanned_count,
        created_proposals_count=len(proposals),
        proposals=[
            ProposalBriefResponse(
                id=p.id,
                batch_id=p.batch_id,
                batch_code=p.batch.batch_code,
                recommended_route=p.recommended_route,
                proposed_price=float(p.proposed_price),
                proposed_discount_pct=float(p.proposed_discount_pct),
                return_cost_estimate=float(p.return_cost_estimate),
                discount_margin_loss=float(p.discount_margin_loss),
                rationale=p.rationale,
                status=p.status,
            )
            for p in proposals
        ],
    )
