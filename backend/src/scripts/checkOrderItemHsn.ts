import assert from 'node:assert/strict'
import { getOrderItemHsnErrors } from '../utils/orderItemHsn'

assert.deepEqual(
  getOrderItemHsnErrors([{ name: 'Cotton T-shirt', hsn: '6109' }]),
  [],
  'A valid 4-digit HSN must pass',
)

assert.deepEqual(
  getOrderItemHsnErrors([{ name: 'Mobile phone', hsnCode: '85171300' }]),
  [],
  'A valid 8-digit HSN alias must pass',
)

assert.match(
  getOrderItemHsnErrors([{ name: 'Product without code', hsn: '' }])[0] || '',
  /HSN code is required/,
  'Blank HSN must be rejected',
)

assert.match(
  getOrderItemHsnErrors([{ name: 'Invalid code', hsn: 'ABC123' }])[0] || '',
  /4 to 8 digits/,
  'Non-numeric HSN must be rejected',
)

assert.equal(
  getOrderItemHsnErrors([
    { name: 'Valid product', hsn: '6109' },
    { name: 'Missing product', hsn: '' },
  ]).length,
  1,
  'Every product must be validated independently',
)

console.log('Order-item HSN validation checks passed')
