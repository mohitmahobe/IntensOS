import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import * as productService from '../services/productService.js';
import { VerificationError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const createProductSchema = z.object({
  productId: z.string().min(2).max(20),
  name: z.string().min(2).max(120),
  description: z.string().min(4).max(500),
  category: z.string().min(2).max(60),
  price: z.coerce.number().positive(),
  stock: z.coerce.number().int().min(0),
  reorderThreshold: z.coerce.number().int().min(0).optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
  sku: z.string().min(2).max(40),
});

const updateProductSchema = z.object({
  stock: z.coerce.number().int().min(0).max(100000).optional(),
  price: z.coerce.number().positive().optional(),
  status: z.enum(['active', 'low_stock', 'out_of_stock', 'discontinued']).optional(),
});

router.get('/', requirePermission('product:read'), async (req, res, next) => {
  try {
    const result = await productService.listProducts(req.user!.workspaceId, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      status: typeof req.query.status === 'string' ? (req.query.status as never) : undefined,
      maxStock: req.query.maxStock ? Number(req.query.maxStock) : undefined,
      sortBy: typeof req.query.sortBy === 'string' ? (req.query.sortBy as never) : undefined,
      sortOrder: req.query.sortOrder === 'asc' ? 'asc' : req.query.sortOrder === 'desc' ? 'desc' : undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 25,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/compare', requirePermission('product:compare'), async (req, res, next) => {
  try {
    const idsParam = typeof req.query.ids === 'string' ? req.query.ids : undefined;
    const productIds = idsParam
      ? idsParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const result = await productService.compareProducts(req.user!.workspaceId, {
      productIds,
      sortBy: typeof req.query.sortBy === 'string' ? (req.query.sortBy as never) : 'rating',
      limit: req.query.limit ? Number(req.query.limit) : 3,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('product:read'), async (req, res, next) => {
  try {
    const product = await productService.getProductById(req.user!.workspaceId, String(req.params.id));
    res.json({ success: true, data: product });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermission('product:write'),
  idempotencyMiddleware,
  validateBody(createProductSchema),
  async (req, res, next) => {
    try {
      const created = await productService.createProduct(req.user!.workspaceId, req.body);
      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'product.create',
        resourceType: 'product',
        resourceId: created.productId,
        newState: { productId: created.productId, stock: created.stock, price: created.price },
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requirePermission('product:write'),
  idempotencyMiddleware,
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const { previousState, updatedProduct } = await productService.updateProductInventory(
        req.user!.workspaceId,
        String(req.params.id),
        req.body
      );

      // Independent post-write verification
      const verified = await productService.getProductById(
        req.user!.workspaceId,
        updatedProduct.productId
      );
      if (typeof req.body.stock === 'number' && verified.stock !== req.body.stock) {
        throw new VerificationError('Updated stock value did not match re-fetched product.');
      }

      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'product.update_inventory',
        resourceType: 'product',
        resourceId: updatedProduct.productId,
        previousState,
        newState: {
          productId: verified.productId,
          stock: verified.stock,
          price: verified.price,
          status: verified.status,
        },
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });

      res.json({
        success: true,
        data: {
          product: verified,
          verification: {
            status: 'verified',
            summary: `Inventory updated and verified successfully (stock=${verified.stock}).`,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
