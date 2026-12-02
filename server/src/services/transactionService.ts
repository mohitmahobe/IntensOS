import { Transaction, type ITransaction, type TransactionStatus } from '../models/index.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import { resolveDateRange } from './dateRangeService.js';

export interface TransactionListFilters {
  status?: TransactionStatus;
  search?: string;
  dateRange?: string;
  startDate?: string;
  endDate?: string;
  paymentMethod?: 'card' | 'ach' | 'wire' | 'wallet';
  retryEligible?: boolean;
  sortBy?: 'createdAt' | 'amount';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function listTransactions(workspaceId: string, filters: TransactionListFilters = {}) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 25));

  const query: Record<string, unknown> = { workspaceId };

  if (filters.status) {
    query.status = filters.status;
  }
  if (filters.paymentMethod) {
    query.paymentMethod = filters.paymentMethod;
  }
  if (typeof filters.retryEligible === 'boolean') {
    query.retryEligible = filters.retryEligible;
  }

  const resolvedRange = resolveDateRange(filters.dateRange, filters.startDate, filters.endDate);
  if (resolvedRange.start || resolvedRange.end) {
    const createdAt: Record<string, Date> = {};
    if (resolvedRange.start) createdAt.$gte = resolvedRange.start;
    if (resolvedRange.end) createdAt.$lte = resolvedRange.end;
    query.createdAt = createdAt;
  }

  if (filters.search) {
    const regex = new RegExp(filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [
      { transactionId: regex },
      { customerName: regex },
      { customerEmail: regex },
      { productName: regex },
      { failureReason: regex },
    ];
  }

  const sortField = filters.sortBy ?? 'createdAt';
  const sortOrder = filters.sortOrder === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    Transaction.find(query)
      .sort({ [sortField]: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(query),
  ]);

  return {
    items,
    dateRange: resolvedRange.label,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getTransactionById(workspaceId: string, identifier: string) {
  const normalized = identifier.trim().toUpperCase();
  const txn = await Transaction.findOne({
    workspaceId,
    $or: [{ transactionId: normalized }, { transactionId: identifier.trim() }],
  }).lean();

  if (!txn) {
    throw new NotFoundError(
      'Transaction',
      identifier,
      'Check the transaction ID (e.g. TXN-1004) or search transactions by customer name.'
    );
  }

  return txn;
}

export async function getFailedTransactions(
  workspaceId: string,
  options: { dateRange?: string; startDate?: string; endDate?: string; limit?: number } = {}
) {
  const resolved = resolveDateRange(options.dateRange, options.startDate, options.endDate);
  const match: Record<string, unknown> = { workspaceId, status: 'failed' };

  if (resolved.start || resolved.end) {
    const createdAt: Record<string, Date> = {};
    if (resolved.start) createdAt.$gte = resolved.start;
    if (resolved.end) createdAt.$lte = resolved.end;
    match.createdAt = createdAt;
  }

  const items = await Transaction.find(match)
    .sort({ createdAt: -1 })
    .limit(options.limit ?? 100)
    .lean();

  return {
    dateRange: resolved.label,
    count: items.length,
    totalFailedVolume: items.reduce((sum, t) => sum + t.amount, 0),
    retryEligibleCount: items.filter((t) => t.retryEligible).length,
    transactions: items,
  };
}

export async function analyzeFailedPayments(
  workspaceId: string,
  options: { dateRange?: string; startDate?: string; endDate?: string } = {}
) {
  const resolved = resolveDateRange(options.dateRange, options.startDate, options.endDate);
  const match: Record<string, unknown> = { workspaceId, status: 'failed' };

  if (resolved.start || resolved.end) {
    const createdAt: Record<string, Date> = {};
    if (resolved.start) createdAt.$gte = resolved.start;
    if (resolved.end) createdAt.$lte = resolved.end;
    match.createdAt = createdAt;
  }

  const [grouped, totalFailed, biggest] = await Promise.all([
    Transaction.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            code: { $ifNull: ['$failureCode', 'unknown'] },
            reason: { $ifNull: ['$failureReason', 'Unspecified failure'] },
          },
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' },
          retryableCount: { $sum: { $cond: ['$retryEligible', 1, 0] } },
          transactionIds: { $push: '$transactionId' },
        },
      },
      { $sort: { count: -1, totalAmount: -1 } },
    ]),
    Transaction.countDocuments(match),
    Transaction.find(match).sort({ amount: -1 }).limit(5).lean(),
  ]);

  const breakdown = grouped.map((g) => ({
    failureCode: g._id.code as string,
    failureReason: g._id.reason as string,
    count: g.count as number,
    percentage: totalFailed > 0 ? Math.round(((g.count as number) / totalFailed) * 1000) / 10 : 0,
    totalAmount: g.totalAmount as number,
    retryableCount: g.retryableCount as number,
    transactionIds: g.transactionIds as string[],
  }));

  const mostCommon = breakdown[0] ?? null;

  return {
    dateRange: resolved.label,
    totalFailedTransactions: totalFailed,
    totalAtRiskVolume: breakdown.reduce((sum, b) => sum + b.totalAmount, 0),
    mostCommonFailureReason: mostCommon
      ? `${mostCommon.failureReason} (${mostCommon.count} of ${totalFailed} failures)`
      : 'No failed transactions found in this period',
    breakdown,
    topFailedTransactions: biggest,
  };
}

