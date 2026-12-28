# Manual international booking rollout readiness

**Review date:** 2026-12-25 (Asia/Kolkata)
**Source checkout:** `fix/international-drafts-c2c-validation` at `95c5efc`
**Status:** Not ready for production approval. Deployment has not been run.

## Scope and safety state

- This review covers only the ShipBees backend, seller panel, admin panel,
  database migration, R2 label storage, financial approval, and deployment.
- Automatic ICL AWB booking remains blocked by
  `ICL_INTERNATIONAL_MAPPING_VERIFIED = false`. The mock-only ICL contract check
  passed; no provider request was made.
- No production migration, VPS change, Render change, R2 policy change, or
  wallet transaction was performed during this review.

## Local checks completed

| Check | Result |
| --- | --- |
| Backend TypeScript build | Passed |
| Seller panel production build | Passed; Vite reported a 1.5 MB main chunk |
| Admin panel production build | Passed; CRA reported a large main bundle |
| Manual booking invariant checks | Passed: transition, tracking allowlist, PDF, RBAC, duplicate AWB, concurrency, idempotency, wallet floor |
| International draft policy check | Passed offline |
| ICL mapping guard check | Passed mock-only; provider calls disabled |
| Database concurrency/constraint checks | Passed previously on the isolated `shipbees_manual_test` synthetic restore recorded in `.tmp/manual-backup-restore/verification-summary.txt` |

## Current production parity checks (2026-12-25)

The public endpoints were rechecked on 2026-12-25 from the current worktree:

| Endpoint | Result | Release meaning |
| --- | --- | --- |
| `https://api.shipbees.in/api` | HTTP 200, JSON response | API is reachable; this does not identify its deployed commit. |
| `GET /api/orders/international/manual-bookings` | HTTP 404 | Seller manual-booking route is not mounted in the live API. |
| `GET /api/admin/manual-international-bookings` | HTTP 404 | Admin manual-review route is not mounted in the live API. |
| `https://admin.shipbees.in/` | HTTP 200 | Admin app is reachable; prior asset inspection still shows no manual workflow. |
| Seller international order-create URL | HTTP 200 | Seller app is reachable; prior asset inspection shows the manual UI is present. |

The 404 route checks were unauthenticated. Since an API with authentication before
routing could also mask a route as 404, treat them together with the previously
observed contrast: known protected routes return 401 and these feature routes
return 404. Runtime parity remains a blocker until authenticated route discovery
or the deployed backend release proves the feature routes are present.

- `https://shipbees.in/orders/create?scope=international&type=b2c` returns the
  seller SPA. A fresh seller build passed, and all 48 JavaScript assets
  referenced by the live entry are byte-for-byte identical to the fresh local
  build, including `ManualInternationalBookings-BC92imfG.js`; the live and
  local entry CSS files are also byte-for-byte identical.
- `https://api.shipbees.in/api` reports the API online. Existing protected
  routes (`/api/user/user-info` and `/api/orders/b2c/list`) return 401 without
  credentials, as expected. The feature routes
  `/api/orders/international/manual-bookings` and
  `/api/admin/manual-international-bookings` return 404 without credentials;
  the current source mounts these routes and would require authentication.
  This confirms the live API does not expose this feature yet.
- `https://admin.shipbees.in/` serves `/static/js/main.d030bf06.js`. Its
  entry does not contain the manual-booking endpoint or finance permission
  identifiers. All eight JavaScript chunks referenced by that entry were
  fetched: none contains those identifiers, and each is byte-for-byte
  identical to its chunk in the fresh local admin build. The local build's
  entry does contain them, so the live admin panel does not include the manual
  review and finance workflow.

The backend build and all three offline checks above were rerun on the review
commit on 2026-12-25. They passed. The PowerShell `npm` shim was blocked by the
machine execution policy; invoking the installed `npm.cmd` completed the same
scripts without changing that policy.

The database test above predates this review and used the staged synthetic
restore, not the newer production snapshot. The newer encrypted production
backup record reports a successful PostgreSQL 18 restore with 104 tables, no
invalid indexes, and no unvalidated constraints. Its evidence does not record
the manual-booking migration ledger or a post-restore AWB preflight.

