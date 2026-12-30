import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { phoneParamsSchema } from './relatives.schema.js';
import { getRelativeByPhone, getSharedRelatives } from './relatives.controller.js';

const router = Router();

router.use(authenticate, authorize('Admin', 'Staff'));

router.get('/shared', getSharedRelatives);
router.get('/by-phone/:phone', validate({ params: phoneParamsSchema }), getRelativeByPhone);

export default router;
