import json
import time
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.config import get_gemini_api_keys, settings
from app.deterministic import classify_batch_status, evaluate_batch_economics
from app.models import AuditRun, Batch, LiquidationProposal, StorePolicy, User
from app.seed import ensure_user_policy


VALID_ROUTES = {"RETURN_SUPPLIER", "CLEARANCE_DISCOUNT", "QUARANTINE"}


def _get_policy(db: Session, owner_id: uuid.UUID, store_id: str) -> StorePolicy:
    return ensure_user_policy(db, owner_id, store_id)


def _parse_reference_date(raw_date: str | None) -> date:
    if not raw_date:
        return date.today()
    try:
        return date.fromisoformat(raw_date)
    except ValueError:
        return date.today()


def _scan_expiring_batches(db: Session, owner_id: uuid.UUID, reference_date: str) -> dict:
    ref_date = _parse_reference_date(reference_date)
    pending_batch_ids = set(
        db.scalars(
            select(LiquidationProposal.batch_id)
            .join(Batch, LiquidationProposal.batch_id == Batch.id)
            .where(
                Batch.owner_id == owner_id,
                LiquidationProposal.status == "PENDING_APPROVAL",
            )
        ).all()
    )
    batches = db.scalars(
        select(Batch)
        .options(joinedload(Batch.product))
        .where(Batch.owner_id == owner_id)
        .order_by(Batch.expiry_date.asc())
    ).all()
    candidates: list[dict] = []
    for batch in batches:
        effective_status = classify_batch_status(
            batch.expiry_date,
            batch.product.category,
            ref_date,
            batch.status,
        )
        if batch.status != effective_status:
            batch.status = effective_status
        if effective_status in {"EXPIRED", "CRITICAL", "EXPIRING_SOON"} and batch.id not in pending_batch_ids:
            candidates.append(
                {
                    "batch_id": str(batch.id),
                    "batch_code": batch.batch_code,
                    "sku": batch.product.sku,
                    "product_name": batch.product.name,
                    "category": batch.product.category,
                    "qty": batch.qty,
                    "expiry_date": batch.expiry_date.isoformat(),
                    "days_to_expiry": (batch.expiry_date - ref_date).days,
                    "status": effective_status,
                }
            )
    db.flush()
    return {"reference_date": ref_date.isoformat(), "batches": candidates, "count": len(candidates)}


def _get_store_policy_payload(db: Session, owner_id: uuid.UUID, store_id: str) -> dict:
    policy = _get_policy(db, owner_id, store_id)
    return {
        "store_id": policy.store_id,
        "min_margin_pct": float(policy.min_margin_pct),
        "max_discount_pct": float(policy.max_discount_pct),
        "return_charge_pct": float(policy.return_charge_pct),
        "cooldown_hours": policy.cooldown_hours,
    }


def _evaluate_liquidation_payload(
    db: Session,
    owner_id: uuid.UUID,
    batch_id: str,
    store_id: str,
    reference_date: date,
) -> dict:
    try:
        batch_uuid = uuid.UUID(batch_id)
    except ValueError:
        return {"error": "Invalid batch_id format"}
    batch = db.scalar(
        select(Batch)
        .options(joinedload(Batch.product))
        .where(Batch.id == batch_uuid, Batch.owner_id == owner_id)
    )
    if batch is None:
        return {"error": "Batch not found"}
    policy = _get_policy(db, owner_id, store_id)
    evaluation = evaluate_batch_economics(
        batch_id=str(batch.id),
        category=batch.product.category,
        qty=batch.qty,
        expiry_date=batch.expiry_date,
        cost_price=batch.product.cost_price,
        normal_price=batch.product.normal_price,
        current_status=batch.status,
        last_price_change_at=batch.last_price_change_at,
        min_margin_pct=policy.min_margin_pct,
        max_discount_pct=policy.max_discount_pct,
        return_charge_pct=policy.return_charge_pct,
        cooldown_hours=policy.cooldown_hours,
        reference_date=reference_date,
        now_utc=datetime.now(timezone.utc),
        is_returnable=batch.product.is_returnable,
    )
    return {
        "batch_id": evaluation.batch_id,
        "batch_code": batch.batch_code,
        "is_returnable": batch.product.is_returnable,
        "days_to_expiry": evaluation.days_to_expiry,
        "effective_status": evaluation.effective_status,
        "p_min": evaluation.p_min,
        "proposed_price": evaluation.proposed_price,
        "proposed_discount_pct": evaluation.proposed_discount_pct,
        "return_cost_estimate": evaluation.return_cost_estimate,
        "discount_margin_loss": evaluation.discount_margin_loss,
        "in_cooldown": evaluation.in_cooldown,
        "hours_since_last_change": evaluation.hours_since_last_change,
        "recommended_route": evaluation.recommended_route,
        "rationale": evaluation.rationale,
    }


