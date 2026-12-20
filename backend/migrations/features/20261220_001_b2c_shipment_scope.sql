ALTER TABLE b2c_orders
  ADD COLUMN IF NOT EXISTS shipment_scope varchar(20) NOT NULL DEFAULT 'domestic';

ALTER TABLE b2c_orders
  ADD COLUMN IF NOT EXISTS international_details jsonb;
