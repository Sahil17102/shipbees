import { Request, Response } from 'express'
import { confirmCashfreePayment, createWalletOrder, markTopupProcessing } from '../models/services/walletTopupService'
import { getPaymentOptions } from '../models/services/paymentOptions.service'
import { RazorpayConfigurationError } from '../utils/razorpay'
import { CashfreeConfigurationError } from '../utils/cashfree'

export const createTopup = async (req: Request, res: Response): Promise<any> => {
  const amt = Number(req.body.amount)
  const { name, email, phone } = req.body

  if (!amt || amt <= 0) {
    return res.status(400).json({ error: 'Invalid amount' })
  }
  if (!name || !email || !phone) {
    return res.status(400).json({ error: 'Missing customer details' })
  }

  try {
    // Enforce minimum wallet recharge amount (if configured)
    const paymentSettings = await getPaymentOptions()
    const minWalletRecharge = paymentSettings.minWalletRecharge ?? 0

    if (minWalletRecharge > 0 && amt < minWalletRecharge) {
      return res.status(400).json({
        error: `Minimum wallet recharge amount is ₹${minWalletRecharge}`,
        minWalletRecharge,
      })
    }

    const userId = (req as any).user?.sub

    // Gateway order creation (Razorpay remains the default; Cashfree is opt-in via WALLET_PAYMENT_GATEWAY).
    const data = await createWalletOrder(userId, amt, { name, email, phone })

    // returns { orderId, amount, currency, key, name, description, prefill, theme }
    res.status(201).json(data)
  } catch (err) {
    console.error('Wallet top-up order error:', err)
    if (err instanceof RazorpayConfigurationError || err instanceof CashfreeConfigurationError) {
      return res.status(err.statusCode).json({
        error: 'Online wallet top-ups are temporarily unavailable',
        code: err.code,
      })
    }
    res.status(500).json({ error: 'Top-up failed' })
  }
}

export const confirmFromClient = async (req: Request, res: Response) => {
  const { orderId, paymentId } = req.body
  if (!orderId) return res.status(400).json({ error: 'orderId is required' })
  try {
    if ((process.env.WALLET_PAYMENT_GATEWAY || 'razorpay').trim().toLowerCase() === 'cashfree') {
      await confirmCashfreePayment(orderId, paymentId)
    } else {
      await markTopupProcessing(orderId, paymentId)
    }
    res.json({ ok: true })
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'Payment is not confirmed' })
  }
}
