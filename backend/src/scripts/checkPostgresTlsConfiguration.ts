import assert from 'node:assert/strict'
import fs from 'node:fs'
import { getPostgresConnectionConfig, isLoopbackPostgresUrl } from '../config/postgresTls'

const caPath = process.env.PGSSLROOTCERT
assert.ok(caPath && fs.existsSync(caPath), 'PGSSLROOTCERT must point to the verified local CA bundle')

assert.equal(isLoopbackPostgresUrl('postgresql://user:pass@127.0.0.1:55432/db'), true)
assert.equal(isLoopbackPostgresUrl('postgresql://user:pass@[::1]:55432/db'), true)

const local = getPostgresConnectionConfig(
  'postgresql://user:pass@127.0.0.1:55432/db?sslmode=verify-full',
  'production',
  '',
)
assert.equal(local.ssl, false, 'isolated loopback tests must remain local-only')

assert.throws(
  () => getPostgresConnectionConfig('postgresql://user:pass@db.example.test/db', 'production', ''),
  /trusted PostgreSQL CA bundle/,
  'remote production PostgreSQL must refuse to connect without an explicit CA bundle',
)

const remote = getPostgresConnectionConfig(
  'postgresql://user:pass@db.example.test/db?sslmode=disable&sslrootcert=system&application_name=shipbees-test',
  'production',
  caPath,
)
assert.notEqual(remote.ssl, false)
assert.equal((remote.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized, true)
assert.ok((remote.ssl as { ca: string }).ca.includes('-----BEGIN CERTIFICATE-----'))
const parsed = new URL(remote.connectionString)
assert.equal(parsed.searchParams.has('sslmode'), false)
assert.equal(parsed.searchParams.has('sslrootcert'), false)
assert.equal(parsed.searchParams.get('application_name'), 'shipbees-test')

console.log('POSTGRES_TLS_CONFIGURATION=PASS (remote verify; explicit CA; TLS URL overrides removed; loopback test isolated)')
