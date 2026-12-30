import { z } from 'zod';

const DIAGNOSIS_STATUSES = ['Active', 'Recovered', 'Under Observation'];
const SYMPTOM_SEVERITIES = ['Mild', 'Moderate', 'Severe'];

export const diagnosisIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Diagnosis ID must be a positive integer'),
});

export const createDiagnosisSchema = z.object({
  patient_id: z.coerce.number().int().positive('Valid patient_id is required'),
  diagnosis_title: z.string().trim().min(2, 'Diagnosis title is required').max(200),
  notes: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(DIAGNOSIS_STATUSES).optional().default('Active'),
  symptoms: z
    .array(
      z.object({
        symptom_id: z.coerce.number().int().positive('Valid symptom_id is required'),
        severity: z.enum(SYMPTOM_SEVERITIES).optional().default('Moderate'),
      })
    )
    .optional()
    .default([]),
  products: z
    .array(
      z.object({
        product_id: z.coerce.number().int().positive('Valid product_id is required'),
        quantity: z.coerce.number().int().positive('Quantity must be a positive integer'),
        dosage_notes: z.string().trim().max(500).optional().nullable(),
      })
    )
    .optional()
    .default([]),
});

export const updateDiagnosisStatusSchema = z.object({
  status: z.enum(DIAGNOSIS_STATUSES),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const listDiagnosesQuerySchema = z.object({
  patient_id: z.coerce.number().int().positive().optional(),
  status: z.enum(DIAGNOSIS_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  from_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'from_date must be YYYY-MM-DD')
    .optional(),
  to_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'to_date must be YYYY-MM-DD')
    .optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
