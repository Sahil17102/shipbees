-- Application rollback is the default: deploy the previous ShipBees release
-- and retain all feature data. Schema rollback is allowed only when empty.
BEGIN;
DO $$
DECLARE v_count bigint := 0;
DECLARE v_table text;
DECLARE v_table_count bigint;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'shipbees_manual_international_bookings',
    'shipbees_external_international_awbs',
    'shipbees_manual_international_label_objects',
    'shipbees_manual_international_wallet_reconciliations',
    'shipbees_manual_international_audit_logs'
  ] LOOP
    IF to_regclass(v_table) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM %I', v_table) INTO v_table_count;
      v_count := v_count + v_table_count;
    END IF;
  END LOOP;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Refusing destructive schema rollback: % manual-booking records exist', v_count;
  END IF;
END $$;

DO $$ BEGIN
  IF to_regclass('public.shipbees_manual_international_bookings') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS shipbees_manual_intl_four_eyes ON shipbees_manual_international_bookings;
  END IF;
END $$;
DROP FUNCTION IF EXISTS shipbees_enforce_manual_intl_four_eyes();
DO $$ BEGIN
  IF to_regclass('public.shipbees_manual_international_audit_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS shipbees_manual_intl_audit_append_only ON shipbees_manual_international_audit_logs;
  END IF;
END $$;
DROP FUNCTION IF EXISTS shipbees_reject_manual_intl_audit_mutation();
DO $$ BEGIN
  IF to_regclass('public.shipbees_external_international_awbs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS shipbees_manual_awb_registry ON shipbees_external_international_awbs;
  END IF;
END $$;
DROP TABLE IF EXISTS shipbees_manual_international_audit_logs;
DROP TABLE IF EXISTS shipbees_manual_international_wallet_reconciliations;
DROP TABLE IF EXISTS shipbees_manual_international_label_objects;
DROP TABLE IF EXISTS shipbees_external_international_awbs;
DROP TABLE IF EXISTS shipbees_manual_international_bookings;
-- Keep the registry plus B2C/B2B reservation triggers/function: genuine
-- identifiers must never become reusable after feature rollback.
COMMIT;
