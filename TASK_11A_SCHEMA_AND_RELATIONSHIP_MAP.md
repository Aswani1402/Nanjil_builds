# Task 11A — Schema and Relationship Map

**Database Sources Inspected (Read-Only):**
- Local SQLite [nanjilbuilds.db](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/nanjilbuilds.db) (`alembic_version = 0005_add_active_rfq_claims`, `25` tables)
- Disposable PostgreSQL 16.14 (`nanjilbuilds_test`, `alembic_version = 0007_procurement_concurrency`, `26` tables)
- SQLAlchemy Models: [packages/db/models/](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/__init__.py)
- Alembic Migrations: [0001–0007](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/alembic/versions/0007_procurement_concurrency_guards.py)

---

## 1. End-to-End Procurement & Catalogue Entity Relationship Map

```mermaid
flowchart TD
    ORG["organizations (36)<br/>PK: id"] --> PRJ["projects (43)<br/>PK: id | FK: org_id | UQ: project_code"]
    ORG --> USR["users (63)<br/>PK: id | FK: org_id | UQ: email"]
    ORG --> REQ["requirements (200)<br/>PK: id | FK: org_id, project_id, created_by<br/>UQ: requirement_code | IDX: external_id"]
    PRJ --> REQ
    USR --> REQ

    CAT["material_categories (10)<br/>PK: id | UQ: name, slug"] --> SUB["material_subcategories (184)<br/>PK: id | FK: category_id<br/>UQ: (category_id, name)"]
    SUB --> MAT["materials (6,319)<br/>PK: id | FK: category_id, subcategory_id<br/>unit='Unit' (100%), spec=NULL (100%)"]

    REQ --> RLI["requirement_line_items (265)<br/>PK: id | FK: requirement_id<br/>FK (NULLABLE): material_id (249/265 NULL)<br/>quantity: BIGINT"]
    MAT -. "nullable FK (6% populated)" .-> RLI

    REQ --> RFQ["rfqs (24)<br/>PK: id | FK: org_id, requirement_id<br/>UQ: rfq_number"]
    RFQ --> RFQI["rfq_line_items (65)<br/>PK: id | FK: rfq_id, requirement_line_item_id<br/>UQ: (rfq_id, requirement_line_item_id)"]
    RLI --> RFQI

    RLI -. "0 rows in SQLite vs 43 open items" .-> CLAIM["active_rfq_line_item_claims (0 in DB)<br/>PK: requirement_line_item_id | FK: rfq_id"]
    RFQ -.-> CLAIM

    VND["vendors (272 in DB)<br/>PK: id | FK (NULLABLE): org_id (272/272 NULL)<br/>is_verified: 1 true / 271 false"] --> VCM["vendor_categories (272)<br/>PK: id | FK: vendor_id<br/>UQ: (vendor_id, subcategory_name)<br/>53 matched / 9 unmatched subcats"]
    VND --> VNA["vendor_aliases (180 across 70 vendors)<br/>PK: id | FK: vendor_id<br/>121 matched / 59 unmatched"]
    VND --> VVR["vendor_verifications (10)<br/>PK: id | FK: vendor_id"]

    RFQ --> RVI["rfq_vendor_invitations (76)<br/>PK: id | FK: rfq_id, vendor_id (NOT NULL)<br/>UQ: (rfq_id, vendor_id)<br/>+first_opened_at, +first_responded_at (0006)"]
    VND --> RVI

    RFQ --> QTE["quotes (32)<br/>PK: id | FK: rfq_id, vendor_id<br/>UQ: quote_number | 28/32 lack RVI row"]
    VND --> QTE
    QTE --> QLI["quote_line_items (84)<br/>PK: id | FK: quote_id<br/>FK (NULLABLE): requirement_line_item_id (84/84 NULL)"]
    RLI -. "nullable FK (0% populated)" .-> QLI

    QTE --> PO["purchase_orders (11)<br/>PK: id | FK: org_id, project_id, rfq_id, quote_id, vendor_id, created_by<br/>UQ: po_number | UQ: quote_id (0007)"]
    PO --> POI["purchase_order_items (22)<br/>PK: id | FK: purchase_order_id<br/>quote_line_item_id: VARCHAR(32) NO FK"]
    QLI -. "logical ref (NO DB FK)" .-> POI

    ORG --> INC["integration_credentials (3)<br/>PK: id | FK: org_id | UQ: client_id<br/>plaintext secret_key"]
    ORG -. "nullable (10/73 NULL)" .-> AML["amal_sync_logs (73)<br/>PK: id | FK: org_id, requirement_id"]
    REQ -.-> AML
```

---

## 2. Complete Table Inventory & Structural Details

### 2.1 Core Identity & Audit Tables ([auth_org.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/auth_org.py))

