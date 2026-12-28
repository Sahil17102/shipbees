import { Client } from 'pg'
import { getPostgresConnectionConfig } from '../config/postgresTls'

const databaseUrl = String(process.env.DATABASE_URL || '').trim()

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for schema verification')
}

const client = new Client(getPostgresConnectionConfig(databaseUrl))

const verifySchema = async () => {
  await client.connect()

  try {
    const result = await client.query<{ users: string | null }>(
      `SELECT to_regclass('public.users')::text AS users`,
    )

    if (result.rows[0]?.users !== 'users') {
      throw new Error('Database schema verification failed: users table is missing')
    }

    console.log('Database schema verification passed')
  } finally {
    await client.end()
  }
}

verifySchema().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
