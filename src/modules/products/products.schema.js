import { z } from 'zod';

export const productIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Product ID must be a positive integer'),
});

export const listProductsQuerySchema = z.object({
  is_common: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  category: z.string().trim().max(100).optional(),
  search: z.string().trim().max(100).optional(),
  low_stock: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export const createProductSchema = z.object({
  product_name: z.string().trim().min(2, 'Product name is required').max(150),
  generic_name: z.string().trim().max(150).optional().nullable(),
  category: z.string().trim().max(100).optional().nullable(),
  unit_price: z.coerce.number().min(0, 'unit_price must be non-negative').default(0),
  stock_quantity: z.coerce.number().int().min(0, 'stock_quantity must be non-negative').default(0),
  reorder_level: z.coerce.number().int().min(0, 'reorder_level must be non-negative').default(50),
  is_common: z.boolean().optional().default(true),
  expiry_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'expiry_date must be in YYYY-MM-DD format')
    .optional()
    .nullable(),
});

export const updateProductSchema = z
  .object({
    product_name: z.string().trim().min(2).max(150).optional(),
    generic_name: z.string().trim().max(150).optional().nullable(),
    category: z.string().trim().max(100).optional().nullable(),
    unit_price: z.coerce.number().min(0).optional(),
    stock_quantity: z.coerce.number().int().min(0).optional(),
    stock_adjustment: z.coerce.number().int().optional(),
    reorder_level: z.coerce.number().int().min(0).optional(),
    is_common: z.boolean().optional(),
    expiry_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'expiry_date must be in YYYY-MM-DD format')
      .optional()
      .nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })
  .refine(
    (data) => !(data.stock_quantity !== undefined && data.stock_adjustment !== undefined),
    {
      message: 'Provide either stock_quantity or stock_adjustment, not both',
      path: ['stock_adjustment'],
    }
  );
