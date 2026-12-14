const normalized = (value) => String(value || '').trim().toLowerCase()

export const getAdminCourierDisplay = (order = {}) => {
  const isIcl = normalized(order.integration_type) === 'icl'
  const isDilliKing = normalized(order.integration_type) === 'dilliking'
  const storedCourier = String(order.courier_partner || '').trim()
  const courierName = isIcl && normalized(storedCourier).includes('icl')
    ? 'FedEx'
    : isDilliKing && normalized(storedCourier).includes('dilliking')
      ? 'Self Network'
      : storedCourier

  return {
    courierName,
    bookingProvider: isIcl ? 'FedEx' : isDilliKing ? 'Self Network' : '',
  }
}
