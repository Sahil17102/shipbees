import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import * as dotenv from 'dotenv'
import path from 'path'
import { assertR2ObjectKeyOwnedByProject, getR2EndpointConfig } from './r2Storage'

// Determine environment
const env = process.env.NODE_ENV || 'development'

// Load the correct .env file
dotenv.config({ path: path.resolve(__dirname, `../.env.${env}`) })

const legacyBucket =
  process.env.NODE_ENV === 'production'
    ? process.env.PROD_BUCKET
    : process.env.NODE_ENV === 'staging'
      ? process.env.STAGING_BUCKET
      : process.env.DEV_BUCKET

const { clientEndpoint: legacyEndpoint } = getR2EndpointConfig(legacyBucket)

const createClient = (endpoint: string | undefined, accessKeyId: string | undefined, secretAccessKey: string | undefined) => new S3Client({
  region: 'auto',
  endpoint,
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
  credentials: {
    accessKeyId: accessKeyId || 'placeholder',
    secretAccessKey: secretAccessKey || 'placeholder',
  },
})

const legacyR2 = createClient(
  legacyEndpoint,
  process.env.R2_ACCESS_KEY_ID,
  process.env.R2_SECRET_ACCESS_KEY,
)
const shipBeesBucket = String(process.env.SHIPBEES_R2_BUCKET || '').trim()
const shipBeesEndpoint = String(process.env.SHIPBEES_R2_ENDPOINT || '').trim()
const shipBeesAccessKeyId = String(process.env.SHIPBEES_R2_ACCESS_KEY_ID || '').trim()
const shipBeesSecretAccessKey = String(process.env.SHIPBEES_R2_SECRET_ACCESS_KEY || '')
const shipBeesR2Configured = Boolean(
  process.env.NODE_ENV === 'production' &&
  shipBeesBucket && shipBeesEndpoint && shipBeesAccessKeyId && shipBeesSecretAccessKey,
)
const shipBeesR2 = shipBeesR2Configured
  ? createClient(shipBeesEndpoint, shipBeesAccessKeyId, shipBeesSecretAccessKey)
  : null

export const getLegacyR2BucketName = () => legacyBucket || ''
export const getShipBeesR2BucketName = () => shipBeesR2Configured ? shipBeesBucket : ''
export const isR2BucketPrivateVerified = (bucket: string) => {
  if (shipBeesR2 && bucket === shipBeesBucket) {
    return process.env.SHIPBEES_R2_BUCKET_PRIVATE_VERIFIED === 'true'
  }
  if (bucket === legacyBucket) return process.env.R2_BUCKET_PRIVATE_VERIFIED === 'true'
  return false
}
export const getR2ClientForBucket = (bucket: string) => {
  if (shipBeesR2 && bucket === shipBeesBucket) return shipBeesR2
  if (bucket === legacyBucket) return legacyR2
  throw new Error('No authorized ShipBees R2 client is configured for this bucket')
}

// Existing callers write to the active bucket. Historical reads select the
// legacy client explicitly by bucket and never alter the old bucket.
export const r2 = shipBeesR2 || legacyR2

export const downloadR2ObjectAsBuffer = async (bucket: string, key: string): Promise<Buffer> => {
  const ownedKey = assertR2ObjectKeyOwnedByProject(key)
  const cmd = new GetObjectCommand({ Bucket: bucket, Key: ownedKey })
  const res = await getR2ClientForBucket(bucket).send(cmd)
  const chunks: Uint8Array[] = []
  for await (const chunk of res.Body as any) chunks.push(chunk)
  return Buffer.concat(chunks)
}
