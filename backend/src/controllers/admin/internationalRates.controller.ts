import { Request, Response } from 'express'
import { pool } from '../../models/client'
import { getInternationalCourierDisplayName } from '../../utils/iclVendor'
import { selectInternationalRatesForPostalCode } from '../../utils/internationalRatePostal'
import { ensureInternationalServiceabilityTableAndSeeds } from './internationalServiceability.controller'

const countries = [
  ['AT', 'Austria', 'Europe'], ['BE', 'Belgium', 'Europe'], ['BG', 'Bulgaria', 'Europe'],
  ['HR', 'Croatia', 'Europe'], ['CY', 'Cyprus', 'Europe'], ['CZ', 'Czech Republic', 'Europe'],
  ['DK', 'Denmark', 'Europe'], ['EE', 'Estonia', 'Europe'], ['FI', 'Finland', 'Europe'],
  ['FR', 'France', 'Europe'], ['DE', 'Germany', 'Europe'], ['GR', 'Greece', 'Europe'],
  ['HU', 'Hungary', 'Europe'], ['IE', 'Ireland', 'Europe'], ['IT', 'Italy', 'Europe'],
  ['LV', 'Latvia', 'Europe'], ['LT', 'Lithuania', 'Europe'], ['LU', 'Luxembourg', 'Europe'],
  ['MT', 'Malta', 'Europe'], ['NL', 'Netherlands', 'Europe'], ['PL', 'Poland', 'Europe'],
  ['PT', 'Portugal', 'Europe'], ['RO', 'Romania', 'Europe'], ['SK', 'Slovakia', 'Europe'],
  ['SI', 'Slovenia', 'Europe'], ['ES', 'Spain', 'Europe'], ['SE', 'Sweden', 'Europe'],
  ['GB', 'United Kingdom', 'Europe'], ['CH', 'Switzerland', 'Europe'], ['NO', 'Norway', 'Europe'],
  ['IS', 'Iceland', 'Europe'], ['RS', 'Serbia', 'Europe'], ['UA', 'Ukraine', 'Europe'],
  ['US', 'United States', 'North America'], ['CA', 'Canada', 'North America'],
  ['MX', 'Mexico', 'North America'], ['AU', 'Australia', 'Oceania'],
  ['NZ', 'New Zealand', 'Oceania'], ['AE', 'United Arab Emirates', 'Middle East'],
  ['SA', 'Saudi Arabia', 'Middle East'], ['SG', 'Singapore', 'Asia'], ['MY', 'Malaysia', 'Asia'],
  ['JP', 'Japan', 'Asia'], ['KR', 'South Korea', 'Asia'], ['HK', 'Hong Kong', 'Asia'],
] as const

const couriers = [
  { name: 'ICL International', service: 'International Priority', multiplier: 1 },
  { name: 'DilliKing', service: 'International Express', multiplier: 1 },
  { name: 'DHL Express', service: 'Express Worldwide', multiplier: 1.12 },
  { name: 'FedEx', service: 'International Priority', multiplier: 1.06 },
  { name: 'UPS', service: 'Worldwide Saver', multiplier: 1.09 },
  { name: 'Aramex', service: 'Priority Parcel Express', multiplier: 0.94 },
]

const getDilliKingServices = (countryCode: string) => {
  const code = String(countryCode || '').toUpperCase()
  if (code === 'AU') return ['Self Australia Direct']
  if (code === 'NZ') return ['Self New Zealand']
  if (code === 'CA') return ['Self Canada']
  if (code === 'GB') return ['Self UK']
  if (code === 'US') return ['Self USA']
  return ['International Express']
}

const regionBase: Record<string, number> = {
  Europe: 2150,
  'North America': 2350,
  Oceania: 2550,
  'Middle East': 1450,
  Asia: 1650,
}

const zoneCodes: Record<string, string> = {
  Europe: 'EU',
  'North America': 'NA',
  Oceania: 'OC',
  'Middle East': 'ME',
  Asia: 'AS',
  'South America': 'SA',
  Africa: 'AF',
}

