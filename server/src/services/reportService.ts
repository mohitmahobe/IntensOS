import crypto from 'node:crypto';
import { Product, Report, Transaction, Workflow, type ReportType } from '../models/index.js';
import { NotFoundError } from '../utils/errors.js';
import { resolveDateRange } from './dateRangeService.js';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(rows: Array<Record<string, unknown>>, preferredHeaders?: string[]): string {
  if (rows.length === 0) {
    return (preferredHeaders ?? ['message']).join(',') + '\n' + (preferredHeaders ? '' : 'No matching records found');
  }
  const headers = preferredHeaders ?? Object.keys(rows[0]);
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }
  return lines.join('\n');
}

export async function getDashboardAnalytics(
  workspaceId: string,
  options: { dateRange?: string; startDate?: string; endDate?: string } = {}
) {
  const resolved = resolveDateRange(options.dateRange, options.startDate, options.endDate);
  const match: Record<string, unknown> = { workspaceId };

  if (resolved.start || resolved.end) {
    const createdAt: Record<string, Date> = {};
    if (resolved.start) createdAt.$gte = resolved.start;
    if (resolved.end) createdAt.$lte = resolved.end;
    match.createdAt = createdAt;
  }

  const [statusAgg, monthlyAgg, failureAgg, topProducts, lowStockCount, totalProducts, recentWorkflows] =
    await Promise.all([
      Transaction.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            volume: { $sum: '$amount' },
          },
        },
      ]),
      Transaction.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' },
            },
            revenue: {
              $sum: { $cond: [{ $eq: ['$status', 'succeeded'] }, '$amount', 0] },
            },
            failedVolume: {
              $sum: { $cond: [{ $eq: ['$status', 'failed'] }, '$amount', 0] },
            },
            transactions: { $sum: 1 },
            succeededCount: { $sum: { $cond: [{ $eq: ['$status', 'succeeded'] }, 1, 0] } },
            failedCount: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          },
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),
      Transaction.aggregate([
        { $match: { ...match, status: 'failed' } },
        {
          $group: {
            _id: { $ifNull: ['$failureCode', 'unknown'] },
            reason: { $first: '$failureReason' },
            count: { $sum: 1 },
            volume: { $sum: '$amount' },
          },
        },
        { $sort: { count: -1 } },
      ]),
      Product.aggregate([
        { $match: { workspaceId } },
        { $addFields: { revenue: { $multiply: ['$price', '$unitsSold'] } } },
        { $sort: { revenue: -1 } },
        { $limit: 6 },
      ]),
      Product.countDocuments({ workspaceId, stock: { $lt: 20 } }),
      Product.countDocuments({ workspaceId }),
      Workflow.find({ workspaceId }).sort({ createdAt: -1 }).limit(5).lean(),
    ]);

  const byStatus = new Map<string, { count: number; volume: number }>();
  for (const row of statusAgg) {
    byStatus.set(row._id as string, { count: row.count as number, volume: row.volume as number });
  }

  const succeeded = byStatus.get('succeeded') ?? { count: 0, volume: 0 };
  const failed = byStatus.get('failed') ?? { count: 0, volume: 0 };
  const pending = byStatus.get('pending') ?? { count: 0, volume: 0 };
  const refunded = byStatus.get('refunded') ?? { count: 0, volume: 0 };

  const totalTransactions = succeeded.count + failed.count + pending.count + refunded.count;
  const totalRevenue = Math.round(succeeded.volume * 100) / 100;
  const conversionRate =
    totalTransactions > 0 ? Math.round((succeeded.count / totalTransactions) * 1000) / 10 : 0;
  const avgTransactionValue =
    succeeded.count > 0 ? Math.round((succeeded.volume / succeeded.count) * 100) / 100 : 0;

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlySeries = monthlyAgg.map((m) => ({
    period: `${monthNames[(m._id.month as number) - 1]} ${m._id.year}`,
    year: m._id.year as number,
    month: m._id.month as number,
    revenue: m.revenue as number,
    failedVolume: m.failedVolume as number,
    transactions: m.transactions as number,
    succeededCount: m.succeededCount as number,
    failedCount: m.failedCount as number,
  }));

  return {
    dateRange: resolved.label,
    kpis: {
      totalRevenue,
      totalTransactions,
      successfulPayments: succeeded.count,
      failedPayments: failed.count,
      pendingPayments: pending.count,
      refundedPayments: refunded.count,
      conversionRate,
      avgTransactionValue,
      totalProducts,
      lowStockProducts: lowStockCount,
    },
    statusDistribution: [
      { status: 'Succeeded', count: succeeded.count, volume: succeeded.volume },
      { status: 'Failed', count: failed.count, volume: failed.volume },
      { status: 'Pending', count: pending.count, volume: pending.volume },
      { status: 'Refunded', count: refunded.count, volume: refunded.volume },
    ],
    monthlySeries,
    failureAnalysis: failureAgg.map((f) => ({
      code: f._id as string,
      reason: (f.reason as string) || 'Unknown',
      count: f.count as number,
      volume: f.volume as number,
    })),
    topProducts,
    recentWorkflows,
  };
}

