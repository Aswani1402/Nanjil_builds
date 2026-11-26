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

## 4. Next Recommended Phase & Tasks

- **Current Implementation State:** Phase 1 (Foundation & Data), Phase 2 (Directory & Onboarding), Phase 3 (Intake & RFQ), Phase 4 (Commercial & POs), Phase 5 (Operations & Admin) are fully operational and verified by automated tests.
- **Recommended Next Task:**
  1. Once the external Amal team supplies the official HMAC secret and schema, configure the production driver in `apps/api/src/modules/amal.py`.
  2. Implement WhatsApp Business Cloud API webhook credentials in `apps/api/src/modules/notifications.py` when Meta BSP onboarding is completed.
  3. Prepare Phase 6 (Monetization & Visibility Auction) once initial organic procurement volume is established.
