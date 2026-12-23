import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'

const url = String(process.env.MANUAL_BOOKING_TEST_DATABASE_URL || '').trim()
if (!url) throw new Error('MANUAL_BOOKING_TEST_DATABASE_URL is required; no database was contacted')

const parsed = new URL(url)
const databaseName = parsed.pathname.replace(/^\//, '').toLowerCase()
const safeHost = ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname.toLowerCase())
if (!safeHost || !databaseName.includes('shipbees_manual_test')) {
  throw new Error('Refusing database test: use a local disposable database whose name contains shipbees_manual_test')
}
if (url === String(process.env.DATABASE_URL || '').trim()) {
  throw new Error('Refusing database test: test and application DATABASE_URL values must differ')
}

const schema = `manual_booking_test_${randomUUID().replace(/-/g, '')}`
const rollbackSchema = `manual_booking_rollback_${randomUUID().replace(/-/g, '')}`
const migrationPath = resolve(process.cwd(), 'migrations/features/20261222_001_manual_international_booking.sql')
const rollbackPath = resolve(process.cwd(), 'migrations/rollback/20261222_001_manual_international_booking.rollback.sql')

const open = async () => {
  const client = new Client({ connectionString: url })
  await client.connect()
  await client.query(`set search_path to ${schema}, public`)
  return client
}

