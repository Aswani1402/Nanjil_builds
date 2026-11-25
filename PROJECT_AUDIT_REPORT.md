# NanjilBuilds.in — Project Initialization & Implementation Audit Report

**Date:** 2026-11-25  
**Project Workspace:** `c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds`  
**Execution Context:** Pre-Implementation Architectural Review & Baseline Verification  
**Status:** Audit Completed — Awaiting User Approval to Begin Milestone 1

---

## Executive Summary & Isolation Confirmation

In accordance with the Antigravity Master Prompt, a dedicated, isolated project workspace has been established at:
`c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds`

### Strict Separation Rules Verified:
1. **Zero MATERIQ Interaction:** The MATERIQ project workspace, repositories, databases, configuration files, and assets remain completely untouched. No shared variables, databases, or dependencies exist between MATERIQ and NanjilBuilds.
2. **CommandCode Compatibility:** The directory structure is organized as a standard, clean monorepo (`apps/api`, `apps/web`, `packages/db`, `packages/seed`) so that it can be opened and developed interchangeably within Antigravity or CommandCode without refactoring.
3. **No Code Implementation in this Phase:** This submission is strictly an audit, verification of records, dependency mapping, and risk analysis. Zero business logic or schema changes have been committed pending user review.

---

## Section A: Source Document Review & Catalogue Verification

### 1. Document Inventory and Precedence Hierarchy
The project is specified by three foundational source documents:
- **Document 1 (`NanjilBuilds_Combined_Plan.html`):** The consolidated master technical and implementation blueprint. Defines architectural components, technology stack options, API contracts, workflow state machines, and operational guidelines.
- **Document 2 (`construction-materials-vendors.html`):** The canonical data repository containing raw JavaScript objects (`DATA` and `VDATA`) representing the live materials and vendor directory for Kanyakumari / Nagercoil.
- **Document 3 (`construction-saas-prd.html`):** The authoritative Product Requirements Document (PRD v1.0).

**Precedence Hierarchy Rule:**  
Where technical discrepancies or implementation conflicts arise, **PRD v1.0 §23 (Implementation Contract for Coding Agents)** holds supreme authority for machine-readable schemas, ULID conventions, financial integer arithmetic, and security invariants. Business and external integration decisions that deviate require explicit user sign-off.

---

### 2. Verified Catalogue and Vendor Data Counts

A programmatic extraction and validation of `construction-materials-vendors.html` was conducted. The audit verified:

| Metric | Source Document Stated Count | Verified Actual Count | Discrepancy & Analysis |
| :--- | :--- | :--- | :--- |
| **Material Categories** | 10 categories | **10 categories** | Exact match. |
| **Material Subcategories** | 184 subcategories | **184 subcategories** | Exact match across all 10 categories. |
| **Material Items** | 6,319 items | **6,319 items** | Exact match. Every single item preserved with name, spec, unit, and subcategory link. |
| **Vendor Categories** | 10 categories | **11 categories** | **Discrepancy:** VDATA contains 11 top-level keys. 10 match `DATA`, plus 1 additional unmapped category: `"Security & Surveillance"` containing 1 vendor (`S.K. CCTV & Automation`, Nagercoil). |
| **Vendor Subcategories** | 62 subcategories | **62 subcategories** | Exact match. 62 of the 184 material subcategories currently have mapped vendor directory pages. |
| **Vendor Records** | 272 records | **272 records** | Exact match across the 62 vendor pages. |
| **Vendor Aliases (`al`)** | ~70 aliases | **70 aliases** | 70 vendor cross-reference mappings (`al: "id"`) mapped to base profiles. |
| **Town / Locality Strings**| 129 strings | **129 raw strings** | High variation in spelling (e.g., `Nagercoil`, `NGL`, `Thuckalay`, `Marthandam`, `Kottaram`). Requires normalization to standardized Postal Taluks / PIN codes. |

---

### 3. Cross-Document Conflicts & Structural Inconsistencies

