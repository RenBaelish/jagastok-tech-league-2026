import random
import time
from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session
from app.database import get_db
from app.deterministic import classify_batch_status
from app.models import Batch, Product, RawStockRecord, User
from app.security import get_current_user, get_optional_current_user
from app.seed import clear_owner_data, ensure_seed_user_and_policy


router = APIRouter(prefix="/raw-data", tags=["raw-data"])

RAW_CATALOG = [
    ("BKR-RTM-001", "Roti Tawar Gandum 400g", "BAKERY", Decimal("11500.00"), Decimal("18500.00"), True, -2),
    ("BKR-CRS-002", "Croissant Butter Pack 4pcs", "BAKERY", Decimal("16000.00"), Decimal("28000.00"), False, 1),
    ("BKR-BGL-003", "Bagel Sesame Pack 4pcs", "BAKERY", Decimal("15000.00"), Decimal("25000.00"), False, 2),
    ("DRY-MLK-001", "Susu UHT Full Cream 1L", "DAIRY", Decimal("14000.00"), Decimal("21000.00"), True, 4),
    ("DRY-YGT-002", "Greek Yogurt Plain 450g", "DAIRY", Decimal("28000.00"), Decimal("42000.00"), False, 6),
    ("DRY-KFR-003", "Kefir Plain 500ml", "DAIRY", Decimal("24000.00"), Decimal("36000.00"), False, 12),
    ("PKG-BSK-001", "Biskuit Oat Madu 250g", "PACKAGED", Decimal("12000.00"), Decimal("19500.00"), True, 18),
    ("PKG-KPI-002", "Kopi Drip Arabika 10pcs", "PACKAGED", Decimal("32000.00"), Decimal("52000.00"), True, 45),
    ("LGS-MNY-001", "Minyak Goreng Kelapa 2L", "LONG_SHELF", Decimal("34000.00"), Decimal("45000.00"), True, 42),
    ("LGS-KCP-002", "Kecap Manis Organik 600ml", "LONG_SHELF", Decimal("19000.00"), Decimal("29000.00"), True, 180),
]

SOURCE_NOTES = [
    "Penerimaan gudang pagi",
    "Scan rak display A",
    "Restock shift siang",
    "Audit manual PJR",
    "Penerimaan supplier",
]


class RawGenerateRequest(BaseModel):
    count: int = Field(default=1000, ge=10, le=5000)
    replace_existing: bool = True


class RawAggregateRequest(BaseModel):
    replace_existing_batches: bool = True


def _resolve_owner_id(db: Session, current_user: User | None):
    if current_user is None:
        demo_user, _ = ensure_seed_user_and_policy(db)
        return demo_user.id
    return current_user.id


