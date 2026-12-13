const ICL_VENDOR_NAMES: Record<string, string> = {
  DHL: 'DHL Express',
  UPS: 'UPS',
  ARAMEX: 'Aramex',
  DILLIKING: 'DilliKing',
  FDX: 'Federal Express',
  FEDEX: 'Federal Express',
  FEDERAL: 'Federal Express',
  'FEDERAL EXPRESS': 'Federal Express',
  'FEDERAL EXPRESS CORPORATION': 'Federal Express',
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

export const getIclVendorCodeForCourier = (courierName: unknown) => {
  const normalized = String(courierName || '').trim().toLowerCase()
  if (!normalized || normalized === 'icl international') return getIclVendorCode()
  return ICL_COURIER_VENDOR_CODES[normalized] || String(courierName || '').trim()
}

export const getIclVendorDisplayName = (vendorCode = getIclVendorCode()) => {
  const normalized = String(vendorCode || '').trim().toUpperCase()
  return ICL_VENDOR_NAMES[normalized] || String(vendorCode || 'ICL International').trim()
}
