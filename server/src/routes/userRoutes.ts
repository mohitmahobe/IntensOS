import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/index.js';
import { recordAuditLog } from '../services/auditService.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import { getRolePermissions, ROLE_DESCRIPTIONS } from '../utils/rbac.js';

const router = Router();
router.use(requireAuth);

const roleUpdateSchema = z.object({
  role: z.enum(['ADMIN', 'MANAGER', 'ANALYST', 'VIEWER']),
});

router.get('/', requirePermission('user:read'), async (req, res, next) => {
  try {
    const users = await User.find({ workspaceId: req.user!.workspaceId })
      .select('-passwordHash')
      .sort({ createdAt: 1 })
      .lean();

    res.json({
      success: true,
      data: {
        users: users.map((u) => ({
          ...u,
          userId: String(u._id),
          permissions: getRolePermissions(u.role),
        })),
        roles: Object.entries(ROLE_DESCRIPTIONS).map(([role, description]) => ({
          role,
          description,
          permissions: getRolePermissions(role as never),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/role',
  requirePermission('user:manage'),
  validateBody(roleUpdateSchema),
  async (req, res, next) => {
    try {
      const targetUser = await User.findOne({
        _id: req.params.id,
        workspaceId: req.user!.workspaceId,
      });
      if (!targetUser) {
        throw new NotFoundError('User', String(req.params.id));
      }

      if (String(targetUser._id) === req.user!.userId && req.body.role !== 'ADMIN') {
        throw new ValidationError('Administrators cannot demote their own active session role.');
      }

      const previousRole = targetUser.role;
      targetUser.role = req.body.role;
      await targetUser.save();

      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'user.update_role',
        resourceType: 'user',
        resourceId: String(targetUser._id),
        previousState: { role: previousRole },
        newState: { role: targetUser.role },
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });

      res.json({
        success: true,
        data: {
          userId: String(targetUser._id),
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
          permissions: getRolePermissions(targetUser.role),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
