import { and, eq, or, sql } from 'drizzle-orm'
import { getRazorpay, getRazorpayKeyId } from '../../utils/razorpay'
import { getCashfreeApi, getCashfreeClientMode, getCashfreeMode } from '../../utils/cashfree'
import { db } from '../client'
import { wallets, walletTopups } from '../schema/wallet'
import { users } from '../schema/users'
import { createWalletTransaction } from './wallet.service'
import { sendSellerWalletRechargeEmail } from './sellerTransactionalEmail.service'

import * as dotenv from 'dotenv'
import path from 'path'

// Load correct .env based on NODE_ENV
const env = process.env.NODE_ENV || 'development'
dotenv.config({ path: path.resolve(__dirname, `../../.env.${env}`) })

/* helper */
export async function walletOfUser(userId: string, tx: any = db) {
  const executor = tx ?? db
  const [wallet] = await executor.select().from(wallets).where(eq(wallets.userId, userId)).limit(1)
  if (!wallet) throw new Error('Wallet not found')
  return wallet
}

export async function getOrCreateWalletOfUser(userId: string, tx: any = db) {
  const executor = tx ?? db
  const [existingWallet] = await executor
    .select()
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1)

  if (existingWallet) return existingWallet

  const [user] = await executor.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!user) {
    throw new Error(`User not found for wallet lookup: ${userId}`)
  }

  const [createdWallet] = await executor
    .insert(wallets)
    .values({
      userId,
      balance: sql`0`,
    })
    .returning()

  return createdWallet
}

export async function createWalletOrder(
  userId: string,
  amount: number,
  details: { name: string; email: string; phone: string },
) {
  const wallet = await walletOfUser(userId)

  if ((process.env.WALLET_PAYMENT_GATEWAY || 'razorpay').trim().toLowerCase() === 'cashfree') {
    const orderId = `wallet_${Date.now()}_${Math.floor(Math.random() * 1000)}`
    const cashfreeOrder = await getCashfreeApi().post('/orders', {
      order_id: orderId,
      order_amount: Number(amount.toFixed(2)),
      order_currency: wallet.currency ?? 'INR',
      customer_details: {
        customer_id: userId,
        customer_name: details.name,
        customer_email: details.email,
        customer_phone: details.phone,
      },
      order_note: 'ShipBees wallet recharge',
      order_meta: {
        return_url: `${process.env.CLIENT_URL || 'https://shipbees.in'}/?wallet_order_id={order_id}`,
      },
    })
    const response = cashfreeOrder.data
    await db.insert(walletTopups).values({
      walletId: wallet.id,
      gateway: 'cashfree',
      amount,
      currency: wallet.currency ?? 'INR',
      gatewayOrderId: response.order_id || orderId,
      status: 'created',
      meta: { gateway: 'cashfree', mode: getCashfreeMode() },
    })
    return {
      gateway: 'cashfree',
      orderId: response.order_id || orderId,
      paymentSessionId: response.payment_session_id,
      amount: Math.round(amount * 100),
      currency: wallet.currency ?? 'INR',
      mode: getCashfreeClientMode(),
      name: 'ShipBees',
      description: 'Wallet Recharge',
      prefill: details,
    }
  }

  // Generate unique order ID
  const orderId = `wallet_${Date.now()}_${Math.floor(Math.random() * 1000)}`

  // Create Razorpay order
  const razorpayOrder = await getRazorpay().orders.create({
    amount: Math.round(amount * 100), // Convert to paise
    currency: wallet.currency ?? 'INR',
    receipt: orderId,
    notes: {
      userId,
      walletId: wallet.id,
      type: 'wallet_recharge',
    },
  })

  // Insert into walletTopups as "created"
  await db.insert(walletTopups).values({
    walletId: wallet.id,
    amount,
    currency: wallet.currency ?? 'INR',
    gatewayOrderId: razorpayOrder.id,
    status: 'created',
  })

  // Return Razorpay order details for frontend
  return {
    orderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    key: getRazorpayKeyId(),
    name: 'ShipBees',
    description: 'Wallet Recharge',
    prefill: {
      name: details.name,
      email: details.email,
      contact: details.phone,
    },
    theme: {
      color: '#4b8e40',
    },
  }
}

/* 2️⃣  success */
export async function confirmSuccess(orderId: string, paymentId: string, paise: number) {
  const amount = paise / 100

  // Handle both 'created' and 'processing' statuses (frontend may mark as processing first)
  const [row] = await db
    .update(walletTopups)
    .set({
      status: 'success',
      gatewayPaymentId: paymentId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(walletTopups.gatewayOrderId, orderId),
        or(eq(walletTopups.status, 'created'), eq(walletTopups.status, 'processing')),
      ),
    )
    .returning()

  if (!row) {
    console.error('❌ Topup not found for order:', orderId)
    return
  }

  // Create wallet transaction
  await createWalletTransaction({
    walletId: row.walletId,
    amount: row.amount,
    currency: row.currency ?? 'INR',
    type: 'credit',
    ref: paymentId,
    reason: 'Wallet Recharge',
    meta: { orderId, gateway: row.gateway || 'razorpay' },
  })

  const [wallet] = await db.select().from(wallets).where(eq(wallets.id, row.walletId)).limit(1)
  void sendSellerWalletRechargeEmail({
    userId: wallet.userId,
    amount: Number(row.amount),
    currency: row.currency,
    paymentId,
    balance: Number(wallet.balance),
    rechargedAt: row.updatedAt,
  }).catch((error) => console.error('Failed to send wallet recharge email:', error))
}

/* 3️⃣  failure */
export async function confirmFailure(orderId: string, paymentId: string | null, reason: string) {
  await db
    .update(walletTopups)
    .set({
      status: 'failed',
      gatewayPaymentId: paymentId,
      meta: { reason },
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(walletTopups.gatewayOrderId, orderId),
        or(eq(walletTopups.status, 'created'), eq(walletTopups.status, 'processing')),
      ),
    )
    .returning()
}

/* 4️⃣  hmac */

export async function markTopupProcessing(orderId: string, paymentId: string) {
  await db
    .update(walletTopups)
    .set({
      status: 'processing',
      gatewayPaymentId: paymentId,
      updatedAt: new Date(),
    })
    .where(and(eq(walletTopups.gatewayOrderId, orderId), eq(walletTopups.status, 'created')))
}

export async function confirmCashfreePayment(orderId: string, paymentId?: string) {
  const [topup] = await db
    .select()
    .from(walletTopups)
    .where(and(eq(walletTopups.gatewayOrderId, orderId), eq(walletTopups.gateway, 'cashfree')))
    .limit(1)
  if (!topup) throw new Error('Cashfree wallet order not found')
  if (topup.status === 'success') return

  const orderResponse = await getCashfreeApi().get(`/orders/${encodeURIComponent(orderId)}`)
  if (String(orderResponse.data?.order_status || '').toUpperCase() !== 'PAID') {
    throw new Error('Cashfree payment is not confirmed')
  }
  const paymentsResponse = await getCashfreeApi().get(`/orders/${encodeURIComponent(orderId)}/payments`)
  const successful = Array.isArray(paymentsResponse.data)
    ? paymentsResponse.data.find((payment: any) => String(payment.payment_status || '').toUpperCase() === 'SUCCESS')
    : null
  if (!successful) throw new Error('Cashfree payment has no successful transaction')

  await confirmSuccess(orderId, paymentId || successful.cf_payment_id || orderId, Math.round(Number(topup.amount) * 100))
}
