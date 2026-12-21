import axios, { AxiosError } from 'axios'
import { createHash } from 'crypto'
import { eq } from 'drizzle-orm'
import { db } from '../../client'
import { courier_credentials } from '../../schema/courierCredentials'

export const EXPRESSFLY_PROVIDER = 'expressfly' as const
export const EXPRESSFLY_COURIER_ID = 9301
const EXPRESSFLY_COURIER_SERVICES_METADATA_KEY = 'courierServices'

export type ExpressFlyCourierServiceControl = {
  externalId: string
  name: string
  isEnabled: boolean
  lastSeenAt: string
}

type ExpressFlyConfig = {
  apiBase: string
  apiUserId: string
  apiKey: string
}

type TokenEntry = {
  token: string
  expiresAt: number
  walletBalance: number | null
  allowCredit: boolean | null
}
const tokenCache = new Map<string, TokenEntry>()

export const EXPRESSFLY_PROVIDER_WALLET_ERROR_CODE =
  'EXPRESSFLY_PROVIDER_WALLET_INSUFFICIENT'

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

const makeProviderWalletError = (params: {
  balance?: number | null
  requiredAmount?: number | null
  providerBody?: unknown
}) => {
  const balance = Number(params.balance)
  const requiredAmount = Number(params.requiredAmount)
  const hasBalance = Number.isFinite(balance)
  const hasRequiredAmount = Number.isFinite(requiredAmount) && requiredAmount > 0
  const rechargeRequired =
    hasBalance && hasRequiredAmount ? roundMoney(Math.max(0, requiredAmount - balance)) : null
  const details = [
    hasBalance ? `Provider balance: INR ${roundMoney(balance).toFixed(2)}.` : '',
    hasRequiredAmount ? `Required provider amount: INR ${roundMoney(requiredAmount).toFixed(2)}.` : '',
    rechargeRequired !== null
      ? `Recharge at least INR ${rechargeRequired.toFixed(2)} before retrying.`
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  const error = new Error(
    `ExpressFly provider wallet balance is insufficient. ${details} Shipbees seller wallet was not charged. The existing pending provider order can be reused after recharge.`.trim(),
  )
  ;(error as any).statusCode = 400
  ;(error as any).code = EXPRESSFLY_PROVIDER_WALLET_ERROR_CODE
  ;(error as any).errorSource = 'expressfly_provider_wallet'
  ;(error as any).provider = EXPRESSFLY_PROVIDER
  ;(error as any).providerWalletBalance = hasBalance ? roundMoney(balance) : null
  ;(error as any).providerRequiredAmount = hasRequiredAmount
    ? roundMoney(requiredAmount)
    : null
  ;(error as any).providerRechargeRequired = rechargeRequired
  ;(error as any).providerOrderReusable = true
  ;(error as any).sellerWalletCharged = false
  ;(error as any).providerBody = params.providerBody ?? null
  return error
}

const trim = (value: unknown) => String(value ?? '').trim()
const firstText = (...values: unknown[]) => values.map(trim).find(Boolean) || ''

const expressFlyServiceFallbackId = (name: string) =>
  name
    ? `name:${createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 16)}`
    : ''

export const normalizeExpressFlyRate = (rate: any) => {
  const courier = rate?.courier_info || rate?.courierInfo || {}
  const serviceName = firstText(
    courier?.api_name,
    courier?.apiName,
    courier?.logistic_name,
    courier?.logisticName,
    courier?.courier_name,
    courier?.courierName,
    rate?.api_name,
    rate?.apiName,
    rate?.logistic_name,
    rate?.logisticName,
    rate?.courier_name,
    rate?.courierName,
  )
  const serviceId = firstText(
    courier?.logistic_id,
    courier?.logisticId,
    courier?.courier_id,
    courier?.courierId,
    courier?._id,
    rate?.logistic_id,
    rate?.logisticId,
    rate?.courier_id,
    rate?.courierId,
    expressFlyServiceFallbackId(serviceName),
  )
  const tempRateId = firstText(rate?.temp_rate_id, rate?.tempRateId)

  return {
    ...rate,
    temp_rate_id: tempRateId,
    courier_info: {
      ...courier,
      logistic_id: serviceId,
      api_name: serviceName,
      logistic_name: firstText(
        courier?.logistic_name,
        courier?.logisticName,
        rate?.logistic_name,
        rate?.logisticName,
        serviceName,
      ),
    },
  }
}

const normalizeCourierServiceControls = (metadata: unknown): ExpressFlyCourierServiceControl[] => {
  const rows = (metadata as any)?.[EXPRESSFLY_COURIER_SERVICES_METADATA_KEY]
  if (!Array.isArray(rows)) return []
  return rows
    .map((row: any) => ({
      externalId: trim(row?.externalId),
      name: firstText(row?.name, row?.externalId, 'ExpressFly Courier'),
      isEnabled: row?.isEnabled !== false,
      lastSeenAt: trim(row?.lastSeenAt),
    }))
    .filter((row) => row.externalId)
}

export const getExpressFlyCourierServices = async () => {
  const [row] = await db
    .select({ metadata: courier_credentials.metadata })
    .from(courier_credentials)
    .where(eq(courier_credentials.provider, EXPRESSFLY_PROVIDER))
    .limit(1)
  return normalizeCourierServiceControls(row?.metadata)
}

const saveExpressFlyCourierServices = async (services: ExpressFlyCourierServiceControl[]) => {
  const [row] = await db
    .select({ metadata: courier_credentials.metadata })
    .from(courier_credentials)
    .where(eq(courier_credentials.provider, EXPRESSFLY_PROVIDER))
    .limit(1)
  if (!row) throw new Error('ExpressFly credentials are not configured')

  await db
    .update(courier_credentials)
    .set({
      metadata: {
        ...(row.metadata || {}),
        [EXPRESSFLY_COURIER_SERVICES_METADATA_KEY]: services,
      },
      updatedAt: new Date(),
    })
    .where(eq(courier_credentials.provider, EXPRESSFLY_PROVIDER))
}

export const syncExpressFlyCourierServices = async (rates: any[]) => {
  const normalizedRates = rates.map(normalizeExpressFlyRate)
  const existing = await getExpressFlyCourierServices()
  const byId = new Map(existing.map((service) => [service.externalId, service]))
  const now = new Date().toISOString()

  for (const rate of normalizedRates) {
    const externalId = trim(rate?.courier_info?.logistic_id)
    if (!externalId) continue
    const current = byId.get(externalId)
    byId.set(externalId, {
      externalId,
      name: firstText(
        rate?.courier_info?.api_name,
        rate?.courier_info?.logistic_name,
        current?.name,
        externalId,
      ),
      isEnabled: current?.isEnabled !== false,
      lastSeenAt: now,
    })
  }

  const services = Array.from(byId.values()).sort((left, right) =>
    left.name.localeCompare(right.name) || left.externalId.localeCompare(right.externalId),
  )
  await saveExpressFlyCourierServices(services)
  const enabledIds = new Set(
    services.filter((service) => service.isEnabled).map((service) => service.externalId),
  )
  return normalizedRates.filter((rate) =>
    enabledIds.has(trim(rate?.courier_info?.logistic_id)),
  )
}

export const updateExpressFlyCourierServiceStatus = async (
  externalId: string,
  isEnabled: boolean,
) => {
  const normalizedId = trim(externalId)
  const services = await getExpressFlyCourierServices()
  const index = services.findIndex((service) => service.externalId === normalizedId)
  if (index < 0) return null
  services[index] = { ...services[index], isEnabled }
  await saveExpressFlyCourierServices(services)
  return services[index]
}

const readEnvConfig = (): ExpressFlyConfig | null => {
  const apiBase = trim(process.env.EXPRESSFLY_API_BASE)
  const apiUserId = trim(process.env.EXPRESSFLY_API_USER_ID || process.env.EXPRESSFLY_USERNAME)
  const apiKey = trim(process.env.EXPRESSFLY_API_KEY || process.env.EXPRESSFLY_PASSWORD)
  return apiBase && apiUserId && apiKey ? { apiBase, apiUserId, apiKey } : null
}

const readConfig = async (): Promise<ExpressFlyConfig> => {
  const envConfig = readEnvConfig()
  const [row] = envConfig
    ? []
    : await db
        .select({
          apiBase: courier_credentials.apiBase,
          username: courier_credentials.username,
          password: courier_credentials.password,
        })
        .from(courier_credentials)
        .where(eq(courier_credentials.provider, EXPRESSFLY_PROVIDER))
        .limit(1)

  const apiBase = trim(envConfig?.apiBase || row?.apiBase || 'https://tech.expressfly.in/api')
  // The database columns retain their generic names for compatibility. For
  // ExpressFly they store the Developer Settings API User ID and API Key.
  const apiUserId = trim(envConfig?.apiUserId || row?.username)
  const apiKey = trim(envConfig?.apiKey || row?.password)
  if (!apiBase || !apiUserId || !apiKey) {
    throw new Error('ExpressFly API base URL, API User ID, and API Key are required')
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

  return { apiBase: apiBase.replace(/\/+$/, ''), apiUserId, apiKey }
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
  if (/wallet\s+balance\s+not\s+enough|insufficient\s+(?:provider\s+)?wallet/i.test(message)) {
    return makeProviderWalletError({ providerBody: body })
  }
  const enriched = new Error(
    `ExpressFly ${operation} failed${axiosError.response?.status ? ` (${axiosError.response.status})` : ''}: ${message}`,
  )
  ;(enriched as any).statusCode = axiosError.response?.status || 502
  ;(enriched as any).providerBody = body ?? null
  return enriched
}

export const expressFlyGetToken = async (forceRefresh = false) => {
  const config = await readConfig()
  const cacheKey = `${config.apiBase}|${config.apiUserId}`
  const cached = tokenCache.get(cacheKey)
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) return cached

  try {
    const { data } = await axios.post(
      `${config.apiBase}/unicommerce/authToken`,
      // ExpressFly's auth endpoint keeps the legacy payload field names even
      // though the dashboard now labels these values API User ID and API Key.
      { username: config.apiUserId, password: config.apiKey },
      { headers: { 'Content-Type': 'application/json' }, timeout: 30_000 },
    )
    const token = firstText(
      data?.token,
      data?.access_token,
      data?.data?.token,
      data?.data?.access_token,
    )
    if (!token) throw new Error('ExpressFly did not return an access token')
    const store = data?.data?.store ?? data?.store ?? null
    const parsedWalletBalance = Number(store?.wallet_balance)
    const entry: TokenEntry = {
      token,
      expiresAt: Date.now() + 23 * 60 * 60 * 1000,
      walletBalance: Number.isFinite(parsedWalletBalance) ? parsedWalletBalance : null,
      allowCredit: typeof store?.allow_credit === 'boolean' ? store.allow_credit : null,
    }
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

const assertIndianPincode = (value: unknown, field: string) => {
  const pincode = trim(value)
  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    throw new Error(`ExpressFly ${field} must be a valid 6-digit Indian pincode`)
  }
  return pincode
}

const assertPhone = (value: unknown, field: string) => {
  const phone = trim(value).replace(/\D/g, '').slice(-10)
  if (!/^[6-9][0-9]{9}$/.test(phone)) {
    throw new Error(`ExpressFly ${field} must be a valid 10-digit Indian mobile number`)
  }
  return phone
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
  const pickup = params.pickup || {}
  const fingerprint = createHash('sha256')
    .update(
      [
        trim(params.pickup_location_id),
        trim(pickup.pincode),
        firstText(pickup.address, pickup.address_line_1),
      ].join('|'),
    )
    .digest('hex')
    .slice(0, 8)
    .toUpperCase()
  return `ShipBees ${suffix || trim(pickup.pincode)} ${fingerprint}`.slice(0, 60)
}

const accountScopedWarehouseName = (params: any, apiUserId: string) => {
  const baseName = warehouseName(params)
  const accountFingerprint = createHash('sha256')
    .update(trim(apiUserId).toLowerCase())
    .digest('hex')
    .slice(0, 8)
    .toUpperCase()
  return `${baseName.slice(0, 60 - accountFingerprint.length - 1)} ${accountFingerprint}`
}

const normalizeAddress = (value: unknown) => trim(value).replace(/\s+/g, ' ').toLowerCase()

const isWarehouseNameMatch = (warehouse: any, desiredName: string) =>
  normalizeAddress(warehouse?.warehouse_name ?? warehouse?.warehouseName) ===
  normalizeAddress(desiredName)

const isDuplicateWarehouseError = (error: any) => {
  const body = error?.providerBody
  const details = [
    error?.message,
    body?.message,
    body?.error,
    typeof body === 'string' ? body : '',
  ]
    .map(trim)
    .filter(Boolean)
    .join(' ')
  return /E11000|duplicate\s+key|warehouse(?:_|\s*)name.*(?:dup|already\s+exists)/i.test(details)
}

export const isExpressFlyWarehouseMatch = (warehouse: any, params: any) => {
  const pickup = params.pickup || {}
  const suffix = trim(params.pickup_location_id).replace(/[^a-z0-9]/gi, '').slice(-10)
  const legacyName = `ShipBees ${suffix || trim(pickup.pincode)}`.slice(0, 60)
  const normalizedWarehouseName = normalizeAddress(warehouse?.warehouse_name)
  const nameMatches = [warehouseName(params), legacyName]
    .map(normalizeAddress)
    .includes(normalizedWarehouseName)
  return (
    nameMatches &&
    trim(warehouse?.pincode) === trim(pickup.pincode) &&
    normalizeAddress(warehouse?.address_line_1 ?? warehouse?.address_line1) ===
      normalizeAddress(firstText(pickup.address, pickup.address_line_1))
  )
}

const listWarehouses = async () => {
  const warehouses: any[] = []
  let page = 1
  let totalPages = 1
  do {
    const list: any = await request('GET', '/admin/users/warehouse/list', undefined, {
      page,
      limit: 100,
    })
    const rows = Array.isArray(list?.data)
      ? list.data
      : Array.isArray(list?.data?.warehouses)
        ? list.data.warehouses
        : []
    warehouses.push(...rows)
    totalPages = Math.max(1, Number(list?.totalPages ?? list?.data?.totalPages ?? 1) || 1)
    page += 1
  } while (page <= totalPages && page <= 50)
  return warehouses
}

export const expressFlyEnsureWarehouse = async (params: any) => {
  const desiredName = warehouseName(params)
  const config = await readConfig()
  const scopedName = accountScopedWarehouseName(params, config.apiUserId)
  const pickup = params.pickup || {}
  assertIndianPincode(pickup.pincode, 'pickup pincode')
  assertPhone(pickup.phone, 'pickup phone')
  if (!firstText(pickup.address, pickup.address_line_1) || !trim(pickup.city) || !trim(pickup.state)) {
    throw new Error('ExpressFly pickup address, city, and state are required')
  }

  const warehouses = await listWarehouses()
  // ExpressFly enforces warehouse_name as a unique key. Prefer the full
  // address match, but reuse an exact name match even when its list response
  // omits or formats address fields differently.
  const existing =
    warehouses.find((row: any) => isExpressFlyWarehouseMatch(row, params)) ||
    warehouses.find(
      (row: any) =>
        isWarehouseNameMatch(row, desiredName) || isWarehouseNameMatch(row, scopedName),
    )
  if (existing?._id) return existing

  const createWarehouse = (name: string) =>
    request('POST', '/admin/users/warehouse/create', {
      warehouse_name: name,
      contact_person_name: firstText(pickup.name, pickup.contact_person_name, 'ShipBees Shipper'),
      contact_no: assertPhone(pickup.phone, 'pickup phone'),
      pincode: assertIndianPincode(pickup.pincode, 'pickup pincode'),
      address_line1: firstText(pickup.address, pickup.address_line_1),
      address_line2: firstText(pickup.address_2, pickup.address_line_2),
      city: trim(pickup.city),
      state: trim(pickup.state),
    })

  let created: any
  try {
    created = await createWarehouse(desiredName)
  } catch (error) {
    if (!isDuplicateWarehouseError(error)) throw error

    // ExpressFly currently returns HTTP 500 with MongoDB E11000 when another
    // request (or an earlier attempt) already created the same warehouse.
    // Re-list and reuse the provider record instead of surfacing that raw 500.
    const refreshed = await listWarehouses()
    const duplicate = refreshed.find(
      (row: any) =>
        isWarehouseNameMatch(row, desiredName) || isWarehouseNameMatch(row, scopedName),
    )
    if (duplicate?._id) return duplicate

    // ExpressFly's warehouse_name index is global across accounts. After a
    // credential/account change, the old account's warehouse is not returned
    // by this account's list API but still blocks the deterministic name.
    // Retry with a stable account-scoped name so the live quote remains usable.
    created = await createWarehouse(scopedName)
  }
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
    mobile_no: assertPhone(params.consignee?.phone, 'consignee phone'),
    alternate_mobile_no: null,
    email_id: trim(params.consignee?.email),
    shipment_type: params.isReverse ? 1 : 0,
    receiver_address: firstText(params.consignee?.address, params.consignee?.address_line_1),
    receiver_pincode: assertIndianPincode(params.consignee?.pincode, 'destination pincode'),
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

const findOrderByNumber = async (orderNumber: string) => {
  if (!trim(orderNumber)) return null
  const list: any = await request('GET', '/orders', undefined, {
    offset: 0,
    limit: 20,
    sortBy: 'createdAt',
    sortMode: 'desc',
    order_status: 'all',
    shipment_type: false,
    search: orderNumber,
  })
  const orders = Array.isArray(list?.data?.orders)
    ? list.data.orders
    : Array.isArray(list?.data)
      ? list.data
      : []
  return (
    orders.find(
      (row: any) =>
        trim(row?.order_info?.order_no ?? row?.order_no) === trim(orderNumber),
    ) || null
  )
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
  const matchingOrder = await findOrderByNumber(orderNumber)
  return firstText(
    matchingOrder?.order_info?.order_id,
    matchingOrder?._id,
  )
}

export const expressFlyCreateOrder = async (params: any) => {
  const warehouse = await expressFlyEnsureWarehouse(params)
  const payload = buildExpressFlyOrderPayload(params, warehouse._id)
  const existing = await findOrderByNumber(payload.order_no)
  const existingOrderId = firstText(existing?.order_info?.order_id, existing?._id)
  if (existingOrderId) {
    return { orderId: existingOrderId, warehouse, payload, response: existing, recovered: true }
  }
  let response: any
  try {
    response = await request('POST', '/orders', payload)
  } catch (error) {
    const recoveredOrderId = await resolveOrderId(null, payload.order_no).catch(() => '')
    if (recoveredOrderId) {
      return {
        orderId: recoveredOrderId,
        warehouse,
        payload,
        response: null,
        recovered: true,
      }
    }
    throw error
  }
  if (response?.status === 0 || response?.success === false) {
    throw new Error(firstText(response?.message, response?.error, 'ExpressFly order creation was rejected'))
  }
  const orderId = await resolveOrderId(response, payload.order_no)
  if (!orderId) throw new Error('ExpressFly order creation did not return an order ID')
  return { orderId, warehouse, payload, response }
}

export const expressFlyUpdateOrder = async (orderId: string, params: any) => {
  if (!trim(orderId)) throw new Error('ExpressFly provider order ID is required')
  const warehouse = await expressFlyEnsureWarehouse(params)
  const payload = buildExpressFlyOrderPayload(params, warehouse._id)
  const response: any = await request('PUT', `/orders/${encodeURIComponent(orderId)}`, payload)
  if (response?.status === 0 || response?.success === false) {
    throw new Error(firstText(response?.message, 'ExpressFly order update was rejected'))
  }
  return { orderId, warehouse, payload, response }
}

export const expressFlyGetRates = async (orderId: string) => {
  const response: any = await request('GET', `/orders/get-rates/${encodeURIComponent(orderId)}`)
  const rates = Array.isArray(response?.data?.rates)
    ? response.data.rates.map(normalizeExpressFlyRate)
    : []
  return { response, rates }
}

export const expressFlyGetProviderWalletStatus = async (forceRefresh = true) => {
  const token = await expressFlyGetToken(forceRefresh)
  return {
    balance: token.walletBalance,
    allowCredit: token.allowCredit,
  }
}

export const expressFlyShipOrder = async (
  tempRateId: string,
  options: { requiredAmount?: number | null } = {},
) => {
  if (!trim(tempRateId)) throw new Error('ExpressFly temporary rate ID is required')
  const requiredAmount = Number(options.requiredAmount)
  if (Number.isFinite(requiredAmount) && requiredAmount > 0) {
    const wallet = await expressFlyGetProviderWalletStatus(true)
    if (
      wallet.allowCredit === false &&
      wallet.balance !== null &&
      wallet.balance < requiredAmount
    ) {
      throw makeProviderWalletError({
        balance: wallet.balance,
        requiredAmount,
      })
    }
  }
  const response: any = await request('POST', '/admin/orders/b2c/ship-order', {
    temp_rate_id: tempRateId,
  })
  if (response?.status === 0 || response?.success === false) {
    throw new Error(firstText(response?.message, response?.error, 'ExpressFly shipment was rejected'))
  }
  return response
}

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
