import { createHash } from 'crypto'

export const validateIclAuthorizationClaim = (input: {
  status: string; expiresAt: Date | string; approvedCharge: number; actualCharge: number; snapshotMatches: boolean; hasAwb: boolean
}, now = new Date()) => {
  if (input.status !== 'approved') throw new Error('Authorization is expired or already used.')
  if (new Date(input.expiresAt).getTime() <= now.getTime()) throw new Error('Authorization is expired or already used.')
  if (input.hasAwb) throw new Error('Order already has an AWB.')
  if (!input.snapshotMatches) throw new Error('Order changed after approval.')
  if (Math.abs(input.approvedCharge - input.actualCharge) >= 0.005) throw new Error('Current charge does not match the approved cap.')
  return true
}

const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, stable(item)]))
}

export const hashIclBookingSnapshot = (order: Record<string, unknown>) => createHash('sha256')
  .update(JSON.stringify(stable({
    id: order.id,
    user_id: order.user_id,
    order_number: order.order_number,
    order_status: order.order_status,
    shipment_scope: order.shipment_scope,
    international_details: order.international_details,
    invoice_number: order.invoice_number,
    invoice_date: order.invoice_date,
    invoice_amount: order.invoice_amount,
    order_amount: order.order_amount,
    order_type: order.order_type,
    products: order.products,
    weight: order.weight,
    length: order.length,
    breadth: order.breadth,
    height: order.height,
    pickup_details: order.pickup_details,
    buyer_name: order.buyer_name,
    buyer_phone: order.buyer_phone,
    buyer_email: order.buyer_email,
    address_line_1: order.address_line_1,
    address_line_2: order.address_line_2,
    city: order.city,
    state: order.state,
    country: order.country,
    pincode: order.pincode,
  })))
  .digest('hex')

export const makeIclProviderSummary = (body: any) => {
  const response = body?.Response || {}
  const redact = (value: unknown) => String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\b(?:\+?\d[\d ()-]{7,}\d)\b/g, '[phone]')
    .replace(/\b(?:password|token|secret)\s*[:=]\s*[^,;\s]+/gi, '[credential]')
    .slice(0, 1000)
  const descriptions = Array.isArray(response.Error)
    ? response.Error.map((item: any) => redact(item?.Description).trim()).filter(Boolean).join('; ')
    : ''
  return {
    responseCode: String(response.ResponseCode || '').slice(0, 40),
    status: String(response.Status || '').slice(0, 40),
    errorCode: String(response.ErrorCode ?? '').slice(0, 40),
    apiStatus: redact(response.APIStatus).slice(0, 160),
    apiError: redact(response.APIError).slice(0, 500),
    rejectionReason: redact(descriptions || response.APIError || response.APIStatus),
    awbNumber: String(response.AWBNo || '').slice(0, 100),
    customerReference: String(response.RefNo || '').slice(0, 50),
    duplicateReference: response.RefNoExists === true || ['1', 'true', 'y', 'yes'].includes(String(response.RefNoExists ?? '').toLowerCase()),
  }
}

export const makeIclReviewDetails = (value: unknown): Record<string, unknown> => {
  const details = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const allowed = ['businessType', 'csbType', 'invoiceFormat', 'invoiceTerms', 'exportReason', 'documentType', 'documentNumber', 'consigneeDocumentType', 'consigneeDocumentNumber', 'commercial', 'isCommercial', 'requiredPerforma', 'originCode', 'courier', 'service', 'product', 'currency', 'shipmentValue', 'pieces', 'length', 'breadth', 'height']
  return {
    ...Object.fromEntries(allowed.filter((key) => details[key] !== undefined).map((key) => [key, details[key]])),
    kycDocumentType: details.kycDocumentType || null,
    kycDocumentUploaded: Boolean(details.kycObjectKey),
  }
}
