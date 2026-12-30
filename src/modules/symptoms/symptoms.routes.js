import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  createSymptomSchema,
  listSymptomsQuerySchema,
  symptomIdParamsSchema,
  updateSymptomSchema,
} from './symptoms.schema.js';
import {
  createSymptom,
  deleteSymptom,
  listSymptoms,
  updateSymptom,
} from './symptoms.controller.js';

const router = Router();

router.use(authenticate, authorize('Admin', 'Staff'));

router.get('/', validate({ query: listSymptomsQuerySchema }), listSymptoms);
router.post('/', validate({ body: createSymptomSchema }), createSymptom);
router.patch(
  '/:id',
  validate({ params: symptomIdParamsSchema, body: updateSymptomSchema }),
  updateSymptom
);
router.delete(
  '/:id',
  authorize('Admin'),
  validate({ params: symptomIdParamsSchema }),
  deleteSymptom
);

export default router;
