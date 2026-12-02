import mongoose, { Schema, type Document } from 'mongoose';

export type ProductStatus = 'active' | 'low_stock' | 'out_of_stock' | 'discontinued';

export interface IProduct extends Document {
  productId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  reorderThreshold: number;
  rating: number;
  unitsSold: number;
  status: ProductStatus;
  sku: string;
  workspaceId: string;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    productId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    description: { type: String, required: true },
    category: { type: String, required: true, index: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0 },
    reorderThreshold: { type: Number, default: 20, min: 0 },
    rating: { type: Number, required: true, min: 0, max: 5 },
    unitsSold: { type: Number, required: true, min: 0, default: 0 },
    status: {
      type: String,
      enum: ['active', 'low_stock', 'out_of_stock', 'discontinued'],
      default: 'active',
      index: true,
    },
    sku: { type: String, required: true },
    workspaceId: { type: String, required: true, index: true },
  },
  { timestamps: true }
);

productSchema.index({ workspaceId: 1, category: 1, status: 1 });
productSchema.index({ workspaceId: 1, stock: 1 });
productSchema.index({ workspaceId: 1, rating: -1 });
productSchema.index({ name: 'text', description: 'text', category: 'text' });

export const Product = mongoose.model<IProduct>('Product', productSchema);
