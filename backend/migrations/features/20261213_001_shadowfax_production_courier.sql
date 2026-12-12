begin;

insert into couriers (
  id,
  name,
  "serviceProvider",
  "isEnabled",
  business_type,
  created_at,
  updated_at
)
values (
  9101,
  'Shadowfax Marketplace Surface',
  'shadowfax',
  true,
  '["b2c"]'::jsonb,
  now(),
  now()
)
on conflict (id, "serviceProvider") do update
set
  name = excluded.name,
  "isEnabled" = true,
  business_type = case
    when coalesce(couriers.business_type, '[]'::jsonb) @> '["b2c"]'::jsonb
      then couriers.business_type
    else coalesce(couriers.business_type, '[]'::jsonb) || '["b2c"]'::jsonb
  end,
  updated_at = now();

commit;
