from datetime import date
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.config import settings
from app.database import get_db
from app.deterministic import calculate_days_to_expiry, classify_batch_status
from app.models import Batch, Product, StorePolicy, User
from app.schemas import (
    BatchCreateRequest,
    BatchImportRequest,
    BatchImportResponse,
    BatchListResponse,
    BatchResponse,
    PolicyResponse,
    PolicyUpdateRequest,
    ProductListResponse,
    ProductResponse,
)
from app.security import get_current_user, get_optional_current_user
from app.seed import clear_owner_data, ensure_seed_user_and_policy, ensure_user_policy


router = APIRouter(tags=["inventory"])


def _resolve_owner_id(db: Session, current_user: User | None):
    if current_user is None:
        demo_user, _ = ensure_seed_user_and_policy(db)
        return demo_user.id
    return current_user.id


def _serialize_batch(batch: Batch, today: date) -> BatchResponse:
    effective_status = classify_batch_status(
        batch.expiry_date,
        batch.product.category,
        today,
        batch.status,
    )
    return BatchResponse(
        id=batch.id,
        product_id=batch.product_id,
        sku=batch.product.sku,
        product_name=batch.product.name,
        category=batch.product.category,
        batch_code=batch.batch_code,
        qty=batch.qty,
        cost_price=float(batch.product.cost_price),
        normal_price=float(batch.product.normal_price),
        current_price=float(batch.current_price),
        expiry_date=batch.expiry_date,
        days_to_expiry=calculate_days_to_expiry(batch.expiry_date, today),
        status=effective_status,
        last_price_change_at=batch.last_price_change_at,
    )


