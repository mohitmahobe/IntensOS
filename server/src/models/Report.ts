import mongoose, { Schema, type Document } from 'mongoose';

export type ReportType =
  | 'sales'
  | 'monthly_revenue'
  | 'transactions'
  | 'failed_payments'
  | 'inventory'
  | 'product_comparison';

export interface IReport extends Document {
  reportId: string;
  title: string;
  type: ReportType;
  filters: Record<string, unknown>;
  generatedBy: string;
  generatedByName: string;
  workspaceId: string;
  generatedAt: Date;
  resultSummary: Record<string, unknown>;
  rows: Array<Record<string, unknown>>;
  csvContent: string;
  workflowId?: string;
}

const reportSchema = new Schema<IReport>(
  {
    reportId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'sales',
        'monthly_revenue',
        'transactions',
        'failed_payments',
        'inventory',
        'product_comparison',
      ],
      required: true,
      index: true,
    },
    filters: { type: Schema.Types.Mixed, default: {} },
    generatedBy: { type: String, required: true, index: true },
    generatedByName: { type: String, required: true },
    workspaceId: { type: String, required: true, index: true },
    generatedAt: { type: Date, default: Date.now, index: true },
    resultSummary: { type: Schema.Types.Mixed, default: {} },
    rows: { type: [Object], default: [] },
    csvContent: { type: String, default: '' },
    workflowId: { type: String, index: true },
  },
  { timestamps: true }
);

reportSchema.index({ workspaceId: 1, generatedAt: -1 });

export const Report = mongoose.model<IReport>('Report', reportSchema);
