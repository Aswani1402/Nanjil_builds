# TASK 18 — REMAINING BLOCKERS

**Final verification date:** 2026-12-08
**Status meaning:** Items below are **not** claimed browser-complete. They are recorded deliberately so Task 18 is not overstated.

## Verified-complete scope

The following are complete for the final run: protected-DB safety, material-aware unit conversion, vendor redesign verification, admin-login/bootstrap hardening, feature traceability update, FastAPI lifecycle with DB read-back, full FastAPI suite (131 passed), Next.js tests (40 passed), TypeScript, production build, isolated migrations, and corrected browser verification (124 passed).

## Blocker 1 — FastAPI-only features without browser-facing Next.js routes/UI

These features have FastAPI/model evidence but no equivalent browser-facing dispatcher branch and/or UI in the final browser stack. They must not be described as browser-verified until routes/UI and browser tests exist.

| Feature | FastAPI evidence | Missing browser work |
|---|---|---|
| Admin 2FA challenge verification (`POST /auth/login/2fa`) | `AdminTwoFactorChallenge`, login challenge logic | Next.js route + admin 2FA UI and browser test |
| Change password | Authenticated FastAPI endpoint | Next.js route + account UI and browser test |
| Password reset request/confirm | `PasswordResetToken` and FastAPI endpoints | Next.js routes + reset UI/email delivery decision and browser test |
| Vendor contact enquiry / controlled phone unmasking | `VendorContactEnquiry` model and FastAPI vendor endpoint | Next.js dispatcher branch + enquiry UI and browser test |
| Signed import download URL | Vendor import object-storage metadata/FastAPI endpoint | Next.js dispatcher branch and browser download test |
| WhatsApp Meta webhook POST receipts/opt-out | FastAPI webhook handler | Next.js POST handler (GET challenge alone is insufficient) and webhook tests |
| Integration PO read API | FastAPI integrations endpoint | Next.js dispatcher branch and integration browser/API test |
| Admin mapping detail | FastAPI admin detail endpoint | Next.js detail branch/UI and browser test |

## Blocker 2 — Requirement cancellation is not implemented

There is no requirement cancellation state machine in either backend. The lifecycle can create, submit, compare, award, acknowledge, receive, invoice, and record payment status, but a builder/vendor cannot cancel a requirement through a supported API/UI flow. Implementing this requires product decisions on allowed states, RFQ/quote side effects, audit events, notifications, dispatcher parity, and tests.

## Blocker 3 — Server-side requirement drafts do not exist

Requirement drafting is client-side cart/state only. There is no persisted server-side draft entity or resume/ownership model. A complete implementation needs schema/migration decisions, tenant ownership, expiry/versioning, dispatcher parity, and browser persistence tests.

## Blocker 4 — Quote revision is not a distinct exposed feature

Quote re-submission and concurrency behavior are covered by existing tests, but there is no clearly exposed, versioned “revise quote” product flow with its own UI/state transitions. It should not be marketed as a completed revision feature until the intended revision semantics are implemented and browser-tested.

## Blocker 5 — Admin procurement oversight is only partially differentiated

Admin authorization and overview/management functions are verified, and administrators can participate through admin-gated routes. A dedicated admin procurement-oversight workspace (beyond shared builder/admin capabilities) is not separately browser-verified as a distinct product surface.

## Blocker 6 — Live external integrations remain intentionally deferred

The following are mocked/intake-only or inactive by design and require external credentials/contracts before live completion can be claimed:

- Live Amal ERP synchronization and outbound webhooks.
- Live WhatsApp Cloud API dispatch and Meta webhook processing end-to-end.
- SMS/email delivery.
- External RFQ notifications.
- Payment gateways, wallets, and money movement.
- Subscriptions, auctions, and paid external services.
- Production trust-level activation or external verification claims beyond the implemented internal records.

Internal payment-status recording is verified; it is not a funds-transfer feature.

## Blocker 7 — Full signed-in portal click-through breadth

Final visual/browser verification exercised public pages, portal gates, authenticated admin login/console, vendor discovery/filter interactions, and admin controls. The complete Builder and Vendor portal journeys are strongly covered by API/lifecycle/node tests, but not every authenticated Builder/Vendor button was click-exercised in the final visual browser pass. A future release gate should run a dedicated authenticated portal click-through for create-project, post-requirement, quote submission, comparison/award, PO acknowledgement, GRN, invoice, and payment-status screens under each role.

## Recommended closure order

1. Decide and implement requirement cancellation and server-side drafts, including migrations and dispatcher parity.
2. Add Next.js branches/UI for account security flows (change password, password reset, admin 2FA) and browser tests.
3. Add dispatcher parity for vendor enquiry/unmasking, signed import download, integration PO reads, admin mapping detail, and WhatsApp Meta POST intake.
4. Run a role-by-role authenticated browser click-through for Builder, Vendor, and Admin workspaces.
5. Obtain external Amal/WhatsApp/payment credentials and contracts before claiming any live integration complete.
