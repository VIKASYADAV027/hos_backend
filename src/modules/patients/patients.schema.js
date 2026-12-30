import { z } from 'zod';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['Male', 'Female', 'Other'];

export const inlineRelativeSchema = z.object({
  full_name: z.string().trim().min(2, 'Relative full name is required').max(150),
  phone: z.string().trim().min(7, 'Relative phone number is required').max(20),
  address: z.string().trim().max(500).optional().nullable(),
  relationship: z.string().trim().min(1, 'Relationship is required').max(80),
  is_emergency: z.boolean().optional().default(false),
});

export const createPatientSchema = z.object({
  patient_code: z.string().trim().min(1).max(30).optional(),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date_of_birth must be in YYYY-MM-DD format')
    .optional()
    .nullable(),
  gender: z.enum(GENDERS),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  blood_group: z.enum(BLOOD_GROUPS).optional().nullable(),
  assigned_to: z.coerce.number().int().positive('assigned_to must be a positive integer').optional().nullable(),
  relatives: z.array(inlineRelativeSchema).optional().default([]),
});

export const assignPatientSchema = z.object({
  // `null` unassigns the patient; any other value must be a positive staff user ID.
  staff_id: z.union([
    z.null(),
    z.coerce.number().int().positive('Valid staff_id is required'),
  ]),
});

export const updatePatientSchema = z
  .object({
    patient_code: z.string().trim().min(1).max(30).optional(),
    full_name: z.string().trim().min(2).max(150).optional(),
    date_of_birth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'date_of_birth must be in YYYY-MM-DD format')
      .optional()
      .nullable(),
    gender: z.enum(GENDERS).optional(),
    phone: z.string().trim().min(7).max(20).optional().nullable(),
    address: z.string().trim().max(500).optional().nullable(),
    blood_group: z.enum(BLOOD_GROUPS).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const patientIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Patient ID must be a positive integer'),
});

export const listPatientsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  gender: z.enum(GENDERS).optional(),
  blood_group: z.enum(BLOOD_GROUPS).optional(),
  assigned_to: z.coerce.number().int().positive('assigned_to must be a positive integer').optional(),
  unassigned: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
