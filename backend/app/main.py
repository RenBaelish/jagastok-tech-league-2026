from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.config import get_cors_origin_list, settings
from app.database import Base, SessionLocal, engine
from app.routers import agent, auth, dashboard, inventory, proposals, raw_data
from app.seed import seed_database_if_empty


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE products ADD COLUMN IF NOT EXISTS is_returnable BOOLEAN NOT NULL DEFAULT TRUE")
        )
        connection.execute(
            text("ALTER TABLE store_policies ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id)")
        )
        connection.execute(
            text("ALTER TABLE products ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id)")
        )
        connection.execute(
            text("ALTER TABLE batches ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id)")
        )
        connection.execute(
            text("ALTER TABLE store_policies DROP CONSTRAINT IF EXISTS store_policies_store_id_key")
        )
        connection.execute(
            text("ALTER TABLE products DROP CONSTRAINT IF EXISTS products_sku_key")
        )
        connection.execute(
            text("DROP INDEX IF EXISTS ix_products_sku")
        )
        connection.execute(
            text("ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_batch_code_key")
        )
        connection.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_policy_owner_store_idx "
                "ON store_policies (owner_id, store_id)"
            )
        )
        connection.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_product_owner_sku_idx "
                "ON products (owner_id, sku)"
            )
        )
        connection.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_batch_owner_code_idx "
                "ON batches (owner_id, batch_code)"
            )
        )
    with SessionLocal() as db:
        seed_database_if_empty(db)
        raw_data.seed_demo_raw_records_if_empty(db)
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origin_list(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict:
    return {"status": "ok", "service": "jagastok-backend"}


app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(dashboard.router, prefix=settings.api_prefix)
app.include_router(inventory.router, prefix=settings.api_prefix)
app.include_router(agent.router, prefix=settings.api_prefix)
app.include_router(proposals.router, prefix=settings.api_prefix)
app.include_router(raw_data.router, prefix=settings.api_prefix)