const ensureTableAndDefaults = async () => {
  await pool.query(`
    create table if not exists shipray_international_zones (
      id bigserial primary key,
      code varchar(20) not null unique,
      name varchar(120) not null,
      description varchar(300) not null default '',
      is_active boolean not null default true,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table if not exists shipray_international_zone_settings (
      id smallint primary key default 1 check (id = 1),
      defaults_seeded boolean not null default false
    );
    insert into shipray_international_zone_settings (id, defaults_seeded)
    values (1, false) on conflict (id) do nothing;
  `)

  await pool.query(`
    create table if not exists shipray_international_rate_cards (
      id bigserial primary key,
      country_code varchar(2) not null,
      country_name varchar(120) not null,
      region varchar(80) not null,
      courier_name varchar(120) not null,
      service_type varchar(80) not null default 'Express',
      currency varchar(3) not null default 'INR',
      base_weight_kg numeric(10, 2) not null default 0.50,
      base_rate numeric(12, 2) not null default 0,
      additional_rate_per_kg numeric(12, 2) not null default 0,
      fuel_surcharge_percent numeric(7, 2) not null default 0,
      handling_fee numeric(12, 2) not null default 0,
      customs_clearance_fee numeric(12, 2) not null default 0,
      insurance_percent numeric(7, 2) not null default 0,
      tax_percent numeric(7, 2) not null default 18,
      duties_mode varchar(3) not null default 'DDU',
      is_active boolean not null default true,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (country_code, courier_name, service_type)
    )
  `)

  await pool.query(`alter table shipray_international_rate_cards add column if not exists zone_id bigint`)

  const values: unknown[] = []
  const rows: string[] = []
  countries.forEach(([code, name, region], countryIndex) => {
    couriers.forEach((courier, courierIndex) => {
      const services = courier.name === 'DilliKing' ? getDilliKingServices(code) : [courier.service]
      services.forEach((service) => {
      const offset = (countryIndex % 5) * 55
      const baseRate = Math.round((regionBase[region] + offset) * courier.multiplier)
      const extraRate = Math.round(baseRate * 0.72)
      const start = values.length
      values.push(code, name, region, courier.name, service, baseRate, extraRate, 18 + courierIndex * 1.5, 125 + courierIndex * 25)
      rows.push(`($${start + 1}, $${start + 2}, $${start + 3}, $${start + 4}, $${start + 5}, 'INR', 0.50, $${start + 6}, $${start + 7}, $${start + 8}, $${start + 9}, 350, 1, 18, 'DDU', true)`)
      })
    })
  })

  await pool.query(`
    update shipray_international_rate_cards
       set service_type = case country_code
         when 'AU' then 'Self Australia Direct'
         when 'NZ' then 'Self New Zealand'
         when 'CA' then 'Self Canada'
         when 'GB' then 'Self UK'
         when 'US' then 'Self USA'
         else 'International Express'
       end
     where lower(courier_name) = 'dilliking'
       and service_type = 'International Express'
  `)

  await pool.query(
    `insert into shipray_international_rate_cards
      (country_code, country_name, region, courier_name, service_type, currency,
       base_weight_kg, base_rate, additional_rate_per_kg, fuel_surcharge_percent,
       handling_fee, customs_clearance_fee, insurance_percent, tax_percent,
       duties_mode, is_active)
     values ${rows.join(',')}
     on conflict (country_code, courier_name, service_type) do nothing`,
    values,
  )



  const seedState = await pool.query(
    `select defaults_seeded from shipray_international_zone_settings where id = 1`,
  )
  if (!seedState.rows[0]?.defaults_seeded) {
    const client = await pool.connect()
    try {
      await client.query('begin')
      for (const region of Object.keys(regionBase)) {
        const zoneResult = await client.query(
          `insert into shipray_international_zones (code, name, description)
           values ($1, $2, $3)
           on conflict (code) do update set name = excluded.name
           returning id`,
          [zoneCodes[region] || region.slice(0, 2).toUpperCase(), region, `${region} destinations`],
        )
        await client.query(
          `update shipray_international_rate_cards set zone_id = $1
           where region = $2 and zone_id is null`,
          [zoneResult.rows[0].id, region],
        )
      }
      await client.query(
        `update shipray_international_zone_settings set defaults_seeded = true where id = 1`,
      )
      await client.query('commit')
    } catch (error) {
      await client.query('rollback')
      throw error
    } finally {
      client.release()
    }
  }
}

