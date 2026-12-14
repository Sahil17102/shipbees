import assert from 'node:assert/strict'
import { ShadowfaxService } from '../models/services/couriers/shadowfax.service'

type MockRow = { pincode: string; services: string[] }

const row = (pincode: string, services: string[]): MockRow => ({ pincode, services })

const makeService = (originRows: Record<string, MockRow>, destinationRows: Record<string, MockRow>) => {
  const service = new ShadowfaxService() as any
  service.listServiceablePincodes = async (kind: string, pincodes: string[]) => {
    const pin = String(pincodes[0])
    if (kind === 'customer_delivery') return destinationRows[pin] ? [destinationRows[pin]] : []
    return originRows[`${kind}:${pin}`] ? [originRows[`${kind}:${pin}`]] : []
  }
  return service as ShadowfaxService & { captured: Array<{ mode: string; service: string }> }
}

const bookingParams = (orderNumber: string) => ({
  order_number: orderNumber,
  payment_type: 'prepaid',
  package_weight: 1,
  pickup: { pincode: '126116', name: 'Seller', address: 'redacted', phone: '9999999999' },
  consignee: { pincode: '560043', name: 'Customer', address: 'redacted', phone: '9999999999' },
  rto: { pincode: '126116' },
})

async function main() {
  const destination = { '560043': row('560043', ['Regular', 'Surface']) }
  const marketplace = makeService(
    {
      'seller_pickup:126116': row('126116', ['Marketplace', 'Surface_Mkt']),
      'seller_delivery:126116': row('126116', ['Surface_RTS']),
      'warehouse_pickup:126116': row('126116', ['dc_pickup']),
      'warehouse_return:126116': row('126116', ['RTO']),
    },
    destination,
  )

  assert.equal(
    (await marketplace.checkForwardServiceability({
      origin: '126116', destination: '560043', mode: 'marketplace', service: 'surface',
    })).serviceable,
    true,
    'Marketplace Surface must be serviceable for seller pickup 126116',
  )
  assert.equal(
    (await marketplace.checkForwardServiceability({
      origin: '126116', destination: '560043', mode: 'warehouse', service: 'surface',
    })).serviceable,
    false,
    'Generic dc_pickup must not qualify as warehouse Surface',
  )
  assert.equal(
    (await marketplace.checkForwardServiceability({
      origin: '999999', destination: '560043', mode: 'marketplace', service: 'surface',
    })).serviceable,
    false,
    'Unsupported pickup pincodes must be rejected',
  )
  assert.equal(
    (await marketplace.checkForwardServiceability({
      origin: '126116', destination: '999999', mode: 'marketplace', service: 'surface',
    })).serviceable,
    false,
    'Unsupported destination pincodes must be rejected',
  )

  const warehouse = makeService(
    {
      'warehouse_pickup:560043': row('560043', ['surface_dc_pickup']),
      'warehouse_return:560043': row('560043', ['surface_RTO']),
    },
    destination,
  )
  assert.equal(
    (await warehouse.checkForwardServiceability({
      origin: '560043', destination: '560043', mode: 'warehouse', service: 'surface',
    })).serviceable,
    true,
    'surface_dc_pickup must qualify warehouse Surface',
  )

  const capture: Array<{ mode: string; service: string }> = []
  ;(marketplace as any).createForwardShipment = async (_params: any, options: any) => {
    capture.push(options)
    return { data: { awb_number: 'MOCK-AWB' } }
  }
  const single = await marketplace.createForwardShipmentWithFallback(bookingParams('SINGLE'), {
    mode: 'marketplace', service: 'surface', origin: '126116', destination: '560043',
  })
  assert.equal(single.mode, 'marketplace')
  assert.deepEqual(capture, [{ mode: 'marketplace', service: 'surface' }])

  capture.length = 0
  await marketplace.createForwardShipmentWithFallback(bookingParams('BULK-1'), {
    mode: 'marketplace', service: 'surface', origin: '126116', destination: '560043',
  })
  await marketplace.createForwardShipmentWithFallback(bookingParams('BULK-2'), {
    mode: 'marketplace', service: 'surface', origin: '126116', destination: '560043',
  })
  assert.deepEqual(capture, [
    { mode: 'marketplace', service: 'surface' },
    { mode: 'marketplace', service: 'surface' },
  ])

  const payload = (marketplace as any).buildForwardPayload(bookingParams('PAYLOAD'), 'marketplace', 'surface')
  assert.equal(payload.pickup_details.pickup_type, 'seller')
  assert.equal(payload.return_details.return_type, 'seller')
  assert.equal(payload.order_details.order_service, 'surface')
  const warehousePayload = (warehouse as any).buildForwardPayload(bookingParams('WAREHOUSE'), 'warehouse', 'surface')
  assert.equal(warehousePayload.pickup_details.pickup_type, 'warehouse')
  assert.equal(warehousePayload.return_details.return_type, 'origin')

  console.log('Shadowfax mode mapping checks passed (no live booking performed).')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

