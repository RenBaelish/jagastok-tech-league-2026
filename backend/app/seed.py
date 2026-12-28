from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from app.config import settings
from app.deterministic import classify_batch_status
from app.models import AuditRun, Batch, ExecutionLog, LiquidationProposal, Product, StorePolicy, User
from app.security import hash_password


SEED_PRODUCTS: list[dict] = [
    {
        "sku": "BKR-RTM-001",
        "name": "Roti Tawar Gandum 400g",
        "category": "BAKERY",
        "cost_price": Decimal("11500.00"),
        "normal_price": Decimal("18500.00"),
    },
    {
        "sku": "BKR-CRS-002",
        "name": "Croissant Butter Pack 4pcs",
        "category": "BAKERY",
        "cost_price": Decimal("16000.00"),
        "normal_price": Decimal("28000.00"),
        "is_returnable": False,
    },
    {
        "sku": "DRY-MLK-001",
        "name": "Susu UHT Full Cream 1L",
        "category": "DAIRY",
        "cost_price": Decimal("14000.00"),
        "normal_price": Decimal("21000.00"),
    },
    {
        "sku": "DRY-YGT-002",
        "name": "Greek Yogurt Plain 450g",
        "category": "DAIRY",
        "cost_price": Decimal("28000.00"),
        "normal_price": Decimal("42000.00"),
        "is_returnable": False,
    },
    {
        "sku": "PKG-BSK-001",
        "name": "Biskuit Oat Madu 250g",
        "category": "PACKAGED",
        "cost_price": Decimal("12000.00"),
        "normal_price": Decimal("19500.00"),
    },
    {
        "sku": "PKG-KPI-002",
        "name": "Kopi Drip Arabika 10pcs",
        "category": "PACKAGED",
        "cost_price": Decimal("32000.00"),
        "normal_price": Decimal("52000.00"),
    },
    {
        "sku": "LGS-MNY-001",
        "name": "Minyak Goreng Kelapa 2L",
        "category": "LONG_SHELF",
        "cost_price": Decimal("34000.00"),
        "normal_price": Decimal("45000.00"),
    },
    {
        "sku": "LGS-KCP-002",
        "name": "Kecap Manis Organik 600ml",
        "category": "LONG_SHELF",
        "cost_price": Decimal("19000.00"),
        "normal_price": Decimal("29000.00"),
    },
]


def _build_seed_batches(today: date, now_utc: datetime) -> list[dict]:
    return [
        {
            "sku": "BKR-RTM-001",
            "batch_code": "BCH-BKR-001",
            "qty": 18,
            "expiry_date": today - timedelta(days=2),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "BKR-CRS-002",
            "batch_code": "BCH-BKR-002",
            "qty": 15,
            "expiry_date": today + timedelta(days=1),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": now_utc - timedelta(hours=6),
        },
        {
            "sku": "BKR-RTM-001",
            "batch_code": "BCH-BKR-003",
            "qty": 24,
            "expiry_date": today + timedelta(days=2),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "DRY-MLK-001",
            "batch_code": "BCH-DRY-001",
            "qty": 45,
            "expiry_date": today + timedelta(days=4),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "DRY-YGT-002",
            "batch_code": "BCH-DRY-002",
            "qty": 20,
            "expiry_date": today + timedelta(days=6),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "DRY-MLK-001",
            "batch_code": "BCH-DRY-003",
            "qty": 60,
            "expiry_date": today + timedelta(days=12),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "DRY-YGT-002",
            "batch_code": "BCH-DRY-004",
            "qty": 32,
            "expiry_date": today + timedelta(days=25),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "PKG-BSK-001",
            "batch_code": "BCH-PKG-001",
            "qty": 80,
            "expiry_date": today + timedelta(days=18),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "PKG-KPI-002",
            "batch_code": "BCH-PKG-002",
            "qty": 28,
            "expiry_date": today + timedelta(days=48),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "PKG-BSK-001",
            "batch_code": "BCH-PKG-003",
            "qty": 120,
            "expiry_date": today + timedelta(days=110),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "LGS-MNY-001",
            "batch_code": "BCH-LGS-001",
            "qty": 40,
            "expiry_date": today + timedelta(days=42),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
        {
            "sku": "LGS-KCP-002",
            "batch_code": "BCH-LGS-002",
            "qty": 75,
            "expiry_date": today + timedelta(days=190),
            "price_factor": Decimal("1.00"),
            "last_price_change_at": None,
        },
    ]


def ensure_seed_user_and_policy(db: Session) -> tuple[User, StorePolicy]:
    user = db.scalar(select(User).where(User.email == settings.demo_manager_email))
    if user is None:
        user = User(
            email=settings.demo_manager_email,
            password_hash=hash_password(settings.demo_manager_password),
            role="STORE_MANAGER",
            name=settings.demo_manager_name,
        )
        db.add(user)
        db.flush()

    policy = db.scalar(select(StorePolicy).where(StorePolicy.store_id == settings.default_store_id))
    if policy is None:
        policy = StorePolicy(
            store_id=settings.default_store_id,
            min_margin_pct=Decimal("5.00"),
            max_discount_pct=Decimal("30.00"),
            return_charge_pct=Decimal("2.50"),
            cooldown_hours=24,
        )
        db.add(policy)
        db.flush()

    return user, policy


def seed_database_if_empty(db: Session) -> None:
    ensure_seed_user_and_policy(db)
    existing_product = db.scalar(select(Product).limit(1))
    if existing_product is not None:
        db.commit()
        return
    _insert_products_and_batches(db)
    db.commit()


def reset_demo_data(db: Session) -> tuple[int, int]:
    ensure_seed_user_and_policy(db)
    db.execute(delete(ExecutionLog))
    db.execute(delete(LiquidationProposal))
    db.execute(delete(AuditRun))
    db.execute(delete(Batch))
    db.execute(delete(Product))
    policy = db.scalar(select(StorePolicy).where(StorePolicy.store_id == settings.default_store_id))
    if policy is not None:
        policy.min_margin_pct = Decimal("5.00")
        policy.max_discount_pct = Decimal("30.00")
        policy.return_charge_pct = Decimal("2.50")
        policy.cooldown_hours = 24
    db.flush()
    products_count, batches_count = _insert_products_and_batches(db)
    db.commit()
    return products_count, batches_count


def _insert_products_and_batches(db: Session) -> tuple[int, int]:
    sku_map: dict[str, Product] = {}
    for item in SEED_PRODUCTS:
        product = Product(
            sku=item["sku"],
            name=item["name"],
            category=item["category"],
            cost_price=item["cost_price"],
            normal_price=item["normal_price"],
            is_returnable=item.get("is_returnable", True),
        )
        db.add(product)
        db.flush()
        sku_map[product.sku] = product

    today = date.today()
    now_utc = datetime.now(timezone.utc)
    batch_rows = _build_seed_batches(today, now_utc)
    for row in batch_rows:
        product = sku_map[row["sku"]]
        status = classify_batch_status(row["expiry_date"], product.category, today)
        batch = Batch(
            product_id=product.id,
            batch_code=row["batch_code"],
            qty=row["qty"],
            expiry_date=row["expiry_date"],
            current_price=(product.normal_price * row["price_factor"]).quantize(Decimal("0.01")),
            status=status,
            last_price_change_at=row["last_price_change_at"],
        )
        db.add(batch)

    db.flush()
    return len(SEED_PRODUCTS), len(batch_rows)
