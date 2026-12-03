-- Correct the restricted ExpressFly demo plan and the single approved seller.
-- No commercial plan, other seller, courier, or international card is changed.
do $$
declare
  approved_seller_id constant uuid := '0d71f988-ecef-496b-9298-d4596054e516';
  basic_plan_id uuid;
  test_plan_id uuid;
begin
  select id into basic_plan_id
  from plans
  where lower(name) = 'basic'
    and business_type = 'b2c'
    and is_active = true
  order by created_at asc
  limit 1;

  select id into test_plan_id
  from plans
  where lower(name) = lower('ExpressFly Test')
    and business_type = 'b2c'
    and is_active = true
  order by created_at asc
  limit 1;

  if test_plan_id is null then
    raise exception 'Active ExpressFly Test plan is required';
  end if;

  if basic_plan_id is null then
    raise exception 'Active Basic B2C plan is required';
  end if;

  -- INR 10 is charged for each started 500 g, for both forward and RTO.
  update shipping_rate_slabs slab
     set extra_weight_unit = 0.500,
         updated_at = now()
    from shipping_rates rate
   where slab.shipping_rate_id = rate.id
     and rate.plan_id = test_plan_id
     and rate.business_type = 'b2c'
     and rate.courier_id = 9301
     and lower(coalesce(rate.service_provider, '')) = 'expressfly';

  -- Restore the approved seller's ordinary plan. Demo access stays additive,
  -- so all existing Basic couriers remain available alongside ExpressFly.
  update user_plans
     set plan_id = basic_plan_id,
         assigned_at = now(),
         is_active = true
   where "userId" = approved_seller_id
     and business_type = 'b2c'
     and plan_id = test_plan_id
     and exists (select 1 from users where id = approved_seller_id);

  insert into expressfly_test_seller_access (user_id, is_active, created_at, updated_at)
  select approved_seller_id, true, now(), now()
  where exists (select 1 from users where id = approved_seller_id)
  on conflict (user_id) do update
    set is_active = true,
        updated_at = now();
end $$;
