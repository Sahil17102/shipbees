import { ICL_DOCUMENTED_NESTED_FIELDS, ICL_DOCUMENTED_REQUEST_FIELDS } from './iclContract'

export const ICL_ADDRESS_LINE_LIMIT = 35

const documentedObjectFields = ['additionalInfo', 'Buyerdetails', 'ManifestGstDetails', 'fedexSpecial', 'upsSpecial']

export const validateIclDocumentedMockFixture = (payload: Record<string, any>) => {
  const missing = ICL_DOCUMENTED_REQUEST_FIELDS.filter((field) => !(field in payload))
  if (missing.length) throw new Error(`Documented ICL fixture is missing fields: ${missing.join(', ')}`)
  for (const field of documentedObjectFields) {
    if (!payload[field] || typeof payload[field] !== 'object' || Array.isArray(payload[field])) {
      throw new Error(`Documented ICL fixture ${field} must be an object`)
    }
  }
  if (!Array.isArray(payload.Dimensions) || payload.Dimensions.length === 0) {
    throw new Error('Documented ICL fixture Dimensions must be a non-empty array')
  }
  const nestedValues: Record<string, any> = {
    Dimensions: payload.Dimensions[0],
    additionalInfo: payload.additionalInfo,
    Buyerdetails: payload.Buyerdetails,
    ManifestGstDetails: payload.ManifestGstDetails,
    fedexSpecial: payload.fedexSpecial,
    bsobroker: payload.fedexSpecial?.bsobroker,
    upsSpecial: payload.upsSpecial,
  }
  for (const [section, fields] of Object.entries(ICL_DOCUMENTED_NESTED_FIELDS)) {
    const absent = fields.filter((field) => !(field in (nestedValues[section] || {})))
    if (absent.length) throw new Error(`Documented ICL fixture ${section} is missing fields: ${absent.join(', ')}`)
  }
  if (typeof payload.IsCommercial !== 'number' || typeof payload.Selfinvoice !== 'number') {
    throw new Error('Documented ICL IsCommercial and Selfinvoice fields must be numbers')
  }
  if (payload.Buisness_Type !== 'B2B' || payload.CSBType !== 'CSB4') {
    throw new Error('Original ICL document verifies only the B2B/CSB4 mock combination')
  }
  if (payload.ExportReason !== 'FREE TRADE SAMPLE') {
    throw new Error('Original ICL mock fixture export reason must match the documented sample')
  }
}

export const validateIclAwbPayload = (payload: Record<string, any>) => {
  const bookingContractFields = ICL_DOCUMENTED_REQUEST_FIELDS.filter(
    (field) => !['UserId', 'Password', 'CustomerCode'].includes(field),
  )
  const absent = bookingContractFields.filter((field) => !(field in payload))
  if (absent.length) throw new Error(`ICL payload does not implement documented fields: ${absent.join(', ')}`)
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
  for (const field of documentedObjectFields) {
    if (!payload[field] || typeof payload[field] !== 'object' || Array.isArray(payload[field])) {
      throw new Error(`ICL ${field} must be an object`)
    }
  }
  if (typeof payload.IsCommercial !== 'number' || typeof payload.Selfinvoice !== 'number') {
    throw new Error('ICL IsCommercial and Selfinvoice must use documented numeric types')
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
  if (String(payload?.ExportReason || '').trim().toUpperCase() === 'FREE TRADE SAMPLE') {
    throw new Error('FREE TRADE SAMPLE is restricted to the documented mock fixture and cannot be used for a real commercial booking.')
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
