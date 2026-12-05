# Task 11A — Connected Catalogue and Procurement Mapping Audit

**Audit Mode:** Strict Read-Only Code, Schema, Seed, and Database Inspection  
**Primary Database Inspected:** [nanjilbuilds.db](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/nanjilbuilds.db) (SQLite, `alembic_version = 0005_add_active_rfq_claims`, `25` tables, SHA-256 `ea6b25a7674bb11b4716cff44c262456784ba4331e978e3f67fe2681db115071`)  
**PostgreSQL Staging Schema Verified (Read-Only):** Local disposable PostgreSQL 16.14 (`nanjilbuilds_test`, `alembic_version = 0007_procurement_concurrency`, `26` tables)  
**Companion Deliverables:**
- [TASK_11A_SCHEMA_AND_RELATIONSHIP_MAP.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/TASK_11A_SCHEMA_AND_RELATIONSHIP_MAP.md)
- [TASK_11A_IMPLEMENTATION_SEQUENCE.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/TASK_11A_IMPLEMENTATION_SEQUENCE.md)

---

## Executive Readiness Summary

The existing NanjilBuilds catalogue, vendor directory, and procurement pipeline **cannot yet reliably support** a production connected catalogue or the generic Builder Integration Framework (including automated inbound indents from Amal) without targeted remediation:

