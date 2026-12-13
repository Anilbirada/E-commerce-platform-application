from celery import Celery
from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "rsr_ecommerce_workers",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Kolkata",
    enable_utc=True,
    task_acks_late=True,
)


@celery_app.task(bind=True, max_retries=3)
def send_order_notification_task(self, order_number: str, channel: str, recipient: str):
    """Idempotent background notification dispatch."""
    return {"status": "queued", "order_number": order_number, "channel": channel, "recipient": recipient}


@celery_app.task(bind=True, max_retries=3)
def generate_gst_invoice_pdf_task(self, order_id: int):
    """Background GST invoice generation task."""
    return {"status": "generated", "order_id": order_id}
