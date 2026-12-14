import { Request, Response } from 'express'
import { eq } from 'drizzle-orm'
import { db } from '../../models/client'
import { courier_credentials } from '../../models/schema/courierCredentials'
import { IclInternationalService } from '../../models/services/couriers/iclInternational.service'
import { encryptSecret } from '../../utils/secretEncryption'
import {
  resetCourierConnectionStatus,
  setCourierConnectionStatus,
} from '../../models/services/internationalCourierCatalog.service'

const PROVIDER = 'icl'
const API_BASE = 'https://cloud.iclinternational.in'

export const updateIclCredentialsController = async (req: Request, res: Response) => {
  try {
    const userId = String(req.body?.userId || '').trim()
    const customerCode = String(req.body?.customerCode || '').trim()
    const password = String(req.body?.password || '').trim()
    if (!userId) return res.status(400).json({ success: false, message: 'FedEx User ID is required' })
    if (!customerCode) return res.status(400).json({ success: false, message: 'FedEx customer code is required' })

    const [existing] = await db.select({ id: courier_credentials.id })
      .from(courier_credentials).where(eq(courier_credentials.provider, PROVIDER)).limit(1)
    if (!existing && !password) return res.status(400).json({ success: false, message: 'FedEx password is required' })
    const values = {
      apiBase: API_BASE,
      clientName: 'FedEx',
      username: userId,
      clientId: customerCode,
      ...(password ? { password: encryptSecret(password) } : {}),
      updatedAt: new Date(),
    }
    if (existing) {
      await db.update(courier_credentials).set(values).where(eq(courier_credentials.provider, PROVIDER))
    } else {
      await db.insert(courier_credentials).values({
        provider: PROVIDER,
        ...values,
        password: encryptSecret(password),
        apiKey: '',
        webhookSecret: '',
        metadata: {},
      })
    }
    await resetCourierConnectionStatus(PROVIDER)
    return res.json({ success: true, data: { provider: PROVIDER, apiBase: API_BASE, userId, customerCode, hasPassword: true } })
  } catch (error: any) {
    console.error('[icl:credentials]', error)
    return res.status(500).json({ success: false, message: error?.message || 'Failed to save FedEx credentials' })
  }
}

export const testIclCredentialsController = async (_req: Request, res: Response) => {
  try {
    const data = await new IclInternationalService().testConnection()
    await setCourierConnectionStatus(PROVIDER, true, 'Credentials accepted')
    return res.json({ success: true, message: 'FedEx credentials accepted; no shipment was created', data })
  } catch (error: any) {
    await setCourierConnectionStatus(PROVIDER, false, error?.message || 'Credential check failed').catch(() => undefined)
    return res.status(400).json({ success: false, message: error?.message || 'FedEx credential check failed' })
  }
}

export const createIclAwbController = async (req: Request, res: Response) => {
  try {
    const data = await new IclInternationalService().createAwb(req.body || {})
    return res.json({ success: true, data })
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error?.message || 'FedEx AWB creation failed' })
  }
}
