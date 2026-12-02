import { Router } from 'express';
import { z } from 'zod';
import { listRegisteredActions } from '../engine/actionRegistry.js';
import { structuredIntentSchema, validateStructuredIntent } from '../engine/intentSchema.js';
import {
  cancelWorkflow,
  executeWorkflow,
  planWorkflow,
  retryWorkflow,
} from '../engine/workflowEngine.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { validateBody } from '../middleware/validate.js';
import { AuditLog, Workflow, WorkflowExecution } from '../models/index.js';
import { NotFoundError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const planSchema = z.object({
  command: z.string().min(2),
  intent: structuredIntentSchema.extend({
    provider: z.enum(['gemini', 'deterministic']).optional(),
  }),
});

const executeSchema = z.object({
  workflowId: z.string().optional(),
  command: z.string().optional(),
  intent: structuredIntentSchema
    .extend({ provider: z.enum(['gemini', 'deterministic']).optional() })
    .optional(),
  approved: z.boolean().optional().default(false),
  idempotencyKey: z.string().optional(),
});

router.get('/actions', (_req, res) => {
  res.json({
    success: true,
    data: listRegisteredActions(),
  });
});

router.get('/', requirePermission('workflow:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20)));
    const query: Record<string, unknown> = { workspaceId: req.user!.workspaceId };
    if (typeof req.query.status === 'string' && req.query.status !== 'all') {
      query.status = req.query.status;
    }

    const [items, total] = await Promise.all([
      Workflow.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Workflow.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/plan',
  requirePermission('workflow:execute'),
  validateBody(planSchema),
  async (req, res, next) => {
    try {
      const { command, intent } = req.body as z.infer<typeof planSchema>;
      const validated = validateStructuredIntent(intent, intent.provider ?? 'deterministic');
      const workflow = await planWorkflow(req.user!, validated, command);
      res.status(201).json({ success: true, data: workflow });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/execute',
  requirePermission('workflow:execute'),
  idempotencyMiddleware,
  validateBody(executeSchema),
  async (req, res, next) => {
    try {
      const { workflowId, command, intent, approved, idempotencyKey } = req.body as z.infer<
        typeof executeSchema
      >;

      let targetWorkflowId = workflowId;
      if (!targetWorkflowId) {
        if (!command || !intent) {
          res.status(400).json({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Provide either workflowId or both command and intent.',
            },
          });
          return;
        }
        const validated = validateStructuredIntent(intent, intent.provider ?? 'deterministic');
        const planned = await planWorkflow(req.user!, validated, command, idempotencyKey);
        targetWorkflowId = planned.workflowId;
      }

      const executed = await executeWorkflow(targetWorkflowId, req.user!, { approved });
      res.json({ success: true, data: executed });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id', requirePermission('workflow:read'), async (req, res, next) => {
  try {
    const workflow = await Workflow.findOne({
      workflowId: String(req.params.id),
      workspaceId: req.user!.workspaceId,
    }).lean();
    if (!workflow) {
      throw new NotFoundError('Workflow', String(req.params.id));
    }

    const [auditLogs, executions] = await Promise.all([
      AuditLog.find({ workflowId: workflow.workflowId, workspaceId: req.user!.workspaceId })
        .sort({ timestamp: 1 })
        .lean(),
      WorkflowExecution.find({ workflowId: workflow.workflowId, workspaceId: req.user!.workspaceId })
        .sort({ attemptNumber: -1 })
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        workflow,
        auditLogs,
        executions,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', requirePermission('workflow:execute'), async (req, res, next) => {
  try {
    const executed = await executeWorkflow(String(req.params.id), req.user!, { approved: true });
    res.json({ success: true, data: executed });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/retry', requirePermission('workflow:execute'), async (req, res, next) => {
  try {
    const executed = await retryWorkflow(String(req.params.id), req.user!, true);
    res.json({ success: true, data: executed });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requirePermission('workflow:cancel'), async (req, res, next) => {
  try {
    const cancelled = await cancelWorkflow(String(req.params.id), req.user!);
    res.json({ success: true, data: cancelled });
  } catch (err) {
    next(err);
  }
});

export default router;
