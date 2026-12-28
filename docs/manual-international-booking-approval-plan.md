# ShipBees manual international booking: approval plan

**Scope:** ShipBees only. This plan stages the seller-requested, admin-reviewed
manual international workflow. Automatic ICL booking stays disabled until its
API mapping is independently verified.

**Implementation release commit:** `cb009fbaf386142ffb161269f215ba8e2115ce6b`\
**Current feature migration SHA-256:**
`3de87b1dc8adc5c0ed45c9598bf7afaad3b211423228f8a9732368ec1a7103ea`

**Current decision:** Do not deploy yet. The successful live diagnostic is the
source of truth for production DB connectivity, duplicate-AWB preflight,
authenticated R2 connectivity, PM2 process and active deployment paths. It did
not by itself establish bucket privacy, successful isolated label lifecycle,
production finance-role suitability, two-admin workflow evidence, or
current-schema migration compatibility.

## Live VPS diagnostic (2026-12-25)

The supplied authenticated diagnostic is reused as the current baseline:

- PM2 `shipbees-api` online; database `shipbees_ulal`, PostgreSQL 18.7;
- migration ledger exists, but the manual booking row and migration file are
  both absent in the active backend;
- normalized AWB duplicate groups and affected rows are both zero;
- finance-role permission result is empty and there is one super-admin account;
- existing R2 configuration and authenticated `HeadBucket` pass, prefix is
  `shipbees`, public-domain settings are unverified;
- seller and admin manual booking API route roots both return 404;
- reported active paths are `/opt/apps/shipbees/current/{backend,seller,admin,landing}`
  and API upstream is `127.0.0.1:4280`; the reported active release is
  `20261223-592bef7-r2`.

The user executed the final read-only preflight and focused live inspection
through an authenticated VPS terminal. PM2 is online; listener 4280 and active
backend, seller, admin, and landing paths are verified; Nginx configuration
test passed; required migration base columns are present; UUID support is
available; and the manual migration remains absent. Available disk is exactly
4,839,981,056 bytes. The franchise directory is absent while Nginx has
franchise references. The disk audit returned without directory-size output;
no cleanup candidate is established and no cleanup is needed for the release.

The repository's `scripts/build-production-frontends.sh` explicitly places the
franchise panel's static build at the release root `franchise/`. The existing
`franchise/` bundle matches `portals/franchise-panel/dist` file-for-file. A
static-only archive is now staged for the new release and a rollback-compatible
release. The exact Nginx document-root directive remains unconfirmed because
the shared summary did not include the redacted file/line mapping. No Nginx
configuration change is proposed. Deployment activation requires an explicit
route-mapping gate and verifies the real 4280 listener after an approved
restart.

## Existing evidence to reuse

- The encrypted PostgreSQL 18.7 production backup from 2026-12-23 was restored
  successfully: 104 tables, 6 sequences, zero invalid indexes and zero
  unvalidated constraints. Reuse its artifact and restore evidence; do not
  repeat the backup/restore unless it is no longer the approved pre-release
  backup.
- The manual-booking database suite previously passed on a disposable synthetic
  restore, covering cross-table AWB races, wallet row locking and balance floor,
  reconciliation idempotency, four-eyes approval, append-only audit, refusal to
  roll back populated feature data, and successful rollback of empty feature
  tables. This is code/rollback evidence, not proof of current production
  ledger state.
- The current live diagnostic reports the production database reachable, zero
  duplicate normalized AWBs, authenticated R2 bucket access, and active
  deployment paths. Keep those results attached to the release record.
- Existing seller and admin feature code requires booking ownership for seller
  label retrieval, grants separate `internationalManualBookings` and
  `internationalManualFinance` capabilities, requires a label before approval,
  checks a second admin for financial approval, invalidates approval after
  shipment changes, and debits the wallet only on final confirmation.
- Seller and admin pages now fail closed after the feature-list endpoint returns
  404: seller submission is disabled and the admin queue/actions are replaced
  with an explicit backend-unavailable state. Their normal behavior is unchanged
  when the API responds successfully.

## Local validation on the release candidate

The release candidate is based on branch `fix/international-drafts-c2c-validation`
at `cb009fb` and includes the two fail-closed UI changes in this plan. Using existing
installed dependencies only, the backend TypeScript build, manual-booking
invariant check, international draft policy check, mock-only ICL mapping check,
seller production build, and admin production build passed. The seller build
reported its existing large-chunk warning. The database suite was not repeated:
its synthetic restore and non-destructive rollback evidence above remains
applicable, and no isolated test database is currently available.

