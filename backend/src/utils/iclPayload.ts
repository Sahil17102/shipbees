export const ICL_ADDRESS_LINE_LIMIT = 35

export const validateIclAwbPayload = (payload: Record<string, any>) => {
  const required = [
    'CustomerRefNo', 'OriginName', 'DestinationName', 'ShipperName', 'ShipperAdd1',
    'ShipperCity', 'ShipperState', 'ShipperPin', 'ConsigneeName', 'ConsigneeAdd1',
    'ConsigneeCity', 'ConsigneeState', 'ConsigneePin', 'VendorName', 'ServiceName',
    'ProductCode', 'Pieces', 'Weight', 'Content', 'Currency', 'ShipmentValue',
  ]
  const missing = required.filter((field) => !String(payload?.[field] ?? '').trim())
  if (missing.length) throw new Error(`Missing required ICL fields: ${missing.join(', ')}`)
  if (!Array.isArray(payload?.Dimensions) || payload.Dimensions.length === 0) {
    throw new Error('At least one Dimensions entry is required')
  }
  if (!String(payload?.DocumentType || '').trim() || !String(payload?.DocumentNumber || '').trim()) {
    throw new Error('ICL bookings require the shipper identity document type and number')
  }
  for (const field of ['ShipperAdd1', 'ShipperAdd2', 'ConsigneeAdd1', 'ConsigneeAdd2']) {
    if (String(payload?.[field] || '').length > ICL_ADDRESS_LINE_LIMIT) {
      throw new Error(`ICL ${field} cannot exceed ${ICL_ADDRESS_LINE_LIMIT} characters`)
    }
  }
  if (Number(payload?.Selfinvoice) === 1 || payload?.KYCDocumentType || payload?.KYCImage) {
    throw new Error(
      'ICL self-invoice, KYC upload and invoice-document API fields are not verified and must remain separate.',
    )
  }
}

export const splitIclAddress = (...parts: unknown[]) => {
  let remaining = parts
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(', ')
    .replace(/\s+/g, ' ')

  const takeLine = () => {
    if (remaining.length <= ICL_ADDRESS_LINE_LIMIT) {
      const line = remaining
      remaining = ''
      return line
    }

    let splitAt = remaining.lastIndexOf(' ', ICL_ADDRESS_LINE_LIMIT + 1)
    if (splitAt <= 0) splitAt = ICL_ADDRESS_LINE_LIMIT
    const line = remaining.slice(0, splitAt).replace(/[\s,]+$/, '')
    remaining = remaining.slice(splitAt).replace(/^[\s,]+/, '')
    return line
  }

  return {
    line1: takeLine(),
    line2: takeLine(),
  }
}
