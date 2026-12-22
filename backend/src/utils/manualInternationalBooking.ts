import { createHash } from 'crypto'

export const MANUAL_INTERNATIONAL_STATUSES = [
  'pending_admin_review',
  'needs_correction',
  'rejected',
  'awb_attached',
  'financial_approved',
  'confirmed',
  'cancelled',
] as const

export type ManualInternationalStatus = (typeof MANUAL_INTERNATIONAL_STATUSES)[number]
export const MANUAL_LABEL_URL_EXPIRY_SECONDS = 5 * 60

const ALLOWED_TRANSITIONS: Record<ManualInternationalStatus, ManualInternationalStatus[]> = {
  pending_admin_review: ['needs_correction', 'rejected', 'awb_attached', 'cancelled'],
  needs_correction: ['pending_admin_review', 'rejected', 'cancelled'],
  rejected: ['pending_admin_review'],
  awb_attached: ['awb_attached', 'financial_approved', 'cancelled'],
  financial_approved: ['awb_attached', 'confirmed', 'cancelled'],
  confirmed: [],
  cancelled: ['pending_admin_review'],
}

export const assertManualInternationalTransition = (from: string, to: ManualInternationalStatus) => {
  if (!ALLOWED_TRANSITIONS[from as ManualInternationalStatus]?.includes(to)) {
    throw new Error(`Invalid manual booking transition: ${from} -> ${to}`)
  }
}

export const normalizeExternalAwb = (value: unknown) =>
  String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, canonicalize(item)]))
  }
  return value ?? null
}

export const createManualInternationalShipmentHash = (order: Record<string, any>) => {
  const snapshot = {
    buyerName: order.buyer_name, buyerPhone: order.buyer_phone, buyerEmail: order.buyer_email,
    address: order.address, addressLine1: order.address_line_1, addressLine2: order.address_line_2,
    locality: order.address_locality, landmark: order.address_landmark, city: order.city,
    state: order.state, country: order.country, pincode: order.pincode,
    products: order.products, weight: order.weight, length: order.length, breadth: order.breadth, height: order.height,
    orderType: order.order_type, orderAmount: order.order_amount, invoiceNumber: order.invoice_number,
    invoiceDate: order.invoice_date, invoiceAmount: order.invoice_amount,
    pickupDetails: order.pickup_details, rtoDetails: order.rto_details,
    internationalDetails: order.international_details,
  }
  return createHash('sha256').update(JSON.stringify(canonicalize(snapshot))).digest('hex')
}

export const calculateSellerCharge = (freightInput: unknown, gstPercentInput: unknown) => {
  const freight = Math.round(Number(freightInput) * 100) / 100
  const gstPercent = Math.round(Number(gstPercentInput) * 100) / 100
  if (!Number.isFinite(freight) || freight < 0) throw new Error('Freight amount must be zero or greater')
  if (!Number.isFinite(gstPercent) || gstPercent < 0 || gstPercent > 100) {
    throw new Error('GST percent must be between 0 and 100')
  }
  const gstAmount = Math.round(freight * gstPercent) / 100
  return { freight, gstPercent, gstAmount, total: Math.round((freight + gstAmount) * 100) / 100 }
}

const OFFICIAL_TRACKING_DOMAINS: Record<string, string[]> = {
  icl: ['iclinternational.in'],
  fedex: ['fedex.com'],
  dhl: ['dhl.com'],
  ups: ['ups.com'],
}
export const SUPPORTED_MANUAL_INTERNATIONAL_PROVIDERS = Object.freeze(Object.keys(OFFICIAL_TRACKING_DOMAINS))

export const validateOfficialTrackingUrl = (providerInput: unknown, value: unknown) => {
  const raw = String(value || '').trim()
  if (!raw) return null
  let parsed: URL
  try { parsed = new URL(raw) } catch { throw new Error('Tracking URL must be a valid HTTPS URL') }
  if (parsed.protocol !== 'https:') throw new Error('Tracking URL must use HTTPS')
  const provider = String(providerInput || '').trim().toLowerCase()
  const allowed = OFFICIAL_TRACKING_DOMAINS[provider] || []
  const host = parsed.hostname.toLowerCase()
  if (!allowed.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
    throw new Error(`Tracking URL is not on a verified official ${provider || 'provider'} domain`)
  }
  return parsed.toString()
}

export const assertPdfLabel = (file?: { buffer?: Buffer; mimetype?: string; size?: number }) => {
  if (!file?.buffer?.length) throw new Error('A genuine PDF shipping label is required')
  if (file.mimetype !== 'application/pdf') throw new Error('Shipping label must be a PDF')
  if ((file.size || file.buffer.length) > 10 * 1024 * 1024) throw new Error('Shipping label must be 10 MB or smaller')
  if (file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('Uploaded file is not a valid PDF')
  if (!file.buffer.subarray(Math.max(0, file.buffer.length - 2048)).toString('latin1').includes('%%EOF')) {
    throw new Error('Uploaded PDF is incomplete')
  }
}
