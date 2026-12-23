# Manual international booking rollback

The normal rollback is application-only: switch ShipBees back to the recorded
release symlink and restart `shipbees-api`. Do not remove the feature tables.

The SQL rollback is permitted only after a verified database backup and only
when all manual-booking, label, audit and wallet reconciliation tables contain
zero rows. The script enforces that condition and aborts otherwise.

If records exist, retain the schema, disable feature permissions/routes,
reconcile wallet entries and labels, and deploy a forward fix. Never delete an
audit or reconciliation record to make the rollback pass.
