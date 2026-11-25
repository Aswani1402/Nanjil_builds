# DEPLOYMENT.md — Production & Staging Deployment Guide

## 1. Prerequisites

- Python 3.12+
- Node.js 20+ (v24 supported)
- PostgreSQL 16
- Redis 7 (Optional for async queue)
- Docker & Docker Compose (Optional for containerized run)

---

## 2. Environment Variables

Create `.env` in the project root:

```ini
# Environment
ENVIRONMENT=production
SECRET_KEY=generate_a_random_32_byte_hex_key_here

# Database
DATABASE_URL=postgresql://nanjilbuilds:your_secure_password@localhost:5432/nanjilbuilds

# CORS
CORS_ORIGINS=["https://nanjilbuilds.in", "https://api.nanjilbuilds.in"]

# Next.js Public API
NEXT_PUBLIC_API_URL=https://api.nanjilbuilds.in/api/v1
```

---

## 3. Database Deployment & Seeding

```bash
# 1. Start database containers (if using Docker)
docker-compose up -d postgres redis

# 2. Run Alembic migrations
alembic -c packages/db/alembic.ini upgrade head

# 3. Ingest canonical 6,319 materials and 272 vendors
python packages/seed/seed_db.py
```

---

## 4. Production Service Setup

### Backend (Gunicorn + Uvicorn Workers)

```bash
cd apps/api
gunicorn src.main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000
```

### Frontend (Next.js Standalone Build)

```bash
cd apps/web
npm run build
npm run start
```
