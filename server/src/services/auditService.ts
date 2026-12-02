import crypto from 'node:crypto';
import { AuditLog, type IAuditLog, type PermissionDecision } from '../models/index.js';
import type { UserRole } from '../utils/rbac.js';

export interface RecordAuditInput {
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  workspaceId: string;
  actionId: string;
  resourceType: string;
  resourceId?: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  permissionDecision: PermissionDecision;
  reason?: string;
  workflowId?: string;
  stepId?: string;
  verificationStatus?: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: RecordAuditInput): Promise<IAuditLog> {
  const auditId = `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  return AuditLog.create({
    auditId,
    ...input,
    timestamp: new Date(),
  });
}

export async function listAuditLogs(
  workspaceId: string,
  filters: {
    workflowId?: string;
    actionId?: string;
    permissionDecision?: PermissionDecision;
    actorId?: string;
    page?: number;
    limit?: number;
  }
) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 25));

  const query: Record<string, unknown> = { workspaceId };
  if (filters.workflowId) query.workflowId = filters.workflowId;
  if (filters.actionId) query.actionId = filters.actionId;
  if (filters.permissionDecision) query.permissionDecision = filters.permissionDecision;
  if (filters.actorId) query.actorId = filters.actorId;

  const [items, total] = await Promise.all([
    AuditLog.find(query)
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