Validated release artifacts are staged under
`.tmp/manual-international-release-candidate/release-artifacts/`:

| Artifact | SHA-256 |
| --- | --- |
| `shipbees-manual-international-backend-cb009fb.tar.gz` | `241b6a470368afebdb4812434ec900c642ce2cf5b732177a5deb6f32f91ee5b1` |
| `shipbees-manual-international-admin-cb009fb.tar.gz` | `ff17aa73a94cf4b34d4e353794572037bc7cdf57276dd24d7cbb7ca06d94e73a` |
| `shipbees-manual-international-seller-cb009fb.tar.gz` | `2a079902802e2c23127a5d248492f68fc9702a4286cd8b43ef6c671bb0a70b7d` |

The archives were listed and checked for dependency trees and `.env` files;
none were present. The packaged migration hash matches the current source hash
shown at the top of this plan.

## Remaining mandatory gates

### 1. R2 privacy and label lifecycle

Use the existing ShipBees R2 endpoint, bucket, and credentials. Do not create a
bucket, change bucket policy, or print credentials. First capture the existing
bucket's public-access settings (`r2.dev` and any custom domain) from the
provider control plane. An authenticated `HeadBucket` result proves API
connectivity only; it does not prove privacy.

The precise missing read capability is Cloudflare's account-level `Workers R2
Storage Read` permission for the existing account and bucket configuration. A
scoped R2 S3 Object Read/Write key can access objects but cannot read the
account-level public-domain settings. The bucket owner can either provide that
read-only result (managed `r2.dev` enabled flag and custom domains' enabled
flags) or run the read-only check themselves; no write permission is required.

In an isolated test database, make one synthetic booking and use a unique
object key under the existing ShipBees project prefix, for example
`<configured-prefix>/manual-international-test/<random-id>/label.pdf`:

1. Upload a synthetic PDF using the same backend R2 code path used by the
   manual label attachment flow.
2. Confirm an authenticated signed download returns the exact PDF and an
   expiry of no more than five minutes.
3. Request the object's public URL without credentials. It must be denied;
   also confirm the bucket has no public `r2.dev` or custom-domain exposure.
4. Test the seller label endpoint with the owning synthetic seller (success
   after confirmation) and a different seller (404/denied). Before confirmation
   it must be denied. Do not create or confirm a production booking.
5. Delete the test object through the existing backend R2 client and verify
   `HeadObject` reports it absent. Record only status, key prefix, checksums,
   HTTP outcomes and cleanup result, never signed URLs or credentials.

If a safe isolated prefix cannot be proven to be non-production data, stop and
use an isolated test bucket that already exists. Do not alter shared bucket
permissions to make this test pass.

### 2. Finance roles and two-admin approval

The diagnostic found no finance-role permission rows and only one super-admin
identity. Review any role changes with named, authorized business owners before
changing production configuration:

- booking operators: `internationalManualBookings` at operate level;
- finance approvers: `internationalManualFinance` at approve level;
- finance approvers must not share the AWB attachment operator's admin
  identity.

Do not modify production permissions during this review. In the isolated test
database and test accounts, run the complete flow with two distinct admin
identities: operator attaches the synthetic AWB/PDF; finance admin approves
charges; operator cannot approve their own attachment; a third confirmation
actor (or distinct authorized finance actor where the route permits) confirms
with an idempotency key. Check that the seller wallet is debited once, never
below zero, and a repeated confirmation does not debit again. Capture role
names/IDs in the restricted release record; redact them from shared logs.

Production permission changes, if needed, are a separate approval action and
must occur only after the final rollout approval.

### 3. Migration readiness and rollback

Use the production ledger state from the successful live diagnostic. From the
approved immutable backend artifact, verify the migration file hash and compare
it with `shipray_schema_migrations` for
`20261222_001_manual_international_booking.sql`:

- absent row: migration is pending and may be applied only after approval;
- matching checksum: migration is already applied; do not rerun it;
- different checksum: stop and prepare a new forward migration; never edit an
  applied migration.

The current source migration SHA-256 is recorded at release-build time and
must match the approved artifact. The migration runner uses an advisory lock,
transaction, and checksum ledger. After approval, run only:

```bash
NODE_ENV=production npm run migrate:features -- \
  --only=20261222_001_manual_international_booking.sql
