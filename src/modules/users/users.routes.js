import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { createUserSchema, listUsersQuerySchema } from './users.schema.js';
import { createUser, listUsers } from './users.controller.js';

const router = Router();

router.use(authenticate, authorize('Admin'));

router.post('/', validate({ body: createUserSchema }), createUser);
router.get('/', validate({ query: listUsersQuerySchema }), listUsers);

export default router;
