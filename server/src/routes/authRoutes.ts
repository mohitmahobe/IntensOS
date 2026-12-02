import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { DEFAULT_WORKSPACE_ID } from '../db/seedData.js';
import { requireAuth, signAuthToken } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { User, Workspace } from '../models/index.js';
import { recordAuditLog } from '../services/auditService.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';
import { getRolePermissions } from '../utils/rbac.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  title: z.string().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function setAuthCookie(res: import('express').Response, token: string) {
  res.cookie(env.COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password, title } = req.body as z.infer<typeof registerSchema>;
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Security: self-registered accounts always start as VIEWER (prevent mass-assignment privilege escalation)
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'VIEWER',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: title?.trim() || 'Workspace Member',
      lastLoginAt: new Date(),
    });

    const authUser = {
      userId: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
      workspaceId: user.workspaceId,
    };

    const token = signAuthToken(authUser);
    setAuthCookie(res, token);

    await recordAuditLog({
      actorId: authUser.userId,
      actorName: authUser.name,
      actorRole: authUser.role,
      workspaceId: authUser.workspaceId,
      actionId: 'auth.register',
      resourceType: 'user',
      resourceId: authUser.userId,
      permissionDecision: 'ALLOWED',
      reason: 'New user registered with default VIEWER role',
    });

    res.status(201).json({
      success: true,
      data: {
        token,
        user: {
          ...authUser,
          title: user.title,
          permissions: getRolePermissions(user.role),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const authUser = {
      userId: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
      workspaceId: user.workspaceId,
    };

    const token = signAuthToken(authUser);
    setAuthCookie(res, token);

    await recordAuditLog({
      actorId: authUser.userId,
      actorName: authUser.name,
      actorRole: authUser.role,
      workspaceId: authUser.workspaceId,
      actionId: 'auth.login',
      resourceType: 'user',
      resourceId: authUser.userId,
      permissionDecision: 'ALLOWED',
      reason: 'Authenticated via credentials',
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          ...authUser,
          title: user.title,
          permissions: getRolePermissions(user.role),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie(env.COOKIE_NAME);
  res.json({ success: true, data: { loggedOut: true } });
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [userDoc, workspace] = await Promise.all([
      User.findById(req.user!.userId).select('-passwordHash').lean(),
      Workspace.findOne({ workspaceId: req.user!.workspaceId }).lean(),
    ]);
    if (!userDoc) {
      throw new UnauthorizedError();
    }

    res.json({
      success: true,
      data: {
        user: {
          userId: String(userDoc._id),
          email: userDoc.email,
          name: userDoc.name,
          role: userDoc.role,
          title: userDoc.title,
          workspaceId: userDoc.workspaceId,
          permissions: getRolePermissions(userDoc.role),
        },
        workspace,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/demo-accounts', (_req, res) => {
  const isProd = env.NODE_ENV === 'production';
  res.json({
    success: true,
    data: {
      enabled: !isProd,
      accounts: isProd
        ? []
        : [
            { role: 'ADMIN', email: 'admin@intentos.demo', name: 'Elena Vance', summary: 'Full access, team & RBAC management, approvals' },
            { role: 'MANAGER', email: 'manager@intentos.demo', name: 'Marcus Sterling', summary: 'Update inventory, retry payments, generate reports' },
            { role: 'ANALYST', email: 'analyst@intentos.demo', name: 'Priya Nair', summary: 'Analyze failures, compare products, export CSV (no writes)' },
            { role: 'VIEWER', email: 'viewer@intentos.demo', name: 'Devon Brooks', summary: 'Read-only dashboard & catalog inspection' },
          ],
    },
  });
});

export default router;
