import { Router } from 'express'
import {
  calculateInternationalRateQuote,
  listInternationalCourierCatalog,
} from '../controllers/admin/internationalRates.controller'
import { requireAuth } from '../middlewares/requireAuth'

const router = Router()

router.post('/quote', requireAuth, calculateInternationalRateQuote)
router.get('/couriers', requireAuth, listInternationalCourierCatalog)

export default router