The disposable restore instance used by the older test is no longer listening
on `127.0.0.1:55433`. The current shell has no `psql` executable, and a
passwordless read-only connection to the specifically named local
`shipbees_manual_test` database on port 5433 could not authenticate. No
database was changed. Thus there is no live isolated snapshot available in this
session for the required ledger, preflight, and concurrency rerun.

## Mandatory gates still open

### Production database and migration

- Reconcile the `shipbees_manual_test` restored from the 2026-12-23 production
  backup with the current feature migration and verify the migration checksum
  ledger.
- Run `20261222_manual_international_awb_preflight.sql` against that restored
  snapshot. The prior zero-duplicate preflight belongs to the older staged
  restore and is not production-snapshot evidence.
- Run the database concurrency suite against the latest restored snapshot.
- Only after all three checks pass, record whether the migration is absent or
  already applied. If absent, the approval plan must apply only
  `20261222_001_manual_international_booking.sql` with the feature migration
  runner after production approval.

### R2 security

- This checkout has no production or isolated R2 environment configuration.
- The requested private isolated R2 environment and read-only production access
  have not appeared in this checkout's environment or configuration yet.
- The existing `check:r2-storage` check verifies authenticated write/read/delete
  but does not verify anonymous access is denied; it also writes a prefix marker
  object. It is not sufficient for the release gate.
- Verify an isolated private bucket or project prefix with a synthetic label:
  authenticated upload/read/delete must work, and an unauthenticated request
  to the corresponding public object URL must be denied. Do not change a shared
  production bucket policy as part of this rollout.
- Manual label downloads are seller-authorized and presigned for five minutes;
  production bucket privacy still requires the external anonymous-access check.

### Financial approval

- Source and isolated checks enforce that the AWB attachment operator cannot
  approve financials, approval requires an attached label, shipment snapshot
  changes invalidate approval, wallet debit uses a locked row and refuses a
  negative balance, and reconciliation is idempotent.
- Before approval, verify the production admin role configuration grants
  `internationalManualBookings` to AWB operators and `internationalManualFinance`
  only to authorized finance approvers. Confirm separate admin identities can
  perform the two-person workflow in the isolated environment without mutating
  production wallet balances.

### Deployment compatibility

- `https://api.shipbees.in/api` returned the ShipBees API online health response
  on 2026-12-25. The endpoint does not expose the deployed source commit.
- Repository and prior deployment evidence disagree on runtime targets:
  `portals/user-panel/deploy.sh` uses `/var/www/shipray/courier-cart-client/dist`,
  `backend/ecosystem.config.cjs` names `shipray-backend` under
  `/srv/shipray/current/backend`, and the prior 592bef7 procedure targets
  `shipbees-api` under `/opt/apps/shipbees`. The 592bef7 procedure also omits
  this feature migration and manual-booking screens.
- Confirm the live API and seller-panel hosting/release paths, current deployed
  backend and seller commits, service manager, environment-file location, and
  rollback target. The prior password-authenticated VPS attempt was rejected;
  the old PM2 path assumptions are not verified as current.
- Production seller static assets currently match the local feature build, but
  the live API returns 404 for both manual-booking route roots and the live
  admin bundle lacks the workflow. The current release is therefore split
  across incompatible UI and API/admin versions. Do not treat seller static
  asset parity as feature readiness.
- Prepare fresh immutable backend, seller, and admin artifacts from one
  approved commit, with checksums and a rollback plan matching the confirmed
  topology. The prior 592bef7 artifacts are not the manual-booking release.

## Approval sequence once gates pass

1. Record the latest backup restore, migration ledger, zero-duplicate preflight,
   and database suite results.
2. Record isolated R2 authenticated and anonymous-access results.
3. Record production finance-role review and isolated two-admin workflow result.
4. Confirm live service paths and produce the immutable artifacts and rollback
   procedure from the same commit.
5. Keep ICL booking blocked; stage the manual admin-reviewed booking workflow
   only. Run health, seller request, admin review, external AWB attachment,
   financial approval, and idempotency checks in isolation.
6. Present the complete evidence for approval. Do not deploy before approval.
