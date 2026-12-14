const ICL_VENDOR_NAMES: Record<string, string> = {
  DHL: 'DHL Express',
  UPS: 'UPS',
  ARAMEX: 'Aramex',
  DILLIKING: 'DilliKing',
  FDX: 'FedEx',
  FEDEX: 'FedEx',
  FEDERAL: 'FedEx',
  'FEDERAL EXPRESS': 'FedEx',
  'FEDERAL EXPRESS CORPORATION': 'FedEx',
}

const ICL_COURIER_VENDOR_CODES: Record<string, string> = {
  'dhl express': 'DHL',
  fedex: 'FDX',
  'federal express': 'FDX',
  ups: 'UPS',
  aramex: 'ARAMEX',
  dilliking: 'DILLIKING',
}

export const getIclVendorCode = () => String(process.env.ICL_VENDOR_NAME || 'FDX').trim()

export const getInternationalCourierDisplayName = (courierName: unknown) => {
  const value = String(courierName || '').trim()
  const normalized = value.toLowerCase()
  if (normalized === 'icl international') return 'FedEx'
  if (normalized === 'dilliking' || normalized === 'dilliking international') return 'Self Network'
  return value
}

export const getIclVendorCodeForCourier = (courierName: unknown) => {
  const normalized = String(courierName || '').trim().toLowerCase()
  if (!normalized || normalized === 'icl international') return getIclVendorCode()
  return ICL_COURIER_VENDOR_CODES[normalized] || String(courierName || '').trim()
}

export const getIclVendorDisplayName = (vendorCode = getIclVendorCode()) => {
  const normalized = String(vendorCode || '').trim().toUpperCase()
  return ICL_VENDOR_NAMES[normalized] || String(vendorCode || 'FedEx').trim()
}
