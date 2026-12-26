import { PDFDocument } from 'pdf-lib'

const MAX_ICL_LABEL_BYTES = 15 * 1024 * 1024

/** Decode only the documented base64 PDF response fields; never return provider data URLs. */
export const decodeIclLabelPdf = async (value: unknown): Promise<Buffer> => {
  const raw = String(value || '').trim().replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '')
  if (!raw || raw.length > Math.ceil(MAX_ICL_LABEL_BYTES * 4 / 3) + 16 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
    throw new Error('ICL label is not a valid bounded base64 PDF')
  }
  const buffer = Buffer.from(raw, 'base64')
  if (!buffer.length || buffer.length > MAX_ICL_LABEL_BYTES || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('ICL label is not a valid bounded PDF')
  }
  await PDFDocument.load(buffer, { ignoreEncryption: false, updateMetadata: false })
  return buffer
}
