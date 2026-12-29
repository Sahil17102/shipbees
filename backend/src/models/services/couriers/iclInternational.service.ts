import axios, { AxiosError } from 'axios'
import { eq } from 'drizzle-orm'
import { db } from '../../client'
import { courier_credentials } from '../../schema/courierCredentials'
import { decryptSecret } from '../../../utils/secretEncryption'
import { validateIclAwbPayload } from '../../../utils/iclPayload'
import {
  assertApprovedIclApiBase,
  getIclEnvironmentConfig,
  ICL_AWB_PATH,
  type IclDocumentedResponseBody,
  type IclEnvironment,
  hasIclAwbForCustomerReference,
  parseIclBookingResponse,
} from '../../../utils/iclContract'
import { makeIclProviderSummary } from '../../../utils/iclBookingSafety'

type IclCredentials = { apiBase: string; userId: string; password: string; customerCode: string }
export class IclBookingRequestError extends Error {
  constructor(message: string, readonly outcome: 'rejected' | 'uncertain', readonly providerSummary?: Record<string, unknown>) {
    super(message)
    this.name = 'IclBookingRequestError'
  }
}
const safeDecrypt = (value: string) => {
  if (!value) return ''
  try { return decryptSecret(value) } catch { return value }
}

const getCredentials = async (environment: IclEnvironment): Promise<IclCredentials> => {
  const config = getIclEnvironmentConfig(environment)
  const [row] = await db.select({
    userId: courier_credentials.username,
    customerCode: courier_credentials.clientId,
    password: courier_credentials.password,
  }).from(courier_credentials).where(eq(courier_credentials.provider, config.provider)).limit(1)

  const prefix = config.envPrefix
  const apiBase = assertApprovedIclApiBase(environment, process.env[`${prefix}_API_BASE`] || config.apiBase)
  const userId = String(row?.userId || process.env[`${prefix}_USER_ID`] || '').trim()
  const customerCode = String(row?.customerCode || process.env[`${prefix}_CUSTOMER_CODE`] || '').trim()
  const password = row?.password ? safeDecrypt(row.password) : String(process.env[`${prefix}_PASSWORD`] || '').trim()
  if (!userId || !password || !customerCode) throw new Error(`ICL ${environment} User ID, password and customer code are not configured`)
  return { apiBase, userId, password, customerCode }
}

const providerMessage = (data: IclDocumentedResponseBody, fallback: string) => {
  const response = data?.Response
  const errors = Array.isArray(response?.Error)
    ? response.Error.map((item) => String(item?.Description || '').trim()).filter(Boolean)
    : []
  return errors.join('; ') || response?.APIError || response?.APIStatus || fallback
}

const requestError = (error: unknown, fallback: string) => {
  const axiosError = error as AxiosError<IclDocumentedResponseBody>
  return axiosError.response?.data
    ? providerMessage(axiosError.response.data, axiosError.message || fallback)
    : axiosError.message || fallback
}

const looksLikeProviderProcessingError = (message: unknown) =>
  /processing error|object reference not set|internal server error/i.test(String(message || ''))

export class IclInternationalService {
  constructor(private readonly environment: IclEnvironment = 'production') {}

  async assertConfigured() {
    if (this.environment === 'uat') throw new Error('ICL UAT booking is disabled in application workflows.')
    await getCredentials(this.environment)
  }

  private async postAwb(payload: Record<string, any>) {
    const credentials = await getCredentials(this.environment)
    try {
      const response = await axios.post<IclDocumentedResponseBody>(`${credentials.apiBase}${ICL_AWB_PATH}`, {
        ...payload,
        UserId: credentials.userId,
        Password: credentials.password,
        CustomerCode: credentials.customerCode,
      }, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 60000,
        maxBodyLength: 25 * 1024 * 1024,
      })
      return response.data
    } catch (error) {
      const axiosError = error as AxiosError<IclDocumentedResponseBody>
      const data = axiosError.response?.data
      if (data?.Response) {
        const summary = makeIclProviderSummary(data)
        if (hasIclAwbForCustomerReference(data, payload.CustomerRefNo)) return data
        const message = requestError(error, 'ICL International request failed')
        const outcome = (axiosError.response?.status && axiosError.response.status >= 500)
          || summary.awbNumber
          || looksLikeProviderProcessingError(message)
          ? 'uncertain'
          : 'rejected'
        throw new IclBookingRequestError(message, outcome, summary)
      }
      throw new IclBookingRequestError(requestError(error, 'ICL International request failed'), 'uncertain')
    }
  }

  /** The supplied contract documents only a booking endpoint; a safe connection probe does not exist. */
  async testConnection() {
    throw new Error('ICL connection test is disabled: the original contract contains no non-booking validation endpoint. No provider request was made.')
  }

  async createAwb(payload: Record<string, any>) {
    if (this.environment === 'uat') {
      throw new Error('ICL UAT booking is disabled in application workflows. Use the mock contract test unless an explicit UAT booking is separately approved.')
    }
    validateIclAwbPayload(payload)
    const { UserId: _userId, Password: _password, CustomerCode: _customerCode, ...booking } = payload
    const data = await this.postAwb(booking)
    const parsed = parseIclBookingResponse(data)
    const summary = makeIclProviderSummary(data)
    if (hasIclAwbForCustomerReference(data, payload.CustomerRefNo)) {
      // Some ICL responses contain TD01/Fail plus a processing error even
      // though the response also carries an AWB for this exact reference.
      // Persist the AWB; treating it as rejected would refund funds and allow
      // the seller to create a duplicate shipment.
      return data
    }
    if (parsed.duplicateReference) {
      throw new IclBookingRequestError('ICL reports that this customer reference already exists; reconcile it with ICL before any retry.', 'uncertain', summary)
    }
    if (!parsed.ok) {
      const message = providerMessage(data, 'ICL AWB creation failed')
      const outcome = summary.awbNumber || looksLikeProviderProcessingError(message) ? 'uncertain' : 'rejected'
      throw new IclBookingRequestError(message, outcome, summary)
    }
    return data
  }
}
