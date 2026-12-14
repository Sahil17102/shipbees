import { and, desc, eq, gte, ilike, isNotNull, or } from 'drizzle-orm'
import { db } from '../models/client'
import { b2b_orders } from '../models/schema/b2bOrders'
import { b2c_orders } from '../models/schema/b2cOrders'
import {
  DelhiveryService,
  isDelhiveryCancellationConfirmedByTracking,
} from '../models/services/couriers/delhivery.service'

type CancellationOrder = {
  id: string
  order_number: string | null
  awb_number: string | null
  provider_meta: unknown
  source_type: 'b2c' | 'b2b'
}

const normalizeLimit = (value: number) =>
  Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 100) : 25

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {}

const trackingText = (value: unknown) => {
  const response = asRecord(value)
  const shipmentRows = Array.isArray(response.ShipmentData) ? response.ShipmentData : []
  const parts = [JSON.stringify(response)]
  for (const row of shipmentRows) {
    const shipment = asRecord(row?.Shipment || row?.shipment || row)
    const status = asRecord(shipment.Status || shipment.status)
    parts.push(
      String(status.Status || status.status || ''),
      String(status.StatusType || status.status_type || ''),
      String(status.StatusAction || status.status_action || ''),
      String(status.Instructions || status.instructions || ''),
      String(shipment.Instructions || shipment.instructions || ''),
      String(shipment.Remarks || shipment.remarks || ''),
    )
  }
  return parts.join(' ').toLowerCase()
}

const isActiveDelhiveryTracking = (value: unknown) => {
  const text = trackingText(value)
  if (!text || /seller\s+cancel|client\s+cancel|shipment\s+has\s+been\s+cancel|\bcancelled\b|\bcanceled\b/.test(text)) {
    return false
  }
  return /ready\s*to\s*ship|manifest|pickup|picked|in\s*transit|shipped|dispatched|received|arrived/.test(text)
}

export async function reconcileDelhiveryCancellations(limitValue = 25) {
  const limit = normalizeLimit(limitValue)
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)

  const providerCondition = (table: typeof b2c_orders | typeof b2b_orders) =>
    or(eq(table.integration_type, 'delhivery'), ilike(table.courier_partner, '%delhivery%'))

  const [b2cRows, b2bRows] = await Promise.all([
    db
      .select({
        id: b2c_orders.id,
        order_number: b2c_orders.order_number,
        awb_number: b2c_orders.awb_number,
        provider_meta: b2c_orders.provider_meta,
      })
      .from(b2c_orders)
      .where(
        and(
          providerCondition(b2c_orders),
          eq(b2c_orders.order_status, 'cancelled'),
          isNotNull(b2c_orders.awb_number),
          gte(b2c_orders.updated_at, since),
        ),
      )
      .orderBy(desc(b2c_orders.updated_at))
      .limit(limit),
    db
      .select({
        id: b2b_orders.id,
        order_number: b2b_orders.order_number,
        awb_number: b2b_orders.awb_number,
        provider_meta: b2b_orders.provider_meta,
      })
      .from(b2b_orders)
      .where(
        and(
          providerCondition(b2b_orders),
          eq(b2b_orders.order_status, 'cancelled'),
          isNotNull(b2b_orders.awb_number),
          gte(b2b_orders.updated_at, since),
        ),
      )
      .orderBy(desc(b2b_orders.updated_at))
      .limit(limit),
  ])

  const orders: CancellationOrder[] = [
    ...b2cRows.map((row) => ({ ...row, source_type: 'b2c' as const })),
    ...b2bRows.map((row) => ({ ...row, source_type: 'b2b' as const })),
  ]

  const delhivery = new DelhiveryService()
  let checked = 0
  let confirmed = 0
  let recovered = 0
  let retried = 0
  let failed = 0

  for (const order of orders) {
    const awb = String(order.awb_number || '').trim()
    if (!awb) continue

    const providerMeta = asRecord(order.provider_meta)
    const cancellation = asRecord(providerMeta.cancellation)
    if (cancellation.confirmed_at) continue

    checked += 1
    const checkedAt = new Date()

    try {
      const tracking = await delhivery.trackShipment(awb)
      let cancellationResult: any = null
      let isConfirmed = isDelhiveryCancellationConfirmedByTracking(tracking)

      if (!isConfirmed) {
        cancellationResult = await delhivery.cancelShipment(awb)
        retried += 1
        const refreshedTracking = await delhivery.trackShipment(awb)
        isConfirmed = isDelhiveryCancellationConfirmedByTracking(refreshedTracking)
      }

      if (isConfirmed) confirmed += 1

      const shouldRecoverActiveOrder = !isConfirmed && isActiveDelhiveryTracking(tracking)
      if (shouldRecoverActiveOrder) {
        const recoveryMessage = 'Delhivery tracking is active; local cancellation was not confirmed.'
        const recoveryUpdate = {
          order_status: 'pickup_initiated',
          pickup_status: 'pickup_initiated',
          pickup_error: null,
          delivery_message: recoveryMessage,
          updated_at: checkedAt,
        }
        if (order.source_type === 'b2c') {
          await db.update(b2c_orders).set(recoveryUpdate).where(eq(b2c_orders.id, order.id))
        } else {
          await db.update(b2b_orders).set({ order_status: 'pickup_initiated', delivery_message: recoveryMessage, updated_at: checkedAt }).where(eq(b2b_orders.id, order.id))
        }
        recovered += 1
      }

      const nextMeta = {
        ...providerMeta,
        cancellation: {
          ...cancellation,
          provider: 'delhivery',
          awb_number: awb,
          last_checked_at: checkedAt.toISOString(),
          ...(cancellationResult
            ? {
                last_retry_at: checkedAt.toISOString(),
                retry_count: Number(cancellation.retry_count || 0) + 1,
                result: cancellationResult,
              }
            : {}),
          ...(isConfirmed
            ? {
                confirmed_at: checkedAt.toISOString(),
                confirmation_source: 'delhivery_tracking',
              }
            : {}),
        },
      }

      if (order.source_type === 'b2c') {
        await db.update(b2c_orders).set({ provider_meta: nextMeta }).where(eq(b2c_orders.id, order.id))
      } else {
        await db.update(b2b_orders).set({ provider_meta: nextMeta }).where(eq(b2b_orders.id, order.id))
      }
    } catch (error: any) {
      failed += 1
      console.error('[Delhivery] Cancellation reconciliation failed', {
        order_id: order.id,
        order_number: order.order_number,
        order_type: order.source_type,
        awb,
        error: error?.message || error,
      })
    }
  }

  return { checked, confirmed, recovered, retried, failed }
}
