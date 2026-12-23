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
import { validateIclDocumentedMockFixture } from '../utils/iclPayload'
import { iclDocumentedB2bCsb4Mock } from '../fixtures/iclDocumentedB2bCsb4.fixture'
import {
  assertApprovedIclApiBase,
  getIclEnvironmentConfig,
  ICL_DOCUMENTED_REQUEST_FIELDS,
  ICL_DOCUMENTED_RESPONSE_FIELDS,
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
for (const businessType of ['C2C', 'B2C', 'B2B'] as const) {
  expectError(() => validateIclBusinessFields({
    businessType,
    csbType: businessType === 'B2C' ? 'CSB4' : 'CSB5',
    giftValue: 'SALE',
    reportTemplate: businessType === 'B2C' ? 'B2C.rpt' : 'B2B.rpt',
    shipperDocumentType: businessType === 'B2C' ? 'PAN Number' : 'GSTIN (Normal)',
  }), 'No provider request was made')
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
assert.equal(assertApprovedIclApiBase('production', 'https://cloud.iclinternational.in/'), 'https://cloud.iclinternational.in')
assert.equal(assertApprovedIclApiBase('uat', 'https://uatcloud.iclinternational.in'), 'https://uatcloud.iclinternational.in')
expectError(() => assertApprovedIclApiBase('uat', 'https://cloud.iclinternational.in'), 'approved ICL uat API URL')
console.log('ICL contract and dashboard mapping checks passed (mock-only; no provider calls made).')
