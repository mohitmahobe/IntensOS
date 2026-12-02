import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Notification, Workspace } from '../models/index.js';
import { recordAuditLog } from '../services/auditService.js';

const router = Router();
router.use(requireAuth);

const settingsSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  requireConfirmationForWrites: z.boolean().optional(),
  aiFallbackEnabled: z.boolean().optional(),
  maxWorkflowSteps: z.coerce.number().int().min(1).max(25).optional(),
});

router.get('/workspace', requirePermission('workspace:read'), async (req, res, next) => {
  try {
    const workspace = await Workspace.findOne({ workspaceId: req.user!.workspaceId }).lean();
    res.json({
      success: true,
      data: {
        workspace,
        aiStatus: {
          provider: env.AI_PROVIDER,
          geminiConfigured: Boolean(env.GEMINI_API_KEY),
          activeModel: env.GEMINI_API_KEY ? env.GEMINI_MODEL : 'deterministic-intent-engine-v1',
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/workspace/settings',
  requirePermission('workspace:manage'),
  validateBody(settingsSchema),
  async (req, res, next) => {
    try {
      const ws = await Workspace.findOne({ workspaceId: req.user!.workspaceId });
      if (!ws) {
        res.status(404).json({ success: false, error: { message: 'Workspace not found' } });
        return;
      }

      const prev = ws.toObject().settings;
      if (req.body.name) ws.name = req.body.name;
      if (typeof req.body.requireConfirmationForWrites === 'boolean') {
        ws.settings.requireConfirmationForWrites = req.body.requireConfirmationForWrites;
      }
      if (typeof req.body.aiFallbackEnabled === 'boolean') {
        ws.settings.aiFallbackEnabled = req.body.aiFallbackEnabled;
      }
      if (typeof req.body.maxWorkflowSteps === 'number') {
        ws.settings.maxWorkflowSteps = req.body.maxWorkflowSteps;
      }
      await ws.save();

      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'workspace.update_settings',
        resourceType: 'workspace',
        resourceId: ws.workspaceId,
        previousState: prev,
        newState: ws.settings,
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });

      res.json({ success: true, data: ws });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/notifications', requirePermission('notification:read'), async (req, res, next) => {
  try {
    const items = await Notification.find({ workspaceId: req.user!.workspaceId })
      .sort({ createdAt: -1 })
      .limit(40)
      .lean();
    const unreadCount = items.filter((n) => !n.read).length;
    res.json({ success: true, data: { items, unreadCount } });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/read-all', async (req, res, next) => {
  try {
    await Notification.updateMany(
      { workspaceId: req.user!.workspaceId, read: false },
      { $set: { read: true } }
    );
    res.json({ success: true, data: { updated: true } });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    const updated = await Notification.findOneAndUpdate(
      { workspaceId: req.user!.workspaceId, notificationId: req.params.id },
      { $set: { read: true } },
      { new: true }
    ).lean();
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
