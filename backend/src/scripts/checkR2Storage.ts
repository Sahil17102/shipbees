import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import { randomUUID } from 'crypto'
import { r2 } from '../config/r2Client'
import { getR2ObjectPrefix, withR2ObjectPrefix } from '../config/r2Storage'
import { getBucketName } from '../utils/functions'

const streamToBuffer = async (body: any) => {
  const chunks: Uint8Array[] = []
  for await (const chunk of body) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function checkR2Storage() {
  const bucket = getBucketName()
  const prefix = getR2ObjectPrefix()

  if (!bucket) throw new Error('The environment-specific R2 bucket is not configured')
  if (!prefix) throw new Error('R2_OBJECT_PREFIX must be configured for shared-bucket isolation')

  const markerKey = `${prefix}/`
  const testKey = withR2ObjectPrefix(`_health/${randomUUID()}.txt`)
  const payload = Buffer.from(`shipbees-r2-check:${Date.now()}`)

  await r2.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: markerKey,
      Body: Buffer.alloc(0),
      ContentType: 'application/x-directory',
    }),
  )

  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: testKey,
        Body: payload,
        ContentType: 'text/plain',
      }),
    )
    await r2.send(new HeadObjectCommand({ Bucket: bucket, Key: testKey }))
    const downloaded = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: testKey }))
    const downloadedPayload = await streamToBuffer(downloaded.Body)

    if (!downloadedPayload.equals(payload)) {
      throw new Error('R2 download did not match the uploaded test payload')
    }

    console.log('R2 storage check passed', {
      bucket,
      prefix,
      write: true,
      read: true,
      delete: true,
    })
  } finally {
    await r2.send(new DeleteObjectCommand({ Bucket: bucket, Key: testKey }))
  }
}

checkR2Storage().catch((error) => {
  console.error('R2 storage check failed:', error?.message || error)
  process.exit(1)
})
