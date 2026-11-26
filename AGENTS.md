# AGENTS.md — Implementation Directives for Autonomous & Coding Agents

## 1. Operating Rules & Boundaries

Every autonomous agent, developer, or assistant working inside `NanjilBuilds` must strictly abide by these invariants:

1. **Isolation from MATERIQ:**
   - Never inspect, edit, rename, touch, or link to files in MATERIQ.
   - All code, migrations, fixtures, documentation, and dependencies remain strictly inside `NanjilBuilds/`.

2. **DEC-04 Commercial & Legal Model Remains OPEN:**
   - Do not decide that NanjilBuilds is a neutral marketplace, merchant of record, or any other contractual model.
   - Do not establish legal PO ownership, settlement responsibilities, or contractual terms.
   - Commercial models remain configurable and unresolved pending explicit user and legal approval.

3. **Catalogue & Data Integrity Invariants:**
   - Preserve all 10 canonical material categories.
   - Preserve all 184 subcategories.
   - Preserve all 6,319 material records.
   - Preserve all 272 vendor records.
   - Preserve all 70 original vendor cross-reference aliases (180 mappings).
   - Preserve all 129 original locality strings (42 verified postal, 87 flagged for human review).
   - The additional Security & Surveillance vendor category must never silently change the canonical material taxonomy. Document proposed mappings separately.
   - Do not delete, fabricate, merge, or silently rename source records.

4. **Source Document Precedence:**
   - **Document 1 (`NanjilBuilds_Combined_Plan.html`):** Architectural blueprint & operational guide.
   - **Document 2 (`construction-materials-vendors.html`):** Immutable source of truth for catalogue data (6,319 materials, 272 vendors).
   - **Document 3 (`construction-saas-prd.html`):** Authoritative Product Requirements Document (PRD v1.0). Section 23 Implementation Contract is binding.

3. **Financial Math Invariant:**
   - Every financial figure MUST be an integer representing paise (1 INR = 100 paise).
   - Floats and doubles are forbidden in commercial calculations.
   - Tax is calculated in integer basis points (`tax_rate_bps`, where 1800 bps = 18.00%).

4. **AI Safety Gate:**
   - AI models extract and classify unstructured quotation text or documents.
   - AI **never** commits money, chooses quote winners, authorizes payments, or issues Purchase Orders. Approvers and buyers must explicitly approve awards.

5. **DPDP Act 2023 Compliance:**
   - The 272 imported legacy vendor records are unconsented public directory entries.
   - Automated WhatsApp or SMS notifications must remain disabled until a vendor claims their profile and explicitly checks the communication consent box.

6. **ULID Primary Keys:**
   - All tables use sortable prefixed ULID strings:
     - Organizations: `org_`
     - Users: `usr_`
     - Projects: `prj_`
     - Requirements: `req_`
     - RFQs: `rfq_`
     - Quotes: `qte_`
     - Purchase Orders: `po_`
     - Materials: `mat_`
     - Vendors: `vnd_`
     - Audit Logs: `aud_`
