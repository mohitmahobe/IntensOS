import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Command,
  CreditCard,
  DollarSign,
  GitBranch,
  Package,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatCurrency, formatDateTime, formatDuration } from '@/lib/utils';
import type { Product, Workflow } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';

interface DashboardAnalytics {
  dateRange: string;
  kpis: {
    totalRevenue: number;
    totalTransactions: number;
    successfulPayments: number;
    failedPayments: number;
    pendingPayments: number;
    conversionRate: number;
    avgTransactionValue: number;
    totalProducts: number;
    lowStockProducts: number;
  };
  statusDistribution: Array<{ status: string; count: number; volume: number }>;
  monthlySeries: Array<{
    period: string;
    revenue: number;
    failedVolume: number;
    transactions: number;
  }>;
  topProducts: Array<Product & { revenue: number }>;
  recentWorkflows: Workflow[];
}

const statusColors: Record<string, string> = {
  Succeeded: '#10b981',
  Failed: '#f43f5e',
  Pending: '#f59e0b',
  Refunded: '#6366f1',
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const [quickPrompt, setQuickPrompt] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['analytics', 'dashboard'],
    queryFn: () => apiRequest<DashboardAnalytics>('/reports/analytics'),
  });

  const handleQuickCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    navigate(`/command-center?q=${encodeURIComponent(quickPrompt.trim())}`);
  };

  return (
    <div className="space-y-6">
      {/* Top Hero Intent Launcher */}
      <div className="rounded-2xl border border-blue-500/25 bg-gradient-to-r from-[#0D162C] via-[#10162F] to-[#15122B] p-6 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-300">
              <Command className="h-3 w-3" />
              Intent-Native Business Operating Layer
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
              Business Command Center
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              Stop navigating menus and filters. Describe an objective to construct and verify an
              executable workflow.
            </p>
          </div>

          <form onSubmit={handleQuickCommand} className="flex w-full max-w-xl gap-2">
            <div className="relative flex-1">
              <Terminal className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-400" />
              <input
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder='Try: "Find failed payments from last week and export CSV"'
                className="h-10 w-full rounded-xl border border-slate-700/90 bg-[#070B14]/90 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <Button type="submit" size="lg">
              Execute Intent
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {[
            'Compare the three highest-rated products',
            'Find why transaction TXN-1004 failed',
            'Find low-stock products and generate an inventory report',
            'Compare October and November revenue',
          ].map((cmd) => (
            <button
              key={cmd}
              onClick={() => navigate(`/command-center?q=${encodeURIComponent(cmd)}`)}
              className="rounded-lg border border-slate-700/70 bg-[#080D1A]/80 px-2.5 py-1 text-[11px] text-slate-300 hover:border-blue-500/50 hover:text-white cursor-pointer"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4 text-xs text-rose-200">
          Failed to load live dashboard metrics. Please refresh or check API health.
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {isLoading || !data ? (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-28 w-full" />)
        ) : (
          <>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Total Revenue</span>
                  <DollarSign className="h-4 w-4 text-blue-400" />
                </div>
                <div className="mt-2 text-2xl font-bold text-white">
                  {formatCurrency(data.kpis.totalRevenue)}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Avg order: {formatCurrency(data.kpis.avgTransactionValue)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Total Transactions</span>
                  <CreditCard className="h-4 w-4 text-violet-400" />
                </div>
                <div className="mt-2 text-2xl font-bold text-white">
                  {data.kpis.totalTransactions}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {data.kpis.pendingPayments} pending settlement
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Successful Payments</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="mt-2 text-2xl font-bold text-emerald-400">
                  {data.kpis.successfulPayments}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">Verified captures</div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Failed Payments</span>
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                </div>
                <div className="mt-2 text-2xl font-bold text-rose-400">
                  {data.kpis.failedPayments}
                </div>
                <button
                  onClick={() =>
                    navigate(
                      `/command-center?q=${encodeURIComponent(
                        'Find failed payments from last week, identify the most common failure reason, and export the results as CSV.'
                      )}`
                    )
                  }
                  className="mt-1 inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  Diagnose via IntentOS <ArrowUpRight className="h-3 w-3" />
                </button>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Conversion Rate</span>
                  <TrendingUp className="h-4 w-4 text-blue-400" />
                </div>
                <div className="mt-2 text-2xl font-bold text-white">
                  {data.kpis.conversionRate}%
                </div>
                <div className="mt-1 text-[11px] text-amber-300">
                  {data.kpis.lowStockProducts} low-stock products
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Monthly Revenue vs Failed Payment Volume</CardTitle>
            <Badge variant="blue">Live MongoDB Aggregation</Badge>
          </CardHeader>
          <CardContent>
            {isLoading || !data ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.monthlySeries}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="period" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue ($)"
                      stroke="#3b82f6"
                      strokeWidth={2}
                      fill="url(#revGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="failedVolume"
                      name="Failed Volume ($)"
                      stroke="#f43f5e"
                      strokeWidth={2}
                      fillOpacity={0}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Transaction Status Distribution</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => navigate('/transactions')}>
              Inspect all
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading || !data ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.statusDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="status" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Transactions" radius={[6, 6, 0, 0]}>
                      {data.statusDistribution.map((entry) => (
                        <Cell
                          key={entry.status}
                          fill={statusColors[entry.status] ?? '#3b82f6'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Recent Workflows + Top Revenue Products */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-blue-400" />
              <CardTitle>Recent Executed Workflows</CardTitle>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/workflows')}>
              View all
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {isLoading || !data ? (
              <Skeleton className="h-44 w-full" />
            ) : (
              data.recentWorkflows.map((wf) => (
                <div
                  key={wf.workflowId}
                  onClick={() => navigate(`/workflows/${wf.workflowId}`)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#080C17] p-3 transition-colors hover:border-blue-500/40 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-blue-400">{wf.workflowId}</span>
                      <Badge
                        variant={
                          wf.status === 'completed'
                            ? 'success'
                            : wf.status === 'failed'
                              ? 'danger'
                              : wf.status === 'awaiting_approval'
                                ? 'warning'
                                : 'blue'
                        }
                      >
                        {wf.status}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-200">{wf.originalCommand}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {wf.userName} ({wf.userRole}) • {formatDateTime(wf.createdAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] text-slate-400">
                    <div>{wf.steps.length} steps</div>
                    <div>{formatDuration(wf.durationMs)}</div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-violet-400" />
              <CardTitle>Top Revenue Products</CardTitle>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/products')}>
              Open catalog
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading || !data ? (
              <Skeleton className="h-44 w-full" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="pb-2 font-medium">Product</th>
                      <th className="pb-2 font-medium">Category</th>
                      <th className="pb-2 font-medium text-right">Stock</th>
                      <th className="pb-2 font-medium text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data.topProducts.map((p) => (
                      <tr
                        key={p.productId}
                        onClick={() => navigate(`/products/${p.productId}`)}
                        className="hover:bg-slate-800/30 cursor-pointer"
                      >
                        <td className="py-2.5">
                          <div className="font-medium text-slate-200">{p.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{p.productId}</div>
                        </td>
                        <td className="py-2.5 text-slate-400">{p.category}</td>
                        <td className="py-2.5 text-right font-mono">
                          <span className={p.stock < 20 ? 'text-amber-400' : 'text-slate-300'}>
                            {p.stock}
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-mono font-medium text-emerald-400">
                          {formatCurrency(p.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