```

The read-only AWB preflight in the successful diagnostic already passed. Keep
that evidence; do not repeat it unless data has changed between diagnostic and
deployment. The encrypted production backup/restore evidence is reusable, but
take a fresh encrypted backup immediately before the approved schema change
under the established backup procedure.

Rollback is verified at the SQL behavior level by the prior isolated suite.
Normal recovery is an application rollback to the release ID confirmed by the
live PM2 diagnostics, retaining feature tables/data. The SQL rollback may be
used only with an independently verified backup and a read-only check proving
all five manual feature tables have zero rows. It deliberately preserves the
global AWB registry and B2C/B2B reservation triggers. If any feature records
exist, retain schema/data and roll back application code or ship a forward fix.

### 4. Coordinated immutable release

Build backend, admin, and seller artifacts from one approved commit and record
their SHA-256 checksums. The 592bef7 hotfix archives are not the manual booking
release and must not be reused as release artifacts. Verify that the release
contains the manual migration, backend routes, admin queue/finance screens,
and seller status/label screens. Verify that the ICL automatic-booking guard
remains false.

Use only the PM2 name, active release root, process working directory, script,
and UI deployment roots captured by the successful live diagnostic. The older
`shipray` and `/opt/apps/shipbees` path assumptions in repository notes are not
deployment authority. Prepare the backend/admin/seller release as a single
coordinated ShipBees release with the prior backend/UI assets retained for
rollback. Do not alter other PM2 applications, sites, or project paths.

## Approval and execution order

After the four remaining gates above are recorded as passing, present this
evidence bundle for approval. No production change happens before approval.

1. Confirm the approved commit, artifact hashes, and live PM2/UI target paths.
2. Confirm encrypted backup availability and recovery access; take the
   pre-migration backup using the existing verified process.
3. If the migration ledger says absent, apply only the named feature migration;
   otherwise verify matching checksum and skip it.
4. Activate backend, admin, and seller assets together using the diagnosed
   ShipBees deployment mechanism; keep ICL automatic booking blocked.
5. Verify health, authenticated seller request, admin queue permissions, label
   attachment, independent finance approval, seller-owned label access,
   domestic booking/wallet smoke behavior, and no ICL/provider request from the
   manual workflow.
6. If a critical check fails, switch back to the captured prior application
   release and retain all feature schema/data. Do not run SQL rollback when
   feature records exist.

## Approval state

| Gate | State |
| --- | --- |
| Production DB connectivity and live AWB duplicate preflight | Verified by the supplied live diagnostic |
| Existing R2 authenticated connectivity | Verified by the supplied live diagnostic |
| Active deployment paths | Verified by the supplied live diagnostic |
| R2 privacy and isolated upload/signed-download/anonymous-denial/cleanup | Pending evidence |
| Seller-specific label access, including cross-seller denial | Pending isolated workflow evidence |
| Finance-role review and distinct-admin approval workflow | No finance role rows; one super-admin identity. Requires a second authorized admin identity and role-owner approval |
| Current production manual migration ledger/file | Verified absent by the supplied diagnostic; current source checksum is recorded above |
| Current production base-schema dependencies | Verified by the user-run final preflight: no required columns missing; UUID function available |
| Backup recovery point | 2026-12-23 backup matches `shipbees_ulal` and restore evidence passed; take a fresh encrypted backup immediately before any approved migration |
| Migration/rollback code behavior | Prior isolated checks passed; user-run final preflight confirms active release `20261223-592bef7-r2` |
| Same-commit backend/admin/seller immutable release hashes | Built and checksummed from implementation commit `cb009fb` |
| Actual active backend path and PM2 match | Verified by user-run final preflight; active release `20261223-592bef7-r2` |
| Actual API listener and active backend/seller/admin/landing paths | Verified by user-run live inspection; API listener 4280; PM2 online |
| Nginx franchise route mapping | Nginx syntax check passed and franchise references exist; exact document-root mapping to `/opt/apps/shipbees/current/franchise` remains pending confirmation |
| Franchise static release artifact | Prepared from the existing bundle, matching `portals/franchise-panel/dist` file-for-file; included in candidate and compatibility rollback release scripts |
| Release disk capacity | 4,839,981,056 bytes available; four archives require 52,383,844 bytes compressed and 84,167,317 bytes regular payload; staging including rollback bundle is 85,358,052 bytes with at least 1 GiB free reserved |
| Disk cleanup | Not needed for release; prior read-only audit returned no directory-size listing; no cleanup candidate selected or file deleted |
| Final decision | **NO-GO** until exact franchise route mapping, R2 privacy/isolation, and second-admin gates pass |
| Automatic ICL booking | Blocked |
| Deployment / production migration / permission changes | Not performed; awaiting all gates and explicit approval |
