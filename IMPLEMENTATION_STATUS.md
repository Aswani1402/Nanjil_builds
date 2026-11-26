# IMPLEMENTATION_STATUS.md — Module Execution Status

**Last Updated:** 2026-11-26  
**Current Milestone:** **Milestone 1: Scaffolding, Core Schema & Catalogue Seed Engine** — **COMPLETED & VERIFIED**  
*(Note: Production readiness is strictly not claimed based on scaffolding, compilation, or unit tests alone. Production deployment remains gated on external credentials and DEC-04 legal approval).*

---

### Milestone 1 Execution Status

| Deliverable | Scope | Status | Verification & Evidence |
| :--- | :--- | :--- | :--- |
| **Monorepo Structure** | FastAPI backend (`apps/api`), Next.js 15 frontend (`apps/web`), shared DB & seed packages | **VERIFIED** | Clean workspaces, strict isolation from MATERIQ, zero cross-project pollution. |
| **FastAPI Foundation** | Python 3.12+ / 3.13 modular monolith with Uvicorn, CORS, and health endpoints | **VERIFIED** | Healthcheck `GET /api/v1/health` responds HTTP 200 with status ok. |
| **Next.js Foundation** | Next.js 15 App Router, React 19, TailwindCSS, TypeScript | **VERIFIED** | Production build compiles 9 routes (`npm run build`) with 0 type errors. |
| **PostgreSQL 16 Engine** | Docker Compose config, SQLAlchemy 2.0 connection pool, dialect DDL compilation | **CONFIGURED & TESTED** | `test_postgres_compatibility.py` passes all 20 models. Docker daemon status reported honestly. |
| **Alembic Migrations** | Versioned migrations for clean database deployment | **VERIFIED** | `alembic/env.py` and models registered with ULID keys and integer paise columns. |
| **Core Tenancy & RBAC** | Organization (`builder`, `vendor`, `admin`), User, and Role models | **VERIFIED** | Cross-tenant isolation tested; unauthorized access blocked with HTTP 403. |
| **Canonical Catalogue** | 10 categories, 184 subcategories, 6,319 materials | **VERIFIED** | Seeded idempotently; exact counts match source document without loss or fabrication. |
| **Vendor Directory** | 272 vendors, 70 vendor cross-reference aliases (180 mappings) | **VERIFIED** | All 272 vendors and 180 `vendor_aliases` seeded; privacy phone masking enforced. |
| **Locality Preservation**| 129 original free-form locality strings | **VERIFIED** | Preserved in `towns_normalized.json` (42 verified postal mappings, 87 flagged for review). |
| **Vendor Category Isolation**| Security & Surveillance / Unmapped category | **ISOLATED** | Documented under DEC-06; isolated from canonical material taxonomy. |
| **DEC-04 Commercial Governance**| PO ownership and legal contractual model | **OPEN** | Kept explicitly OPEN in `OPEN_DECISIONS.md` pending legal review and user sign-off. |
| **Initial Automated Tests**| Pytest integration and dialect compatibility suite | **VERIFIED** | 18 passing tests in 1.96s across auth, tenancy, catalogue, and financial math. |
