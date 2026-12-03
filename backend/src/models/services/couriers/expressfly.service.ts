import axios, { AxiosError } from 'axios'
import { eq } from 'drizzle-orm'
import { db } from '../../client'
import { courier_credentials } from '../../schema/courierCredentials'

export const EXPRESSFLY_PROVIDER = 'expressfly' as const
export const EXPRESSFLY_COURIER_ID = 9301

type ExpressFlyConfig = {
  apiBase: string
  username: string
  password: string
}

type TokenEntry = { token: string; expiresAt: number }
const tokenCache = new Map<string, TokenEntry>()

const trim = (value: unknown) => String(value ?? '').trim()
const firstText = (...values: unknown[]) => values.map(trim).find(Boolean) || ''

const readConfig = async (): Promise<ExpressFlyConfig> => {
  const [row] = await db
    .select({
      apiBase: courier_credentials.apiBase,
      username: courier_credentials.username,
      password: courier_credentials.password,
    })
    .from(courier_credentials)
    .where(eq(courier_credentials.provider, EXPRESSFLY_PROVIDER))
    .limit(1)

  const apiBase = trim(row?.apiBase || process.env.EXPRESSFLY_API_BASE || 'https://tech.expressfly.in/api')
  const username = trim(row?.username || process.env.EXPRESSFLY_USERNAME)
  const password = trim(row?.password || process.env.EXPRESSFLY_PASSWORD)
  if (!apiBase || !username || !password) {
    throw new Error('ExpressFly API base URL, username, and password are required')
  }

  let parsed: URL
  try {
    parsed = new URL(apiBase)
  } catch {
    throw new Error('ExpressFly API base URL must be a valid URL')
  }
  if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
    throw new Error('ExpressFly API base URL must use HTTPS in production')
  }

  return { apiBase: apiBase.replace(/\/+$/, ''), username, password }
}

const providerError = (operation: string, error: unknown): Error => {
  const axiosError = error as AxiosError<any>
  const body = axiosError.response?.data
  const message = firstText(
    body?.message,
    body?.error,
    Array.isArray(body?.errors) ? body.errors.map((item: any) => item?.message || item).join(', ') : '',
    typeof body === 'string' ? body : '',
    axiosError.message,
    'request failed',
  )
  const enriched = new Error(
    `ExpressFly ${operation} failed${axiosError.response?.status ? ` (${axiosError.response.status})` : ''}: ${message}`,
  )
  ;(enriched as any).statusCode = axiosError.response?.status || 502
  ;(enriched as any).providerBody = body ?? null
  return enriched
}

export const expressFlyGetToken = async (forceRefresh = false) => {
  const config = await readConfig()
  const cacheKey = `${config.apiBase}|${config.username}`
  const cached = tokenCache.get(cacheKey)
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) return cached

  try {
    const { data } = await axios.post(
      `${config.apiBase}/unicommerce/authToken`,
      { username: config.username, password: config.password },
      { headers: { 'Content-Type': 'application/json' }, timeout: 30_000 },
    )
    const token = firstText(data?.token, data?.data?.token)
    if (!token) throw new Error('ExpressFly did not return an access token')
    const entry = { token, expiresAt: Date.now() + 23 * 60 * 60 * 1000 }
    tokenCache.set(cacheKey, entry)
    return entry
  } catch (error) {
    throw providerError('authentication', error)
  }
}

const request = async <T = any>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  data?: Record<string, any>,
  params?: Record<string, any>,
) => {
  const config = await readConfig()
  const send = async (forceRefresh = false) => {
    const token = await expressFlyGetToken(forceRefresh)
    return axios.request<T>({
      method,
      url: `${config.apiBase}${path}`,
      data,
      params,
      headers: { 'Content-Type': 'application/json', Authorization: token.token },
      timeout: 60_000,
    })
  }

  try {
    return (await send()).data
  } catch (error) {
    if ((error as AxiosError).response?.status === 401) {
      try {
        return (await send(true)).data
      } catch (retryError) {
        throw providerError(path, retryError)
      }
    }
    throw providerError(path, error)
  }
}

const toWeightKg = (value: unknown) => {
  const weight = Number(value || 0)
  if (!Number.isFinite(weight) || weight <= 0) return 0.5
  return Number((weight > 50 ? weight / 1000 : weight).toFixed(3))
}

const productTotal = (params: any) => {
  const items = Array.isArray(params.order_items) ? params.order_items : []
  const total = items.reduce(
    (sum: number, item: any) =>
      sum + Math.max(1, Number(item?.qty ?? item?.quantity ?? 1) || 1) * Math.max(0, Number(item?.price || 0)),
    0,
  )
  return Math.max(1, Number(params.order_amount || total || 1))
}

const warehouseName = (params: any) => {
  const suffix = trim(params.pickup_location_id).replace(/[^a-z0-9]/gi, '').slice(-10)
  return `ShipBees ${suffix || trim(params.pickup?.pincode)}`.slice(0, 60)
}

export const expressFlyEnsureWarehouse = async (params: any) => {
  const desiredName = warehouseName(params)
  const list: any = await request('GET', '/admin/users/warehouse/list', undefined, { page: 1, limit: 100 })
  const warehouses = Array.isArray(list?.data) ? list.data : Array.isArray(list?.data?.warehouses) ? list.data.warehouses : []
  const existing = warehouses.find(
    (row: any) => trim(row?.warehouse_name).toLowerCase() === desiredName.toLowerCase(),
  )
  if (existing?._id) return existing

  const pickup = params.pickup || {}
  const created: any = await request('POST', '/admin/users/warehouse/create', {
    warehouse_name: desiredName,
    contact_person_name: firstText(pickup.name, pickup.contact_person_name, 'ShipBees Shipper'),
    contact_no: trim(pickup.phone).replace(/\D/g, '').slice(-10),
    pincode: trim(pickup.pincode),
    address_line1: firstText(pickup.address, pickup.address_line_1),
    address_line2: firstText(pickup.address_2, pickup.address_line_2),
    city: trim(pickup.city),
    state: trim(pickup.state),
  })
  const result = created?.data || created
  if (!result?._id) throw new Error('ExpressFly warehouse creation did not return a warehouse ID')
  return result
}

