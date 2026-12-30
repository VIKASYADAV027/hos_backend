import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { loginSchema } from './auth.schema.js';
import { getCurrentUser, login } from './auth.controller.js';

const router = Router();

router.post('/login', validate({ body: loginSchema }), login);
router.get('/me', authenticate, getCurrentUser);

export default router;
