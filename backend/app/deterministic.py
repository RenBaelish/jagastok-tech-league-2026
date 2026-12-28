from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal


CATEGORY_CUTOFF_DAYS: dict[str, int] = {
    "BAKERY": 1,
    "DAIRY": 7,
    "PACKAGED": 30,
    "LONG_SHELF": 60,
}

LOCKED_OPERATIONAL_STATUSES: set[str] = {
    "MARKDOWN_ACTIVE",
    "RETURN_PENDING",
    "QUARANTINED",
}


def format_idr(amount: float | Decimal) -> str:
    return f"Rp {round(float(amount)):,}".replace(",", ".")


@dataclass(frozen=True)
class LiquidationEvaluation:
    batch_id: str
    days_to_expiry: int
    effective_status: str
    p_min: float
    proposed_price: float
    proposed_discount_pct: float
    return_cost_estimate: float
    discount_margin_loss: float
    in_cooldown: bool
    hours_since_last_change: float | None
    recommended_route: str
    rationale: str


def calculate_days_to_expiry(expiry_date: date, reference_date: date) -> int:
    return (expiry_date - reference_date).days


def classify_batch_status(
    expiry_date: date,
    category: str,
    reference_date: date,
    current_status: str | None = None,
) -> str:
    if current_status in LOCKED_OPERATIONAL_STATUSES:
        return current_status
    days_to_expiry = calculate_days_to_expiry(expiry_date, reference_date)
    cutoff_days = CATEGORY_CUTOFF_DAYS.get(category, 30)
    if days_to_expiry < 0:
        return "EXPIRED"
    if days_to_expiry <= cutoff_days:
        return "CRITICAL"
    if days_to_expiry <= cutoff_days * 2:
        return "EXPIRING_SOON"
    return "SAFE"


def calculate_min_safe_price(cost_price: float | Decimal, min_margin_pct: float | Decimal) -> float:
    cost = float(cost_price)
    margin = float(min_margin_pct)
    divisor = max(0.01, 1.0 - (margin / 100.0))
    return round(cost / divisor, 2)


def calculate_cooldown_state(
    last_price_change_at: datetime | None,
    cooldown_hours: int,
    now_utc: datetime | None = None,
) -> tuple[bool, float | None]:
    if last_price_change_at is None:
        return False, None
    current_time = now_utc or datetime.now(timezone.utc)
    changed_at = last_price_change_at
    if changed_at.tzinfo is None:
        changed_at = changed_at.replace(tzinfo=timezone.utc)
    elapsed_hours = max(0.0, (current_time - changed_at).total_seconds() / 3600.0)
    return elapsed_hours < float(cooldown_hours), round(elapsed_hours, 2)


