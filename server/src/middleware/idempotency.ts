import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { IdempotencyRecord } from '../models/index.js';
import { ConflictError } from '../utils/errors.js';

export async function idempotencyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const headerKey = req.headers['idempotency-key'];
  const bodyKey =
    typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
  const key = (typeof headerKey === 'string' ? headerKey.trim() : '') || bodyKey?.trim();

  if (!key || !req.user) {
    next();
    return;
  }

  const endpoint = `${req.method}:${req.baseUrl}${req.path}`;
  const requestHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(req.body ?? {}))
    .digest('hex');

  try {
    const existing = await IdempotencyRecord.findOne({
      key,
      userId: req.user.userId,
      endpoint,
    }).lean();

    if (existing) {
      if (existing.requestHash !== requestHash) {
        next(
          new ConflictError(
            'Idempotency key was reused with different request parameters.',
            { idempotencyKey: key }
          )
        );
        return;
      }

      res.setHeader('X-Idempotency-Replay', 'true');
      res.status(existing.statusCode).json({
        ...(existing.responseBody as Record<string, unknown>),
        idempotentReplay: true,
      });
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: Record<string, unknown>) => {
      if (res.statusCode >= 200 && res.statusCode < 500 && req.user) {
        IdempotencyRecord.create({
          key,
          userId: req.user.userId,
          workspaceId: req.user.workspaceId,
          endpoint,
          requestHash,
          statusCode: res.statusCode,
          responseBody: body,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        }).catch(() => {
          // Ignore duplicate key race condition on concurrent identical submissions
        });
      }
      return originalJson(body);
    }) as Response['json'];

    next();
  } catch (err) {
    next(err);
  }
}
