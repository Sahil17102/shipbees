export const ICL_BUSINESS_TYPES = ['C2C', 'B2C', 'B2B'] as const
export const ICL_CSB_TYPES = ['CSB4', 'CSB5', 'COMMERCIAL'] as const
export const ICL_GIFT_VALUES = ['SALE', 'Commercial', 'Samples not for sale'] as const
export const ICL_REPORT_TEMPLATES = [
  'B2B.rpt', 'B2C.rpt', 'C2C.rpt', 'COM.rpt', 'COMMERCIAL.rpt', 'csb5.rpt', 'PERSONAL.rpt',
] as const
export const ICL_SHIPPER_DOCUMENTS = ['GSTIN (Normal)', 'IEC CERTIFICATE', 'PAN Number'] as const
export const ICL_PRODUCT_CODES = ['SPX'] as const
export const ICL_INVOICE_TERMS = ['CFR', 'CIF', 'DDU', 'DDP'] as const
export const ICL_SUPPORTED_BOOKING_COMBINATIONS = [
  { businessType: 'B2B', csbType: 'CSB4' },
  { businessType: 'B2C', csbType: 'CSB4' },
] as const

export const isIclBookingCombinationSupported = (businessType: unknown, csbType: unknown) =>
  ICL_SUPPORTED_BOOKING_COMBINATIONS.some((item) =>
    item.businessType === String(businessType || '').trim().toUpperCase()
    && item.csbType === String(csbType || '').trim().toUpperCase())
export const ICL_CONSIGNEE_DOCUMENTS = [
  'Aadhaar Number', 'Agreement Copy', 'BILL OF ENTRY', 'CSBV (CUSTOMS BONDED WAREHOUSE)',
  'Driving License', 'GSTIN (Normal)', 'IEC CERTIFICATE', 'Others', 'PAN Number',
  'Passport Number', 'Performa Invoice', 'SHIPPING BILL', 'TAN Number', 'VAT', 'Voter Id',
] as const
export const ICL_KYC_DOCUMENT_TYPES = [
  { value: 'A', label: 'Aadhaar Number' }, { value: 'E', label: 'Agreement Copy' },
  { value: 'Y', label: 'BILL OF ENTRY' }, { value: 'W', label: 'CSBV (CUSTOMS BONDED WAREHOUSE)' },
  { value: 'DL', label: 'Driving License' }, { value: 'G', label: 'GSTIN (Normal)' },
  { value: 'I', label: 'IEC CERTIFICATE' }, { value: 'O', label: 'Others' },
  { value: 'N', label: 'PAN Number' }, { value: 'P', label: 'Passport Number' },
  { value: 'K', label: 'Performa Invoice' }, { value: 'B', label: 'SHIPPING BILL' },
  { value: 'T', label: 'TAN Number' }, { value: 'VA', label: 'VAT' },
  { value: 'V', label: 'Voter Id' }, { value: 'D', label: 'Document' },
] as const

export type InternationalFormValues = Record<string, unknown>

const text = (value: unknown) => String(value ?? '').trim()
const optionalText = (value: unknown) => text(value) || ''

/** International order form state and B2C order storage both use grams. */
export const internationalStoredGramsToKgInput = (grams: unknown) => Number(grams || 0) / 1000
export const internationalKgInputToStoredGrams = (kilograms: unknown) => Number(kilograms || 0) * 1000