@router.get("/products", response_model=ProductListResponse)
def list_products(
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> ProductListResponse:
    owner_id = _resolve_owner_id(db, current_user)
    products = db.scalars(
        select(Product)
        .where(Product.owner_id == owner_id)
        .order_by(Product.category.asc(), Product.name.asc())
    ).all()
    items = [
        ProductResponse(
            id=p.id,
            sku=p.sku,
            name=p.name,
            category=p.category,
            cost_price=float(p.cost_price),
            normal_price=float(p.normal_price),
        )
        for p in products
    ]
    return ProductListResponse(items=items, total=len(items))


@router.get("/batches", response_model=BatchListResponse)
def list_batches(
    category: str | None = Query(default=None),
    batch_status: str | None = Query(default=None, alias="status"),
    sort: str = Query(default="expiry_date_asc"),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> BatchListResponse:
    owner_id = _resolve_owner_id(db, current_user)
    today = date.today()
    stmt = (
        select(Batch)
        .options(joinedload(Batch.product))
        .where(Batch.owner_id == owner_id)
    )
    if sort == "expiry_date_desc":
        stmt = stmt.order_by(Batch.expiry_date.desc())
    elif sort == "qty_desc":
        stmt = stmt.order_by(Batch.qty.desc())
    elif sort == "current_price_desc":
        stmt = stmt.order_by(Batch.current_price.desc())
    else:
        stmt = stmt.order_by(Batch.expiry_date.asc())

    batches = db.scalars(stmt).all()
    items: list[BatchResponse] = []
    for batch in batches:
        if category and category != "ALL" and batch.product.category != category:
            continue
        serialized = _serialize_batch(batch, today)
        if batch_status and batch_status != "ALL" and serialized.status != batch_status:
            continue
        items.append(serialized)

    return BatchListResponse(items=items, total=len(items))


@router.post("/batches", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
def create_batch(
    payload: BatchCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BatchResponse:
    product = db.scalar(
        select(Product).where(
            Product.id == payload.product_id,
            Product.owner_id == current_user.id,
        )
    )
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produk tidak ditemukan pada akun Anda.",
        )
    duplicate = db.scalar(
        select(Batch).where(
            Batch.owner_id == current_user.id,
            Batch.batch_code == payload.batch_code.strip(),
        )
    )
    if duplicate is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kode batch sudah digunakan.",
        )
    today = date.today()
    computed_status = classify_batch_status(payload.expiry_date, product.category, today)
    batch = Batch(
        owner_id=current_user.id,
        product_id=product.id,
        batch_code=payload.batch_code.strip(),
        qty=payload.qty,
        expiry_date=payload.expiry_date,
        current_price=Decimal(str(payload.current_price)).quantize(Decimal("0.01")),
        status=computed_status,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    batch.product = product
    return _serialize_batch(batch, today)


@router.post("/batches/clear")
def clear_batches(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    deleted_count = clear_owner_data(db, current_user.id)
    return {"status": "CLEARED", "deleted_batches": deleted_count}


@router.post("/batches/import", response_model=BatchImportResponse)
def import_batches(
    payload: BatchImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BatchImportResponse:
    today = date.today()
    inserted_products = 0
    inserted_batches = 0
    skipped_batches = 0
    errors: list[str] = []

    for index, row in enumerate(payload.rows, start=1):
        clean_sku = row.sku.strip().upper()
        clean_batch = row.batch_code.strip().upper()
        if row.normal_price < row.cost_price:
            errors.append(f"Baris {index} ({clean_batch}): harga normal lebih kecil dari HPP.")
            skipped_batches += 1
            continue

        product = db.scalar(
            select(Product).where(
                Product.owner_id == current_user.id,
                Product.sku == clean_sku,
            )
        )
        if product is None:
            product = Product(
                owner_id=current_user.id,
                sku=clean_sku,
                name=row.product_name.strip(),
                category=row.category,
                cost_price=Decimal(str(row.cost_price)).quantize(Decimal("0.01")),
                normal_price=Decimal(str(row.normal_price)).quantize(Decimal("0.01")),
                is_returnable=row.is_returnable,
            )
            db.add(product)
            db.flush()
            inserted_products += 1

        duplicate_batch = db.scalar(
            select(Batch).where(
                Batch.owner_id == current_user.id,
                Batch.batch_code == clean_batch,
            )
        )
        if duplicate_batch is not None:
            errors.append(f"Baris {index} ({clean_batch}): kode batch sudah ada, dilewati.")
            skipped_batches += 1
            continue

        computed_status = classify_batch_status(row.expiry_date, product.category, today)
        batch = Batch(
            owner_id=current_user.id,
            product_id=product.id,
            batch_code=clean_batch,
            qty=row.qty,
            expiry_date=row.expiry_date,
            current_price=Decimal(str(row.normal_price)).quantize(Decimal("0.01")),
            status=computed_status,
        )
        db.add(batch)
        db.flush()
        inserted_batches += 1

    db.commit()
    return BatchImportResponse(
        inserted_products=inserted_products,
        inserted_batches=inserted_batches,
        skipped_batches=skipped_batches,
        errors=errors,
    )


@router.get("/policy", response_model=PolicyResponse)
def get_policy(
    store_id: str = Query(default=settings.default_store_id),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    owner_id = _resolve_owner_id(db, current_user)
    policy = ensure_user_policy(db, owner_id, store_id)
    db.commit()
    return PolicyResponse(
        id=policy.id,
        store_id=policy.store_id,
        min_margin_pct=float(policy.min_margin_pct),
        max_discount_pct=float(policy.max_discount_pct),
        return_charge_pct=float(policy.return_charge_pct),
        cooldown_hours=policy.cooldown_hours,
    )


@router.patch("/policy", response_model=PolicyResponse)
def update_policy(
    payload: PolicyUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    policy = ensure_user_policy(db, current_user.id, payload.store_id)
    policy.min_margin_pct = Decimal(str(payload.min_margin_pct)).quantize(Decimal("0.01"))
    policy.max_discount_pct = Decimal(str(payload.max_discount_pct)).quantize(Decimal("0.01"))
    policy.return_charge_pct = Decimal(str(payload.return_charge_pct)).quantize(Decimal("0.01"))
    policy.cooldown_hours = payload.cooldown_hours
    db.commit()
    db.refresh(policy)
    return PolicyResponse(
        id=policy.id,
        store_id=policy.store_id,
        min_margin_pct=float(policy.min_margin_pct),
        max_discount_pct=float(policy.max_discount_pct),
        return_charge_pct=float(policy.return_charge_pct),
        cooldown_hours=policy.cooldown_hours,
    )