| Table | DB Rows (`nanjilbuilds.db`) | Primary Key | Foreign Keys | Unique Constraints / Indexes | Tenant / Lifecycle Gaps |
| :--- | ---: | :--- | :--- | :--- | :--- |
| `organizations` | 36 | `id` (`VARCHAR(32)`) | — | `ix_organizations_slug` (UQ) | `org_type` (`admin`, `builder`, `vendor`), `is_active` |
| `users` | 63 | `id` (`VARCHAR(32)`) | `org_id -> organizations.id` | `ix_users_email` (UQ), `ix_users_org_id` | No `vendor_id` FK; relies on `vendors.org_id` |
| `audit_logs` | 570 | `id` (`VARCHAR(32)`) | None (unconstrained `org_id`, `user_id`) | Non-unique indexes on `org_id`, `user_id`, `action`, `entity_type`, `entity_id` | Reusable for integration events if secret material excluded |

### 2.2 Material Catalogue Tables ([catalogue.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/catalogue.py))

| Table | DB Rows (`nanjilbuilds.db`) | Columns & Constraints | Foreign Keys | Unique / Lookup Indexes | Critical Gaps |
| :--- | ---: | :--- | :--- | :--- | :--- |
| `material_categories` | 10 | `id` (`cat_001`..`cat_010`), `name` (`NOT NULL`), `slug` (`NOT NULL`), timestamps | — | UQ `name`, UQ `ix_material_categories_slug` | No `is_active` or display sort order |
| `material_subcategories` | 184 | `id` (`sub_0001`..`sub_0184`), `category_id` (`NOT NULL`), `name`, `slug`, timestamps | `category_id -> material_categories.id` | UQ `ix_subcat_category_name (category_id, name)` | No `is_active`; `vendor_categories` references `name` by unvalidated string instead of FK |
| `materials` | 6,319 | `id` (`mat_000001`..`mat_006319`), `category_id`, `subcategory_id`, `name`, `spec` (`TEXT`, nullable), `unit` (`VARCHAR(50)`, default `'Unit'`) | `category_id -> material_categories.id`, `subcategory_id -> material_subcategories.id` | Non-unique `ix_materials_name`, `ix_mat_subcat_name (subcategory_id, name)` | **100% `unit='Unit'`, 100% `spec=NULL`**; no `sku`, `slug`, `hsn_code`, `base_unit`, `is_active`, or `aliases`; 373 duplicate names across subcategories |
| *(Service tables)* | **0** | *(None exist)* | — | — | Services exist only in frontend constant `SERVICE_GROUPS` (`apps/web/src/app/services/page.tsx`) |

### 2.3 Vendor Directory & Mapping Tables ([vendor.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/vendor.py))

| Table | DB Rows (`nanjilbuilds.db`) | Key Columns & Nullability | Foreign Keys | Unique / Indexes | Critical Gaps |
| :--- | ---: | :--- | :--- | :--- | :--- |
| `vendors` | 272 | `id` (`vnd_0001`..`vnd_0272`), `org_id` (**nullable**, `272/272` NULL), `name`, `phone`, `contact_person` (`189/272` NULL), `town`, `pincode`, `products_summary` (`27/272` NULL), `verification_status`, `is_verified` (`1/272` true), `whatsapp_opt_in` (`1/272` true) | `org_id -> organizations.id` (nullable) | `ix_vendors_org_id`, `ix_vendors_name`, `ix_vendors_town`, `ix_vendors_pincode` | No `is_active`, no `is_public_directory` flag (needed for builder external vendors), `org_id` disconnected from `org_vnd_001` |
| `vendor_categories` | 272 | `id`, `vendor_id`, `category_name` (`VARCHAR(255)`), `subcategory_name` (`VARCHAR(255)`) | `vendor_id -> vendors.id` | UQ `ix_vcm_vendor_subcat (vendor_id, subcategory_name)` | String-based join (`9` distinct subcategory strings / `37` rows do not match `material_subcategories`); not material-level confirmation |
| `vendor_aliases` | 180 | `id`, `vendor_id`, `vendor_name`, `alias_target`, `category_name`, `subcategory_name`, timestamps | `vendor_id -> vendors.id` | Non-unique `ix_vna_vendor_target (vendor_id, alias_target)` | `59/180` alias targets fail exact match against `material_subcategories`; Mojibake encoding on `faade` |
| `vendor_verifications` | 10 | `id`, `vendor_id`, `status`, `document_type`, `document_url`, `reviewed_by`, `reviewer_notes` | `vendor_id -> vendors.id` | `ix_vendor_verifications_vendor_id` | Only test approvals for `vnd_0010` |
| *(Confirmed vendor-material/service mapping)* | **0** | *(None exist)* | — | — | No `vendor_materials` or `vendor_services` table |

### 2.4 Procurement Workflow Tables ([procurement.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/procurement.py), [commercial.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/commercial.py))