1. **Vendor Consent & DPDP Act 2023 Compliance:**
   - *Conflict:* The Combined Plan and PRD describe automated WhatsApp RFQ dispatches to matching vendors. However, Document 2's 272 vendor records were collated from public trade directories without captured explicit opt-ins.
   - *Resolution:* Under the Digital Personal Data Protection (DPDP) Act 2023, automated bulk messaging without consent is non-compliant and risks WhatsApp Business account flagging. All imported vendors will be seeded in an `unverified / unconsented` state (`is_verified = FALSE`, `whatsapp_opt_in = FALSE`). Automated RFQ dispatches will only target vendors who have claimed their profile or explicitly opted in.
2. **Amal Intake Semantics (PO vs. Requirement):**
   - *Conflict:* The Combined Plan refers to an "Amal PO" inbound webhook, but the PRD specifies that NanjilBuilds issues the final legally binding Supplier Purchase Order.
   - *Resolution:* An incoming payload from Amal represents an *Intake Requirement / Purchase Indent*, not a completed supplier purchase order. NanjilBuilds ingests the requirement, runs the RFQ matching and comparison flow, awards the quote, and then issues the canonical `po_` record.
3. **Delivery and Goods Receipt Note (GRN) Scope:**
   - *Conflict:* Real-world construction procurement requires weighbridge slips, batch test certificates, and site gate passes for aggregates and cement.
   - *Resolution:* PRD v1.0 scopes delivery verification to milestone status flags on the PO (`issued` → `acknowledged` → `part_delivered` → `delivered`). Full multi-item GRN inspection with weighbridge slip attachments is deferred to Phase 2 to prevent scope bloat.

---

## Section B: Repository & Workspace Review

### Current State
- The workspace directory `c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds` is newly initialized and clean.
- Existing files in the parent directory (`najil_builds`) comprise the master compiled HTML documentation (`NanjilBuilds_Master_PRD_and_Vendors_All_In_One.html`, 626 KB) and build helper scripts.
- No repository corruption or cross-contamination from MATERIQ exists.

### Proposed Monorepo Layout (CommandCode / IDE Ready)
```
NanjilBuilds/
├── apps/
│   ├── api/                     # FastAPI 0.115+ (Python 3.12 Modular Monolith)
│   │   ├── src/
│   │   │   ├── modules/         # Domain modules (auth, orgs, catalogue, rfq, quotes, pos)
│   │   │   ├── core/            # Config, security, database session, telemetry
│   │   │   └── main.py          # FastAPI application entrypoint
│   │   ├── tests/               # Pytest suite (unit & integration)
│   │   ├── requirements.txt
│   │   └── Dockerfile
│   └── web/                     # Next.js 15 (App Router, React 19, TypeScript, Tailwind)
│       ├── src/
│       │   ├── app/             # App Router pages (SSR catalogue, builder portal, vendor portal)
│       │   ├── components/      # UI components & comparison tables
│       │   └── lib/             # API client, state, auth helpers
│       ├── package.json
│       └── tsconfig.json
├── packages/
│   ├── db/                      # Database migrations & ORM models
│   │   ├── alembic/             # Version-controlled migrations
│   │   ├── models/              # SQLAlchemy 2.0 declarative models (46 tables)
│   │   └── alembic.ini
│   └── seed/                    # Data ingestion & normalization scripts
│       ├── data/                # Extracted JSON extracts (6,319 materials, 272 vendors)
│       ├── parser.py            # HTML-to-JSON extractor
│       └── seed_db.py           # Idempotent DB seeder
├── docs/                        # Specifications & Architecture Decisions
│   ├── OPEN_DECISIONS.md        # Tracked decision log
│   └── API_CONTRACTS.md         # Amal & WhatsApp specifications
├── docker-compose.yml           # PostgreSQL 16, Redis 7, MinIO (Local S3)
└── README.md
```

---

## Section C: Feature-by-Feature Implementation Matrix

Each required product module from Prompt §5 and PRD v1.0 is assessed below:

