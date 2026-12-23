import { randomUUID } from 'crypto'
import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm'
import { db } from '../client'
import { b2b_orders } from '../schema/b2bOrders'
import { b2c_orders } from '../schema/b2cOrders'
import {
  externalInternationalAwbs,
  manualInternationalAuditLogs,
  manualInternationalBookings,
  manualInternationalLabelObjects,
  manualInternationalWalletReconciliations,
} from '../schema/manualInternationalBookings'
import { users } from '../schema/users'
import { wallets, walletTransactions } from '../schema/wallet'
import { HttpError } from '../../utils/classes'
import {
  assertPdfLabel,
  assertManualInternationalTransition,
  calculateSellerCharge,
  createManualInternationalShipmentHash,
  MANUAL_LABEL_URL_EXPIRY_SECONDS,
  normalizeExternalAwb,
  SUPPORTED_MANUAL_INTERNATIONAL_PROVIDERS,
  validateOfficialTrackingUrl,
} from '../../utils/manualInternationalBooking'
import { deleteR2Object, presignDownload, uploadBufferToR2 } from './upload.service'

type AuditContext = { actorUserId?: string | null; actorType: 'seller' | 'admin' | 'system'; requestId?: string; ipAddress?: string; userAgent?: string }
const clean = (value: unknown, max = 500) => String(value || '').trim().slice(0, max)
const money = (value: unknown) => Number(Number(value || 0).toFixed(2))

const audit = async (executor: any, bookingId: string, action: string, context: AuditContext, input: { fromStatus?: string | null; toStatus?: string | null; reason?: string | null; metadata?: Record<string, unknown> } = {}) => {
  await executor.insert(manualInternationalAuditLogs).values({
    bookingId,
    actorUserId: context.actorUserId || null,
    actorType: context.actorType,
    action,
    fromStatus: input.fromStatus || null,
    toStatus: input.toStatus || null,
    reason: clean(input.reason, 2000) || null,
    requestId: clean(context.requestId, 80) || null,
    ipAddress: clean(context.ipAddress, 80) || null,
    userAgent: clean(context.userAgent, 1000) || null,
    metadata: input.metadata || {},
  })
}

export const submitManualInternationalBooking = async (sellerId: string, orderId: string, note: unknown, context: AuditContext) => {
  const orderReference = clean(orderId, 100)
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderReference)
  const [order] = await db.select().from(b2c_orders).where(and(isUuid ? eq(b2c_orders.id, orderReference) : eq(b2c_orders.order_number, orderReference), eq(b2c_orders.user_id, sellerId))).limit(1)
  if (!order) throw new HttpError(404, 'Order not found')
  if (String(order.shipment_scope || '').toLowerCase() !== 'international') throw new HttpError(400, 'Only international orders can use manual international booking')
  if (order.awb_number) throw new HttpError(409, 'This order already has an AWB')
  const shipmentSnapshotHash = createManualInternationalShipmentHash(order)

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(manualInternationalBookings).where(eq(manualInternationalBookings.orderId, order.id)).limit(1)
    if (existing && !['rejected', 'needs_correction', 'cancelled'].includes(existing.status)) throw new HttpError(409, 'A manual booking request already exists for this order')
    const [booking] = existing
      ? await tx.update(manualInternationalBookings).set({ status: 'pending_admin_review', shipmentSnapshotHash, sellerNote: clean(note, 2000) || null, adminReason: null, freightAmount: null, gstPercent: null, gstAmount: null, totalAmount: null, financialApprovedAt: null, financialApprovedBy: null, updatedAt: new Date() }).where(eq(manualInternationalBookings.id, existing.id)).returning()
      : await tx.insert(manualInternationalBookings).values({ orderId: order.id, sellerId, submittedBy: context.actorUserId || sellerId, shipmentSnapshotHash, sellerNote: clean(note, 2000) || null }).returning()
    await tx.update(b2c_orders).set({ order_status: 'manual_booking_pending', updated_at: new Date() }).where(eq(b2c_orders.id, order.id))
    await audit(tx, booking.id, existing ? 'seller_resubmitted' : 'seller_submitted', context, { fromStatus: existing?.status, toStatus: 'pending_admin_review' })
    return booking
  })
}

