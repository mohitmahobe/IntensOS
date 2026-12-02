import mongoose, { Schema, type Document } from 'mongoose';

export interface IWorkflowExecution extends Document {
  executionId: string;
  workflowId: string;
  userId: string;
  workspaceId: string;
  attemptNumber: number;
  status: 'running' | 'completed' | 'failed' | 'cancelled' | 'awaiting_approval';
  stepSnapshots: Array<{
    stepId: string;
    actionId: string;
    status: string;
    durationMs?: number;
    errorMessage?: string;
    verificationStatus?: string;
  }>;
  startedAt: Date;
  completedAt?: Date;
  durationMs?: number;
  error?: string;
}

const workflowExecutionSchema = new Schema<IWorkflowExecution>(
  {
    executionId: { type: String, required: true, unique: true, index: true },
    workflowId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    workspaceId: { type: String, required: true, index: true },
    attemptNumber: { type: Number, required: true, default: 1 },
    status: {
      type: String,
      enum: ['running', 'completed', 'failed', 'cancelled', 'awaiting_approval'],
      required: true,
    },
    stepSnapshots: { type: [Object], default: [] },
    startedAt: { type: Date, required: true, default: Date.now },
    completedAt: Date,
    durationMs: Number,
    error: String,
  },
  { timestamps: true }
);

workflowExecutionSchema.index({ workspaceId: 1, workflowId: 1, attemptNumber: -1 });

export const WorkflowExecution = mongoose.model<IWorkflowExecution>(
  'WorkflowExecution',
  workflowExecutionSchema
);
