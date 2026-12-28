import type { Response } from 'express'
import { and, eq } from 'drizzle-orm'
import { db } from '../client'
import { b2c_orders } from '../schema/b2cOrders'
import {
  deliverTransientIclLabel,
  isIclTransientLabelDeliveryEnabled,
  TransientIclLabelCache,
  type TransientIclPdfResponse,
} from '../../utils/iclTransientBookingPrototype'

export const iclTransientLabelCache = new TransientIclLabelCache()

export const deliverIclTransientLabelForSeller = async ({
  orderId,
  authenticatedSellerId,
  response,
}: {
  orderId: string
  authenticatedSellerId: string
  response: Response
}) => {
  if (!isIclTransientLabelDeliveryEnabled()) {
    response.status(404).json({ success: false, message: 'Temporary ICL label delivery is unavailable.' })
    return false
  }

  const [order] = await db
    .select({
      id: b2c_orders.id,
      userId: b2c_orders.user_id,
      awb: b2c_orders.awb_number,
      scope: b2c_orders.shipment_scope,
      integrationType: b2c_orders.integration_type,
    })
    .from(b2c_orders)
    .where(and(eq(b2c_orders.id, orderId), eq(b2c_orders.user_id, authenticatedSellerId)))
    .limit(1)

  if (
    !order ||
    order.scope !== 'international' ||
    String(order.integrationType || '').trim().toLowerCase() !== 'icl' ||
    !order.awb
  ) {
    response.status(404).json({ success: false, message: 'Label not found.' })
    return false
  }

  return deliverTransientIclLabel({
    cache: iclTransientLabelCache,
    authenticatedSellerId,
    order: { id: order.id, userId: order.userId, awb: order.awb },
    response: response as unknown as TransientIclPdfResponse,
  })
}