export const listSellerManualInternationalBookings = async (sellerId: string) => db
  .select({ booking: manualInternationalBookings, orderNumber: b2c_orders.order_number, destination: b2c_orders.country, awb: externalInternationalAwbs.awb, provider: externalInternationalAwbs.provider, service: externalInternationalAwbs.service, trackingUrl: externalInternationalAwbs.trackingUrl })
  .from(manualInternationalBookings)
  .innerJoin(b2c_orders, eq(b2c_orders.id, manualInternationalBookings.orderId))
  .leftJoin(externalInternationalAwbs, eq(externalInternationalAwbs.bookingId, manualInternationalBookings.id))
  .where(eq(manualInternationalBookings.sellerId, sellerId)).orderBy(desc(manualInternationalBookings.createdAt))

export const listAdminManualInternationalBookings = async (filters: { status?: string; search?: string }) => {
  const search = clean(filters.search, 120)
  return db.select({ booking: manualInternationalBookings, orderNumber: b2c_orders.order_number, destination: b2c_orders.country, sellerEmail: users.email, awb: externalInternationalAwbs.awb, provider: externalInternationalAwbs.provider })
    .from(manualInternationalBookings)
    .innerJoin(b2c_orders, eq(b2c_orders.id, manualInternationalBookings.orderId))
    .innerJoin(users, eq(users.id, manualInternationalBookings.sellerId))
    .leftJoin(externalInternationalAwbs, eq(externalInternationalAwbs.bookingId, manualInternationalBookings.id))
    .where(and(filters.status ? eq(manualInternationalBookings.status, filters.status) : undefined, search ? or(ilike(b2c_orders.order_number, `%${search}%`), ilike(users.email, `%${search}%`), ilike(externalInternationalAwbs.awb, `%${search}%`)) : undefined))
    .orderBy(desc(manualInternationalBookings.createdAt)).limit(250)
}

export const getManualInternationalBooking = async (bookingId: string, sellerId?: string) => {
  const [row] = await db.select({ booking: manualInternationalBookings, order: b2c_orders, mapping: externalInternationalAwbs })
    .from(manualInternationalBookings).innerJoin(b2c_orders, eq(b2c_orders.id, manualInternationalBookings.orderId))
    .leftJoin(externalInternationalAwbs, eq(externalInternationalAwbs.bookingId, manualInternationalBookings.id))
    .where(and(eq(manualInternationalBookings.id, bookingId), sellerId ? eq(manualInternationalBookings.sellerId, sellerId) : undefined)).limit(1)
  if (!row) throw new HttpError(404, 'Manual international booking not found')
  const audits = sellerId ? [] : await db.select().from(manualInternationalAuditLogs).where(eq(manualInternationalAuditLogs.bookingId, bookingId)).orderBy(desc(manualInternationalAuditLogs.createdAt))
  return { ...row, audits }
}

export const reviewManualInternationalBooking = async (bookingId: string, action: 'needs_correction' | 'rejected', reason: unknown, context: AuditContext) => {
  const normalizedReason = clean(reason, 2000)
  if (normalizedReason.length < 5) throw new HttpError(400, 'A clear correction or rejection reason is required')
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(manualInternationalBookings).where(eq(manualInternationalBookings.id, bookingId)).limit(1)
    if (!current) throw new HttpError(404, 'Manual international booking not found')
    if (!['pending_admin_review', 'needs_correction'].includes(current.status)) throw new HttpError(409, 'Booking is not awaiting admin review')
    try { assertManualInternationalTransition(current.status, action) } catch (error: any) { throw new HttpError(409, error.message) }
    const [updated] = await tx.update(manualInternationalBookings).set({ status: action, adminReason: normalizedReason, updatedAt: new Date() }).where(eq(manualInternationalBookings.id, bookingId)).returning()
    await tx.update(b2c_orders).set({ order_status: action === 'rejected' ? 'manual_booking_rejected' : 'manual_booking_correction', updated_at: new Date() }).where(eq(b2c_orders.id, current.orderId))
    await audit(tx, bookingId, action, context, { fromStatus: current.status, toStatus: action, reason: normalizedReason })
    return updated
  })
}

