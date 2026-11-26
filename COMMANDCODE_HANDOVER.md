# COMMANDCODE_HANDOVER.md — Continued Development Protocol

This repository is strictly structured so that you or any other developer can immediately open this exact same folder in **CommandCode** or Antigravity and continue development without restarting or refactoring.

---

## 1. Project Location & Isolation Confirmation

- **Workspace Path:** `c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds`
- **Isolation Status:** 100% isolated. Zero interaction with MATERIQ. No shared dependencies, databases, or Git history.
- **Git Repository:** Initialized cleanly with branch `main`.

---

## 2. Immediate Setup & Verification Steps

When opening this folder in CommandCode:

```bash
# Step 1: Verify Python & Environment
python --version  # Python 3.12+ / 3.13
pip install -r apps/api/requirements.txt

# Step 2: Run Automated Tests
pytest apps/api/tests -v
# Output will confirm 18 passing tests verifying 6,319 materials, 272 vendors, 180 aliases, and PostgreSQL compatibility.

# Step 3: Run Backend Service
python apps/api/src/main.py
# API runs at http://localhost:8000 (Docs: http://localhost:8000/docs)

# Step 4: Run Frontend Service
cd apps/web
npm install
npm run dev
# Web app runs at http://localhost:3000
```

---

## 3. Seed Credentials for Local Testing

| Role | Email | Password | Organization | Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **System Admin** | `admin@nanjilbuilds.in` | `Admin@Nanjil2026` | NanjilBuilds Platform | Metrics, Review Claims, View Audit Logs |
| **Builder Buyer** | `buyer@kbuilders.in` | `Buyer@Kbuild2026` | Kanyakumari Builders | Create Requirements, View Comparison Matrix |
| **Builder Approver** | `approver@kbuilders.in` | `Approve@Kbuild2026` | Kanyakumari Builders | Authorize Awards, Issue Binding POs |
| **Supplier Admin** | `vendor@aonebricks.com` | `Vendor@AOne2026` | A One Hollow Bricks | Submit Quotations, Edit Products |

---

## 4. Current Milestone State & Blocked Items

- **Milestone 1 State:** Scaffolding, Core Schema, Catalogue Seed Engine, and Vendor Aliases implemented and verified against SQLite.
- **PostgreSQL 16 Status:**
  - PostgreSQL Dialect DDL Compilation: **COMPLETED** (`test_postgres_compatibility.py` passes all 20 models).
  - PostgreSQL Connection / Migration / Test Execution: **BLOCKED** on this host due to absence of Docker daemon or local PostgreSQL server.
- **Open Architectural Decisions:**
  - **DEC-04 (PO Ownership & Legal Model):** Strictly **OPEN**. Do not establish legal terms, merchant-of-record status, or buyer-vendor dispute liability without user approval.
  - **DEC-06 (Category 11 Reconciliation):** Strictly **OPEN**. The 5 unmapped vendors in Category 11 (`Unmapped (pending product confirmation)`) are preserved in `vendors` table and await human onboarding review; canonical materials taxonomy is preserved without change.
- **Next Step:** Await user review and authorization before initiating Milestone 2. Do not claim production readiness.