const run = async () => {
  const main = await open()
  try {
  await main.query(`create schema ${schema}`)
  await main.query(`set search_path to ${schema}, public`)
  await main.query(`
    create table users(id uuid primary key);
    create table wallet_transactions(id uuid primary key);
    create table wallets(id uuid primary key, user_id uuid not null, balance numeric(14,2) not null check (balance >= 0));
    create table b2c_orders(id uuid primary key, awb_number text);
    create table b2b_orders(id uuid primary key, awb_number text);
  `)
  const userA = randomUUID(); const userB = randomUUID()
  const orderA = randomUUID(); const orderB = randomUUID(); const orderC = randomUUID()
  await main.query('insert into users(id) values ($1),($2)', [userA, userB])
  await main.query('insert into b2c_orders(id) values ($1),($2)', [orderA, orderC])
  await main.query('insert into b2b_orders(id) values ($1)', [orderB])
  await main.query('begin')
  try {
    await main.query(await readFile(migrationPath, 'utf8'))
    await main.query('commit')
  } catch (error) {
    await main.query('rollback')
    throw error
  }

  const c1 = await open(); const c2 = await open()
  try {
    const concurrent = await Promise.allSettled([
      c1.query('update b2c_orders set awb_number = $1 where id = $2', ['SAME-AWB-10001', orderA]),
      c2.query('update b2b_orders set awb_number = $1 where id = $2', ['sameawb10001', orderB]),
    ])
    assert.equal(concurrent.filter((item) => item.status === 'fulfilled').length, 1, 'cross-table AWB race must have one winner')
    assert.equal(concurrent.filter((item) => item.status === 'rejected').length, 1, 'cross-table AWB race must reject one writer')
  } finally { await c1.end(); await c2.end() }

  const bookingId = randomUUID()
  await main.query("insert into shipbees_manual_international_bookings(id, order_id, seller_id, shipment_snapshot_hash) values ($1,$2,$3,repeat('a',64))", [bookingId, orderC, userA])
  await main.query(`insert into shipbees_external_international_awbs(booking_id,provider,service,awb,normalized_awb,label_key,attached_by)
    values ($1,'fedex','International Priority','MANUAL-20001','MANUAL20001','private/test.pdf',$2)`, [bookingId, userA])
  await assert.rejects(
    () => main.query("update shipbees_manual_international_bookings set status='financial_approved', financial_approved_by=$1 where id=$2", [userA, bookingId]),
    /Four-eyes approval required/,
  )
  await main.query("update shipbees_manual_international_bookings set status='financial_approved', financial_approved_by=$1 where id=$2", [userB, bookingId])

  const walletId = randomUUID()
  await main.query('insert into wallets(id,user_id,balance) values ($1,$2,100)', [walletId, userA])
  const debit = async (client: Client, amount: number) => {
    await client.query('begin')
    try {
      const result = await client.query<{ balance: string }>('select balance from wallets where id=$1 for update', [walletId])
      if (Number(result.rows[0].balance) < amount) { await client.query('rollback'); return false }
      await client.query('update wallets set balance=balance-$1 where id=$2', [amount, walletId])
      await client.query('commit')
      return true
    } catch (error) { await client.query('rollback'); throw error }
  }
  const walletClient1 = await open(); const walletClient2 = await open()
  try {
    const debits = await Promise.all([debit(walletClient1, 80), debit(walletClient2, 80)])
    assert.equal(debits.filter(Boolean).length, 1, 'row locking and balance floor must permit only one debit')
    const balance = await main.query<{ balance: string }>('select balance from wallets where id=$1', [walletId])
    assert.equal(Number(balance.rows[0].balance), 20)
  } finally { await walletClient1.end(); await walletClient2.end() }

  const walletTx1 = randomUUID(); const walletTx2 = randomUUID()
  await main.query('insert into wallet_transactions(id) values ($1),($2)', [walletTx1, walletTx2])
  const reconciliationClients = [await open(), await open()]
  try {
    const inserts = await Promise.allSettled([
      reconciliationClients[0].query(`insert into shipbees_manual_international_wallet_reconciliations(booking_id,wallet_transaction_id,idempotency_key,amount,approved_by) values ($1,$2,'persistent-key-001',80,$3)`, [bookingId, walletTx1, userB]),
      reconciliationClients[1].query(`insert into shipbees_manual_international_wallet_reconciliations(booking_id,wallet_transaction_id,idempotency_key,amount,approved_by) values ($1,$2,'persistent-key-001',80,$3)`, [bookingId, walletTx2, userB]),
    ])
    assert.equal(inserts.filter((item) => item.status === 'fulfilled').length, 1, 'persistent reconciliation constraints must accept exactly one insert')
  } finally { await Promise.all(reconciliationClients.map((client) => client.end())) }

  const auditId = randomUUID()
  await main.query(`insert into shipbees_manual_international_audit_logs(id,booking_id,actor_type,action) values ($1,$2,'system','test')`, [auditId, bookingId])
  await assert.rejects(() => main.query('delete from shipbees_manual_international_audit_logs where id=$1', [auditId]), /append-only/)

  const rollbackSql = await readFile(rollbackPath, 'utf8')
  await assert.rejects(() => main.query(rollbackSql), /Refusing destructive schema rollback/)
  await main.query('rollback')

  await main.query(`create schema ${rollbackSchema}`)
  await main.query(`set search_path to ${rollbackSchema}, public`)
  await main.query(`
    create table users(id uuid primary key);
    create table wallet_transactions(id uuid primary key);
    create table b2c_orders(id uuid primary key, awb_number text);
    create table b2b_orders(id uuid primary key, awb_number text);
  `)
  await main.query(await readFile(migrationPath, 'utf8'))
  await main.query(rollbackSql)
  const rollbackState = await main.query<{ feature_table: string | null; registry_table: string | null }>(`
    select
      to_regclass('shipbees_manual_international_bookings')::text feature_table,
      to_regclass('shipbees_awb_registry')::text registry_table
  `)
  assert.equal(rollbackState.rows[0].feature_table, null, 'empty feature schema must roll back')
  assert.equal(rollbackState.rows[0].registry_table, 'shipbees_awb_registry', 'AWB registry must survive schema rollback')
  await main.query(`set search_path to ${schema}, public`)

  console.log('Manual international database checks passed: cross-table AWB concurrency, wallet row locking/floor, persistent idempotency, four-eyes, append-only audit protections, rollback refusal and empty-schema rollback.')
  } finally {
    await main.query('rollback').catch(() => undefined)
    await main.query(`drop schema if exists ${rollbackSchema} cascade`).catch(() => undefined)
    await main.query(`drop schema if exists ${schema} cascade`).catch(() => undefined)
    await main.end()
  }
}

void run()
