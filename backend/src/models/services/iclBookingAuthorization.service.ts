import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm'
import { HttpError } from '../../utils/classes'
import { hashIclBookingSnapshot, makeIclReviewDetails, validateIclAuthorizationClaim } from '../../utils/iclBookingSafety'
import { db } from '../client'
import { b2c_orders } from '../schema/b2cOrders'
import { iclBookingAuthorizations } from '../schema/iclBookingAuthorizations'
import { wallets, walletTransactions } from '../schema/wallet'
import { users } from '../schema/users'

export const listIclBookingReviewItems = async () => {
  const orders = await db.select({
    id: b2c_orders.id, sellerId: b2c_orders.user_id, orderNumber: b2c_orders.order_number,
    status: b2c_orders.order_status, shipmentScope: b2c_orders.shipment_scope,
    internationalDetails: b2c_orders.international_details, invoiceNumber: b2c_orders.invoice_number,
    invoiceDate: b2c_orders.invoice_date, invoiceAmount: b2c_orders.invoice_amount,
    orderAmount: b2c_orders.order_amount, orderType: b2c_orders.order_type,
    products: b2c_orders.products, weight: b2c_orders.weight, length: b2c_orders.length,
    breadth: b2c_orders.breadth, height: b2c_orders.height, buyerCity: b2c_orders.city,
    buyerCountry: b2c_orders.country, buyerName: b2c_orders.buyer_name,
    buyerPhone: b2c_orders.buyer_phone, address: b2c_orders.address,
    addressLine1: b2c_orders.address_line_1, addressLine2: b2c_orders.address_line_2,
    buyerState: b2c_orders.state, buyerPincode: b2c_orders.pincode,
    awbNumber: b2c_orders.awb_number, courierPartner: b2c_orders.courier_partner,
    shippingMode: b2c_orders.shipping_mode, walletDebitAmount: b2c_orders.wallet_debit_amount,
    sellerEmail: users.email, sellerPublicId: users.publicId,
  }).from(b2c_orders).innerJoin(users, eq(users.id, b2c_orders.user_id))
    .where(eq(b2c_orders.shipment_scope, 'international')).orderBy(desc(b2c_orders.created_at)).limit(150)
  if (!orders.length) return []
  const authRows = await db.select().from(iclBookingAuthorizations)
    .where(inArray(iclBookingAuthorizations.orderId, orders.map((order) => order.id)))
    .orderBy(desc(iclBookingAuthorizations.createdAt))
  const latestByOrder = new Map<string, typeof authRows[number]>()
  for (const row of authRows) if (!latestByOrder.has(row.orderId)) latestByOrder.set(row.orderId, row)
  return orders.map((order) => {
    const auth = latestByOrder.get(order.id)
    const details = makeIclReviewDetails(order.internationalDetails)
    return {
      order: {
        id: order.id, sellerId: order.sellerId, sellerEmail: order.sellerEmail,
        sellerPublicId: order.sellerPublicId, orderNumber: order.orderNumber,
        status: order.status, businessType: details.businessType || null,
        csbType: details.csbType || null, exportReason: details.exportReason || null,
        invoiceNumber: order.invoiceNumber, invoiceDate: order.invoiceDate,
        invoiceAmount: order.invoiceAmount, orderAmount: order.orderAmount,
        orderType: order.orderType, products: order.products, weight: order.weight,
        dimensions: { length: order.length, breadth: order.breadth, height: order.height },
        destination: {
          recipient: order.buyerName, phone: order.buyerPhone,
          address: order.addressLine1 || order.address, address2: order.addressLine2,
          city: order.buyerCity, state: order.buyerState, country: order.buyerCountry,
          postalCode: order.buyerPincode,
        },
        buyerName: order.buyerName, awbNumber: order.awbNumber,
        courierPartner: order.courierPartner, shippingMode: order.shippingMode,
        sellerCharge: order.walletDebitAmount,
        internationalDetails: details,
      },
      authorization: auth ? {
        id: auth.id, status: auth.status, customerReference: auth.customerReference,
        chargeCap: auth.chargeCap, reservedAmount: auth.reservedAmount,
        expiresAt: auth.expiresAt, firstApproverId: auth.firstApproverId,
        secondApproverId: auth.secondApproverId, mappingConfirmed: auth.mappingConfirmed,
        providerResponse: auth.providerResponse, providerError: auth.providerError,
        createdAt: auth.createdAt, claimedAt: auth.claimedAt, completedAt: auth.completedAt,
      } : null,
    }
  }).filter((item) => (!item.order.awbNumber && String(item.order.status).toLowerCase() === 'draft') || ['pending_second_approval', 'approved', 'claimed', 'uncertain', 'succeeded', 'rejected'].includes(String(item.authorization?.status || '')))
}

const referencePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{5,49}$/

export const createIclBookingAuthorization = async (input: {
  orderId: string; sellerId: string; adminId: string; customerReference: string; chargeCap: number; expiresInMinutes?: number
}) => {
  const reference = String(input.customerReference || '').trim()
  const chargeCap = Number(input.chargeCap)
  const requestedExpiry = Number(input.expiresInMinutes || 10)
  const expiresInMinutes = Number.isFinite(requestedExpiry) ? Math.min(30, Math.max(1, requestedExpiry)) : 10
  if (!referencePattern.test(reference)) throw new HttpError(400, 'Customer reference must be 6–50 letters, numbers, dots, underscores or hyphens.')
  if (!Number.isFinite(chargeCap) || chargeCap <= 0) throw new HttpError(400, 'A positive exact INR charge cap is required.')
  const [order] = await db.select({
    id: b2c_orders.id,
    user_id: b2c_orders.user_id,
    order_number: b2c_orders.order_number,
    order_status: b2c_orders.order_status,
    shipment_scope: b2c_orders.shipment_scope,
    international_details: b2c_orders.international_details,
    invoice_number: b2c_orders.invoice_number,
    invoice_date: b2c_orders.invoice_date,
    invoice_amount: b2c_orders.invoice_amount,
    order_amount: b2c_orders.order_amount,
    order_type: b2c_orders.order_type,
    products: b2c_orders.products,
    weight: b2c_orders.weight,
    length: b2c_orders.length,
    breadth: b2c_orders.breadth,
    height: b2c_orders.height,
    pickup_details: b2c_orders.pickup_details,
    buyer_name: b2c_orders.buyer_name,
    buyer_phone: b2c_orders.buyer_phone,
    buyer_email: b2c_orders.buyer_email,
    address_line_1: b2c_orders.address_line_1,
    address_line_2: b2c_orders.address_line_2,
    city: b2c_orders.city,
    state: b2c_orders.state,
    country: b2c_orders.country,
    pincode: b2c_orders.pincode,
    awb_number: b2c_orders.awb_number,
  }).from(b2c_orders).where(eq(b2c_orders.id, input.orderId)).limit(1)
  if (!order || order.user_id !== input.sellerId) throw new HttpError(404, 'Seller order not found.')
  if (String(order.shipment_scope).toLowerCase() !== 'international' || order.awb_number) throw new HttpError(409, 'Authorization requires an unbooked international draft with no AWB.')
  if (String(order.order_status || '').toLowerCase() !== 'draft') throw new HttpError(409, 'Authorization requires an order in draft status.')
  const international = order.international_details as Record<string, unknown> | null
  if (!international || !international.businessType) throw new HttpError(400, 'Saved international classification is required.')
  return db.transaction(async (tx) => {
    const now = new Date()
    await tx.update(iclBookingAuthorizations).set({ status: 'rejected', providerError: 'Authorization expired before booking was claimed.', updatedAt: now })
      .where(and(eq(iclBookingAuthorizations.orderId, order.id), sql`${iclBookingAuthorizations.status} IN ('pending_second_approval','approved')`, sql`${iclBookingAuthorizations.expiresAt} <= ${now}`))
    const [created] = await tx.insert(iclBookingAuthorizations).values({
      orderId: order.id,
      sellerId: order.user_id,
      customerReference: reference,
      snapshotHash: hashIclBookingSnapshot(order as unknown as Record<string, unknown>),
      chargeCap: chargeCap.toFixed(2),
      expiresAt: new Date(Date.now() + expiresInMinutes * 60_000),
      firstApproverId: input.adminId,
    }).returning({ id: iclBookingAuthorizations.id, orderId: iclBookingAuthorizations.orderId, customerReference: iclBookingAuthorizations.customerReference, chargeCap: iclBookingAuthorizations.chargeCap, expiresAt: iclBookingAuthorizations.expiresAt, status: iclBookingAuthorizations.status })
    return created
  })
}

