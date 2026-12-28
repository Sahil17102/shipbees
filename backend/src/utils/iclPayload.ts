import { ICL_DOCUMENTED_NESTED_FIELDS, ICL_DOCUMENTED_REQUEST_FIELDS } from './iclContract'
import fileType from 'file-type'
import { ICL_DASHBOARD_KYC_UPLOAD_TYPES } from './iclInternationalPolicy'

export const ICL_ADDRESS_LINE_LIMIT = 35

const documentedObjectFields = ['additionalInfo', 'Buyerdetails', 'ManifestGstDetails', 'fedexSpecial', 'upsSpecial']
const ICL_KYC_IMAGE_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
}

export type IclKycDocumentReader = (key: string, sellerId: string) => Promise<Buffer>

/** Validate an authenticated seller upload already held in request memory. */
export const buildIclKycPayloadFieldsFromBuffer = async ({
  documentType,
  sellerId,
  authenticatedSellerId,
  bytes,
  expectedContentType,
  expectedSize,
}: {
  documentType: string
  sellerId: string
  authenticatedSellerId: string
  bytes: Buffer
  expectedContentType: string
  expectedSize: number
}) => {
  const selectedType = ICL_DASHBOARD_KYC_UPLOAD_TYPES.find((item) => item.value === documentType)
  if (!selectedType) throw new Error('Select a documented ICL KYC document type.')
  if (!sellerId.trim() || sellerId !== authenticatedSellerId) {
    throw new Error('The ICL KYC document belongs to a different seller.')
  }
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > 10 * 1024 * 1024) {
    throw new Error('The ICL KYC document is empty or exceeds the 10 MB limit.')
  }
  if (!Number.isFinite(expectedSize) || expectedSize !== bytes.length) {
    throw new Error('The ICL KYC document size does not match its validated upload metadata.')
  }

  const detected = await fileType.fromBuffer(bytes)
  const imageType = detected ? ICL_KYC_IMAGE_TYPES[detected.mime] : undefined
  if (!detected || !imageType || detected.mime !== expectedContentType.toLowerCase()) {
    throw new Error('The ICL KYC document format does not match its validated upload metadata.')
  }

  const apiDocumentType = selectedType.value === 'K' ? 'PERFORMA Invoice' : selectedType.label
  return {
    KYCDocumentType: apiDocumentType,
    KYCImage: bytes.toString('base64'),
    ImageType: imageType,
  }
}

/**
 * Convert a seller-owned, already privacy-checked uploaded document into the
 * documented ICL KYC fields. File bytes stay in memory and are never logged.
 */
export const buildIclKycPayloadFields = async ({
  documentType,
  objectKey,
  sellerId,
  expectedContentType,
  expectedSize,
}: {
  documentType: string
  objectKey: string
  sellerId: string
  expectedContentType: string
  expectedSize: number
}, readDocument: IclKycDocumentReader) => {
  if (!ICL_DASHBOARD_KYC_UPLOAD_TYPES.some((item) => item.value === documentType)) {
    throw new Error('Select a documented ICL KYC document type.')
  }
  if (!objectKey.trim() || !sellerId.trim()) throw new Error('A seller-owned ICL KYC document is required.')

  const bytes = await readDocument(objectKey, sellerId)
  try {
    return await buildIclKycPayloadFieldsFromBuffer({
      documentType,
      sellerId,
      authenticatedSellerId: sellerId,
      bytes,
      expectedContentType,
      expectedSize,
    })
  } finally {
    // The encoded request field is the only copy retained for the provider call.
    bytes.fill(0)
  }
}

type IclKnownPayloadFieldsInput = {
  csbType: string
  destinationCode: string
  formDetails?: Record<string, unknown>
  consignee: {
    name?: unknown
    contact?: unknown
    address1?: unknown
    address2?: unknown
    postalCode?: unknown
    city?: unknown
    state?: unknown
    telephone?: unknown
    mobile?: unknown
    email?: unknown
    iecNumber?: unknown
  }
}

const asText = (value: unknown) => String(value ?? '').trim()
const readDocumentedValue = (
  details: Record<string, unknown> | undefined,
  field: string,
  section?: string,
) => {
  const nested = section && details?.[section] && typeof details[section] === 'object'
    ? details[section] as Record<string, unknown>
    : undefined
  return asText(nested?.[field] ?? details?.[field])
}
const readNumericFlag = (details: Record<string, unknown> | undefined, field: string) => {
  const value = asText(details?.[field])
  return value === '0' || value === '1' ? Number(value) : undefined
}

/**
 * Build only the ICL fields whose source is explicit in the existing seller
 * form or whose disabled-feature defaults are present in the sanitized
 * contract fixture. Customs and invoice mappings stay out of this helper.
 */
