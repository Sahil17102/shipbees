import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'

const databaseUrl = process.env.DATABASE_URL || ''
const parsedUrl = new URL(databaseUrl)
assert.equal(parsedUrl.hostname, '127.0.0.1', 'database test must use the isolated local cluster')
assert.equal(parsedUrl.port, '55432', 'database test must use the isolated local cluster port')
assert.equal(parsedUrl.pathname, '/shipbees_icl_safeguards_test', 'database name must be the dedicated ShipBees test database')
assert.equal(process.env.NODE_ENV, 'test', 'database test must not load a production environment')

const client = new Client({ connectionString: databaseUrl, ssl: false })
const migrationPath = path.resolve(__dirname, '../../migrations/features/20261226_001_icl_single_booking_authorization.sql')
const migrationSql = fs.readFileSync(migrationPath, 'utf8')
const singleAdminMigrationPath = path.resolve(__dirname, '../../migrations/features/20261227_002_icl_single_admin_approval.sql')
const singleAdminMigrationSql = fs.readFileSync(singleAdminMigrationPath, 'utf8')
let backendPool: { end: () => Promise<void> } | undefined
const userA = '00000000-0000-4000-8000-000000000001'
const adminA = '00000000-0000-4000-8000-000000000002'
const orderId = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const createFixtureTables = async () => {
  // This script has already hard-asserted the dedicated loopback test database above.
  // Reset only its fixture tables so the check is repeatable after an interrupted run.
  await client.query('DROP TABLE IF EXISTS shipbees_icl_booking_authorizations, wallet_transactions, wallets, b2c_orders, users CASCADE')
  await client.query(`
    CREATE TABLE users (id uuid PRIMARY KEY);
    CREATE TABLE b2c_orders (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), order_number varchar(50) NOT NULL,
      order_status varchar(30) NOT NULL, shipment_scope varchar(20) NOT NULL, international_details jsonb,
      invoice_number varchar(100), invoice_date varchar(50), invoice_amount numeric, order_amount numeric NOT NULL,
      order_type varchar(20) NOT NULL, products jsonb NOT NULL, weight numeric NOT NULL, length numeric NOT NULL,
      breadth numeric NOT NULL, height numeric NOT NULL, pickup_details jsonb, buyer_name varchar(255) NOT NULL,
      buyer_phone varchar(20) NOT NULL, buyer_email varchar(255), address_line_1 varchar(255), address_line_2 varchar(255),
      city varchar(100) NOT NULL, state varchar(100) NOT NULL, country varchar(100), pincode varchar(20) NOT NULL,
      awb_number varchar(100), updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE wallets (
      id uuid PRIMARY KEY, "userId" uuid NOT NULL UNIQUE REFERENCES users(id), balance numeric(14,2) NOT NULL,
      currency varchar(3), "createdAt" timestamptz, "updatedAt" timestamptz
    );
    CREATE TABLE wallet_transactions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet_id uuid NOT NULL REFERENCES wallets(id),
      amount numeric(12,2) NOT NULL, currency varchar(3), type varchar(10) NOT NULL,
      ref varchar(64), reason varchar(128), meta jsonb, created_at timestamptz DEFAULT now()
    );
  `)
  await client.query(migrationSql)
  await client.query(singleAdminMigrationSql)
}

const seedOrder = async (id: string) => {
  await client.query(`INSERT INTO b2c_orders (
    id,user_id,order_number,order_status,shipment_scope,international_details,invoice_number,invoice_date,
    invoice_amount,order_amount,order_type,products,weight,length,breadth,height,buyer_name,buyer_phone,
    city,state,country,pincode
  ) VALUES ($1,$2,$3,'draft','international',$4::jsonb,'INV-TEST-1','2026-12-26',5000,5000,'prepaid',
    '[{"name":"test product","qty":1}]'::jsonb,0.5,10,10,10,'Test Buyer','0000000000','Test City','Test State','US','10001')`,
  [id, userA, `ORD-TEST-${id.slice(-4)}`, JSON.stringify({ businessType: 'C2C', formDetails: { exportReason: 'gift' } })])
}

