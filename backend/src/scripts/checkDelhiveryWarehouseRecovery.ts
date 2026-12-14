import assert from 'node:assert/strict'
import {
  DelhiveryService,
  isDelhiveryClientWarehouseMissingResponse,
} from '../models/services/couriers/delhivery.service'

async function main() {
  assert.equal(
    isDelhiveryClientWarehouseMissingResponse({
      rmk: 'ClientWarehouse matching query does not exist.',
      success: false,
    }),
    true,
  )
  assert.equal(isDelhiveryClientWarehouseMissingResponse({ success: false, rmk: 'Invalid pin' }), false)

  const service = new DelhiveryService() as any
  const requests: unknown[] = []
  const warehouses: any[] = []

  service.postFormEncoded = async (_path: string, payload: unknown) => {
    requests.push(payload)
    if (requests.length === 1) {
      return {
        data: {
          rmk: 'ClientWarehouse matching query does not exist.',
          error: true,
          success: false,
          packages: [],
        },
      }
    }

    return {
      data: {
        success: true,
        packages: [{ status: 'Success', serviceable: true, waybill: 'TEST-AWB-1' }],
      },
    }
  }
  service.createWarehouse = async (warehouse: unknown) => {
    warehouses.push(warehouse)
    return { success: true }
  }

  const result = await service.createShipment({
    order_number: 'TEST-ORDER-1',
    order_date: new Date('2026-12-14T00:00:00.000Z'),
    payment_type: 'cod',
    order_amount: 100,
    package_weight: 1,
    package_length: 10,
    package_breadth: 10,
    package_height: 10,
    courier_id: 100,
    shipping_mode: 'Surface',
    consignee: {
      name: 'Test Buyer',
      address: 'Buyer address',
      city: 'Narwana',
      state: 'Haryana',
      pincode: '126116',
      phone: '9876543210',
    },
    pickup: {
      warehouse_name: 'Sahil Mittal',
      name: 'Sahil Mittal',
      address: 'Jagdish trading company',
      city: 'Narwana',
      state: 'Haryana',
      country: 'India',
      pincode: '126116',
      phone: '9050790505',
    },
    company: { name: 'ShipBees' },
  } as any)

  assert.equal(requests.length, 2, 'manifest must be retried exactly once')
  assert.equal(warehouses.length, 1, 'missing pickup warehouse must be registered once')
  assert.equal(warehouses[0].name, 'Sahil Mittal')
  assert.equal(warehouses[0].pin, '126116')
  assert.equal(result.packages[0].waybill, 'TEST-AWB-1')

  console.log('Delhivery warehouse recovery check passed')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
