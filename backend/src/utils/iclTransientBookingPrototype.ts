import { randomBytes } from 'crypto'
import { parseIclBookingResponse, type IclDocumentedResponseBody } from './iclContract'
import { buildIclKycPayloadFieldsFromBuffer, validateIclAwbPayload } from './iclPayload'
import { decodeIclLabelPdf } from './iclLabel'

const DEFAULT_LABEL_TTL_MS = 5 * 60 * 1000
const MAX_TRANSIENT_LABELS = 256
const TRUE_VALUES = new Set(['true', '1', 'yes'])

const envFlag = (value: unknown) => TRUE_VALUES.has(String(value ?? '').trim().toLowerCase())

/** Production activation requires an explicit feature switch and retention approval. */
export const isIclTransientLabelDeliveryEnabled = (env: NodeJS.ProcessEnv = process.env) =>
  envFlag(env.ICL_TRANSIENT_LABEL_DELIVERY_ENABLED) && envFlag(env.ICL_KYC_RETENTION_APPROVED)

type CachedLabel = {
  sellerId: string
  orderId: string
  awb: string
  bytes: Buffer
  expiresAt: number
  inFlight: boolean
}

export type TransientIclLabelLease = {
  bytes: Buffer
  complete: () => void
  abort: () => void
}

export type TransientIclPdfResponse = {
  status: (code: number) => TransientIclPdfResponse
  json: (body: Record<string, unknown>) => unknown
  setHeader: (name: string, value: string | number) => unknown
  once: (event: 'finish' | 'close' | 'error', listener: () => void) => unknown
  end: (bytes: Buffer) => unknown
  writableFinished?: boolean
}

/** Stream only after the caller supplies an order row fetched for this seller. */
export const deliverTransientIclLabel = ({
  cache,
  authenticatedSellerId,
  order,
  response,
}: {
  cache: TransientIclLabelCache
  authenticatedSellerId: string
  order: { id: string; userId: string; awb: string }
  response: TransientIclPdfResponse
}) => {
  if (!authenticatedSellerId || order.userId !== authenticatedSellerId) {
    response.status(404).json({ success: false, message: 'Label not found.' })
    return false
  }
  const lease = cache.beginDelivery({
    sellerId: authenticatedSellerId,
    orderId: order.id,
    persistedAwb: order.awb,
  })
  if (!lease) {
    response.status(410).json({ success: false, message: 'The temporary ICL label is no longer available.' })
    return false
  }

  response.setHeader('Content-Type', 'application/pdf')
  response.setHeader('Content-Disposition', `attachment; filename="icl-${order.awb}.pdf"`)
  response.setHeader('Cache-Control', 'private, no-store, max-age=0')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Content-Length', lease.bytes.length)
  response.once('finish', lease.complete)
  response.once('close', () => {
    if (!response.writableFinished) lease.abort()
  })
  response.once('error', lease.abort)
  response.end(lease.bytes)
  return true
}

/** Process-memory only. Entries are seller/order/AWB scoped and expire quickly. */
export class TransientIclLabelCache {
  private readonly entries = new Map<string, CachedLabel>()

  constructor(private readonly ttlMs = DEFAULT_LABEL_TTL_MS, private readonly now = () => Date.now()) {}

  private key(sellerId: string, orderId: string) {
    return `${sellerId}\u0000${orderId}`
  }

  private remove(key: string) {
    const entry = this.entries.get(key)
    if (entry) entry.bytes.fill(0)
    this.entries.delete(key)
  }

  private prune() {
    const now = this.now()
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.remove(key)
    }
    while (this.entries.size >= MAX_TRANSIENT_LABELS) {
      const oldestKey = this.entries.keys().next().value
      if (!oldestKey) break
      this.remove(oldestKey)
    }
  }

  put({ sellerId, orderId, awb, bytes }: { sellerId: string; orderId: string; awb: string; bytes: Buffer }) {
    if (!sellerId.trim() || !orderId.trim() || !awb.trim() || !Buffer.isBuffer(bytes) || !bytes.length) {
      throw new Error('A seller-owned ICL order label is required.')
    }
    this.prune()
    const key = this.key(sellerId, orderId)
    this.remove(key)
    this.entries.set(key, {
      sellerId,
      orderId,
      awb,
      bytes: Buffer.from(bytes),
      expiresAt: this.now() + this.ttlMs,
      inFlight: false,
    })
  }

  beginDelivery({ sellerId, orderId, persistedAwb }: { sellerId: string; orderId: string; persistedAwb: string }): TransientIclLabelLease | null {
    const key = this.key(sellerId, orderId)
    const entry = this.entries.get(key)
    if (!entry || entry.expiresAt <= this.now() || entry.awb !== persistedAwb || entry.inFlight) {
      if (entry?.expiresAt && entry.expiresAt <= this.now()) this.remove(key)
      return null
    }

    entry.inFlight = true
    const bytes = Buffer.from(entry.bytes)
    let finished = false
    return {
      bytes,
      complete: () => {
        if (finished) return
        finished = true
        bytes.fill(0)
        this.remove(key)
      },
      abort: () => {
        if (finished) return
        finished = true
        bytes.fill(0)
        const current = this.entries.get(key)
        if (current) current.inFlight = false
      },
    }
  }
}

