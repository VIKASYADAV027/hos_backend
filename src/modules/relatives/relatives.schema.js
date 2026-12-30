import { z } from 'zod';

export const phoneParamsSchema = z.object({
  phone: z.string().trim().min(3, 'Phone number is required').max(20),
});

export const patientRelativesParamsSchema = z.object({
  patientId: z.coerce.number().int().positive('Patient ID must be a positive integer'),
});

export const unlinkRelativeParamsSchema = z.object({
  patientId: z.coerce.number().int().positive('Patient ID must be a positive integer'),
  relativeId: z.coerce.number().int().positive('Relative ID must be a positive integer'),
});

export const linkRelativeSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(20),
  address: z.string().trim().max(500).optional().nullable(),
  relationship: z.string().trim().min(1, 'Relationship is required').max(80),
  is_emergency: z.boolean().optional().default(false),
});
