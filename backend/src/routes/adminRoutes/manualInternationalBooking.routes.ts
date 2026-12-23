import { Router } from 'express'
import multer from 'multer'
import {
  cancelAdminManualInternationalBookingController,
  approveManualInternationalFinancialsController,
  attachManualInternationalAwbController,
  confirmManualInternationalBookingController,
  getAdminManualInternationalBookingController,
  listAdminManualInternationalBookingsController,
  rejectManualInternationalBookingController,
  requestManualInternationalCorrectionController,
} from '../../controllers/admin/manualInternationalBooking.controller'
import { isAdminMiddleware } from '../../middlewares/isAdmin'
import { requireAuth } from '../../middlewares/requireAuth'

const labelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, file.mimetype === 'application/pdf'),
})
const router = Router()
router.use(requireAuth, isAdminMiddleware)
router.get('/', listAdminManualInternationalBookingsController)
router.get('/:id', getAdminManualInternationalBookingController)
router.post('/:id/correction', requestManualInternationalCorrectionController)
router.post('/:id/reject', rejectManualInternationalBookingController)
router.post('/:id/attach-awb', labelUpload.single('label'), attachManualInternationalAwbController)
router.post('/:id/approve-financials', approveManualInternationalFinancialsController)
router.post('/:id/confirm', confirmManualInternationalBookingController)
router.post('/:id/cancel', cancelAdminManualInternationalBookingController)
export default router