| Module | Core Functionality | Current Status | Dependencies / Prerequisites | Blockers & Notes |
| :--- | :--- | :--- | :--- | :--- |
| **A. Public Materials Directory** | 10 categories, 184 subcategories, 6,319 materials. Full-text search, SEO URLs. | **Missing** (Data ready in HTML) | Database schema, Seed script | Low risk; raw dataset is complete and verified. |
| **B. Vendor Directory & Onboarding** | 272 vendor profiles, claim flows, town normalization, contact verification. | **Missing** (Data ready in HTML) | Module A, Town normalizer | Legacy records start as unverified; WhatsApp outreach gated on verification. |
| **C. Builder & Org Management** | Multi-tenant builder workspaces, roles (Owner, PM, Buyer, Approver). | **Missing** | Database schema, JWT Auth | Tenant isolation (`org_id`) must be enforced at DB/ORM layer. |
| **D. Project & Requirement Mgmt** | Project budgets, material indents, line items, delivery dates, ULID generation. | **Missing** | Modules A & C | Strict line-item unit rules (no ambiguous units). |
| **E. Amal Integration** | External ERP webhook intake, canonical requirement mapping, status sync. | **Blocked** (Spec needed) | Module D, Secure API Key | **Blocked on external spec.** Requires Amal payload schema, auth method, and webhook URL. Mock adapter planned. |
| **F. Supplier Matching & RFQ** | Material-to-vendor matching, geo-radius filtering, RFQ lifecycle state machine. | **Missing** | Modules B & D | Strict anti-leak rules: vendors cannot see competitor identities or quotes. |
| **G. WhatsApp Assistant** | Template notifications, two-way quote extraction, human-in-the-loop fallback. | **Blocked** (Meta credentials) | Module F, Cloud API | **Blocked on credentials & consent.** Web-portal quote submission will serve as primary; WhatsApp adapter mocked. |
| **H. Quotes & Comparison** | Structured vendor quotes, line-item pricing, integer-paise comparison matrix. | **Missing** | Module F | **Zero float math.** Calculations strictly server-side in integer paise (`_paise`). |
| **I. Purchase Orders** | Immutable PO generation, sequential numbering, PDF generation, audit trail. | **Missing** | Module H | PO is legally binding commitment; requires explicit builder authorization. |
| **J. Auction & Wallet Engine** | Category visibility bidding, prepaid credit ledger, rank calculation. | **Deferred** | Modules B, F, H | **Deferred per PRD roadmap.** Platform requires organic procurement liquidity before paid auctions. |
| **K. Admin & Operations Portal** | Vendor verification queue, dispute resolution, audit logs, system telemetry. | **Missing** | Modules B, F, I | Internal operations view with role-based access control. |

---

## Section D: Architecture & Non-Negotiable Rules Proposal

### 1. Technology Stack
- **Backend API:** FastAPI (Python 3.12). Asynchronous, high performance, native Pydantic v2 validation.
- **Frontend App:** Next.js 15 (TypeScript, App Router). Server-Side Rendering (SSR) for the 6,319 material pages ensures strong regional SEO. Client components for interactive procurement dashboards.
- **Primary Database:** PostgreSQL 16. Relational source of truth, enforcing foreign key integrity, row-level locks, and multi-tenant constraints.
- **Async Queue / Cache:** Redis 7 + Celery or ARQ. Handles background notifications, PDF generation, and webhook retries.
- **Object Storage:** Private S3-compatible storage (MinIO locally, AWS S3/Cloudflare R2 in production) with pre-signed expiring download URLs.

### 2. Non-Negotiable Invariants (PRD §23 Implementation Contract)
1. **Financial Integrity:** All currency figures are strictly stored and computed as signed 64-bit integers representing paise (`_paise`). ₹1,500.50 is stored as `150050`. Floats and doubles are forbidden in financial paths.
2. **Deterministic Primary Keys:** All entity IDs use ULID format prefixed by entity type (e.g., `org_01H...`, `req_01H...`, `rfq_01H...`, `po_01H...`).
3. **Strict AI Boundaries:** AI/LLM models act purely as extraction and normalization assistants (e.g., parsing raw quotation text). AI **never** computes final totals, approves awards, authorizes purchase orders, or mutates ledger balances.
4. **Tenant Data Isolation:** Multi-tenancy is enforced at the repository and ORM layer. No query on tenant data can execute without an explicit, validated `org_id` filter.

---

## Section E: Phased Development Roadmap

