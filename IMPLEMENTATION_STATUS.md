# IMPLEMENTATION_STATUS.md — Module Execution Status

**Last Updated:** 2026-11-26  
**Current Milestone:** **Milestone 1: Scaffolding, Core Schema & Catalogue Seed Engine** — **CORE CODE VERIFIED; POSTGRESQL RUNTIME BLOCKED**  
*(Note: Milestone 1 is NOT marked fully verified while live PostgreSQL runtime connection and migrations remain untested. Production readiness is strictly not claimed).*

---

### Milestone 1 Execution Status & Verification Checklist

| Deliverable | Scope | Status | Verification & Evidence |
| :--- | :--- | :--- | :--- |
| **Monorepo Structure** | FastAPI backend (`apps/api`), Next.js 15 frontend (`apps/web`), shared DB & seed packages | **VERIFIED** | Clean workspaces, strict isolation from MATERIQ, zero cross-project pollution. |
| **FastAPI Foundation** | Python 3.12+ / 3.13 modular monolith with Uvicorn, CORS, and health endpoints | **VERIFIED** | Healthcheck `GET /api/v1/health` responds HTTP 200 with status ok. |
| **Next.js Foundation** | Next.js 15 App Router, React 19, TailwindCSS, TypeScript | **VERIFIED** | Production build compiles 9 routes (`npm run build`) with 0 type errors. |
| **PostgreSQL 16 DDL Compilation** | SQLAlchemy 2.0 PostgreSQL dialect compilation across all 20 models | **COMPLETED** | `test_postgres_compatibility.py` passes all 20 models and confirms signed 64-bit integer paise (`BIGINT`). |
| **PostgreSQL Connection** | Live network connection to PostgreSQL 16 database | **NOT YET VERIFIED / BLOCKED** | Docker Desktop daemon and local PostgreSQL 16 service are absent on the Windows host. |
| **PostgreSQL Clean-DB Migrations** | `alembic upgrade head` on a clean, empty PostgreSQL database | **NOT YET VERIFIED / BLOCKED** | Awaiting provision of local PostgreSQL service or CI runner. |
| **PostgreSQL App & Test Suite** | Full backend test execution and seed engine run against PostgreSQL | **NOT YET VERIFIED / BLOCKED** | Tests currently verified against SQLite (`nanjilbuilds.db`). Live PG run pending. |
| **Core Tenancy & RBAC** | Organization (`builder`, `vendor`, `admin`), User, and Role models | **VERIFIED** | Cross-tenant isolation tested; unauthorized access blocked with HTTP 403. |
| **Canonical Catalogue** | 10 categories, 184 subcategories, 6,319 materials | **VERIFIED** | Seeded idempotently; exact counts match source document without loss or fabrication. |
| **Vendor Directory** | 272 vendors, 70 vendor cross-reference aliases (180 mappings) | **VERIFIED** | All 272 vendors and 180 `vendor_aliases` seeded; 0 orphan aliases; privacy masking active. |
| **Locality Preservation**| 129 original free-form locality strings | **VERIFIED** | Preserved in `towns_normalized.json` (42 verified postal mappings, 87 flagged for human review). |
| **Vendor Category Reconciliation**| Category 11: Unmapped (pending product confirmation) | **ISOLATED (DEC-06 OPEN)** | Source HTML Category 11 holds 5 vendors. Preserved without altering canonical material taxonomy. |
| **DEC-04 Commercial Governance**| PO ownership and legal contractual model | **OPEN** | Kept explicitly OPEN in `OPEN_DECISIONS.md` pending legal review and user sign-off. |
| **Initial Automated Tests (SQLite)**| Pytest integration and dialect compatibility suite | **VERIFIED** | 18 passing tests in 1.96s across auth, tenancy, catalogue, and financial math. |
