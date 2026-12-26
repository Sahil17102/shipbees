CREATE TABLE IF NOT EXISTS shipbees_icl_booking_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES b2c_orders(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  customer_reference varchar(50) NOT NULL,
  snapshot_hash varchar(64) NOT NULL,
  charge_cap numeric(14,2) NOT NULL CHECK (charge_cap > 0),
  reserved_amount numeric(14,2),
  wallet_id uuid REFERENCES wallets(id) ON DELETE RESTRICT,
  reservation_transaction_id uuid REFERENCES wallet_transactions(id) ON DELETE RESTRICT,
  status varchar(24) NOT NULL DEFAULT 'pending_second_approval'
    CHECK (status IN ('pending_second_approval','approved','claimed','succeeded','rejected','uncertain')),
  expires_at timestamptz NOT NULL,
  first_approver_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  second_approver_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  mapping_confirmed boolean NOT NULL DEFAULT false,
  provider_response jsonb,
  provider_error text,
  claimed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shipbees_icl_auth_distinct_approvers CHECK (second_approver_id IS NULL OR first_approver_id <> second_approver_id),
  CONSTRAINT shipbees_icl_auth_approved_requires_confirmation CHECK (status <> 'approved' OR (second_approver_id IS NOT NULL AND mapping_confirmed = true))
);
CREATE UNIQUE INDEX IF NOT EXISTS shipbees_icl_auth_order_unique ON shipbees_icl_booking_authorizations(order_id)
  WHERE status IN ('pending_second_approval','approved','claimed','uncertain');
CREATE UNIQUE INDEX IF NOT EXISTS shipbees_icl_auth_reference_unique ON shipbees_icl_booking_authorizations(customer_reference);
CREATE INDEX IF NOT EXISTS shipbees_icl_auth_status_expiry_idx ON shipbees_icl_booking_authorizations(status, expires_at);
