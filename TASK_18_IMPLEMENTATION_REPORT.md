# TASK 18 — IMPLEMENTATION REPORT

**Status:** Implementation and verification completed for the in-scope Task 18 work. Known FastAPI-only browser gaps and intentionally deferred live integrations are listed honestly below and in `TASK_18_REMAINING_BLOCKERS.md`; this report does not claim those missing browser branches complete.

**Final verification date:** 2026-12-08
**Branch:** `main` (working tree pending the final commit/push gate)

## Executive result

Task 18 reconciled the documented NanjilBuilds feature inventory against the FastAPI backend, Next.js browser dispatcher/UI, database models, migrations, and automated tests. The material-aware unit-conversion implementation was completed safely, vendor redesign was verified in the real browser, admin login root cause and bootstrap safety were verified and hardened, the procurement lifecycle was exercised with DB read-back, and the final suites were rerun without excluding the one date-dependent failure that appeared during final verification.

## Database safety

- The pre-existing FastAPI server on port 8000 was connected through `.env.local` to production Neon. It was stopped before browser/test work and was not used for verification.
- No production Neon access, production credential reset, Vercel deployment, or production-data change was performed during the continuation.
- Database aliases were explicitly set to isolated targets before importing the application in tests and browser runs.
- Automated FastAPI tests use a disposable Alembic-built SQLite database created by `apps/api/tests/conftest.py`; seed rows are copied into that disposable database for auth-compatible fixtures.
- Browser verification used an independently verified disposable local PostgreSQL container: `nanjilbuilds-pg-test`, bound to `127.0.0.1:5432`, database `nanjilbuilds_test`, Alembic head `0021_private_upload_objects`.
- Protected database verification before and after the work:

  `nanjilbuilds.db` SHA-256 = `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071`

## Unit conversion implementation

The initial material-conversion work in `apps/api/src/core/units.py` contained a fatal expression-string Decimal construction that prevented module import. It was replaced with a safe, explicit implementation mirrored in:

- `apps/api/src/modules/catalogue.py`
- `apps/api/src/core/units.py`
- `apps/web/src/lib/units.ts`
- `apps/web/src/app/api/v1/[...path]/route.ts`

### Rules implemented

- **Same-unit and same-dimension conversions:** supported without a material confirmation gate (for example Kg↔Tonnes, Tonnes↔Quintal, Feet↔Metre, Sqft↔Sqm).
- **Cement:** `1 Bag = 50 Kg = 0.05 Tonnes`; reverse factor is exactly 20 bags per tonne. Cross-unit cement conversions require `material=cement` and explicit `confirmed=true`.
- **Steel:** supported mass conversions through the same-dimension mechanism and matching material factors (Kg↔Tonnes, Kg↔Quintal).
- **Bricks/blocks:** only the explicit count definition `1 Thousand = 1000 Piece/Nos` is supported, and it also requires confirmation.
- **Sand/aggregate loads:** no load volume is invented. `Load→Cft` and similar bulk-load conversions are rejected as ambiguous because real load sizes vary. `Load→Load` identity remains valid.
- **Brick bundles:** no bundle quantity is invented. `Bundle→Thousand` is rejected; ordinary same-dimension `Bundle↔Nos` remains a 1:1 count conversion.
- **Confirmation behavior:** when a defined material rule exists but confirmation is absent, the endpoint returns the original quantity/unit untouched with `requires_confirmation=true`.
- **Unsupported/incompatible behavior:** missing material, unknown material, incompatible dimensions, and ambiguous load/bundle conversions return HTTP 400 with the original request preserved in the helper result before endpoint rejection.
- **Validation:** negative/non-numeric quantities are rejected; the HTTP query layer enforces non-negative quantities.

### Tests added/verified

`apps/api/tests/test_task18_unit_conversion.py` contains 17 cases covering valid conversions, missing confirmation, confirmed cement, reverse cement, steel, explicit brick thousand conversion, unconfirmed brick preservation, missing material, unknown material, invented sand-load rejection, invented brick-bundle rejection, incompatible dimensions, and negative/invalid quantities. The Next.js security regression suite also includes Batch 13C for the dispatcher/client conversion path.

## Vendor redesign verification

The rendered Vendors directory and vendor detail pages were inspected in Chromium through the isolated stack at desktop, tablet, and mobile widths.

Verified:

- Neo-Brutalist presentation with strong charcoal borders and hard offset shadows.
- Current brand palette in the Task 18 verification environment; the subsequent Task 19 identity migration is reported separately.
- Search by vendor/product.
- Locality (town) filtering.
- Material and service picker filtering controls.
- Verified-suppliers-only filter.
- Pagination (`PAGE 1 OF 7 → PAGE 2 OF 7` in the disposable dataset).
- Vendor cards linking to vendor-detail profiles.
- Masked public phone values (first four digits plus asterisks) on public vendor endpoints/pages.
- Claim Profile modal/action.
- Direct RFQ / Invite to Commercial RFQ behavior on the detail surface.
- No console or network failures in the final vendor browser checks.

