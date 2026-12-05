# Task 16 — Final Verification Report

**Project:** NanjilBuilds
**Repository:** `Aswani1402/Nanjil_builds` (branch `main`)
**Verification date:** 2026-12-05
**Scope:** final end-to-end verification of the Next.js same-origin deployment, feature coverage, database migrations, SQLite integrity, and release hygiene.

---

## 1. Executive summary

- The deployed backend is the Next.js application in `apps/web`; it serves every `/api/v1/*` route from the same origin. FastAPI remains a parallel reference backend and is **not** required at runtime.
- All automated checks are green: FastAPI regression suite, Next.js test suites, TypeScript, production build, isolated SQLite migrations, and disposable-PostgreSQL migration smoke.
- `nanjilbuilds.db` was not modified; its SHA-256 still matches the required value.
- A genuine frontend/API wiring defect was found and fixed: the Purchase Management page called `/purchase-management`, while the dispatcher only registers the endpoint under `/procurement/purchase-management`.
- **No Vercel deployment was performed in this task, and no browser run was made against a deployed URL.** The code is verified locally but must not be described as production-ready until a real deployment and live-database smoke test are completed.
- Live Meta/WhatsApp, Razorpay, and external Amal delivery remain out of scope and unactivated.

---

## 2. Feature coverage verified

### Public workflows
- Home page, catalogue categories/subcategories, material search and pagination, material detail and vendor availability.
- Services catalogue, service categories, service detail and vendor availability.
- Vendor directory, vendor detail, vendor claim flow, public vendor listings.
- Public quote form and signed vendor quote submission.
- Authentication: credential login, registration, Google OAuth start/callback, WhatsApp OTP send/verify, session refresh (`GET /auth/me`), logout with token-version invalidation.
- Health endpoint.

### Builder workflows
- Projects: list/create/update/detail.
- Requirement intake (material and service lines), draft creation, vendor matching, RFQ creation.
- RFQ detail, invite links, quote comparison and award.
- Purchase orders: list/detail/PDF, acknowledge, GRN (partial/full), invoices, payments, approval tiers, revisions.
- Purchase Management summary (list projects, requirements, and POs in one view).
- Builder integrations: configuration, API keys, outbound webhooks, delivery retry, scheduled comparison dispatch.
- Amal inbound indent webhook.

### Vendor workflows
- Vendor profile view/update after claim.
- Assigned quote list and quote submission.
- Product listings: list/create/update/deactivate/activate.
- Service listings: list/create/update/deactivate/activate.
- Catalogue import: upload, validation/preview, row edit, confirm.
- Purchase-order acknowledgement, delivery scheduling, GRN, invoice submission.
- WhatsApp consent, OTP verification, and provider status.

### Admin workflows
- Overview metrics.
- Vendor verification review, trust-level assignment.
- Product-listing review.
- Material mapping review and duplicate review.
- User and organisation management (list/update/deactivate).
- Audit logs.
- WhatsApp templates and delivery logs (admin view).

### Wiring fix in this task
- `apps/web/src/app/purchase-management/page.tsx` now calls `/procurement/purchase-management`, matching the catch-all dispatcher. The previous path returned `404 Unknown endpoint`, which would have left the Purchase Management page empty for builders.

---

## 3. Automated verification results

| Check | Command | Result |
|---|---|---|
| FastAPI regression suite | `python -m pytest apps/api/tests -q` | **106 passed**, 418 warnings, 61.23s |
| Next.js test suites | `npm test` (in `apps/web`) | **39 tests / 7 suites passed**, 0 failed |
| TypeScript | `npx tsc --noEmit` (in `apps/web`) | **exit 0** |
| Production build | `npm run build` (in `apps/web`) | **exit 0**; all app and API routes compiled |
| Isolated SQLite migrations | `python test_migrations_isolated.py` | **all passed**; fresh upgrade to `0021`, downgrade to `0005`, re-upgrade to head; 53 tables |
| Disposable PostgreSQL upgrade | `test_postgres_migrations_safe.py --upgrade` | **passed**; fresh DB upgraded `0001` → `0021_private_upload_objects` |
| Disposable PostgreSQL smoke | `test_postgres_migration_smoke.py` | **all 7 checks passed** |
| Alembic head | `python -m alembic -c packages/db/alembic.ini heads` | `0021_private_upload_objects (head)` |
| SQLite integrity | `Get-FileHash nanjilbuilds.db -Algorithm SHA256` | `EA6B25A7674BB11B4716CFF44C262456784BA4331E978E3F67FE2681DB115071` (matches required value) |

### `GET /api/v1/auth/me` verification
Route-level tests in `apps/web/tests/auth-me.test.cjs` exercise the real Next.js route module:

- valid active token → `200` with full profile and `token_version`
- missing `Authorization` header → `401`
- malformed token → `401`
- token signed with the wrong secret → `401`
- deactivated/inactive user → `404` (“deactivated”)
- token for a deleted user → `404`
- stale `token_version` → `401`
- database not configured → `503`
- `POST /auth/logout` bumps `token_version`; the previous token is then rejected