export const buildIclKnownPayloadFields = ({ csbType, destinationCode, consignee, formDetails }: IclKnownPayloadFieldsInput) => ({
  CSBType: asText(csbType),
  CompanyCode: '',
  ExportReason: readDocumentedValue(formDetails, 'exportReason'),
  IsCommercial: readNumericFlag(formDetails, 'isCommercial'),
  Selfinvoice: formDetails?.selfInvoice === true ? 1 : formDetails?.selfInvoice === false ? 0 : undefined,
  RequiredPerforma: formDetails?.requiredPerforma === true ? 'Y' : '',
  RequiredLable: formDetails?.requiredLabel === false ? '' : 'Y',
  Buyerdetails: {
    DestinationCode: asText(destinationCode),
    Name: asText(consignee.name),
    Person: asText(consignee.contact || consignee.name),
    Address1: asText(consignee.address1),
    Address2: asText(consignee.address2),
    PinCode: asText(consignee.postalCode),
    City: asText(consignee.city),
    State: asText(consignee.state),
    Telephone: asText(consignee.telephone),
    Mobile: asText(consignee.mobile),
    Email: asText(consignee.email),
    countryCode: asText(destinationCode),
    IECNo: asText(consignee.iecNumber),
  },
  // Keep documented financial/customs fields structurally present while
  // sourcing values only from this shipment's explicit form data. Blank
  // values remain subject to the existing booking guard and are never
  // substituted with sample customs values.
  additionalInfo: {
    discount: readDocumentedValue(formDetails, 'discount', 'additionalInfo'),
    Freight_Charges: readDocumentedValue(formDetails, 'Freight_Charges', 'additionalInfo'),
    Insurance: readDocumentedValue(formDetails, 'Insurance', 'additionalInfo'),
    Other_charges: readDocumentedValue(formDetails, 'Other_charges', 'additionalInfo'),
    SpecifyCharges: readDocumentedValue(formDetails, 'SpecifyCharges', 'additionalInfo'),
  },
  ManifestGstDetails: {
    GST_Invoice: readDocumentedValue(formDetails, 'GST_Invoice', 'manifestGstDetails'),
    LUTIGST: readDocumentedValue(formDetails, 'LUTIGST', 'manifestGstDetails'),
    TotalIGST: readDocumentedValue(formDetails, 'TotalIGST', 'manifestGstDetails'),
    BankADCode: readDocumentedValue(formDetails, 'BankADCode', 'manifestGstDetails'),
    BankAccount: readDocumentedValue(formDetails, 'BankAccount', 'manifestGstDetails'),
    BankIFSC: readDocumentedValue(formDetails, 'BankIFSC', 'manifestGstDetails'),
    LUTNumber: readDocumentedValue(formDetails, 'LUTNumber', 'manifestGstDetails'),
    ExchangeRate: readDocumentedValue(formDetails, 'ExchangeRate', 'manifestGstDetails'),
    Firm: readDocumentedValue(formDetails, 'Firm', 'manifestGstDetails'),
    NFEI: readDocumentedValue(formDetails, 'NFEI', 'manifestGstDetails'),
    PayofIGST: readDocumentedValue(formDetails, 'PayofIGST', 'manifestGstDetails'),
    ECommerce: readDocumentedValue(formDetails, 'ECommerce', 'manifestGstDetails'),
    MEISScheme: readDocumentedValue(formDetails, 'MEISScheme', 'manifestGstDetails'),
    Format: asText(csbType),
    IECNo: readDocumentedValue(formDetails, 'IECNo', 'manifestGstDetails'),
  },
  fedexSpecial: {
    chkDangerousgd: '0', Dangergd: '', chkDryIce: '0', Totalwt: '0',
    chkSatdelv: '0', satddil: '', chkAlcohol: '0', AlcoholPck: '', AlcoholCnt: '',
    FdxBillShipmentTo: '', ShipmentChargesAccountNo: '', fdxPaidBy: '',
    DutiesPaymentAccountNo: '',
    bsobroker: {
      chkBSOBroker: '0', bsobrokername: '', bsocontactname: '', country_code: '',
      bso_address1: '', bso_statecode: '', bso_city: '', bso_postalcode: '', bso_phoneno: '',
    },
  },
  upsSpecial: {
    chkInsuCvrg: '0', Insurance_value: '0', UPSBillShipmentTo: '',
    UPSShipmentChargesAccountNo: '', UPSPostalCode: '', UPSCountryCode: '',
  },
})

/** B2C international form and order storage carry package weight in grams. */
export const iclWeightKgFromStoredGrams = (value: unknown) => {
  const grams = Number(value ?? 0)
  if (!Number.isFinite(grams) || grams <= 0) return 0
  return Number((grams / 1000).toFixed(3))
}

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
  if (Number(payload?.Selfinvoice) === 1) {
    throw new Error('ICL Selfinvoice=1 remains blocked until its production mapping is verified.')
  }
  const missingKycFields = ['KYCDocumentType', 'KYCImage', 'ImageType'].filter(
    (field) => !String(payload?.[field] ?? '').trim(),
  )
  if (missingKycFields.length) {
    throw new Error(`ICL booking requires the uploaded KYC document fields: ${missingKycFields.join(', ')}`)
  }
  const kycImage = String(payload?.KYCImage || '').trim()
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(kycImage)) {
    throw new Error('ICL KYCImage must contain the uploaded document as base64 data.')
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