export const cancelManualInternationalBooking = async (bookingId: string, reason: unknown, context: AuditContext, sellerId?: string) => {
  const normalizedReason = clean(reason, 2000)
  if (normalizedReason.length < 5) throw new HttpError(400, 'A clear cancellation reason is required')
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(manualInternationalBookings).where(and(eq(manualInternationalBookings.id, bookingId), sellerId ? eq(manualInternationalBookings.sellerId, sellerId) : undefined)).limit(1)
    if (!current) throw new HttpError(404, 'Manual international booking not found')
    if (sellerId && !['pending_admin_review', 'needs_correction'].includes(current.status)) throw new HttpError(409, 'Seller cancellation is no longer available; contact the booking team')
    try { assertManualInternationalTransition(current.status, 'cancelled') } catch (error: any) { throw new HttpError(409, error.message) }
    const [updated] = await tx.update(manualInternationalBookings).set({ status: 'cancelled', adminReason: normalizedReason, freightAmount: null, gstPercent: null, gstAmount: null, totalAmount: null, financialApprovedAt: null, financialApprovedBy: null, updatedAt: new Date() }).where(eq(manualInternationalBookings.id, bookingId)).returning()
    await tx.update(b2c_orders).set({ order_status: 'manual_booking_cancelled', updated_at: new Date() }).where(eq(b2c_orders.id, current.orderId))
    await audit(tx, bookingId, 'booking_cancelled', context, { fromStatus: current.status, toStatus: 'cancelled', reason: normalizedReason })
    return updated
  })
}

const duplicateAwbExists = async (executor: any, normalizedAwb: string, bookingId: string) => {
  const [external] = await executor.select({ id: externalInternationalAwbs.id }).from(externalInternationalAwbs).where(and(eq(externalInternationalAwbs.normalizedAwb, normalizedAwb), ne(externalInternationalAwbs.bookingId, bookingId))).limit(1)
  const [b2c] = await executor.select({ id: b2c_orders.id }).from(b2c_orders).where(sql`upper(regexp_replace(trim(${b2c_orders.awb_number}), '[^A-Za-z0-9]', '', 'g')) = ${normalizedAwb}`).limit(1)
  const [b2b] = await executor.select({ id: b2b_orders.id }).from(b2b_orders).where(sql`upper(regexp_replace(trim(${b2b_orders.awb_number}), '[^A-Za-z0-9]', '', 'g')) = ${normalizedAwb}`).limit(1)
  return Boolean(external || b2c || b2b)
}

