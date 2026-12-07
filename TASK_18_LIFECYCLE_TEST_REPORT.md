# TASK 18 — LIFECYCLE TEST REPORT

**Final run date:** 2026-12-08
**Primary consolidated test:** `apps/api/tests/test_task18_full_lifecycle.py`
**Database:** disposable Alembic-built SQLite test database configured by `apps/api/tests/conftest.py`
**Protected DB:** unchanged; SHA-256 `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`

## Result

The consolidated end-to-end lifecycle test passed, and the full FastAPI suite finished at **131 passed, 0 failed**. The lifecycle test verifies both API responses and direct database read-back for persisted rows and final financial/state values.

## Covered journey

| Stage | Verified behavior | Evidence |
|---|---|---|
| 1. Builder registration/login | Builder account is registered and receives a JWT. | API response + subsequent authorized calls |
| 2. Project creation | Project persists under the builder organization. | Direct `projects` read-back, including generated suffix/name |
| 3–4. Requirement creation/submission | Requirement and line item persist; requirement code has `REQ-` prefix. | Direct `requirements` and `requirement_line_items` read-back |
| 5. RFQ generation | RFQ persists in `open` state with an `RFQ-NGL-` number. | Direct `rfqs` read-back |
| 6. Vendor accessibility | Two registered/approved vendors receive signed invite links for the RFQ. | Invite-link response contains both vendor IDs |
| 7. Vendor A quote | Vendor A submits a quantity-locked structured quote with its own session. | Direct `quotes` read-back |
| 8. Vendor B quote | Vendor B submits a competing quote; RFQ now has two quotes. | Direct quote count read-back |
| Quantity/unit integrity | A tampered quantity of 999 against a locked quantity of 100 is rejected with 400. | API status |
| 9–10. Quote comparison | Builder comparison returns both quotes. | `quotes_count == 2` |
| 11–12. Award authorization | A vendor cannot award (403/404). An in-organization approver can. | API statuses |
| 13–16. Approval and PO generation | Quote becomes `awarded`; PO and PO items persist with `PO-NGL-` numbering. | Direct `quotes`, `purchase_orders`, and `purchase_order_items` read-back |
| Duplicate award | Re-awarding the awarded quote is rejected (400/409). | API status |
| PO visibility/isolation | Awarded vendor sees the PO; non-awarded vendor does not. | Organization/vendor-scoped PO lists |
| 17. PO acknowledgement | Builder acknowledgement is forbidden (403); awarded vendor acknowledgement succeeds. | Direct PO status becomes `acknowledged` |
| 19. Partial GRN | Receiving 60 of 100 sets the PO to partial delivery. | Direct GRN count read-back |
| Over-receipt | Receiving more than the remaining quantity is rejected with 400. | API status |
| Duplicate GRN | Reusing a GRN number is rejected with 409. | API status |
| 20. Remaining GRN | Receiving the remaining quantity completes delivery. | PO becomes `delivered`; `all_fulfilled` is true; second GRN read back |
| Terminal-state guard | A delivered PO rejects further GRNs with 400. | API status |
| 21. Invoice submission | Awarded vendor submits an invoice for the full PO total. | Direct `po_invoices` read-back with `submitted` status |
| 22. Invoice review authorization | Vendor review is forbidden (403); builder review succeeds. | API statuses |
| Duplicate invoice | Reusing the invoice number is rejected with 409. | API status |
| 23. Payment status | Vendor payment recording is forbidden (403); builder records full payment as an internal status. | Direct `po_payments` read-back; response balance is zero |
| 24. Final history/financial state | Final PO detail shows invoice `paid`, zero outstanding balance, delivered PO, and one PO item. | API response + direct DB read-back |

## Edge cases and concurrency evidence

The consolidated lifecycle covers:

- quantity tampering;
- vendor attempting to award;
- duplicate award;
- cross-vendor PO visibility;
- builder attempting vendor acknowledgement;
- partial and remaining receipt;
- over-receipt;
- duplicate GRN number;
- terminal delivered-state rejection;
- vendor attempting invoice approval;
- duplicate invoice number;
- vendor attempting payment recording.

The broader suite additionally covers procurement concurrency in `test_procurement_concurrency.py`, signed-vendor security, PO lifecycle behavior, approval tiers, service RFQs, catalogue/vendor mappings, imports, integrations, Amal/notification mocks, and WhatsApp foundations. The final full-suite result was **131 passed, 0 failed**.

## Date-fixture correction

The first final full-suite run exposed one failure in `test_procurement_workflow.py`: its RFQ deadline and quote validity dates were fixed in December 2026 and had become past dates by the 2026-12-08 run date. The test fixture dates were moved to December 2035. This changes only test data, not production deadline validation. The targeted test then passed, followed by the full suite at 131/131.

## Authorization and rejection summary

Verified denials include vendor award attempts, builder PO acknowledgement, vendor invoice review, vendor payment recording, quantity tampering, over-receipt, duplicate award/GRN/invoice submissions, non-admin admin-endpoint access, invalid tokens, inactive-account login, and public admin self-registration.

## Intentional lifecycle boundaries

- Payment recording is an internal status/financial record only; no money transfer or payment gateway is claimed.
- Requirement cancellation and server-side requirement drafts are not implemented and remain blockers.
- Live Amal/WhatsApp dispatch is not part of the verified lifecycle; mock/intake paths are separately tested.
- Browser-facing Next.js dispatcher gaps listed in the traceability matrix are not upgraded by this FastAPI lifecycle result.
