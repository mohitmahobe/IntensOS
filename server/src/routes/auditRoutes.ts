import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { AuditLog } from '../models/index.js';
import { listAuditLogs } from '../services/auditService.js';
import { NotFoundError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

router.get('/', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const data = await listAuditLogs(req.user!.workspaceId, {
      workflowId: typeof req.query.workflowId === 'string' ? req.query.workflowId : undefined,
      actionId: typeof req.query.actionId === 'string' ? req.query.actionId : undefined,
      permissionDecision:
        req.query.permissionDecision === 'ALLOWED' || req.query.permissionDecision === 'DENIED'
          ? req.query.permissionDecision
          : undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 30,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const log = await AuditLog.findOne({
      workspaceId: req.user!.workspaceId,
      auditId: String(req.params.id),
    }).lean();
    if (!log) {
      throw new NotFoundError('AuditLog', String(req.params.id));
    }
    res.json({ success: true, data: log });
  } catch (err) {
    next(err);
  }
});

export default router;
