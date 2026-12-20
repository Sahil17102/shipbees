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
import { validateIclAwbPayload } from '../utils/iclPayload'

const expectError = (fn: () => unknown, fragment: string) => {
  assert.throws(fn, (error: unknown) => String((error as Error)?.message || error).includes(fragment))
}

assert.equal(normalizeIclBusinessType('B2C', false), 'B2C')
assert.equal(normalizeIclBusinessType('B2B', false), 'B2B')
expectError(() => normalizeIclBusinessType('Commercial', true), 'Unsupported ICL business type')
expectError(() => normalizeIclBusinessType('', true), 'Select B2B explicitly')
expectError(() => normalizeIclBusinessType('B2C', true), 'cannot be marked as Commercial')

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
for (const businessType of ['B2C', 'B2B'] as const) {
  expectError(() => validateIclBusinessFields({
    businessType,
    csbType: businessType === 'B2C' ? 'CSB4' : 'CSB5',
    giftValue: 'SALE',
    reportTemplate: businessType === 'B2C' ? 'B2C.rpt' : 'B2B.rpt',
    shipperDocumentType: businessType === 'B2C' ? 'PAN Number' : 'GSTIN (Normal)',
  }), 'No provider request was made')
}

const mockAwbPayload = {
  CustomerRefNo: 'MOCK-ONLY', OriginName: 'IN', DestinationName: 'US',
  ShipperName: 'Mock Shipper', ShipperAdd1: 'Address', ShipperAdd2: '',
  ShipperCity: 'Delhi', ShipperState: 'Delhi', ShipperPin: '110001',
  ConsigneeName: 'Mock Consignee', ConsigneeAdd1: 'Address', ConsigneeAdd2: '',
  ConsigneeCity: 'New York', ConsigneeState: 'NY', ConsigneePin: '10001',
  VendorName: 'FEDEX', ServiceName: 'INTERNATIONAL PRIORITY', ProductCode: 'SPX',
  Pieces: '1', Weight: '1', Content: 'Mock product', Currency: 'INR', ShipmentValue: '100',
  DocumentType: 'PAN Number', DocumentNumber: 'MOCKPAN000', Buisness_Type: 'B2C',
  Dimensions: [{ ActualWeight: '1', Vol_WeightL: '10', Vol_WeightW: '10', Vol_WeightH: '10' }],
}
assert.equal(validateIclAwbPayload(mockAwbPayload), undefined)
for (const unverifiedField of ['ExportReason', 'InvoiceFormat', 'Selfinvoice', 'KYCDocumentType', 'KYCImage']) {
  assert.equal(unverifiedField in mockAwbPayload, false)
}
expectError(() => validateIclAwbPayload({
  ...mockAwbPayload,
  Selfinvoice: 1,
  KYCDocumentType: 'PERFORMA Invoice',
  KYCImage: 'JVBERi0mock',
}), 'must remain separate')

console.log('ICL dashboard mapping checks passed (mock-only; no provider calls made).')
