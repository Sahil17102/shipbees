// routes/shippingRateRoutes.ts
import { Router } from 'express'
import {
  bookDelhiveryLtlLastMileAppointmentController,
  cancelDelhiveryLtlPickupRequestController,
  cancelDelhiveryLtlShipmentController,
  createDelhiveryLtlPickupRequestController,
  createDelhiveryLtlManifestController,
  createDelhiveryLtlClientWarehouseController,
  generateDelhiveryLtlDocumentsController,
  getCourierCredentialsController,
  getDelhiveryLtlGeneratedDocumentStatusController,
  getDelhiveryLtlLrCopyController,
  getDelhiveryLtlShippingLabelUrlsController,
  getDelhiveryLtlManifestStatusController,
  getDelhiveryLtlShipmentUpdateStatusController,
  trackDelhiveryLtlShipmentController,
  testDelhiveryCredentialsController,
  updateDelhiveryLtlShipmentController,
  deleteShippingRateController,
  estimateDelhiveryLtlFreightController,
  fetchAvailableCouriersForAdmin,
  getAllCouriersController,
  getDelhiveryLtlExpectedTatController,
  getDelhiveryLtlFreightChargesController,
  getShippingRatesController,
  importShippingRatesController,
  checkDelhiveryLtlServiceabilityController,
  loginDelhiveryLtlController,
  logoutDelhiveryLtlController,
  requestDelhiveryLtlPasswordResetController,
  updateDelhiveryLtlClientWarehouseController,
  updateAmazonCredentialsController,
  updateDelhiveryCredentialsController,
  updateEkartCredentialsController,
  updateShadowfaxCredentialsController,
  updateVelocityCredentialsController,
  testVelocityCredentialsController,
  loadVelocityCouriersController,
  velocityOperationController,
  updateExpressFlyCredentialsController,
  testExpressFlyCredentialsController,
  updateXpressbeesAwbRangeController,
  updateXpressbeesCredentialsController,
  updateShippingRateController,
} from '../../controllers/admin/courier.controller'
import {
  createDilliKingAwbController,
  testDilliKingCredentialsController,
  trackDilliKingShipmentController,
  updateDilliKingCredentialsController,
} from '../../controllers/admin/dilliking.controller'
import {
  createIclAwbController,
  testIclCredentialsController,
  updateIclCredentialsController,
  updateIclUatCredentialsController,
} from '../../controllers/admin/iclInternational.controller'
import { createIclBookingAuthorizationController, listIclBookingReviewItemsController, secondApproveIclBookingAuthorizationController } from '../../controllers/admin/iclBookingAuthorization.controller'
import { isAdminMiddleware } from '../../middlewares/isAdmin'
import { requireAuth } from '../../middlewares/requireAuth'
import { upload } from '../../middlewares/upload'

const router = Router()

router.get('/shipping-rates', getShippingRatesController)
router.get('/list', getAllCouriersController)

