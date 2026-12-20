import assert from 'node:assert/strict'
import {
  ICL_INTERNATIONAL_MAPPING_VERIFIED,
  normalizeIclBusinessType,
  validateIclBusinessFields,
} from '../utils/iclInternationalPolicy'

const expectError = (fn: () => unknown, fragment: string) => {
  assert.throws(fn, (error: unknown) => String((error as Error)?.message || error).includes(fragment))
}

assert.equal(normalizeIclBusinessType('B2C', false), 'B2C')
assert.equal(normalizeIclBusinessType('Commercial', true), 'B2B')
expectError(() => normalizeIclBusinessType('B2C', true), 'cannot be marked as Commercial')

assert.equal(ICL_INTERNATIONAL_MAPPING_VERIFIED, false)
expectError(() => validateIclBusinessFields({
  businessType: 'B2C', csbType: 'CSB4', exportReason: 'DOCUMENTS', kycDocumentType: 'PAN',
}), 'mapping')

expectError(() => validateIclBusinessFields({
  businessType: 'B2B', csbType: 'CSB5', exportReason: 'SALE OF GOODS', kycDocumentType: 'PAN',
}), 'mapping')
expectError(() => validateIclBusinessFields({
  businessType: 'B2C', csbType: 'CSB5', exportReason: 'DOCUMENTS', kycDocumentType: 'PAN',
}), 'mapping')
expectError(() => validateIclBusinessFields({
  businessType: 'B2C', csbType: 'CSB4', exportReason: 'SALE OF GOODS', kycDocumentType: 'PAN',
}), 'mapping')

console.log('ICL international mapping checks passed (no provider calls made).')
