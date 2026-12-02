import mongoose, { Schema, type Document } from 'mongoose';
import type { UserRole } from '../utils/rbac.js';

export type StepStatus =
  | 'pending'
  | 'validating'
  | 'awaiting_approval'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export type WorkflowStatus =
  | 'planned'
  | 'awaiting_approval'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type VerificationStatus = 'pending' | 'verified' | 'failed' | 'not_applicable';

export interface IWorkflowStep {
  stepId: string;
  actionId: string;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  dependencies: string[];
  status: StepStatus;
  isWrite: boolean;
  requiresConfirmation: boolean;
  startedAt?: Date;
  completedAt?: Date;
  durationMs?: number;
  result?: unknown;
  error?: {
    code: string;
    message: string;
    suggestion?: string;
    recoverable?: boolean;
  };
  verification?: {
    status: VerificationStatus;
    summary: string;
    expected?: Record<string, unknown>;
    actual?: Record<string, unknown>;
    verifiedAt?: Date;
  };
}

export interface IWorkflow extends Document {
  workflowId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  workspaceId: string;
  originalCommand: string;
  interpretedIntent: {
    intent: string;
    confidence: number;
    provider: 'gemini' | 'deterministic';
    entities: Record<string, unknown>;
    reasoning?: string;
  };
  steps: IWorkflowStep[];
  status: WorkflowStatus;
  verificationStatus: VerificationStatus;
  verificationSummary?: string;
  idempotencyKey?: string;
  startedAt?: Date;
  completedAt?: Date;
  durationMs?: number;
  finalResult?: Record<string, unknown>;
  errorSummary?: string;
  retryCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const workflowStepSchema = new Schema<IWorkflowStep>(
  {
    stepId: { type: String, required: true },
    actionId: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    parameters: { type: Schema.Types.Mixed, default: {} },
    dependencies: { type: [String], default: [] },
    status: {
      type: String,
      enum: [
        'pending',
        'validating',
        'awaiting_approval',
        'running',
        'completed',
        'failed',
        'skipped',
        'cancelled',
      ],
      default: 'pending',
    },
    isWrite: { type: Boolean, default: false },
    requiresConfirmation: { type: Boolean, default: false },
    startedAt: Date,
    completedAt: Date,
    durationMs: Number,
    result: Schema.Types.Mixed,
    error: Schema.Types.Mixed,
    verification: Schema.Types.Mixed,
  },
  { _id: false }
);

const workflowSchema = new Schema<IWorkflow>(
  {
    workflowId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true },
    userRole: { type: String, enum: ['ADMIN', 'MANAGER', 'ANALYST', 'VIEWER'], required: true },
    workspaceId: { type: String, required: true, index: true },
    originalCommand: { type: String, required: true },
    interpretedIntent: { type: Schema.Types.Mixed, required: true },
    steps: { type: [workflowStepSchema], default: [] },
    status: {
      type: String,
      enum: ['planned', 'awaiting_approval', 'running', 'completed', 'failed', 'cancelled'],
      default: 'planned',
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'failed', 'not_applicable'],
      default: 'pending',
    },
    verificationSummary: String,
    idempotencyKey: { type: String, index: true },
    startedAt: Date,
    completedAt: Date,
    durationMs: Number,
    finalResult: Schema.Types.Mixed,
    errorSummary: String,
    retryCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

workflowSchema.index({ workspaceId: 1, createdAt: -1 });
workflowSchema.index({ workspaceId: 1, userId: 1, createdAt: -1 });
workflowSchema.index({ workspaceId: 1, idempotencyKey: 1 }, { sparse: true });

export const Workflow = mongoose.model<IWorkflow>('Workflow', workflowSchema);
