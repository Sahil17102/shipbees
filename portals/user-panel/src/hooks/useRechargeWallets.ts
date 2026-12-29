import { useMutation } from '@tanstack/react-query'
import { confirmRecharge, createRechargeOrder } from '../api/wallet.api'

interface RechargeOptions {
  amount: number
  prefill: {
    name: string
    email: string
    contact: string
  }
}

interface CashfreeCheckout {
  checkout: (options: { paymentSessionId: string; redirectTarget: '_self' }) => Promise<unknown> | unknown
}

// Razorpay Checkout types
interface RazorpayCheckoutOptions {
  key: string
  amount: number
  currency: string
  name: string
  description: string
  order_id: string
  prefill: {
    name: string
    email: string
    contact: string
  }
  theme: {
    color: string
  }
  handler: (response: RazorpayPaymentResponse) => void | Promise<void>
  modal: {
    ondismiss: () => void
  }
}

interface RazorpayPaymentResponse {
  razorpay_payment_id: string
  razorpay_order_id: string
  razorpay_signature: string
}

interface RazorpayInstance {
  open: () => void
  on: (event: string, callback: () => void) => void
  close: () => void
}

interface RazorpayConstructor {
  new (options: RazorpayCheckoutOptions): RazorpayInstance
}

// Declare Razorpay type for TypeScript
declare global {
  interface Window {
    Razorpay: RazorpayConstructor
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => CashfreeCheckout
  }
}

let razorpayScriptPromise: Promise<void> | null = null
let cashfreeScriptPromise: Promise<void> | null = null

const loadRazorpayCheckout = () => {
  if (window.Razorpay) return Promise.resolve()
  if (razorpayScriptPromise) return razorpayScriptPromise

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-shipbees-razorpay]')
    const script = existing || document.createElement('script')
    const handleLoad = () =>
      window.Razorpay ? resolve() : reject(new Error('Razorpay checkout did not initialize'))
    const handleError = () => reject(new Error('Unable to load the courier wallet checkout'))

    script.addEventListener('load', handleLoad, { once: true })
    script.addEventListener('error', handleError, { once: true })
    if (!existing) {
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      script.dataset.shipbeesRazorpay = 'true'
      document.head.appendChild(script)
    }
  }).catch((error) => {
    razorpayScriptPromise = null
    throw error
  })

  return razorpayScriptPromise
}

const loadCashfreeCheckout = () => {
  if (window.Cashfree) return Promise.resolve()
  if (cashfreeScriptPromise) return cashfreeScriptPromise
  cashfreeScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-shipbees-cashfree]')
    const script = existing || document.createElement('script')
    const handleLoad = () => (window.Cashfree ? resolve() : reject(new Error('Cashfree checkout did not initialize')))
    const handleError = () => reject(new Error('Unable to load the wallet checkout'))
    script.addEventListener('load', handleLoad, { once: true })
    script.addEventListener('error', handleError, { once: true })
    if (!existing) {
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.async = true
      script.dataset.shipbeesCashfree = 'true'
      document.head.appendChild(script)
    }
  }).catch((error) => {
    cashfreeScriptPromise = null
    throw error
  })
  return cashfreeScriptPromise
}

export const useRechargeWallet = () =>
  useMutation<void, Error, RechargeOptions>({
    mutationFn: async (options) => {
      // Call backend → get Razorpay order details
      const orderData = await createRechargeOrder({
        amount: options.amount,
        name: options.prefill.name,
        email: options.prefill.email,
        phone: options.prefill.contact,
      })

      if (orderData?.gateway === 'cashfree') {
        if (!orderData.paymentSessionId) throw new Error('Invalid Cashfree payment session response')
        await loadCashfreeCheckout()
        if (!window.Cashfree) throw new Error('Cashfree checkout is unavailable')
        await window.Cashfree({ mode: orderData.mode || 'sandbox' }).checkout({
          paymentSessionId: orderData.paymentSessionId,
          redirectTarget: '_self',
        })
        return
      }

      await loadRazorpayCheckout()
      if (!orderData?.orderId || !orderData?.key) {
        throw new Error('Invalid Razorpay order response')
      }

      // Initialize Razorpay Checkout
      const options_razorpay: RazorpayCheckoutOptions = {
        key: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: orderData.name || 'ShipBees',
        description: orderData.description || 'Wallet Recharge',
        order_id: orderData.orderId,
        prefill: orderData.prefill,
        theme: orderData.theme || { color: '#4b8e40' },
        handler: async function (response: RazorpayPaymentResponse) {
          try {
            // Payment successful - confirm with backend
            await confirmRecharge({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
            })
            // Reload page to show updated balance
            window.location.reload()
          } catch (error) {
            console.error('Payment confirmation error:', error)
            alert('Payment successful but confirmation failed. Please contact support.')
          }
        },
        modal: {
          ondismiss: function () {
            // User closed the checkout without paying
            console.log('Payment cancelled by user')
          },
        },
      }

      const razorpay = new window.Razorpay(options_razorpay)
      razorpay.open()
    },
  })