export const secondApproveIclBookingAuthorization = async (id: string, adminId: string, mappingConfirmed: boolean, confirmedChargeCap: number) => {
  if (mappingConfirmed !== true) throw new HttpError(400, 'Second approver must confirm ICL request mapping against an authorized ICL reference.')
  return db.transaction(async (tx) => {
    const [authorization] = await tx.select().from(iclBookingAuthorizations).where(eq(iclBookingAuthorizations.id, id)).for('update').limit(1)
    if (!authorization || authorization.status !== 'pending_second_approval') throw new HttpError(409, 'Authorization is not awaiting second approval.')
    if (authorization.firstApproverId === adminId) throw new HttpError(403, 'A different admin must provide the second approval.')
    if (authorization.expiresAt <= new Date()) throw new HttpError(410, 'Authorization has expired.')
    if (!Number.isFinite(confirmedChargeCap) || Math.abs(Number(authorization.chargeCap) - confirmedChargeCap) >= 0.005) {
      throw new HttpError(400, 'Second approver must confirm the exact INR charge cap shown on the authorization.')
    }
    const [order] = await tx.select({
      id: b2c_orders.id,
      user_id: b2c_orders.user_id,
      order_number: b2c_orders.order_number,
      order_status: b2c_orders.order_status,
      shipment_scope: b2c_orders.shipment_scope,
      international_details: b2c_orders.international_details,
      invoice_number: b2c_orders.invoice_number,
      invoice_date: b2c_orders.invoice_date,
      invoice_amount: b2c_orders.invoice_amount,
      order_amount: b2c_orders.order_amount,
      order_type: b2c_orders.order_type,
      products: b2c_orders.products,
      weight: b2c_orders.weight,
      length: b2c_orders.length,
      breadth: b2c_orders.breadth,
      height: b2c_orders.height,
      pickup_details: b2c_orders.pickup_details,
      buyer_name: b2c_orders.buyer_name,
      buyer_phone: b2c_orders.buyer_phone,
      buyer_email: b2c_orders.buyer_email,
      address_line_1: b2c_orders.address_line_1,
      address_line_2: b2c_orders.address_line_2,
      city: b2c_orders.city,
      state: b2c_orders.state,
      country: b2c_orders.country,
      pincode: b2c_orders.pincode,
      awb_number: b2c_orders.awb_number,
    }).from(b2c_orders).where(and(eq(b2c_orders.id, authorization.orderId), eq(b2c_orders.user_id, authorization.sellerId))).limit(1)
    if (!order || order.awb_number || hashIclBookingSnapshot(order as unknown as Record<string, unknown>) !== authorization.snapshotHash) throw new HttpError(409, 'Order changed after the first approval; authorization cannot be approved.')
    const [approved] = await tx.update(iclBookingAuthorizations).set({ status: 'approved', secondApproverId: adminId, mappingConfirmed: true, updatedAt: new Date() })
      .where(and(eq(iclBookingAuthorizations.id, id), eq(iclBookingAuthorizations.status, 'pending_second_approval'), gt(iclBookingAuthorizations.expiresAt, new Date())))
      .returning({ id: iclBookingAuthorizations.id, status: iclBookingAuthorizations.status, expiresAt: iclBookingAuthorizations.expiresAt, customerReference: iclBookingAuthorizations.customerReference, chargeCap: iclBookingAuthorizations.chargeCap })
    if (!approved) throw new HttpError(409, 'Authorization changed while approving.')
    return approved
  })
}

