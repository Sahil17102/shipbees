import assert from 'assert'
import { PDFDocument } from 'pdf-lib'
import { ICL_DOCUMENTED_REQUEST_FIELDS } from '../utils/iclContract'
import {
  deliverTransientIclLabel,
  runTransientIclBookingPrototype,
  TransientIclLabelCache,
  isIclTransientLabelDeliveryEnabled,
  type TransientIclPrototypeOutcome,
} from '../utils/iclTransientBookingPrototype'

const makePdf = async (text: string) => {
  const document = await PDFDocument.create()
  const page = document.addPage([300, 200])
  page.drawText(text)
  return Buffer.from(await document.save())
}

const makeSyntheticPayload = () => {
  const payload: Record<string, any> = Object.fromEntries(
    ICL_DOCUMENTED_REQUEST_FIELDS.map((field) => [field, '']),
  )
  Object.assign(payload, {
    CustomerRefNo: 'TEST_ONLY_REFERENCE', OriginName: 'TEST', DestinationName: 'TEST',
    ShipperName: 'Synthetic Shipper', ShipperAdd1: 'Test address', ShipperCity: 'Test city',
    ShipperState: 'Test state', ShipperPin: '000000', DocumentType: 'PAN Number', DocumentNumber: 'TEST-ID',
    ConsigneeName: 'Synthetic Consignee', ConsigneeAdd1: 'Test destination', ConsigneeCity: 'Test city',
    ConsigneeState: 'Test state', ConsigneePin: '000000', VendorName: 'FDX', ServiceName: 'TEST SERVICE',
    ProductCode: 'SPX', Pieces: '1', Weight: '1', Content: 'Synthetic test item', Currency: 'INR',
    ShipmentValue: '1', IsCommercial: 0, Selfinvoice: 0, ExportReason: 'SALE',
    Dimensions: [{ ActualWeight: '1', Vol_WeightL: '1', Vol_WeightW: '1', Vol_WeightH: '1' }],
    additionalInfo: {}, Buyerdetails: {}, ManifestGstDetails: {}, fedexSpecial: {}, upsSpecial: {},
  })
  return payload
}