The FastAPI equivalent is covered by `test_auth_me_valid_invalid_missing_and_inactive` in `apps/api/tests/test_task13_security_hardening.py`.

---

## 4. Vercel / same-origin architecture

- `vercel.json` declares one service, `web`, rooted at `apps/web` with framework `nextjs`, and a catch-all rewrite `/(.*)` → `web`. There is no separate FastAPI service, Docker image, or Python runtime in the deployment.
- `apps/web/next.config.js` does not enable static export and sets `outputFileTracingRoot` to `apps/web`.
- `apps/web/src/app/api/v1/[...path]/route.ts` is a single Node.js handler (`export const runtime = "nodejs"`, `dynamic = "force-dynamic"`) that dispatches all top-level API namespaces: `admin`, `amal`, `catalogue`, `integrations`, `notifications`, `procurement`, `projects`, `services`, and `vendors`. Dedicated route handlers cover login, registration, Google OAuth, OTP, `auth/me`, catalogue shortcuts, and health.
- `apps/web/src/lib/api.ts` defaults to same-origin `/api/v1` in the browser. It only honours `NEXT_PUBLIC_API_URL` when it is a non-local absolute URL; the deployed app does not depend on it.
- `apps/web/src/lib/neon.ts` uses the Neon serverless HTTP SQL endpoint derived from `DATABASE_URL` (or the other supported Postgres env aliases). Production therefore needs a Neon/Postgres connection string and signing secrets in the Vercel environment; it does **not** need a FastAPI host.
- Required production environment variables (validated by the code paths): `DATABASE_URL`, `JWT_SECRET_KEY` (or `SECRET_KEY`), `RFQ_INVITE_SECRET`, and, when enabled, Google/WhatsApp/integration credentials.

---

## 5. Browser smoke (local production build)

The production build was started with `next start` and a deliberately unreachable database (`127.0.0.1:5999`) so the check could never contact production Neon.

- `/` rendered successfully with the catalogue taxonomy and live seed counts.
- `/catalogue`, `/services`, `/vendors`, `/auth`, `/portal/admin`, `/portal/builder`, `/portal/vendor`, `/purchase-management`, `/post-requirement`, `/quote/*` all rendered their page shells without a Next.js exception.
- All network calls observed in the browser were same-origin `http://localhost:3000/api/v1/*`; no call went to a FastAPI host.
- Because the database was intentionally blocked, DB-backed endpoints returned controlled `500`/`503` responses. This proves the pages render and fail safely, but it does **not** prove live data flows in the browser.

DB-backed logic is covered by the FastAPI integration/regression tests and the Next.js route tests; a true browser E2E against live data still requires a deployed environment (or a local Neon-compatible endpoint).

---

## 6. Release hygiene and security review

- `git status` was reviewed; `.env*`, `nanjilbuilds.db`, `.next/`, `node_modules/`, `scratch/`, logs, and the local `pg_integration_smoke.py` harness are excluded by `.gitignore`.
- Staged diff was scanned for private keys, provider tokens, live connection strings, and known credential patterns. No live credentials were staged.
- Demo seed credentials appear only in the local seed script and test fixtures; the deployed login route has no demo bypass. The residual `or 'admin'` hint was removed from the login placeholder.
- `nanjilbuilds.db` was never written to; its hash is unchanged.
- No force-push is used.

---

## 7. Known limitations / not verified

1. **No Vercel deployment or deployed-URL browser test.** Local build success is not evidence of deployment success.
2. **No live-database browser E2E.** Production Neon was deliberately not contacted. DB-backed browser flows remain to be exercised in a staging deployment.
3. **External services not activated:** Meta/WhatsApp Cloud API, Razorpay, and Amal-side webhook delivery remain mock/out of scope.
4. **Next.js parity gaps for optional security endpoints:** FastAPI exposes `POST /auth/change-password`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`, and `POST /auth/login/2fa`; the Next.js backend does not yet mirror these. `ADMIN_2FA_ENABLED` defaults to `false`, and no UI currently exposes these flows, so they do not block the documented Builder/Vendor/Admin workflows, but they must be implemented before enabling admin 2FA or self-service password reset in production.
5. **Homepage counts** fall back to embedded defaults if the seed JSON files are not present in the serverless bundle. This is read-only and does not affect procurement data.
6. **PostgreSQL harness** (`pg_integration_smoke.py`) is a local disposable-container tool and is intentionally ignored, not part of the deployed application.

---

## 8. Recommendation

The verified code can be committed and pushed to `main`. Before announcing the platform as production-ready, perform:

1. A real Vercel deployment of this commit.
2. A browser smoke test against the deployed URL with staging Neon data.
3. Activation/verification of the external WhatsApp, payment, and Amal integrations (or explicit confirmation that they remain disabled).
4. Implementation of the four optional auth endpoints if admin 2FA or self-service password reset is to be enabled.
