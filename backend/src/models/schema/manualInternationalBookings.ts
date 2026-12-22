import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'
import { b2c_orders } from './b2cOrders'
import { users } from './users'
import { walletTransactions } from './wallet'

export const manualInternationalBookings = pgTable(
  'shipbees_manual_international_bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id').notNull().references(() => b2c_orders.id, { onDelete: 'restrict' }),
    sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    submittedBy: uuid('submitted_by').references(() => users.id, { onDelete: 'set null' }),
    shipmentSnapshotHash: varchar('shipment_snapshot_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 40 }).notNull().default('pending_admin_review'),
    sellerNote: text('seller_note'),
    adminReason: text('admin_reason'),
    freightAmount: numeric('freight_amount', { precision: 14, scale: 2 }),
    gstPercent: numeric('gst_percent', { precision: 6, scale: 2 }),
    gstAmount: numeric('gst_amount', { precision: 14, scale: 2 }),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }),
    financialApprovedBy: uuid('financial_approved_by').references(() => users.id, { onDelete: 'set null' }),
    financialApprovedAt: timestamp('financial_approved_at', { withTimezone: true }),
    confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'set null' }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderUnique: uniqueIndex('shipbees_manual_intl_booking_order_unique').on(table.orderId),
    queueIdx: index('shipbees_manual_intl_booking_queue_idx').on(table.status, table.createdAt),
    sellerIdx: index('shipbees_manual_intl_booking_seller_idx').on(table.sellerId, table.createdAt),
  }),
)

export const externalInternationalAwbs = pgTable(
  'shipbees_external_international_awbs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id').notNull().references(() => manualInternationalBookings.id, { onDelete: 'restrict' }),
    provider: varchar('provider', { length: 60 }).notNull(),
    service: varchar('service', { length: 120 }).notNull(),
    awb: varchar('awb', { length: 100 }).notNull(),
    normalizedAwb: varchar('normalized_awb', { length: 100 }).notNull(),
    providerReference: varchar('provider_reference', { length: 160 }),
    labelKey: text('label_key').notNull(),
    trackingUrl: text('tracking_url'),
    attachedBy: uuid('attached_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    attachedAt: timestamp('attached_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    bookingUnique: uniqueIndex('shipbees_external_intl_awb_booking_unique').on(table.bookingId),
    awbUnique: uniqueIndex('shipbees_external_intl_awb_unique').on(table.normalizedAwb),
  }),
)

export const manualInternationalLabelObjects = pgTable(
  'shipbees_manual_international_label_objects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id').notNull().references(() => manualInternationalBookings.id, { onDelete: 'restrict' }),
    objectKey: text('object_key').notNull(),
    state: varchar('state', { length: 20 }).notNull(),
    replacedByKey: text('replaced_by_key'),
    cleanupAttempts: integer('cleanup_attempts').notNull().default(0),
    cleanupError: text('cleanup_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    objectUnique: uniqueIndex('shipbees_manual_intl_label_object_unique').on(table.objectKey),
    cleanupIdx: index('shipbees_manual_intl_label_cleanup_idx').on(table.state, table.updatedAt),
  }),
)

export const manualInternationalWalletReconciliations = pgTable(
  'shipbees_manual_international_wallet_reconciliations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id').notNull().references(() => manualInternationalBookings.id, { onDelete: 'restrict' }),
    walletTransactionId: uuid('wallet_transaction_id').notNull().references(() => walletTransactions.id, { onDelete: 'restrict' }),
    idempotencyKey: varchar('idempotency_key', { length: 100 }).notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    approvedBy: uuid('approved_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    bookingUnique: uniqueIndex('shipbees_manual_intl_wallet_booking_unique').on(table.bookingId),
    transactionUnique: uniqueIndex('shipbees_manual_intl_wallet_tx_unique').on(table.walletTransactionId),
    idempotencyUnique: uniqueIndex('shipbees_manual_intl_wallet_idempotency_unique').on(table.idempotencyKey),
  }),
)

export const manualInternationalAuditLogs = pgTable(
  'shipbees_manual_international_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id').notNull().references(() => manualInternationalBookings.id, { onDelete: 'restrict' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorType: varchar('actor_type', { length: 20 }).notNull(),
    action: varchar('action', { length: 60 }).notNull(),
    fromStatus: varchar('from_status', { length: 40 }),
    toStatus: varchar('to_status', { length: 40 }),
    reason: text('reason'),
    requestId: varchar('request_id', { length: 80 }),
    ipAddress: varchar('ip_address', { length: 80 }),
    userAgent: text('user_agent'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    bookingIdx: index('shipbees_manual_intl_audit_booking_idx').on(table.bookingId, table.createdAt),
  }),
)
