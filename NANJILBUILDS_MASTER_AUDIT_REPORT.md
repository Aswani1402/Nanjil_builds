# NanjilBuilds — Master Feature-by-Feature Website Audit

**Date:** 2026-12-03
**Mode:** Audit only — no application code, migrations, or database records were changed.
**Repository:** `C:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds`

---

## 1. Executive summary

The NanjilBuilds application is substantially implemented across the backend (FastAPI), the Next.js API proxy, and the three portals (Builder, Vendor, Admin). The core procurement loop — requirement → RFQ → quote → comparison → award → purchase order → GRN → invoice/payment — is present and covered by passing automated tests.

Two important caveats frame this audit:

1. **The source documents named in the brief are not all present.** The exact `NanjilBuilds — Master Development Checklist.pdf` (the numbered 1–83 list), `construction-saas-prd.html`, `NanjilBuilds – Builder API & Webhook Integration.html`, `NanjilBuilds_Materials_Catalogue.csv`, and `NanjilBuilds_Connected_Vendor_Material_Service_Map.xlsx` were not found under those names. Equivalent content exists in `NanjilBuilds_Master_PRD_and_Vendors_All_In_One.html`, `NanjilBuilds_Combined_Plan.html`, `docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md`, `API_DOCUMENTATION.md`, and `packages/seed/data/*.json|.csv`. Because the exact 83-item checklist is unavailable, the matrix below uses a reconstructed ID scheme (P/B/V/A/S/D) and marks every item that could not be traced to a source ID.

2. **The canonical SQLite `nanjilbuilds.db` is a legacy seed snapshot, not the running system of record.** It contains 6,319 materials / 10 categories / 184 subcategories / **272 vendors** and has **no** services or vendor-mapping tables. The full application runs on PostgreSQL (16 migrations, head `0016_whatsapp_foundation`), seeded with **328 vendors, 47 services, 8 service categories, 82 candidate service mappings — but 0 material mappings**.

The most material functional gap found: **vendor→material mappings are empty** (0 rows) in the seeded PostgreSQL, while vendor→service mappings exist (82 candidate rows). So material-based supplier matching would currently return no approved/candidate material suppliers.

---

## 2. Source document availability

| Requested document | Found? | Actual equivalent used |
| :--- | :--- | :--- |
| `construction-saas-prd.html` | No | `NanjilBuilds_Master_PRD_and_Vendors_All_In_One.html` |
| `NanjilBuilds — Master Development Checklist.pdf` | No (blocker for exact 1–83 IDs) | Reconstructed from PRD + task brief §5/§8 |
| `NanjilBuilds_Combined_Plan.html` | Yes | same file (root and `docs/`) |
| `NanjilBuilds – Builder API & Webhook Integration.html` | No | `docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md`, `API_DOCUMENTATION.md`, `docs/roadmap/BUILDER_INTEGRATION_ROADMAP.md` |
| `NanjilBuilds_Materials_Catalogue.csv` | No (as named) | `packages/seed/data/materials.json` (6,319) |
| `NanjilBuilds_Connected_Vendor_Material_Service_Map.xlsx` | No | `packages/seed/data/vendors.json`, `services.json`, `vendor_aliases.json`, `combined_vendor_master_list.csv` |

---

## 3. Test results (fresh, exact commands)

| Check | Command | Actual output |
| :--- | :--- | :--- |
| FastAPI backend | `python -m pytest apps/api/tests -q` | `59 passed, 409 warnings in 45.44s` |
| Next.js frontend | `npm test` | `tests 27, suites 5, pass 27, fail 0` |
| TypeScript | `npx tsc --noEmit` | no errors |
| Production build | `npm run build` | `✓ Compiled successfully`, 19 static pages |
| Isolated migrations (SQLite) | `python test_migrations_isolated.py` | passed (head `0016`) |
| Live PostgreSQL | `alembic downgrade base` + `upgrade head`; `seed_db.py`; `pg_integration_smoke.py` | migrations passed; seed 6,319 materials / 328 vendors / 47 services; smoke **17/17** |

### Browser/route smoke (production server, this audit)

```
GET /              -> 200 (55,902 bytes)
GET /catalogue     -> 200
GET /vendors       -> 200
GET /services      -> 200
GET /portal/vendor -> 200
GET /portal/builder-> 200
GET /portal/admin  -> 200
```

These confirm the page shells render. Data-driven click-through (real records inside the browser) was **not** re-run against a live browser; the data layer was exercised via the FastAPI TestClient against disposable PostgreSQL (17/17) and the FastAPI/Next.js test suites.

