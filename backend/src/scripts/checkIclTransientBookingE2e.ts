import assert from 'assert'
import { Client } from 'pg'
import { PDFDocument } from 'pdf-lib'
import { ICL_DOCUMENTED_REQUEST_FIELDS } from '../utils/iclContract'
import {
  deliverTransientIclLabel,
  runTransientIclBookingPrototype,
  TransientIclLabelCache,
} from '../utils/iclTransientBookingPrototype'

const run = async () => {
  const connectionString = String(process.env.ICL_TRANSIENT_TEST_DATABASE_URL || '').trim()
  if (!connectionString) throw new Error('Set ICL_TRANSIENT_TEST_DATABASE_URL to an isolated local PostgreSQL test database.')
  const parsed = new URL(connectionString)
  const host = parsed.hostname.toLowerCase()
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(host), 'E2E database must be loopback-only')
  assert.ok(databaseName.toLowerCase().includes('test'), 'E2E database name must include "test"')

  const client = new Client({ connectionString, ssl: false, connectionTimeoutMillis: 8000 })
  await client.connect()
  try {
    const identity = await client.query('select current_database() as database_name, inet_server_addr()::text as server_address')
    assert.equal(identity.rows[0]?.database_name, databaseName)
    assert.ok(
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(String(identity.rows[0]?.server_address || '').split('/')[0]),
      'PostgreSQL server must be loopback-only',
    )
    await client.query('create temporary table icl_transient_test_orders (id text primary key, seller_id text not null, awb text unique) on commit preserve rows')
    await client.query("insert into icl_transient_test_orders(id, seller_id, awb) values ('synthetic-order', 'synthetic-seller', null)")

    const kycDoc = await PDFDocument.create()
    kycDoc.addPage([200, 100]).drawText('Synthetic KYC for isolated ICL test')
    const kycBytes = Buffer.from(await kycDoc.save())
    const labelDoc = await PDFDocument.create()
    labelDoc.addPage([200, 100]).drawText('Synthetic ICL label for isolated test')
    const labelBytes = Buffer.from(await labelDoc.save())
    const cache = new TransientIclLabelCache(60_000)
    const payload = Object.fromEntries(ICL_DOCUMENTED_REQUEST_FIELDS.map((field) => [field, ''])) as Record<string, any>
    Object.assign(payload, {
      CustomerRefNo: 'SYNTHETIC_TEST_REF', OriginName: 'TEST', DestinationName: 'TEST',
      ShipperName: 'Synthetic Shipper', ShipperAdd1: 'Test address', ShipperCity: 'Test city',
      ShipperState: 'Test state', ShipperPin: '000000', DocumentType: 'Passport Number', DocumentNumber: 'SYNTHETIC',
      ConsigneeName: 'Synthetic Consignee', ConsigneeAdd1: 'Test address', ConsigneeCity: 'Test city',
      ConsigneeState: 'Test state', ConsigneePin: '000000', VendorName: 'FDX', ServiceName: 'TEST',
      ProductCode: 'SPX', Pieces: '1', Weight: '1', Content: 'Synthetic item', Currency: 'INR',
      ShipmentValue: '1', IsCommercial: 0, Selfinvoice: 0, ExportReason: 'SALE',
      Dimensions: [{ ActualWeight: '1', Vol_WeightL: '1', Vol_WeightW: '1', Vol_WeightH: '1' }],
      additionalInfo: {}, Buyerdetails: {}, ManifestGstDetails: {}, fedexSpecial: {}, upsSpecial: {},
    })

    let providerCalls = 0
    const result = await runTransientIclBookingPrototype({
      input: {
        sellerId: 'synthetic-seller', authenticatedSellerId: 'synthetic-seller', orderId: 'synthetic-order',
        documentType: 'P', contentType: 'application/pdf', bytes: kycBytes, payload,
      },
      cache,
      claimAndReserve: async () => undefined,
      submitBooking: async () => {
        providerCalls += 1
        return { Response: {
          ResponseCode: 'RT01', Status: 'Success', ErrorCode: '0', AWBNo: 'SYNTHETIC_AWB_ONLY',
          RefNo: 'SYNTHETIC_TEST_REF', PdfLabel: labelBytes.toString('base64'),
        } } as any
      },
      persistAwb: async (awb) => {
        const update = await client.query(
          "update icl_transient_test_orders set awb = $1 where id = 'synthetic-order' and seller_id = 'synthetic-seller' and awb is null returning awb",
          [awb],
        )
        assert.equal(update.rowCount, 1, 'genuine returned AWB should be persisted once in isolated DB')
      },
      settle: async (outcome) => assert.equal(outcome, 'succeeded'),
    })

    assert.equal(providerCalls, 1, 'mocked ICL provider must be called once')
    assert.equal(result.awb, 'SYNTHETIC_AWB_ONLY')
    assert.equal(result.labelAvailable, true)
    const saved = await client.query("select awb from icl_transient_test_orders where id = 'synthetic-order'")
    assert.equal(saved.rows[0]?.awb, 'SYNTHETIC_AWB_ONLY')

    const handlers: Record<string, () => void> = {}
    const response: any = {
      headers: {}, writableFinished: false,
      status(code: number) { this.statusCode = code; return this },
      json(body: unknown) { this.body = body; return this },
      setHeader(name: string, value: string | number) { this.headers[name] = value; return this },
      once(event: string, listener: () => void) { handlers[event] = listener; return this },
      end(bytes: Buffer) { this.body = Buffer.from(bytes); return this },
    }
    const delivered = deliverTransientIclLabel({
      cache, authenticatedSellerId: 'synthetic-seller',
      order: { id: 'synthetic-order', userId: 'synthetic-seller', awb: saved.rows[0].awb }, response,
    })
    assert.equal(delivered, true)
    assert.equal(response.headers['Content-Type'], 'application/pdf')
    assert.equal(response.headers['Cache-Control'], 'private, no-store, max-age=0')
    assert.equal(response.body.equals(labelBytes), true)
    response.writableFinished = true
    handlers.finish?.()
    labelBytes.fill(0)
    console.log('ICL transient booking E2E passed: synthetic KYC, one mocked provider response, isolated AWB persistence, authenticated temporary PDF delivery.')
  } finally {
    await client.end()
  }
}

void run().catch((error) => {
  console.error('ICL transient booking E2E failed:', error instanceof Error ? error.message : 'Unknown failure')
  process.exitCode = 1
})