export const claimAndReserveIclBooking = async (input: { authorizationId: string; order: Record<string, unknown>; sellerId: string; amount: number }) => {
  const amount = Number(input.amount.toFixed(2))
  return db.transaction(async (tx) => {
    const [auth] = await tx.select().from(iclBookingAuthorizations).where(eq(iclBookingAuthorizations.id, input.authorizationId)).for('update').limit(1)
    if (!auth || auth.orderId !== input.order.id || auth.sellerId !== input.sellerId) throw new HttpError(403, 'No matching ICL booking authorization exists for this order.')
    try {
      validateIclAuthorizationClaim({
        status: auth.status,
        expiresAt: auth.expiresAt,
        approvedCharge: Number(auth.chargeCap),
        actualCharge: amount,
        snapshotMatches: hashIclBookingSnapshot(input.order) === auth.snapshotHash,
        hasAwb: Boolean(input.order.awb_number),
      })
    } catch (error: any) {
      throw new HttpError(409, error?.message || 'ICL booking authorization cannot be claimed.')
    }
    const [orderClaim] = await tx.update(b2c_orders).set({ order_status: 'booking_in_progress', updated_at: new Date() })
      .where(and(eq(b2c_orders.id, auth.orderId), eq(b2c_orders.user_id, input.sellerId), eq(b2c_orders.order_status, 'draft'), sql`${b2c_orders.awb_number} IS NULL`))
      .returning({ id: b2c_orders.id })
    if (!orderClaim) throw new HttpError(409, 'Order booking was claimed concurrently or the draft is no longer eligible.')
    const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, input.sellerId)).for('update').limit(1)
    if (!wallet) throw new HttpError(400, 'Wallet not found.')
    const [reserved] = await tx.update(wallets).set({ balance: sql`${wallets.balance} - ${amount.toFixed(2)}`, updatedAt: new Date() })
      .where(and(eq(wallets.id, wallet.id), sql`${wallets.balance} >= ${amount.toFixed(2)}`)).returning({ id: wallets.id })
    if (!reserved) throw new HttpError(402, 'Insufficient wallet balance to reserve the approved ICL booking charge.')
    const [transaction] = await tx.insert(walletTransactions).values({
      wallet_id: wallet.id, amount, currency: 'INR', type: 'debit', ref: auth.customerReference,
      reason: 'ICL booking funds reserved', meta: { provider: 'icl', order_id: auth.orderId, authorization_id: auth.id, settlement: 'reserved' },
    }).returning({ id: walletTransactions.id })
    const [claimed] = await tx.update(iclBookingAuthorizations).set({
      status: 'claimed', reservedAmount: amount.toFixed(2), walletId: wallet.id,
      reservationTransactionId: transaction.id, claimedAt: new Date(), updatedAt: new Date(),
    }).where(and(eq(iclBookingAuthorizations.id, auth.id), eq(iclBookingAuthorizations.status, 'approved'))).returning({ id: iclBookingAuthorizations.id, customerReference: iclBookingAuthorizations.customerReference })
    if (!claimed) throw new HttpError(409, 'Authorization was claimed concurrently; no second provider request is allowed.')
    return claimed
  })
}