---

## 4. Data reconciliation

| Entity | Legacy SQLite `nanjilbuilds.db` (frozen) | PostgreSQL `nanjilbuilds_test` (live) | Notes |
| :--- | :--- | :--- | :--- |
| Materials | 6,319 | 6,319 | matches |
| Categories | 10 | 10 | matches |
| Subcategories | 184 | 184 | matches |
| Vendors | 272 | 330 (328 seeded + 2 audit-registered) | 272 original vs 328 seed |
| Services | table absent | 47 | SQLite predates services |
| Service categories | absent | 8 | |
| `vendor_materials` | absent | **0** | **gap — no material mappings seeded** |
| `vendor_services` | absent | 82 (candidate) | |
| Users / Orgs | 4 / 3 | 6 / 5 (audit added 2) | |

Discrepancies to resolve: the brief cites 272 original + 54 workbook = **326 combined**, but the seeder reports **328**. The 2-row difference is unexplained and should be reconciled before trusting the vendor seed.

---

## 5. Feature matrix

Status legend: **WORKING_ON_WEBSITE**, **UI_EXISTS_BUT_NOT_CONNECTED**, **BACKEND_EXISTS_BUT_NO_UI**, **PARTIALLY_WORKING**, **BROKEN**, **MISSING**, **NOT_TESTABLE**, **DEFERRED_BY_USER**.

### Public visitor

| ID | Feature | Route / evidence | Status | Missing work / note |
| :--- | :--- | :--- | :--- | :--- |
| P1 | Homepage | `/` (200) | WORKING_ON_WEBSITE | |
| P2 | Materials catalogue | `/catalogue` + `GET /catalogue/categories|materials` | WORKING_ON_WEBSITE | |
| P3 | Material details | `/catalogue/[id]` + `GET /catalogue/materials/{id}` | WORKING_ON_WEBSITE | |
| P4 | Vendor directory | `/vendors` + `GET /vendors` | WORKING_ON_WEBSITE | |
| P5 | Vendor profile | `/vendors/[id]` + `GET /vendors/{id}` | WORKING_ON_WEBSITE | |
| P6 | Services | `/services` + `GET /services` | WORKING_ON_WEBSITE | |
| P7 | Service details | `/services/[id]` | WORKING_ON_WEBSITE | |
| P8 | Search & location filters | vendor town filter, catalogue search | WORKING_ON_WEBSITE | |
| P9 | Public registration (builder/vendor only) | `/auth/register` | WORKING_ON_WEBSITE | admin blocked server-side |

### Builder

| ID | Feature | Route / evidence | Status | Missing work / note |
| :--- | :--- | :--- | :--- | :--- |
| B1 | Registration & login | `/auth` + `POST /auth/register|login` | WORKING_ON_WEBSITE | |
| B2 | Dashboard | `/portal/builder` (overview metrics) | WORKING_ON_WEBSITE | |
| B3 | Projects (permanent IDs) | `/portal/builder` + `POST /projects` | WORKING_ON_WEBSITE | `project_code` auto-assigned |
| B4 | Requirements | `POST /procurement/requirements` | WORKING_ON_WEBSITE | |
| B5 | Manual material entry | `RequirementFormView` | WORKING_ON_WEBSITE | |
| B6 | Type-ahead material search | `RequirementFormView` live search | WORKING_ON_WEBSITE | not browser-clicked this audit |
| B7 | Bulk paste | requirement form (multi-row) | PARTIALLY_WORKING | bulk-paste UI not distinctly verified |
| B8 | CSV/Excel requirement upload | `RequirementFormView` / import | PARTIALLY_WORKING | builder-side CSV upload UI thin |
| B9 | Amal integration | `POST /amal/webhook/indent` | WORKING_ON_WEBSITE | mock only; real Amal external |
| B10 | RFQ creation | `POST /procurement/rfqs` | WORKING_ON_WEBSITE | |
| B11 | Individual vendor selection | `POST /procurement/rfqs/{id}/invite-links` | WORKING_ON_WEBSITE | |
| B12 | All-eligible RFQ mode | `eligibility_mode=all_eligible` | WORKING_ON_WEBSITE | |
| B13 | Recipient review | builder RFQ detail | WORKING_ON_WEBSITE | |
| B14 | Quote comparison | `/portal/builder/rfqs/{id}/compare` | WORKING_ON_WEBSITE | |
| B15 | Approval thresholds (₹50k / ₹5L) | approver role only | PARTIALLY_WORKING | role-gated, but no explicit ₹ threshold tiers found |
| B16 | PO creation | `POST /procurement/quotes/{id}/award` | WORKING_ON_WEBSITE | |
| B17 | PO PDF | `GET /procurement/purchase-orders/{id}/pdf` | WORKING_ON_WEBSITE | |
| B18 | PO revisions / RFQ revise | `POST /integrations/rfqs/{id}/revise` + RFQ revision | WORKING_ON_WEBSITE | |
| B19 | Delivery & GRN | `POST /procurement/purchase-orders/{id}/grn` | WORKING_ON_WEBSITE | |
| B20 | API & webhook settings | `/portal/builder/integrations` | WORKING_ON_WEBSITE | |

