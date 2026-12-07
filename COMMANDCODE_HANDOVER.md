# COMMANDCODE_HANDOVER.md — Continued Development Protocol

This repository is strictly structured so that you or any other developer can immediately open this exact same folder in **CommandCode** or Antigravity and continue development without restarting, refactoring, or losing history.

---

## 1. Project Location & Strict Isolation Confirmation

- **Workspace Path:** `c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds`
- **Isolation Status:** 100% isolated. Zero interaction with MATERIQ. No shared code, dependencies, databases, environment files, or Git history.
- **Git Repository:** Initialized on branch `main`.

---

## 2. Handover Audit: Current Milestone State

### What Works
1. **FastAPI Modular Monolith:** Serves REST APIs for authentication, catalogue, vendor directory, projects, indents, RFQs, quotations, PO records, Amal ERP mock webhook intake, and audit logging.
2. **Next.js 15 Frontend:** Production build compiles 9 routes (`/`, `/catalogue`, `/catalogue/[id]`, `/vendors`, `/vendors/[id]`, `/portal/builder`, `/portal/builder/rfqs/[id]`, `/portal/builder/rfqs/[id]/compare`, `/portal/vendor`, `/portal/admin`).
3. **Data Ingestion Engine:** Seeds exactly 10 categories, 184 subcategories, 6,319 materials, 272 vendors, 70 vendor cross-reference aliases (180 `vendor_aliases` rows, 0 orphans), and 129 locality strings (42 verified postal mappings, 87 flagged for human review). Seeder is 100% idempotent.
4. **Integer Paise Commercial Calculations:** Strict integer paise math prevents floating-point precision drift. Configurable GST rates (0%, 5%, 12%, 18%, 28%) are verified.
5. **Privacy Phone Masking:** Scraped unverified vendor phone numbers are masked (`+91 94431 *****`) on public endpoints.

### What Has Actually Been Tested
1. **Automated Unit & Integration Tests (pytest):**
   - 18 passing tests in `apps/api/tests` covering authentication, password security, tenant isolation, privacy masking, configurable tax calculations, and PostgreSQL dialect DDL compilation.
2. **Real Chrome Browser E2E Tests (CDP over WebSocket):**
   - Executed via `run_browser_e2e.py` controlling real Google Chrome headless.
   - Tested workflows:
     - Homepage rendering and navigation
     - Material catalogue search and material detail page
     - Vendor directory with locality filtering (Nagercoil)
     - Builder login, project creation modal, indent creation modal, and logout
     - Supplier quotation submission form
     - Side-by-side quotation comparison matrix with landed cost calculations
     - Approver authorization and binding draft PO generation.
   - 13 high-resolution visual screenshots captured in the artifact directory (`browser_01_homepage.png` to `browser_14_po_awarded.png`).

### What Remains Untested & Blocked
1. **PostgreSQL 16 Runtime Verification: BLOCKED**
   - Host environment lacks Docker Desktop daemon and local PostgreSQL 16 server.
   - Dialect DDL compilation passed for all 20 models, but live network connection, `alembic upgrade head` execution on clean PostgreSQL, and test suite execution against PostgreSQL are **BLOCKED** pending infrastructure.
2. **Real External Webhook Integrations: PENDING CREDENTIALS**
   - **Amal ERP:** Webhook adapter runs with idempotency checks, but production HMAC secret and real payload schema from the Amal team are pending.
   - **Meta WhatsApp Business API:** Runs in mock mode pending verified WhatsApp BSP credentials.

### Known Issues & Gaps
- 87 of the 129 free-form town strings require human review during vendor onboarding.
- DEC-04 (Purchase Order Ownership) and DEC-06 (Unmapped Category 11 Mapping) remain explicitly OPEN decisions requiring business and legal sign-off.

---

## 3. Required Environment Variables

When configuring the environment, use these environment variables (never commit production secrets to Git):

| Variable | Description | Local Development Default | Production Requirement |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | SQLAlchemy connection string | `sqlite:///./nanjilbuilds.db` | `postgresql+psycopg2://user:pass@host:5432/dbname` |
| `ENVIRONMENT` | Runtime environment name | `development` | `production` |
| `JWT_SECRET_KEY` | Secret key for JWT signing | `nanjilbuilds-dev-secret-key-...` | Minimum 32-byte cryptographically secure random string |
| `NEXT_PUBLIC_API_URL`| API base URL for frontend | `http://localhost:8000/api/v1` | Public HTTPS API domain (e.g. `https://api.nanjilbuilds.in/api/v1`) |
| `AMAL_WEBHOOK_SECRET`| HMAC signing secret for Amal | *(Optional / mock in dev)* | Production HMAC secret provided by Amal ERP team |
| `WHATSAPP_API_TOKEN` | Meta / BSP Cloud API token | *(Optional / mock in dev)* | Verified WhatsApp Business API Bearer token |

---

## 4. Exact Startup & Test Commands

### Backend Service (FastAPI)
```powershell
cd c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds

# Install dependencies
pip install -r apps/api/requirements.txt

# Run seed script
python packages/seed/seed_db.py

# Start API server
python -m uvicorn apps.api.src.main:app --host 127.0.0.1 --port 8000
```
- Interactive API Docs (Swagger): `http://localhost:8000/docs`
- Healthcheck Endpoint: `http://localhost:8000/api/v1/health`

### Frontend Application (Next.js 15)
```powershell
cd c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds\apps\web

# Install dependencies
npm install

# Build production bundle
npm run build

# Start production server
npm run start -- --port 3000
```
- Application Address: `http://localhost:3000`

### Automated Test Suite (pytest)
```powershell
cd c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds
pytest apps/api/tests -v
```

### Real Browser E2E Test Suite (Chrome CDP)
```powershell
cd c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds
python run_browser_e2e.py
```

---

## 5. Seed Credentials for Local Testing

| Role | Email | Password | Organization | Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **System Admin** | no default (provision via `bootstrap_admin.py`) | no hardcoded default | NanjilBuilds Platform | Platform metrics, claims queue, audit logs |
| **Builder Buyer** | `buyer@kbuilders.in` | `Buyer@Kbuild2026` | Kanyakumari Builders | Create projects, submit indents, view comparison |
| **Builder Approver** | `approver@kbuilders.in` | `Approve@Kbuild2026` | Kanyakumari Builders | Authorize awards, issue binding draft POs |
| **Supplier Admin** | `vendor@aonebricks.com` | `Vendor@AOne2026` | A One Hollow Bricks | Query RFQs, submit quotations with GST rates |

---

## 6. Open Decisions Preserved

- **DEC-04 (Purchase Order Legal Ownership):** Strictly **OPEN**. Do not establish legal PO ownership, merchant-of-record status, or buyer-seller dispute boundaries without explicit user and legal counsel approval.
- **DEC-06 (Category 11 & Unmapped Vendors):** Strictly **OPEN**. The 5 unmapped vendors in Category 11 (`Unmapped (pending product confirmation)`) are preserved in the `vendors` table and await human onboarding review; canonical materials taxonomy is preserved without change.

---

## 7. Stop Condition & Handover

- **Current Git Checkpoint:** Commit hash recorded in `git log -n 1`.
- **Milestone 2 Status:** **NOT STARTED**. In line with instructions, development is paused. Await explicit user authorization before proceeding.
- **Production Readiness:** **NOT CLAIMED**. Prototype is verified for development handover to CommandCode.
