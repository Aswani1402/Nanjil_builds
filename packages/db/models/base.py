import os
import time
import secrets
from datetime import datetime, timezone
from sqlalchemy import Column, String, DateTime
from sqlalchemy.orm import declarative_base

Base = declarative_base()

def generate_ulid(prefix: str = "") -> str:
    """Generate a sortable timestamp-prefixed ID similar to ULID"""
    # 48-bit timestamp in ms + 80-bit randomhex
    ms = int(time.time() * 1000)
    rand_part = secrets.token_hex(6)
    if prefix:
        return f"{prefix}_{ms:012x}{rand_part}"
    return f"{ms:012x}{rand_part}"

class TimestampMixin:
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)
