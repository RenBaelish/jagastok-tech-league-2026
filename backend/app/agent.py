import time
import uuid
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.config import settings
from app.deterministic import classify_batch_status, evaluate_batch_economics
from app.models import AuditRun, Batch, LiquidationProposal, StorePolicy, User


VALID_ROUTES = {"RETURN_SUPPLIER", "CLEARANCE_DISCOUNT", "QUARANTINE"}


def _get_policy(db: Session, store_id: str) -> StorePolicy:
    policy = db.scalar(select(StorePolicy).where(StorePolicy.store_id == store_id))
    if policy is None:
        policy = StorePolicy(
            store_id=store_id,
            min_margin_pct=Decimal("5.00"),
            max_discount_pct=Decimal("30.00"),
            return_charge_pct=Decimal("2.50"),
            cooldown_hours=24,
        )
        db.add(policy)
        db.flush()
    return policy


def _parse_reference_date(raw_date: str | None) -> date:
    if not raw_date:
        return date.today()
    try:
        return date.fromisoformat(raw_date)
    except ValueError:
        return date.today()


def _scan_expiring_batches(db: Session, reference_date: str) -> dict:
    ref_date = _parse_reference_date(reference_date)
    pending_batch_ids = set(
        db.scalars(
            select(LiquidationProposal.batch_id).where(LiquidationProposal.status == "PENDING_APPROVAL")
        ).all()
    )
    batches = db.scalars(
        select(Batch).options(joinedload(Batch.product)).order_by(Batch.expiry_date.asc())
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


def _get_store_policy_payload(db: Session, store_id: str) -> dict:
    policy = _get_policy(db, store_id)
    return {
        "store_id": policy.store_id,
        "min_margin_pct": float(policy.min_margin_pct),
        "max_discount_pct": float(policy.max_discount_pct),
        "return_charge_pct": float(policy.return_charge_pct),
        "cooldown_hours": policy.cooldown_hours,
    }


def _evaluate_liquidation_payload(
    db: Session,
    batch_id: str,
    store_id: str,
    reference_date: date,
) -> dict:
    try:
        batch_uuid = uuid.UUID(batch_id)
    except ValueError:
        return {"error": "Invalid batch_id format"}
    batch = db.scalar(select(Batch).options(joinedload(Batch.product)).where(Batch.id == batch_uuid))
    if batch is None:
        return {"error": "Batch not found"}
    policy = _get_policy(db, store_id)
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
    batch = db.scalar(select(Batch).options(joinedload(Batch.product)).where(Batch.id == batch_uuid))
    if batch is None:
        return None
    policy = _get_policy(db, store_id)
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
    audit_run: AuditRun,
    instruction: str,
    store_id: str,
    reference_date: date,
) -> tuple[list[LiquidationProposal], int, int]:
    from google import genai
    from google.genai import types

    created_proposals: list[LiquidationProposal] = []
    scanned_count = 0

    def scan_expiring_batches(reference_date_arg: str) -> dict:
        nonlocal scanned_count
        result = _scan_expiring_batches(db, reference_date_arg)
        scanned_count = result["count"]
        return result

    def get_store_policy(store_id_arg: str) -> dict:
        return _get_store_policy_payload(db, store_id_arg or store_id)

    def evaluate_liquidation_options(batch_id: str) -> dict:
        return _evaluate_liquidation_payload(db, batch_id, store_id, reference_date)

    def create_approval_proposal(
        audit_run_id: str,
        batch_id: str,
        recommended_route: str,
        rationale: str,
    ) -> dict:
        proposal = _create_proposal_record(
            db=db,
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

    client = genai.Client(api_key=settings.gemini_api_key)
    system_instruction = (
        "Anda adalah agen audit inventori JagaStok untuk manajer toko ritel. "
        "Langkah wajib: "
        "(1) Panggil get_store_policy dan scan_expiring_batches secara paralel dalam satu giliran. "
        "(2) Panggil evaluate_liquidation_options untuk SEMUA batch kandidat secara paralel dalam satu giliran. "
        "(3) Panggil create_approval_proposal untuk SEMUA batch kandidat secara paralel dalam satu giliran. "
        "Jangan menghitung angka finansial sendiri; selalu gunakan hasil tool evaluate_liquidation_options. "
        "Gunakan bahasa Indonesia yang ringkas, faktual, format Rupiah titik (contoh: Rp 34.000), dan tanpa emoji."
    )
    user_prompt = (
        f"audit_run_id={audit_run.id}\n"
        f"store_id={store_id}\n"
        f"reference_date={reference_date.isoformat()}\n"
        f"Instruksi manajer: {instruction}"
    )
    tool_map = {
        "scan_expiring_batches": scan_expiring_batches,
        "get_store_policy": get_store_policy,
        "evaluate_liquidation_options": evaluate_liquidation_options,
        "create_approval_proposal": create_approval_proposal,
    }
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.1,
        tools=[
            types.Tool(
                function_declarations=[
                    types.FunctionDeclaration(
                        name="scan_expiring_batches",
                        description="Memindai batch EXPIRED, CRITICAL, dan EXPIRING_SOON yang belum memiliki proposal pending.",
                        parameters=types.Schema(
                            type=types.Type.OBJECT,
                            properties={"reference_date": types.Schema(type=types.Type.STRING)},
                            required=["reference_date"],
                        ),
                    ),
                    types.FunctionDeclaration(
                        name="get_store_policy",
                        description="Mengambil kebijakan margin minimum, diskon maksimum, biaya retur, dan cooldown toko.",
                        parameters=types.Schema(
                            type=types.Type.OBJECT,
                            properties={"store_id": types.Schema(type=types.Type.STRING)},
                            required=["store_id"],
                        ),
                    ),
                    types.FunctionDeclaration(
                        name="evaluate_liquidation_options",
                        description="Menjalankan kalkulasi deterministik opsi likuidasi untuk satu batch.",
                        parameters=types.Schema(
                            type=types.Type.OBJECT,
                            properties={"batch_id": types.Schema(type=types.Type.STRING)},
                            required=["batch_id"],
                        ),
                    ),
                    types.FunctionDeclaration(
                        name="create_approval_proposal",
                        description="Membuat draft proposal likuidasi berstatus PENDING_APPROVAL.",
                        parameters=types.Schema(
                            type=types.Type.OBJECT,
                            properties={
                                "audit_run_id": types.Schema(type=types.Type.STRING),
                                "batch_id": types.Schema(type=types.Type.STRING),
                                "recommended_route": types.Schema(type=types.Type.STRING),
                                "rationale": types.Schema(type=types.Type.STRING),
                            },
                            required=["audit_run_id", "batch_id", "recommended_route", "rationale"],
                        ),
                    ),
                ]
            )
        ],
    )

    contents: list = [user_prompt]
    tool_calls_count = 0
    for _ in range(24):
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=contents,
            config=config,
        )
        candidate = response.candidates[0] if response.candidates else None
        if candidate is None or candidate.content is None:
            break
        contents.append(candidate.content)
        function_calls = [part.function_call for part in candidate.content.parts if part.function_call]
        if not function_calls:
            break
        response_parts = []
        for fc in function_calls:
            tool_calls_count += 1
            fn = tool_map.get(fc.name)
            args = dict(fc.args or {})
            if fc.name == "scan_expiring_batches":
                result = scan_expiring_batches(str(args.get("reference_date", reference_date.isoformat())))
            elif fc.name == "get_store_policy":
                result = get_store_policy(str(args.get("store_id", store_id)))
            elif fn is not None:
                result = fn(**args)
            else:
                result = {"error": f"Unknown tool: {fc.name}"}
            response_parts.append(
                types.Part.from_function_response(name=fc.name, response=result)
            )
        contents.append(types.Content(role="user", parts=response_parts))

    return created_proposals, scanned_count, tool_calls_count


