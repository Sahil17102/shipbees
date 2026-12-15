import { Request, Response } from 'express'
import { confirmCashfreePayment, confirmFailure } from '../../models/services/walletTopupService'
import { isCashfreeConfigured, verifyCashfreeWebhookSignature } from '../../utils/cashfree'

export const cashfreeWalletWebhook = async (req: Request, res: Response): Promise<any> => {
  if (!isCashfreeConfigured()) return res.status(503).json({ error: 'Cashfree webhook is not configured' })
  const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {})
  const signature = String(req.headers['x-webhook-signature'] || '')
  const timestamp = String(req.headers['x-webhook-timestamp'] || '')
  if (!verifyCashfreeWebhookSignature(rawBody, signature, timestamp)) {
    return res.status(401).json({ error: 'Invalid Cashfree webhook signature' })
  }

  const payload: any = req.body || {}
  const data = payload.data || {}
  const orderId = data.order?.order_id || data.order_id
  const paymentId = data.payment?.cf_payment_id || data.cf_payment_id
  const eventType = String(payload.type || '').toUpperCase()
  if (!orderId) return res.status(400).json({ error: 'Cashfree webhook order id is missing' })

  try {
    if (eventType.includes('SUCCESS')) {
      await confirmCashfreePayment(orderId, paymentId)
    } else if (eventType.includes('FAILED') || eventType.includes('CANCEL')) {
      await confirmFailure(orderId, paymentId || null, eventType)
    }
    console.info('[Cashfree] Wallet webhook processed', { eventType, orderId, paymentId: paymentId || null })
    return res.json({ received: true })
  } catch (error: any) {
    console.error('[Cashfree] Wallet webhook processing failed', { eventType, orderId, message: error?.message })
    return res.status(500).json({ error: 'Cashfree webhook processing failed' })
  }
}
