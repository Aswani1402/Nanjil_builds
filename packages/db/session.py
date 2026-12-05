import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from packages.db.models.base import Base

# Load environment variables from .env.local or .env
_env_local = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env.local"))
_env_default = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
if os.path.exists(_env_local):
    load_dotenv(_env_local)
elif os.path.exists(_env_default):
    load_dotenv(_env_default)

# Database URL with environment override; defaults to local sqlite for dev/tests
raw_db_url = os.getenv("DATABASE_URL")
if raw_db_url:
    # Normalize postgresql:// to postgresql+psycopg2:// for SQLAlchemy
    if raw_db_url.startswith("postgres://"):
        DATABASE_URL = raw_db_url.replace("postgres://", "postgresql+psycopg2://", 1)
    elif raw_db_url.startswith("postgresql://") and not raw_db_url.startswith("postgresql+"):
        DATABASE_URL = raw_db_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    else:
        DATABASE_URL = raw_db_url
else:
    if os.getenv("ENVIRONMENT", "development").strip().lower() in {"production", "staging"}:
        raise RuntimeError("DATABASE_URL is required in production and staging; refusing local database fallback")
    DATABASE_URL = f"sqlite:///{os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'nanjilbuilds.db'))}"

raw_direct_url = os.getenv("DIRECT_URL") or os.getenv("DATABASE_URL_UNPOOLED")
if raw_direct_url:
    if raw_direct_url.startswith("postgres://"):
        DIRECT_URL = raw_direct_url.replace("postgres://", "postgresql+psycopg2://", 1)
    elif raw_direct_url.startswith("postgresql://") and not raw_direct_url.startswith("postgresql+"):
        DIRECT_URL = raw_direct_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    else:
        DIRECT_URL = raw_direct_url
else:
    DIRECT_URL = DATABASE_URL

# Engine Configuration
is_sqlite = DATABASE_URL.startswith("sqlite")

if is_sqlite:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False, "timeout": 15},
        echo=False
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_busy_timeout(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA busy_timeout = 15000")
        finally:
            cursor.close()
else:
    # Conservative pooling for Neon: pre-ping, moderate pool size, recycle connections
    import socket
    connect_args = {}
    host = DATABASE_URL.split("@")[-1].split("/")[0].split(":")[0]
    try:
        addr_info = socket.getaddrinfo(host, 5432, socket.AF_INET, socket.SOCK_STREAM)
    except OSError:
        addr_info = []
    if addr_info:
        connect_args["hostaddr"] = addr_info[0][4][0]

    engine = create_engine(
        DATABASE_URL,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=5,
        pool_recycle=300,
        echo=False
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def init_db():
    """Create all tables in database (managed migrations via Alembic take precedence)"""
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as e:
        import logging
        logging.getLogger("nanjilbuilds.db").warning("init_db skipped: %s", e)

def get_db():
    """FastAPI database session dependency"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
