import assert from 'node:assert/strict'
import { hashIclBookingSnapshot, makeIclProviderSummary, makeIclReviewDetails, validateIclAuthorizationClaim } from '../utils/iclBookingSafety'

const order = {
  id: 'order-1', user_id: 'seller-1', order_number: 'ORD-1', order_status: 'draft', shipment_scope: 'international',
  international_details: { businessType: 'C2C', formDetails: { shipmentContent: 'handmade item' } },
  invoice_number: 'INV-1', invoice_date: '2026-12-26', products: [{ name: 'Item', qty: 1 }],
  weight: '0.5', length: '10', breadth: '10', height: '10', awb_number: null,
}
const reordered = { ...order, international_details: { formDetails: { shipmentContent: 'handmade item' }, businessType: 'C2C' } }
assert.equal(hashIclBookingSnapshot(order), hashIclBookingSnapshot(reordered), 'snapshot hash must ignore object key ordering')
assert.notEqual(hashIclBookingSnapshot(order), hashIclBookingSnapshot({ ...order, invoice_number: 'INV-2' }), 'invoice changes must invalidate approval')

const now = new Date('2026-12-26T12:00:00.000Z')
assert.equal(validateIclAuthorizationClaim({ status: 'approved', expiresAt: '2026-12-26T12:01:00.000Z', approvedCharge: 4000, actualCharge: 4000, snapshotMatches: true, hasAwb: false }, now), true)
assert.throws(() => validateIclAuthorizationClaim({ status: 'claimed', expiresAt: '2026-12-26T12:01:00.000Z', approvedCharge: 4000, actualCharge: 4000, snapshotMatches: true, hasAwb: false }, now), /already used/)
assert.throws(() => validateIclAuthorizationClaim({ status: 'approved', expiresAt: '2026-12-26T11:59:00.000Z', approvedCharge: 4000, actualCharge: 4000, snapshotMatches: true, hasAwb: false }, now), /expired/)
assert.throws(() => validateIclAuthorizationClaim({ status: 'approved', expiresAt: '2026-12-26T12:01:00.000Z', approvedCharge: 4000, actualCharge: 4000.01, snapshotMatches: true, hasAwb: false }, now), /charge/)
assert.throws(() => validateIclAuthorizationClaim({ status: 'approved', expiresAt: '2026-12-26T12:01:00.000Z', approvedCharge: 4000, actualCharge: 4000, snapshotMatches: false, hasAwb: false }, now), /changed/)

const summary = makeIclProviderSummary({ Response: {
  ResponseCode: 'RT02', Status: 'Error', ErrorCode: 18, APIError: 'Contact jane@example.com at +91 98765 43210; password=secret',
  AWBNo: '', RefNo: 'ICL-REF-0001', RefNoExists: false, PdfLabel: 'BASE64_PRIVATE_DOCUMENT',
} })
assert.equal(summary.responseCode, 'RT02')
assert.equal(summary.errorCode, '18')
assert.equal(summary.customerReference, 'ICL-REF-0001')
assert.match(String(summary.rejectionReason), /\[email\]/)
assert.match(String(summary.rejectionReason), /\[phone\]/)
assert.doesNotMatch(JSON.stringify(summary), /BASE64_PRIVATE_DOCUMENT|jane@example.com|98765 43210|secret/)

const reviewDetails = makeIclReviewDetails({ businessType: 'C2C', csbType: 'CSB4', invoiceNumber: 'INV-1', kycDocumentType: 'PAN', kycObjectKey: 'kyc/seller/private.pdf', kycSize: 1024 })
assert.equal(reviewDetails.businessType, 'C2C')
assert.equal(reviewDetails.kycDocumentUploaded, true)
assert.equal(reviewDetails.kycDocumentType, 'PAN')
assert.doesNotMatch(JSON.stringify(reviewDetails), /kyc\/seller\/private\.pdf|kycSize|invoiceNumber/)

console.log('ICL single-booking safety checks passed (no database or provider request made).')
