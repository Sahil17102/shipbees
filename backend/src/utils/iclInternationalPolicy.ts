export type IclBusinessType = 'B2C' | 'B2B'

export type IclKycDocumentType = 'GSTIN' | 'PAN' | 'AADHAAR' | 'DRIVING LICENCE'

// The authenticated ICL dashboard exposes labels, but neither the option
// values nor an account-level API permission response is available to ShipBees
// without a provider request.  Keep this false until ICL publishes/authorizes
// the exact request enums for this account.  This is deliberately a hard stop:
// do not turn display labels into guessed API values.
export const ICL_INTERNATIONAL_MAPPING_VERIFIED = false

const BUSINESS_TYPE_ALIASES: Record<string, IclBusinessType> = {
  B2C: 'B2C',
  B2B: 'B2B',
  COMMERCIAL: 'B2B',
}
const CSB_TYPES = new Set(['CSB3', 'CSB4', 'CSB5'])

// These are the values exposed by ShipBees' ICL form and observed in ICL's
// validation messages. They are deliberately allow-listed; no fallback value
// is guessed or retried against the provider.
const EXPORT_REASONS: Record<IclBusinessType, Set<string>> = {
  B2C: new Set(['DOCUMENTS', 'FREE TRADE SAMPLE', 'GIFT', 'SAMPLE']),
  B2B: new Set(['SALE OF GOODS', 'E-COMMERCE GOODS']),
}

const KYC_DOCUMENTS: Record<IclBusinessType, Set<IclKycDocumentType>> = {
  B2C: new Set(['GSTIN', 'PAN', 'AADHAAR', 'DRIVING LICENCE']),
  // The provider explicitly rejected PAN for BusinessType=B2B in the live
  // response. B2B is therefore restricted to the business GSTIN document.
  B2B: new Set(['GSTIN']),
}

export const normalizeIclBusinessType = (
  value: unknown,
  commercialFlag?: unknown,
): IclBusinessType => {
  const normalized = String(value || '').trim().toUpperCase()
  const mapped = BUSINESS_TYPE_ALIASES[normalized]
  const commercial = commercialFlag === true || String(commercialFlag).toLowerCase() === 'true'

  if (mapped && mapped === 'B2C' && commercial) {
    throw new Error('ICL business type B2C cannot be marked as Commercial.')
  }
  if (mapped) return mapped
  if (!normalized && commercial) return 'B2B'
  if (!normalized) return 'B2C'
  throw new Error(`Unsupported ICL business type: ${value}`)
}

export const normalizeIclKycDocumentType = (value: unknown): IclKycDocumentType => {
  const normalized = String(value || '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (normalized.includes('GST')) return 'GSTIN'
  if (normalized.includes('PAN')) return 'PAN'
  if (normalized.includes('AADHAAR') || normalized.includes('ADHAR')) return 'AADHAAR'
  if (normalized.includes('DRIVING') || normalized === 'DL') return 'DRIVING LICENCE'
  throw new Error('Select a supported ICL shipper KYC document type.')
}

export const validateIclBusinessFields = ({
  businessType,
  csbType,
  exportReason,
  kycDocumentType,
}: {
  businessType: IclBusinessType
  csbType: unknown
  exportReason: unknown
  kycDocumentType: unknown
}) => {
  if (!ICL_INTERNATIONAL_MAPPING_VERIFIED) {
    throw new Error(
      'ICL international booking is blocked until the dashboard values are verified against the account API mapping. No provider request was made.',
    )
  }
  const normalizedCsb = String(csbType || '').trim().toUpperCase()
  if (!CSB_TYPES.has(normalizedCsb)) {
    throw new Error('Select a supported ICL CSB type (CSB3, CSB4 or CSB5).')
  }
  if (businessType === 'B2C' && normalizedCsb === 'CSB5') {
    throw new Error('ICL B2C shipments cannot use commercial CSB-V.')
  }
  if (businessType === 'B2B' && normalizedCsb === 'CSB4') {
    throw new Error('ICL B2B shipments cannot use e-commerce CSB-IV.')
  }

  const normalizedReason = String(exportReason || '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (!EXPORT_REASONS[businessType].has(normalizedReason)) {
    throw new Error(`Export reason ${normalizedReason || '(missing)'} is not supported for ICL ${businessType}.`)
  }

  const normalizedKyc = normalizeIclKycDocumentType(kycDocumentType)
  if (!KYC_DOCUMENTS[businessType].has(normalizedKyc)) {
    throw new Error(`KYC document ${normalizedKyc} is not supported for ICL ${businessType}.`)
  }

  return {
    csbType: normalizedCsb,
    exportReason: normalizedReason,
    kycDocumentType: normalizedKyc,
  }
}