export const getInternationalRateQuote = async (country: string, courierName: string) => {
  await ensureTableAndDefaults()
  const normalizedCountry = String(country || '').trim()
  const normalizedCourier = String(courierName || '').trim()
  if (!normalizedCountry || !normalizedCourier) return null
  const result = await pool.query(
    `select * from shipray_international_rate_cards
     where is_active = true
       and (upper(country_code) = upper($1) or lower(country_name) = lower($1))
       and lower(courier_name) = lower($2)
     limit 1`,
    [normalizedCountry, normalizedCourier],
  )
  return result.rows[0] ? serialize(result.rows[0]) : null
}

export const getInternationalRateQuotes = async (country: string) => {
  await ensureTableAndDefaults()
  const normalizedCountry = String(country || '').trim()
  if (!normalizedCountry) return []
  const result = await pool.query(
    `select r.*, z.code as zone_code, z.name as zone_name
     from shipray_international_rate_cards r
     left join shipray_international_zones z on z.id = r.zone_id
     where r.is_active = true
       and (upper(r.country_code) = upper($1) or lower(r.country_name) = lower($1))
     order by r.courier_name, r.service_type`,
    [normalizedCountry],
  )
  return result.rows.map(serialize)
}

export const listInternationalCourierCatalog = async (_req: Request, res: Response) => {
  try {
    await ensureTableAndDefaults()
    const result = await pool.query(
      `select courier_name, service_type, count(*)::int as destinations
       from shipray_international_rate_cards
       where is_active = true
       group by courier_name, service_type
       order by courier_name, service_type`,
    )
    const catalog = new Map<string, any>()
    for (const row of result.rows) {
      const displayName = getInternationalCourierDisplayName(row.courier_name)
      const item = {
        courierName: row.courier_name,
        displayName,
        serviceType: row.service_type,
        destinations: Number(row.destinations),
      }
      const key = `${displayName.toLowerCase()}::${String(row.service_type).toLowerCase()}`
      const existing = catalog.get(key)
      if (!existing || String(row.courier_name).toLowerCase() === 'icl international') {
        catalog.set(key, item)
      }
    }
    return res.json({ data: Array.from(catalog.values()) })
  } catch (error: any) {
    return res.status(500).json({ message: error?.message || 'Unable to load international couriers' })
  }
}

const toNumber = (value: unknown, field: string, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`${field} must be between ${min} and ${max}`)
  }
  return parsed
}

const serialize = (row: any) => ({
  id: Number(row.id),
  countryCode: row.country_code,
  countryName: row.country_name,
  region: row.region,
  zoneId: row.zone_id ? Number(row.zone_id) : null,
  zoneCode: row.zone_code || null,
  zoneName: row.zone_name || null,
  courierName: row.courier_name,
  displayCourierName: getInternationalCourierDisplayName(row.courier_name),
  serviceType: row.service_type,
  currency: row.currency,
  baseWeightKg: Number(row.base_weight_kg),
  baseRate: Number(row.base_rate),
  additionalRatePerKg: Number(row.additional_rate_per_kg),
  fuelSurchargePercent: Number(row.fuel_surcharge_percent),
  handlingFee: Number(row.handling_fee),
  customsClearanceFee: Number(row.customs_clearance_fee),
  insurancePercent: Number(row.insurance_percent),
  taxPercent: Number(row.tax_percent),
  dutiesMode: row.duties_mode,
  isActive: row.is_active,
  updatedAt: row.updated_at,
})

const requiredText = (value: unknown, field: string, maxLength: number) => {
  const text = String(value || '').trim()
  if (!text) throw new Error(`${field} is required`)
  if (text.length > maxLength) throw new Error(`${field} must be ${maxLength} characters or fewer`)
  return text
}