```
[Phase 0: Audit & Workspace Scaffold] -> COMPLETED
       │
[Phase A: Foundation, Multi-Tenancy & Core DB]
       │   - PostgreSQL 16 schema (Alembic migrations)
       │   - Auth, Organization, User & Role management
       │   - Audit logging & telemetry harness
       ▼
[Phase B: Canonical Catalogue & Vendor Seeding]
       │   - Ingestion of 6,319 materials across 184 subcategories
       │   - Ingestion of 272 vendors across 62 subcategories
       │   - 129 town strings normalized to postal taluks
       │   - Public SEO directory (Next.js SSR)
       ▼
[Phase C: Project & Procurement Intake Engine]
       │   - Builder project management & line-item requirements
       │   - Mock Amal ERP intake adapter & canonical mapping
       ▼
[Phase D: Supplier Matching & RFQ Lifecycle]
       │   - Category & geo-location matching algorithm
       │   - RFQ broadcast, invitation tracking, vendor portal quote submission
       ▼
[Phase E: Quotes, Comparison Matrix & Purchase Orders]
       │   - Side-by-side quote comparison engine (integer paise)
       │   - Award workflow & immutable PDF Purchase Order generation
       ▼
[Phase F: Integrations & Monetization (Gated)]
           - WhatsApp Business Cloud API & consent engine
           - Visibility auction & prepaid wallet ledger
```

---

## Section F: Risk Register & Open Decisions (`OPEN_DECISIONS.md`)

| ID | Topic | Description & Impact | Recommended Action / Proposed Resolution |
| :--- | :--- | :--- | :--- |
| **DEC-01** | **Amal ERP Contract** | Amal payload specifications, authentication keys, and error webhook URLs are currently undefined in the source documents. | Build an abstracted `AmalIntakeAdapter` with a mock driver implementing PRD §8 canonical fields. Request exact JSON schema from Amal team. |
| **DEC-02** | **Vendor Data Privacy** | 272 vendor records lack captured user consent. Direct automated WhatsApp messaging violates DPDP Act 2023. | Seed vendors as `is_verified = FALSE`. Require manual claim or phone OTP verification before activating automated dispatch. |
| **DEC-03** | **Town Normalization** | 129 free-form town strings create geographical matching ambiguities. | Implement a deterministic mapping table linking each raw string to standardized Kanyakumari Taluks (Agastheeswaram, Thovalai, Kalkulam, Vilavancode) and PIN codes. |
| **DEC-04** | **PO Legal Status** | Uncertainty regarding whether NanjilBuilds is a merchant-of-record or neutral facilitator. | Explicitly display platform terms on PO: NanjilBuilds is a technology marketplace; settlement and delivery contracts are direct between Builder and Vendor. |
| **DEC-05** | **Material Units & Bags** | Bulk materials like M-Sand, River Sand, and Gravel vary between cubic feet, metric tonnes, and tractor/lorry loads. | Enforce standard units per material category with hard conversion factors where permitted; disallow ambiguous unit submissions. |

---

## Section G: Recommended First Implementation Milestone (Phase A)

To establish a solid, production-grade foundation without premature coupling or breaking changes, the recommended first milestone is:

### **Milestone 1: Project Scaffolding, Core Schema & Catalogue Seed Engine**
1. **Monorepo Scaffolding:**
   - Initialize FastAPI service structure (`apps/api`) with Pydantic v2 settings and health endpoints.
   - Initialize Next.js 15 TypeScript project (`apps/web`) configured with TailwindCSS.
   - Configure Docker Compose for PostgreSQL 16 and Redis 7.
2. **Database Engine & Core Schema (`packages/db`):**
   - Setup Alembic migration environment.
   - Implement base models with ULID generators, integer paise columns, and timestamp mixins.
   - Implement 10 core tables: `organizations`, `users`, `roles`, `audit_logs`, `material_categories`, `material_subcategories`, `materials`, `vendors`, `vendor_categories`, `vendor_localities`.
3. **Data Ingestion & Verification Pipeline (`packages/seed`):**
   - Write automated extraction script parsing all 6,319 materials and 272 vendors from `construction-materials-vendors.html`.
   - Seed database idempotently and run automated verification assertions confirming exact record counts.

---

### Awaiting Your Approval

No implementation code will be written until you review and approve this audit and roadmap.

Please confirm if you would like me to proceed with **Milestone 1 (Scaffolding, Core Schema & Catalogue Seeding)** or if you have specific adjustments to the architecture or open decisions.