1. **Catalogue Unit & Spec Uniformity:** Every single one of the **`6,319`** persisted `materials` rows has `unit = 'Unit'` and `spec = NULL` (`0` material-specific units, `0` technical specs, `373` cross-category exact duplicate material names).
2. **Missing Service Catalogue:** There is **zero persisted service taxonomy**. [apps/web/src/app/services/page.tsx](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/services/page.tsx) renders `6` hardcoded groups, `38` hardcoded labels, and fabricated placeholder provider counts (`48`, `64`, `32`, `52`, `38`, `26` = `260`) while creating free-text `RequirementLineItem` records with `unit = "Unit"` that cannot match any supplier.
3. **Unverified & Coarse Supplier Mappings:** `271` of `272` (`99.63%`) vendors in `nanjilbuilds.db` are unverified directory listings (`is_verified = 0`, `whatsapp_opt_in = 0`, `org_id = NULL`). Zero confirmed material-level or service-level supplier mappings exist; `vendor_categories` (`272` rows) and `vendor_aliases` (`180` rows) only map at coarse category/subcategory string level, leaving **`129` of `184` (`70.1%`)** material subcategories with zero mapped vendors and **`9` distinct vendor subcategory strings (`37` vendors)** + **`59` alias targets (`32.8%`)** unmatched against `material_subcategories`.
4. **Split-Brain Runtime Implementations:** Next.js [categories/route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/catalogue/categories/route.ts) and [materials/route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/catalogue/materials/route.ts) serve static [catalogue.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/catalogue.json) instead of PostgreSQL, while Next.js `amalIndent` ([route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L3201-L3292)) diverges from FastAPI [amal.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/amal.py) on authentication, validation, idempotency, and `amal_sync_logs` column names.
5. **Broken Unit Normalization & Line-Item Traceability:** Quantities are stored as integers (`BigInteger`), `normalizeUnit()` in [requirement-intake.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/lib/requirement-intake.ts#L26-L40) silently maps `kg` $\rightarrow$ `"Tonnes"` without scaling quantity, and `POST /quotes` does not bind or lock quote line-item units/quantities to `requirement_line_items` on the server (`84/84` existing `quote_line_items` have `requirement_line_item_id = NULL`).

---

## Phase 1 — Material Catalogue Audit

### 1.1 Schema, Models, Migrations, and Endpoints Inspected
- **SQLAlchemy Models:** `Category` (`material_categories`), `Subcategory` (`material_subcategories`), `Material` (`materials`) in [packages/db/models/catalogue.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/catalogue.py).
- **Migrations:** Created in `0001_initial_schema.py`; unchanged in `0002`–`0007`.
- **FastAPI Endpoints ([apps/api/src/modules/catalogue.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/catalogue.py)):**
  - `GET /api/v1/catalogue/categories`
  - `GET /api/v1/catalogue/categories/{category_id}/subcategories`
  - `GET /api/v1/catalogue/materials` (`q`, `category_id`, `subcategory_id`, `page`, `limit`)
  - `GET /api/v1/catalogue/materials/{material_id}`
  - `GET /api/v1/catalogue/materials/{material_id}/vendors`
  - `POST /api/v1/admin/materials` in [admin.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/admin.py#L171-L200)
- **Next.js Endpoints (Split-Brain Finding):**
  - [apps/web/src/app/api/v1/catalogue/categories/route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/catalogue/categories/route.ts) and [apps/web/src/app/api/v1/catalogue/materials/route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/catalogue/materials/route.ts) bypass Postgres and read static [apps/web/src/data/catalogue.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/catalogue.json).
  - `/catalogue/categories/{category_id}/subcategories` is **not implemented** in Next.js (`404` via `[...path]/route.ts`).
  - `/catalogue/materials/{id}` and `/catalogue/materials/{id}/vendors` in [route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L521-L648) query Postgres directly, as does `addMaterial` (`POST /admin/materials` at line `3389`).

### 1.2 Verified Database Counts (`nanjilbuilds.db`)

| Category ID | Category Name | Slug | Subcategories | Materials |
| :--- | :--- | :--- | ---: | ---: |
| `cat_001` | Exterior | `exterior` | 37 | 1,249 |
| `cat_002` | Interior | `interior` | 36 | 1,371 |
| `cat_003` | Machinery & Tools | `machinery-tools` | 32 | 1,190 |
| `cat_004` | MEP & Building Services | `mep-building-services` | 28 | 856 |
| `cat_005` | Healthcare & Hospital | `healthcare-hospital` | 10 | 221 |
| `cat_006` | Materials, Metals, Timber & Chemicals | `materials-metals-timber-chemicals` | 21 | 773 |
| `cat_007` | Industrial, Commercial & Institutional | `industrial-commercial-institutional` | 11 | 347 |
| `cat_008` | Safety, Security & Site Welfare | `safety-security-site-welfare` | 3 | 97 |
| `cat_009` | Doors, Windows, Hardware & Fixtures | `doors-windows-hardware-fixtures` | 3 | 106 |
| `cat_010` | Water, Waste, Landscape & External Utilities | `water-waste-landscape-external-utilities` | 3 | 109 |
| **Total** | **10 Categories** | — | **184** | **6,319** |

Seed parity across [categories.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/data/categories.json) (`10`), [subcategories.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/data/subcategories.json) (`184`), [materials.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/data/materials.json) (`6,319`), and [catalogue.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/catalogue.json) (`10 / 184 / 6,319`) matches `nanjilbuilds.db` identically.

### 1.3 Quality, Identifiers, Units, Aliases, and Duplicates
- **Structural Referential Integrity:** `0` orphan subcategories (`category_id` FK valid for all `184`), `0` subcategories with `0` materials, `0` duplicate subcategory names across categories, `0` missing `category_id` or `subcategory_id` FKs on `materials`, `0` mismatched `(material.category_id != subcategory.category_id)`, and `0` blank material names.
- **Identifiers & Naming Conventions:**
  - Seeded IDs use deterministic zero-padded strings: `cat_001`..`cat_010`, `sub_0001`..`sub_0184`, `mat_000001`..`mat_006319`.
  - Newly added materials via `POST /admin/materials` generate random ULIDs (`mat_<26 hex chars>`).
  - **Missing canonical API identifiers:** `materials` has **no** `slug`, **no** `sku`/`material_code`, **no** `hsn_code`, **no** `grade`/`variant` columns, and **no** `is_active`/`deprecated_at` lifecycle fields.
- **Units of Measurement & Specs:**
  - **`6,319 / 6,319` (`100%`)** of persisted materials in `nanjilbuilds.db` (and both JSON seed files) have `unit = 'Unit'`.
  - **`6,319 / 6,319` (`100%`)** have `spec IS NULL`. Real construction specs, brands, grades (e.g. `OPC 53`, `Fe550D 16mm`), and domain UOMs (`Bags`, `Tonnes`, `Cu.Ft`, `Nos`, `Litres`) are **absent** from the catalogue table.
- **Material Aliases & Synonyms:** **None exist.** Neither `materials` nor any sibling table stores material synonyms, local trade names (e.g., *Jally* / *Blue Metal*, *M-Sand*, *OPC 53* vs *Cement 53G*), or brand variants. Next.js `catalogue/materials/route.ts` performs only trivial `s`/`-s` suffix stripping, while FastAPI `catalogue.py` uses raw `ILIKE %q%`.
- **Duplicate & Near-Duplicate Material Names:**
  - Exact duplicates within the *same* subcategory: **`0`**.
  - Exact case-insensitive duplicate `materials.name` across different categories/subcategories: **`373` groups** (e.g., `Wedge anchor` x3, `Stone veneer` x3, `Smart lock` x3, `CPVC pipe` x3, `Channel drain` x3, `Oil-water separator` x3, `Fire-rated glass` x3, `Cleanroom door` x3, `Linen trolley` x3, `Glass block` x3, `Gas detector` x3, `Building maintenance unit` x3, `Pipe clamp` x3, `Fire blanket` x3).
  - Normalized near-duplicates (ignoring punctuation/hyphens/trailing `s`): **`410` groups**.
- **Inactive / Incomplete Records & External API Stability:**
  - Because there is no `is_active` column, items cannot be retired without hard deletion (which fails FK constraints once referenced by `requirement_line_items`).
  - While `mat_000001`..`mat_006319` IDs are stable within the current seed snapshot, external ERPs like Amal submit free-text material names (or external item codes), not `mat_XXXXXX` IDs. With `373` duplicate material names across categories, `unit = 'Unit'`, `spec = NULL`, and no alias table, external API mapping by material name is ambiguous unless canonical codes, aliases, and explicit units are introduced.

---

## Phase 2 — Service Catalogue Audit

### 2.1 Database & Model Inspection
- **Result:** **No service taxonomy exists in the database.**
  - There are **no** `services`, `service_categories`, `service_subcategories`, `vendor_services`, `equipment_rentals`, or `service_rate_cards` tables or models in [packages/db/models/](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/__init__.py) or Alembic migrations `0001`–`0007`.
  - There are **no** `/services` API endpoints in either FastAPI ([apps/api/src/main.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/main.py)) or Next.js ([route.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts)).

### 2.2 Frontend-Only Hardcoded Data vs. Persisted Records
- [apps/web/src/app/services/page.tsx](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/services/page.tsx#L6-L95) defines a client-only constant `SERVICE_GROUPS` with `6` groups, `38` hardcoded service strings, and **hardcoded placeholder provider counts** totaling `260` (never queried from any database):
  1. `Skilled & General Labour` — `"48 providers listed"` (`8` items)
  2. `Machinery & Equipment Rental` — `"64 equipment fleets"` (`8` items)
  3. `Scaffolding & Staging Systems` — `"32 rental yards"` (`6` items)
  4. `Specialist Site & Engineering Services` — `"52 specialist contractors"` (`8` items)
  5. `Transport & Logistics` — `"38 fleet operators"` (`5` items)
  6. `Waste, Demolition & Site Support` — `"26 support teams"` (`5` items)
- **Builder Portal Service Quote Behavior:** Clicking *"Request Service Quote →"* navigates to `/portal/builder?rfq_service=<group.title>`. In [apps/web/src/app/portal/builder/page.tsx](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/portal/builder/page.tsx#L174-L187), this pre-fills a generic material requirement line with `material_id: ""`, `material_name: group.title`, `subcategory_name: group.title`, `quantity: 1`, `unit: "Unit"`, `spec_notes: "Service quote request"`. Since none of those `6` group titles exist in `material_subcategories` or `vendor_categories`, supplier auto-matching cannot find service providers reliably.
- **Misclassified Services/Equipment in `materials` & Seed CSV:**
  - Inside `materials`, **`18` subcategories** and **`138` material rows** match machinery/rental/testing/demolition/maintenance terms (e.g., `GNSS survey receiver`, `Robotic demolition machine`, `Bridge inspection gantry`, `Demolition and site clearance`), all stored as physical materials with `unit = 'Unit'`.
  - In [packages/seed/data/combined_vendor_master_list.csv](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/data/combined_vendor_master_list.csv) (`326` rows), `54` new research leads exist (`Service provider`: `36`, `Equipment rental`: `9`, `Materials supplier`: `9`). These `54` rows were merged into `51` entries in [packages/seed/data/vendors.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/data/vendors.json) (`323` total) via [import_combined_vendors.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/import_combined_vendors.py), **not** into `nanjilbuilds.db` (`272` vendors), and they still have no dedicated service table or pricing model (hourly/daily/shift/per-sq.ft/contract).

---

## Phase 3 — Vendor and Supplier Mapping Audit

### 3.1 Vendor Records & Drift Across Sources
- **`nanjilbuilds.db`:** **`272`** `vendors` rows (`vnd_0001`..`vnd_0272`), `0` duplicate names, `0` duplicate normalized phone numbers.
- **Seed / Static JSON Drift:**
  - [packages/seed/data/vendors.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/seed/data/vendors.json): **`323`** entries (`51` additional entries from the `54` new research rows in `combined_vendor_master_list.csv` after dual-role merging).
  - [apps/web/src/data/vendors.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/vendors.json): **`273`** entries (`272` seeded + `vnd_optout_test`).
- **Missing Lifecycle / Active Flag:** `vendors` has **no `is_active` or `status` column**. Only `verification_status`, `is_verified`, and `whatsapp_opt_in` exist.
- **Contact Completeness in `nanjilbuilds.db` (`272` rows):**
  - `contact_person` NULL or blank: **`189`** (`69.5%`).
  - `products_summary` NULL or blank: **`27`** (`9.9%`).
  - `phone` missing/placeholder in SQLite: **`0`** (though `import_combined_vendors.py` normalizes missing phones in new leads to `"Not provided"`).

### 3.2 Verification & Account Linkage Separation
- **Unverified Suppliers:** **`271 / 272` (`99.63%`)** have `is_verified = 0`, `whatsapp_opt_in = 0`, and `11` descriptive `Directory-listed...` variants in `verification_status` (`191` general, `27` public directory, `19` Google Maps/Places, `13` call to confirm, `6` gov compendium, `5` Maps, `3` company website, `7` others).
- **Verified Suppliers:** **`1 / 272` (`0.37%`)** — `vnd_0010` (`Jebamoni Hollow Bricks`, `is_verified = 1`, `verification_status = 'verified'`, `whatsapp_opt_in = 1`), backed by `10` test/smoke `approved` records in `vendor_verifications` reviewed by `usr_admin_001`.
- **Vendor Account / Org Linkage (`org_id`):**
  - **`272 / 272` (`100%`)** of `vendors` rows in `nanjilbuilds.db` have `org_id = NULL`!
  - Meanwhile, `organizations` contains `1` vendor org (`org_vnd_001` — `A One Hollow Bricks & Materials`) and `users` contains `1` vendor user (`usr_vend_001` — `vendor@aonebricks.com`, `role = 'vendor_admin'`), with **`0` linked `vendors` rows**.
  - **Consequence & Divergence:** FastAPI `_resolve_vendor_for_user()` ([procurement.py:1105-1114](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py#L1105-L1114)) returns `None` for `usr_vend_001`, whereas Next.js `resolveVendorForUser()` ([route.ts:351-373](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L351-L373)) auto-inserts a **brand-new unlinked `Vendor` row** on `/vendors/me` rather than linking to a directory record. Neither backend auto-links accounts to directory vendors by name or phone (which must remain forbidden without explicit verified claim approval).

### 3.3 Strict Mapping Classification

| Mapping Tier | Persisted Source | Count / Evidence (`nanjilbuilds.db`) | Reliability for Automated Procurement |
| :--- | :--- | :--- | :--- |
| **1. Explicitly Confirmed Supplier Mappings** | *(None — no `vendor_materials` or `vendor_services` table)* | **`0`** material-level mappings; **`0`** service-level mappings | **Missing** — category membership does not prove a vendor stocks every material in that subcategory |
| **2. Imported / Inferred Candidate Mappings** | `vendor_categories` | **`272`** rows (`1` per vendor across `62` distinct `subcategory_name` values) | **Coarse / Incomplete** — only **`53` of `62`** subcategory names match `material_subcategories`; **`37` rows (`9` names)** do not match |
| **2b. Cross-Reference Alias Candidates** | `vendor_aliases` | **`180`** rows across **`70`** distinct vendors (`"Category / Subcategory"` strings) | **Heuristic / Broken Targets** — **`121` match** `material_subcategories`, **`59` (`32.8%`) do NOT match** any canonical subcategory |
| **2c. Free-Text Keyword Heuristic** | `vendors.products_summary` | Runtime `ILIKE` on first 3–5 words (`len >= 4`) of `material.name` | **Unverified Heuristic** — prone to false positives & misses (`27` vendors have blank `products_summary`) |
| **3. Unmapped Vendors** | `vendor_categories` | **`0`** vendors with `0` rows, **but `5` explicitly `"Unmapped"`** (`vnd_0268`..`vnd_0272`) + **`32` more** on unmatched subcategory strings (`37` total) | **Unmatched** — **`129 / 184` (`70.1%`)** of material subcategories have **0** mapped vendors even combining `vendor_categories` + `vendor_aliases` |
| **4. Unverified Suppliers** | `vendors` | **`271 / 272` (`99.63%`)** | **Requires Manual Verification / Opt-In** before automated commercial dispatch |

**Unmatched `vendor_categories.subcategory_name` values (`9` distinct names, `37` vendors):**
- `Timber, engineered wood and bamboo` (`11` vendors), `Hardware and finishing materials` (`8`), `Hardware and general building materials` (`5`), `Unmapped pending product confirmation` (`5`: `vnd_0268`–`vnd_0272`), `Fasteners, anchors and fixings` (`3`), `Insulation, acoustic and thermal materials` (`2`), `Glass and faade hardware` (`1`, encoding corruption), `Roofing and faade accessories` (`1`, encoding corruption), `Windows, glazing and glass products` (`1`).

**Unmatched `vendor_aliases.alias_target` values (`59 / 180`):**
- `Materials, Metals, Timber & Chemicals / Fasteners, anchors and fixings` (`19`), `Doors, Windows, Hardware & Fixtures / Fasteners, anchors and fixings` (`17`), `Materials, Metals, Timber & Chemicals / Timber, engineered wood and bamboo` (`12`), `Doors, Windows, Hardware & Fixtures / Glass and faade hardware` (`9`), `Interior / Hardware and finishing materials` (`1`), `Materials, Metals, Timber & Chemicals / Roofing and faade accessories` (`1`).

**Unsafe Fallback in Code:** `POST /procurement/rfqs/{rfq_id}/invite-links` (`auto_match=True` in both [procurement.py:1230-1232](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py#L1230-L1232) and Next.js `route.ts:1791-1795`) falls back to selecting the **first `5` vendors in the database (`ORDER BY is_verified DESC, id ASC LIMIT 5`) regardless of category** whenever subcategory matching returns empty!

---

## Phase 4 — Procurement Integration Audit

### 4.1 End-to-End Stage Traceability

| Stage | Table (`PK`) | Key FKs & Links | Material / Service Ref | Units & Qty Preserved? | External Source IDs | Tenant Isolation (`org_id`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Builder Project** | `projects` (`id`) | `org_id -> organizations.id` | N/A | N/A | **No** `external_id` column (only `project_code` unique globally) | Yes (`org_id` NOT NULL) |
| **2. Requirement** | `requirements` (`id`) | `org_id -> organizations.id`, `project_id -> projects.id`, `created_by -> users.id` | Header only | N/A | `source` (`portal`/`amal`), `external_id` (`VARCHAR(100)`, nullable, **non-unique**); no `integration_id` | Yes (`org_id` NOT NULL; `0` org mismatches vs `projects` in DB) |
| **3. Requirement Line Items** | `requirement_line_items` (`id`) | `requirement_id -> requirements.id` | `material_id -> materials.id` **NULLABLE** (`249/265 = 94.0%` NULL in DB!); no `service_id` | `quantity` (`BIGINT` only), `unit` (`VARCHAR(50)`) | **No** `external_line_id` | Derived via `requirements.org_id` |
| **4. RFQ** | `rfqs` (`id`) | `org_id -> organizations.id`, `requirement_id -> requirements.id` | N/A | N/A | **No** `external_id` or `revision` | Yes (`org_id` NOT NULL; `0` mismatches in DB) |
| **5. RFQ Line Items** | `rfq_line_items` (`id`) + `active_rfq_line_item_claims` | `rfq_id -> rfqs.id`, `requirement_line_item_id -> requirement_line_items.id` | Indirect via `requirement_line_item_id` | Indirect | None | Derived via `rfqs.org_id` |
| **6. Vendor Invitations** | `rfq_vendor_invitations` (`id`) | `rfq_id -> rfqs.id`, `vendor_id -> vendors.id` (`NOT NULL`) | N/A | N/A | **Cannot** represent external builder vendors without creating directory `vendors` rows | Derived via `rfqs.org_id` + `vendor_id` |
| **7. Quotes** | `quotes` (`id`) | `rfq_id -> rfqs.id`, `vendor_id -> vendors.id` | N/A | Totals in `BIGINT` paise (`subtotal`, `tax`, `delivery`, `total`) | None | Scoped via `rfq.org_id` + `vendor_id` |
| **8. Quote Line Items** | `quote_line_items` (`id`) | `quote_id -> quotes.id`, `requirement_line_item_id -> requirement_line_items.id` (**NULLABLE**, **`84/84 = 100%` NULL in DB!**) | Free-text `material_name` (`material_id` absent!) | **`quantity`/`unit`/`material_name` NOT locked to `requirement_line_items` on `POST /quotes`!** | None; missing `brand` | Derived via `quotes.rfq_id` |
| **9. Builder Approval** | `POST /quotes/{id}/award` | Enforces `approver` or `admin` role in FastAPI; Next.js uses `requireBuilder` (`buyer`, `approver`, `admin`!) | N/A | Copies quote totals | No external approval metadata | Scoped via `rfqs.org_id == user.org_id` |
| **10. Purchase Order** | `purchase_orders` (`id`) | `org_id`, `project_id`, `rfq_id`, `quote_id` (`uq_purchase_orders_quote_id` in `0007`), `vendor_id`, `created_by` | N/A | `BIGINT` paise totals | None | Yes (`org_id` NOT NULL; `0` mismatches in DB) |
| **11. Purchase Order Items** | `purchase_order_items` (`id`) | `purchase_order_id -> purchase_orders.id`; `quote_line_item_id` **NULLABLE with NO FK constraint** (`22/22` set in DB) | Free-text `material_name` only | Copies `quantity`/`unit` from `quote_line_items` | None | Derived via `purchase_orders.org_id` |

### 4.2 Historical Data Compatibility & Isolation Findings (`nanjilbuilds.db`)
- **Historical Open RFQs vs. `active_rfq_line_item_claims`:** `nanjilbuilds.db` has **`13` open RFQs** covering **`43` open `rfq_line_items`**, yet **`0` rows** in `active_rfq_line_item_claims` (`0005` did not backfill open claims; `0007` adds `document_counters` and `uq_purchase_orders_quote_id`, still not backfilling `active_rfq_line_item_claims`).
- **Historical Quotes Without Invitations:** **`28 / 32` (`87.5%`)** quotes in `nanjilbuilds.db` have **no matching `rfq_vendor_invitations` row**, and **`84 / 84` (`100%`)** `quote_line_items` have `requirement_line_item_id = NULL` (legacy pre-Task-9 data).
- **Critical Tenant / Auth Gaps in Current Codebase:**
  1. `PUT /api/v1/vendors/{vendor_id}` is **unauthenticated** in both FastAPI ([vendors.py:155-160](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/vendors.py#L155-L160)) and Next.js ([route.ts:3443-3446](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L3443-L3446)) — anyone can overwrite any vendor profile.
  2. `GET /api/v1/amal/status/{external_indent_id}` ([amal.py:320-334](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/amal.py#L320-L334)) has **no authentication** and no `org_id` filter — leaks cross-tenant requirement status.
  3. Next.js `awardQuote` allows `role === 'buyer'` via `requireBuilder(user)` ([route.ts:58-62, 3534](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L3532-L3535)), whereas FastAPI restricts awarding to `require_roles("approver", "admin")`.
  4. `project_code` in `projects` is **globally unique** (`ix_projects_project_code`) rather than `(org_id, project_code)`, meaning two builders using `"PRJ-001"` or `"PRJ-DIRECT"` collide in FastAPI ([procurement.py:309-314](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py#L309-L314) hardcodes `"PRJ-DIRECT"` globally, whereas Next.js [route.ts:859](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L859) suffixes org ID except in `amalIndent` line `3227` which still hardcodes `'PRJ-DIRECT'`).

### 4.3 Blockers Preventing Amal from Submitting Requirements Reliably
1. **FastAPI vs. Next.js Amal Intake Divergence:**
   - **FastAPI** (`POST /api/v1/amal/webhook/indent`) authenticates via `X-Amal-Key-Id`, `X-Amal-Timestamp`, `X-Amal-Signature` HMAC-SHA256, rejects unknown `project_code` (`404`/`403`), logs to `amal_sync_logs(request_payload, response_payload, org_id)`, requires `items` non-empty and `quantity > 0`, and **does NOT auto-create an RFQ** (`status = 'submitted'`).
   - **Next.js** ([route.ts:3201-3292, 3566-3569](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L3201-L3292)) requires a **user JWT (`requireUser`), NOT HMAC**, silently falls back to `PRJ-DIRECT` if `project_code` is unknown, skips item count / `qty > 0` validation (coercing `0` to `1`), inserts into a non-existent column **`amal_sync_logs.payload`** (silently swallowed by `.catch(() => undefined)`!) omitting `org_id`, and returns `{ duplicate: true }` instead of `{ status: "already_processed" }`.
2. **FastAPI Retry Bug & Attribution:** In [amal.py:258-262](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/amal.py#L258-L262), `generate_requirement_code` collision retry calls full `db.rollback()` (unlike `create_requirement` which uses `begin_nested()`), and `created_by` falls back to `"usr_admin_001"` across tenant boundaries if the org has no user row.
3. **No Material Resolution or Fractional Qty:** Neither Amal handler resolves `material_id` (`material_id` is always `NULL`), `AmalLineItem.quantity` is `int` (rejects `2.5 Tonnes`), and `category_hint` defaults to `"General"` which breaks subcategory matching.
4. **No Outbound Delivery Mechanism:** Amal indents sit in `requirements` with no automatic RFQ creation (`55 / 56` existing Amal requirements in `nanjilbuilds.db` are stuck in `submitted`) and no webhook notification back to Amal.

---

## Phase 5 — Amal and Builder Integration Compatibility

### 5.1 Existing Integration Tables & Code Reality vs. Documentation
- **`integration_credentials` (`3` rows in `nanjilbuilds.db`):**
  - Stores `org_id`, `integration_name` (default `'amal'`), `client_id` (unique), **`secret_key` in plaintext (`VARCHAR(255)`)**, `is_active`.
  - Lacks `api_key_hash`, `key_prefix`, `last_used_at`, `revoked_at`, rate limits, and integration-level enablement.
- **`amal_sync_logs` (`73` rows in `nanjilbuilds.db`: `56` processed, `17` error):**
  - **`10 / 73` rows (`8` processed, `2` error) have `org_id = NULL`** (legacy pre-multi-tenant rows).
  - Non-unique `ix_amal_sync_org_external (org_id, external_indent_id)` — relies on application check-then-insert rather than a DB `UNIQUE` constraint.
  - Next.js `amalIndent` attempts `INSERT INTO amal_sync_logs (..., payload, ...)` which fails against the real schema (`request_payload`).
- **`notification_logs` (`0` rows in `nanjilbuilds.db`):**
  - Mock table only (`whatsapp`/`in_app`/`email` logs from `POST /api/v1/notifications/dispatch`); no `webhook_endpoint_id`, `event_id`, `attempt_count`, HTTP status, or retry scheduling.
  - `POST /api/v1/notifications/whatsapp/webhook` is an unauthenticated mock receiver handling `STOP` opt-outs.
- **HMAC & Idempotency Reuse Assessment:**
  - **Reusable:** Timestamped constant-time HMAC-SHA256 verification pattern (`f"{ts}." + raw_body`, `|now - ts| <= 300s`) in `amal.py`, core `requirements` + `requirement_line_items` tables (`source`, `external_id`, `requirement_code`), `rfqs` + `ActiveRFQLineItemClaim` + `document_counters`, identity-bound signed invite tokens (`create_vendor_invite_token`), and `AuditLog`.
  - **Proposed Only (Not Implemented Anywhere):** All features in [BUILDER_INTEGRATION_FRAMEWORK.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/architecture/BUILDER_INTEGRATION_FRAMEWORK.md) and [BUILDER_INTEGRATION_ROADMAP.md](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/docs/roadmap/BUILDER_INTEGRATION_ROADMAP.md) (`integrations`, `webhook_endpoints`, `webhook_deliveries`, `external_vendor_references`, Bearer `nb_live_*` API keys, `POST/GET /api/v1/integrations/*`, outbound `rfq.created` / `quote.received` / `rfq.completed` webhooks with retries, `quote_line_items.brand`, `quotes.delivery_timeline`, and Builder Integration Settings UI) **exist only in documentation**.

---

## Phase 6 — Unit and Material Normalization Audit

### 6.1 Domain Coverage Against Construction Procurement Examples

| Domain | Typical Procurement Units | Current Catalogue (`materials.unit`) | Current Transactions (`nanjilbuilds.db`) | Gaps / Failure Modes |
| :--- | :--- | :--- | :--- | :--- |
| **Cement** | `Bag` (50 kg), `Tonne` | `"Unit"` | `Bags` (`91` RLIs, `32` QLIs) | No `50 kg/bag` factor; cannot compare per-bag vs per-tonne quotes |
| **Steel** | `kg`, `Metric Tonne` (`MT`) | `"Unit"` | `Tonnes` (`24`), `Tons` (`57`), `Tonne` (`11`), `kg` (`37`) | **`normalizeUnit("kg")` in `requirement-intake.ts:37` silently rewrites `"kg"` to `"Tonnes"` (1000x quantity error!)** |
| **Sand / Aggregates** | `Cu.Ft` (`cft`), `Cum` (`m3`), `Load` / `Unit` | `"Unit"` | `Unit` (`1` RLI) | `"Load"` varies by lorry/tipper capacity (`100`–`400` cft); cannot normalize without explicit lorry volume metadata |
| **Blocks / Bricks** | `Piece` / `Nos`, `Thousand` (`1000 Nos`) | `"Unit"` | `Nos` (`13`), `Numbers` (`19`) | Synonym drift (`Nos` vs `Numbers`); no `per 1000` pack conversion |
| **Paint** | `Litre`, `Bucket` (e.g., 10L / 20L drum) | `"Unit"` | `Liters` (`1` RLI) | `Liters` vs `Litres` spelling drift; `"Bucket"` container size depends on SKU/pack size |
| **Labour / Services** | `Day`, `Hour`, `Job`, `Contract`, `Sq.Ft`, `Shift` | Not modeled (`"Unit"` placeholder) | `Sq.Ft` (`11` RLIs, `10` QLIs) | Time/work/contract units unsupported in `ALLOWED_UNITS`; integer `quantity` forbids fractional days/hours (`0.5`, `1.5`) |

### 6.2 Schema & Logic Capability Checklist
- **Base Units & Purchase Units:** **Not supported** (`materials` has single `unit VARCHAR(50) NOT NULL DEFAULT 'Unit'`; `requirement_line_items` and `quote_line_items` have single `unit VARCHAR(50)`).
- **Conversion Factors & Supplier-Specific Selling Units:** **Not supported** (no `unit_conversions`, `pack_size`, or vendor-level unit mapping).
- **Decimal Precision:** **Not supported** — `quantity` is **`BIGINT`** in `requirement_line_items`, `quote_line_items`, and `purchase_order_items`, and both FastAPI (`int`) and Next.js (`Math.trunc(num(...))`) truncate/reject decimals.
- **Quantity Normalization:** Only naive string alias mapping exists in [requirement-intake.ts](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/lib/requirement-intake.ts#L26-L40), which **never scales quantities** and misclassifies `kg` $\rightarrow$ `Tonnes`.
- **Quote Comparison Using Equivalent Units:** **Unsafe / Not supported.** Both FastAPI `compare_quotes` ([procurement.py:1663](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/api/src/modules/procurement.py#L1663)) and Next.js `compareQuotes` ([route.ts:2573](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/app/api/v1/%5B...path%5D/route.ts#L2573)) sort solely by raw `total_paise`, and `submit_quote` does **not** enforce that submitted quote line items match the RFQ's requested `quantity`, `unit`, or `requirement_line_item_id`.
