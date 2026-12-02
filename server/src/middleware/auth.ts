import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { hasPermission, type Permission, type UserRole } from '../utils/rbac.js';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  workspaceId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.userId,
      email: user.email,
      name: user.name,
      role: user.role,
      workspaceId: user.workspaceId,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookieToken = req.cookies?.[env.COOKIE_NAME] as string | undefined;
    const token = bearerToken || cookieToken;

    if (!token) {
      throw new UnauthorizedError('Authentication token is missing.');
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as {
      sub: string;
      email: string;
      name: string;
      role: UserRole;
      workspaceId: string;
    };

    const userDoc = await User.findById(decoded.sub).select('name email role workspaceId').lean();
    if (!userDoc) {
      throw new UnauthorizedError('User account no longer exists.');
    }

    req.user = {
      userId: String(userDoc._id),
      email: userDoc.email,
      name: userDoc.name,
      role: userDoc.role,
      workspaceId: userDoc.workspaceId,
    };

    next();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      next(err);
      return;
    }
    next(new UnauthorizedError('Invalid or expired authentication token.'));
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!hasPermission(req.user.role, permission)) {
      next(
        new ForbiddenError(
          `Role '${req.user.role}' lacks required permission '${permission}'.`,
          { requiredPermission: permission, userRole: req.user.role }
        )
      );
      return;
    }
    next();
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(
        new ForbiddenError(`Role '${req.user.role}' is not permitted for this resource.`, {
          allowedRoles: roles,
          userRole: req.user.role,
        })
      );
      return;
    }
    next();
  };
}