const parseRatePayload = (body: any) => {
  const countryCode = requiredText(body.countryCode, 'Country code', 2).toUpperCase()
  if (!/^[A-Z]{2}$/.test(countryCode)) throw new Error('Country code must be a 2-letter ISO code')

  const currency = requiredText(body.currency || 'INR', 'Currency', 3).toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Currency must be a 3-letter code')

  const dutiesMode = String(body.dutiesMode || '').toUpperCase()
  if (!['DDU', 'DDP'].includes(dutiesMode)) throw new Error('Duties mode must be DDU or DDP')

  return {
    countryCode,
    countryName: requiredText(body.countryName, 'Country name', 120),
    region: requiredText(body.region, 'Region', 80),
    courierName: requiredText(body.courierName, 'Courier name', 120),
    serviceType: requiredText(body.serviceType, 'Service type', 80),
    currency,
    baseWeightKg: toNumber(body.baseWeightKg, 'Base weight', 0.01, 1000),
    baseRate: toNumber(body.baseRate, 'Base rate', 0.01),
    additionalRatePerKg: toNumber(body.additionalRatePerKg, 'Additional rate'),
    fuelSurchargePercent: toNumber(body.fuelSurchargePercent, 'Fuel surcharge', 0, 100),
    handlingFee: toNumber(body.handlingFee, 'Handling fee'),
    customsClearanceFee: toNumber(body.customsClearanceFee, 'Customs clearance fee'),
    insurancePercent: toNumber(body.insurancePercent, 'Insurance', 0, 100),
    taxPercent: toNumber(body.taxPercent, 'Tax', 0, 100),
    dutiesMode,
    isActive: body.isActive !== false,
  }
}

export const listInternationalRates = async (_req: Request, res: Response) => {
  try {
    await ensureTableAndDefaults()
    const result = await pool.query(
      `select r.*, z.code as zone_code, z.name as zone_name
       from shipray_international_rate_cards r
       left join shipray_international_zones z on z.id = r.zone_id
       order by coalesce(z.name, r.region), r.country_name, r.courier_name`,
    )
    return res.json({ data: result.rows.map(serialize) })
  } catch (error: any) {
    console.error('[international-rates:list]', error)
    return res.status(500).json({ message: error?.message || 'Unable to load international rates' })
  }
}

export const createInternationalRate = async (req: Request, res: Response) => {
  try {
    await ensureTableAndDefaults()
    const rate = parseRatePayload(req.body || {})
    const result = await pool.query(
      `insert into shipray_international_rate_cards
        (country_code, country_name, region, zone_id, courier_name, service_type, currency,
         base_weight_kg, base_rate, additional_rate_per_kg, fuel_surcharge_percent,
         handling_fee, customs_clearance_fee, insurance_percent, tax_percent,
         duties_mode, is_active)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       returning *`,
      [
        rate.countryCode, rate.countryName, rate.region, req.body?.zoneId || null, rate.courierName,
        rate.serviceType, rate.currency, rate.baseWeightKg, rate.baseRate,
        rate.additionalRatePerKg, rate.fuelSurchargePercent, rate.handlingFee,
        rate.customsClearanceFee, rate.insurancePercent, rate.taxPercent,
        rate.dutiesMode, rate.isActive,
      ],
    )
    return res.status(201).json({ data: serialize(result.rows[0]) })
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'A rate card already exists for this country, courier and service' })
    }
    const message = error?.message || 'Unable to create international rate'
    const isValidationError = message.includes('required') || message.includes('must be')
    return res.status(isValidationError ? 400 : 500).json({ message })
  }
}

export const updateInternationalRate = async (req: Request, res: Response) => {
  try {
    await ensureTableAndDefaults()
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid rate ID' })

    const body = req.body || {}
    const dutiesMode = String(body.dutiesMode || '').toUpperCase()
    if (!['DDU', 'DDP'].includes(dutiesMode)) throw new Error('Duties mode must be DDU or DDP')

    const result = await pool.query(
      `update shipray_international_rate_cards set
        currency = $1, base_weight_kg = $2, base_rate = $3,
        additional_rate_per_kg = $4, fuel_surcharge_percent = $5,
        handling_fee = $6, customs_clearance_fee = $7, insurance_percent = $8,
        tax_percent = $9, duties_mode = $10, is_active = $11, zone_id = $12, updated_at = now()
       where id = $13 returning *`,
      [
        String(body.currency || 'INR').toUpperCase().slice(0, 3),
        toNumber(body.baseWeightKg, 'Base weight', 0.01, 1000),
        toNumber(body.baseRate, 'Base rate'),
        toNumber(body.additionalRatePerKg, 'Additional rate'),
        toNumber(body.fuelSurchargePercent, 'Fuel surcharge', 0, 100),
        toNumber(body.handlingFee, 'Handling fee'),
        toNumber(body.customsClearanceFee, 'Customs clearance fee'),
        toNumber(body.insurancePercent, 'Insurance', 0, 100),
        toNumber(body.taxPercent, 'Tax', 0, 100),
        dutiesMode,
        body.isActive !== false,
        body.zoneId || null,
        id,
      ],
    )
    if (!result.rowCount) return res.status(404).json({ message: 'International rate not found' })
    return res.json({ data: serialize(result.rows[0]) })
  } catch (error: any) {
    const message = error?.message || 'Unable to update international rate'
    return res.status(message.includes('must be') ? 400 : 500).json({ message })
  }
}

