import mongoose, { Schema, type Document } from 'mongoose';

export type TransactionStatus = 'succeeded' | 'failed' | 'pending' | 'refunded';

export interface ITransaction extends Document {
  transactionId: string;
  customerName: string;
  customerEmail: string;
  productId: string;
  productName: string;
  amount: number;
  currency: string;
  status: TransactionStatus;
  paymentMethod: 'card' | 'ach' | 'wire' | 'wallet';
  failureReason: string | null;
  failureCode: string | null;
  retryEligible: boolean;
  retryCount: number;
  lastRetriedAt: Date | null;
  workspaceId: string;
  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    transactionId: { type: String, required: true, unique: true, index: true },
    customerName: { type: String, required: true, trim: true, index: true },
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    productId: { type: String, required: true, index: true },
    productName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD' },
    status: {
      type: String,
      enum: ['succeeded', 'failed', 'pending', 'refunded'],
      required: true,
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['card', 'ach', 'wire', 'wallet'],
      required: true,
    },
    failureReason: { type: String, default: null },
    failureCode: { type: String, default: null },
    retryEligible: { type: Boolean, default: false, index: true },
    retryCount: { type: Number, default: 0, min: 0 },
    lastRetriedAt: { type: Date, default: null },
    workspaceId: { type: String, required: true, index: true },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

transactionSchema.index({ workspaceId: 1, status: 1, createdAt: -1 });
transactionSchema.index({ workspaceId: 1, failureReason: 1 });
transactionSchema.index({ workspaceId: 1, createdAt: -1 });

export const Transaction = mongoose.model<ITransaction>('Transaction', transactionSchema);
