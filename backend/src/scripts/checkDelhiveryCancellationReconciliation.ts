import assert from 'node:assert/strict'
import { isDelhiveryCancellationConfirmedByTracking } from '../models/services/couriers/delhivery.service'

assert.equal(
  isDelhiveryCancellationConfirmedByTracking({
    ShipmentData: [
      {
        Shipment: {
          Status: {
            StatusType: 'UD',
            Status: 'Manifested',
            Instructions: 'Seller cancelled the order',
          },
        },
      },
    ],
  }),
  true,
)

assert.equal(
  isDelhiveryCancellationConfirmedByTracking({
    ShipmentData: [{ Shipment: { Status: { StatusType: 'RT', Status: 'In Transit' } } }],
  }),
  true,
)

assert.equal(
  isDelhiveryCancellationConfirmedByTracking({
    ShipmentData: [{ Shipment: { Status: { StatusType: 'UD', Status: 'Manifested' } } }],
  }),
  false,
)

console.log('Delhivery cancellation reconciliation checks passed')
