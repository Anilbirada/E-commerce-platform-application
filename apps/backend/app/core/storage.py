import hashlib
import os
import secrets
from pathlib import Path
from typing import Optional, Set, Tuple
from fastapi import HTTPException, UploadFile, status
from app.core.config import get_settings

settings = get_settings()

ALLOWED_IMAGE_EXTENSIONS: Set[str] = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_PRINT_EXTENSIONS: Set[str] = {".pdf", ".docx", ".jpg", ".jpeg", ".png"}
ALLOWED_ARTWORK_EXTENSIONS: Set[str] = {".jpg", ".jpeg", ".png", ".svg", ".pdf", ".webp"}
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB


def _safe_filename(original: str) -> str:
    ext = Path(original).suffix.lower()
    return f"{secrets.token_hex(16)}{ext}"


async def save_uploaded_file(
    file: UploadFile,
    folder: str,
    allowed_extensions: Set[str],
    is_private: bool = True,
) -> Tuple[str, str, int]:
    """Validate and store an uploaded file safely. Returns (storage_key, sha256, size_bytes)."""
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
            ContentType=file.content_type or "application/octet-stream",
        )
    else:
        base_dir = Path(settings.LOCAL_STORAGE_PATH).resolve()
        target_path = (base_dir / storage_key).resolve()
        if not str(target_path).startswith(str(base_dir)):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid storage path.")
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(content)

    return storage_key, sha256, size_bytes


def get_local_file_path(storage_key: str) -> Optional[Path]:
    base_dir = Path(settings.LOCAL_STORAGE_PATH).resolve()
    target_path = (base_dir / storage_key).resolve()
    if not str(target_path).startswith(str(base_dir)) or not target_path.exists():
        return None
    return target_path
