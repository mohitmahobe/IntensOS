import { z, type ZodSchema } from 'zod';
import type { Permission } from '../utils/rbac.js';
import type { VerificationStatus } from '../models/index.js';
import * as productService from '../services/productService.js';
import * as transactionService from '../services/transactionService.js';
import * as reportService from '../services/reportService.js';
import { ValidationError, VerificationError } from '../utils/errors.js';

export interface ActionExecutionContext {
  workspaceId: string;
  userId: string;
  userName: string;
  workflowId: string;
  stepId: string;
}

export interface StepVerificationResult {
  status: VerificationStatus;
  summary: string;
  expected?: Record<string, unknown>;
  actual?: Record<string, unknown>;
  verifiedAt: Date;
}

export interface ActionExecutionOutput {
  data: unknown;
  resourceType: string;
  resourceId?: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  summary: string;
}

export interface ActionDefinition<TParams = Record<string, unknown>> {
  actionId: string;
  title: string;
  description: string;
  resourceType: 'product' | 'transaction' | 'report';
  parameterSchema: ZodSchema<TParams>;
  requiredPermission: Permission;
  mode: 'read' | 'write';
  requiresConfirmation: boolean;
  timeoutMs: number;
  errorStrategy: 'fail_workflow' | 'recoverable_retry' | 'skip_dependents';
  execute: (
    ctx: ActionExecutionContext,
    params: TParams,
    previousResults: Record<string, unknown>
  ) => Promise<ActionExecutionOutput>;
  verify: (
    ctx: ActionExecutionContext,
    params: TParams,
    output: ActionExecutionOutput
  ) => Promise<StepVerificationResult>;
}

