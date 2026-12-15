import axios, { AxiosInstance } from 'axios'
import crypto from 'crypto'

export type CashfreeMode = 'sandbox' | 'production'

export class CashfreeConfigurationError extends Error {
  readonly code = 'CASHFREE_NOT_CONFIGURED'
  readonly statusCode = 503

  constructor(message: string) {
    super(message)
    this.name = 'CashfreeConfigurationError'
  }
}

let cashfreeApi: AxiosInstance | undefined

export function getCashfreeMode(): CashfreeMode {
  const mode = (process.env.CASHFREE_MODE || 'sandbox').trim().toLowerCase()
  if (mode !== 'sandbox' && mode !== 'production') {
    throw new CashfreeConfigurationError('CASHFREE_MODE must be sandbox or production.')
  }
  return mode
}

function getCredentials() {
  const clientId = process.env.CASHFREE_CLIENT_ID?.trim()
  const clientSecret = process.env.CASHFREE_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) {
    throw new CashfreeConfigurationError(
      'Cashfree credentials are not configured. Set CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET.',
    )
  }
  return { clientId, clientSecret }
}

export function isCashfreeConfigured() {
  try {
    getCredentials()
    return true
  } catch (error) {
    if (error instanceof CashfreeConfigurationError) return false
    throw error
  }
}

export function getCashfreeApiVersion() {
  return process.env.CASHFREE_API_VERSION?.trim() || '2025-01-01'
}

export function getCashfreeApi(): AxiosInstance {
  if (!cashfreeApi) {
    const { clientId, clientSecret } = getCredentials()
    const baseURL = getCashfreeMode() === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg'
    cashfreeApi = axios.create({
      baseURL,
      timeout: 30000,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-api-version': getCashfreeApiVersion(),
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
      },
    })
  }
  return cashfreeApi
}

export function getCashfreeClientMode() {
  return getCashfreeMode() === 'production' ? 'production' : 'sandbox'
}

export function verifyCashfreeWebhookSignature(rawBody: string | Buffer, signature?: string, timestamp?: string) {
  const secret = process.env.CASHFREE_CLIENT_SECRET?.trim()
  if (!secret || !signature || !timestamp) return false
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}${Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody}`)
    .digest('base64')
  const expectedBuffer = Buffer.from(expected)
  const receivedBuffer = Buffer.from(signature)
  return expectedBuffer.length === receivedBuffer.length && crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
}