def _create_proposal_record(
    db: Session,
    owner_id: uuid.UUID,
    audit_run_id: uuid.UUID,
    batch_id: str,
    recommended_route: str,
    rationale: str,
    store_id: str,
    reference_date: date,
) -> LiquidationProposal | None:
    try:
        batch_uuid = uuid.UUID(batch_id)
    except ValueError:
        return None
    existing_pending = db.scalar(
        select(LiquidationProposal).where(
            LiquidationProposal.batch_id == batch_uuid,
            LiquidationProposal.status == "PENDING_APPROVAL",
        )
    )
    if existing_pending is not None:
        return None
    batch = db.scalar(
        select(Batch)
        .options(joinedload(Batch.product))
        .where(Batch.id == batch_uuid, Batch.owner_id == owner_id)
    )
    if batch is None:
        return None
    policy = _get_policy(db, owner_id, store_id)
    evaluation = evaluate_batch_economics(
        batch_id=str(batch.id),
        category=batch.product.category,
        qty=batch.qty,
        expiry_date=batch.expiry_date,
        cost_price=batch.product.cost_price,
        normal_price=batch.product.normal_price,
        current_status=batch.status,
        last_price_change_at=batch.last_price_change_at,
        min_margin_pct=policy.min_margin_pct,
        max_discount_pct=policy.max_discount_pct,
        return_charge_pct=policy.return_charge_pct,
        cooldown_hours=policy.cooldown_hours,
        reference_date=reference_date,
        now_utc=datetime.now(timezone.utc),
        is_returnable=batch.product.is_returnable,
    )
    final_route = recommended_route if recommended_route in VALID_ROUTES else evaluation.recommended_route
    if evaluation.days_to_expiry < 0:
        final_route = "QUARANTINE"
    elif not batch.product.is_returnable:
        final_route = "CLEARANCE_DISCOUNT"
    final_rationale = rationale.strip() if rationale and rationale.strip() else evaluation.rationale
    proposal = LiquidationProposal(
        audit_run_id=audit_run_id,
        batch_id=batch.id,
        recommended_route=final_route,
        proposed_price=Decimal(str(evaluation.proposed_price)),
        proposed_discount_pct=Decimal(str(evaluation.proposed_discount_pct)),
        return_cost_estimate=Decimal(str(evaluation.return_cost_estimate)),
        discount_margin_loss=Decimal(str(evaluation.discount_margin_loss)),
        rationale=final_rationale,
        status="PENDING_APPROVAL",
    )
    db.add(proposal)
    db.flush()
    return proposal


