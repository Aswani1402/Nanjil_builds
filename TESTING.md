# TESTING.md — Automated Test Suite & Verification Guide

## 1. Running the Test Suite

Execute the complete automated test suite from the project root:

```bash
cd NanjilBuilds
pytest apps/api/tests -v
python test_migrations_isolated.py
```

Execute the Next.js API route security regression & TypeScript checks:

```bash
cd NanjilBuilds/apps/web
npm test
npx tsc --noEmit
```

---

## 2. Test Suite Structure & Coverage

### Module 1: Authentication, Password Security & Tenant Isolation (`test_auth_and_security.py`)
- **`test_password_security_and_invalid_login`:** Asserts that incorrect passwords trigger HTTP 401 Unauthorized without leaking account existence.
- **`test_user_registration_and_duplicate_prevention`:** Asserts successful user creation and verifies that duplicate email registration is rejected with HTTP 400.
- **`test_cross_tenant_access_isolation`:** Verifies strict tenant boundaries (`org_id`). Asserts that User A from Organization A cannot list, view, or query projects belonging to Organization B. Direct ID queries across tenants return HTTP 404 Not Found.
- **`test_forged_and_invalid_token_rejected`:** Asserts that expired, tampered, or forged JWT tokens are rejected with HTTP 401.

### Module 2: Financial Calculations, Tax Rates & Rounding Precision (`test_financial_and_tax.py`)
- **`test_configurable_gst_rates_and_zero_tax`:** 
  - Verifies that universal 18% GST is **NOT** assumed.
  - Tests multi-tax quotation with 4 line items:
    - 0% GST (Exempt river sand under notification)
    - 5% GST (Fly ash bricks: 500 bps)
    - 18% GST (OPC cement: 1800 bps)
    - 28% GST (Polished marble: 2800 bps)
  - Asserts exact integer paise landed total without float precision loss:
    $$\text{Subtotal (₹1,53,000)} + \text{Taxes (₹13,515)} + \text{Delivery (₹5,000)} = \text{₹1,71,515.00 (17151500 paise)}$$
- **`test_rounding_and_basis_point_precision`:** Tests integer basis point arithmetic on prime/odd quantities ($13 \times \text{₹3.33}$ with 18% GST = 5108 paise). Asserts zero float rounding drift.

### Module 3: Vendor Lifecycle, Verification & Contact Masking (`test_vendor_lifecycle_and_privacy.py`)
- **`test_vendor_contact_masking_across_all_endpoints`:** Asserts that all 272 unverified legacy vendors have phone numbers masked (`******`) across directory and detail endpoints under DPDP Act 2023.
- **`test_vendor_claim_approval_and_verification_queue`:** Tests the full vendor trust pipeline:
  1. Unverified vendor submits self-claim with explicit WhatsApp communication consent.
  2. Submits GST certificate for review.
  3. Platform admin inspects `/api/v1/admin/verifications` queue.
  4. Admin executes approval decision.
  5. Asserts vendor is updated to `is_verified = TRUE`, unmasking verified contact details.

### Module 4: PostgreSQL 16 Dialect Compatibility (`test_postgres_compatibility.py`)
- **`test_postgresql_dialect_ddl_compilation`:** Compiles all 20 SQLAlchemy tables, primary keys, and foreign keys against `sqlalchemy.dialects.postgresql.dialect()`. Asserts clean PostgreSQL DDL generation with zero syntax errors.
- **`test_financial_columns_are_bigint_for_postgres`:** Asserts that all 12 commercial columns ending in `_paise` compile as signed 64-bit `BIGINT` in PostgreSQL.

> [!IMPORTANT]
> **PostgreSQL Verification Status:** Use `test_postgres_migrations_safe.py` only with an explicitly verified local `127.0.0.1`/`localhost` database whose name ends in `_test`. The checked disposable instance verified the real Alembic chain through `0021_private_upload_objects`; PostgreSQL application compatibility is not inferred from SQLite.

### Migration baseline policy

- `0001_initial_schema` is preserved as the historical bootstrap and is intentionally not rewritten.
- A new empty database runs `alembic -c packages/db/alembic.ini upgrade head`, which applies `0001` and then `0002` through the current head.
- An existing Alembic-managed database runs the same forward upgrade from its recorded revision. If its revision is missing or unknown, stop for schema/version reconciliation; do not stamp blindly.
- Downgrade testing is supported from the current head to `0005_add_active_rfq_claims` and re-upgrade. Downgrade below `0002` is not a rollback mechanism because the historical baseline has no downgrade operation.

