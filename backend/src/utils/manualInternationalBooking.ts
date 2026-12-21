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

export const normalizeExternalAwb = (value: unknown) =>
  String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')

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
}