const parseCountryCodes = (value: unknown) => {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map((item) => String(item || '').trim().toUpperCase()))]
    .filter((code) => /^[A-Z]{2}$/.test(code))
}

const serializeZone = (row: any) => ({
  id: Number(row.id),
  code: row.code,
  name: row.name,
  description: row.description || '',
  isActive: row.is_active,
  countryCodes: Array.isArray(row.country_codes) ? row.country_codes : [],
  countryCount: Number(row.country_count || 0),
  rateCount: Number(row.rate_count || 0),
})

export const listInternationalZones = async (_req: Request, res: Response) => {
  try {
    await ensureTableAndDefaults()
    const result = await pool.query(
      `select z.*,
        coalesce(array_agg(distinct r.country_code) filter (where r.country_code is not null), '{}') as country_codes,
        count(distinct r.country_code) as country_count,
        count(r.id) as rate_count
       from shipray_international_zones z
       left join shipray_international_rate_cards r on r.zone_id = z.id
       group by z.id
       order by z.code`,
    )
    return res.json({ data: result.rows.map(serializeZone) })
  } catch (error: any) {
    return res.status(500).json({ message: error?.message || 'Unable to load international zones' })
  }
}

const saveInternationalZone = async (id: number | null, body: any) => {
  await ensureTableAndDefaults()
  const code = requiredText(body.code, 'Zone code', 20).toUpperCase()
  if (!/^[A-Z0-9_-]+$/.test(code)) throw new Error('Zone code must use letters, numbers, hyphen or underscore')
  const name = requiredText(body.name, 'Zone name', 120)
  const description = String(body.description || '').trim().slice(0, 300)
  const countryCodes = parseCountryCodes(body.countryCodes)
  const client = await pool.connect()
  try {
    await client.query('begin')
    const result = id
      ? await client.query(
        `update shipray_international_zones
         set code = $1, name = $2, description = $3, is_active = $4, updated_at = now()
         where id = $5 returning *`,
        [code, name, description, body.isActive !== false, id],
      )
      : await client.query(
        `insert into shipray_international_zones (code, name, description, is_active)
         values ($1, $2, $3, $4) returning *`,
        [code, name, description, body.isActive !== false],
      )
    if (!result.rowCount) throw new Error('International zone not found')
    const zoneId = Number(result.rows[0].id)
    await client.query(`update shipray_international_rate_cards set zone_id = null where zone_id = $1`, [zoneId])
    if (countryCodes.length) {
      await client.query(
        `update shipray_international_rate_cards set zone_id = $1 where country_code = any($2::text[])`,
        [zoneId, countryCodes],
      )
    }
    await client.query('commit')
    return { ...serializeZone(result.rows[0]), countryCodes }
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

export const createInternationalZone = async (req: Request, res: Response) => {
  try {
    const zone = await saveInternationalZone(null, req.body || {})
    return res.status(201).json({ data: zone })
  } catch (error: any) {
    if (error?.code === '23505') return res.status(409).json({ message: 'This international zone code already exists' })
    const message = error?.message || 'Unable to create international zone'
    return res.status(message.includes('required') || message.includes('must use') ? 400 : 500).json({ message })
  }
}

export const updateInternationalZone = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid zone ID' })
    const zone = await saveInternationalZone(id, req.body || {})
    return res.json({ data: zone })
  } catch (error: any) {
    if (error?.code === '23505') return res.status(409).json({ message: 'This international zone code already exists' })
    const message = error?.message || 'Unable to update international zone'
    return res.status(message.includes('required') || message.includes('must use') ? 400 : 500).json({ message })
  }
}