router.put(
  '/shipping-rate/:id/:planId',
  requireAuth,
  isAdminMiddleware,
  updateShippingRateController,
)
router.post(
  '/shipping-rates/import',
  requireAuth,
  isAdminMiddleware,
  upload.single('file'),
  importShippingRatesController,
)
router.post('/available', requireAuth, fetchAvailableCouriersForAdmin)
router.get('/credentials', requireAuth, isAdminMiddleware, getCourierCredentialsController)
router.put('/credentials/dilliking', requireAuth, isAdminMiddleware, updateDilliKingCredentialsController)
router.post('/credentials/dilliking/test', requireAuth, isAdminMiddleware, testDilliKingCredentialsController)
router.post('/credentials/dilliking/awb', requireAuth, isAdminMiddleware, createDilliKingAwbController)
router.get('/credentials/dilliking/tracking', requireAuth, isAdminMiddleware, trackDilliKingShipmentController)
router.put('/credentials/icl', requireAuth, isAdminMiddleware, updateIclCredentialsController)
router.put('/credentials/icl/uat', requireAuth, isAdminMiddleware, updateIclUatCredentialsController)
router.post('/credentials/icl/test', requireAuth, isAdminMiddleware, testIclCredentialsController)
router.post('/credentials/icl/awb', requireAuth, isAdminMiddleware, createIclAwbController)
router.get('/icl-booking-authorizations', requireAuth, isAdminMiddleware, listIclBookingReviewItemsController)
router.post('/icl-booking-authorizations', requireAuth, isAdminMiddleware, createIclBookingAuthorizationController)
router.post('/icl-booking-authorizations/:id/second-approve', requireAuth, isAdminMiddleware, secondApproveIclBookingAuthorizationController)
router.put(
  '/credentials/delhivery',
  requireAuth,
  isAdminMiddleware,
  updateDelhiveryCredentialsController,
)
router.get(
  '/credentials/delhivery/test',
  requireAuth,
  isAdminMiddleware,
  testDelhiveryCredentialsController,
)
router.post(
  '/credentials/delhivery/ltl/password-reset',
  requireAuth,
  isAdminMiddleware,
  requestDelhiveryLtlPasswordResetController,
)
router.post(
  '/credentials/delhivery/ltl/login',
  requireAuth,
  isAdminMiddleware,
  loginDelhiveryLtlController,
)
router.get(
  '/credentials/delhivery/ltl/logout',
  requireAuth,
  isAdminMiddleware,
  logoutDelhiveryLtlController,
)
router.get(
  '/credentials/delhivery/ltl/serviceability',
  requireAuth,
  isAdminMiddleware,
  checkDelhiveryLtlServiceabilityController,
)
router.get(
  '/credentials/delhivery/ltl/tat',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlExpectedTatController,
)
router.post(
  '/credentials/delhivery/ltl/freight-estimate',
  requireAuth,
  isAdminMiddleware,
  estimateDelhiveryLtlFreightController,
)
router.get(
  '/credentials/delhivery/ltl/freight-charges',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlFreightChargesController,
)
router.post(
  '/credentials/delhivery/ltl/client-warehouse',
  requireAuth,
  isAdminMiddleware,
  createDelhiveryLtlClientWarehouseController,
)
router.patch(
  '/credentials/delhivery/ltl/client-warehouse',
  requireAuth,
  isAdminMiddleware,
  updateDelhiveryLtlClientWarehouseController,
)
router.post(
  '/credentials/delhivery/ltl/manifest',
  requireAuth,
  isAdminMiddleware,
  upload.any(),
  createDelhiveryLtlManifestController,
)
router.get(
  '/credentials/delhivery/ltl/manifest',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlManifestStatusController,
)
router.put(
  '/credentials/delhivery/ltl/lrn/:lrn',
  requireAuth,
  isAdminMiddleware,
  upload.any(),
  updateDelhiveryLtlShipmentController,
)
router.get(
  '/credentials/delhivery/ltl/lrn/update/status',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlShipmentUpdateStatusController,
)
router.delete(
  '/credentials/delhivery/ltl/lrn/:lrn',
  requireAuth,
  isAdminMiddleware,
  cancelDelhiveryLtlShipmentController,
)
router.get(
  '/credentials/delhivery/ltl/lrn/track',
  requireAuth,
  isAdminMiddleware,
  trackDelhiveryLtlShipmentController,
)
router.get(
  '/credentials/delhivery/ltl/labels/:size/:lrn',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlShippingLabelUrlsController,
)
router.get(
  '/credentials/delhivery/ltl/lr-copy/:lrn',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlLrCopyController,
)
router.post(
  '/credentials/delhivery/ltl/generate/:docType',
  requireAuth,
  isAdminMiddleware,
  generateDelhiveryLtlDocumentsController,
)
router.get(
  '/credentials/delhivery/ltl/generate/:docType/status/:jobId',
  requireAuth,
  isAdminMiddleware,
  getDelhiveryLtlGeneratedDocumentStatusController,
)
router.post(
  '/credentials/delhivery/ltl/appointments/lm',
  requireAuth,
  isAdminMiddleware,
  bookDelhiveryLtlLastMileAppointmentController,
)
router.post(
  '/credentials/delhivery/ltl/pickup-requests',
  requireAuth,
  isAdminMiddleware,
  createDelhiveryLtlPickupRequestController,
)
router.delete(
  '/credentials/delhivery/ltl/pickup-requests/:pickupId',
  requireAuth,
  isAdminMiddleware,
  cancelDelhiveryLtlPickupRequestController,
)
router.put(
  '/credentials/ekart',
  requireAuth,
  isAdminMiddleware,
  updateEkartCredentialsController,
)
router.put(
  '/credentials/shadowfax',
  requireAuth,
  isAdminMiddleware,
  updateShadowfaxCredentialsController,
)
router.put(
  '/credentials/velocity',
  requireAuth,
  isAdminMiddleware,
  updateVelocityCredentialsController,
)
router.post(
  '/credentials/velocity/test',
  requireAuth,
  isAdminMiddleware,
  testVelocityCredentialsController,
)
router.post(
  '/credentials/velocity/load-couriers',
  requireAuth,
  isAdminMiddleware,
  loadVelocityCouriersController,
)
router.post(
  '/credentials/velocity/operation/:operation',
  requireAuth,
  isAdminMiddleware,
  velocityOperationController,
)
router.put(
  '/credentials/expressfly',
  requireAuth,
  isAdminMiddleware,
  updateExpressFlyCredentialsController,
)
router.post(
  '/credentials/expressfly/test',
  requireAuth,
  isAdminMiddleware,
  testExpressFlyCredentialsController,
)
router.put(
  '/credentials/xpressbees',
  requireAuth,
  isAdminMiddleware,
  updateXpressbeesCredentialsController,
)
router.put(
  '/credentials/xpressbees/awb-range',
  requireAuth,
  isAdminMiddleware,
  updateXpressbeesAwbRangeController,
)
router.put(
  '/credentials/amazon',
  requireAuth,
  isAdminMiddleware,
  updateAmazonCredentialsController,
)
router.delete(
  '/shipping-rates/:planId/:id',
  requireAuth,
  isAdminMiddleware,
  deleteShippingRateController,
)

export default router
