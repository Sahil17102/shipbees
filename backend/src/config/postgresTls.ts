import fs from 'fs'
import path from 'path'

type PgSslConfig = false | { ca: string; rejectUnauthorized: true }

const tlsQueryParameters = new Set([
  'ssl',
  'sslmode',
  'sslcert',
  'sslkey',
  'sslrootcert',
  'sslrootcertmode',
])

export const isLoopbackPostgresUrl = (databaseUrl: string): boolean => {
  const hostname = new URL(databaseUrl).hostname.replace(/^\[(.*)\]$/, '$1')
  return /^(?:127(?:\.\d{1,3}){3}|::1|localhost)$/i.test(hostname)
}

/**
 * pg-connection-string SSL query parameters can override the explicit `ssl`
 * object passed to pg. Remove those parameters, then apply verified TLS
 * explicitly. In production, every non-loopback PostgreSQL target must use a
 * caller-supplied CA bundle and certificate/hostname verification.
 */
export const getPostgresConnectionConfig = (
  databaseUrl: string,
  environment = process.env.NODE_ENV || 'development',
  caPath = process.env.PGSSLROOTCERT || path.resolve(__dirname, '../../certs/render-pg-mozilla-ca-20261228.pem'),
): { connectionString: string; ssl: PgSslConfig } => {
  const parsed = new URL(databaseUrl)
  for (const key of [...parsed.searchParams.keys()]) {
    if (tlsQueryParameters.has(key.toLowerCase())) parsed.searchParams.delete(key)
  }

  const connectionString = parsed.toString()
  if (environment !== 'production' || isLoopbackPostgresUrl(databaseUrl)) {
    return { connectionString, ssl: false }
  }

  const trustedCaPath = String(caPath).trim()
  if (!trustedCaPath) throw new Error('A trusted PostgreSQL CA bundle is required in production')

  let ca: string
  try {
    ca = fs.readFileSync(path.resolve(trustedCaPath), 'utf8')
  } catch {
    throw new Error('The configured PostgreSQL CA bundle cannot be read')
  }
  if (!ca.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error('The configured PostgreSQL CA bundle is not a PEM certificate bundle')
  }

  return { connectionString, ssl: { ca, rejectUnauthorized: true } }
}
