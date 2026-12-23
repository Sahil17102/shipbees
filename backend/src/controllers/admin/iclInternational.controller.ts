import { Request, Response } from 'express'
import { eq } from 'drizzle-orm'
import { db } from '../../models/client'
import { courier_credentials } from '../../models/schema/courierCredentials'
import { encryptSecret } from '../../utils/secretEncryption'
import { getIclEnvironmentConfig, type IclEnvironment } from '../../utils/iclContract'

const saveCredentials = async (environment: IclEnvironment, req: Request, res: Response) => {
  try {
    const config = getIclEnvironmentConfig(environment)
    const userId = String(req.body?.userId || '').trim()
    const customerCode = String(req.body?.customerCode || '').trim()
    const password = String(req.body?.password || '').trim()
    if (!userId) return res.status(400).json({ success: false, message: 'FedEx User ID is required' })
    if (!customerCode) return res.status(400).json({ success: false, message: 'FedEx customer code is required' })

    const [existing] = await db.select({ id: courier_credentials.id })
      .from(courier_credentials).where(eq(courier_credentials.provider, config.provider)).limit(1)
    if (!existing && !password) return res.status(400).json({ success: false, message: 'FedEx password is required' })
    const values = {
      apiBase: config.apiBase,
      clientName: environment === 'uat' ? 'FedEx UAT' : 'FedEx',
      username: userId,
      clientId: customerCode,
      ...(password ? { password: encryptSecret(password) } : {}),
      metadata: {
        environment,
        connectionStatus: 'configured_no_safe_test',
        connectionCheckedAt: null,
        connectionMessage: 'Configured locally. The original ICL contract has no non-booking validation endpoint; no provider request was made.',
      },
      updatedAt: new Date(),
    }
    if (existing) {
      await db.update(courier_credentials).set(values).where(eq(courier_credentials.provider, config.provider))
    } else {
      await db.insert(courier_credentials).values({
        provider: config.provider,
        ...values,
        password: encryptSecret(password),
        apiKey: '',
        webhookSecret: '',
      })
    }
    return res.json({ success: true, data: { provider: config.provider, environment, apiBase: config.apiBase, userId, customerCode, hasPassword: true, connectionStatus: 'configured_no_safe_test' } })
  } catch (error: any) {
    console.error('[icl:credentials]', error)
    return res.status(500).json({ success: false, message: error?.message || 'Failed to save FedEx credentials' })
  }
}

export const updateIclCredentialsController = (req: Request, res: Response) => saveCredentials('production', req, res)
export const updateIclUatCredentialsController = (req: Request, res: Response) => saveCredentials('uat', req, res)

export const testIclCredentialsController = async (_req: Request, res: Response) => {
  return res.status(409).json({
    success: false,
    message: 'ICL connection test is unavailable: the original contract documents only an AWB booking endpoint. No provider request was made.',
  })
}

export const createIclAwbController = async (req: Request, res: Response) => {
  void req
  return res.status(403).json({
    success: false,
    message: 'Direct admin ICL booking is disabled. Use mocked contract tests until a real booking is explicitly approved.',
  })
}