export async function compareMonthlyRevenue(
  workspaceId: string,
  monthA: string,
  monthB: string
) {
  const rangeA = resolveDateRange(monthA);
  const rangeB = resolveDateRange(monthB);

  const fetchMetrics = async (range: { start?: Date; end?: Date }) => {
    const query: Record<string, unknown> = { workspaceId };
    if (range.start || range.end) {
      query.createdAt = {
        ...(range.start ? { $gte: range.start } : {}),
        ...(range.end ? { $lte: range.end } : {}),
      };
    }
    const txns = await Transaction.find(query).lean();
    const succeeded = txns.filter((t) => t.status === 'succeeded');
    const failed = txns.filter((t) => t.status === 'failed');
    const revenue = succeeded.reduce((s, t) => s + t.amount, 0);
    return {
      totalTransactions: txns.length,
      succeededCount: succeeded.length,
      failedCount: failed.length,
      revenue,
      avgOrderValue: succeeded.length > 0 ? Math.round((revenue / succeeded.length) * 100) / 100 : 0,
    };
  };

  const [a, b] = await Promise.all([fetchMetrics(rangeA), fetchMetrics(rangeB)]);
  const revenueDelta = b.revenue - a.revenue;
  const growthPercent =
    a.revenue > 0 ? Math.round((revenueDelta / a.revenue) * 1000) / 10 : b.revenue > 0 ? 100 : 0;

  return {
    baselinePeriod: rangeA.label,
    comparisonPeriod: rangeB.label,
    periods: [
      { period: rangeA.label, ...a },
      { period: rangeB.label, ...b },
    ],
    revenueDelta,
    growthPercent,
  };
}

export async function generateReport(
  workspaceId: string,
  user: { userId: string; name: string },
  input: {
    type: ReportType;
    title?: string;
    dateRange?: string;
    startDate?: string;
    endDate?: string;
    workflowId?: string;
  }
) {
  const resolved = resolveDateRange(input.dateRange, input.startDate, input.endDate);
  const dateFilter: Record<string, Date> = {};
  if (resolved.start) dateFilter.$gte = resolved.start;
  if (resolved.end) dateFilter.$lte = resolved.end;

  let rows: Array<Record<string, unknown>> = [];
  let summary: Record<string, unknown> = {};
  let headers: string[] | undefined;

  if (input.type === 'failed_payments' || input.type === 'transactions') {
    const query: Record<string, unknown> = { workspaceId };
    if (input.type === 'failed_payments') query.status = 'failed';
    if (Object.keys(dateFilter).length > 0) query.createdAt = dateFilter;

    const txns = await Transaction.find(query).sort({ createdAt: -1 }).lean();
    headers = [
      'transactionId',
      'customerName',
      'productId',
      'productName',
      'amount',
      'status',
      'paymentMethod',
      'failureReason',
      'retryEligible',
      'createdAt',
    ];
    rows = txns.map((t) => ({
      transactionId: t.transactionId,
      customerName: t.customerName,
      productId: t.productId,
      productName: t.productName,
      amount: t.amount,
      status: t.status,
      paymentMethod: t.paymentMethod,
      failureReason: t.failureReason ?? '',
      retryEligible: t.retryEligible,
      createdAt: t.createdAt.toISOString(),
    }));
    summary = {
      dateRange: resolved.label,
      rowCount: rows.length,
      totalVolume: txns.reduce((s, t) => s + t.amount, 0),
      failedCount: txns.filter((t) => t.status === 'failed').length,
      succeededCount: txns.filter((t) => t.status === 'succeeded').length,
    };
  } else if (input.type === 'inventory' || input.type === 'product_comparison') {
    const products = await Product.find({ workspaceId }).sort({ stock: 1 }).lean();
    headers = ['productId', 'name', 'category', 'price', 'stock', 'reorderThreshold', 'status', 'rating', 'unitsSold', 'revenue'];
    rows = products.map((p) => ({
      productId: p.productId,
      name: p.name,
      category: p.category,
      price: p.price,
      stock: p.stock,
      reorderThreshold: p.reorderThreshold,
      status: p.status,
      rating: p.rating,
      unitsSold: p.unitsSold,
      revenue: p.price * p.unitsSold,
    }));
    summary = {
      totalProducts: products.length,
      lowStockCount: products.filter((p) => p.stock < p.reorderThreshold).length,
      outOfStockCount: products.filter((p) => p.stock === 0).length,
      totalCatalogRevenue: rows.reduce((s, r) => s + Number(r.revenue), 0),
    };
  } else {
    // sales or monthly_revenue
    const analytics = await getDashboardAnalytics(workspaceId, {
      dateRange: input.dateRange,
      startDate: input.startDate,
      endDate: input.endDate,
    });
    headers = ['period', 'revenue', 'failedVolume', 'transactions', 'succeededCount', 'failedCount'];
    rows = analytics.monthlySeries;
    summary = {
      dateRange: analytics.dateRange,
      ...analytics.kpis,
    };
  }

  const csvContent = buildCsv(rows, headers);
  const reportId = `RPT-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  const title =
    input.title ??
    `${input.type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Report (${resolved.label})`;

  const report = await Report.create({
    reportId,
    title,
    type: input.type,
    filters: {
      dateRange: resolved.label,
      startDate: input.startDate,
      endDate: input.endDate,
    },
    generatedBy: user.userId,
    generatedByName: user.name,
    workspaceId,
    generatedAt: new Date(),
    resultSummary: summary,
    rows,
    csvContent,
    workflowId: input.workflowId,
  });

  return report;
}

export async function exportReportCsv(workspaceId: string, reportId: string) {
  const report = await Report.findOne({ workspaceId, reportId }).lean();
  if (!report) {
    throw new NotFoundError('Report', reportId);
  }
  const slug = report.type.replace(/[^a-z0-9_]/gi, '_');
  const datePart = new Date(report.generatedAt).toISOString().slice(0, 10);
  const filename = `intentos_${slug}_${report.reportId}_${datePart}.csv`;
  return { filename, csvContent: report.csvContent, report };
}
