import { Response } from 'express'
import {
  cancelManualInternationalBooking,
  getManualInternationalBooking,
  getSellerManualInternationalLabel,
  listSellerManualInternationalBookings,
  submitManualInternationalBooking,
} from '../models/services/manualInternationalBooking.service'

const sendError = (res: Response, error: any) => res.status(Number(error?.statusCode || error?.status || 500)).json({
  success: false,
  message: error?.message || 'Manual international booking operation failed',
})

const sellerId = (req: any) => String(req.user?.merchantSub || req.user?.sub || '').trim()
const context = (req: any) => ({
  actorUserId: String(req.user?.actorSub || req.user?.sub || '').trim() || null,
  actorType: 'seller' as const,
  requestId: req.requestId,
  ipAddress: req.ip,
  userAgent: req.get('user-agent'),
})

export const submitManualInternationalBookingController = async (req: any, res: Response) => {
  try {
    const data = await submitManualInternationalBooking(sellerId(req), String(req.body?.orderId || ''), req.body?.note, context(req))
    return res.status(201).json({ success: true, data })
  } catch (error) { return sendError(res, error) }
}

export const cancelSellerManualInternationalBookingController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await cancelManualInternationalBooking(req.params.id, req.body?.reason, context(req), sellerId(req)) }) }
  catch (error) { return sendError(res, error) }
}

export const listSellerManualInternationalBookingsController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await listSellerManualInternationalBookings(sellerId(req)) }) }
  catch (error) { return sendError(res, error) }
}

export const getSellerManualInternationalBookingController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await getManualInternationalBooking(req.params.id, sellerId(req)) }) }
  catch (error) { return sendError(res, error) }
}

export const downloadSellerManualInternationalLabelController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await getSellerManualInternationalLabel(req.params.id, sellerId(req)) }) }
  catch (error) { return sendError(res, error) }
}