def evaluate_batch_economics(
    batch_id: str,
    category: str,
    qty: int,
    expiry_date: date,
    cost_price: float | Decimal,
    normal_price: float | Decimal,
    current_status: str,
    last_price_change_at: datetime | None,
    min_margin_pct: float | Decimal,
    max_discount_pct: float | Decimal,
    return_charge_pct: float | Decimal,
    cooldown_hours: int,
    reference_date: date | None = None,
    now_utc: datetime | None = None,
    is_returnable: bool = True,
) -> LiquidationEvaluation:
    ref_date = reference_date or date.today()
    days_to_expiry = calculate_days_to_expiry(expiry_date, ref_date)
    effective_status = classify_batch_status(expiry_date, category, ref_date, current_status)
    cost = float(cost_price)
    normal = float(normal_price)
    min_margin = float(min_margin_pct)
    max_disc = float(max_discount_pct)
    return_pct = float(return_charge_pct)
    p_min = calculate_min_safe_price(cost, min_margin)
    in_cooldown, hours_since_change = calculate_cooldown_state(last_price_change_at, cooldown_hours, now_utc)

    if days_to_expiry < 0:
        return LiquidationEvaluation(
            batch_id=batch_id,
            days_to_expiry=days_to_expiry,
            effective_status="EXPIRED",
            p_min=p_min,
            proposed_price=0.0,
            proposed_discount_pct=0.0,
            return_cost_estimate=0.0,
            discount_margin_loss=0.0,
            in_cooldown=in_cooldown,
            hours_since_last_change=hours_since_change,
            recommended_route="QUARANTINE",
            rationale=(
                f"Batch sudah melewati tanggal kedaluwarsa ({abs(days_to_expiry)} hari lalu). "
                "Tidak dapat diretur maupun dijual, wajib segera dikarantina dari area penjualan."
            ),
        )

    p_max_disc = normal * (1.0 - (max_disc / 100.0))
    safe_floor = max(p_min, p_max_disc)
    proposed_price = round(min(normal, safe_floor), 2)
    proposed_discount_pct = round(max(0.0, ((normal - proposed_price) / normal) * 100.0), 2) if normal > 0 else 0.0
    discount_margin_loss = round(max(0.0, (normal - proposed_price) * qty), 2)

    if not is_returnable:
        cooldown_note = (
            f" Catatan: batch masih dalam masa jeda ubah harga ({hours_since_change:.1f} jam dari {cooldown_hours} jam)."
            if in_cooldown and hours_since_change is not None
            else ""
        )
        return LiquidationEvaluation(
            batch_id=batch_id,
            days_to_expiry=days_to_expiry,
            effective_status=effective_status,
            p_min=p_min,
            proposed_price=proposed_price,
            proposed_discount_pct=proposed_discount_pct,
            return_cost_estimate=0.0,
            discount_margin_loss=discount_margin_loss,
            in_cooldown=in_cooldown,
            hours_since_last_change=hours_since_change,
            recommended_route="CLEARANCE_DISCOUNT",
            rationale=(
                f"Produk tidak memiliki fasilitas retur supplier (beli putus / segar). "
                f"Diskon clearance {proposed_discount_pct:.2f}% ke {format_idr(proposed_price)} direkomendasikan "
                f"dengan estimasi penurunan margin {format_idr(discount_margin_loss)} dan tetap di atas batas aman "
                f"{format_idr(p_min)}.{cooldown_note}"
            ),
        )

    return_cost_estimate = round(cost * qty * (return_pct / 100.0), 2)

    if in_cooldown:
        recommended_route = "RETURN_SUPPLIER"
        rationale = (
            f"Batch masih dalam masa jeda perubahan harga ({hours_since_change:.1f} jam < {cooldown_hours} jam). "
            f"Retur supplier direkomendasikan untuk menghindari biaya ubah harga berulang dengan estimasi biaya retur "
            f"{format_idr(return_cost_estimate)} dibanding kehilangan margin diskon {format_idr(discount_margin_loss)}."
        )
    elif return_cost_estimate <= discount_margin_loss:
        recommended_route = "RETURN_SUPPLIER"
        rationale = (
            f"Biaya retur supplier ({format_idr(return_cost_estimate)}) lebih rendah atau setara dengan "
            f"kehilangan margin diskon ({format_idr(discount_margin_loss)}) pada batas harga aman {format_idr(p_min)}. "
            "Rute retur supplier dipilih untuk menjaga margin kotor toko."
        )
    else:
        recommended_route = "CLEARANCE_DISCOUNT"
        rationale = (
            f"Kehilangan margin diskon ({format_idr(discount_margin_loss)}) lebih rendah daripada "
            f"biaya retur supplier ({format_idr(return_cost_estimate)}). "
            f"Diskon {proposed_discount_pct:.2f}% ke {format_idr(proposed_price)} tetap di atas batas aman {format_idr(p_min)}."
        )

    return LiquidationEvaluation(
        batch_id=batch_id,
        days_to_expiry=days_to_expiry,
        effective_status=effective_status,
        p_min=p_min,
        proposed_price=proposed_price,
        proposed_discount_pct=proposed_discount_pct,
        return_cost_estimate=return_cost_estimate,
        discount_margin_loss=discount_margin_loss,
        in_cooldown=in_cooldown,
        hours_since_last_change=hours_since_change,
        recommended_route=recommended_route,
        rationale=rationale,
    )