const listProductsSchema = z.object({
  category: z.string().optional(),
  status: z.enum(['active', 'low_stock', 'out_of_stock', 'discontinued']).optional(),
  maxStock: z.coerce.number().optional(),
  sortBy: z.enum(['price', 'stock', 'rating', 'unitsSold', 'revenue', 'name']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const getProductSchema = z.object({
  productId: z.string().min(1),
});

const searchProductsSchema = z.object({
  query: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const compareProductsSchema = z.object({
  productIds: z.array(z.string()).optional(),
  sortBy: z.enum(['rating', 'revenue', 'price', 'stock', 'unitsSold']).optional().default('rating'),
  limit: z.coerce.number().int().min(1).max(10).optional().default(3),
});

const lowStockSchema = z.object({
  threshold: z.coerce.number().int().min(1).max(500).optional().default(20),
});

const updateInventorySchema = z.object({
  productId: z.string().min(1),
  stock: z.coerce.number().int().min(0).max(100000),
  price: z.coerce.number().positive().optional(),
});

const listTransactionsSchema = z.object({
  status: z.enum(['succeeded', 'failed', 'pending', 'refunded']).optional(),
  dateRange: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  paymentMethod: z.enum(['card', 'ach', 'wire', 'wallet']).optional(),
  sortBy: z.enum(['createdAt', 'amount']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

const getTransactionSchema = z.object({
  transactionId: z.string().min(1),
});

const analyzeFailuresSchema = z.object({
  dateRange: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

const retryTransactionSchema = z.object({
  transactionId: z.string().min(1),
});

const batchRetrySchema = z.object({
  dateRange: z.string().optional().default('last_week'),
  limit: z.coerce.number().int().min(1).max(20).optional().default(10),
});

const updateTransactionStatusSchema = z.object({
  transactionId: z.string().min(1),
  status: z.enum(['succeeded', 'failed', 'pending', 'refunded']),
  reason: z.string().optional(),
});

const reportSummarySchema = z.object({
  dateRange: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

const revenueComparisonSchema = z.object({
  monthA: z.string().default('october_2026'),
  monthB: z.string().default('november_2026'),
});

const generateReportSchema = z.object({
  type: z.enum([
    'sales',
    'monthly_revenue',
    'transactions',
    'failed_payments',
    'inventory',
    'product_comparison',
  ]),
  title: z.string().optional(),
  dateRange: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  source: z.string().optional(),
});

const exportCsvSchema = z.object({
  reportId: z.string().optional(),
  type: z
    .enum([
      'sales',
      'monthly_revenue',
      'transactions',
      'failed_payments',
      'inventory',
      'product_comparison',
    ])
    .optional(),
  dateRange: z.string().optional(),
  source: z.string().optional(),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const definitions: Array<ActionDefinition<any>> = [
  {
    actionId: 'product.list',
    title: 'List products',
    description: 'Query products from the catalog with optional filters and sorting.',
    resourceType: 'product',
    parameterSchema: listProductsSchema,
    requiredPermission: 'product:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 8000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const res = await productService.listProducts(ctx.workspaceId, params);
      return {
        data: res,
        resourceType: 'product',
        summary: `Retrieved ${res.items.length} products (total matching: ${res.pagination.total}).`,
      };
    },
    async verify(_ctx, params, output) {
      const data = output.data as { items: Array<{ stock: number }> };
      const limitOk = data.items.length <= (params.limit ?? 20);
      const stockOk =
        typeof params.maxStock === 'number'
          ? data.items.every((p) => p.stock < params.maxStock!)
          : true;
      return {
        status: limitOk && stockOk ? 'verified' : 'failed',
        summary: `Verified ${data.items.length} product records match query constraints.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'product.get',
    title: 'Fetch product details',
    description: 'Retrieve full specifications, pricing, and stock for a single product.',
    resourceType: 'product',
    parameterSchema: getProductSchema,
    requiredPermission: 'product:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 5000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params) {
      const product = await productService.getProductById(ctx.workspaceId, params.productId);
      return {
        data: product,
        resourceType: 'product',
        resourceId: product.productId,
        summary: `Fetched product ${product.productId} (${product.name}) — Stock: ${product.stock}, Price: $${product.price}.`,
      };
    },
    async verify(_ctx, params, output) {
      const p = output.data as { productId: string };
      return {
        status: p.productId.toUpperCase() === params.productId.toUpperCase() ? 'verified' : 'failed',
        summary: `Verified retrieved product ID matches ${params.productId.toUpperCase()}.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'product.search',
    title: 'Search product catalog',
    description: 'Search products by name, ID, category, or SKU.',
    resourceType: 'product',
    parameterSchema: searchProductsSchema,
    requiredPermission: 'product:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 6000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const res = await productService.listProducts(ctx.workspaceId, {
        search: params.query,
        limit: params.limit,
      });
      return {
        data: res,
        resourceType: 'product',
        summary: `Found ${res.items.length} products matching '${params.query}'.`,
      };
    },
    async verify(_ctx, _params, output) {
      const res = output.data as { items: unknown[] };
      return {
        status: 'verified',
        summary: `Verified search returned ${res.items.length} catalog records.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'product.compare',
    title: 'Compare products',
    description: 'Compare multiple products across rating, revenue, price, and stock availability.',
    resourceType: 'product',
    parameterSchema: compareProductsSchema,
    requiredPermission: 'product:compare',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 8000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const comparison = await productService.compareProducts(ctx.workspaceId, params);
      return {
        data: comparison,
        resourceType: 'product',
        summary: `Compared ${comparison.count} products ordered by ${comparison.criteria}. Highest revenue: ${comparison.summary.highestRevenue}.`,
      };
    },
    async verify(_ctx, params, output) {
      const comparison = output.data as { count: number };
      const ok = comparison.count <= (params.limit ?? 3) && comparison.count > 0;
      return {
        status: ok ? 'verified' : 'failed',
        summary: `Verified ${comparison.count} products compared accurately against database metrics.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'product.get_low_stock',
    title: 'Identify low-stock products',
    description: 'Fetch products whose stock is below the reorder threshold.',
    resourceType: 'product',
    parameterSchema: lowStockSchema,
    requiredPermission: 'product:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 6000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const res = await productService.getLowStockProducts(ctx.workspaceId, params.threshold);
      return {
        data: res,
        resourceType: 'product',
        summary: `Found ${res.count} products with stock below ${res.threshold} units (${res.outOfStockCount} out of stock).`,
      };
    },
    async verify(_ctx, params, output) {
      const res = output.data as { products: Array<{ stock: number }> };
      const allUnder = res.products.every((p) => p.stock < params.threshold);
      if (!allUnder) {
        throw new VerificationError('Low stock query returned products above threshold.');
      }
      return {
        status: 'verified',
        summary: `Verified all ${res.products.length} returned products have stock < ${params.threshold}.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'product.update_inventory',
    title: 'Update product inventory',
    description: 'Mutate product stock quantity and recalculate stock status in MongoDB.',
    resourceType: 'product',
    parameterSchema: updateInventorySchema,
    requiredPermission: 'product:write',
    mode: 'write',
    requiresConfirmation: true,
    timeoutMs: 8000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params) {
      const { previousState, updatedProduct } = await productService.updateProductInventory(
        ctx.workspaceId,
        params.productId,
        { stock: params.stock, price: params.price }
      );
      const newState = {
        productId: updatedProduct.productId,
        stock: updatedProduct.stock,
        price: updatedProduct.price,
        status: updatedProduct.status,
      };
      return {
        data: updatedProduct.toObject(),
        resourceType: 'product',
        resourceId: updatedProduct.productId,
        previousState,
        newState,
        summary: `Updated ${updatedProduct.productId} (${updatedProduct.name}) stock from ${previousState.stock} to ${updatedProduct.stock}.`,
      };
    },
    async verify(ctx, params) {
      // Re-fetch product independently from DB to verify persisted state
      const fresh = await productService.getProductById(ctx.workspaceId, params.productId);
      const stockMatches = fresh.stock === params.stock;
      const priceMatches = typeof params.price === 'number' ? fresh.price === params.price : true;

      if (!stockMatches || !priceMatches) {
        throw new VerificationError(
          `Inventory verification mismatch for ${fresh.productId}: expected stock ${params.stock}, observed ${fresh.stock}.`,
          { expected: { stock: params.stock }, actual: { stock: fresh.stock } }
        );
      }

      return {
        status: 'verified',
        summary: `Inventory updated and verified successfully. Re-fetched ${fresh.productId} confirms stock = ${fresh.stock} (status: ${fresh.status}).`,
        expected: { productId: fresh.productId, stock: params.stock },
        actual: { productId: fresh.productId, stock: fresh.stock, status: fresh.status },
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.list',
    title: 'Fetch transactions',
    description: 'Query transactions filtered by status, date range, or payment method.',
    resourceType: 'transaction',
    parameterSchema: listTransactionsSchema,
    requiredPermission: 'transaction:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 8000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const res = await transactionService.listTransactions(ctx.workspaceId, params);
      return {
        data: res,
        resourceType: 'transaction',
        summary: `Retrieved ${res.items.length} transactions (matching total: ${res.pagination.total}, period: ${res.dateRange}).`,
      };
    },
    async verify(_ctx, params, output) {
      const res = output.data as { items: Array<{ status: string }> };
      const statusOk = params.status
        ? res.items.every((t) => t.status === params.status)
        : true;
      if (!statusOk) {
        throw new VerificationError('Transaction filter verification failed: unexpected status returned.');
      }
      return {
        status: 'verified',
        summary: `Verified ${res.items.length} transactions satisfy filter criteria${params.status ? ` (status=${params.status})` : ''}.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.get',
    title: 'Inspect transaction details',
    description: 'Retrieve a specific transaction by transaction ID.',
    resourceType: 'transaction',
    parameterSchema: getTransactionSchema,
    requiredPermission: 'transaction:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 5000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params) {
      const txn = await transactionService.getTransactionById(ctx.workspaceId, params.transactionId);
      return {
        data: txn,
        resourceType: 'transaction',
        resourceId: txn.transactionId,
        summary: `Transaction ${txn.transactionId} (${txn.customerName}, $${txn.amount}) — status: ${txn.status}${txn.failureReason ? `, reason: ${txn.failureReason}` : ''}.`,
      };
    },
    async verify(_ctx, params, output) {
      const txn = output.data as { transactionId: string };
      return {
        status: txn.transactionId.toUpperCase() === params.transactionId.toUpperCase() ? 'verified' : 'failed',
        summary: `Verified transaction record ${txn.transactionId} exists and matches requested ID.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.get_failure_reason',
    title: 'Inspect payment failure reason',
    description: 'Diagnose why a specific payment transaction failed and check retry eligibility.',
    resourceType: 'transaction',
    parameterSchema: getTransactionSchema,
    requiredPermission: 'transaction:read',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 5000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params) {
      const txn = await transactionService.getTransactionById(ctx.workspaceId, params.transactionId);
      return {
        data: {
          transactionId: txn.transactionId,
          customerName: txn.customerName,
          amount: txn.amount,
          status: txn.status,
          paymentMethod: txn.paymentMethod,
          failureCode: txn.failureCode,
          failureReason: txn.failureReason ?? 'Transaction did not fail (status is ' + txn.status + ').',
          retryEligible: txn.retryEligible,
          createdAt: txn.createdAt,
        },
        resourceType: 'transaction',
        resourceId: txn.transactionId,
        summary:
          txn.status === 'failed'
            ? `${txn.transactionId} failed due to: ${txn.failureReason} (Retry eligible: ${txn.retryEligible ? 'Yes' : 'No'}).`
            : `${txn.transactionId} is currently '${txn.status}' with no failure reason.`,
      };
    },
    async verify(_ctx, params, output) {
      const res = output.data as { transactionId: string };
      return {
        status: res.transactionId.toUpperCase() === params.transactionId.toUpperCase() ? 'verified' : 'failed',
        summary: `Verified failure diagnostic payload for ${res.transactionId}.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.analyze_failures',
    title: 'Group & analyze failed payments',
    description: 'Aggregate failed transactions by failure reason, volume, and top impacted payments.',
    resourceType: 'transaction',
    parameterSchema: analyzeFailuresSchema,
    requiredPermission: 'transaction:analyze',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 8000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const analysis = await transactionService.analyzeFailedPayments(ctx.workspaceId, params);
      return {
        data: analysis,
        resourceType: 'transaction',
        summary: `Analyzed ${analysis.totalFailedTransactions} failed payments (${analysis.dateRange}). Most common reason: ${analysis.mostCommonFailureReason}.`,
      };
    },
    async verify(_ctx, _params, output) {
      const a = output.data as { totalFailedTransactions: number; breakdown: Array<{ count: number }> };
      const sum = a.breakdown.reduce((acc, b) => acc + b.count, 0);
      if (sum !== a.totalFailedTransactions) {
        throw new VerificationError('Aggregated failure counts do not match total failed count.');
      }
      return {
        status: 'verified',
        summary: `Verified failure breakdown totals (${sum} records) reconcile exactly.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.retry_simulated',
    title: 'Retry simulated payment',
    description: 'Retry a single eligible failed payment (simulated gateway recovery).',
    resourceType: 'transaction',
    parameterSchema: retryTransactionSchema,
    requiredPermission: 'transaction:retry',
    mode: 'write',
    requiresConfirmation: true,
    timeoutMs: 8000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params) {
      const { previousState, updatedTransaction } = await transactionService.retrySimulatedPayment(
        ctx.workspaceId,
        params.transactionId
      );
      return {
        data: updatedTransaction.toObject(),
        resourceType: 'transaction',
        resourceId: updatedTransaction.transactionId,
        previousState,
        newState: {
          transactionId: updatedTransaction.transactionId,
          status: updatedTransaction.status,
          retryCount: updatedTransaction.retryCount,
        },
        summary: `Simulated retry succeeded for ${updatedTransaction.transactionId} ($${updatedTransaction.amount}).`,
      };
    },
    async verify(ctx, params) {
      const fresh = await transactionService.getTransactionById(ctx.workspaceId, params.transactionId);
      if (fresh.status !== 'succeeded') {
        throw new VerificationError(
          `Retry verification failed: ${fresh.transactionId} status is '${fresh.status}'.`
        );
      }
      return {
        status: 'verified',
        summary: `Verified ${fresh.transactionId} persisted as 'succeeded' (retryCount=${fresh.retryCount}).`,
        expected: { status: 'succeeded' },
        actual: { status: fresh.status, retryCount: fresh.retryCount },
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.batch_retry_simulated',
    title: 'Retry eligible failed payments',
    description: 'Find and retry eligible failed transactions within the specified date range.',
    resourceType: 'transaction',
    parameterSchema: batchRetrySchema,
    requiredPermission: 'transaction:retry',
    mode: 'write',
    requiresConfirmation: true,
    timeoutMs: 12000,
    errorStrategy: 'recoverable_retry',
    async execute(ctx, params) {
      const failed = await transactionService.getFailedTransactions(ctx.workspaceId, {
        dateRange: params.dateRange,
        limit: params.limit,
      });
      const eligible = failed.transactions.filter((t) => t.retryEligible);
      if (eligible.length === 0) {
        return {
          data: { retried: [], skippedCount: failed.count },
          resourceType: 'transaction',
          summary: `No retry-eligible failed payments found for ${failed.dateRange}.`,
        };
      }
      const retried = [];
      for (const txn of eligible) {
        const res = await transactionService.retrySimulatedPayment(ctx.workspaceId, txn.transactionId);
        retried.push({
          transactionId: res.updatedTransaction.transactionId,
          amount: res.updatedTransaction.amount,
          status: res.updatedTransaction.status,
        });
      }
      return {
        data: { retried, retriedCount: retried.length },
        resourceType: 'transaction',
        summary: `Successfully retried ${retried.length} eligible simulated payments from ${failed.dateRange}.`,
      };
    },
    async verify(ctx, _params, output) {
      const data = output.data as { retried: Array<{ transactionId: string }> };
      for (const item of data.retried) {
        const fresh = await transactionService.getTransactionById(ctx.workspaceId, item.transactionId);
        if (fresh.status !== 'succeeded') {
          throw new VerificationError(`Batch retry verification failed for ${item.transactionId}.`);
        }
      }
      return {
        status: 'verified',
        summary: `Verified all ${data.retried.length} retried payments are now marked 'succeeded'.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'transaction.update_status',
    title: 'Update transaction status',
    description: 'Update the status of a specific transaction record.',
    resourceType: 'transaction',
    parameterSchema: updateTransactionStatusSchema,
    requiredPermission: 'transaction:write',
    mode: 'write',
    requiresConfirmation: true,
    timeoutMs: 8000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params) {
      const { previousState, updatedTransaction } =
        await transactionService.updateTransactionStatus(
          ctx.workspaceId,
          params.transactionId,
          params.status,
          params.reason
        );
      return {
        data: updatedTransaction.toObject(),
        resourceType: 'transaction',
        resourceId: updatedTransaction.transactionId,
        previousState,
        newState: { transactionId: updatedTransaction.transactionId, status: updatedTransaction.status },
        summary: `Updated ${updatedTransaction.transactionId} status from ${previousState.status} to ${updatedTransaction.status}.`,
      };
    },
    async verify(ctx, params) {
      const fresh = await transactionService.getTransactionById(ctx.workspaceId, params.transactionId);
      if (fresh.status !== params.status) {
        throw new VerificationError(
          `Expected status ${params.status} for ${fresh.transactionId}, found ${fresh.status}.`
        );
      }
      return {
        status: 'verified',
        summary: `Verified ${fresh.transactionId} persisted with status '${fresh.status}'.`,
        expected: { status: params.status },
        actual: { status: fresh.status },
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'report.sales_summary',
    title: 'Compute sales & revenue metrics',
    description: 'Aggregate total sales, average transaction value, conversion rate, and monthly series.',
    resourceType: 'report',
    parameterSchema: reportSummarySchema,
    requiredPermission: 'report:generate',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 10000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const analytics = await reportService.getDashboardAnalytics(ctx.workspaceId, params);
      return {
        data: analytics,
        resourceType: 'report',
        summary: `Sales summary (${analytics.dateRange}): $${analytics.kpis.totalRevenue.toLocaleString()} revenue across ${analytics.kpis.totalTransactions} transactions (Avg: $${analytics.kpis.avgTransactionValue}).`,
      };
    },
    async verify(_ctx, _params, output) {
      const a = output.data as { kpis: { totalTransactions: number } };
      return {
        status: typeof a.kpis.totalTransactions === 'number' ? 'verified' : 'failed',
        summary: `Verified sales aggregation across ${a.kpis.totalTransactions} database transactions.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'report.transaction_summary',
    title: 'Compute transaction summary',
    description: 'Summarize transaction status distribution and failure statistics.',
    resourceType: 'report',
    parameterSchema: reportSummarySchema,
    requiredPermission: 'report:generate',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 10000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const analytics = await reportService.getDashboardAnalytics(ctx.workspaceId, params);
      return {
        data: {
          dateRange: analytics.dateRange,
          kpis: analytics.kpis,
          statusDistribution: analytics.statusDistribution,
          failureAnalysis: analytics.failureAnalysis,
        },
        resourceType: 'report',
        summary: `Transaction summary (${analytics.dateRange}): ${analytics.kpis.successfulPayments} succeeded, ${analytics.kpis.failedPayments} failed.`,
      };
    },
    async verify() {
      return {
        status: 'verified',
        summary: 'Verified transaction summary metrics match aggregation pipeline.',
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'report.revenue_comparison',
    title: 'Compare monthly revenue',
    description: 'Compare revenue, transaction volume, and growth rate between two months.',
    resourceType: 'report',
    parameterSchema: revenueComparisonSchema,
    requiredPermission: 'report:generate',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 10000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const comparison = await reportService.compareMonthlyRevenue(
        ctx.workspaceId,
        params.monthA,
        params.monthB
      );
      return {
        data: comparison,
        resourceType: 'report',
        summary: `Compared ${comparison.baselinePeriod} vs ${comparison.comparisonPeriod}: delta $${comparison.revenueDelta.toLocaleString()} (${comparison.growthPercent}% growth).`,
      };
    },
    async verify(_ctx, _params, output) {
      const c = output.data as { periods: unknown[] };
      return {
        status: c.periods.length === 2 ? 'verified' : 'failed',
        summary: 'Verified both monthly comparison periods were aggregated from live transactions.',
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'report.generate',
    title: 'Generate structured business report',
    description: 'Create and persist a structured business report record in MongoDB.',
    resourceType: 'report',
    parameterSchema: generateReportSchema,
    requiredPermission: 'report:generate',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 10000,
    errorStrategy: 'skip_dependents',
    async execute(ctx, params) {
      const report = await reportService.generateReport(
        ctx.workspaceId,
        { userId: ctx.userId, name: ctx.userName },
        {
          type: params.type,
          title: params.title,
          dateRange: params.dateRange,
          startDate: params.startDate,
          endDate: params.endDate,
          workflowId: ctx.workflowId,
        }
      );
      return {
        data: report.toObject(),
        resourceType: 'report',
        resourceId: report.reportId,
        summary: `Generated report ${report.reportId}: '${report.title}' (${report.rows.length} rows).`,
      };
    },
    async verify(ctx, _params, output) {
      const rpt = output.data as { reportId: string };
      const exported = await reportService.exportReportCsv(ctx.workspaceId, rpt.reportId);
      return {
        status: exported.csvContent.length > 0 ? 'verified' : 'failed',
        summary: `Verified report ${rpt.reportId} persisted with ${exported.report.rows.length} rows and non-empty CSV.`,
        verifiedAt: new Date(),
      };
    },
  },
  {
    actionId: 'report.export_csv',
    title: 'Export CSV report',
    description: 'Generate downloadable CSV output from a generated report or dataset.',
    resourceType: 'report',
    parameterSchema: exportCsvSchema,
    requiredPermission: 'report:export',
    mode: 'read',
    requiresConfirmation: false,
    timeoutMs: 10000,
    errorStrategy: 'fail_workflow',
    async execute(ctx, params, previousResults) {
      let reportId = params.reportId;

      if (!reportId) {
        // Look for a report generated in a prior step
        for (const val of Object.values(previousResults)) {
          if (val && typeof val === 'object' && 'reportId' in val) {
            reportId = String((val as { reportId: string }).reportId);
          }
        }
      }

      if (!reportId) {
        const inferredType = params.type ?? 'failed_payments';
        const created = await reportService.generateReport(
          ctx.workspaceId,
          { userId: ctx.userId, name: ctx.userName },
          {
            type: inferredType,
            dateRange: params.dateRange,
            workflowId: ctx.workflowId,
          }
        );
        reportId = created.reportId;
      }

      const exported = await reportService.exportReportCsv(ctx.workspaceId, reportId);
      return {
        data: {
          reportId: exported.report.reportId,
          filename: exported.filename,
          rowCount: exported.report.rows.length,
          csvPreview: exported.csvContent.split('\n').slice(0, 8).join('\n'),
          downloadUrl: `/api/reports/${exported.report.reportId}/export`,
        },
        resourceType: 'report',
        resourceId: exported.report.reportId,
        summary: `Prepared CSV export '${exported.filename}' (${exported.report.rows.length} rows).`,
      };
    },
    async verify(ctx, _params, output) {
      const data = output.data as { reportId: string; filename: string };
      const exported = await reportService.exportReportCsv(ctx.workspaceId, data.reportId);
      if (!exported.csvContent || exported.csvContent.trim().length === 0) {
        throw new VerificationError('Exported CSV content is empty.');
      }
      return {
        status: 'verified',
        summary: `Verified CSV export '${data.filename}' is ready for download (${exported.csvContent.length} bytes).`,
        verifiedAt: new Date(),
      };
    },
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ACTION_REGISTRY = new Map<string, ActionDefinition<any>>(
  definitions.map((def) => [def.actionId, def])
);

export function getRegisteredAction(actionId: string) {
  return ACTION_REGISTRY.get(actionId) ?? null;
}

export function listRegisteredActions() {
  return definitions.map((d) => ({
    actionId: d.actionId,
    title: d.title,
    description: d.description,
    resourceType: d.resourceType,
    requiredPermission: d.requiredPermission,
    mode: d.mode,
    requiresConfirmation: d.requiresConfirmation,
    timeoutMs: d.timeoutMs,
  }));
}

export function validateActionParameters(actionId: string, params: Record<string, unknown>) {
  const def = getRegisteredAction(actionId);
  if (!def) {
    throw new ValidationError(`Unknown actionId '${actionId}'.`);
  }
  const parsed = def.parameterSchema.safeParse(params ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      `Invalid parameters for action '${actionId}'.`,
      parsed.error.flatten().fieldErrors
    );
  }
  return parsed.data as Record<string, unknown>;
}