| Table | DB Rows (`nanjilbuilds.db`) | Key Columns & Types | Foreign Keys | Unique / Critical Indexes | Integrity & Integration Findings |
| :--- | ---: | :--- | :--- | :--- | :--- |
| `projects` | 43 | `id`, `org_id`, `name`, `project_code` (`VARCHAR(100)`), `site_address`, `town`, `pincode`, `budget_paise` (`BIGINT`), `status` | `org_id -> organizations.id` | UQ `ix_projects_project_code` (global!) | `project_code` global uniqueness collides across orgs (e.g. `PRJ-DIRECT`); no `external_id` |
| `requirements` | 200 | `id`, `requirement_code` (`VARCHAR(100)`, nullable), `org_id`, `project_id`, `title`, `source`, `external_id` (nullable), `status`, `delivery_address`, `delivery_date`, `created_by` | `org_id`, `project_id`, `created_by -> users.id` | UQ `ix_requirements_requirement_code`; non-unique `ix_requirements_external_id` | Lacks `integration_id` & unique `(org_id/integration_id, external_id)` |
| `requirement_line_items` | 265 | `id`, `requirement_id`, `material_id` (**nullable**, `249/265` NULL), `material_name`, `subcategory_name`, `quantity` (`BIGINT`), `unit` (`VARCHAR(50)`), `target_price_paise`, `spec_notes` | `requirement_id -> requirements.id`, `material_id -> materials.id` | Non-unique `ix_requirement_line_items_material_id`, `ix_requirement_line_items_requirement_id` | `BIGINT` forbids decimal quantities; no `service_id`, `base_unit`, `normalized_quantity`, or `external_line_id` |
| `rfqs` | 24 | `id`, `org_id`, `requirement_id`, `rfq_number`, `title`, `status`, `submission_deadline`, `delivery_address`, `instructions` | `org_id`, `requirement_id` | UQ `ix_rfqs_rfq_number` | No `revision` column |
| `rfq_line_items` | 65 | `id`, `rfq_id`, `requirement_line_item_id`, `created_at` (in SQLite/PG DDL from `0004`) | `rfq_id`, `requirement_line_item_id` | UQ `ix_rfqi_rfq_line_item (rfq_id, requirement_line_item_id)` | Note `created_at` exists in SQLite (`0004`) even though `RFQLineItem` model omits `TimestampMixin` |
| `active_rfq_line_item_claims` | 0 | `requirement_line_item_id` (`PK`), `rfq_id`, `created_at` | `requirement_line_item_id` (`CASCADE`), `rfq_id` (`CASCADE`) | PK (`requirement_line_item_id`) | `0` rows in `nanjilbuilds.db` despite `43` open `rfq_line_items` across `13` open RFQs |
| `rfq_vendor_invitations` | 76 | `id`, `rfq_id`, `vendor_id` (`NOT NULL`), `status`, `created_at`, `updated_at`, **+`first_opened_at`, +`first_responded_at` in PG `0006`/`0007`** | `rfq_id -> rfqs.id`, `vendor_id -> vendors.id` | UQ `ix_rvi_rfq_vendor (rfq_id, vendor_id)` | Requires `vendor_id -> vendors.id`; cannot invite builder-private external vendor refs without extension |
| `quotes` | 32 | `id`, `rfq_id`, `vendor_id`, `quote_number`, `status`, `subtotal_paise`, `tax_paise`, `delivery_paise`, `total_paise` (`BIGINT`), `valid_until`, `payment_terms`, `notes` | `rfq_id -> rfqs.id`, `vendor_id -> vendors.id` | UQ `ix_quotes_quote_number` | Lacks `delivery_timeline`; `28/32` historical quotes in SQLite lack `rfq_vendor_invitations` row |
| `quote_line_items` | 84 | `id`, `quote_id`, `requirement_line_item_id` (**nullable**, `84/84` NULL), `material_name`, `quantity` (`BIGINT`), `unit`, `unit_price_paise`, `tax_rate_bps`, `tax_basis_paise`, `tax_source`, `tax_notes`, `tax_paise`, `total_paise` | `quote_id -> quotes.id`, `requirement_line_item_id -> requirement_line_items.id` | Non-unique indexes on `quote_id`, `requirement_line_item_id` | Lacks `brand`, `material_id`, server enforcement of `requirement_line_item_id`/`quantity`/`unit`; `BIGINT` qty |
| `document_counters` | *(PG `0007` only)* | `counter_key` (`PK`, `VARCHAR(100)`), `last_value` (`BIGINT`), timestamps | — | PK (`counter_key`) | Present in PostgreSQL `0007`; absent from `nanjilbuilds.db` (`0005`) |
| `purchase_orders` | 11 | `id`, `org_id`, `project_id`, `rfq_id`, `quote_id`, `vendor_id`, `po_number`, `status`, paise totals, `delivery_date`, `delivery_address`, `payment_terms`, `notes`, `pdf_url`, `created_by` | `org_id`, `project_id`, `rfq_id`, `quote_id`, `vendor_id`, `created_by` | UQ `ix_purchase_orders_po_number`; **UQ `uq_purchase_orders_quote_id` in PG `0007`** | `uq_purchase_orders_quote_id` enforces 1 PO per quote in `0007` (absent in `0005`) |
| `purchase_order_items` | 22 | `id`, `purchase_order_id`, `quote_line_item_id` (nullable), `material_name`, `quantity` (`BIGINT`), `unit`, paise/bps tax fields | `purchase_order_id -> purchase_orders.id` (**NO FK on `quote_line_item_id`**) | `ix_purchase_order_items_purchase_order_id` | `quote_line_item_id` lacks FK constraint; no `material_id` or `requirement_line_item_id` |

