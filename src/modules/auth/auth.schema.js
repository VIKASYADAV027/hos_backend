import { z } from 'zod';

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).optional(),
    username: z.string().trim().min(1).optional(),
    email: z.string().trim().email().optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine(
    (data) => Boolean(data.identifier || data.username || data.email),
    {
      message: 'Provide username, email, or identifier',
      path: ['identifier'],
    }
  );