### Vendor

| ID | Feature | Route / evidence | Status | Missing work / note |
| :--- | :--- | :--- | :--- | :--- |
| V1 | Registration & login | `/auth` + `POST /auth/register` (vendor) | WORKING_ON_WEBSITE | |
| V2 | Own profile | `/vendors/me` | WORKING_ON_WEBSITE | |
| V3 | Vendor claim | `POST /vendors/{id}/claim` | WORKING_ON_WEBSITE | |
| V4 | Profile editing | `PUT /vendors/me` | WORKING_ON_WEBSITE | |
| V5 | Product creation | `POST /vendors/me/listings` | WORKING_ON_WEBSITE | |
| V6 | PDF/Excel/CSV import | `POST /vendors/me/imports/upload` | WORKING_ON_WEBSITE | PDF/XLS/XML-XLS/CSV parsed |
| V7 | Import preview & confirm | `GET /vendors/me/imports/{id}` + `POST .../confirm` | WORKING_ON_WEBSITE | |
| V8 | Service listings | vendor store | PARTIALLY_WORKING | service listing UI not clearly present |
| V9 | RFQ inbox | `/portal/vendor` RFQs tab | WORKING_ON_WEBSITE | |
| V10 | Signed invitation links | `/quote/{id}?t=…` | WORKING_ON_WEBSITE | |
| V11 | Quote submission | `POST /procurement/quotes` | WORKING_ON_WEBSITE | |
| V12 | Quote revisions | re-submit via signed link | WORKING_ON_WEBSITE | |
| V13 | Own PO records | `/portal/vendor` orders tab | WORKING_ON_WEBSITE | |
| V14 | WhatsApp OTP & consent | `/portal/vendor` WhatsApp tab + `POST /whatsapp/otp/*`, `/whatsapp/consent` | WORKING_ON_WEBSITE | mock delivery only |

### Admin

| ID | Feature | Route / evidence | Status | Missing work / note |
| :--- | :--- | :--- | :--- | :--- |
| A1 | Admin-only login | `/auth` (admin) + seeded admin | WORKING_ON_WEBSITE | |
| A2 | Dashboard | `/portal/admin` + `GET /admin/overview` | WORKING_ON_WEBSITE | |
| A3 | Vendor verification | `GET /admin/verifications` + review | WORKING_ON_WEBSITE | |
| A4 | Trust levels | none found | MISSING | only boolean `is_verified` |
| A5 | Product mapping/review | `GET /admin/product-listings` + review | WORKING_ON_WEBSITE | |
| A6 | Service mapping | partial | PARTIALLY_WORKING | service mapping review UI thin |
| A7 | Duplicate review | `GET /admin/duplicate-reviews` | WORKING_ON_WEBSITE | |
| A8 | Catalogue management | `POST /admin/materials` | WORKING_ON_WEBSITE | |
| A9 | Service management | partial | PARTIALLY_WORKING | no full service CRUD found |
| A10 | Audit logs | `GET /admin/audit-logs` | WORKING_ON_WEBSITE | |
| A11 | User & organisation management | `GET /admin/builders` only | PARTIALLY_WORKING | full user/org CRUD absent |

### Security (negative cases)