@router.get("")
def list_raw_records(
    limit: int = Query(default=25, ge=5, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> dict:
    owner_id = _resolve_owner_id(db, current_user)
    total_rows = db.scalar(
        select(func.count(RawStockRecord.id)).where(RawStockRecord.owner_id == owner_id)
    ) or 0
    total_units = db.scalar(
        select(func.coalesce(func.sum(RawStockRecord.unit_qty), 0)).where(RawStockRecord.owner_id == owner_id)
    ) or 0
    grouped_count = db.scalar(
        select(func.count()).select_from(
            select(RawStockRecord.sku, RawStockRecord.expiry_date)
            .where(RawStockRecord.owner_id == owner_id)
            .group_by(RawStockRecord.sku, RawStockRecord.expiry_date)
            .subquery()
        )
    ) or 0
    rows = db.scalars(
        select(RawStockRecord)
        .where(RawStockRecord.owner_id == owner_id)
        .order_by(RawStockRecord.record_code.asc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "total_rows": int(total_rows),
        "total_units": int(total_units),
        "distinct_groups": int(grouped_count),
        "items": [
            {
                "id": str(r.id),
                "record_code": r.record_code,
                "sku": r.sku,
                "product_name": r.product_name,
                "category": r.category,
                "cost_price": float(r.cost_price),
                "normal_price": float(r.normal_price),
                "expiry_date": r.expiry_date.isoformat(),
                "unit_qty": r.unit_qty,
                "is_returnable": r.is_returnable,
                "source_note": r.source_note,
            }
            for r in rows
        ],
    }


@router.post("/generate")
def generate_raw_records(
    payload: RawGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    started = time.monotonic()
    if payload.replace_existing:
        db.execute(delete(RawStockRecord).where(RawStockRecord.owner_id == current_user.id))
        db.flush()

    today = date.today()
    rng = random.Random(42)
    objects: list[RawStockRecord] = []
    for index in range(1, payload.count + 1):
        sku, name, category, cost_price, normal_price, is_returnable, day_offset = rng.choice(RAW_CATALOG)
        objects.append(
            RawStockRecord(
                owner_id=current_user.id,
                record_code=f"TXN-{index:04d}",
                sku=sku,
                product_name=name,
                category=category,
                cost_price=cost_price,
                normal_price=normal_price,
                expiry_date=today + timedelta(days=day_offset),
                unit_qty=rng.randint(1, 3),
                is_returnable=is_returnable,
                source_note=rng.choice(SOURCE_NOTES),
            )
        )
    db.bulk_save_objects(objects)
    db.commit()
    elapsed_ms = round((time.monotonic() - started) * 1000, 1)
    return {
        "status": "GENERATED",
        "rows_generated": payload.count,
        "elapsed_ms": elapsed_ms,
    }


@router.post("/aggregate")
def aggregate_raw_records(
    payload: RawAggregateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    started = time.monotonic()
    raw_rows_count = db.scalar(
        select(func.count(RawStockRecord.id)).where(RawStockRecord.owner_id == current_user.id)
    ) or 0
    if raw_rows_count == 0:
        return {
            "status": "EMPTY",
            "raw_rows_scanned": 0,
            "aggregated_batches": 0,
            "total_units": 0,
            "elapsed_ms": 0.0,
        }

    if payload.replace_existing_batches:
        clear_owner_data(db, current_user.id)

    grouped = db.execute(
        select(
            RawStockRecord.sku,
            RawStockRecord.product_name,
            RawStockRecord.category,
            RawStockRecord.cost_price,
            RawStockRecord.normal_price,
            RawStockRecord.expiry_date,
            RawStockRecord.is_returnable,
            func.sum(RawStockRecord.unit_qty).label("total_qty"),
        )
        .where(RawStockRecord.owner_id == current_user.id)
        .group_by(
            RawStockRecord.sku,
            RawStockRecord.product_name,
            RawStockRecord.category,
            RawStockRecord.cost_price,
            RawStockRecord.normal_price,
            RawStockRecord.expiry_date,
            RawStockRecord.is_returnable,
        )
        .order_by(RawStockRecord.expiry_date.asc(), RawStockRecord.sku.asc())
    ).all()

    today = date.today()
    sku_map: dict[str, Product] = {}
    created_batches = 0
    total_units = 0

    for idx, row in enumerate(grouped, start=1):
        product = sku_map.get(row.sku)
        if product is None:
            product = db.scalar(
                select(Product).where(Product.owner_id == current_user.id, Product.sku == row.sku)
            )
        if product is None:
            product = Product(
                owner_id=current_user.id,
                sku=row.sku,
                name=row.product_name,
                category=row.category,
                cost_price=row.cost_price,
                normal_price=row.normal_price,
                is_returnable=row.is_returnable,
            )
            db.add(product)
            db.flush()
        sku_map[row.sku] = product

        batch_code = f"AGG-{row.category[:3]}-{idx:03d}"
        existing_batch = db.scalar(
            select(Batch).where(Batch.owner_id == current_user.id, Batch.batch_code == batch_code)
        )
        qty_int = int(row.total_qty)
        total_units += qty_int
        computed_status = classify_batch_status(row.expiry_date, row.category, today)

        if existing_batch is not None:
            existing_batch.qty = qty_int
            existing_batch.status = computed_status
            existing_batch.expiry_date = row.expiry_date
        else:
            db.add(
                Batch(
                    owner_id=current_user.id,
                    product_id=product.id,
                    batch_code=batch_code,
                    qty=qty_int,
                    expiry_date=row.expiry_date,
                    current_price=row.normal_price,
                    status=computed_status,
                )
            )
            created_batches += 1

    db.commit()
    elapsed_ms = round((time.monotonic() - started) * 1000, 1)
    return {
        "status": "AGGREGATED",
        "raw_rows_scanned": int(raw_rows_count),
        "aggregated_batches": created_batches,
        "total_units": total_units,
        "elapsed_ms": elapsed_ms,
    }


def seed_demo_raw_records_if_empty(db: Session) -> None:
    demo_user, _ = ensure_seed_user_and_policy(db)
    existing = db.scalar(
        select(RawStockRecord.id).where(RawStockRecord.owner_id == demo_user.id).limit(1)
    )
    if existing is not None:
        return
    today = date.today()
    rng = random.Random(42)
    objects: list[RawStockRecord] = []
    for index in range(1, 1001):
        sku, name, category, cost_price, normal_price, is_returnable, day_offset = rng.choice(RAW_CATALOG)
        objects.append(
            RawStockRecord(
                owner_id=demo_user.id,
                record_code=f"TXN-{index:04d}",
                sku=sku,
                product_name=name,
                category=category,
                cost_price=cost_price,
                normal_price=normal_price,
                expiry_date=today + timedelta(days=day_offset),
                unit_qty=rng.randint(1, 3),
                is_returnable=is_returnable,
                source_note=rng.choice(SOURCE_NOTES),
            )
        )
    db.bulk_save_objects(objects)
    db.commit()


@router.post("/clear")
def clear_raw_records(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    db.execute(delete(RawStockRecord).where(RawStockRecord.owner_id == current_user.id))
    db.commit()
    return {"status": "CLEARED"}
