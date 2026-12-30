import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  createProductSchema,
  listProductsQuerySchema,
  productIdParamsSchema,
  updateProductSchema,
} from './products.schema.js';
import {
  createProduct,
  listProducts,
  updateProduct,
} from './products.controller.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize('Admin', 'Staff'), validate({ query: listProductsQuerySchema }), listProducts);
router.post('/', authorize('Admin'), validate({ body: createProductSchema }), createProduct);
router.patch(
  '/:id',
  authorize('Admin'),
  validate({ params: productIdParamsSchema, body: updateProductSchema }),
  updateProduct
);

export default router;