export const deleteInternationalZone = async (req: Request, res: Response) => {
  const client = await pool.connect()
  try {
    await ensureTableAndDefaults()
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid zone ID' })
    await client.query('begin')
    await client.query(`update shipray_international_rate_cards set zone_id = null where zone_id = $1`, [id])
    const result = await client.query(`delete from shipray_international_zones where id = $1`, [id])
    await client.query('commit')
    if (!result.rowCount) return res.status(404).json({ message: 'International zone not found' })
    return res.json({ success: true })
  } catch (error: any) {
    await client.query('rollback')
    return res.status(500).json({ message: error?.message || 'Unable to delete international zone' })
  } finally {
    client.release()
  }
}

export const updateInternationalZoneRates = async (req: Request, res: Response) => {
  try {
    await ensureTableAndDefaults()
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid zone ID' })
    const body = req.body || {}
    const dutiesMode = String(body.dutiesMode || '').toUpperCase()
    if (!['DDU', 'DDP'].includes(dutiesMode)) throw new Error('Duties mode must be DDU or DDP')
    const courierName = String(body.courierName || '').trim()
    const result = await pool.query(
      `update shipray_international_rate_cards set
        currency = $1, base_weight_kg = $2, base_rate = $3,
        additional_rate_per_kg = $4, fuel_surcharge_percent = $5,
        handling_fee = $6, customs_clearance_fee = $7, insurance_percent = $8,
        tax_percent = $9, duties_mode = $10, is_active = $11, updated_at = now()
       where zone_id = $12 and ($13 = '' or lower(courier_name) = lower($13))`,
      [
        String(body.currency || 'INR').toUpperCase().slice(0, 3),
        toNumber(body.baseWeightKg, 'Base weight', 0.01, 1000),
        toNumber(body.baseRate, 'Base rate', 0.01),
        toNumber(body.additionalRatePerKg, 'Additional rate'),
        toNumber(body.fuelSurchargePercent, 'Fuel surcharge', 0, 100),
        toNumber(body.handlingFee, 'Handling fee'),
        toNumber(body.customsClearanceFee, 'Customs clearance fee'),
        toNumber(body.insurancePercent, 'Insurance', 0, 100),
        toNumber(body.taxPercent, 'Tax', 0, 100),
        dutiesMode,
        body.isActive !== false,
        id,
        courierName,
      ],
    )
    return res.json({ success: true, updated: result.rowCount })
  } catch (error: any) {
    const message = error?.message || 'Unable to update zone rates'
    return res.status(message.includes('must be') ? 400 : 500).json({ message })
  }
}

const internationalEdd: Record<string, string> = {
  'DHL Express': '3-6 business days',
  FedEx: '4-7 business days',
  UPS: '4-8 business days',
  Aramex: '5-9 business days',
  'ICL International': '5-10 business days',
  DilliKing: '6-12 business days',
}

