import assert from 'node:assert/strict'
import http, { IncomingMessage, ServerResponse } from 'node:http'
import { AddressInfo } from 'node:net'

type CapturedRequest = { method: string; url: string; authorization?: string; body: any }

const readJsonBody = async (req: IncomingMessage) =>
  new Promise<any>((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    req.on('error', reject)
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      resolve(raw ? JSON.parse(raw) : null)
    })
  })

const sendJson = (res: ServerResponse, statusCode: number, body: Record<string, any>) => {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

const startMockServer = async () => {
  const captured: CapturedRequest[] = []
  const warehouses: any[] = []
  const orders = new Map<string, any>()
  let nextOrderId = 1
  let walletBalance = 1000
  let duplicateWarehouseCreateOnce = false
  let hiddenDuplicateWarehouseCreateOnce = false

  const server = http.createServer(async (req, res) => {
    try {
      const body = await readJsonBody(req)
      const rawUrl = req.url || ''
      const url = new URL(rawUrl, 'http://localhost')
      captured.push({
        method: req.method || '',
        url: rawUrl,
        authorization: req.headers.authorization,
        body,
      })

      if (req.method === 'POST' && url.pathname === '/api/unicommerce/authToken') {
        assert.deepEqual(body, { username: 'mock-user-id', password: 'mock-api-key' })
        return sendJson(res, 200, {
          token: 'mock-token',
          data: { store: { wallet_balance: walletBalance, allow_credit: false } },
        })
      }

      assert.equal(req.headers.authorization, 'mock-token')

      if (req.method === 'GET' && url.pathname === '/api/admin/users/warehouse/list') {
        return sendJson(res, 200, {
          status: 1,
          data: warehouses,
          currentPage: 1,
          totalPages: 1,
        })
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/users/warehouse/create') {
        assert.equal(body?.pincode, '141002')
        assert.equal(body?.contact_no, '9876543210')
        if (hiddenDuplicateWarehouseCreateOnce) {
          hiddenDuplicateWarehouseCreateOnce = false
          return sendJson(res, 500, {
            status: 0,
            message:
              'E11000 duplicate key error collection: exf_new.warehouses index: warehouse_name_1 dup key',
          })
        }
        const warehouse = {
          _id: `warehouse-${warehouses.length + 1}`,
          warehouse_name: body.warehouse_name,
          ...(duplicateWarehouseCreateOnce
            ? {}
            : { pincode: body.pincode, address_line_1: body.address_line1 }),
        }
        warehouses.push(warehouse)
        if (duplicateWarehouseCreateOnce) {
          duplicateWarehouseCreateOnce = false
          return sendJson(res, 500, {
            status: 0,
            message:
              'E11000 duplicate key error collection: exf_new.warehouses index: warehouse_name_1 dup key',
          })
        }
        return sendJson(res, 200, { status: 1, data: warehouse })
      }

      if (req.method === 'GET' && url.pathname === '/api/orders') {
        const search = url.searchParams.get('search') || ''
        const matching = [...orders.values()].filter(
          (order) => order.order_info.order_no === search,
        )
        return sendJson(res, 200, { status: 1, data: { orders: matching } })
      }

      if (req.method === 'POST' && url.pathname === '/api/orders') {
        assert.equal(body?.order_type, 1)
        assert.equal(body?.cod_amount, 1500)
        assert.equal(body?.pickup_address_id, 'warehouse-1')
        const orderId = `order-${nextOrderId++}`
        orders.set(orderId, {
          order_info: { order_id: orderId, order_no: body.order_no },
          courier_info: { courier_name: 'XPRESSBEES', awb: '' },
          status_info: { status_name: 'pending' },
          payload: body,
        })
        // The documented create response does not include the order ID.
        return sendJson(res, 200, { status: 1, message: 'Order created successfully.' })
      }

      const orderMatch = url.pathname.match(/^\/api\/orders\/(order-\d+)$/)
      if (req.method === 'PUT' && orderMatch) {
        const order = orders.get(orderMatch[1])
        assert(order)
        assert.equal(body?.order_no, 'SB-ORDER-1001')
        assert.equal(body?.order_type, 0)
        assert.equal(body?.cod_amount, 0)
        order.order_info.order_no = body.order_no
        order.payload = body
        return sendJson(res, 200, { status: 1, message: 'Order updated successfully.' })
      }

      const rateMatch = url.pathname.match(/^\/api\/orders\/get-rates\/(order-\d+)$/)
      if (req.method === 'GET' && rateMatch) {
        assert(orders.has(rateMatch[1]))
        return sendJson(res, 200, {
          status: 1,
          data: {
            rates: [
              {
                temp_rate_id: 'temp-rate-1',
                courier_info: {
                  logistic_id: 'logistic-1',
                  logistic_name: 'XPRESSBEES',
                  api_name: 'Xpressbees Surface',
                },
                price_info: { sub_total: 80, cod_charge: 0, total: 94.4 },
              },
              {
                tempRateId: 'temp-rate-dtdc',
                courierInfo: {
                  logisticId: 'logistic-dtdc',
                  logisticName: 'DTDC',
                  apiName: 'DTDC Surface',
                },
                price_info: { sub_total: 82, cod_charge: 0, total: 96.76 },
              },
              {
                temp_rate_id: 'temp-rate-delhivery',
                logistic_id: 'logistic-delhivery',
                api_name: 'Delhivery Surface',
                price_info: { sub_total: 84, cod_charge: 0, total: 99.12 },
              },
              {
                temp_rate_id: 'temp-rate-ekart',
                courier_info: {
                  logistic_name: 'EKART',
                  api_name: 'Ekart Surface',
                },
                price_info: { sub_total: 86, cod_charge: 0, total: 101.48 },
              },
            ],
          },
        })
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/orders/b2c/ship-order') {
        assert.equal(body?.temp_rate_id, 'temp-rate-1')
        const order = orders.get('order-1')
        order.courier_info.awb = '14312345678901'
        order.status_info.status_name = 'shipped'
        return sendJson(res, 200, { success: true, message: 'Order shipped successfully' })
      }

      if (req.method === 'GET' && orderMatch) {
        const order = orders.get(orderMatch[1])
        return order
          ? sendJson(res, 200, { status: 1, data: order })
          : sendJson(res, 404, { status: 0, message: 'Order not found' })
      }

      return sendJson(res, 404, { status: 0, message: `Unhandled ${req.method} ${rawUrl}` })
    } catch (error: any) {
      return sendJson(res, 500, { status: 0, message: error?.message || String(error) })
    }
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${address.port}/api`,
    captured,
    setWalletBalance: (value: number) => {
      walletBalance = value
    },
    failNextWarehouseCreateAsDuplicate: () => {
      duplicateWarehouseCreateOnce = true
    },
    failNextWarehouseCreateAsHiddenDuplicate: () => {
      hiddenDuplicateWarehouseCreateOnce = true
    },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  }
}

const buildParams = (orderNumber: string, paymentType: 'cod' | 'prepaid') => ({
  order_number: orderNumber,
  payment_type: paymentType,
  order_amount: 1500,
  package_weight: 1,
  package_length: 20,
  package_breadth: 15,
  package_height: 10,
  pickup_location_id: 'pickup-local-1',
  pickup: {
    name: 'Demo Export Store',
    phone: '9876543210',
    address: '123 Demo Street, Model Town',
    city: 'Ludhiana',
    state: 'Punjab',
    pincode: '141002',
  },
  consignee: {
    name: 'Test Customer',
    phone: '9876501234',
    email: 'customer@example.com',
    address: '123 Test Street',
    city: 'Delhi',
    state: 'Delhi',
    pincode: '110001',
  },
  order_items: [{ name: 'Cotton T-Shirt', sku: 'TSHIRT-1', qty: 2, price: 750, hsn: '6109' }],
})

const main = async () => {
  const mock = await startMockServer()
  process.env.EXPRESSFLY_API_BASE = mock.baseUrl
  process.env.EXPRESSFLY_API_USER_ID = 'mock-user-id'
  process.env.EXPRESSFLY_API_KEY = 'mock-api-key'
  // The ExpressFly module imports the shared DB client, but this mocked check
  // deliberately uses environment credentials and never opens a DB connection.
  process.env.DATABASE_URL ||= 'postgres://mock:mock@127.0.0.1:1/mock'

  const expressFly = await import('../models/services/couriers/expressfly.service')
  const { computeB2CRateCardCharge, computeEffectiveB2CCodCharge } = await import(
    '../models/services/b2cRateCard.service'
  )
  const { BOOKING_WALLET_GST_PERCENT, calculateBookingWalletDebit } = await import(
    '../utils/bookingWalletDebit'
  )
  try {
    const demoFreight = computeB2CRateCardCharge({
      actual_weight_g: 2100,
      length_cm: 1,
      width_cm: 1,
      height_cm: 1,
      rateCard: {
        shippingRateId: 'expressfly-demo-forward',
        courier_id: 9301,
        courier_name: 'ExpressFly Logistics',
        service_provider: 'expressfly',
        zone_id: 'within-city',
        type: 'forward',
        mode: 'surface',
        cod_charges: 10,
        cod_percent: 2,
        other_charges: 0,
        min_weight: 0.5,
        base_rate: 10,
        slabs: [
          {
            weight_from: 0,
            weight_to: 0.5,
            rate: 10,
            extra_rate: 10,
            extra_weight_unit: 0.5,
          },
        ],
      },
    })
    assert.equal(demoFreight.chargeable_weight, 2100)
    assert.equal(demoFreight.freight, 50)

    const demoCodCharge = computeEffectiveB2CCodCharge({
      cod_charges: 10,
      cod_percent: 2,
      order_amount: 100,
    })
    assert.equal(demoCodCharge, 10)
    assert.deepEqual(
      calculateBookingWalletDebit({
        paymentType: 'cod',
        freightCharges: demoFreight.freight,
        codCharges: demoCodCharge,
        gstPercent: BOOKING_WALLET_GST_PERCENT,
      }),
      { baseAmount: 60, gstPercent: 18, gstAmount: 10.8, totalAmount: 70.8 },
    )

    const quoteParams = buildParams('SBQ-LOCAL-TEST', 'cod')
    mock.failNextWarehouseCreateAsDuplicate()
    const firstQuote = await expressFly.expressFlyQuote(quoteParams)
    assert.equal(firstQuote.orderId, 'order-1')
    assert.equal(firstQuote.rates.length, 4)
    assert.deepEqual(
      firstQuote.rates.map((rate: any) => rate.courier_info.api_name),
      ['Xpressbees Surface', 'DTDC Surface', 'Delhivery Surface', 'Ekart Surface'],
    )
    assert.deepEqual(
      firstQuote.rates.map((rate: any) => rate.temp_rate_id),
      ['temp-rate-1', 'temp-rate-dtdc', 'temp-rate-delhivery', 'temp-rate-ekart'],
    )
    assert.equal(firstQuote.rates[1].courier_info.logistic_id, 'logistic-dtdc')
    assert.equal(firstQuote.rates[2].courier_info.logistic_id, 'logistic-delhivery')
    assert.match(firstQuote.rates[3].courier_info.logistic_id, /^name:[a-f0-9]{16}$/)

    const repeatedQuote = await expressFly.expressFlyQuote(quoteParams)
    assert.equal(repeatedQuote.orderId, 'order-1')
    assert.equal(repeatedQuote.recovered, true)
    assert.equal(
      mock.captured.filter((request) => request.method === 'POST' && request.url === '/api/orders').length,
      1,
    )

    mock.failNextWarehouseCreateAsHiddenDuplicate()
    const scopedWarehouse = await expressFly.expressFlyEnsureWarehouse({
      ...buildParams('SCOPED-WAREHOUSE-TEST', 'prepaid'),
      pickup_location_id: 'pickup-local-2',
    })
    assert.equal(scopedWarehouse._id, 'warehouse-2')
    assert.match(scopedWarehouse.warehouse_name, / [A-F0-9]{8}$/)

    const updated = await expressFly.expressFlyUpdateOrder(
      firstQuote.orderId,
      buildParams('SB-ORDER-1001', 'prepaid'),
    )
    assert.equal(updated.payload.order_type, 0)
    assert.equal(updated.payload.cod_amount, 0)

    const rates = await expressFly.expressFlyGetRates(firstQuote.orderId)
    await expressFly.expressFlyShipOrder(rates.rates[0].temp_rate_id, {
      requiredAmount: 94.4,
    })
    const shipped = expressFly.extractExpressFlyShipment(
      await expressFly.expressFlyGetOrder(firstQuote.orderId),
    )
    assert.equal(shipped.awb, '14312345678901')
    assert.equal(shipped.status, 'shipped')

    const shipRequestsBeforeProviderWalletCheck = mock.captured.filter(
      (request) =>
        request.method === 'POST' && request.url === '/api/admin/orders/b2c/ship-order',
    ).length
    mock.setWalletBalance(-447.22)
    await assert.rejects(
      () =>
        expressFly.expressFlyShipOrder('must-not-be-submitted', {
          requiredAmount: 202.96,
        }),
      (error: any) => {
        assert.equal(error.code, 'EXPRESSFLY_PROVIDER_WALLET_INSUFFICIENT')
        assert.equal(error.errorSource, 'expressfly_provider_wallet')
        assert.equal(error.providerWalletBalance, -447.22)
        assert.equal(error.providerRequiredAmount, 202.96)
        assert.equal(error.providerRechargeRequired, 650.18)
        assert.equal(error.providerOrderReusable, true)
        assert.equal(error.sellerWalletCharged, false)
        return true
      },
    )
    assert.equal(
      mock.captured.filter(
        (request) =>
          request.method === 'POST' && request.url === '/api/admin/orders/b2c/ship-order',
      ).length,
      shipRequestsBeforeProviderWalletCheck,
    )

    await assert.rejects(
      () =>
        expressFly.expressFlyCreateOrder({
          ...buildParams('INVALID-PIN', 'prepaid'),
          consignee: { ...buildParams('INVALID-PIN', 'prepaid').consignee, pincode: '000000' },
        }),
      /valid 6-digit Indian pincode/,
    )

    console.log(
      JSON.stringify({
        ok: true,
        checks: [
          'raw-token authentication',
          'pickup warehouse duplicate recovery and exact-name reuse',
          'cross-account warehouse-name collision recovery',
          'COD and prepaid request mapping',
          'duplicate quote/order recovery',
          'rate retrieval and selected temp rate booking',
          'AWB and status mapping',
          'invalid pincode rejection',
          '2.10 kg demo slab rounds to five 500 g units',
          'COD minimum and GST-inclusive wallet debit',
          'provider wallet preflight and exact recharge calculation',
          'insufficient provider wallet never submits ship-order',
        ],
      }),
    )
  } finally {
    await mock.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
