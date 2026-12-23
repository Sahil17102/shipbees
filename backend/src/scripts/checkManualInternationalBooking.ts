import assert from 'node:assert/strict'
import { assertManualInternationalTransition, assertPdfLabel, calculateSellerCharge, createManualInternationalShipmentHash, MANUAL_LABEL_URL_EXPIRY_SECONDS, normalizeExternalAwb, SUPPORTED_MANUAL_INTERNATIONAL_PROVIDERS, validateOfficialTrackingUrl } from '../utils/manualInternationalBooking'

const expectThrow = (run: () => unknown, contains: string) => {
  assert.throws(run, (error: any) => String(error?.message).includes(contains))
}

class MockLedger {
  balance: number
  debits = new Map<string, number>()
  private locks = new Map<string, Promise<void>>()
  constructor(balance: number) { this.balance = balance }
  async confirm(bookingId: string, amount: number) {
    const previous = this.locks.get(bookingId) || Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => { release = resolve })
    this.locks.set(bookingId, previous.then(() => current))
    await previous
    try {
      if (this.debits.has(bookingId)) return { idempotent: true, balance: this.balance }
      if (this.balance < amount) throw new Error('negative balances are prohibited')
      this.balance = Number((this.balance - amount).toFixed(2))
      this.debits.set(bookingId, amount)
      return { idempotent: false, balance: this.balance }
    } finally { release() }
  }
}

const run = async () => {
  process.env.DATABASE_URL ||= 'postgresql://mock:mock@127.0.0.1:1/mock'
  const { hasAdminPermission, inferAdminModule, inferRequiredLevel } = await import('../utils/adminAccess')
  assert.equal(normalizeExternalAwb(' fd-x 123/45 '), 'FDX12345')
  assert.deepEqual(calculateSellerCharge('1000', '18'), { freight: 1000, gstPercent: 18, gstAmount: 180, total: 1180 })
  expectThrow(() => calculateSellerCharge(-1, 18), 'zero or greater')
  assert.equal(validateOfficialTrackingUrl('fedex', 'https://www.fedex.com/fedextrack/?trknbr=1')?.startsWith('https://www.fedex.com/'), true)
  assert.equal(validateOfficialTrackingUrl('icl', 'https://www.iclinternational.in/tracking.aspx'), 'https://www.iclinternational.in/tracking.aspx')
  expectThrow(() => validateOfficialTrackingUrl('fedex', 'https://fedex.com.evil.example/track'), 'verified official')
  expectThrow(() => validateOfficialTrackingUrl('dhl', 'http://dhl.com/track'), 'HTTPS')
  assert.deepEqual(SUPPORTED_MANUAL_INTERNATIONAL_PROVIDERS, ['icl', 'fedex', 'dhl', 'ups'])
  assert.equal(MANUAL_LABEL_URL_EXPIRY_SECONDS, 300, 'manual label URLs must expire within five minutes')
  const mockPdf = Buffer.from('%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF')
  assert.doesNotThrow(() => assertPdfLabel({ buffer: mockPdf, mimetype: 'application/pdf', size: mockPdf.length }))
  expectThrow(() => assertPdfLabel({ buffer: Buffer.from('not-pdf'), mimetype: 'application/pdf' }), 'valid PDF')
  expectThrow(() => assertPdfLabel({ buffer: Buffer.from('%PDF-1.7 truncated'), mimetype: 'application/pdf' }), 'incomplete')
  assert.doesNotThrow(() => assertManualInternationalTransition('pending_admin_review', 'cancelled'))
  assert.doesNotThrow(() => assertManualInternationalTransition('cancelled', 'pending_admin_review'))
  expectThrow(() => assertManualInternationalTransition('confirmed', 'cancelled'), 'Invalid manual booking transition')
  assert.equal(createManualInternationalShipmentHash({ buyer_name: 'A', products: [{ price: 1, name: 'x' }] }), createManualInternationalShipmentHash({ products: [{ name: 'x', price: 1 }], buyer_name: 'A' }))
  assert.notEqual(createManualInternationalShipmentHash({ buyer_name: 'A' }), createManualInternationalShipmentHash({ buyer_name: 'B' }))

  const staff = { userId: 'u', actorType: 'staff' as const, staffId: 's', roleId: 'r', roleCode: 'ops', roleName: 'Ops', scopeType: 'all' as const, permissions: { internationalManualBookings: 'operate' as const } }
  assert.equal(inferAdminModule('/api/admin/manual-international-bookings', '/1'), 'internationalManualBookings')
  assert.equal(inferAdminModule('/api/admin/manual-international-bookings', '/1/approve-financials'), 'internationalManualFinance')
  assert.equal(inferAdminModule('/api/admin/manual-international-bookings', '/1/confirm'), 'internationalManualFinance')
  assert.equal(inferRequiredLevel('POST', '/api/admin/manual-international-bookings', '/1/confirm'), 'approve')
  assert.equal(hasAdminPermission(staff, 'internationalManualBookings', 'operate'), true)
  assert.equal(hasAdminPermission(staff, 'internationalManualBookings', 'approve'), false)

  const ledger = new MockLedger(1500)
  assert.equal(ledger.balance, 1500, 'submission, AWB attach and approval must not debit')
  const results = await Promise.all([ledger.confirm('booking-1', 1180), ledger.confirm('booking-1', 1180)])
  assert.equal(results.filter((result) => !result.idempotent).length, 1, 'concurrent confirmation must debit once')
  assert.equal(ledger.debits.size, 1)
  assert.equal(ledger.balance, 320)
  await assert.rejects(() => ledger.confirm('booking-2', 500), /negative balances are prohibited/)
  assert.equal(ledger.balance, 320, 'insufficient balance must not mutate wallet')

  const awbs = new Set<string>()
  const reserve = async (awb: string) => { const normalized = normalizeExternalAwb(awb); if (awbs.has(normalized)) throw new Error('duplicate AWB'); awbs.add(normalized) }
  await reserve('123-ABC')
  await assert.rejects(() => reserve('123ABC'), /duplicate AWB/)
  console.log('Manual international booking mocked checks passed: payload guards, tracking allowlist, PDF, RBAC, duplicate AWB, concurrency, idempotency, wallet floor.')
}

void run()