def _run_gemini_tool_loop(
    db: Session,
    owner_id: uuid.UUID,
    audit_run: AuditRun,
    instruction: str,
    store_id: str,
    reference_date: date,
    api_key: str,
) -> tuple[list[LiquidationProposal], int, int]:
    from google import genai

    created_proposals: list[LiquidationProposal] = []
    scanned_count = 0

    def scan_expiring_batches(reference_date: str = "") -> dict:
        nonlocal scanned_count
        result = _scan_expiring_batches(db, owner_id, reference_date or date.today().isoformat())
        scanned_count = result["count"]
        return result

    def get_store_policy(store_id_arg: str = "") -> dict:
        return _get_store_policy_payload(db, owner_id, store_id_arg or store_id)

    def evaluate_liquidation_options(batch_id: str) -> dict:
        return _evaluate_liquidation_payload(db, owner_id, batch_id, store_id, reference_date)

    def create_approval_proposal(
        audit_run_id: str,
        batch_id: str,
        recommended_route: str,
        rationale: str,
    ) -> dict:
        proposal = _create_proposal_record(
            db=db,
            owner_id=owner_id,
            audit_run_id=audit_run.id,
            batch_id=batch_id,
            recommended_route=recommended_route,
            rationale=rationale,
            store_id=store_id,
            reference_date=reference_date,
        )
        if proposal is None:
            return {"created": False, "reason": "Skipped duplicate or invalid batch"}
        created_proposals.append(proposal)
        return {
            "created": True,
            "proposal_id": str(proposal.id),
            "status": proposal.status,
            "recommended_route": proposal.recommended_route,
            "reference_audit_run_id": audit_run_id or str(audit_run.id),
        }

    tool_declarations = [
        {
            "type": "function",
            "name": "scan_expiring_batches",
            "description": "Memindai batch EXPIRED, CRITICAL, dan EXPIRING_SOON yang belum memiliki proposal pending.",
            "parameters": {
                "type": "object",
                "properties": {
                    "reference_date": {"type": "string", "description": "Tanggal referensi format YYYY-MM-DD"},
                },
                "required": ["reference_date"],
            },
        },
        {
            "type": "function",
            "name": "get_store_policy",
            "description": "Mengambil kebijakan margin minimum, diskon maksimum, biaya retur, dan cooldown toko.",
            "parameters": {
                "type": "object",
                "properties": {
                    "store_id": {"type": "string", "description": "Kode toko, contoh STORE-01"},
                },
                "required": ["store_id"],
            },
        },
        {
            "type": "function",
            "name": "evaluate_liquidation_options",
            "description": "Menjalankan kalkulasi deterministik opsi likuidasi untuk satu batch.",
            "parameters": {
                "type": "object",
                "properties": {
                    "batch_id": {"type": "string", "description": "UUID batch"},
                },
                "required": ["batch_id"],
            },
        },
        {
            "type": "function",
            "name": "create_approval_proposal",
            "description": "Membuat draft proposal likuidasi berstatus PENDING_APPROVAL.",
            "parameters": {
                "type": "object",
                "properties": {
                    "audit_run_id": {"type": "string"},
                    "batch_id": {"type": "string"},
                    "recommended_route": {
                        "type": "string",
                        "enum": ["RETURN_SUPPLIER", "CLEARANCE_DISCOUNT", "QUARANTINE"],
                    },
                    "rationale": {"type": "string"},
                },
                "required": ["audit_run_id", "batch_id", "recommended_route", "rationale"],
            },
        },
    ]

    available_functions = {
        "scan_expiring_batches": lambda **kwargs: scan_expiring_batches(str(kwargs.get("reference_date", reference_date.isoformat()))),
        "get_store_policy": lambda **kwargs: get_store_policy(str(kwargs.get("store_id", store_id))),
        "evaluate_liquidation_options": lambda **kwargs: evaluate_liquidation_options(str(kwargs.get("batch_id", ""))),
        "create_approval_proposal": lambda **kwargs: create_approval_proposal(
            audit_run_id=str(kwargs.get("audit_run_id", audit_run.id)),
            batch_id=str(kwargs.get("batch_id", "")),
            recommended_route=str(kwargs.get("recommended_route", "")),
            rationale=str(kwargs.get("rationale", "")),
        ),
    }

    system_instruction = (
        "Anda adalah agen audit inventori JagaStok untuk manajer toko ritel. "
        "Langkah wajib: "
        "(1) Panggil get_store_policy dan scan_expiring_batches secara paralel dalam satu giliran. "
        "(2) Panggil evaluate_liquidation_options untuk SEMUA batch kandidat secara paralel dalam satu giliran. "
        "(3) Panggil create_approval_proposal untuk SEMUA batch kandidat secara paralel dalam satu giliran. "
        "Jangan menghitung angka finansial sendiri; selalu gunakan hasil tool evaluate_liquidation_options. "
        "Gunakan bahasa Indonesia yang ringkas, faktual, format Rupiah titik (contoh: Rp 34.000), dan tanpa emoji."
    )

    client = genai.Client(
        api_key=api_key,
        http_options={"timeout": max(15, settings.gemini_timeout_seconds) * 1000},
    )
    user_input: list | str = (
        f"audit_run_id={audit_run.id}\n"
        f"store_id={store_id}\n"
        f"reference_date={reference_date.isoformat()}\n"
        f"Instruksi manajer: {instruction}"
    )
    previous_id: str | None = None
    tool_calls_count = 0

    for _ in range(16):
        interaction = client.interactions.create(
            model=settings.gemini_model,
            input=user_input,
            system_instruction=system_instruction,
            tools=tool_declarations,
            previous_interaction_id=previous_id,
            generation_config={"thinking_level": "minimal"},
        )
        function_results = []
        for step in interaction.steps:
            if step.type == "function_call":
                tool_calls_count += 1
                fn = available_functions.get(step.name)
                args = dict(step.arguments or {})
                result = fn(**args) if fn is not None else {"error": f"Unknown tool: {step.name}"}
                function_results.append(
                    {
                        "type": "function_result",
                        "name": step.name,
                        "call_id": step.id,
                        "result": [{"type": "text", "text": json.dumps(result)}],
                    }
                )
        if not function_results:
            break
        user_input = function_results
        previous_id = interaction.id

    return created_proposals, scanned_count, tool_calls_count