def _run_deterministic_fallback(
    db: Session,
    audit_run: AuditRun,
    store_id: str,
    reference_date: date,
) -> tuple[list[LiquidationProposal], int]:
    scan_result = _scan_expiring_batches(db, reference_date.isoformat())
    scanned_count = scan_result["count"]
    created_proposals: list[LiquidationProposal] = []
    for item in scan_result["batches"]:
        eval_payload = _evaluate_liquidation_payload(db, item["batch_id"], store_id, reference_date)
        if "error" in eval_payload:
            continue
        proposal = _create_proposal_record(
            db=db,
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

    if settings.gemini_api_key.strip():
        try:
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(
                    _run_gemini_tool_loop,
                    db,
                    audit_run,
                    instruction,
                    store_id,
                    reference_date,
                )
                proposals, scanned_count, tool_calls_count = future.result(
                    timeout=settings.gemini_timeout_seconds
                )
            if proposals or scanned_count == 0:
                execution_mode = "GEMINI_HELIUM"
            else:
                fallback_reason = "No proposals generated by model"
        except FuturesTimeoutError:
            fallback_reason = "Gemini request timed out"
        except Exception as exc:
            fallback_reason = f"{type(exc).__name__}: {str(exc)[:180]}"

    if execution_mode != "GEMINI_HELIUM":
        fallback_proposals, fallback_scanned = _run_deterministic_fallback(
            db,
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
        "scanned_count": scanned_count,
        "created_proposals_count": len(proposals),
        "tool_calls_count": tool_calls_count,
        "elapsed_seconds": elapsed_seconds,
        "fallback_reason": fallback_reason,
    }
    db.commit()
    return audit_run, execution_mode, scanned_count, proposals
