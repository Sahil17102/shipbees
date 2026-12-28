-- Keep the existing order, mapping confirmation and charge-cap checks while
-- allowing the same authorized admin to approve the one-time authorization.
ALTER TABLE shipbees_icl_booking_authorizations
  DROP CONSTRAINT IF EXISTS shipbees_icl_auth_approved_requires_confirmation;

ALTER TABLE shipbees_icl_booking_authorizations
  ADD CONSTRAINT shipbees_icl_auth_approved_requires_confirmation
  CHECK (status <> 'approved' OR mapping_confirmed = true);
