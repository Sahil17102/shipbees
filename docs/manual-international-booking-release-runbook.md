# Manual international booking release runbook

This feature must remain disabled in production until every gate below is
recorded as passing and deployment is explicitly approved. The preserved
application rollback target is release `20261221-455b02a`.

## Required gates

1. Produce an encrypted PostgreSQL custom-format backup outside the VPS and
   restore it into an isolated database. Record `pg_restore --list` and restore
   verification output. A file that has not been restored is not a verified
   backup.
2. Provide an isolated database named with `shipbees_manual_test`, synthetic
   users/orders/wallets, and an isolated private R2 bucket or project prefix.
   Live provider endpoints and production wallet mutation must be disabled.
3. Run the read-only AWB preflight and resolve duplicates without deleting or
   overwriting identifiers:

   ```bash
   psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" \
     -f backend/migrations/preflight/20261222_manual_international_awb_preflight.sql
   ```

4. Run database-backed concurrency checks against the disposable database:

   ```bash
   MANUAL_BOOKING_TEST_DATABASE_URL='postgresql://.../shipbees_manual_test' \
     npm --prefix backend run check:manual-international-database
   ```

5. Verify the R2 bucket is not publicly accessible and that an unauthenticated
   request to a known synthetic object is denied. Never change a shared bucket
   policy as part of this release.

## Migration and application deployment

After approval, build an immutable release from the approved commit. From its
`backend` directory, list the migration first and then apply only this file.
The feature migration runner provides the transaction, advisory lock and
checksum ledger:

```bash
NODE_ENV=production npm run migrate:features -- --list
NODE_ENV=production npm run migrate:features -- \
  --only=20261222_001_manual_international_booking.sql
```

Only switch the release symlink and restart `shipbees-api` after the migration,
backend build, admin build and seller build have all passed. Verify health,
queue authorization, domestic rate/booking smoke checks, and that no provider
request or wallet transaction occurs when a seller merely submits a manual
request.

## Rollback

Application rollback is preferred and retains all feature data:

```bash
ln -sfn /opt/apps/shipbees/releases/20261221-455b02a /opt/apps/shipbees/current
systemctl restart shipbees-api
systemctl is-active shipbees-api
```

The exact service manager and symlink must be reverified on the VPS before
running these commands. If the feature has any records, do not run schema
rollback. Deploy a forward fix while retaining booking, audit, label and wallet
reconciliation data.

Schema rollback is allowed only after a verified backup and only when all
feature tables are empty. The rollback script enforces this condition and is
safe when feature tables/triggers are absent. It deliberately retains the AWB
registry and domestic B2C/B2B reservation triggers so genuine identifiers do
not become reusable.

```bash
psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" \
  -f backend/migrations/rollback/20261222_001_manual_international_booking.rollback.sql
```