export const attachExternalInternationalAwb = async (bookingId: string, input: any, file: Express.Multer.File | undefined, context: AuditContext) => {
  try { assertPdfLabel(file) } catch (error: any) { throw new HttpError(400, error.message) }
  const provider = clean(input.provider, 50).toLowerCase()
  const service = clean(input.service, 50)
  const awb = clean(input.awb, 100).toUpperCase()
  const normalizedAwb = normalizeExternalAwb(awb)
  let customsDeclaration: Record<string, string> = {}
  if (input.customsDeclaration) {
    try {
      const parsed = typeof input.customsDeclaration === 'string' ? JSON.parse(input.customsDeclaration) : input.customsDeclaration
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid declaration')
      customsDeclaration = Object.fromEntries(['csbType', 'exportReason', 'format', 'documentType', 'documentNumber'].map((key) => [key, clean(parsed[key], 200)]))
    } catch {
      throw new HttpError(400, 'Customs declaration must be valid JSON')
    }
  }
  if (!SUPPORTED_MANUAL_INTERNATIONAL_PROVIDERS.includes(provider)) throw new HttpError(400, 'Provider is not on the verified international tracking allowlist')
  if (!service || normalizedAwb.length < 6) throw new HttpError(400, 'Service and a valid genuine AWB are required')
  let trackingUrl: string | null
  try { trackingUrl = validateOfficialTrackingUrl(provider, input.trackingUrl) } catch (error: any) { throw new HttpError(400, error.message) }
  const [booking] = await db.select().from(manualInternationalBookings).where(eq(manualInternationalBookings.id, bookingId)).limit(1)
  if (!booking) throw new HttpError(404, 'Manual international booking not found')
  if (!['pending_admin_review', 'awb_attached'].includes(booking.status)) throw new HttpError(409, 'Booking is not ready for AWB attachment')
  const [currentOrder] = await db.select().from(b2c_orders).where(eq(b2c_orders.id, booking.orderId)).limit(1)
  if (!currentOrder || createManualInternationalShipmentHash(currentOrder) !== booking.shipmentSnapshotHash) throw new HttpError(409, 'Shipment details changed after submission; request seller correction and resubmission before attaching an AWB')
  const orderInternationalDetails = (currentOrder.international_details || {}) as Record<string, unknown>
  const orderBusinessType = String(orderInternationalDetails.businessType || orderInternationalDetails.business_type || '').toUpperCase()
  if (Object.values(customsDeclaration).some(Boolean) && orderBusinessType !== 'C2C') throw new HttpError(400, 'C2C customs declarations are allowed only for shipments explicitly classified as C2C')
  if (await duplicateAwbExists(db, normalizedAwb, bookingId)) throw new HttpError(409, 'AWB is already mapped to another shipment')
  const uploaded = await uploadBufferToR2({ buffer: file!.buffer, filename: `${normalizedAwb}.pdf`, contentType: 'application/pdf', userId: booking.sellerId, uploadId: `${bookingId}-${randomUUID()}`, folderKey: 'manual-international-labels', cacheControl: 'private, no-store' })
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${normalizedAwb}))`)
      if (await duplicateAwbExists(tx, normalizedAwb, bookingId)) throw new HttpError(409, 'AWB is already mapped to another shipment')
      const [existing] = await tx.select().from(externalInternationalAwbs).where(eq(externalInternationalAwbs.bookingId, bookingId)).limit(1)
      const values = { provider, service, awb, normalizedAwb, providerReference: clean(input.providerReference, 160) || null, labelKey: uploaded.key, trackingUrl, attachedBy: context.actorUserId!, attachedAt: new Date() }
      const [mapping] = existing
        ? await tx.update(externalInternationalAwbs).set(values).where(eq(externalInternationalAwbs.id, existing.id)).returning()
        : await tx.insert(externalInternationalAwbs).values({ bookingId, ...values }).returning()
      await tx.insert(manualInternationalLabelObjects).values({ bookingId, objectKey: uploaded.key, state: 'active' })
      if (existing?.labelKey && existing.labelKey !== uploaded.key) {
        await tx.update(manualInternationalLabelObjects).set({ state: 'replaced', replacedByKey: uploaded.key, updatedAt: new Date() }).where(eq(manualInternationalLabelObjects.objectKey, existing.labelKey))
      }
      await tx.update(manualInternationalBookings).set({ status: 'awb_attached', freightAmount: null, gstPercent: null, gstAmount: null, totalAmount: null, financialApprovedAt: null, financialApprovedBy: null, updatedAt: new Date() }).where(eq(manualInternationalBookings.id, bookingId))
      await audit(tx, bookingId, existing ? 'external_awb_replaced' : 'external_awb_attached', context, { fromStatus: booking.status, toStatus: 'awb_attached', metadata: { provider, service, awbLast4: normalizedAwb.slice(-4), labelVerified: true, financialApprovalInvalidated: Boolean(existing), trackingDomain: trackingUrl ? new URL(trackingUrl).hostname : null, customsDeclaration } })
      return mapping
    })
  } catch (error) {
    try { await deleteR2Object(uploaded.key) }
    catch (cleanupError: any) {
      await db.insert(manualInternationalLabelObjects).values({ bookingId, objectKey: uploaded.key, state: 'orphaned', cleanupAttempts: 1, cleanupError: clean(cleanupError?.message, 2000) }).onConflictDoNothing()
    }
    throw error
  }
}

export const approveManualInternationalFinancials = async (bookingId: string, input: any, context: AuditContext) => {
  let charge: ReturnType<typeof calculateSellerCharge>
  try { charge = calculateSellerCharge(input.freightAmount, input.gstPercent) } catch (error: any) { throw new HttpError(400, error.message) }
  if (charge.total === 0 && clean(input.waiverReason, 500).length < 8) throw new HttpError(400, 'A reason is required for a zero-charge waiver')
  return db.transaction(async (tx) => {
    const [booking] = await tx.select().from(manualInternationalBookings).where(eq(manualInternationalBookings.id, bookingId)).limit(1)
    if (!booking) throw new HttpError(404, 'Manual international booking not found')
    if (booking.status !== 'awb_attached') throw new HttpError(409, 'A verified AWB and label must be attached first')
    const [currentOrder] = await tx.select().from(b2c_orders).where(eq(b2c_orders.id, booking.orderId)).for('update').limit(1)
    if (!currentOrder || createManualInternationalShipmentHash(currentOrder) !== booking.shipmentSnapshotHash) throw new HttpError(409, 'Shipment details changed after AWB attachment; approval is blocked until seller correction and resubmission')
    const [mapping] = await tx.select().from(externalInternationalAwbs).where(eq(externalInternationalAwbs.bookingId, bookingId)).limit(1)
    if (!mapping) throw new HttpError(409, 'A verified AWB and label must be attached first')
    if (mapping.attachedBy === context.actorUserId) throw new HttpError(403, 'Four-eyes approval required: the AWB operator cannot approve financials')
    const [updated] = await tx.update(manualInternationalBookings).set({ status: 'financial_approved', freightAmount: String(charge.freight), gstPercent: String(charge.gstPercent), gstAmount: String(charge.gstAmount), totalAmount: String(charge.total), financialApprovedBy: context.actorUserId!, financialApprovedAt: new Date(), updatedAt: new Date() }).where(eq(manualInternationalBookings.id, bookingId)).returning()
    await audit(tx, bookingId, 'financials_approved', context, { fromStatus: booking.status, toStatus: 'financial_approved', reason: charge.total === 0 ? clean(input.waiverReason, 500) : null, metadata: charge })
    return updated
  })
}

export const confirmManualInternationalBooking = async (bookingId: string, idempotencyInput: unknown, context: AuditContext) => {
  const idempotencyKey = clean(idempotencyInput, 100)
  if (idempotencyKey.length < 12) throw new HttpError(400, 'A valid idempotency key is required')
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${bookingId}))`)
    const [booking] = await tx.select().from(manualInternationalBookings).where(eq(manualInternationalBookings.id, bookingId)).limit(1)
    if (!booking) throw new HttpError(404, 'Manual international booking not found')
    const [prior] = await tx.select().from(manualInternationalWalletReconciliations).where(eq(manualInternationalWalletReconciliations.bookingId, bookingId)).limit(1)
    if (booking.status === 'confirmed' && prior) return { booking, reconciliation: prior, idempotent: true }
    if (booking.status !== 'financial_approved') throw new HttpError(409, 'Financial approval is required before confirmation')
    const [currentOrder] = await tx.select().from(b2c_orders).where(eq(b2c_orders.id, booking.orderId)).for('update').limit(1)
    if (!currentOrder || createManualInternationalShipmentHash(currentOrder) !== booking.shipmentSnapshotHash) {
      await tx.update(manualInternationalBookings).set({ status: 'awb_attached', financialApprovedAt: null, financialApprovedBy: null, freightAmount: null, gstPercent: null, gstAmount: null, totalAmount: null, adminReason: 'Shipment details changed after financial approval', updatedAt: new Date() }).where(eq(manualInternationalBookings.id, bookingId))
      await audit(tx, bookingId, 'financial_approval_invalidated', { ...context, actorType: 'system' }, { fromStatus: 'financial_approved', toStatus: 'awb_attached', reason: 'Shipment details changed after financial approval' })
      return { invalidated: true as const }
    }
    const [mapping] = await tx.select().from(externalInternationalAwbs).where(eq(externalInternationalAwbs.bookingId, bookingId)).limit(1)
    if (!mapping?.labelKey) throw new HttpError(409, 'Verified AWB and label are required')
    if (!booking.financialApprovedBy || booking.financialApprovedBy === mapping.attachedBy) throw new HttpError(409, 'Independent financial approval is required')
    const registry = await tx.execute(sql`select owner_type, owner_id from shipbees_awb_registry where normalized_awb = ${mapping.normalizedAwb} for update`)
    const reserved = (registry as any)?.rows?.[0]
    if (!reserved || reserved.owner_type !== 'b2c' || String(reserved.owner_id) !== String(booking.orderId)) throw new HttpError(409, 'AWB ownership changed; confirmation stopped')
    const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, booking.sellerId)).for('update').limit(1)
    if (!wallet) throw new HttpError(409, 'Seller wallet not found')
    const total = money(booking.totalAmount)
    if (Number(wallet.balance || 0) < total) throw new HttpError(409, 'Insufficient wallet balance; negative balances are prohibited')
    const [walletTx] = await tx.insert(walletTransactions).values({ wallet_id: wallet.id, amount: total, currency: wallet.currency || 'INR', type: 'debit', ref: bookingId, reason: 'Manual international booking', meta: { category: 'manual_international_booking', bookingId, orderId: booking.orderId, awbLast4: mapping.normalizedAwb.slice(-4), freightAmount: money(booking.freightAmount), gstAmount: money(booking.gstAmount) } }).returning({ id: walletTransactions.id })
    await tx.update(wallets).set({ balance: sql`${wallets.balance} - ${total}`, updatedAt: new Date() }).where(eq(wallets.id, wallet.id))
    const [reconciliation] = await tx.insert(manualInternationalWalletReconciliations).values({ bookingId, walletTransactionId: walletTx.id, idempotencyKey, amount: String(total), approvedBy: context.actorUserId! }).returning()
    const [confirmed] = await tx.update(manualInternationalBookings).set({ status: 'confirmed', confirmedBy: context.actorUserId!, confirmedAt: new Date(), updatedAt: new Date() }).where(eq(manualInternationalBookings.id, bookingId)).returning()
    await tx.update(b2c_orders).set({ awb_number: mapping.awb, courier_partner: mapping.provider, provider_reference: mapping.providerReference, provider_service: mapping.service, label: mapping.labelKey, freight_charges: money(booking.freightAmount), gst_percent: money(booking.gstPercent), gst_amount: money(booking.gstAmount), wallet_debit_amount: total, order_status: 'shipment_created', updated_at: new Date() }).where(eq(b2c_orders.id, booking.orderId))
    await audit(tx, bookingId, 'booking_confirmed', context, { fromStatus: booking.status, toStatus: 'confirmed', metadata: { walletTransactionId: walletTx.id, total, negativeBalanceAllowed: false } })
    return { booking: confirmed, reconciliation, idempotent: false }
  })
  if ('invalidated' in result) throw new HttpError(409, 'Shipment details changed after financial approval; approval was invalidated')
  await cleanupConfirmedManualInternationalLabels(bookingId)
  return result
}

