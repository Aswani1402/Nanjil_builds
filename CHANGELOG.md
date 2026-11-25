# CHANGELOG.md — Version & Migration History

## [1.0.0] — 2026-11-25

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