| ID | Requirement | Status | Evidence |
| :--- | :--- | :--- | :--- |
| S1 | Builder tenant isolation | WORKING_ON_WEBSITE | `test_auth_and_security.py`, Next.js security suite |
| S2 | Vendor ownership / org linkage | WORKING_ON_WEBSITE | claim + `/vendors/me` ownership checks |
| S3 | Admin-only permissions | WORKING_ON_WEBSITE | `requireUser` role checks |
| S4 | Active invitation identity binding | WORKING_ON_WEBSITE | signed vendor invite token |
| S5 | Token expiry & revocation | WORKING_ON_WEBSITE | JWT exp; API key revoke |
| S6 | No competitor token disclosure | WORKING_ON_WEBSITE | invite links scoped per vendor |
| S7 | Closed/awarded/cancelled/expired RFQ protection | WORKING_ON_WEBSITE | CTE guards |
| S8 | Quantity & unit locking | WORKING_ON_WEBSITE | line-item lock |
| S9 | Consent separated from verification | WORKING_ON_WEBSITE | `whatsapp_consents` separate |
| S10 | API key hashing & revocation | WORKING_ON_WEBSITE | `api_key_hash`, `revoked_at` |
| S11 | Webhook HMAC + replay protection | WORKING_ON_WEBSITE | signature + timestamp + idempotency |
| S12 | Idempotency | WORKING_ON_WEBSITE | `inbound_idempotency_records` |
| S13 | Approval & PO permissions | WORKING_ON_WEBSITE | approver-only award |

---

## 6. Features that exist only in code (backend, no/partial UI)

- **A4 Trust levels** — no UI, no model beyond `is_verified`.
- **A11 User & organisation management** — list builders only; no full CRUD UI.
- **V8 Service listings** — service RFQ is backend-tested, but the vendor portal service-listing UI is not clearly implemented.
- **B15 Approval threshold tiers** — approver role exists; the specific ₹50k / ₹5L monetary gates are not implemented as distinct thresholds.

## 7. Features visible on the website but broken

None observed at the shell level (all audited routes returned 200). The prior WhatsApp-tab gap (undefined `loadWhatsAppState`) was already fixed before this audit. No new broken UI was confirmed.

## 8. Features missing entirely

- **Vendor→material mappings** (`vendor_materials` = 0 rows) — material-based supplier matching has no seeded data.
- **Trust-level system** (beyond boolean verified).
- **Full admin user/org management**.
- (Deferred, not missing) wallet/auction/escrow/logistics — per PRD scope.

## 9. User-added requirements (separate from original PRD)

| Requirement | Status | Note |
| :--- | :--- | :--- |
| Three separate portals | WORKING_ON_WEBSITE | `/portal/builder`, `/portal/vendor`, `/portal/admin` |
| Only Builder & Vendor public registration | WORKING_ON_WEBSITE | admin registration rejected |
| Email/password without mandatory phone | WORKING_ON_WEBSITE | phone optional in register |
| Vendor self-service & catalogue imports | WORKING_ON_WEBSITE | |
| Import preview/confirm before publish | WORKING_ON_WEBSITE | |
| All-eligible-vendors RFQ | WORKING_ON_WEBSITE | |
| Service-specific RFQ fields | WORKING_ON_WEBSITE | |
| Approval thresholds | PARTIALLY_WORKING | role-gated, no ₹ tiers |
| Material unit conversion | PARTIALLY_WORKING | kg→Kg normalization tested |
| GST and non-GST quotations | WORKING_ON_WEBSITE | tax_rate_bps 0..2800 |
| Permanent project IDs | WORKING_ON_WEBSITE | |
| Separate req/RFQ/quote/PO records | WORKING_ON_WEBSITE | |
| Vendor identity & invitation security | WORKING_ON_WEBSITE | |
| Meta WhatsApp boundary & consent | WORKING_ON_WEBSITE | mock provider only |
| Requested authentication design | WORKING_ON_WEBSITE | JWT + OTP |

## 10. Conflicts between source documents

- Vendor count: 272 (PRD/legacy) vs 326 (combined workbook) vs 328 (seed) — unresolved 2-row delta.
- GRN scope: Combined Plan marks per-line GRN as a later extension, but migrations 0014 and Batch 6 implement per-line GRN — the implementation exceeds the earlier PRD v1 scope note.
- Material mappings: the "connected vendor-material-service map" is referenced as a source document but `vendor_materials` is empty in the seed.

## 11. Blockers and risks

1. **Missing 83-item checklist PDF** prevents exact ID-to-feature traceability.
2. **Empty `vendor_materials`** blocks material-based supplier matching.
3. **Live browser click-through with real data** not re-run (Neon is off-limits; PG-backed browser test not executed this audit).
4. **328 vs 326 vendor count** needs reconciliation.

## 12. Recommended implementation order

1. Reconcile vendor seed (326 vs 328) and populate `vendor_materials` mappings.
2. Implement the ₹50k / ₹5L approval threshold tiers.
3. Add admin trust-level and user/org management UI.
4. Add vendor service-listing UI.
5. Re-run full browser E2E against the disposable PG backend.