const authorize = async (id: string, reference: string, charge: number) => {
  const { createIclBookingAuthorization, getIclAuthorizationOrder } = await import('../models/services/iclBookingAuthorization.service')
  const { pool } = await import('../models/client')
  backendPool = pool
  const created = await createIclBookingAuthorization({ orderId: id, sellerId: userA, adminId: adminA, customerReference: reference, chargeCap: charge, mappingConfirmed: true, confirmedChargeCap: charge })
  assert.equal(created.status, 'approved', 'one authorized admin should create the approved single-use authorization')
  assert.equal(created.mappingConfirmed, true, 'single admin must confirm the mapping at approval')
  const authorizationRow = await client.query('SELECT first_approver_id, second_approver_id, mapping_confirmed FROM shipbees_icl_booking_authorizations WHERE id=$1', [created.id])
  assert.equal(authorizationRow.rows[0].first_approver_id, adminA)
  assert.equal(authorizationRow.rows[0].second_approver_id, null, 'single-admin approval must not require or fabricate a second approver')
  assert.equal(authorizationRow.rows[0].mapping_confirmed, true)
  const order = await getIclAuthorizationOrder(id, userA)
  assert.ok(order)
  return { authorizationId: created.id, order }
}

const run = async () => {
  await client.connect()
  const identity = await client.query('SELECT current_database() AS db, inet_server_addr()::text AS host, inet_server_port() AS port')
  assert.equal(identity.rows[0].db, 'shipbees_icl_safeguards_test')
  assert.equal(String(identity.rows[0].host).split('/')[0], '127.0.0.1')
  assert.equal(Number(identity.rows[0].port), 55432)

  await createFixtureTables()
  const migrated = await client.query("SELECT to_regclass('public.shipbees_icl_booking_authorizations') AS table_name")
  assert.equal(migrated.rows[0].table_name, 'shipbees_icl_booking_authorizations', 'feature migration must create its table')

  await client.query('INSERT INTO users (id) VALUES ($1),($2)', [userA, adminA])
  await client.query('INSERT INTO wallets (id,"userId",balance,currency) VALUES ($1,$2,10000.00,\'INR\')', ['20000000-0000-4000-8000-000000000001', userA])
  await seedOrder(orderId(1))

  const { createIclBookingAuthorization } = await import('../models/services/iclBookingAuthorization.service')
  await assert.rejects(
    createIclBookingAuthorization({ orderId: orderId(1), sellerId: userA, adminId: adminA, customerReference: 'ICL-MAP-REQUIRED-001', chargeCap: 4000, mappingConfirmed: false, confirmedChargeCap: 4000 }),
    /confirm the ICL mapping/,
    'approval must fail when mapping confirmation is absent',
  )
  await assert.rejects(
    createIclBookingAuthorization({ orderId: orderId(1), sellerId: userA, adminId: adminA, customerReference: 'ICL-CAP-MISMATCH-001', chargeCap: 4000, mappingConfirmed: true, confirmedChargeCap: 3999 }),
    /exact INR charge cap/,
    'approval must fail when the confirmed cap differs',
  )

  const first = await authorize(orderId(1), 'ICL-CONCURRENCY-TEST-001', 4000)
  const { claimAndReserveIclBooking, settleIclBookingAuthorization } = await import('../models/services/iclBookingAuthorization.service')
  const results = await Promise.allSettled([
    claimAndReserveIclBooking({ authorizationId: first.authorizationId, order: first.order!, sellerId: userA, amount: 4000 }),
    claimAndReserveIclBooking({ authorizationId: first.authorizationId, order: first.order!, sellerId: userA, amount: 4000 }),
  ])
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1, 'concurrent requests must produce exactly one authorization claim')
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1, 'the duplicate concurrent request must be rejected')
  let state = await client.query('SELECT balance FROM wallets WHERE "userId"=$1', [userA])
  assert.equal(Number(state.rows[0].balance), 6000, 'one reservation must reduce the balance once')
  state = await client.query("SELECT count(*)::int AS count FROM wallet_transactions WHERE ref='ICL-CONCURRENCY-TEST-001'")
  assert.equal(state.rows[0].count, 1, 'concurrent claim must write one reservation transaction')

  assert.equal(await settleIclBookingAuthorization(first.authorizationId, 'succeeded', { responseCode: 'RT01' }), true)
  assert.equal(await settleIclBookingAuthorization(first.authorizationId, 'succeeded', { responseCode: 'RT01' }), false, 'successful settlement must be idempotent')
  state = await client.query('SELECT balance FROM wallets WHERE "userId"=$1', [userA])
  assert.equal(Number(state.rows[0].balance), 6000, 'successful settlement must retain the single reservation')

  await seedOrder(orderId(2))
  const rejected = await authorize(orderId(2), 'ICL-CONCURRENCY-TEST-002', 3000)
  await claimAndReserveIclBooking({ authorizationId: rejected.authorizationId, order: rejected.order!, sellerId: userA, amount: 3000 })
  assert.equal(await settleIclBookingAuthorization(rejected.authorizationId, 'rejected', { errorCode: 'test', rejectionReason: 'isolated test rejection' }), true)
  assert.equal(await settleIclBookingAuthorization(rejected.authorizationId, 'rejected', { errorCode: 'test' }), false, 'rejection release must be idempotent')
  state = await client.query('SELECT balance FROM wallets WHERE "userId"=$1', [userA])
  assert.equal(Number(state.rows[0].balance), 6000, 'rejected booking must release the reservation exactly once')
  state = await client.query("SELECT count(*)::int AS count FROM wallet_transactions WHERE ref='ICL-CONCURRENCY-TEST-002'")
  assert.equal(state.rows[0].count, 2, 'rejected booking must have one reserve and one release transaction')

  await seedOrder(orderId(3))
  const uncertain = await authorize(orderId(3), 'ICL-CONCURRENCY-TEST-003', 1000)
  await claimAndReserveIclBooking({ authorizationId: uncertain.authorizationId, order: uncertain.order!, sellerId: userA, amount: 1000 })
  assert.equal(await settleIclBookingAuthorization(uncertain.authorizationId, 'uncertain', undefined, 'isolated timeout simulation'), true)
  assert.equal(await settleIclBookingAuthorization(uncertain.authorizationId, 'uncertain'), false, 'uncertain state must not be auto-settled')
  state = await client.query('SELECT balance FROM wallets WHERE "userId"=$1', [userA])
  assert.equal(Number(state.rows[0].balance), 5000, 'uncertain outcome must keep funds reserved')

  await client.query('DROP TABLE shipbees_icl_booking_authorizations')
  const rolledBack = await client.query("SELECT to_regclass('public.shipbees_icl_booking_authorizations') AS table_name")
  assert.equal(rolledBack.rows[0].table_name, null, 'isolated rollback must remove only the feature table')
  await client.query(migrationSql)
  await client.query(singleAdminMigrationSql)
  const reapplied = await client.query("SELECT to_regclass('public.shipbees_icl_booking_authorizations') AS table_name")
  assert.equal(reapplied.rows[0].table_name, 'shipbees_icl_booking_authorizations', 'feature migration must apply cleanly after rollback')
  console.log('Isolated PostgreSQL ICL migration, rollback, concurrent claims, single wallet reservation, duplicate request rejection, idempotent settlement, rejection release, and uncertain hold checks passed.')
}

run().catch((error) => {
  console.error('Isolated ICL PostgreSQL check failed:', error?.message || error)
  process.exitCode = 1
}).finally(async () => {
  await client.end().catch(() => undefined)
  await backendPool?.end().catch(() => undefined)
})
