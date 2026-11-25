import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from packages.db.models.base import Base

# Database URL with environment override; defaults to local sqlite for dev/tests or PostgreSQL in docker
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'nanjilbuilds.db'))}"
)

# SQLite concurrency configuration
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def init_db():
    """Create all tables in database"""
    Base.metadata.create_all(bind=engine)

def get_db():
    """FastAPI database session dependency"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