export async function retrySimulatedPayment(
  workspaceId: string,
  identifier: string
): Promise<{ previousState: Record<string, unknown>; updatedTransaction: ITransaction }> {
  const normalized = identifier.trim().toUpperCase();
  const txn = await Transaction.findOne({
    workspaceId,
    $or: [{ transactionId: normalized }, { transactionId: identifier.trim() }],
  });

  if (!txn) {
    throw new NotFoundError('Transaction', identifier);
  }

  if (txn.status !== 'failed') {
    throw new ValidationError(
      `Transaction '${txn.transactionId}' has status '${txn.status}' and cannot be retried.`,
      { transactionId: txn.transactionId, currentStatus: txn.status },
      'Only failed transactions are eligible for simulated payment retry.'
    );
  }

  if (!txn.retryEligible) {
    throw new ValidationError(
      `Transaction '${txn.transactionId}' is not eligible for retry (${txn.failureReason ?? 'non-retryable error'}).`,
      { transactionId: txn.transactionId, failureCode: txn.failureCode },
      'Customer must update their payment method or complete manual review before retrying.'
    );
  }

  const previousState = {
    transactionId: txn.transactionId,
    status: txn.status,
    failureReason: txn.failureReason,
    retryCount: txn.retryCount,
  };

  txn.status = 'succeeded';
  txn.failureReason = null;
  txn.failureCode = null;
  txn.retryEligible = false;
  txn.retryCount = (txn.retryCount ?? 0) + 1;
  txn.lastRetriedAt = new Date();
  await txn.save();

  return {
    previousState,
    updatedTransaction: txn,
  };
}

export async function updateTransactionStatus(
  workspaceId: string,
  identifier: string,
  status: TransactionStatus,
  reason?: string
): Promise<{ previousState: Record<string, unknown>; updatedTransaction: ITransaction }> {
  const normalized = identifier.trim().toUpperCase();
  const txn = await Transaction.findOne({
    workspaceId,
    $or: [{ transactionId: normalized }, { transactionId: identifier.trim() }],
  });

  if (!txn) {
    throw new NotFoundError('Transaction', identifier);
  }

  const previousState = {
    transactionId: txn.transactionId,
    status: txn.status,
    failureReason: txn.failureReason,
  };

  txn.status = status;
  if (status === 'succeeded') {
    txn.failureReason = null;
    txn.failureCode = null;
    txn.retryEligible = false;
  } else if (status === 'failed' && reason) {
    txn.failureReason = reason;
  }

  await txn.save();

  return {
    previousState,
    updatedTransaction: txn,
  };
}