### 2.5 Integration & Notification Tables ([integrations.py](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/packages/db/models/integrations.py))

| Table | DB Rows (`nanjilbuilds.db`) | Key Columns | Foreign Keys | Indexes | Critical Gaps |
| :--- | ---: | :--- | :--- | :--- | :--- |
| `integration_credentials` | 3 | `id`, `org_id`, `integration_name`, `client_id`, **`secret_key` (plaintext)**, `is_active` | `org_id -> organizations.id` | UQ `ix_integration_credentials_client_id`; `ix_inc_org_integration` | Stores plaintext HMAC secret; lacks hashed Bearer key (`api_key_hash`, `key_prefix`), `last_used_at`, `revoked_at` |
| `amal_sync_logs` | 73 | `id`, `org_id` (**nullable**, `10/73` NULL), `external_indent_id`, `status`, `requirement_id`, `request_payload`, `response_payload`, `error_message` | `org_id -> organizations.id`, `requirement_id -> requirements.id` | Non-unique `ix_amal_sync_org_external (org_id, external_indent_id)` | Next.js `route.ts:3275` writes to non-existent column `payload` & omits `org_id`; non-unique external indent index |
| `notification_logs` | 0 | `id`, `channel`, `recipient`, `template_name`, `status`, `payload` | None | `ix_notification_logs_recipient` | Mock WhatsApp log only; unsuitable for signed outbound webhooks & retry queues |

---

## 3. Cross-System Parity & Drift Summary

| Subsystem | FastAPI (`apps/api`) | Next.js (`apps/web`) | `nanjilbuilds.db` (`0005`) vs PG (`0007`) |
| :--- | :--- | :--- | :--- |
| **Catalogue Read API** | Queries SQL tables (`categories`, `subcategories`, `materials`) | `/catalogue/categories` & `/catalogue/materials` read static [catalogue.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/catalogue.json); `/categories/{id}/subcategories` missing (`404`); `/materials/{id}` & `/vendors` read SQL | Matches `6,319` seed rows; drifts if `POST /admin/materials` adds rows |
| **Vendor Directory Data** | Queries `vendors` table | Queries `vendors` table (uses [vendors.json](file:///C:/Users/Aswini_Ayappan/OneDrive/Desktop/najil_builds/NanjilBuilds/apps/web/src/data/vendors.json) nowhere? `[...path]/route.ts` reads SQL) | `nanjilbuilds.db`: `272`; `packages/seed/data/vendors.json`: `323`; `apps/web/src/data/vendors.json`: `273` |
| **Amal Webhook Intake** | HMAC-SHA256 (`X-Amal-*`), rejects missing project (`403`/`404`), validates `qty > 0`, logs `amal_sync_logs.request_payload`, no auto-RFQ | JWT auth (`requireUser`), auto-fallback `PRJ-DIRECT`, coerces invalid `qty` to `1`, broken `INSERT` into `amal_sync_logs.payload`, no auto-RFQ | `nanjilbuilds.db` has `56` `amal` requirements (`55` stuck `submitted`) |
| **Requirement Creation (`POST`)** | Creates `Requirement` in `submitted`; RFQ created separately via `POST /rfqs` | Auto-creates `RFQ` + `ActiveRFQLineItemClaim` immediately via `ensureRfqForRequirement` | Next.js portal requirements skip vendor invitation selection unless invited later |
| **PO Award RBAC** | `approver` or `admin` (`require_roles`) | `buyer`, `approver`, or `admin` (`requireBuilder`) | `0007` adds `uq_purchase_orders_quote_id`; absent in `0005` SQLite |
| **`PUT /vendors/{id}`** | Unauthenticated (`0` auth dependencies) | Unauthenticated in `dispatch` | Security vulnerability outside org boundary |
| **Proposed Integration Framework** | Not implemented | Not implemented | Tables (`integrations`, `webhook_endpoints`, `webhook_deliveries`, `external_vendor_references`) do not exist |
