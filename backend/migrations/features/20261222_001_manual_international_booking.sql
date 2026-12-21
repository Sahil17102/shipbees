BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT normalized_awb FROM (
      SELECT upper(regexp_replace(trim(awb_number), '[^A-Za-z0-9]', '', 'g')) normalized_awb
      FROM b2c_orders WHERE nullif(trim(awb_number), '') IS NOT NULL
      UNION ALL
      SELECT upper(regexp_replace(trim(awb_number), '[^A-Za-z0-9]', '', 'g')) normalized_awb
      FROM b2b_orders WHERE nullif(trim(awb_number), '') IS NOT NULL
    ) existing GROUP BY normalized_awb HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate existing AWBs detected. Run 20261222_manual_international_awb_preflight.sql first.';
  END IF;
END $$;

CREATE TABLE shipbees_manual_international_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES b2c_orders(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, submitted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  status varchar(40) NOT NULL DEFAULT 'pending_admin_review' CHECK (status IN ('pending_admin_review','needs_correction','rejected','awb_attached','financial_approved','confirmed','cancelled')), seller_note text, admin_reason text,
  freight_amount numeric(14,2), gst_percent numeric(6,2), gst_amount numeric(14,2), total_amount numeric(14,2),
  financial_approved_by uuid REFERENCES users(id) ON DELETE SET NULL, financial_approved_at timestamptz,
  confirmed_by uuid REFERENCES users(id) ON DELETE SET NULL, confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipbees_manual_intl_booking_queue_idx ON shipbees_manual_international_bookings(status, created_at);
CREATE INDEX shipbees_manual_intl_booking_seller_idx ON shipbees_manual_international_bookings(seller_id, created_at);

CREATE TABLE shipbees_external_international_awbs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL UNIQUE REFERENCES shipbees_manual_international_bookings(id) ON DELETE RESTRICT,
  provider varchar(60) NOT NULL, service varchar(120) NOT NULL, awb varchar(100) NOT NULL,
  normalized_awb varchar(100) NOT NULL UNIQUE CHECK (length(normalized_awb) >= 6), provider_reference varchar(160), label_key text NOT NULL,
  tracking_url text, attached_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, attached_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE shipbees_manual_international_wallet_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL UNIQUE REFERENCES shipbees_manual_international_bookings(id) ON DELETE RESTRICT,
  wallet_transaction_id uuid NOT NULL UNIQUE REFERENCES wallet_transactions(id) ON DELETE RESTRICT,
  idempotency_key varchar(100) NOT NULL UNIQUE, amount numeric(14,2) NOT NULL,
  approved_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE shipbees_manual_international_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL REFERENCES shipbees_manual_international_bookings(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL, actor_type varchar(20) NOT NULL CHECK (actor_type IN ('seller','admin','system')), action varchar(60) NOT NULL,
  from_status varchar(40), to_status varchar(40), reason text, request_id varchar(80), ip_address varchar(80), user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipbees_manual_intl_audit_booking_idx ON shipbees_manual_international_audit_logs(booking_id, created_at);

CREATE OR REPLACE FUNCTION shipbees_reject_manual_intl_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Manual international audit logs are append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER shipbees_manual_intl_audit_append_only
BEFORE UPDATE OR DELETE ON shipbees_manual_international_audit_logs
FOR EACH ROW EXECUTE FUNCTION shipbees_reject_manual_intl_audit_mutation();

COMMIT;
