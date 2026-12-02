import mongoose, { Schema, type Document } from 'mongoose';

export interface IWorkspace extends Document {
  workspaceId: string;
  name: string;
  slug: string;
  plan: 'enterprise' | 'growth' | 'starter';
  settings: {
    requireConfirmationForWrites: boolean;
    aiFallbackEnabled: boolean;
    maxWorkflowSteps: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const workspaceSchema = new Schema<IWorkspace>(
  {
    workspaceId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    plan: { type: String, enum: ['enterprise', 'growth', 'starter'], default: 'enterprise' },
    settings: {
      requireConfirmationForWrites: { type: Boolean, default: true },
      aiFallbackEnabled: { type: Boolean, default: true },
      maxWorkflowSteps: { type: Number, default: 12 },
    },
  },
  { timestamps: true }
);

export const Workspace = mongoose.model<IWorkspace>('Workspace', workspaceSchema);
