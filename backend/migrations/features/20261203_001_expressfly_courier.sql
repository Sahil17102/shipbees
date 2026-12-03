-- ExpressFly is exposed as one ShipBees B2C option. Its underlying carrier and
-- live commercial rate are resolved by ExpressFly during courier selection.
insert into couriers
  (id, name, "serviceProvider", "isEnabled", business_type, created_at, updated_at)
values
  (9301, 'ExpressFly Logistics', 'expressfly', true, '["b2c"]'::jsonb, now(), now())
on conflict (id, "serviceProvider") do update set
  name = excluded.name,
  "isEnabled" = true,
  business_type = excluded.business_type,
  updated_at = now();