const run = async () => {
  assert.equal(isIclTransientLabelDeliveryEnabled({} as NodeJS.ProcessEnv), false, 'production gate is off by default')
  assert.equal(isIclTransientLabelDeliveryEnabled({ ICL_TRANSIENT_LABEL_DELIVERY_ENABLED: 'true' } as NodeJS.ProcessEnv), false)
  assert.equal(isIclTransientLabelDeliveryEnabled({ ICL_KYC_RETENTION_APPROVED: 'true' } as NodeJS.ProcessEnv), false)
  assert.equal(isIclTransientLabelDeliveryEnabled({
    ICL_TRANSIENT_LABEL_DELIVERY_ENABLED: 'true', ICL_KYC_RETENTION_APPROVED: 'true',
  } as NodeJS.ProcessEnv), true)
  const cache = new TransientIclLabelCache(60_000)
  const kycBytes = await makePdf('SYNTHETIC KYC DOCUMENT - TEST ONLY')
  const labelBytes = await makePdf('SYNTHETIC SHIPPING LABEL - TEST ONLY')
  const encodedLabel = labelBytes.toString('base64')
  const events: string[] = []
  let submittedPayload: Record<string, any> | undefined
  let providerCalls = 0

  const result = await runTransientIclBookingPrototype({
    input: {
      sellerId: 'TEST_SELLER', authenticatedSellerId: 'TEST_SELLER', orderId: 'TEST_ORDER',
      documentType: 'P', contentType: 'application/pdf', bytes: kycBytes, payload: makeSyntheticPayload(),
    },
    cache,
    claimAndReserve: async () => { events.push('claim-and-reserve') },
    submitBooking: async (payload) => {
      providerCalls += 1
      submittedPayload = { ...payload }
      events.push('provider-once')
      return { Response: {
        ResponseCode: 'RT01', Status: 'Success', ErrorCode: '0', AWBNo: 'TEST_ONLY_AWB',
        RefNo: 'TEST_ONLY_REFERENCE', PdfLabel: encodedLabel,
      } } as any
    },
    persistAwb: async (awb) => {
      assert.equal(awb, 'TEST_ONLY_AWB')
      events.push('persist-awb')
    },
    settle: async (outcome) => { events.push(`settle-${outcome}`) },
  })

  assert.deepEqual(result, { awb: 'TEST_ONLY_AWB', labelAvailable: true })
  assert.equal(providerCalls, 1, 'booking must make exactly one provider request')
  assert.equal(kycBytes.every((byte) => byte === 0), true, 'request KYC buffer must be cleared')
  assert.equal(submittedPayload?.KYCDocumentType, 'Passport Number')
  assert.equal(submittedPayload?.ImageType, 'PDF')
  assert.ok(String(submittedPayload?.KYCImage || '').length > 0, 'mock ICL request must receive base64 KYC')
  assert.equal(events.join(','), 'claim-and-reserve,provider-once,persist-awb,settle-succeeded')

  const makeResponse = () => {
    const handlers: Record<string, () => void> = {}
    const response: any = {
      statusCode: 200,
      headers: {} as Record<string, string | number>,
      body: undefined as Buffer | undefined,
      writableFinished: false,
      status(code: number) { this.statusCode = code; return this },
      json(body: Record<string, unknown>) { this.body = body; return this },
      setHeader(name: string, value: string | number) { this.headers[name] = value; return this },
      once(event: string, listener: () => void) { handlers[event] = listener; return this },
      end(bytes: Buffer) { this.body = Buffer.from(bytes); return this },
      trigger(event: string) { handlers[event]?.() },
    }
    return response
  }
  const wrongSellerResponse = makeResponse()
  assert.equal(deliverTransientIclLabel({
    cache, authenticatedSellerId: 'OTHER_SELLER',
    order: { id: 'TEST_ORDER', userId: 'TEST_SELLER', awb: 'TEST_ONLY_AWB' },
    response: wrongSellerResponse,
  }), false)
  assert.equal(wrongSellerResponse.statusCode, 404)

  const wrongAwbResponse = makeResponse()
  assert.equal(deliverTransientIclLabel({
    cache, authenticatedSellerId: 'TEST_SELLER',
    order: { id: 'TEST_ORDER', userId: 'TEST_SELLER', awb: 'OTHER_AWB' },
    response: wrongAwbResponse,
  }), false)
  assert.equal(wrongAwbResponse.statusCode, 410)

  const interruptedResponse = makeResponse()
  assert.equal(deliverTransientIclLabel({
    cache, authenticatedSellerId: 'TEST_SELLER',
    order: { id: 'TEST_ORDER', userId: 'TEST_SELLER', awb: 'TEST_ONLY_AWB' },
    response: interruptedResponse,
  }), true)
  assert.equal(interruptedResponse.headers['Content-Type'], 'application/pdf')
  assert.equal(interruptedResponse.headers['Cache-Control'], 'private, no-store, max-age=0')
  assert.equal(interruptedResponse.body.subarray(0, 5).toString('ascii'), '%PDF-')
  interruptedResponse.trigger('close')

  const retryResponse = makeResponse()
  assert.equal(deliverTransientIclLabel({
    cache, authenticatedSellerId: 'TEST_SELLER',
    order: { id: 'TEST_ORDER', userId: 'TEST_SELLER', awb: 'TEST_ONLY_AWB' },
    response: retryResponse,
  }), true, 'interrupted label download remains retrievable during the short memory TTL')
  assert.equal(retryResponse.body.equals(labelBytes), true)
  retryResponse.writableFinished = true
  retryResponse.trigger('finish')
  assert.equal(cache.beginDelivery({ sellerId: 'TEST_SELLER', orderId: 'TEST_ORDER', persistedAwb: 'TEST_ONLY_AWB' }), null)

  const uncertainBytes = await makePdf('SECOND SYNTHETIC KYC DOCUMENT')
  const uncertainEvents: string[] = []
  let uncertainProviderCalls = 0
  await assert.rejects(() => runTransientIclBookingPrototype({
    input: {
      sellerId: 'TEST_SELLER_2', authenticatedSellerId: 'TEST_SELLER_2', orderId: 'TEST_ORDER_2',
      documentType: 'P', contentType: 'application/pdf', bytes: uncertainBytes, payload: makeSyntheticPayload(),
    },
    cache,
    claimAndReserve: async () => { uncertainEvents.push('claim') },
    submitBooking: async () => {
      uncertainProviderCalls += 1
      throw Object.assign(new Error('mock timeout'), { outcome: 'uncertain' })
    },
    persistAwb: async () => { assert.fail('uncertain provider outcome cannot persist a fabricated AWB') },
    settle: async (outcome: TransientIclPrototypeOutcome) => { uncertainEvents.push(outcome) },
  }), /cannot be retried/)
  assert.equal(uncertainProviderCalls, 1)
  assert.deepEqual(uncertainEvents, ['claim', 'uncertain'])
  assert.equal(uncertainBytes.every((byte) => byte === 0), true)

  const invalidBytes = Buffer.from('not a PDF or supported image')
  let invalidClaims = 0
  await assert.rejects(() => runTransientIclBookingPrototype({
    input: {
      sellerId: 'TEST_SELLER_3', authenticatedSellerId: 'TEST_SELLER_3', orderId: 'TEST_ORDER_3',
      documentType: 'P', contentType: 'application/pdf', bytes: invalidBytes, payload: makeSyntheticPayload(),
    },
    cache,
    claimAndReserve: async () => { invalidClaims += 1 },
    submitBooking: async () => { assert.fail('invalid KYC must never reach ICL') },
    persistAwb: async () => undefined,
    settle: async () => undefined,
  }), /format does not match/)
  assert.equal(invalidClaims, 0)
  assert.equal(invalidBytes.every((byte) => byte === 0), true)

  const unauthorizedBytes = await makePdf('UNAUTHORIZED SYNTHETIC DOCUMENT')
  let unauthorizedClaims = 0
  await assert.rejects(() => runTransientIclBookingPrototype({
    input: {
      sellerId: 'TEST_SELLER_A', authenticatedSellerId: 'TEST_SELLER_B', orderId: 'TEST_ORDER_4',
      documentType: 'P', contentType: 'application/pdf', bytes: unauthorizedBytes, payload: makeSyntheticPayload(),
    },
    cache,
    claimAndReserve: async () => { unauthorizedClaims += 1 },
    submitBooking: async () => { assert.fail('seller mismatch must never reach ICL') },
    persistAwb: async () => undefined,
    settle: async () => undefined,
  }), /different seller/)
  assert.equal(unauthorizedClaims, 0)
  assert.equal(unauthorizedBytes.every((byte) => byte === 0), true)

  console.log('ICL transient KYC and label prototype checks passed (synthetic files; mocked provider; no database or ICL calls).')
}

void run().catch((error) => {
  console.error('ICL transient prototype check failed.')
  console.error(error instanceof Error ? error.message : 'Unknown failure')
  process.exitCode = 1
})
