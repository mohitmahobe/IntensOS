import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import * as transactionService from '../services/transactionService.js';
import { VerificationError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const statusUpdateSchema = z.object({
  status: z.enum(['succeeded', 'failed', 'pending', 'refunded']),
  reason: z.string().optional(),
});

router.get('/', requirePermission('transaction:read'), async (req, res, next) => {
  try {
    const result = await transactionService.listTransactions(req.user!.workspaceId, {
      status: typeof req.query.status === 'string' ? (req.query.status as never) : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      dateRange: typeof req.query.dateRange === 'string' ? req.query.dateRange : undefined,
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      paymentMethod:
        typeof req.query.paymentMethod === 'string' ? (req.query.paymentMethod as never) : undefined,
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

router.get('/failed', requirePermission('transaction:read'), async (req, res, next) => {
  try {
    const dateRange = typeof req.query.dateRange === 'string' ? req.query.dateRange : undefined;
    const [failed, analysis] = await Promise.all([
      transactionService.getFailedTransactions(req.user!.workspaceId, { dateRange }),
      transactionService.analyzeFailedPayments(req.user!.workspaceId, { dateRange }),
    ]);
    res.json({ success: true, data: { ...failed, analysis } });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('transaction:read'), async (req, res, next) => {
  try {
    const txn = await transactionService.getTransactionById(
      req.user!.workspaceId,
      String(req.params.id)
    );
    res.json({ success: true, data: txn });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/retry',
  requirePermission('transaction:retry'),
  idempotencyMiddleware,
  async (req, res, next) => {
    try {
      const { previousState, updatedTransaction } = await transactionService.retrySimulatedPayment(
        req.user!.workspaceId,
        String(req.params.id)
      );

      const verified = await transactionService.getTransactionById(
        req.user!.workspaceId,
        updatedTransaction.transactionId
      );
      if (verified.status !== 'succeeded') {
        throw new VerificationError('Simulated payment retry failed verification.');
      }

      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'transaction.retry_simulated',
        resourceType: 'transaction',
        resourceId: verified.transactionId,
        previousState,
        newState: { status: verified.status, retryCount: verified.retryCount },
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });

      res.json({
        success: true,
        data: {
          transaction: verified,
          verification: {
            status: 'verified',
            summary: `Simulated retry succeeded and verified for ${verified.transactionId}.`,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  requirePermission('transaction:write'),
  idempotencyMiddleware,
  validateBody(statusUpdateSchema),
  async (req, res, next) => {
    try {
      const { previousState, updatedTransaction } =
        await transactionService.updateTransactionStatus(
          req.user!.workspaceId,
          String(req.params.id),
          req.body.status,
          req.body.reason
        );

      const verified = await transactionService.getTransactionById(
        req.user!.workspaceId,
        updatedTransaction.transactionId
      );
      if (verified.status !== req.body.status) {
        throw new VerificationError('Transaction status update failed state verification.');
      }

      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'transaction.update_status',
        resourceType: 'transaction',
        resourceId: verified.transactionId,
        previousState,
        newState: { status: verified.status },
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });

      res.json({ success: true, data: verified });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
