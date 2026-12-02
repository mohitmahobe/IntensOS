import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Download, FileSpreadsheet, Plus, TrendingUp } from 'lucide-react';
import { apiRequest, ApiClientError, downloadReportCsv } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { Report } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';

export default function AnalyticsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const [dateRange, setDateRange] = useState('all');
  const [reportType, setReportType] = useState<Report['type']>('sales');

  const { data: analytics, isLoading } = useQuery({
    queryKey: ['analytics', dateRange],
    queryFn: () =>
      apiRequest<{
        kpis: {
          totalRevenue: number;
          avgTransactionValue: number;
          conversionRate: number;
          failedPayments: number;
        };
        monthlySeries: Array<{ period: string; revenue: number; failedVolume: number }>;
        failureAnalysis: Array<{ code: string; reason: string; count: number; volume: number }>;
        topProducts: Array<{ productId: string; name: string; revenue: number; unitsSold: number }>;
      }>(`/reports/analytics?dateRange=${encodeURIComponent(dateRange)}`),
  });

  const { data: comparison } = useQuery({
    queryKey: ['compare-months', 'october_2026', 'november_2026'],
    queryFn: () =>
      apiRequest<{
        baselinePeriod: string;
        comparisonPeriod: string;
        revenueDelta: number;
        growthPercent: number;
        periods: Array<{ period: string; revenue: number; totalTransactions: number }>;
      }>('/reports/compare-months?monthA=october_2026&monthB=november_2026'),
  });

  const { data: reports } = useQuery({
    queryKey: ['reports-list'],
    queryFn: () => apiRequest<Report[]>('/reports'),
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiRequest<Report>('/reports/generate', {
        method: 'POST',
        body: JSON.stringify({ type: reportType, dateRange }),
      }),
    onSuccess: (rpt) => {
      queryClient.invalidateQueries({ queryKey: ['reports-list'] });
      addToast({ variant: 'success', title: 'Report generated', description: rpt.title });
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: 'Report generation failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to generate report.',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-blue-400" />
            Reports &amp; Business Analytics
          </h1>
          <p className="text-xs text-slate-400">
            Real MongoDB aggregation pipelines, monthly comparisons, and CSV dataset exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={dateRange} onChange={(e) => setDateRange(e.target.value)}>
            <option value="all">All Time</option>
            <option value="last_week">Last 7 Days</option>
            <option value="this_month">This Month</option>
            <option value="november_2026">November 2026</option>
            <option value="october_2026">October 2026</option>
          </Select>

          <Select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as Report['type'])}
          >
            <option value="sales">Sales Report</option>
            <option value="monthly_revenue">Monthly Revenue</option>
            <option value="failed_payments">Failed Payments</option>
            <option value="transactions">All Transactions</option>
            <option value="inventory">Inventory Overview</option>
          </Select>

          {hasPermission('report:generate') && (
            <Button loading={generateMutation.isPending} onClick={() => generateMutation.mutate()}>
              <Plus className="h-4 w-4" />
              Generate Report
            </Button>
          )}
        </div>
      </div>

      {/* Monthly Comparison Strip */}
      {comparison && (
        <Card className="border-blue-500/25 bg-[#0C1324]">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <TrendingUp className="h-5 w-5 text-blue-400" />
              <div>
                <div className="text-xs font-semibold text-white">
                  Monthly Revenue Comparison: {comparison.baselinePeriod} vs {comparison.comparisonPeriod}
                </div>
                <div className="text-xs text-slate-400">
                  {comparison.periods.map((p) => `${p.period}: ${formatCurrency(p.revenue)} (${p.totalTransactions} txns)`).join('  •  ')}
                </div>
              </div>
            </div>
            <Badge variant={comparison.growthPercent >= 0 ? 'success' : 'danger'}>
              {comparison.growthPercent >= 0 ? '+' : ''}
              {comparison.growthPercent}% ({formatCurrency(comparison.revenueDelta)})
            </Badge>
          </CardContent>
        </Card>
      )}

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Monthly Revenue Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading || !analytics ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.monthlySeries}>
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
                    <Bar dataKey="revenue" name="Revenue ($)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="failedVolume" name="Failed ($)" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Failure Reason Impact</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading || !analytics ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="space-y-3">
                {analytics.failureAnalysis.map((f) => (
                  <div
                    key={f.code}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#080C17] p-3 text-xs"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="font-medium text-slate-200">{f.reason}</div>
                      <div className="font-mono text-[11px] text-slate-500">{f.code}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold text-rose-400">
                        {formatCurrency(f.volume)}
                      </div>
                      <div className="text-[11px] text-slate-400">{f.count} txns</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Generated Reports Table with CSV Export */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            <CardTitle>Generated Reports &amp; CSV Exports</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-3 font-medium">Report ID</th>
                  <th className="pb-3 font-medium">Title</th>
                  <th className="pb-3 font-medium">Type</th>
                  <th className="pb-3 font-medium">Generated By</th>
                  <th className="pb-3 font-medium">Date</th>
                  <th className="pb-3 font-medium text-right">Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(reports ?? []).map((r) => (
                  <tr key={r.reportId} className="hover:bg-slate-800/30">
                    <td className="py-3 font-mono text-blue-400">{r.reportId}</td>
                    <td className="py-3 font-medium text-slate-200">{r.title}</td>
                    <td className="py-3">
                      <Badge variant="violet">{r.type}</Badge>
                    </td>
                    <td className="py-3 text-slate-300">{r.generatedByName}</td>
                    <td className="py-3 text-slate-400">{formatDateTime(r.generatedAt)}</td>
                    <td className="py-3 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!hasPermission('report:export')}
                        onClick={async () => {
                          const file = await downloadReportCsv(r.reportId);
                          addToast({ variant: 'success', title: `Exported ${file}` });
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
