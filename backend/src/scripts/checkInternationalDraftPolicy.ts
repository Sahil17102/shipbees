import assert from 'node:assert/strict'
import {
  assertEditableInternationalDraft,
  resolveInternationalDraftClassification,
} from '../utils/internationalDraftPolicy'

for (const businessType of ['C2C', 'B2C', 'B2B'] as const) {
  assert.deepEqual(
    resolveInternationalDraftClassification('international', businessType, businessType === 'B2B'),
    { businessType, commercial: businessType === 'B2B' },
  )
}
assert.deepEqual(resolveInternationalDraftClassification('domestic', undefined, undefined), {
  businessType: null,
  commercial: false,
})
assert.throws(() => resolveInternationalDraftClassification('international', '', false), /Select C2C, B2C or B2B/)
assert.throws(() => resolveInternationalDraftClassification('international', 'C2C', true), /Commercial status must match/)
assert.doesNotThrow(() => assertEditableInternationalDraft('draft', null))
assert.throws(() => assertEditableInternationalDraft('booked', null), /Only unbooked draft orders/)
assert.throws(() => assertEditableInternationalDraft('draft', 'SYNTHETIC-TEST-AWB'), /Only unbooked draft orders/)

console.log('International draft classification and edit guards passed (offline; no database/provider calls).')
