import { z } from 'zod';

export const symptomIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Symptom ID must be a positive integer'),
});

export const listSymptomsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
});

export const createSymptomSchema = z.object({
  symptom_name: z.string().trim().min(2, 'Symptom name must be at least 2 characters').max(120),
  category: z.string().trim().max(100).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
});

export const updateSymptomSchema = z
  .object({
    symptom_name: z.string().trim().min(2).max(120).optional(),
    category: z.string().trim().max(100).optional().nullable(),
    description: z.string().trim().max(500).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