export const getSellerManualInternationalLabel = async (bookingId: string, sellerId: string) => {
  const [row] = await db.select({ status: manualInternationalBookings.status, labelKey: externalInternationalAwbs.labelKey, awb: externalInternationalAwbs.awb }).from(manualInternationalBookings).innerJoin(externalInternationalAwbs, eq(externalInternationalAwbs.bookingId, manualInternationalBookings.id)).where(and(eq(manualInternationalBookings.id, bookingId), eq(manualInternationalBookings.sellerId, sellerId))).limit(1)
  if (!row) throw new HttpError(404, 'Booking label not found')
  if (row.status !== 'confirmed') throw new HttpError(403, 'Label is available only after final confirmation')
  const url = await presignDownload(row.labelKey, { checkExists: true, disposition: 'attachment', downloadName: `${row.awb}-shipping-label.pdf`, contentType: 'application/pdf', expiresInSeconds: MANUAL_LABEL_URL_EXPIRY_SECONDS })
  if (!url || Array.isArray(url)) throw new HttpError(404, 'Verified shipping label is unavailable')
  return { url, awb: row.awb }
}

export const cleanupConfirmedManualInternationalLabels = async (bookingId: string) => {
  const [booking] = await db.select({ status: manualInternationalBookings.status }).from(manualInternationalBookings).where(eq(manualInternationalBookings.id, bookingId)).limit(1)
  if (booking?.status !== 'confirmed') return { cleaned: 0, pending: 0 }
  const candidates = await db.select().from(manualInternationalLabelObjects).where(and(eq(manualInternationalLabelObjects.bookingId, bookingId), or(eq(manualInternationalLabelObjects.state, 'replaced'), eq(manualInternationalLabelObjects.state, 'orphaned'), eq(manualInternationalLabelObjects.state, 'delete_pending'))))
  let cleaned = 0
  for (const item of candidates) {
    try {
      await deleteR2Object(item.objectKey)
      await db.update(manualInternationalLabelObjects).set({ state: 'deleted', cleanupAttempts: item.cleanupAttempts + 1, cleanupError: null, updatedAt: new Date() }).where(eq(manualInternationalLabelObjects.id, item.id))
      cleaned += 1
    } catch (error: any) {
      await db.update(manualInternationalLabelObjects).set({ state: 'delete_pending', cleanupAttempts: item.cleanupAttempts + 1, cleanupError: clean(error?.message, 2000), updatedAt: new Date() }).where(eq(manualInternationalLabelObjects.id, item.id))
    }
  }
  return { cleaned, pending: candidates.length - cleaned }
}

export const createManualInternationalIdempotencyKey = () => randomUUID()
