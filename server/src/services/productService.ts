import { Product, type IProduct, type ProductStatus } from '../models/index.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export interface ProductListFilters {
  search?: string;
  category?: string;
  status?: ProductStatus;
  maxStock?: number;
  minRating?: number;
  sortBy?: 'price' | 'stock' | 'rating' | 'unitsSold' | 'revenue' | 'name';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function listProducts(workspaceId: string, filters: ProductListFilters = {}) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 20));

  const query: Record<string, unknown> = { workspaceId };
  if (filters.category && filters.category !== 'all') {
    query.category = filters.category;
  }
  if (filters.status) {
    query.status = filters.status;
  }
  if (typeof filters.maxStock === 'number') {
    query.stock = { $lt: filters.maxStock };
  }
  if (typeof filters.minRating === 'number') {
    query.rating = { $gte: filters.minRating };
  }
  if (filters.search) {
    const regex = new RegExp(filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ name: regex }, { productId: regex }, { category: regex }, { sku: regex }];
  }

  const sortOrder: 1 | -1 = filters.sortOrder === 'asc' ? 1 : -1;

  if (filters.sortBy === 'revenue') {
    const pipeline = [
      { $match: query },
      { $addFields: { revenue: { $multiply: ['$price', '$unitsSold'] } } },
      { $sort: { revenue: sortOrder, productId: 1 as const } },
      {
        $facet: {
          items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ];
    const [result] = await Product.aggregate(pipeline);
    const items = result?.items ?? [];
    const total = result?.totalCount?.[0]?.count ?? 0;
    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  const sortField = filters.sortBy ?? 'productId';
  const defaultOrder = filters.sortBy ? sortOrder : 1;

  const [rawItems, total] = await Promise.all([
    Product.find(query)
      .sort({ [sortField]: defaultOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(query),
  ]);

  const items = rawItems.map((p) => ({
    ...p,
    revenue: Math.round(p.price * p.unitsSold * 100) / 100,
  }));

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getProductById(workspaceId: string, identifier: string) {
  const normalized = identifier.trim().toUpperCase();
  const product = await Product.findOne({
    workspaceId,
    $or: [{ productId: normalized }, { productId: identifier.trim() }],
  }).lean();

  if (!product) {
    throw new NotFoundError(
      'Product',
      identifier,
      'Check the product ID (for example P-101 or P-102) or list products first.'
    );
  }

  return {
    ...product,
    revenue: Math.round(product.price * product.unitsSold * 100) / 100,
  };
}

export async function compareProducts(
  workspaceId: string,
  options: {
    productIds?: string[];
    sortBy?: 'rating' | 'revenue' | 'price' | 'stock' | 'unitsSold';
    limit?: number;
  }
) {
  const limit = Math.min(10, Math.max(1, options.limit ?? 3));
  const query: Record<string, unknown> = { workspaceId };

  if (options.productIds && options.productIds.length > 0) {
    query.productId = { $in: options.productIds.map((id) => id.trim().toUpperCase()) };
  }

  const sortBy = options.sortBy ?? 'rating';
  const pipeline = [
    { $match: query },
    { $addFields: { revenue: { $multiply: ['$price', '$unitsSold'] } } },
    { $sort: { [sortBy]: -1 as const, rating: -1 as const } },
    { $limit: limit },
  ];

  const products = await Product.aggregate(pipeline);
  if (products.length === 0) {
    throw new NotFoundError('Products', options.productIds?.join(', '));
  }

  const prices = products.map((p) => p.price as number);
  const avgPrice = Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100;
  const totalRevenue = products.reduce((acc, p) => acc + (p.revenue as number), 0);

  return {
    criteria: sortBy,
    count: products.length,
    summary: {
      averagePrice: avgPrice,
      highestRated: products.reduce((a, b) => (a.rating >= b.rating ? a : b)).name,
      highestRevenue: products.reduce((a, b) => (a.revenue >= b.revenue ? a : b)).name,
      totalCombinedRevenue: totalRevenue,
      lowStockCount: products.filter((p) => p.stock < p.reorderThreshold).length,
    },
    products,
  };
}

export async function getLowStockProducts(workspaceId: string, threshold = 20) {
  const items = await Product.find({
    workspaceId,
    stock: { $lt: threshold },
  })
    .sort({ stock: 1 })
    .lean();

  return {
    threshold,
    count: items.length,
    outOfStockCount: items.filter((p) => p.stock === 0).length,
    products: items.map((p) => ({
      ...p,
      revenue: p.price * p.unitsSold,
    })),
  };
}

export async function createProduct(
  workspaceId: string,
  payload: {
    productId: string;
    name: string;
    description: string;
    category: string;
    price: number;
    stock: number;
    reorderThreshold?: number;
    rating?: number;
    sku: string;
  }
) {
  const existing = await Product.findOne({ productId: payload.productId.toUpperCase() }).lean();
  if (existing) {
    throw new ConflictError(`Product '${payload.productId}' already exists.`);
  }

  const reorderThreshold = payload.reorderThreshold ?? 20;
  const status: ProductStatus =
    payload.stock === 0 ? 'out_of_stock' : payload.stock < reorderThreshold ? 'low_stock' : 'active';

  return Product.create({
    productId: payload.productId.toUpperCase(),
    name: payload.name,
    description: payload.description,
    category: payload.category,
    price: payload.price,
    stock: payload.stock,
    reorderThreshold,
    rating: payload.rating ?? 4.5,
    unitsSold: 0,
    status,
    sku: payload.sku,
    workspaceId,
  });
}

export async function updateProductInventory(
  workspaceId: string,
  identifier: string,
  updates: { stock?: number; price?: number; status?: ProductStatus }
): Promise<{ previousState: Record<string, unknown>; updatedProduct: IProduct }> {
  const normalized = identifier.trim().toUpperCase();
  const existing = await Product.findOne({
    workspaceId,
    $or: [{ productId: normalized }, { productId: identifier.trim() }],
  });

  if (!existing) {
    throw new NotFoundError('Product', identifier);
  }

  const previousState = {
    productId: existing.productId,
    stock: existing.stock,
    price: existing.price,
    status: existing.status,
  };

  if (typeof updates.stock === 'number') {
    existing.stock = updates.stock;
    if (!updates.status) {
      existing.status =
        updates.stock === 0
          ? 'out_of_stock'
          : updates.stock < existing.reorderThreshold
            ? 'low_stock'
            : 'active';
    }
  }
  if (typeof updates.price === 'number') {
    existing.price = updates.price;
  }
  if (updates.status) {
    existing.status = updates.status;
  }

  await existing.save();

  return {
    previousState,
    updatedProduct: existing,
  };
}