/** Stable seller-to-backend shape. It carries selected facts without inferring ICL enums. */
export const serializeInternationalFormDetails = (values: InternationalFormValues) => ({
  selfInvoice: values.internationalSelfInvoice === true,
  isCommercial: optionalText(values.iclIsCommercial),
  requiredPerforma: values.internationalRequiredPerforma === true,
  requiredLabel: values.internationalRequiredLabel === true,
  consigneeContactName: optionalText(values.consigneeContactName),
  consigneeTelephone: optionalText(values.consigneeTelephone),
  consigneeIecNumber: optionalText(values.consigneeIecNumber),
  consigneeDocumentType: optionalText(values.consigneeDocumentType),
  consigneeDocumentNumber: optionalText(values.consigneeDocumentNumber),
  shipmentReference: optionalText(values.shipmentReference),
  shipmentContent: optionalText(values.shipmentContent),
  shipmentInstruction: optionalText(values.shipmentInstruction),
  kycDocumentType: optionalText(values.internationalKycDocumentType),
  kycObjectKey: optionalText(values.internationalKycObjectKey),
  kycFileName: optionalText(values.internationalKycFileName),
  kycContentType: optionalText(values.internationalKycContentType),
  kycSize: Number(values.internationalKycSize || 0),
  additionalInfo: {
    discount: optionalText(values.iclDiscount),
    Freight_Charges: optionalText(values.iclFreightCharges),
    Insurance: optionalText(values.iclInsurance),
    Other_charges: optionalText(values.iclOtherCharges),
    SpecifyCharges: optionalText(values.iclSpecifyCharges),
  },
  manifestGstDetails: {
    GST_Invoice: optionalText(values.iclGstInvoice),
    LUTIGST: optionalText(values.iclLutIgst),
    TotalIGST: optionalText(values.iclTotalIgst),
    BankADCode: optionalText(values.iclBankAdCode),
    BankAccount: optionalText(values.iclBankAccount),
    BankIFSC: optionalText(values.iclBankIfsc),
    LUTNumber: optionalText(values.iclLutNumber),
    ExchangeRate: optionalText(values.iclExchangeRate),
    Firm: optionalText(values.iclFirm),
    NFEI: optionalText(values.iclNfei),
    PayofIGST: optionalText(values.iclPayOfIgst),
    ECommerce: optionalText(values.iclECommerce),
    MEISScheme: optionalText(values.iclMeisScheme),
    IECNo: optionalText(values.iclManifestIecNumber),
  },
})

