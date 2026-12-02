import mongoose, { Schema, type Document } from 'mongoose';

export interface IIdempotencyRecord extends Document {
  key: string;
  userId: string;
  workspaceId: string;
  endpoint: string;
  requestHash: string;
  statusCode: number;
  responseBody: Record<string, unknown>;
  expiresAt: Date;
}

const idempotencySchema = new Schema<IIdempotencyRecord>(
  {
    key: { type: String, required: true },
    userId: { type: String, required: true },
    workspaceId: { type: String, required: true },
    endpoint: { type: String, required: true },
    requestHash: { type: String, required: true },
    statusCode: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

idempotencySchema.index({ key: 1, userId: 1, endpoint: 1 }, { unique: true });

export const IdempotencyRecord = mongoose.model<IIdempotencyRecord>(
  'IdempotencyRecord',
  idempotencySchema
);
