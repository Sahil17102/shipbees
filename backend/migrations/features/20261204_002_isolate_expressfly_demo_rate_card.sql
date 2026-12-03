-- Isolate ExpressFly's explicitly non-commercial INR 10 demo rate card.
--
-- Existing seller plan assignments are intentionally left unchanged. Test
-- access is additive through an allowlist, and the application fails closed
-- when a seller is not present in that allowlist.
do $$
declare
  test_plan_id uuid;
begin
  select id
    into test_plan_id
  from plans
  where lower(name) = lower('ExpressFly Test')
    and business_type = 'b2c'
  order by created_at asc
  limit 1;

  if test_plan_id is null then
    test_plan_id := gen_random_uuid();
    insert into plans (id, name, description, business_type, is_active, created_at)
    values (
      test_plan_id,
      'ExpressFly Test',
      'Restricted non-commercial ExpressFly demo pricing',
      'b2c',
      true,
      now()
    );
  else
    update plans
       set is_active = true,
           description = 'Restricted non-commercial ExpressFly demo pricing'
     where id = test_plan_id;
  end if;

  -- The preceding migration created the only current ExpressFly card by
  -- copying the INR 10 demo slabs. No commercial ExpressFly rates are approved,
  -- so all current ExpressFly B2C rows belong in this restricted plan.
  update shipping_rates
     set plan_id = test_plan_id,
         last_updated = now()
   where business_type = 'b2c'
     and courier_id = 9301
     and lower(coalesce(service_provider, '')) = 'expressfly';
end $$;

create table if not exists expressfly_test_seller_access (
  user_id uuid primary key references users(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table expressfly_test_seller_access is
  'Explicit allowlist for the restricted ExpressFly INR 10 demo rate card';

create index if not exists expressfly_test_seller_access_active_idx
  on expressfly_test_seller_access (is_active)
  where is_active = true;