export const validateInternationalBookingForm = (values: InternationalFormValues) => {
  const errors: Array<{ field: string; message: string }> = []
  const requireValue = (field: string, label: string) => {
    if (!text(values[field])) errors.push({ field, message: `${label} is required` })
  }

  requireValue('internationalBusinessType', 'Business Type')
  if (!ICL_BUSINESS_TYPES.includes(text(values.internationalBusinessType).toUpperCase() as (typeof ICL_BUSINESS_TYPES)[number])) {
    errors.push({ field: 'internationalBusinessType', message: 'Select C2C, B2C, or B2B' })
  }
  requireValue('internationalCsbType', 'CSB type')
  if (!ICL_CSB_TYPES.includes(text(values.internationalCsbType) as (typeof ICL_CSB_TYPES)[number])) {
    errors.push({ field: 'internationalCsbType', message: 'Select a listed ICL dashboard CSB type' })
  }
  requireValue('exportReason', 'GiftNew / export reason')
  if (!ICL_GIFT_VALUES.includes(text(values.exportReason) as (typeof ICL_GIFT_VALUES)[number])) {
    errors.push({ field: 'exportReason', message: 'Select a listed ICL dashboard GiftNew value' })
  }
  requireValue('internationalInvoiceFormat', 'Invoice report format')
  if (!ICL_REPORT_TEMPLATES.includes(text(values.internationalInvoiceFormat) as (typeof ICL_REPORT_TEMPLATES)[number])) {
    errors.push({ field: 'internationalInvoiceFormat', message: 'Select a listed ICL dashboard report template' })
  }
  if (!ICL_PRODUCT_CODES.includes(text(values.internationalProductCode) as (typeof ICL_PRODUCT_CODES)[number])) {
    errors.push({ field: 'internationalProductCode', message: 'Select the documented ICL product code' })
  }
  if (!ICL_INVOICE_TERMS.includes(text(values.invoiceTerms) as (typeof ICL_INVOICE_TERMS)[number])) {
    errors.push({ field: 'invoiceTerms', message: 'Select an invoice term shown in the ICL form' })
  }
  const invoiceDate = text(values.invoiceDate)
  if (invoiceDate) {
    const parsed = new Date(invoiceDate)
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== invoiceDate.slice(0, 10)) {
      errors.push({ field: 'invoiceDate', message: 'Enter a valid invoice date' })
    }
  }
  for (const [field, label] of [
    ['invoiceNumber', 'Invoice number'], ['invoiceDate', 'Invoice date'], ['invoiceTerms', 'Invoice terms'],
    ['senderKycDocumentType', 'Shipper document type'], ['senderKycDocumentNumber', 'Shipper document number'],
    ['internationalOriginName', 'ICL origin code'], ['internationalCourierName', 'Courier'],
    ['internationalServiceType', 'Courier service'], ['internationalProductCode', 'Product'],
    ['shipmentContent', 'Shipment content'],
  ]) requireValue(field, label)

  for (const [field, label] of [
    ['buyerName', 'Consignee name'], ['buyerPhone', 'Consignee mobile'], ['address', 'Consignee address'],
    ['country', 'Destination country'], ['pincode', 'Destination postal code'], ['city', 'Destination city'],
    ['state', 'Destination state / region'], ['pickupLocationName', 'Shipper / pickup name'],
    ['pickupLocationPOCPhone', 'Shipper phone'], ['pickupAddress', 'Shipper address'],
    ['pickupCity', 'Shipper city'], ['pickupState', 'Shipper state'], ['pickupLocationPincode', 'Shipper postal code'],
  ]) requireValue(field, label)

  if (!['0', '1'].includes(text(values.iclIsCommercial))) {
    errors.push({ field: 'iclIsCommercial', message: 'Choose the documented numeric commercial flag' })
  }
  if (typeof values.internationalRequiredPerforma !== 'boolean') {
    errors.push({ field: 'internationalRequiredPerforma', message: 'Select whether a performa is required' })
  }
  if (typeof values.internationalSelfInvoice !== 'boolean') {
    errors.push({ field: 'internationalSelfInvoice', message: 'Select whether self-invoice is used' })
  }
  if (!ICL_SHIPPER_DOCUMENTS.includes(text(values.senderKycDocumentType) as (typeof ICL_SHIPPER_DOCUMENTS)[number])) {
    errors.push({ field: 'senderKycDocumentType', message: 'Select a listed shipper identity document type' })
  }
  if (values.consigneeDocumentType && !ICL_CONSIGNEE_DOCUMENTS.includes(text(values.consigneeDocumentType) as (typeof ICL_CONSIGNEE_DOCUMENTS)[number])) {
    errors.push({ field: 'consigneeDocumentType', message: 'Select a listed consignee document type' })
  }
  if (values.consigneeDocumentType && !text(values.consigneeDocumentNumber)) {
    errors.push({ field: 'consigneeDocumentNumber', message: 'Consignee document number is required when a type is selected' })
  }
  if (text(values.internationalKycDocumentType) && !ICL_KYC_DOCUMENT_TYPES.some((item) => item.value === text(values.internationalKycDocumentType))) {
    errors.push({ field: 'internationalKycDocumentType', message: 'Select a listed ICL dashboard KYC document type' })
  }
  if (values.internationalKycObjectKey && !values.internationalKycDocumentType) {
    errors.push({ field: 'internationalKycDocumentType', message: 'Choose the uploaded KYC document type' })
  }
  if (values.internationalKycDocumentType && !values.internationalKycObjectKey) {
    errors.push({ field: 'internationalKycObjectKey', message: 'Upload the selected KYC document' })
  }
  if (!text(values.internationalKycDocumentType)) {
    errors.push({ field: 'internationalKycDocumentType', message: 'Select the actual KYC document type' })
  }
  if (!text(values.internationalKycObjectKey)) {
    errors.push({ field: 'internationalKycObjectKey', message: 'Upload the actual KYC document' })
  }
  if (!Number(values.weight) || Number(values.weight) <= 0) errors.push({ field: 'weight', message: 'Enter the actual package weight' })
  for (const field of ['length', 'breadth', 'height']) {
    if (!Number(values[field]) || Number(values[field]) <= 0) errors.push({ field, message: `Enter the actual package ${field}` })
  }
  if (!Array.isArray(values.products) || values.products.length === 0) errors.push({ field: 'products', message: 'Add at least one actual shipment item' })
  else if ((values.products as Array<Record<string, unknown>>).some((item) => !text(item.productName) || !Number(item.quantity) || !Number(item.price) || Number(item.price) <= 0 || !text(item.hsnCode))) {
    errors.push({ field: 'products', message: 'Each shipment item needs its real description, quantity, value and HSN code' })
  }

  return errors
}
