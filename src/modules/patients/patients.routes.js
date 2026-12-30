import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  assignPatientSchema,
  createPatientSchema,
  listPatientsQuerySchema,
  patientIdParamsSchema,
  updatePatientSchema,
} from './patients.schema.js';
import {
  assignPatient,
  createPatient,
  getPatientById,
  listPatients,
  updatePatient,
} from './patients.controller.js';
import {
  linkRelativeToPatient,
  unlinkRelativeFromPatient,
} from '../relatives/relatives.controller.js';
import {
  linkRelativeSchema,
  patientRelativesParamsSchema,
  unlinkRelativeParamsSchema,
} from '../relatives/relatives.schema.js';

const router = Router();

router.use(authenticate, authorize('Admin', 'Staff'));

router.post('/', validate({ body: createPatientSchema }), createPatient);
router.get('/', validate({ query: listPatientsQuerySchema }), listPatients);
router.get('/:id', validate({ params: patientIdParamsSchema }), getPatientById);
router.patch(
  '/:id',
  validate({ params: patientIdParamsSchema, body: updatePatientSchema }),
  updatePatient
);
router.patch(
  '/:id/assign',
  authorize('Admin'),
  validate({ params: patientIdParamsSchema, body: assignPatientSchema }),
  assignPatient
);

// Nested routes: POST/DELETE /api/v1/patients/:patientId/relatives
router.post(
  '/:patientId/relatives',
  validate({ params: patientRelativesParamsSchema, body: linkRelativeSchema }),
  linkRelativeToPatient
);
router.delete(
  '/:patientId/relatives/:relativeId',
  validate({ params: unlinkRelativeParamsSchema }),
  unlinkRelativeFromPatient
);

export default router;
