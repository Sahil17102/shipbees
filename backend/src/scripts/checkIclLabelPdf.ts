import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { decodeIclLabelPdf } from '../utils/iclLabel'

const run = async () => {
  const pdf = await PDFDocument.create()
  pdf.addPage([200, 200])
  const bytes = Buffer.from(await pdf.save())
  const encoded = bytes.toString('base64')
  const decoded = await decodeIclLabelPdf(`data:application/pdf;base64,${encoded}`)
  assert.deepEqual(decoded, bytes, 'documented base64 PDF must decode without changing bytes')
  await assert.rejects(() => decodeIclLabelPdf(Buffer.from('not a PDF').toString('base64')), /valid bounded PDF/)
  await assert.rejects(() => decodeIclLabelPdf('not-base64!'), /base64 PDF/)
  console.log('ICL PDF label decoding and malformed input checks passed (synthetic local PDF only; no R2 or provider request).')
}

run().catch((error) => {
  console.error('ICL label check failed:', error?.message || error)
  process.exitCode = 1
})