export const buildExpressFlyOrderPayload = (params: any, pickupAddressId: string) => {
  const items = Array.isArray(params.order_items) && params.order_items.length ? params.order_items : [{}]
  const orderValue = productTotal(params)
  const weight = toWeightKg(params.package_weight ?? params.weight)
  const quantity = items.reduce(
    (sum: number, item: any) => sum + Math.max(1, Number(item?.qty ?? item?.quantity ?? 1) || 1),
    0,
  )
  return {
    name: trim(params.consignee?.name),
    mobile_no: trim(params.consignee?.phone).replace(/\D/g, '').slice(-10),
    alternate_mobile_no: null,
    email_id: trim(params.consignee?.email),
    shipment_type: params.isReverse ? 1 : 0,
    receiver_address: firstText(params.consignee?.address, params.consignee?.address_line_1),
    receiver_pincode: trim(params.consignee?.pincode),
    receiver_city: trim(params.consignee?.city),
    receiver_state: trim(params.consignee?.state),
    receiver_landmark: firstText(params.consignee?.landmark, params.consignee?.locality) || null,
    order_no: trim(params.order_number),
    order_type: String(params.payment_type).toLowerCase() === 'cod' ? 1 : 0,
    product_quantity: quantity,
    cod_amount: String(params.payment_type).toLowerCase() === 'cod'
      ? Number(params.cod_amount ?? params.order_amount ?? orderValue)
      : 0,
    product_discount: Number(params.discount || 0),
    order_total_tax_amount: 0,
    order_total_shipping_amount: Number(params.shipping_charges || 0),
    order_value: orderValue,
    physical_weight: weight,
    product_length: Math.max(1, Number(params.package_length ?? params.length ?? 1)),
    product_width: Math.max(1, Number(params.package_breadth ?? params.breadth ?? 1)),
    product_height: Math.max(1, Number(params.package_height ?? params.height ?? 1)),
    dead_weight: weight,
    chargeable_weight: weight,
    hsn_number: firstText(items[0]?.hsn, items[0]?.hsnCode),
    eway_bill_number: firstText(params.ewaybill_number, params.ewbn, params.ewb) || null,
    productdetatis: items.map((item: any) => ({
      product_sku: firstText(item?.sku, params.order_number),
      product_name: firstText(item?.name, 'Shipment Item'),
      product_quantity: Math.max(1, Number(item?.qty ?? item?.quantity ?? 1) || 1),
      product_value: Math.max(0, Number(item?.price || orderValue)),
      actual_value: Math.max(0, Number(item?.price || orderValue)),
      gst_tax: Math.max(0, Number(item?.tax_rate ?? item?.tax ?? 0)),
    })),
    pickup_address_id: pickupAddressId,
  }
}

const resolveOrderId = async (response: any, orderNumber: string) => {
  const direct = firstText(
    response?.data?._id,
    response?.data?.order_id,
    response?.data?.order_info?.order_id,
    response?._id,
    response?.order_id,
  )
  if (direct) return direct
  const list: any = await request('GET', '/orders', undefined, {
    offset: 0,
    limit: 20,
    sortBy: 'createdAt',
    sortMode: 'desc',
    order_status: 'all',
    shipment_type: false,
    search: orderNumber,
  })
  const orders = Array.isArray(list?.data?.orders) ? list.data.orders : []
  return firstText(
    orders.find((row: any) => trim(row?.order_info?.order_no) === orderNumber)?.order_info?.order_id,
    orders[0]?.order_info?.order_id,
  )
}

export const expressFlyCreateOrder = async (params: any) => {
  const warehouse = await expressFlyEnsureWarehouse(params)
  const payload = buildExpressFlyOrderPayload(params, warehouse._id)
  const response: any = await request('POST', '/orders', payload)
  const orderId = await resolveOrderId(response, payload.order_no)
  if (!orderId) throw new Error('ExpressFly order creation did not return an order ID')
  return { orderId, warehouse, payload, response }
}

export const expressFlyGetRates = async (orderId: string) => {
  const response: any = await request('GET', `/orders/get-rates/${encodeURIComponent(orderId)}`)
  const rates = Array.isArray(response?.data?.rates) ? response.data.rates : []
  return { response, rates }
}

export const expressFlyShipOrder = (tempRateId: string) =>
  request('POST', '/admin/orders/b2c/ship-order', { temp_rate_id: tempRateId })

export const expressFlyGetOrder = (orderId: string) =>
  request('GET', `/orders/${encodeURIComponent(orderId)}`)

export const expressFlyQuote = async (params: any) => {
  const created = await expressFlyCreateOrder(params)
  const quoted = await expressFlyGetRates(created.orderId)
  return { ...created, ...quoted }
}

export const extractExpressFlyShipment = (orderResponse: any) => {
  const data = orderResponse?.data || orderResponse
  const order = data?.data || data
  const courier = order?.courier_info || {}
  const status = order?.status_info || {}
  return {
    awb: firstText(courier?.awb, courier?.waybill, courier?.tracking_number),
    courierName: firstText(courier?.courier_name, courier?.logistic_name, 'ExpressFly Logistics'),
    logisticId: firstText(courier?.logistic_id),
    orderId: firstText(order?.order_info?.order_id, order?._id),
    status: firstText(status?.status_name, status?.status_id),
    raw: orderResponse,
  }
}
