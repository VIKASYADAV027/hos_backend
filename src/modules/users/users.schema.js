import { z } from 'zod';

export const createUserSchema = z.object({
  role_name: z.enum(['Admin', 'Staff']).default('Staff'),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, dots, underscores, and hyphens'),
  email: z.string().trim().email('Valid email address is required').max(150),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  is_active: z.boolean().optional().default(true),
});

export const listUsersQuerySchema = z.object({
  role: z.enum(['Admin', 'Staff']).optional(),
  is_active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
