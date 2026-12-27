from typing import Generator
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session
from app.core.config import get_settings
from app.core.perf import attach_db_telemetry

settings = get_settings()
db_url = settings.normalized_database_url

connect_args = {}
if db_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
else:
    connect_args = {"connect_timeout": 10}

pool_kwargs = {"pool_pre_ping": True}
if not db_url.startswith("sqlite"):
    pool_kwargs.update({
        "pool_size": 10,
        "max_overflow": 20,
        "pool_recycle": 1800,
        "pool_timeout": 30,
    })

engine = create_engine(
    db_url,
    connect_args=connect_args,
    future=True,
    **pool_kwargs,
)

attach_db_telemetry(engine)

if db_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


PERFORMANCE_INDEX_SQL = [
    "CREATE INDEX IF NOT EXISTS ix_products_public_listing ON products (status, publication_status, id)",
    "CREATE INDEX IF NOT EXISTS ix_products_public_cat ON products (status, publication_status, category_id)",
    "CREATE INDEX IF NOT EXISTS ix_products_public_price ON products (status, publication_status, selling_price)",
    "CREATE INDEX IF NOT EXISTS ix_products_public_flags ON products (status, publication_status, is_featured, is_trending, is_deal_of_day)",
    "CREATE INDEX IF NOT EXISTS ix_inventory_variant_prod ON inventory (variant_id, product_id)",
    "CREATE INDEX IF NOT EXISTS ix_orders_user_created ON orders (user_id, created_at)",
    "CREATE INDEX IF NOT EXISTS ix_orders_status_created ON orders (order_status, created_at)",
]


def ensure_performance_indexes() -> None:
    """Idempotently create high-impact composite indexes without blocking or deleting data."""
    with engine.begin() as conn:
        for ddl in PERFORMANCE_INDEX_SQL:
            try:
                conn.execute(text(ddl))
            except Exception:
                pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
