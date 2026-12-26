import { Response } from 'express'
import { createIclBookingAuthorization, listIclBookingReviewItems, secondApproveIclBookingAuthorization } from '../../models/services/iclBookingAuthorization.service'

const sendError = (res: Response, error: any) => res.status(Number(error?.statusCode || error?.status || 500)).json({ success: false, message: error?.message || 'ICL booking authorization failed' })

export const listIclBookingReviewItemsController = async (_req: any, res: Response) => {
  try { return res.json({ success: true, data: await listIclBookingReviewItems() }) }
  catch (error) { return sendError(res, error) }
}

export const createIclBookingAuthorizationController = async (req: any, res: Response) => {
  try {
    const adminId = String(req.user?.sub || '').trim()
    const data = await createIclBookingAuthorization({
      orderId: String(req.body?.orderId || '').trim(),
      sellerId: String(req.body?.sellerId || '').trim(),
      adminId,
      customerReference: String(req.body?.customerReference || '').trim(),
      chargeCap: Number(req.body?.chargeCap),
      expiresInMinutes: Number(req.body?.expiresInMinutes || 10),
    })
    return res.status(201).json({ success: true, data })
  } catch (error) { return sendError(res, error) }
}

export const secondApproveIclBookingAuthorizationController = async (req: any, res: Response) => {
  try {
    const data = await secondApproveIclBookingAuthorization(
      String(req.params?.id || ''), String(req.user?.sub || ''), req.body?.mappingConfirmed === true,
      Number(req.body?.confirmedChargeCap),
    )
    return res.json({ success: true, data })
  } catch (error) { return sendError(res, error) }
}
