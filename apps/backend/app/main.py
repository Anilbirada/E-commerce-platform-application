from contextlib import asynccontextmanager
import logging
from pathlib import Path
import threading
import time
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import inspect, text

logger = logging.getLogger("adhya.perf")

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine, ensure_performance_indexes
from app.core.perf import get_request_db_metrics, record_request_metric, reset_request_db_metrics
from app.core.seed import seed_initial_data
import app.models  # noqa: F401
from app.api.v1 import (
    admin_ai,
    ai_pricing,
    auth,
    b2b_delivery,
    cart_checkout,
    catalogue,
    catalogue_manager,
    customers,
    customization,
    enterprise_admin,
    health,
    inventory,
    notifications as notifications_router,
    orders_payments,
    printing,
    settings as settings_router,
    trending as trending_router,
    homepage as homepage_router,
)

settings = get_settings()


def _ensure_catalogue_columns() -> None:
    """Safely add new catalogue provenance/import columns to existing tables without data loss."""
    inspector = inspect(engine)
    if "products" in inspector.get_table_names():
        existing_cols = {c["name"] for c in inspector.get_columns("products")}
        alter_stmts = {
            "online_reference_price": "ALTER TABLE products ADD COLUMN online_reference_price NUMERIC(12, 2)",
            "model_number": "ALTER TABLE products ADD COLUMN model_number VARCHAR(120)",
            "pack_size": "ALTER TABLE products ADD COLUMN pack_size VARCHAR(100)",
            "country_of_origin": "ALTER TABLE products ADD COLUMN country_of_origin VARCHAR(100)",
            "source_url": "ALTER TABLE products ADD COLUMN source_url VARCHAR(600)",
            "source_name": "ALTER TABLE products ADD COLUMN source_name VARCHAR(200)",
            "price_verified_at": "ALTER TABLE products ADD COLUMN price_verified_at TIMESTAMP",
            "image_rights_status": "ALTER TABLE products ADD COLUMN image_rights_status VARCHAR(64) DEFAULT 'awaiting_permission' NOT NULL",
            "verification_status": "ALTER TABLE products ADD COLUMN verification_status VARCHAR(32) DEFAULT 'pending_review' NOT NULL",
            "publication_status": "ALTER TABLE products ADD COLUMN publication_status VARCHAR(32) DEFAULT 'draft' NOT NULL",
            "import_batch_id": "ALTER TABLE products ADD COLUMN import_batch_id INTEGER",
        }
        with engine.begin() as conn:
            for col, sql in alter_stmts.items():
                if col not in existing_cols:
                    conn.execute(text(sql))

    if "product_images" in inspector.get_table_names():
        existing_img_cols = {c["name"] for c in inspector.get_columns("product_images")}
        img_alters = {
            "source_website": "ALTER TABLE product_images ADD COLUMN source_website VARCHAR(255)",
            "source_page": "ALTER TABLE product_images ADD COLUMN source_page VARCHAR(600)",
            "usage_permission_status": "ALTER TABLE product_images ADD COLUMN usage_permission_status VARCHAR(64) DEFAULT 'reference_only_awaiting_permission' NOT NULL",
            "image_type": "ALTER TABLE product_images ADD COLUMN image_type VARCHAR(32) DEFAULT 'primary' NOT NULL",
            "uploaded_at": "ALTER TABLE product_images ADD COLUMN uploaded_at TIMESTAMP",
        }
        with engine.begin() as conn:
            for col, sql in img_alters.items():
                if col not in existing_img_cols:
                    conn.execute(text(sql))

    extra_alters = {
        "users": {
            "customer_type": "ALTER TABLE users ADD COLUMN customer_type VARCHAR(32) DEFAULT 'individual' NOT NULL",
        },
        "business_settings": {
            "upi_qr_image_url": "ALTER TABLE business_settings ADD COLUMN upi_qr_image_url VARCHAR(500)",
            "upi_payment_instructions": "ALTER TABLE business_settings ADD COLUMN upi_payment_instructions TEXT",
            "google_maps_url": "ALTER TABLE business_settings ADD COLUMN google_maps_url VARCHAR(500)",
        },
        "payments": {
            "upi_reference": "ALTER TABLE payments ADD COLUMN upi_reference VARCHAR(128)",
            "verification_notes": "ALTER TABLE payments ADD COLUMN verification_notes TEXT",
            "verified_by_id": "ALTER TABLE payments ADD COLUMN verified_by_id INTEGER",
            "verified_at": "ALTER TABLE payments ADD COLUMN verified_at TIMESTAMP",
        },
        "printing_price_rules": {
            "pricing_basis": "ALTER TABLE printing_price_rules ADD COLUMN pricing_basis VARCHAR(32) DEFAULT 'per_page' NOT NULL",
            "service_name": "ALTER TABLE printing_price_rules ADD COLUMN service_name VARCHAR(150)",
            "requires_business_confirmation": "ALTER TABLE printing_price_rules ADD COLUMN requires_business_confirmation BOOLEAN DEFAULT FALSE NOT NULL",
        },
        "order_items": {
            "item_status": "ALTER TABLE order_items ADD COLUMN item_status VARCHAR(32) DEFAULT 'pending' NOT NULL",
            "processed_qty": "ALTER TABLE order_items ADD COLUMN processed_qty INTEGER DEFAULT 0 NOT NULL",
            "packed_qty": "ALTER TABLE order_items ADD COLUMN packed_qty INTEGER DEFAULT 0 NOT NULL",
            "shipped_qty": "ALTER TABLE order_items ADD COLUMN shipped_qty INTEGER DEFAULT 0 NOT NULL",
            "delivered_qty": "ALTER TABLE order_items ADD COLUMN delivered_qty INTEGER DEFAULT 0 NOT NULL",
            "cancelled_qty": "ALTER TABLE order_items ADD COLUMN cancelled_qty INTEGER DEFAULT 0 NOT NULL",
            "returned_qty": "ALTER TABLE order_items ADD COLUMN returned_qty INTEGER DEFAULT 0 NOT NULL",
            "cancellation_reason": "ALTER TABLE order_items ADD COLUMN cancellation_reason VARCHAR(255)",
            "refund_amount": "ALTER TABLE order_items ADD COLUMN refund_amount NUMERIC(12, 2) DEFAULT 0.00 NOT NULL",
        },
        "invoices": {
            "invoice_type": "ALTER TABLE invoices ADD COLUMN invoice_type VARCHAR(32) DEFAULT 'retail' NOT NULL",
            "status": "ALTER TABLE invoices ADD COLUMN status VARCHAR(32) DEFAULT 'issued' NOT NULL",
            "credit_note_number": "ALTER TABLE invoices ADD COLUMN credit_note_number VARCHAR(64)",
            "parent_invoice_id": "ALTER TABLE invoices ADD COLUMN parent_invoice_id INTEGER",
            "issued_by_id": "ALTER TABLE invoices ADD COLUMN issued_by_id INTEGER",
            "issued_at": "ALTER TABLE invoices ADD COLUMN issued_at TIMESTAMP WITH TIME ZONE",
        },
    }
    table_names = set(inspector.get_table_names())
    for tbl, cols_map in extra_alters.items():
        if tbl in table_names:
            existing = {c["name"] for c in inspector.get_columns(tbl)}
            with engine.begin() as conn:
                for col, sql in cols_map.items():
                    if col not in existing:
                        conn.execute(text(sql))


