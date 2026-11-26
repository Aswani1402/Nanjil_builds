# CHANGELOG.md — Version & Migration History

## [Milestone 1] — 2026-11-26: Scaffolding, Core Schema & Catalogue Seed Engine

### Added & Verified
- **Monorepo Architecture:** Clean directory layout with `apps/api` (FastAPI), `apps/web` (Next.js 15), `packages/db` (SQLAlchemy 2.0 / Alembic), and `packages/seed`. 100% isolated from MATERIQ.
- **Relational Data Model:** Implemented core models with ULID primary keys (`org_`, `usr_`, `mat_`, `vnd_`, `vna_`, `req_`, `rfq_`, `qte_`, `po_`, `aud_`, `aml_`) and signed 64-bit integer paise currency columns (`_paise`).
- **Catalogue & Vendor Reconciliation:** Ingested and verified exactly:
  - 10 canonical material categories
  - 184 subcategories
  - 6,319 materials
  - 272 vendors
  - 70 distinct vendors with cross-reference aliases producing 180 `vendor_aliases` rows (0 orphan foreign keys)
  - 129 original locality strings (42 verified postal mappings, 87 flagged for human review)
  - Category 11 (`Unmapped (pending product confirmation)`) holds 5 vendors, isolated from canonical materials under DEC-06.
- **Commercial Invariants & DEC-04:** Enforced configurable GST rates (0%, 5%, 12%, 18%, 28%) with zero hardcoded 18% assumption. Marked PO legal ownership strictly as OPEN pending legal review and user approval.
- **Security & Secret Audit:** Confirmed 0 secrets, credentials, or private keys across all 75 tracked files; `.env` and database files excluded by `.gitignore`.
- **Automated Verification Suite:** 18 passing pytest integration tests covering authentication, tenant isolation, privacy phone masking, configurable tax math, and PostgreSQL dialect DDL compilation.
- **Known Blockers:** PostgreSQL live runtime connection, clean-database migration execution, and PostgreSQL test suite execution remain BLOCKED due to host Docker Desktop / local PG 16 absence.

## [1.0.0-rc] — 2026-11-25: Core Monorepo & Initial Prototype

### Added
- **Monorepo & Environment:** Initialized `apps/api` (FastAPI modular monolith), `apps/web` (Next.js 15), `packages/db` (SQLAlchemy 2.0 / Alembic), and `packages/seed`.
- **Relational Data Model:** Implemented 10 core tables with ULID primary keys (`org_`, `usr_`, `mat_`, `vnd_`, `req_`, `rfq_`, `qte_`, `po_`, `aud_`, `aml_`) and signed 64-bit integer paise currency columns.
- **Catalogue & Vendor Seeding Engine:** Extracted and seeded exactly 10 categories, 184 subcategories, 6,319 materials, and 272 vendors from `construction-materials-vendors.html`.
- **Town Normalization:** Mapped 129 free-form locality strings to standardized Kanyakumari postal taluks.
- **Security & Multi-Tenancy:** JWT authentication, role-based access control (`admin`, `buyer`, `approver`, `vendor_admin`), and tamper-evident audit logging.
- **Procurement & RFQ Workflow:**
  - Multi-line material requirement creator.
  - Automated category-to-supplier matching.
  - RFQ invitation tracking and vendor submission portal.
  - Deterministic side-by-side comparison matrix.
  - Role-gated award workflow issuing sequential purchase orders (`PO-NGL-YYYY-XXXX`).
- **Amal ERP Adapter:** Idempotent indent ingestion webhook with external ID deduplication and status synchronization.
- **WhatsApp Notification Boundary:** DPDP Act compliant opt-in gating and STOP webhook receiver.
- **Next.js Web Application:**
  - Searchable materials catalogue across 6,319 items.
  - Vendor directory with town filters and claim modal.
  - Builder workspace with project budgets and PO tracking.
  - Interactive quote comparison matrix with landed cost calculations.
  - Admin governance console with vendor verification review queue.
- **Automated Test Suite:** 8 passing pytest integration tests verifying catalogue integrity, integer paise calculations, and security gating.
