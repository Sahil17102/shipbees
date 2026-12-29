// C2C is a dashboard-supported personal-shipment classification. It is kept
// distinct from B2C/B2B and is never coerced into either commercial type.
export type IclBusinessType = 'C2C' | 'B2C' | 'B2B'

export type IclShipperDocumentType = 'GSTIN (Normal)' | 'IEC CERTIFICATE' | 'PAN Number'

// These are the only ICL combinations supported by evidence currently in
// hand: B2B/CSB4 from ICL's supplied contract sample and B2C/CSB4 from the
// provider AWB record for this ShipBees shipment. Keep this allowlist narrow.
export const ICL_SUPPORTED_BOOKING_COMBINATIONS = [
  { businessType: 'B2B', csbType: 'CSB4' },
  { businessType: 'B2C', csbType: 'CSB4' },
] as const

export const isIclBookingCombinationSupported = (businessType: unknown, csbType: unknown) =>
  ICL_SUPPORTED_BOOKING_COMBINATIONS.some((item) =>
    item.businessType === String(businessType || '').trim().toUpperCase()
    && item.csbType === String(csbType || '').trim().toUpperCase())

// Values read from the authenticated ICL customer dashboard. They describe
// dashboard controls only; they do not prove AWB API acceptance or permission.
export const ICL_DASHBOARD_BUSINESS_TYPES = ['C2C', 'B2B', 'B2C'] as const
export const ICL_DASHBOARD_CSB_TYPES = ['CSB4', 'CSB5', 'COMMERCIAL'] as const
export const ICL_DASHBOARD_GIFT_VALUES = ['SALE', 'Commercial', 'Samples not for sale'] as const
export const ICL_DASHBOARD_REPORT_TEMPLATES = [
  'B2B.rpt',
  'B2C.rpt',
  'C2C.rpt',
  'COM.rpt',
  'COMMERCIAL.rpt',
  'csb5.rpt',
  'PERSONAL.rpt',
] as const
export const ICL_DASHBOARD_SHIPPER_DOCUMENTS = [
  { value: 'GSTIN (Normal)', code: 'G' },
  { value: 'IEC CERTIFICATE', code: 'I' },
  { value: 'PAN Number', code: 'N' },
] as const
export const ICL_DASHBOARD_CONSIGNEE_DOCUMENTS = [
  'Aadhaar Number',
  'Agreement Copy',
  'BILL OF ENTRY',
  'CSBV (CUSTOMS BONDED WAREHOUSE)',
  'Driving License',
  'GSTIN (Normal)',
  'IEC CERTIFICATE',
  'Others',
  'PAN Number',
  'Passport Number',
  'Performa Invoice',
  'SHIPPING BILL',
  'TAN Number',
  'VAT',
  'Voter Id',
] as const
export const ICL_DASHBOARD_KYC_UPLOAD_TYPES = [
  { value: 'A', label: 'Aadhaar Number' },
  { value: 'E', label: 'Agreement Copy' },
  { value: 'Y', label: 'BILL OF ENTRY' },
  { value: 'W', label: 'CSBV (CUSTOMS BONDED WAREHOUSE)' },
  { value: 'DL', label: 'Driving License' },
  { value: 'G', label: 'GSTIN (Normal)' },
  { value: 'I', label: 'IEC CERTIFICATE' },
  { value: 'O', label: 'Others' },
  { value: 'N', label: 'PAN Number' },
  { value: 'P', label: 'Passport Number' },
  { value: 'K', label: 'Performa Invoice' },
  { value: 'B', label: 'SHIPPING BILL' },
  { value: 'T', label: 'TAN Number' },
  { value: 'VA', label: 'VAT' },
  { value: 'V', label: 'Voter Id' },
  { value: 'D', label: 'Document' },
] as const

// The API mapping remains unverified. This status is informational only; the
// former global gate no longer blocks seller bookings.
export const ICL_INTERNATIONAL_MAPPING_VERIFIED = false

const BUSINESS_TYPE_ALIASES: Record<string, IclBusinessType> = {
  C2C: 'C2C',
  B2C: 'B2C',
  B2B: 'B2B',
}

const exactDashboardValue = <T extends readonly string[]>(
  value: unknown,
  values: T,
  label: string,
): T[number] => {
  const candidate = String(value || '').trim()
  if ((values as readonly string[]).includes(candidate)) return candidate as T[number]
  throw new Error(`Select a verified ICL dashboard ${label}.`)
}

export const normalizeIclBusinessType = (
  value: unknown,
  commercialFlag?: unknown,
): IclBusinessType => {
  const normalized = String(value || '').trim().toUpperCase()
  const mapped = BUSINESS_TYPE_ALIASES[normalized]
  const commercial = commercialFlag === true || String(commercialFlag).toLowerCase() === 'true'

  if ((mapped === 'B2C' || mapped === 'C2C') && commercial) {
    throw new Error(`ICL business type ${mapped} cannot be marked as Commercial.`)
  }
  if (mapped) return mapped
  if (!normalized && commercial) {
    throw new Error('Select B2B explicitly; the legacy Commercial flag cannot change the shipment business type.')
  }
  if (!normalized) {
    throw new Error('Select the international business type explicitly; B2C must not be assumed.')
  }
  throw new Error(`Unsupported ICL business type: ${value}`)
}

export const normalizeIclShipperDocumentType = (value: unknown): IclShipperDocumentType => {
  const normalized = String(value || '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (normalized === 'GSTIN' || normalized === 'GSTIN (NORMAL)') return 'GSTIN (Normal)'
  if (normalized === 'IEC' || normalized === 'IEC CERTIFICATE') return 'IEC CERTIFICATE'
  if (normalized === 'PAN' || normalized === 'PAN NUMBER') return 'PAN Number'
  throw new Error('Select a verified ICL shipper identity document type.')
}

export const validateIclDashboardSelection = ({
  businessType,
  csbType,
  giftValue,
  reportTemplate,
  shipperDocumentType,
}: {
  businessType: unknown
  csbType: unknown
  giftValue: unknown
  reportTemplate: unknown
  shipperDocumentType: unknown
}) => ({
  businessType: exactDashboardValue(businessType, ICL_DASHBOARD_BUSINESS_TYPES, 'business type'),
  csbType: exactDashboardValue(csbType, ICL_DASHBOARD_CSB_TYPES, 'CSB type'),
  giftValue: exactDashboardValue(giftValue, ICL_DASHBOARD_GIFT_VALUES, 'GiftNew value'),
  reportTemplate: exactDashboardValue(reportTemplate, ICL_DASHBOARD_REPORT_TEMPLATES, 'report template'),
  shipperDocumentType: normalizeIclShipperDocumentType(shipperDocumentType),
})

export const validateIclBusinessFields = (fields: {
  businessType: IclBusinessType
  csbType: unknown
  giftValue: unknown
  reportTemplate: unknown
  shipperDocumentType: unknown
}): void => {
  validateIclDashboardSelection(fields)
  if (!isIclBookingCombinationSupported(fields.businessType, fields.csbType)) {
    throw new Error('FedEx via ICL is available only for the supported B2B/CSB4 and B2C/CSB4 combinations.')
  }
}