def _is_postgres_schema_ready() -> bool:
    """Fast 1-query check so PostgreSQL cold starts skip redundant 70-table DDL/seeding introspection."""
    if settings.normalized_database_url.startswith("sqlite"):
        return False
    try:
        with engine.connect() as conn:
            bs = conn.execute(text("SELECT 1 FROM business_settings LIMIT 1")).first()
            bz = conn.execute(text("SELECT 1 FROM bengaluru_zones LIMIT 1")).first()
            # Ensure trending & homepage CMS tables also exist before skipping create_all
            conn.execute(text("SELECT 1 FROM trending_configs LIMIT 1")).first()
            conn.execute(text("SELECT 1 FROM homepage_section_configs LIMIT 1")).first()
            return bs is not None and bz is not None
    except Exception:
        return False


def _prewarm_storefront_cache() -> None:
    """Ensure composite indexes, one-time owner baseline stock (20), and warm public storefront caches."""
    try:
        ensure_performance_indexes()
    except Exception as exc:
        logger.debug("Index ensure skipped: %s", exc)
    db = SessionLocal()
    try:
        from app.api.v1.trending import apply_baseline_minimum_stock
        res = apply_baseline_minimum_stock(db, min_stock=20, one_time=True)
        if res.get("inserted") or res.get("updated"):
            logger.info("Applied one-time owner baseline min stock (20): %s", res)
        catalogue.bff_storefront(db=db, current_user=None)
        catalogue.list_products(page=1, page_size=15, db=db, current_user=None)
    except Exception as exc:
        logger.debug("Cache prewarm skipped: %s", exc)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    t0 = time.perf_counter()
    if not _is_postgres_schema_ready():
        Base.metadata.create_all(bind=engine)
        _ensure_catalogue_columns()
        db = SessionLocal()
        try:
            seed_initial_data(db)
            from app.core.bengaluru_data import seed_bengaluru_zones_and_delivery_settings
            seed_bengaluru_zones_and_delivery_settings(db)
        finally:
            db.close()
    threading.Thread(target=_prewarm_storefront_cache, daemon=True).start()
    logger.info("FastAPI startup completed in %.1fms", (time.perf_counter() - t0) * 1000)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="RSR Technologies — Enterprise E-Commerce & Digital Retail Management Platform API",
    openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)


