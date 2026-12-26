import { sql } from 'drizzle-orm'
import { boolean, index, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { b2c_orders } from './b2cOrders'
import { users } from './users'
import { wallets, walletTransactions } from './wallet'

export const iclBookingAuthorizations = pgTable('shipbees_icl_booking_authorizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => b2c_orders.id, { onDelete: 'restrict' }),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  customerReference: varchar('customer_reference', { length: 50 }).notNull(),
  snapshotHash: varchar('snapshot_hash', { length: 64 }).notNull(),
  chargeCap: numeric('charge_cap', { precision: 14, scale: 2 }).notNull(),
  reservedAmount: numeric('reserved_amount', { precision: 14, scale: 2 }),
  walletId: uuid('wallet_id').references(() => wallets.id, { onDelete: 'restrict' }),
  reservationTransactionId: uuid('reservation_transaction_id').references(() => walletTransactions.id, { onDelete: 'restrict' }),
  status: varchar('status', { length: 24 }).notNull().default('pending_second_approval'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  firstApproverId: uuid('first_approver_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  secondApproverId: uuid('second_approver_id').references(() => users.id, { onDelete: 'restrict' }),
  mappingConfirmed: boolean('mapping_confirmed').notNull().default(false),
  providerResponse: jsonb('provider_response').$type<Record<string, unknown>>(),
  providerError: text('provider_error'),
  claimedAt: timestamp('claimed_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  orderUnique: uniqueIndex('shipbees_icl_auth_order_unique').on(table.orderId).where(sql`${table.status} in ('pending_second_approval','approved','claimed','uncertain')`),
  referenceUnique: uniqueIndex('shipbees_icl_auth_reference_unique').on(table.customerReference),
  statusExpiry: index('shipbees_icl_auth_status_expiry_idx').on(table.status, table.expiresAt),
}))
