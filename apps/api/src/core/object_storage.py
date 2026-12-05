"""Private upload storage abstraction.

The application stores only private object keys in the database.  Development
and isolated tests use a disposable local adapter.  Staging/production must
use an explicitly configured S3-compatible provider and fail closed when its
credentials or bucket are missing.  No provider account is provisioned here.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import time
from pathlib import Path
from typing import Protocol
from urllib.parse import quote


MAX_SIGNED_URL_SECONDS = 15 * 60
ALLOWED_STORAGE_EXTENSIONS = {"csv", "xlsx", "xls", "pdf"}


class ObjectStorageError(RuntimeError):
    """A fail-closed storage configuration or operation error."""


class ObjectStorage(Protocol):
    backend_name: str

    def put_private(self, key: str, content: bytes, *, content_type: str) -> None: ...

    def create_signed_get_url(self, key: str, *, expires_in: int = MAX_SIGNED_URL_SECONDS) -> str: ...


def _safe_key(key: str) -> str:
    normalized = str(key or "").replace("\\", "/").strip("/")
    parts = normalized.split("/")
    if not normalized or any(part in {"", ".", ".."} for part in parts):
        raise ObjectStorageError("Storage key contains an unsafe path")
    if len(normalized) > 512:
        raise ObjectStorageError("Storage key is too long")
    return normalized


def safe_filename(filename: str) -> str:
    """Return a basename-safe filename without trusting client path segments."""
    name = Path(str(filename or "")).name.strip().replace(" ", "_")
    name = "".join(ch for ch in name if ch.isalnum() or ch in {".", "-", "_"})
    if not name or name.startswith("."):
        raise ObjectStorageError("Uploaded filename is invalid")
    extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if extension not in ALLOWED_STORAGE_EXTENSIONS:
        raise ObjectStorageError("Uploaded file type is not allowed")
    return name[:180]


class LocalObjectStorage:
    """Private filesystem adapter intended only for development and tests."""

    backend_name = "local"

    def __init__(self, root: str | Path, signing_secret: str | None = None):
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.signing_secret = (signing_secret or "local-disposable-storage-secret").encode("utf-8")

    def _path(self, key: str) -> Path:
        safe = _safe_key(key)
        path = (self.root / safe).resolve()
        if self.root not in path.parents:
            raise ObjectStorageError("Storage key escaped private storage root")
        return path

    def put_private(self, key: str, content: bytes, *, content_type: str) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)

    def create_signed_get_url(self, key: str, *, expires_in: int = MAX_SIGNED_URL_SECONDS) -> str:
        safe = _safe_key(key)
        ttl = max(1, min(int(expires_in), MAX_SIGNED_URL_SECONDS))
        expires = int(time.time()) + ttl
        signature = hmac.new(
            self.signing_secret,
            f"{safe}:{expires}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        # Local URLs are opaque test/dev capabilities; the production adapter
        # returns a provider-issued HTTPS presigned URL.
        return f"local-private://{quote(safe)}?expires={expires}&signature={signature}"


class S3CompatibleObjectStorage:
    """S3-compatible private bucket adapter using optional boto3.

    boto3 is intentionally optional so local tests require no cloud SDK or
    credentials.  Production/staging fail closed if it is not installed.
    """

    backend_name = "s3"

    def __init__(self, *, endpoint_url: str, bucket: str, region: str, access_key: str, secret_key: str):
        if not endpoint_url or not bucket or not region or not access_key or not secret_key:
            raise ObjectStorageError("S3 storage requires endpoint, bucket, region, and credentials")
        try:
            import boto3
            from botocore.client import Config
        except ImportError as exc:
            raise ObjectStorageError(
                "S3 storage is configured but boto3 is not installed; install the production storage extra"
            ) from exc
        self.bucket = bucket
        try:
            self.client = boto3.client(
                "s3",
                endpoint_url=endpoint_url,
                region_name=region,
                aws_access_key_id=access_key,
                aws_secret_access_key=secret_key,
                config=Config(s3={"addressing_style": "path"}),
            )
        except Exception as exc:
            raise ObjectStorageError("Unable to initialize private S3-compatible storage") from exc

    def put_private(self, key: str, content: bytes, *, content_type: str) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket,
                Key=_safe_key(key),
                Body=content,
                ContentType=content_type or "application/octet-stream",
                CacheControl="no-store",
                # Omitting ACL leaves the bucket/object private by policy.
            )
        except Exception as exc:
            raise ObjectStorageError("Private object upload failed") from exc

    def create_signed_get_url(self, key: str, *, expires_in: int = MAX_SIGNED_URL_SECONDS) -> str:
        ttl = max(1, min(int(expires_in), MAX_SIGNED_URL_SECONDS))
        try:
            return self.client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self.bucket, "Key": _safe_key(key)},
                ExpiresIn=ttl,
            )
        except Exception as exc:
            raise ObjectStorageError("Unable to create private signed access URL") from exc


def get_object_storage() -> ObjectStorage:
    environment = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    configured_backend = (os.getenv("UPLOAD_STORAGE_BACKEND") or "").strip().lower()
    backend = configured_backend or ("s3" if environment in {"staging", "production"} else "local")
    if backend == "local":
        if environment in {"staging", "production"}:
            raise ObjectStorageError("Local upload storage is forbidden in staging and production")
        root = os.getenv("UPLOAD_STORAGE_ROOT") or os.path.join(
            os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")),
            "private_uploads",
        )
        return LocalObjectStorage(root, os.getenv("UPLOAD_STORAGE_SIGNING_SECRET"))
    if backend != "s3":
        raise ObjectStorageError("UPLOAD_STORAGE_BACKEND must be local or s3")
    return S3CompatibleObjectStorage(
        endpoint_url=os.getenv("STORAGE_ENDPOINT_URL") or os.getenv("AWS_ENDPOINT_URL_S3") or "",
        bucket=os.getenv("STORAGE_BUCKET") or "",
        region=os.getenv("STORAGE_REGION") or os.getenv("AWS_REGION") or "",
        access_key=os.getenv("STORAGE_ACCESS_KEY_ID") or os.getenv("AWS_ACCESS_KEY_ID") or "",
        secret_key=os.getenv("STORAGE_SECRET_ACCESS_KEY") or os.getenv("AWS_SECRET_ACCESS_KEY") or "",
    )


def validate_object_storage_configuration() -> None:
    """Validate hosted storage settings without contacting the provider."""
    environment = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    if environment not in {"staging", "production"}:
        return
    backend = (os.getenv("UPLOAD_STORAGE_BACKEND") or "").strip().lower()
    if backend != "s3":
        raise ObjectStorageError("Staging and production require UPLOAD_STORAGE_BACKEND=s3")
    required = {
        "STORAGE_ENDPOINT_URL": os.getenv("STORAGE_ENDPOINT_URL") or os.getenv("AWS_ENDPOINT_URL_S3"),
        "STORAGE_BUCKET": os.getenv("STORAGE_BUCKET"),
        "STORAGE_REGION": os.getenv("STORAGE_REGION") or os.getenv("AWS_REGION"),
        "STORAGE_ACCESS_KEY_ID": os.getenv("STORAGE_ACCESS_KEY_ID") or os.getenv("AWS_ACCESS_KEY_ID"),
        "STORAGE_SECRET_ACCESS_KEY": os.getenv("STORAGE_SECRET_ACCESS_KEY") or os.getenv("AWS_SECRET_ACCESS_KEY"),
    }
    missing = [name for name, value in required.items() if not value]
    if missing:
        raise ObjectStorageError(
            "Hosted private storage configuration is incomplete: " + ", ".join(missing)
        )