export type TransientIclPrototypeOutcome = 'succeeded' | 'rejected' | 'uncertain'

export type TransientIclBookingPrototypeInput = {
  sellerId: string
  authenticatedSellerId: string
  orderId: string
  documentType: string
  contentType: string
  bytes: Buffer
  payload: Record<string, any>
}

/**
 * Local-only orchestration seam. Production routes do not import this module.
 * Dependencies are injected so tests cannot reach ICL, the wallet, or a DB.
 */
export const runTransientIclBookingPrototype = async ({
  input,
  cache,
  claimAndReserve,
  submitBooking,
  persistAwb,
  settle,
}: {
  input: TransientIclBookingPrototypeInput
  cache: TransientIclLabelCache
  claimAndReserve: () => Promise<void>
  submitBooking: (payload: Record<string, any>) => Promise<IclDocumentedResponseBody>
  persistAwb: (awb: string) => Promise<void>
  settle: (outcome: TransientIclPrototypeOutcome) => Promise<void>
}) => {
  let payload: Record<string, any> | undefined
  try {
    const kyc = await buildIclKycPayloadFieldsFromBuffer({
      documentType: input.documentType,
      sellerId: input.sellerId,
      authenticatedSellerId: input.authenticatedSellerId,
      bytes: input.bytes,
      expectedContentType: input.contentType,
      expectedSize: input.bytes.length,
    })
    payload = { ...input.payload, ...kyc }
    validateIclAwbPayload(payload)
  } catch (error) {
    if (payload) payload.KYCImage = ''
    throw error
  } finally {
    // Best-effort clearing of the incoming upload buffer after validation/base64 conversion.
    input.bytes.fill(0)
  }

  try {
    await claimAndReserve()
  } catch (error) {
    if (payload) payload.KYCImage = ''
    throw error
  }
  let providerResponse: IclDocumentedResponseBody
  try {
    // Exactly one injected provider call; this prototype has no retry path.
    providerResponse = await submitBooking(payload)
  } catch (error: any) {
    const outcome: TransientIclPrototypeOutcome = error?.outcome === 'rejected' ? 'rejected' : 'uncertain'
    await settle(outcome)
    throw Object.assign(new Error(outcome === 'uncertain'
      ? 'ICL outcome is uncertain; booking must be reconciled and cannot be retried.'
      : 'ICL rejected the booking.'), { outcome })
  } finally {
    if (payload) payload.KYCImage = ''
  }

  const parsed = parseIclBookingResponse(providerResponse)
  if (!parsed.ok) {
    await settle('rejected')
    throw Object.assign(new Error('ICL did not return a documented successful AWB response.'), { outcome: 'rejected' })
  }

  try {
    await persistAwb(parsed.awbNumber)
  } catch {
    await settle('uncertain')
    throw Object.assign(new Error('ICL returned an AWB but persistence failed; reconcile without retrying.'), { outcome: 'uncertain' })
  }

  let labelAvailable = false
  for (const encoded of [parsed.pdfLabel, parsed.pdfDownload]) {
    if (!encoded) continue
    try {
      const bytes = await decodeIclLabelPdf(encoded)
      cache.put({ sellerId: input.sellerId, orderId: input.orderId, awb: parsed.awbNumber, bytes })
      bytes.fill(0)
      labelAvailable = true
      break
    } catch {
      // Invalid optional label data does not invalidate a successfully persisted AWB.
    }
  }

  await settle('succeeded')
  return { awb: parsed.awbNumber, labelAvailable }
}
