# API_DOCUMENTATION.md — REST Endpoints Specification

Base URL: `http://localhost:8000/api/v1`

---

## 1. Authentication (`/auth`)

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Form login returning JWT token, user details, and organization | None |
| `POST` | `/auth/register` | Register new builder or vendor user and organization | None |
| `GET` | `/auth/me` | Fetch authenticated user profile & tenant info | Bearer JWT |

---

## 2. Materials Catalogue (`/catalogue`)

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/catalogue/categories` | List all 10 canonical categories with counts | None |
| `GET` | `/catalogue/categories/{id}/subcategories` | List 184 subcategories for a given category | None |
| `GET` | `/catalogue/materials` | Search and paginate 6,319 materials (`q`, `category_id`, `page`, `limit`) | None |
| `GET` | `/catalogue/materials/{id}` | Detailed specification and unit for a material | None |

---

## 3. Vendor Directory (`/vendors`)

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/vendors` | Search 272 vendors by town, products, or category | None |
| `GET` | `/vendors/{id}` | Detailed vendor profile with mapped categories | None |
| `POST` | `/vendors/{id}/claim` | Vendor self-claim with DPDP WhatsApp opt-in consent | None |
| `POST` | `/vendors/{id}/verification` | Submit verification documentation (GST, trade license) | Bearer JWT |

---

## 4. Projects & Procurement Workflow (`/projects`, `/procurement`)

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/projects` | List builder projects (Tenant isolated) | Bearer JWT |
| `POST` | `/projects` | Create new construction project (`prj_...`) | Bearer JWT |
| `POST` | `/procurement/requirements` | Submit material requirement indent with line items | Bearer JWT |
| `GET` | `/procurement/requirements` | List requirements for organization projects | Bearer JWT |
| `POST` | `/procurement/rfqs` | Create RFQ & auto-match suppliers by subcategory | Bearer JWT |
| `GET` | `/procurement/rfqs` | List active RFQs with supplier invitation status | Bearer JWT |
| `POST` | `/procurement/quotes` | Submit supplier quotation (integer paise & GST rate) | None (Public/Vendor) |
| `GET` | `/procurement/quotes/compare/{rfq_id}` | Side-by-side comparison matrix with landed cost | Bearer JWT |
| `POST` | `/procurement/quotes/{id}/award` | Award quote and generate PO (Approver role only) | Approver / Admin |
| `GET` | `/procurement/purchase-orders` | List purchase orders with status tracking | Bearer JWT |
| `PATCH`| `/procurement/purchase-orders/{id}/status` | Update PO status (`acknowledged`, `delivered`) | Bearer JWT |

---

## 5. External Integrations & Admin (`/amal`, `/notifications`, `/admin`)

| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `POST` | `/amal/webhook/indent` | Idempotent Amal ERP indent intake webhook | Header Signature |
| `GET` | `/amal/status/{external_id}`| Sync procurement status back to Amal ERP | None |
| `POST` | `/notifications/dispatch` | Queue WhatsApp/SMS notification (checks opt-in) | Buyer / Admin |
| `POST` | `/notifications/whatsapp/webhook` | Handle delivery receipts and STOP opt-out events | None |
| `GET` | `/admin/overview` | Platform launch statistics & record counts | Admin Role |
| `GET` | `/admin/verifications` | Vendor claim verification review queue | Admin Role |
| `POST` | `/admin/verifications/{id}/review` | Approve or reject vendor verification | Admin Role |
| `GET` | `/admin/audit-logs` | Tamper-evident operational audit trail | Admin Role |
