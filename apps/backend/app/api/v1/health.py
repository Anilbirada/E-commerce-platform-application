import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.database import get_db

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "ok", "database": "connected"}
    except Exception:
        logger.exception("Health check database query failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"status": "unhealthy", "database": "unavailable"},
        )


@router.get("/health/database")
def database_health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}
    except Exception:
        logger.exception("Database health check failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"status": "unhealthy", "database": "unavailable"},
        )


@router.get("/health/ready")
def deep_readiness_check(db: Session = Depends(get_db)):
    """Deep readiness probe checking DB, durable stored_media table, and product catalogue."""
    try:
        db.execute(text("SELECT 1"))
        prod_count = db.execute(text("SELECT COUNT(*) FROM products WHERE status = 'active'")).scalar() or 0
        media_count = db.execute(text("SELECT COUNT(*) FROM stored_media")).scalar() or 0
        return {
            "status": "ready",
            "database": "connected",
            "active_products": int(prod_count),
            "stored_media_objects": int(media_count),
        }
    except Exception:
        logger.exception("Deep readiness check failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"status": "not_ready"},
        )


@router.get("/health/metrics")
def performance_metrics():
    """Live APM latency percentiles, slow-query counter, and cache hit ratio."""
    from app.core.perf import get_perf_snapshot

    return get_perf_snapshot()
