import assert from 'node:assert/strict'
import {
  getR2EndpointConfig,
  isR2KycObjectKeyOwnedBySeller,
} from '../config/r2Storage'

const original = {
  endpoint: process.env.R2_ENDPOINT,
  shipBeesBucket: process.env.SHIPBEES_R2_BUCKET,
  shipBeesEndpoint: process.env.SHIPBEES_R2_ENDPOINT,
  shipBeesAccessKeyId: process.env.SHIPBEES_R2_ACCESS_KEY_ID,
  shipBeesSecretAccessKey: process.env.SHIPBEES_R2_SECRET_ACCESS_KEY,
  shipBeesPrivateVerified: process.env.SHIPBEES_R2_BUCKET_PRIVATE_VERIFIED,
  legacyPrivateVerified: process.env.R2_BUCKET_PRIVATE_VERIFIED,
  legacyAccessKeyId: process.env.R2_ACCESS_KEY_ID,
  legacySecretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  prodBucket: process.env.PROD_BUCKET,
  nodeEnv: process.env.NODE_ENV,
  prefix: process.env.R2_OBJECT_PREFIX,
}

;(async () => {
try {
  process.env.R2_OBJECT_PREFIX = 'shipbees'
  process.env.R2_ENDPOINT = 'https://legacy-account.r2.cloudflarestorage.com/shipzilla-prod'
  process.env.SHIPBEES_R2_BUCKET = 'shipbees-prod'
  process.env.SHIPBEES_R2_ENDPOINT = 'https://new-account.r2.cloudflarestorage.com'
  process.env.SHIPBEES_R2_ACCESS_KEY_ID = 'synthetic-new-access-key'
  process.env.SHIPBEES_R2_SECRET_ACCESS_KEY = 'synthetic-new-secret-key'
  process.env.SHIPBEES_R2_BUCKET_PRIVATE_VERIFIED = 'true'
  process.env.R2_BUCKET_PRIVATE_VERIFIED = 'false'
  process.env.R2_ACCESS_KEY_ID = 'synthetic-legacy-access-key'
  process.env.R2_SECRET_ACCESS_KEY = 'synthetic-legacy-secret-key'
  process.env.PROD_BUCKET = 'shipzilla-prod'
  process.env.NODE_ENV = 'production'

  assert.deepEqual(getR2EndpointConfig('shipbees-prod'), {
    clientEndpoint: 'https://new-account.r2.cloudflarestorage.com',
    publicBaseUrl: 'https://new-account.r2.cloudflarestorage.com/shipbees-prod',
  })
  assert.deepEqual(getR2EndpointConfig('shipzilla-prod'), {
    clientEndpoint: 'https://legacy-account.r2.cloudflarestorage.com',
    publicBaseUrl: 'https://legacy-account.r2.cloudflarestorage.com/shipzilla-prod',
  })
  assert.equal(isR2KycObjectKeyOwnedBySeller('shipbees/kyc/seller-a/id.pdf', 'seller-a'), true)
  assert.equal(isR2KycObjectKeyOwnedBySeller('shipbees/kyc/seller-a/id.pdf', 'seller-b'), false)
  assert.equal(isR2KycObjectKeyOwnedBySeller('shipbees/labels/order-1.pdf', 'seller-b'), true)

  const clients = await import('../config/r2Client')
  assert.notEqual(clients.getR2ClientForBucket('shipbees-prod'), clients.getR2ClientForBucket('shipzilla-prod'))
  assert.equal(clients.isR2BucketPrivateVerified('shipbees-prod'), true)
  assert.equal(clients.isR2BucketPrivateVerified('shipzilla-prod'), false)
  assert.throws(() => clients.getR2ClientForBucket('unconfigured-bucket'), /No authorized ShipBees R2 client/)

  process.env.SHIPBEES_R2_BUCKET_PRIVATE_VERIFIED = 'false'
  assert.equal(clients.isR2BucketPrivateVerified('shipbees-prod'), false)
  process.env.R2_BUCKET_PRIVATE_VERIFIED = 'true'
  assert.equal(clients.isR2BucketPrivateVerified('shipzilla-prod'), true)

  process.stdout.write('R2 dual-client routing and seller KYC ownership checks passed (synthetic credentials; no R2 requests).\n')
} finally {
  if (original.endpoint === undefined) delete process.env.R2_ENDPOINT
  else process.env.R2_ENDPOINT = original.endpoint
  if (original.shipBeesBucket === undefined) delete process.env.SHIPBEES_R2_BUCKET
  else process.env.SHIPBEES_R2_BUCKET = original.shipBeesBucket
  if (original.shipBeesEndpoint === undefined) delete process.env.SHIPBEES_R2_ENDPOINT
  else process.env.SHIPBEES_R2_ENDPOINT = original.shipBeesEndpoint
  if (original.shipBeesAccessKeyId === undefined) delete process.env.SHIPBEES_R2_ACCESS_KEY_ID
  else process.env.SHIPBEES_R2_ACCESS_KEY_ID = original.shipBeesAccessKeyId
  if (original.shipBeesSecretAccessKey === undefined) delete process.env.SHIPBEES_R2_SECRET_ACCESS_KEY
  else process.env.SHIPBEES_R2_SECRET_ACCESS_KEY = original.shipBeesSecretAccessKey
  if (original.shipBeesPrivateVerified === undefined) delete process.env.SHIPBEES_R2_BUCKET_PRIVATE_VERIFIED
  else process.env.SHIPBEES_R2_BUCKET_PRIVATE_VERIFIED = original.shipBeesPrivateVerified
  if (original.legacyPrivateVerified === undefined) delete process.env.R2_BUCKET_PRIVATE_VERIFIED
  else process.env.R2_BUCKET_PRIVATE_VERIFIED = original.legacyPrivateVerified
  if (original.legacyAccessKeyId === undefined) delete process.env.R2_ACCESS_KEY_ID
  else process.env.R2_ACCESS_KEY_ID = original.legacyAccessKeyId
  if (original.legacySecretAccessKey === undefined) delete process.env.R2_SECRET_ACCESS_KEY
  else process.env.R2_SECRET_ACCESS_KEY = original.legacySecretAccessKey
  if (original.prodBucket === undefined) delete process.env.PROD_BUCKET
  else process.env.PROD_BUCKET = original.prodBucket
  if (original.nodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = original.nodeEnv
  if (original.prefix === undefined) delete process.env.R2_OBJECT_PREFIX
  else process.env.R2_OBJECT_PREFIX = original.prefix
}
})().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`)
  process.exitCode = 1
})
