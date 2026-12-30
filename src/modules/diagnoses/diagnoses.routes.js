import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  createDiagnosisSchema,
  diagnosisIdParamsSchema,
  listDiagnosesQuerySchema,
  updateDiagnosisStatusSchema,
} from './diagnoses.schema.js';
import {
  createDiagnosis,
  listDiagnoses,
  updateDiagnosisStatus,
} from './diagnoses.controller.js';

const router = Router();

router.use(authenticate, authorize('Admin', 'Staff'));

router.post('/', validate({ body: createDiagnosisSchema }), createDiagnosis);
router.get('/', validate({ query: listDiagnosesQuerySchema }), listDiagnoses);
router.patch(
  '/:id/status',
  validate({ params: diagnosisIdParamsSchema, body: updateDiagnosisStatusSchema }),
  updateDiagnosisStatus
);

export default router;
