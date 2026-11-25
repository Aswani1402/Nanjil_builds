# AGENTS.md — Implementation Directives for Autonomous & Coding Agents

## 1. Operating Rules & Boundaries

Every autonomous agent, developer, or assistant working inside `NanjilBuilds` must strictly abide by these invariants:

1. **Isolation from MATERIQ:**
   - Never inspect, edit, rename, touch, or link to files in MATERIQ.
   - All code, migrations, fixtures, documentation, and dependencies remain strictly inside `NanjilBuilds/`.

2. **Source Document Precedence:**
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
