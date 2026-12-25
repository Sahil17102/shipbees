import assert from 'node:assert/strict'
import {
  ICL_DASHBOARD_CONSIGNEE_DOCUMENTS,
  ICL_DASHBOARD_CSB_TYPES,
  ICL_DASHBOARD_GIFT_VALUES,
  ICL_DASHBOARD_KYC_UPLOAD_TYPES,
  ICL_DASHBOARD_REPORT_TEMPLATES,
  ICL_DASHBOARD_SHIPPER_DOCUMENTS,
  ICL_INTERNATIONAL_MAPPING_VERIFIED,
  normalizeIclBusinessType,
  normalizeIclShipperDocumentType,
  validateIclBusinessFields,
  validateIclDashboardSelection,
} from '../utils/iclInternationalPolicy'
import { buildIclKnownPayloadFields, validateIclAwbPayload } from '../utils/iclPayload'
import { validateIclDocumentedMockFixture } from '../utils/iclPayload'
import { iclDocumentedB2bCsb4Mock } from '../fixtures/iclDocumentedB2bCsb4.fixture'
import {
  assertApprovedIclApiBase,
  getIclEnvironmentConfig,
  ICL_DOCUMENTED_REQUEST_FIELDS,
  ICL_DOCUMENTED_RESPONSE_FIELDS,
  parseIclBookingResponse,
} from '../utils/iclContract'

const expectError = (fn: () => unknown, fragment: string) => {
  assert.throws(fn, (error: unknown) => String((error as Error)?.message || error).includes(fragment))
}

assert.equal(normalizeIclBusinessType('B2C', false), 'B2C')
assert.equal(normalizeIclBusinessType('B2B', false), 'B2B')
assert.equal(normalizeIclBusinessType('C2C', false), 'C2C')
expectError(() => normalizeIclBusinessType('Commercial', true), 'Unsupported ICL business type')
expectError(() => normalizeIclBusinessType('', true), 'Select B2B explicitly')
expectError(() => normalizeIclBusinessType('', false), 'must not be assumed')
expectError(() => normalizeIclBusinessType('B2C', true), 'cannot be marked as Commercial')
expectError(() => normalizeIclBusinessType('C2C', true), 'C2C cannot be marked as Commercial')

assert.deepEqual(ICL_DASHBOARD_CSB_TYPES, ['CSB4', 'CSB5', 'COMMERCIAL'])
assert.deepEqual(ICL_DASHBOARD_GIFT_VALUES, ['SALE', 'Commercial', 'Samples not for sale'])
assert.equal(ICL_DASHBOARD_REPORT_TEMPLATES.includes('B2C.rpt'), true)
assert.equal(ICL_DASHBOARD_REPORT_TEMPLATES.includes('B2B.rpt'), true)
assert.deepEqual(ICL_DASHBOARD_SHIPPER_DOCUMENTS, [
  { value: 'GSTIN (Normal)', code: 'G' },
  { value: 'IEC CERTIFICATE', code: 'I' },
  { value: 'PAN Number', code: 'N' },
])
assert.equal(ICL_DASHBOARD_CONSIGNEE_DOCUMENTS.includes('Performa Invoice'), true)
assert.deepEqual(
  ICL_DASHBOARD_KYC_UPLOAD_TYPES.find((item) => item.label === 'Performa Invoice'),
  { value: 'K', label: 'Performa Invoice' },
)

assert.equal(normalizeIclShipperDocumentType('GSTIN'), 'GSTIN (Normal)')
assert.equal(normalizeIclShipperDocumentType('IEC CERTIFICATE'), 'IEC CERTIFICATE')
assert.equal(normalizeIclShipperDocumentType('PAN'), 'PAN Number')
expectError(() => normalizeIclShipperDocumentType('Aadhaar'), 'shipper identity')

assert.deepEqual(validateIclDashboardSelection({
  businessType: 'B2C',
  csbType: 'CSB4',
  giftValue: 'SALE',
  reportTemplate: 'B2C.rpt',
  shipperDocumentType: 'PAN Number',
}), {
  businessType: 'B2C',
  csbType: 'CSB4',
  giftValue: 'SALE',
  reportTemplate: 'B2C.rpt',
  shipperDocumentType: 'PAN Number',
})
expectError(() => validateIclDashboardSelection({
  businessType: 'B2B',
  csbType: 'CSB3',
  giftValue: 'SALE OF GOODS',
  reportTemplate: 'PDF',
  shipperDocumentType: 'PAN',
}), 'CSB type')

