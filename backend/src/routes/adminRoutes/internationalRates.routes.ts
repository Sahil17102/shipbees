import { Router } from 'express'
import {
  calculateInternationalRateQuote,
  createInternationalZone,
  createInternationalRate,
  deleteInternationalZone,
  listInternationalZones,
  listInternationalRates,
  updateInternationalZone,
  updateInternationalZoneRates,
  updateInternationalRate,
} from '../../controllers/admin/internationalRates.controller'
import { isAdminMiddleware } from '../../middlewares/isAdmin'
import { requireAuth } from '../../middlewares/requireAuth'
import {
  checkInternationalServiceability,
  createInternationalServiceability,
  deleteInternationalServiceability,
  getInternationalPostalSyncStatus,
  listInternationalPostalCodes,
  listInternationalServiceability,
  startInternationalPostalSync,
  updateInternationalServiceability,
} from '../../controllers/admin/internationalServiceability.controller'

const router = Router()
router.use(requireAuth, isAdminMiddleware)
router.post('/quote', calculateInternationalRateQuote)
router.get('/rates', listInternationalRates)
router.post('/rates', createInternationalRate)
router.put('/rates/:id', updateInternationalRate)
router.get('/zones', listInternationalZones)
router.post('/zones', createInternationalZone)
router.put('/zones/:id', updateInternationalZone)
router.put('/zones/:id/rates', updateInternationalZoneRates)
router.delete('/zones/:id', deleteInternationalZone)
router.get('/serviceability', listInternationalServiceability)
router.get('/serviceability/postal-codes', listInternationalPostalCodes)
router.get('/serviceability/sync', getInternationalPostalSyncStatus)
router.post('/serviceability/sync', startInternationalPostalSync)
router.post('/serviceability', createInternationalServiceability)
router.post('/serviceability/check', checkInternationalServiceability)
router.put('/serviceability/:id', updateInternationalServiceability)
router.delete('/serviceability/:id', deleteInternationalServiceability)

export default router
