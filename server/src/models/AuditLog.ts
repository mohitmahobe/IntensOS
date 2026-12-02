import mongoose, { Schema, type Document } from 'mongoose';
import type { UserRole } from '../utils/rbac.js';

export type PermissionDecision = 'ALLOWED' | 'DENIED';

export interface IAuditLog extends Document {
  auditId: string;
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
  timestamp: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    auditId: { type: String, required: true, unique: true, index: true },
    actorId: { type: String, required: true, index: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ['ADMIN', 'MANAGER', 'ANALYST', 'VIEWER'], required: true },
    workspaceId: { type: String, required: true, index: true },
    actionId: { type: String, required: true, index: true },
    resourceType: { type: String, required: true, index: true },
    resourceId: { type: String, index: true },
    previousState: { type: Schema.Types.Mixed, default: null },
    newState: { type: Schema.Types.Mixed, default: null },
    permissionDecision: {
      type: String,
      enum: ['ALLOWED', 'DENIED'],
      required: true,
      index: true,
    },
    reason: String,
    workflowId: { type: String, index: true },
    stepId: String,
    verificationStatus: String,
    metadata: { type: Schema.Types.Mixed },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

auditLogSchema.index({ workspaceId: 1, timestamp: -1 });
auditLogSchema.index({ workspaceId: 1, workflowId: 1, timestamp: 1 });

// Enforce append-only semantics through normal Mongoose operations
const blockMutation = function () {
  throw new Error('AuditLog records are append-only and cannot be modified or deleted.');
};
auditLogSchema.pre('updateOne', blockMutation);
auditLogSchema.pre('updateMany', blockMutation);
auditLogSchema.pre('findOneAndUpdate', blockMutation);
auditLogSchema.pre('deleteOne', blockMutation);
auditLogSchema.pre('findOneAndDelete', blockMutation);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