export const settleIclBookingAuthorization = async (id: string, outcome: 'succeeded' | 'rejected' | 'uncertain', providerResponse?: Record<string, unknown>, providerError?: string) => db.transaction(async (tx) => {
  const [auth] = await tx.select().from(iclBookingAuthorizations).where(eq(iclBookingAuthorizations.id, id)).for('update').limit(1)
  if (!auth || auth.status !== 'claimed') return false
  if (outcome === 'rejected') {
    if (!auth.walletId || !auth.reservedAmount) throw new Error('ICL reserved funds cannot be reconciled: reservation record is incomplete.')
    const amount = Number(auth.reservedAmount)
    await tx.update(wallets).set({ balance: sql`${wallets.balance} + ${amount.toFixed(2)}`, updatedAt: new Date() }).where(eq(wallets.id, auth.walletId))
    await tx.insert(walletTransactions).values({
      wallet_id: auth.walletId, amount, currency: 'INR', type: 'credit', ref: auth.customerReference,
      reason: 'ICL booking reservation released', meta: { provider: 'icl', order_id: auth.orderId, authorization_id: auth.id, settlement: 'released' },
    })
    await tx.update(b2c_orders).set({ order_status: 'draft', updated_at: new Date() })
      .where(and(eq(b2c_orders.id, auth.orderId), eq(b2c_orders.user_id, auth.sellerId), eq(b2c_orders.order_status, 'booking_in_progress'), sql`${b2c_orders.awb_number} IS NULL`))
  }
  await tx.update(iclBookingAuthorizations).set({ status: outcome, providerResponse: providerResponse || null, providerError: providerError?.slice(0, 1000) || null, completedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(iclBookingAuthorizations.id, auth.id), eq(iclBookingAuthorizations.status, 'claimed')))
  return true
})

export const recordIclBookingProviderResponse = async (id: string, providerResponse: Record<string, unknown>) => {
  const [recorded] = await db.update(iclBookingAuthorizations)
    .set({ providerResponse, updatedAt: new Date() })
    .where(and(eq(iclBookingAuthorizations.id, id), eq(iclBookingAuthorizations.status, 'claimed')))
    .returning({ id: iclBookingAuthorizations.id })
  if (!recorded) throw new HttpError(409, 'ICL authorization is no longer in a claimable response state.')
}

export const getIclAuthorizationOrder = async (orderId: string, sellerId: string) => {
  const [order] = await db.select({
    id: b2c_orders.id,
    user_id: b2c_orders.user_id,
    order_number: b2c_orders.order_number,
    order_status: b2c_orders.order_status,
    shipment_scope: b2c_orders.shipment_scope,
    international_details: b2c_orders.international_details,
    invoice_number: b2c_orders.invoice_number,
    invoice_date: b2c_orders.invoice_date,
    invoice_amount: b2c_orders.invoice_amount,
    order_amount: b2c_orders.order_amount,
    order_type: b2c_orders.order_type,
    products: b2c_orders.products,
    weight: b2c_orders.weight,
    length: b2c_orders.length,
    breadth: b2c_orders.breadth,
    height: b2c_orders.height,
    pickup_details: b2c_orders.pickup_details,
    buyer_name: b2c_orders.buyer_name,
    buyer_phone: b2c_orders.buyer_phone,
    buyer_email: b2c_orders.buyer_email,
    address_line_1: b2c_orders.address_line_1,
    address_line_2: b2c_orders.address_line_2,
    city: b2c_orders.city,
    state: b2c_orders.state,
    country: b2c_orders.country,
    pincode: b2c_orders.pincode,
    awb_number: b2c_orders.awb_number,
  }).from(b2c_orders).where(and(eq(b2c_orders.id, orderId), eq(b2c_orders.user_id, sellerId))).limit(1)
  return order as unknown as Record<string, unknown> | undefined
}

export const findApprovedIclAuthorization = async (orderId: string, sellerId: string) => {
  const [authorization] = await db.select({ id: iclBookingAuthorizations.id })
    .from(iclBookingAuthorizations)
    .where(and(eq(iclBookingAuthorizations.orderId, orderId), eq(iclBookingAuthorizations.sellerId, sellerId), eq(iclBookingAuthorizations.status, 'approved'), gt(iclBookingAuthorizations.expiresAt, new Date())))
    .limit(1)
  return authorization?.id
}