def _run_deterministic_fallback(
    db: Session,
    owner_id: uuid.UUID,
    audit_run: AuditRun,
    store_id: str,
    reference_date: date,
) -> tuple[list[LiquidationProposal], int]:
    scan_result = _scan_expiring_batches(db, owner_id, reference_date.isoformat())
    scanned_count = scan_result["count"]
    created_proposals: list[LiquidationProposal] = []
    for item in scan_result["batches"]:
        eval_payload = _evaluate_liquidation_payload(db, owner_id, item["batch_id"], store_id, reference_date)
        if "error" in eval_payload:
            continue
        proposal = _create_proposal_record(
            db=db,
            owner_id=owner_id,
            audit_run_id=audit_run.id,
            batch_id=item["batch_id"],
            recommended_route=eval_payload["recommended_route"],
            rationale=eval_payload["rationale"],
            store_id=store_id,
            reference_date=reference_date,
        )
        if proposal is not None:
            created_proposals.append(proposal)
    return created_proposals, scanned_count


def execute_audit_run(
    db: Session,
    triggered_by: User,
    instruction: str,
    store_id: str,
) -> tuple[AuditRun, str, int, list[LiquidationProposal]]:
    reference_date = date.today()
    audit_run = AuditRun(
        triggered_by=triggered_by.id,
        instruction=instruction,
        status="RUNNING",
        summary_json={},
    )
    db.add(audit_run)
    db.flush()

    execution_mode = "DETERMINISTIC_FALLBACK"
    proposals: list[LiquidationProposal] = []
    scanned_count = 0
    tool_calls_count = 0
    fallback_reason: str | None = None
    started_at = time.monotonic()

    api_keys = get_gemini_api_keys()
    active_key_slot: int | None = None
    last_errors: list[str] = []

    for idx, key in enumerate(api_keys, start=1):
        try:
            proposals, scanned_count, tool_calls_count = _run_gemini_tool_loop(
                db,
                triggered_by.id,
                audit_run,
                instruction,
                store_id,
                reference_date,
                key,
            )
            if proposals or scanned_count == 0:
                execution_mode = "GEMINI_HELIUM"
                active_key_slot = idx
                fallback_reason = None
                break
            last_errors.append(f"key#{idx}: no proposals generated")
        except Exception as exc:
            last_errors.append(f"key#{idx}: {type(exc).__name__} {str(exc)[:140]}")

    if execution_mode != "GEMINI_HELIUM" and last_errors:
        fallback_reason = " | ".join(last_errors)[:400]

    if execution_mode != "GEMINI_HELIUM":
        fallback_proposals, fallback_scanned = _run_deterministic_fallback(
            db,
            triggered_by.id,
            audit_run,
            store_id,
            reference_date,
        )
        if not proposals:
            proposals = fallback_proposals
        scanned_count = max(scanned_count, fallback_scanned)

    elapsed_seconds = round(time.monotonic() - started_at, 2)
    audit_run.status = "COMPLETED" if execution_mode == "GEMINI_HELIUM" else "COMPLETED_FALLBACK"
    audit_run.summary_json = {
        "execution_mode": execution_mode,
        "model": settings.gemini_model,
        "api_key_slot": active_key_slot,
        "keys_configured": len(api_keys),
        "scanned_count": scanned_count,
        "created_proposals_count": len(proposals),
        "tool_calls_count": tool_calls_count,
        "elapsed_seconds": elapsed_seconds,
        "fallback_reason": fallback_reason,
    }
    db.commit()
    return audit_run, execution_mode, scanned_count, proposals