The disposable dataset originally had no verified vendors. To verify the verified-only filter without fabricating a vendor, one real seeded vendor (row id `vnd_0001`, name “A ONE HOLLOW BRICKS”) was marked verified only inside the disposable PostgreSQL test database. The browser verified-only check then returned that single real vendor.

## Admin login and bootstrap safety

### Root cause

The admin interface historically invited “username or email,” while the supported identifier is the registered email address. A bare `admin` identifier therefore could never authenticate.

### Verified controls

- Bare non-email identifiers return 401 with an actionable email-format message rather than a misleading incorrect-password response.
- Correct email/password login succeeds for the isolated bootstrap admin.
- Wrong passwords return 401.
- Inactive accounts return the explicit deactivated-account rejection.
- Non-admin and tampered/garbage tokens cannot access admin endpoints (403/401 as appropriate).
- Public registration with `org_type=admin` or `role=admin` returns 403.
- There is no hardcoded `admin/admin` shortcut.
- JWT validation includes signing-secret verification, active-user lookup, and `token_version` matching.

### Hardcoded credential removal

`packages/seed/seed_db.py` no longer creates a default login-capable administrator with a known password. The safe mechanism remains `packages/seed/bootstrap_admin.py`, which:

- accepts only local SQLite or localhost PostgreSQL targets;
- refuses remote/Neon hosts and reserved production database names;
- requires an explicit password or generates a one-time password;
- uses the application PBKDF2 implementation;
- is idempotent unless `--allow-reset` is explicitly used on a disposable database.

Production admin credentials were not reset.

## Feature verification

The authoritative feature-by-feature record is `TASK_18_FEATURE_TRACEABILITY_MATRIX.md`, updated with final counts and an addendum. In summary:

- Authentication/tenancy, builder lifecycle, catalogue, services, vendor lifecycle, admin lifecycle, and the 24-step procurement journey have route/model/test evidence.
- The Next.js dispatcher is the browser-facing backend for most browser features; where a FastAPI-only feature has no dispatcher branch, it is classified as a gap rather than browser-verified.
- Server-side requirement drafts, requirement cancellation, several account-recovery/admin-2FA browser flows, vendor enquiry/unmasking, signed import download dispatch, WhatsApp Meta POST intake, integration PO read dispatch, and admin mapping-detail dispatch remain documented gaps.
- Live Amal sync, live WhatsApp/SMS/email dispatch, payment-gateway money movement, subscriptions, auctions, and paid external services remain intentionally deferred/mocked.

## Browser testing

Browser tests were run through a real Chromium/Playwright session against the production Next.js build. The Next server was started without a database URL so its dispatcher failed closed; Playwright forwarded only same-origin `/api/v1/*` browser calls to the isolated FastAPI instance on port 8001. This avoided both the old production-connected port-8000 server and production Neon.

Final browser evidence covers:

- Homepage, Materials, material detail, Services, service detail, Vendors, vendor detail, Purchase Management gate, Sign In, Builder portal gate, Vendor portal gate, admin login failures, successful admin login, and admin portal.
- Desktop (1440), laptop (1280), tablet (768), and mobile (390) widths.
- Screenshots and machine-readable reports under `C:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\.task19_browser_artifacts` for the final visual pass, plus earlier Task 18 vendor artifacts under `.task18_browser_artifacts`.
- No horizontal overflow or uncaught page errors in the final corrected browser run. Expected failed-login HTTP responses were classified separately from application page errors.

## Final test results

| Suite | Result |
|---|---|
| FastAPI `apps/api/tests` | **131 passed, 0 failed** |
| Task 18 focused suites (admin + units + lifecycle) | **25 passed** |
| Next.js node tests | **40 passed, 0 failed** |
| TypeScript `npx tsc --noEmit` | **passed** |
| Production build `npm run build` | **passed** |
| Isolated migrations | **passed** (fresh upgrade to 0021, downgrade to 0005, re-upgrade to head) |
| Protected SQLite hash | **unchanged** |

During the first full-suite run, one legacy workflow test failed because its hard-coded 2026 RFQ deadline and quote-validity dates had entered the past. The fixture dates were moved to 2035, making the test date-independent without weakening production deadline validation. The targeted test and then the full 131-test suite passed.

## Remaining blockers

See `TASK_18_REMAINING_BLOCKERS.md`. The main blockers are browser-dispatcher gaps for FastAPI-only account/security and vendor-intake features, missing requirement cancellation/server drafts, and intentionally deferred live external integrations. None of those should be represented as browser-verified until their Next.js routes/UI and tests exist.
