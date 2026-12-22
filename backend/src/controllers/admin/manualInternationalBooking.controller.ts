import { Response } from 'express'
import {
  cancelManualInternationalBooking,
  approveManualInternationalFinancials,
  attachExternalInternationalAwb,
  confirmManualInternationalBooking,
  getManualInternationalBooking,
  listAdminManualInternationalBookings,
  reviewManualInternationalBooking,
} from '../../models/services/manualInternationalBooking.service'

const sendError = (res: Response, error: any) => res.status(Number(error?.statusCode || error?.status || 500)).json({
  success: false,
  message: error?.message || 'Manual international booking operation failed',
})
const context = (req: any) => ({ actorUserId: req.user?.sub, actorType: 'admin' as const, requestId: req.requestId, ipAddress: req.ip, userAgent: req.get('user-agent') })

export const listAdminManualInternationalBookingsController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await listAdminManualInternationalBookings({ status: req.query.status, search: req.query.search }) }) }
  catch (error) { return sendError(res, error) }
}
export const getAdminManualInternationalBookingController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await getManualInternationalBooking(req.params.id) }) }
  catch (error) { return sendError(res, error) }
}
export const requestManualInternationalCorrectionController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await reviewManualInternationalBooking(req.params.id, 'needs_correction', req.body?.reason, context(req)) }) }
  catch (error) { return sendError(res, error) }
}
export const rejectManualInternationalBookingController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await reviewManualInternationalBooking(req.params.id, 'rejected', req.body?.reason, context(req)) }) }
  catch (error) { return sendError(res, error) }
}
export const attachManualInternationalAwbController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await attachExternalInternationalAwb(req.params.id, req.body, req.file, context(req)) }) }
  catch (error) { return sendError(res, error) }
}
export const approveManualInternationalFinancialsController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await approveManualInternationalFinancials(req.params.id, req.body, context(req)) }) }
  catch (error) { return sendError(res, error) }
}
export const confirmManualInternationalBookingController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await confirmManualInternationalBooking(req.params.id, req.get('idempotency-key') || req.body?.idempotencyKey, context(req)) }) }
  catch (error) { return sendError(res, error) }
}
export const cancelAdminManualInternationalBookingController = async (req: any, res: Response) => {
  try { return res.json({ success: true, data: await cancelManualInternationalBooking(req.params.id, req.body?.reason, context(req)) }) }
  catch (error) { return sendError(res, error) }
}
