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

CREATE TABLE shipbees_awb_registry (
  normalized_awb varchar(100) PRIMARY KEY CHECK (length(normalized_awb) >= 6),
  owner_type varchar(20) NOT NULL CHECK (owner_type IN ('b2c','b2b')),
  owner_id uuid NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO shipbees_awb_registry(normalized_awb, owner_type, owner_id)
SELECT upper(regexp_replace(trim(awb_number), '[^A-Za-z0-9]', '', 'g')), 'b2c', id
FROM b2c_orders WHERE nullif(trim(awb_number), '') IS NOT NULL
UNION ALL
SELECT upper(regexp_replace(trim(awb_number), '[^A-Za-z0-9]', '', 'g')), 'b2b', id
FROM b2b_orders WHERE nullif(trim(awb_number), '') IS NOT NULL;

CREATE OR REPLACE FUNCTION shipbees_reserve_normalized_awb() RETURNS trigger AS $$
DECLARE
  v_awb text;
  v_normalized text;
  v_owner_type text;
  v_owner_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'b2c_orders' THEN
    v_awb := NEW.awb_number;
    v_owner_type := 'b2c';
    v_owner_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'b2b_orders' THEN
    v_awb := NEW.awb_number;
    v_owner_type := 'b2b';
    v_owner_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'shipbees_external_international_awbs' THEN
    v_awb := NEW.awb;
    v_owner_type := 'b2c';
    SELECT order_id INTO STRICT v_owner_id
    FROM shipbees_manual_international_bookings WHERE id = NEW.booking_id;
  ELSE
    RAISE EXCEPTION 'Unsupported AWB registry source: %', TG_TABLE_NAME;
  END IF;

  IF nullif(trim(v_awb), '') IS NULL THEN RETURN NEW; END IF;
  v_normalized := upper(regexp_replace(trim(v_awb), '[^A-Za-z0-9]', '', 'g'));
  IF length(v_normalized) < 6 THEN
    RAISE EXCEPTION 'AWB must contain at least 6 letters or digits' USING ERRCODE = '23514';
  END IF;

  INSERT INTO shipbees_awb_registry(normalized_awb, owner_type, owner_id)
  VALUES (v_normalized, v_owner_type, v_owner_id)
  ON CONFLICT (normalized_awb) DO UPDATE SET normalized_awb = EXCLUDED.normalized_awb
    WHERE shipbees_awb_registry.owner_type = EXCLUDED.owner_type
      AND shipbees_awb_registry.owner_id = EXCLUDED.owner_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AWB % is already assigned to another shipment', v_normalized
      USING ERRCODE = '23505', CONSTRAINT = 'shipbees_awb_registry_pkey';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER shipbees_b2c_awb_registry AFTER INSERT OR UPDATE OF awb_number ON b2c_orders
FOR EACH ROW EXECUTE FUNCTION shipbees_reserve_normalized_awb();
CREATE TRIGGER shipbees_b2b_awb_registry AFTER INSERT OR UPDATE OF awb_number ON b2b_orders
FOR EACH ROW EXECUTE FUNCTION shipbees_reserve_normalized_awb();

CREATE TABLE shipbees_manual_international_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES b2c_orders(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, submitted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  shipment_snapshot_hash varchar(64) NOT NULL CHECK (length(shipment_snapshot_hash) = 64),
  status varchar(40) NOT NULL DEFAULT 'pending_admin_review' CHECK (status IN ('pending_admin_review','needs_correction','rejected','awb_attached','financial_approved','confirmed','cancelled')), seller_note text, admin_reason text,
  freight_amount numeric(14,2) CHECK (freight_amount IS NULL OR freight_amount >= 0),
  gst_percent numeric(6,2) CHECK (gst_percent IS NULL OR (gst_percent >= 0 AND gst_percent <= 100)),
  gst_amount numeric(14,2) CHECK (gst_amount IS NULL OR gst_amount >= 0),
  total_amount numeric(14,2) CHECK (total_amount IS NULL OR total_amount >= 0),
  financial_approved_by uuid REFERENCES users(id) ON DELETE SET NULL, financial_approved_at timestamptz,
  confirmed_by uuid REFERENCES users(id) ON DELETE SET NULL, confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipbees_manual_intl_booking_queue_idx ON shipbees_manual_international_bookings(status, created_at);
CREATE INDEX shipbees_manual_intl_booking_seller_idx ON shipbees_manual_international_bookings(seller_id, created_at);

CREATE TABLE shipbees_external_international_awbs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL UNIQUE REFERENCES shipbees_manual_international_bookings(id) ON DELETE RESTRICT,
  provider varchar(60) NOT NULL, service varchar(120) NOT NULL, awb varchar(100) NOT NULL,
  normalized_awb varchar(100) NOT NULL UNIQUE CHECK (length(normalized_awb) >= 6)
    CHECK (normalized_awb = upper(regexp_replace(trim(awb), '[^A-Za-z0-9]', '', 'g'))),
  provider_reference varchar(160), label_key text NOT NULL,
  tracking_url text, attached_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, attached_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER shipbees_manual_awb_registry AFTER INSERT OR UPDATE OF awb ON shipbees_external_international_awbs
FOR EACH ROW EXECUTE FUNCTION shipbees_reserve_normalized_awb();

CREATE TABLE shipbees_manual_international_label_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL REFERENCES shipbees_manual_international_bookings(id) ON DELETE RESTRICT,
  object_key text NOT NULL UNIQUE, state varchar(20) NOT NULL CHECK (state IN ('active','replaced','orphaned','delete_pending','deleted')),
  replaced_by_key text, cleanup_attempts integer NOT NULL DEFAULT 0 CHECK (cleanup_attempts >= 0), cleanup_error text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipbees_manual_intl_label_cleanup_idx ON shipbees_manual_international_label_objects(state, updated_at);

CREATE TABLE shipbees_manual_international_wallet_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL UNIQUE REFERENCES shipbees_manual_international_bookings(id) ON DELETE RESTRICT,
  wallet_transaction_id uuid NOT NULL UNIQUE REFERENCES wallet_transactions(id) ON DELETE RESTRICT,
  idempotency_key varchar(100) NOT NULL UNIQUE, amount numeric(14,2) NOT NULL CHECK (amount >= 0),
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
BEGIN RAISE EXCEPTION 'Manual international audit logs are append-only'; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER shipbees_manual_intl_audit_append_only BEFORE UPDATE OR DELETE ON shipbees_manual_international_audit_logs
FOR EACH ROW EXECUTE FUNCTION shipbees_reject_manual_intl_audit_mutation();

CREATE OR REPLACE FUNCTION shipbees_enforce_manual_intl_four_eyes() RETURNS trigger AS $$
DECLARE v_attached_by uuid;
BEGIN
  IF NEW.financial_approved_by IS NOT NULL THEN
    SELECT attached_by INTO v_attached_by FROM shipbees_external_international_awbs WHERE booking_id = NEW.id;
    IF v_attached_by IS NULL THEN
      RAISE EXCEPTION 'A verified AWB attachment is required before financial approval' USING ERRCODE = '23514';
    END IF;
    IF v_attached_by = NEW.financial_approved_by THEN
      RAISE EXCEPTION 'Four-eyes approval required: AWB operator cannot approve financials' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER shipbees_manual_intl_four_eyes BEFORE INSERT OR UPDATE OF financial_approved_by ON shipbees_manual_international_bookings
FOR EACH ROW EXECUTE FUNCTION shipbees_enforce_manual_intl_four_eyes();
