const normalized = (value) => String(value || '').trim().toLowerCase()

export const getAdminCourierDisplay = (order = {}) => {
  const isIcl = normalized(order.integration_type) === 'icl'
  const storedCourier = String(order.courier_partner || '').trim()
  const courierName = isIcl && normalized(storedCourier).includes('icl')
    ? 'FedEx'
    : storedCourier

  return {
    courierName,
    bookingProvider: isIcl ? 'FedEx' : '',
  }
}