assert.equal(ICL_INTERNATIONAL_MAPPING_VERIFIED, false)
const knownPayloadFields = buildIclKnownPayloadFields({
  csbType: 'CSB4',
  destinationCode: 'US',
  formDetails: {
    exportReason: 'SALE',
    isCommercial: '1',
    selfInvoice: false,
    requiredPerforma: true,
    requiredLabel: true,
    additionalInfo: { discount: '5', Freight_Charges: '12', Insurance: '3', Other_charges: '2', SpecifyCharges: 'handling' },
    manifestGstDetails: { GST_Invoice: 'TEST-INV', BankADCode: 'TEST123', IECNo: 'TESTIEC' },
  },
  consignee: {
    name: 'Mock Buyer', contact: 'Mock Receiver', address1: 'Mock Address 1', address2: 'Apt 2',
    postalCode: '10001', city: 'New York', state: 'NY', telephone: '0000000000',
    mobile: '0000000000', email: 'buyer@example.invalid', iecNumber: 'MOCKIEC',
  },
})
assert.equal(knownPayloadFields.CSBType, 'CSB4')
assert.equal(knownPayloadFields.CompanyCode, '')
assert.equal(knownPayloadFields.ExportReason, 'SALE')
assert.equal(knownPayloadFields.IsCommercial, 1)
assert.equal(knownPayloadFields.Selfinvoice, 0)
assert.equal(knownPayloadFields.RequiredPerforma, 'Y')
assert.deepEqual(knownPayloadFields.Buyerdetails, {
  DestinationCode: 'US', Name: 'Mock Buyer', Person: 'Mock Receiver',
  Address1: 'Mock Address 1', Address2: 'Apt 2', PinCode: '10001', City: 'New York',
  State: 'NY', Telephone: '0000000000', Mobile: '0000000000',
  Email: 'buyer@example.invalid', countryCode: 'US', IECNo: 'MOCKIEC',
})
assert.deepEqual(knownPayloadFields.additionalInfo, {
  discount: '5', Freight_Charges: '12', Insurance: '3', Other_charges: '2', SpecifyCharges: 'handling',
})
assert.deepEqual(knownPayloadFields.ManifestGstDetails, {
  GST_Invoice: 'TEST-INV', LUTIGST: '', TotalIGST: '', BankADCode: 'TEST123', BankAccount: '', BankIFSC: '',
  LUTNumber: '', ExchangeRate: '', Firm: '', NFEI: '', PayofIGST: '', ECommerce: '',
  MEISScheme: '', Format: 'CSB4', IECNo: 'TESTIEC',
})
assert.equal(knownPayloadFields.fedexSpecial.chkDangerousgd, '0')
assert.equal(knownPayloadFields.fedexSpecial.chkDryIce, '0')
assert.equal(knownPayloadFields.fedexSpecial.chkAlcohol, '0')
assert.equal(knownPayloadFields.fedexSpecial.bsobroker.chkBSOBroker, '0')
assert.equal(knownPayloadFields.upsSpecial.chkInsuCvrg, '0')
assert.equal('ExportReason' in knownPayloadFields, true)
for (const businessType of ['C2C', 'B2C', 'B2B'] as const) {
  assert.equal(validateIclBusinessFields({
    businessType,
    csbType: businessType === 'B2C' ? 'CSB4' : 'CSB5',
    giftValue: 'SALE',
    reportTemplate: businessType === 'B2C' ? 'B2C.rpt' : 'B2B.rpt',
    shipperDocumentType: businessType === 'B2C' ? 'PAN Number' : 'GSTIN (Normal)',
  }), undefined)
}

assert.equal(validateIclDocumentedMockFixture(iclDocumentedB2bCsb4Mock), undefined)
assert.equal(Object.keys(iclDocumentedB2bCsb4Mock).length, ICL_DOCUMENTED_REQUEST_FIELDS.length)
assert.deepEqual(Object.keys(iclDocumentedB2bCsb4Mock), [...ICL_DOCUMENTED_REQUEST_FIELDS])
expectError(() => validateIclAwbPayload(iclDocumentedB2bCsb4Mock), 'must remain separate')
expectError(() => validateIclDocumentedMockFixture({
  ...iclDocumentedB2bCsb4Mock,
  Buisness_Type: 'B2C',
}), 'only the B2B/CSB4 mock combination')

assert.equal(getIclEnvironmentConfig('production').provider, 'icl')
assert.equal(getIclEnvironmentConfig('uat').provider, 'icl_uat')
assert.equal(getIclEnvironmentConfig('production').envPrefix, 'ICL')
assert.equal(getIclEnvironmentConfig('uat').envPrefix, 'ICL_UAT')
assert.equal(ICL_DOCUMENTED_RESPONSE_FIELDS.length, 21)
const documentedSuccess = parseIclBookingResponse({
  Response: {
    ResponseCode: 'RT01', Status: 'Success', ErrorCode: '0', AWBNo: 'MOCK-AWB',
    RefNo: 'MOCK-REF', Pdfdownload: 'MOCK-PDF-DOWNLOAD', PdfLabel: 'MOCK-PDF-LABEL',
    RefNoExists: false,
  },
})
assert.deepEqual(documentedSuccess, {
  ok: true,
  duplicateReference: false,
  awbNumber: 'MOCK-AWB',
  customerReference: 'MOCK-REF',
  responseCode: 'RT01',
  status: 'Success',
  errorCode: '0',
  pdfDownload: 'MOCK-PDF-DOWNLOAD',
  pdfLabel: 'MOCK-PDF-LABEL',
  label: '',
})
assert.equal(parseIclBookingResponse({
  Response: { ResponseCode: 'RT01', Status: 'Success', ErrorCode: 0, AWBNo: 'MOCK-AWB', RefNoExists: 'true' },
}).duplicateReference, true)
assert.equal(parseIclBookingResponse({
  Response: { ResponseCode: 'RT02', Status: 'Success', ErrorCode: '0', AWBNo: 'MOCK-AWB' },
}).ok, false)
assert.equal(parseIclBookingResponse({
  Response: { ResponseCode: 'RT01', Status: 'Success', ErrorCode: '9', AWBNo: 'MOCK-AWB' },
}).ok, false)
assert.equal(parseIclBookingResponse({
  Response: { ResponseCode: 'RT01', Status: 'Success', ErrorCode: '0' },
}).ok, false)
assert.equal(assertApprovedIclApiBase('production', 'https://cloud.iclinternational.in/'), 'https://cloud.iclinternational.in')
assert.equal(assertApprovedIclApiBase('uat', 'https://uatcloud.iclinternational.in'), 'https://uatcloud.iclinternational.in')
expectError(() => assertApprovedIclApiBase('uat', 'https://cloud.iclinternational.in'), 'approved ICL uat API URL')
console.log('ICL contract and dashboard mapping checks passed (mock-only; no provider calls made).')
