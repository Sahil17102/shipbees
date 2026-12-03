-- Give ExpressFly a domestic Basic-plan demo rate card wherever the existing
-- Xpressbees demo card is configured. ExpressFly still uses its live quote for
-- serviceability and the provider booking token; these rows define the seller
-- charge shown by ShipBees.
--
-- This migration is intentionally idempotent and does not overwrite any
-- ExpressFly rate card an administrator may already have created.
do $$
declare
  source_rate record;
  expressfly_rate_id uuid;
begin
  for source_rate in
    select r.*
    from shipping_rates r
    join plans p on p.id = r.plan_id
    where p.business_type = 'b2c'
      and p.is_active = true
      and lower(coalesce(r.service_provider, '')) = 'xpressbees'
      and r.courier_id = 45
      and lower(coalesce(r.mode, '')) = 'surface'
  loop
    select r.id
      into expressfly_rate_id
    from shipping_rates r
    where r.plan_id = source_rate.plan_id
      and r.courier_id = 9301
      and lower(coalesce(r.service_provider, '')) = 'expressfly'
      and r.zone_id is not distinct from source_rate.zone_id
      and lower(coalesce(r.mode, '')) = 'surface'
      and r.type = source_rate.type
    limit 1;

    if expressfly_rate_id is null then
      expressfly_rate_id := gen_random_uuid();

      insert into shipping_rates (
        id,
        plan_id,
        service_provider,
        cod_charges,
        cod_percent,
        other_charges,
        rate,
        last_updated,
        courier_id,
        courier_name,
        mode,
        business_type,
        min_weight,
        zone_id,
        type,
        created_at
      ) values (
        expressfly_rate_id,
        source_rate.plan_id,
        'expressfly',
        source_rate.cod_charges,
        source_rate.cod_percent,
        source_rate.other_charges,
        source_rate.rate,
        now(),
        9301,
        'ExpressFly Logistics',
        'surface',
        'b2c',
        source_rate.min_weight,
        source_rate.zone_id,
        source_rate.type,
        now()
      );
    end if;

    if not exists (
      select 1
      from shipping_rate_slabs s
      where s.shipping_rate_id = expressfly_rate_id
    ) then
      insert into shipping_rate_slabs (
        id,
        shipping_rate_id,
        weight_from,
        weight_to,
        rate,
        extra_rate,
        extra_weight_unit,
        created_at,
        updated_at
      )
      select
        gen_random_uuid(),
        expressfly_rate_id,
        s.weight_from,
        s.weight_to,
        s.rate,
        s.extra_rate,
        s.extra_weight_unit,
        now(),
        now()
      from shipping_rate_slabs s
      where s.shipping_rate_id = source_rate.id;
    end if;
  end loop;
end $$;
