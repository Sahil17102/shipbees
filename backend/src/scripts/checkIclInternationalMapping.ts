import assert from 'node:assert/strict'
import {
  normalizeIclBusinessType,
  validateIclBusinessFields,
} from '../utils/iclInternationalPolicy'

const expectError = (fn: () => unknown, fragment: string) => {
  assert.throws(fn, (error: unknown) => String((error as Error)?.message || error).includes(fragment))
}

assert.equal(normalizeIclBusinessType('B2C', false), 'B2C')
assert.equal(normalizeIclBusinessType('Commercial', true), 'B2B')
expectError(() => normalizeIclBusinessType('B2C', true), 'cannot be marked as Commercial')

assert.deepEqual(validateIclBusinessFields({
  businessType: 'B2C',
  csbType: 'CSB4',
  exportReason: 'DOCUMENTS',
  kycDocumentType: 'PAN',
}), {
  csbType: 'CSB4',
  exportReason: 'DOCUMENTS',
  kycDocumentType: 'PAN',
})

assert.deepEqual(validateIclBusinessFields({
  businessType: 'B2B',
  csbType: 'CSB5',
  exportReason: 'SALE OF GOODS',
  kycDocumentType: 'GSTIN',
}), {
  csbType: 'CSB5',
  exportReason: 'SALE OF GOODS',
  kycDocumentType: 'GSTIN',
})

expectError(() => validateIclBusinessFields({
  businessType: 'B2B', csbType: 'CSB5', exportReason: 'SALE OF GOODS', kycDocumentType: 'PAN',
}), 'KYC document PAN')
expectError(() => validateIclBusinessFields({
  businessType: 'B2C', csbType: 'CSB5', exportReason: 'DOCUMENTS', kycDocumentType: 'PAN',
}), 'cannot use commercial CSB-V')
expectError(() => validateIclBusinessFields({
  businessType: 'B2C', csbType: 'CSB4', exportReason: 'SALE OF GOODS', kycDocumentType: 'PAN',
}), 'not supported for ICL B2C')

console.log('ICL international mapping checks passed (no provider calls made).')
