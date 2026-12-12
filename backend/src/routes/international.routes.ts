import { Router } from 'express'
import { calculateInternationalRateQuote } from '../controllers/admin/internationalRates.controller'
import { requireAuth } from '../middlewares/requireAuth'

const router = Router()

router.post('/quote', requireAuth, calculateInternationalRateQuote)

export default router
