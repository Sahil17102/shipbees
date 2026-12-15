import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from '../components/UI/Toast'
import { confirmRecharge } from '../api/wallet.api'

export default function GlobalRedirectHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const status = params.get('status')
    const walletOrderId = params.get('wallet_order_id') || params.get('order_id')

    if (walletOrderId) {
      void confirmRecharge({ orderId: walletOrderId }).then(() => {
        toast.open({ message: 'Wallet recharge successful 🎉', severity: 'success' })
        window.location.reload()
      }).catch(() => {
        toast.open({ message: 'Payment is still being confirmed. Please refresh shortly.', severity: 'info' })
      })
    } else if (status === 'success') {
      toast.open({ message: 'Wallet recharge successful 🎉', severity: 'success' })
    } else if (status === 'failure') {
      toast.open({ message: 'Wallet recharge failed ❌', severity: 'error' })
    }

    // Clean up query param so refresh doesn't trigger toast again
    if (status || walletOrderId) {
      navigate(location.pathname, { replace: true })
    }
  }, [location, navigate])

  return null
}
