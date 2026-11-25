# TESTING.md — Automated Test Suite & Verification Guide

## 1. Running the Test Suite

Run the full pytest suite from the project root:

```bash
cd NanjilBuilds
pytest apps/api/tests -v
```

---

## 2. Test Coverage & Verifications

### 1. `apps/api/tests/test_health_and_catalogue.py`
- **`test_health_check`:** Asserts database connection and confirms exact records in DB: 6,319 materials and 272 vendors.
- **`test_catalogue_categories_and_counts`:** Asserts all 10 canonical categories are present (Exterior, Interior, MEP & Building Services, etc.).
- **`test_catalogue_materials_search`:** Performs full-text search queries (e.g. `cement`, `steel`) and verifies pagination and spec attributes.
- **`test_vendors_directory_and_privacy_gating`:** Verifies that unverified legacy vendor phone numbers are masked (`******`) for privacy.
- **`test_vendor_town_filter`:** Verifies town normalization filters for Nagercoil, Thuckalay, and Marthandam.

### 2. `apps/api/tests/test_procurement_workflow.py`
- **`test_full_procurement_workflow_end_to_end`:**
  - Authenticates buyer and retrieves active project.
  - Creates material requirement for 500 bags of OPC Cement and 5 tonnes of Fe550 TMT Rebar.
  - Dispatches RFQ and auto-matches suppliers.
  - Vendor A submits quotation in integer paise:
    - Subtotal = 50,000,000 paise (₹5,00,000)
    - 18% GST = 9,000,000 paise (₹90,000)
    - Delivery = 300,000 paise (₹3,000)
    - Landed Total = 59,300,000 paise (₹5,93,000.00)
  - Vendor B submits competitor quotation: Landed Total = 60,430,000 paise (₹6,04,300.00).
  - Generates deterministic side-by-side comparison matrix and verifies Vendor A is recommended.
  - Verifies role-based security: Buyer attempting to award receives HTTP 403 Forbidden.
  - Authenticates approver (MD) and authorizes award → Generates sequential PO `PO-NGL-YYYY-XXXX`.
  - Updates PO status to `acknowledged`.

### 3. `apps/api/tests/test_amal_and_notifications.py`
- **`test_amal_indent_intake_and_idempotency`:** Tests inbound Amal ERP webhook; verifies duplicate external IDs return `already_processed` without duplicate records.
- **`test_whatsapp_opt_out_compliance`:** Tests webhook receiving `STOP` and asserts vendor `whatsapp_opt_in` is revoked.
