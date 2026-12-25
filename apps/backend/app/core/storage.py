import hashlib
import mimetypes
import secrets
from pathlib import Path
from typing import Optional, Set, Tuple
from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from app.core.config import get_settings
import app.core.database as db_mod
from app.models.media import StoredMedia

settings = get_settings()

ALLOWED_IMAGE_EXTENSIONS: Set[str] = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_PRINT_EXTENSIONS: Set[str] = {".pdf", ".docx", ".jpg", ".jpeg", ".png"}
ALLOWED_ARTWORK_EXTENSIONS: Set[str] = {".jpg", ".jpeg", ".png", ".svg", ".pdf", ".webp"}
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB


def _safe_filename(original: str) -> str:
    ext = Path(original).suffix.lower()
    return f"{secrets.token_hex(16)}{ext}"


def _guess_content_type(filename: str, fallback: Optional[str] = None) -> str:
    if fallback and fallback != "application/octet-stream":
        return fallback
    guessed, _ = mimetypes.guess_type(filename)
    return guessed or "application/octet-stream"


async def save_uploaded_file(
    file: UploadFile,
    folder: str,
    allowed_extensions: Set[str],
    is_private: bool = True,
) -> Tuple[str, str, int]:
    """Validate and durably store an uploaded file in PostgreSQL stored_media (+ optional S3/local mirror).
    Returns (storage_key, sha256, size_bytes).
    """
    filename = file.filename or "upload"
    ext = Path(filename).suffix.lower()
    if ext not in allowed_extensions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(allowed_extensions))}",
        )

    content = await file.read()
    size_bytes = len(content)
    if size_bytes == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if size_bytes > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    sha256 = hashlib.sha256(content).hexdigest()
    safe_name = _safe_filename(filename)
    visibility = "private" if is_private else "public"
    storage_key = f"{visibility}/{folder}/{safe_name}"
    content_type = _guess_content_type(filename, file.content_type)

    if settings.STORAGE_BACKEND == "s3" and settings.S3_BUCKET_NAME and settings.S3_ACCESS_KEY:
        import boto3
        s3 = boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT_URL or None,
            aws_access_key_id=settings.S3_ACCESS_KEY,
            aws_secret_access_key=settings.S3_SECRET_KEY,
            region_name=settings.S3_REGION,
        )
        s3.put_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=storage_key,
            Body=content,
            ContentType=content_type,
        )
    else:
        # 1. Durable database persistence (survives Render ephemeral filesystem restarts/deploys)
        db = db_mod.SessionLocal()
        try:
            db.add(
                StoredMedia(
                    storage_key=storage_key,
                    content_type=content_type,
                    byte_size=size_bytes,
                    sha256=sha256,
                    is_private=is_private,
                    data=content,
                )
            )
            db.commit()
        finally:
            db.close()

        # 2. Best-effort local disk cache for fast local development
        try:
            base_dir = Path(settings.LOCAL_STORAGE_PATH).resolve()
            target_path = (base_dir / storage_key).resolve()
            if str(target_path).startswith(str(base_dir)):
                target_path.parent.mkdir(parents=True, exist_ok=True)
                target_path.write_bytes(content)
        except OSError:
            pass

    return storage_key, sha256, size_bytes


def load_stored_media(storage_key: str) -> Optional[Tuple[bytes, str, str]]:
    """Load media bytes from PostgreSQL stored_media first, falling back to local disk.
    Returns (data, content_type, sha256) or None.
    """
    clean_key = storage_key.lstrip("/")
    if ".." in clean_key:
        return None
    db = db_mod.SessionLocal()
    try:
        row = db.execute(select(StoredMedia).where(StoredMedia.storage_key == clean_key)).scalar_one_or_none()
        if row:
            return bytes(row.data), row.content_type, row.sha256
    except Exception:
        pass
    finally:
        db.close()

    local_path = get_local_file_path(clean_key)
    if local_path is not None:
        raw = local_path.read_bytes()
        return raw, _guess_content_type(local_path.name), hashlib.sha256(raw).hexdigest()
    return None


def get_local_file_path(storage_key: str) -> Optional[Path]:
    base_dir = Path(settings.LOCAL_STORAGE_PATH).resolve()
    target_path = (base_dir / storage_key).resolve()
    if not str(target_path).startswith(str(base_dir)) or not target_path.exists():
        return None
    return target_path
