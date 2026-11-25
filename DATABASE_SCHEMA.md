# DATABASE_SCHEMA.md — Canonical Relational Schema

**Database Engine:** PostgreSQL 16 (Relational Source of Truth) / SQLite (Local Tests)  
**ORM:** SQLAlchemy 2.0 Declarative with Alembic Versioning

---

## Core Entities & Schema Map

### 1. Multi-Tenancy & Identity
- **`organizations`**
  - `id` VARCHAR(32) PRIMARY KEY (`org_...`)
  - `name` VARCHAR(255) NOT NULL
  - `slug` VARCHAR(255) UNIQUE NOT NULL
  - `org_type` VARCHAR(50) NOT NULL (`builder`, `vendor`, `admin`)
  - `is_active` BOOLEAN DEFAULT TRUE

- **`users`**
  - `id` VARCHAR(32) PRIMARY KEY (`usr_...`)
  - `org_id` VARCHAR(32) REFERENCES organizations(id)
  - `email` VARCHAR(255) UNIQUE NOT NULL
  - `phone` VARCHAR(50)
  - `hashed_password` VARCHAR(255) NOT NULL
  - `full_name` VARCHAR(255) NOT NULL
  - `role` VARCHAR(50) NOT NULL (`admin`, `buyer`, `approver`, `vendor_admin`, `viewer`)

- **`audit_logs`**
  - `id` VARCHAR(32) PRIMARY KEY (`aud_...`)
  - `org_id` VARCHAR(32)
  - `user_id` VARCHAR(32)
  - `action` VARCHAR(100) NOT NULL
  - `entity_type` VARCHAR(100) NOT NULL
  - `entity_id` VARCHAR(64) NOT NULL
  - `details` TEXT (JSON)
  - `created_at` TIMESTAMP NOT NULL

---

### 2. Materials Catalogue (6,319 items)
- **`material_categories`**
  - `id` VARCHAR(32) PRIMARY KEY (`cat_...`)
  - `name` VARCHAR(255) UNIQUE NOT NULL
  - `slug` VARCHAR(255) UNIQUE NOT NULL

- **`material_subcategories`**
  - `id` VARCHAR(32) PRIMARY KEY (`sub_...`)
  - `category_id` VARCHAR(32) REFERENCES material_categories(id)
  - `name` VARCHAR(255) NOT NULL
  - `slug` VARCHAR(255) NOT NULL

- **`materials`**
  - `id` VARCHAR(32) PRIMARY KEY (`mat_...`)
  - `category_id` VARCHAR(32) REFERENCES material_categories(id)
  - `subcategory_id` VARCHAR(32) REFERENCES material_subcategories(id)
  - `name` VARCHAR(255) NOT NULL
  - `spec` TEXT
  - `unit` VARCHAR(50) NOT NULL

---

### 3. Vendor Directory (272 vendors)
- **`vendors`**
  - `id` VARCHAR(32) PRIMARY KEY (`vnd_...`)
  - `org_id` VARCHAR(32) REFERENCES organizations(id) (Optional until claimed)
  - `name` VARCHAR(255) NOT NULL
  - `phone` VARCHAR(100) NOT NULL
  - `contact_person` VARCHAR(255)
  - `address` TEXT
  - `town` VARCHAR(100) NOT NULL
  - `pincode` VARCHAR(20) NOT NULL
  - `products_summary` TEXT
  - `is_verified` BOOLEAN DEFAULT FALSE
  - `verification_status` VARCHAR(50) DEFAULT 'unverified'
  - `whatsapp_opt_in` BOOLEAN DEFAULT FALSE

- **`vendor_categories`**
  - `id` VARCHAR(32) PRIMARY KEY (`vcm_...`)
  - `vendor_id` VARCHAR(32) REFERENCES vendors(id)
  - `category_name` VARCHAR(255) NOT NULL
  - `subcategory_name` VARCHAR(255) NOT NULL

---

### 4. Projects & Requirements
- **`projects`**
  - `id` VARCHAR(32) PRIMARY KEY (`prj_...`)
  - `org_id` VARCHAR(32) REFERENCES organizations(id)
  - `name` VARCHAR(255) NOT NULL
  - `project_code` VARCHAR(100) UNIQUE NOT NULL
  - `site_address` TEXT NOT NULL
  - `town` VARCHAR(100) NOT NULL
  - `pincode` VARCHAR(20) NOT NULL
  - `budget_paise` BIGINT NOT NULL DEFAULT 0
  - `status` VARCHAR(50) DEFAULT 'active'

- **`requirements`**
  - `id` VARCHAR(32) PRIMARY KEY (`req_...`)
  - `org_id` VARCHAR(32) REFERENCES organizations(id)
  - `project_id` VARCHAR(32) REFERENCES projects(id)
  - `title` VARCHAR(255) NOT NULL
  - `source` VARCHAR(50) NOT NULL (`portal`, `amal`)
  - `external_id` VARCHAR(100) (e.g. Amal indent ID)
  - `status` VARCHAR(50) DEFAULT 'draft'
  - `delivery_address` TEXT NOT NULL
  - `delivery_date` DATE

- **`requirement_line_items`**
  - `id` VARCHAR(32) PRIMARY KEY (`rli_...`)
  - `requirement_id` VARCHAR(32) REFERENCES requirements(id)
  - `material_name` VARCHAR(255) NOT NULL
  - `subcategory_name` VARCHAR(255) NOT NULL
  - `quantity` BIGINT NOT NULL
  - `unit` VARCHAR(50) NOT NULL
  - `target_price_paise` BIGINT

---

### 5. RFQs, Quotations & Purchase Orders
- **`rfqs`**
  - `id` VARCHAR(32) PRIMARY KEY (`rfq_...`)
  - `org_id` VARCHAR(32) REFERENCES organizations(id)
  - `requirement_id` VARCHAR(32) REFERENCES requirements(id)
  - `rfq_number` VARCHAR(100) UNIQUE NOT NULL (`RFQ-NGL-YYYY-XXXX`)
  - `status` VARCHAR(50) DEFAULT 'open'

- **`quotes`**
  - `id` VARCHAR(32) PRIMARY KEY (`qte_...`)
  - `rfq_id` VARCHAR(32) REFERENCES rfqs(id)
  - `vendor_id` VARCHAR(32) REFERENCES vendors(id)
  - `quote_number` VARCHAR(100) UNIQUE NOT NULL (`QTE-NGL-YYYY-XXXX`)
  - `subtotal_paise` BIGINT NOT NULL
  - `tax_paise` BIGINT NOT NULL
  - `delivery_paise` BIGINT NOT NULL
  - `total_paise` BIGINT NOT NULL
  - `status` VARCHAR(50) DEFAULT 'submitted'

- **`purchase_orders`**
  - `id` VARCHAR(32) PRIMARY KEY (`po_...`)
  - `org_id` VARCHAR(32) REFERENCES organizations(id)
  - `project_id` VARCHAR(32) REFERENCES projects(id)
  - `rfq_id` VARCHAR(32) REFERENCES rfqs(id)
  - `quote_id` VARCHAR(32) REFERENCES quotes(id)
  - `vendor_id` VARCHAR(32) REFERENCES vendors(id)
  - `po_number` VARCHAR(100) UNIQUE NOT NULL (`PO-NGL-YYYY-XXXX`)
  - `subtotal_paise` BIGINT NOT NULL
  - `tax_paise` BIGINT NOT NULL
  - `delivery_paise` BIGINT NOT NULL
  - `total_paise` BIGINT NOT NULL
  - `status` VARCHAR(50) DEFAULT 'issued'
