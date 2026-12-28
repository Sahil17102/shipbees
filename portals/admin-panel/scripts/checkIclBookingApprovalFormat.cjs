const assert = require('node:assert/strict')
const { formatIclApprovalWeight } = require('../src/utils/iclBookingApprovalFormat.cjs')

assert.equal(formatIclApprovalWeight(500), '0.500 kg')
assert.equal(formatIclApprovalWeight(1000), '1.000 kg')
assert.equal(formatIclApprovalWeight(0), 'Not provided')
assert.equal(formatIclApprovalWeight('invalid'), 'Not provided')
process.stdout.write('ICL admin approval grams-to-kilograms display checks passed.\n')
