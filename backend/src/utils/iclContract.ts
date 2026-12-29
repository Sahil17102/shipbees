export type IclEnvironment = 'production' | 'uat'

export const ICL_AWB_PATH = '/api/v1/Awbentry/Awbentry'
export const ICL_ENVIRONMENTS = {
  production: {
    provider: 'icl',
    apiBase: 'https://cloud.iclinternational.in',
    envPrefix: 'ICL',
  },
  uat: {
    provider: 'icl_uat',
    apiBase: 'https://uatcloud.iclinternational.in',
    envPrefix: 'ICL_UAT',
  },
} as const

export const ICL_DOCUMENTED_REQUEST_FIELDS = [
  'UserId', 'Password', 'CustomerCode', 'CustomerRefNo', 'OriginName', 'DestinationName',
  'ShipperName', 'ShipperContact', 'ShipperAdd1', 'ShipperAdd2', 'ShipperCity',
  'ShipperState', 'ShipperPin', 'ShipperTelno', 'ShipperMobile', 'ShipperEmail',
  'DocumentType', 'DocumentNumber', 'ConsigneeName', 'ConsigneeContact', 'ConsigneeAdd1',
  'ConsigneeAdd2', 'ConsigneeCity', 'ConsigneeState', 'ConsigneePin', 'ConsigneeTelno',
  'ConsigneeMobile', 'ConsigneeEmail', 'ConsigneeDocumentType', 'ConsigneeDocumentNumber',
  'Instruction', 'VendorName', 'ServiceName', 'ProductCode', 'Dox_Spx', 'Pieces', 'Weight',
  'Content', 'Currency', 'ShipmentValue', 'CODAmount', 'CSBType', 'TermofInvoice',
  'ExportReason', 'InvoiceNo', 'InvoiceDate', 'CompanyCode', 'IsCommercial',
  'RequiredPerforma', 'RequiredLable', 'Buisness_Type', 'Selfinvoice', 'KYCDocumentType',
  'KYCImage', 'ImageType', 'Dimensions', 'additionalInfo', 'Buyerdetails',
  'ManifestGstDetails', 'fedexSpecial', 'upsSpecial',
] as const

export const ICL_DOCUMENTED_RESPONSE_FIELDS = [
  'ResponseCode', 'Status', 'ErrorCode', 'APIStatus', 'APIError', 'AWBNo', 'RefNo',
  'ForwardingNo', 'ForwardingNo1', 'Pdfdownload', 'BoxLabel', 'Label', 'Performa', 'AuxLbl',
  'LabelFileType', 'boxlbl', 'isoda', 'RefNoExists', 'PdfLabel', 'BSShipping_LSPType',
  'BSShipping_APIName',
] as const

export const ICL_DOCUMENTED_NESTED_FIELDS = {
  Dimensions: ['ActualWeight', 'Vol_WeightL', 'Vol_WeightW', 'Vol_WeightH'],
  additionalInfo: ['discount', 'Freight_Charges', 'Insurance', 'Other_charges', 'SpecifyCharges'],
  Buyerdetails: ['DestinationCode', 'Name', 'Person', 'Address1', 'Address2', 'PinCode', 'City', 'State', 'Telephone', 'Mobile', 'Email', 'countryCode', 'IECNo'],
  ManifestGstDetails: ['GST_Invoice', 'LUTIGST', 'TotalIGST', 'BankADCode', 'BankAccount', 'BankIFSC', 'LUTNumber', 'ExchangeRate', 'Firm', 'NFEI', 'PayofIGST', 'ECommerce', 'MEISScheme', 'Format', 'IECNo'],
  fedexSpecial: ['chkDangerousgd', 'Dangergd', 'chkDryIce', 'Totalwt', 'chkSatdelv', 'satddil', 'chkAlcohol', 'AlcoholPck', 'AlcoholCnt', 'FdxBillShipmentTo', 'ShipmentChargesAccountNo', 'fdxPaidBy', 'DutiesPaymentAccountNo', 'bsobroker'],
  bsobroker: ['chkBSOBroker', 'bsobrokername', 'bsocontactname', 'country_code', 'bso_address1', 'bso_statecode', 'bso_city', 'bso_postalcode', 'bso_phoneno'],
  upsSpecial: ['chkInsuCvrg', 'Insurance_value', 'UPSBillShipmentTo', 'UPSShipmentChargesAccountNo', 'UPSPostalCode', 'UPSCountryCode'],
} as const

export type IclDocumentedResponseBody = {
  Response?: {
    ResponseCode?: string
    Status?: string
    ErrorCode?: string | number
    APIStatus?: string
    APIError?: string
    AWBNo?: string
    RefNo?: string
    ForwardingNo?: string
    ForwardingNo1?: string
    Pdfdownload?: string
    BoxLabel?: string
    Label?: string
    Performa?: string
    AuxLbl?: string
    LabelFileType?: string
    boxlbl?: boolean
    isoda?: boolean
    RefNoExists?: boolean | string | number
    PdfLabel?: string
    BSShipping_LSPType?: string
    BSShipping_APIName?: string
    Error?: Array<{ Description?: string }>
  }
}

export type IclBookingResponseSummary = {
  ok: boolean
  duplicateReference: boolean
  awbNumber: string
  customerReference: string
  responseCode: string
  status: string
  errorCode: string
  pdfDownload: string
  pdfLabel: string
  label: string
}

export const hasIclAwbForCustomerReference = (body: IclDocumentedResponseBody, expectedReference: unknown) => {
  const response = body?.Response || {}
  const awb = String(response.AWBNo || '').trim()
  const providerReference = String(response.RefNo || '').trim()
  const requestReference = String(expectedReference || '').trim()
  return Boolean(awb && requestReference && providerReference === requestReference)
}

const isTruthyProviderFlag = (value: unknown) =>
  value === true || ['1', 'true', 'y', 'yes'].includes(String(value ?? '').trim().toLowerCase())

/**
 * Interpret only the documented ICL response envelope. RT01 + Success + 0
 * matches the supplied successful contract sample; unknown response codes
 * stay failures until ICL documents additional success codes.
 */
export const parseIclBookingResponse = (body: IclDocumentedResponseBody): IclBookingResponseSummary => {
  const response = body?.Response || {}
  const responseCode = String(response.ResponseCode ?? '').trim().toUpperCase()
  const status = String(response.Status ?? '').trim()
  const errorCode = String(response.ErrorCode ?? '').trim()
  const duplicateReference = isTruthyProviderFlag(response.RefNoExists)
  const awbNumber = String(response.AWBNo ?? '').trim()
  const ok = responseCode === 'RT01'
    && status.toLowerCase() === 'success'
    && errorCode === '0'
    && Boolean(awbNumber)
    && !duplicateReference

  return {
    ok,
    duplicateReference,
    awbNumber,
    customerReference: String(response.RefNo ?? '').trim(),
    responseCode,
    status,
    errorCode,
    pdfDownload: String(response.Pdfdownload ?? '').trim(),
    pdfLabel: String(response.PdfLabel ?? '').trim(),
    label: String(response.Label ?? '').trim(),
  }
}

export const getIclEnvironmentConfig = (environment: IclEnvironment) => ICL_ENVIRONMENTS[environment]

export const assertApprovedIclApiBase = (environment: IclEnvironment, value: unknown) => {
  const apiBase = String(value || '').trim().replace(/\/+$/, '')
  const expected = ICL_ENVIRONMENTS[environment].apiBase
  if (apiBase !== expected) {
    throw new Error(`Use the approved ICL ${environment} API URL: ${expected}`)
  }
  return expected
}