export const calculateInternationalRateQuote = async (req: Request, res: Response) => {
  try {
    await Promise.all([
      ensureTableAndDefaults(),
      ensureInternationalServiceabilityTableAndSeeds(),
    ])
    const body = req.body || {}
    const country = requiredText(body.countryCode || body.country, 'Destination country', 120)
    const destinationPostalCode = String(
      body.destinationPostalCode ?? body.postalCode ?? body.pincode ?? '',
    ).trim()
    if (
      destinationPostalCode &&
      !/^[A-Z0-9][A-Z0-9 /-]{0,23}$/i.test(destinationPostalCode)
    ) {
      throw new Error('Destination postal code must use 1-24 letters, numbers, spaces, slash or hyphen')
    }
    const actualWeightKg = toNumber(body.actualWeightKg ?? body.weight, 'Actual weight', 0.01, 10000)
    const lengthCm = toNumber(body.lengthCm ?? body.length, 'Length', 0.01, 500)
    const widthCm = toNumber(body.widthCm ?? body.width ?? body.breadth, 'Width', 0.01, 500)
    const heightCm = toNumber(body.heightCm ?? body.height, 'Height', 0.01, 500)
    const pieces = Math.floor(toNumber(body.pieces ?? body.pieceCount ?? 1, 'Pieces', 1, 1000))
    const shipmentValue = toNumber(body.shipmentValue ?? body.orderAmount ?? 0, 'Shipment value', 0)
    const volumetricWeightKg = (lengthCm * widthCm * heightCm * pieces) / 5000
    const chargeableWeightKg = Math.max(actualWeightKg, volumetricWeightKg)

    const result = await pool.query(
      `select r.*, z.code as zone_code, z.name as zone_name
       from shipray_international_rate_cards r
       left join shipray_international_zones z on z.id = r.zone_id
       where r.is_active = true
         and (upper(r.country_code) = upper($1) or lower(r.country_name) = lower($1))
       order by r.courier_name`,
      [country],
    )

    const postalRules = await pool.query(
      `select courier_name, postal_pattern
       from shipray_international_serviceability
       where is_active = true and upper(country_code) = upper($1)
       order by courier_name, id`,
      [country],
    )
    const postalSelection = selectInternationalRatesForPostalCode(
      result.rows,
      postalRules.rows,
      destinationPostalCode,
    )
    const postalSensitiveCouriers = new Set(
      postalSelection.postalSensitiveCourierNames.map((name) => name.toLowerCase()),
    )

    const rawQuotes = postalSelection.rates.map((row: any) => {
      const rate = serialize(row)
      const baseWeightKg = Number(rate.baseWeightKg || 0.5)
      const excessWeightKg = Math.max(0, chargeableWeightKg - baseWeightKg)
      const billedAdditionalWeightKg = Math.ceil(excessWeightKg * 2) / 2
      const baseFreight = Number(rate.baseRate)
      const additionalFreight = billedAdditionalWeightKg * Number(rate.additionalRatePerKg)
      const freight = baseFreight + additionalFreight
      const fuelSurcharge = freight * (Number(rate.fuelSurchargePercent) / 100)
      const insurance = shipmentValue * (Number(rate.insurancePercent) / 100)
      const handlingFee = Number(rate.handlingFee)
      const customsClearanceFee = Number(rate.customsClearanceFee)
      const subtotal = freight + fuelSurcharge + handlingFee + customsClearanceFee + insurance
      const tax = subtotal * (Number(rate.taxPercent) / 100)
      const total = subtotal + tax
      const round = (value: number) => Math.round(value * 100) / 100

      return {
        id: rate.id,
        courierName: getInternationalCourierDisplayName(rate.courierName),
        serviceType: rate.serviceType,
        countryCode: rate.countryCode,
        countryName: rate.countryName,
        zoneId: rate.zoneId,
        zoneCode: rate.zoneCode,
        zoneName: rate.zoneName,
        currency: rate.currency,
        dutiesMode: rate.dutiesMode,
        estimatedDelivery: internationalEdd[rate.courierName] || '5-12 business days',
        destinationPostalCode: postalSelection.postalCode || null,
        rateScope: postalSensitiveCouriers.has(rate.courierName.toLowerCase())
          ? 'postal-code'
          : 'country',
        actualWeightKg: round(actualWeightKg),
        volumetricWeightKg: round(volumetricWeightKg),
        chargeableWeightKg: round(chargeableWeightKg),
        baseWeightKg,
        billedAdditionalWeightKg: round(billedAdditionalWeightKg),
        baseFreight: round(baseFreight),
        additionalFreight: round(additionalFreight),
        freight: round(freight),
        fuelSurcharge: round(fuelSurcharge),
        handlingFee: round(handlingFee),
        customsClearanceFee: round(customsClearanceFee),
        insurance: round(insurance),
        subtotal: round(subtotal),
        tax: round(tax),
        total: round(total),
      }
    })
    const quoteMap = new Map<string, any>()
    for (const quote of rawQuotes) {
      const key = `${quote.courierName.toLowerCase()}::${quote.serviceType.toLowerCase()}`
      const existing = quoteMap.get(key)
      if (!existing || quote.total < existing.total) quoteMap.set(key, quote)
    }
    const quotes = Array.from(quoteMap.values()).sort((a: any, b: any) => a.total - b.total)

    return res.json({
      data: quotes,
      meta: {
        country,
        pieces,
        actualWeightKg: Math.round(actualWeightKg * 100) / 100,
        volumetricWeightKg: Math.round(volumetricWeightKg * 100) / 100,
        chargeableWeightKg: Math.round(chargeableWeightKg * 100) / 100,
        volumetricDivisor: 5000,
        destinationPostalCode: postalSelection.postalCode,
        postalDependentCouriersHidden: postalSelection.hiddenCourierNames.join(', '),
      },
    })
  } catch (error: any) {
    const message = error?.message || 'Unable to calculate international rates'
    const validation = message.includes('required') || message.includes('must be') || message.includes('must use')
    return res.status(validation ? 400 : 500).json({ message })
  }
}