### Private upload storage

Tests force `UPLOAD_STORAGE_BACKEND=local` and a temporary `UPLOAD_STORAGE_ROOT`. Staging/production must configure an S3-compatible private bucket; the local adapter is rejected in those environments. Upload tests verify extension/size validation, tenant/vendor ownership, persisted object metadata, and short-lived signed access capabilities.

### Module 5: End-to-End Procurement Workflow (`test_procurement_workflow.py`)
- **`test_full_procurement_workflow_end_to_end`:**
  - Buyer logs in and creates material requirement indent for 500 bags of OPC Cement and 5 tonnes of Fe550 TMT Rebar.
  - Dispatches RFQ `RFQ-NGL-YYYY-XXXX` with automated supplier matching.
  - Two competing vendors submit quotations in integer paise.
  - Side-by-side comparison matrix sorts quotes deterministically by lowest landed cost.
  - Role-based security check: Buyer attempting to award is blocked (HTTP 403 Forbidden).
  - Approver (Managing Director) authorizes award → Generates sequential Purchase Order `PO-NGL-YYYY-XXXX`.
  - PO status is updated from `issued` to `acknowledged`.

### Module 6: Materials Catalogue & Locality Filtering (`test_health_and_catalogue.py`)
- **`test_health_check`:** Confirms database connectivity and exact record counts: 6,319 materials, 272 vendors.
- **`test_catalogue_categories_and_counts`:** Asserts all 10 canonical categories are present with subcategory relationships.
- **`test_catalogue_materials_search`:** Full-text search and pagination across materials.
- **`test_vendor_town_filter`:** Verifies town normalization filters for Nagercoil, Thuckalay, and Marthandam.

### Module 7: Amal ERP Intake & WhatsApp Compliance (`test_amal_and_notifications.py`)
- **`test_amal_indent_intake_and_idempotency`:** Tests external indent webhook intake with duplicate payload prevention.
- **`test_whatsapp_opt_out_compliance`:** Tests inbound `STOP` webhook revoking vendor WhatsApp communication consent.

---

## 3. Actual Test Execution Log

```text
============================= test session starts =============================
platform win32 -- Python 3.13.3, pytest-8.4.2, pluggy-1.6.0
rootdir: C:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds

apps/api/tests/test_amal_and_notifications.py::test_amal_indent_intake_and_idempotency PASSED [  5%]
apps/api/tests/test_amal_and_notifications.py::test_whatsapp_opt_out_compliance PASSED [ 11%]
apps/api/tests/test_auth_and_security.py::test_password_security_and_invalid_login PASSED [ 16%]
apps/api/tests/test_auth_and_security.py::test_user_registration_and_duplicate_prevention PASSED [ 22%]
apps/api/tests/test_auth_and_security.py::test_cross_tenant_access_isolation PASSED [ 27%]
apps/api/tests/test_auth_and_security.py::test_forged_and_invalid_token_rejected PASSED [ 33%]
apps/api/tests/test_financial_and_tax.py::test_configurable_gst_rates_and_zero_tax PASSED [ 38%]
apps/api/tests/test_financial_and_tax.py::test_rounding_and_basis_point_precision PASSED [ 44%]
apps/api/tests/test_health_and_catalogue.py::test_health_check PASSED                    [ 50%]
apps/api/tests/test_health_and_catalogue.py::test_catalogue_categories_and_counts PASSED [ 55%]
apps/api/tests/test_health_and_catalogue.py::test_catalogue_materials_search PASSED   [ 61%]
apps/api/tests/test_health_and_catalogue.py::test_vendors_directory_and_privacy_gating PASSED [ 66%]
apps/api/tests/test_health_and_catalogue.py::test_vendor_town_filter PASSED            [ 72%]
apps/api/tests/test_postgres_compatibility.py::test_postgresql_dialect_ddl_compilation PASSED [ 77%]
apps/api/tests/test_postgres_compatibility.py::test_financial_columns_are_bigint_for_postgres PASSED [ 83%]
apps/api/tests/test_procurement_workflow.py::test_full_procurement_workflow_end_to_end PASSED [ 88%]
apps/api/tests/test_vendor_lifecycle_and_privacy.py::test_vendor_contact_masking_across_all_endpoints PASSED [ 94%]
apps/api/tests/test_vendor_lifecycle_and_privacy.py::test_vendor_claim_approval_and_verification_queue PASSED [100%]

============================= 18 passed in 1.18s ==============================
```
