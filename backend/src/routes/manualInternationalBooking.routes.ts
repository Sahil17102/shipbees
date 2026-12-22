import { Router } from 'express'
import {
  cancelSellerManualInternationalBookingController,
  downloadSellerManualInternationalLabelController,
  getSellerManualInternationalBookingController,
  listSellerManualInternationalBookingsController,
  submitManualInternationalBookingController,
} from '../controllers/manualInternationalBooking.controller'
import { requireAuth } from '../middlewares/requireAuth'

const router = Router()
router.use(requireAuth)
router.post('/', submitManualInternationalBookingController)
router.get('/', listSellerManualInternationalBookingsController)
router.get('/:id', getSellerManualInternationalBookingController)
router.post('/:id/cancel', cancelSellerManualInternationalBookingController)
router.get('/:id/label', downloadSellerManualInternationalLabelController)
export default router