PUBLIC_CACHEABLE_PREFIXES = (
    "/api/v1/bff/storefront",
    "/api/v1/categories",
    "/api/v1/settings",
    "/api/v1/products",
    "/api/v1/brands",
    "/api/v1/trending-products",
    "/api/v1/homepage/layout",
)


@app.middleware("http")
async def add_security_and_perf_headers(request: Request, call_next):
    reset_request_db_metrics()
    t0 = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    db_ms, db_count = get_request_db_metrics()
    record_request_metric(elapsed_ms, response.status_code)

    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers["X-Response-Time-Ms"] = f"{elapsed_ms:.1f}"
    response.headers["Server-Timing"] = f'app;dur={elapsed_ms:.1f}, db;dur={db_ms:.1f};desc="{db_count} queries"'

    if elapsed_ms > 500.0:
        logger.warning("Slow API request: %s %s took %.1fms (db=%.1fms, q=%d, status=%s)", request.method, request.url.path, elapsed_ms, db_ms, db_count, response.status_code)

    path = request.url.path
    if (
        request.method == "GET"
        and response.status_code == 200
        and not request.headers.get("authorization")
        and any(path == p or path.startswith(p + "/") for p in PUBLIC_CACHEABLE_PREFIXES)
    ):
        response.headers.setdefault("Cache-Control", "public, max-age=30, stale-while-revalidate=120")
    elif path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

prefix = settings.API_V1_PREFIX
app.include_router(health.router)
app.include_router(health.router, prefix=prefix)
app.include_router(settings_router.router, prefix=prefix)
app.include_router(auth.router, prefix=prefix)
app.include_router(customers.router, prefix=prefix)
app.include_router(homepage_router.router, prefix=prefix)
app.include_router(catalogue.router, prefix=prefix)
app.include_router(catalogue_manager.router, prefix=prefix)
app.include_router(inventory.router, prefix=prefix)
app.include_router(notifications_router.router, prefix=prefix)
app.include_router(cart_checkout.router, prefix=prefix)
app.include_router(orders_payments.router, prefix=prefix)
app.include_router(printing.router, prefix=prefix)
app.include_router(customization.router, prefix=prefix)
app.include_router(b2b_delivery.router, prefix=prefix)
app.include_router(admin_ai.router, prefix=prefix)
app.include_router(ai_pricing.router, prefix=prefix)
app.include_router(enterprise_admin.router, prefix=prefix)
app.include_router(trending_router.router, prefix=prefix)

def _serve_public_media(storage_path: str) -> Response:
    from app.core.storage import load_stored_media

    found = load_stored_media(f"public/{storage_path.lstrip('/')}")
    if not found:
        raise HTTPException(status_code=404, detail="Media file not found.")
    data, content_type, sha256 = found
    return Response(
        content=data,
        media_type=content_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "ETag": f'"{sha256[:16]}"',
            "Cross-Origin-Resource-Policy": "cross-origin",
        },
    )


@app.api_route("/media/public/{storage_path:path}", methods=["GET", "HEAD"])
def get_public_media_legacy(storage_path: str):
    return _serve_public_media(storage_path)


@app.api_route(f"{prefix}/media/public/{{storage_path:path}}", methods=["GET", "HEAD"])
def get_public_media_v1(storage_path: str):
    return _serve_public_media(storage_path)
