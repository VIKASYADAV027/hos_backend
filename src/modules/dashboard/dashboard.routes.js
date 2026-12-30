import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import {
  getDiagnosesTodayChart,
  getDiagnosisStatusChart,
  getLowStockAlerts,
  getMostUsedProductsChart,
  getSummary,
} from './dashboard.controller.js';

const router = Router();

router.use(authenticate, authorize('Admin', 'Staff'));

router.get('/summary', getSummary);
router.get('/charts/diagnosis-status', getDiagnosisStatusChart);
router.get('/charts/diagnoses-today', getDiagnosesTodayChart);
router.get('/charts/most-used-products', getMostUsedProductsChart);
router.get('/alerts/low-stock', getLowStockAlerts);

export default router;
