# OPEN_DECISIONS.md — Tracked Architectural & Business Decisions

| ID | Topic | Context & Impact | Resolution / Current Status | Blocked External Items |
| :--- | :--- | :--- | :--- | :--- |
| **DEC-01** | **Amal ERP Production Contract** | Source documents define Amal endpoints illustratively. Actual JSON schema, authentication secret, and webhook delivery endpoints are unconfirmed. | Implemented `AmalSyncLog` and canonical adapter `/api/v1/amal/webhook/indent` with idempotency deduplication. Marked production driver as blocked until Amal team delivers contract. | Production Amal signing secret & JSON schema. |
| **DEC-02** | **Vendor Privacy & DPDP Act 2023** | 272 legacy vendor records scraped from public directories lack recorded opt-in. Unsolicited WhatsApp notifications violate DPDP Act. | All 272 vendors seeded as `is_verified = FALSE` and `whatsapp_opt_in = FALSE`. Automated notifications are gated on profile claim or manual verification. | None (Safely resolved via gating). |
| **DEC-03** | **Town & Locality Normalization** | 129 free-form town strings in source data. | Normalized to 4 administrative Taluks of Kanyakumari District (Agastheeswaram, Kalkulam, Vilavancode, Thovalai) with standardized PIN codes. | None. |
| **DEC-04** | **PO Ownership & Legal Boundary** | Does NanjilBuilds act as merchant of record or neutral procurement technology? | NanjilBuilds is a neutral technology platform; contract and settlement are direct between builder and supplier. Disclaimers printed on PO. | Platform legal terms sign-off. |
| **DEC-05** | **Bulk Material Units** | Variations in sand/gravel units (e.g. cubic feet vs lorry loads). | Enforced standard units per material line item with non-ambiguous quantity inputs. Conversion factors are explicit. | None. |
