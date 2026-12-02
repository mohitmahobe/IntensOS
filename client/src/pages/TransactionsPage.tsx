import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CreditCard, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { Transaction } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';

export default function TransactionsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [confirmRetryTxn, setConfirmRetryTxn] = useState<Transaction | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading } = useQuery({
    queryKey: ['transactions', debouncedSearch, statusFilter, dateRange],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateRange !== 'all') params.set('dateRange', dateRange);
      return apiRequest<{ items: Transaction[] }>(`/transactions?${params.toString()}`);
    },
  });

  const { data: failedData } = useQuery({
    queryKey: ['transactions-failed-summary'],
    queryFn: () =>
      apiRequest<{
        count: number;
        totalFailedVolume: number;
        retryEligibleCount: number;
        analysis: { mostCommonFailureReason: string };
      }>('/transactions/failed'),
  });

  const retryMutation = useMutation({
    mutationFn: (transactionId: string) =>
      apiRequest<{ transaction: Transaction; verification: { summary: string } }>(
        `/transactions/${transactionId}/retry`,
        {
          method: 'POST',
          idempotencyKey: `retry-${transactionId}-${Date.now()}`,
        }
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['transactions-failed-summary'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      addToast({
        variant: 'success',
        title: 'Simulated Payment Recovered',
        description: res.verification.summary,
      });
      setConfirmRetryTxn(null);
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: 'Retry failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to retry payment.',
      });
    },
  });

  const transactions = data?.items ?? [];
  const canRetry = hasPermission('transaction:retry');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-blue-400" />
            Payment &amp; Transaction Management
          </h1>
          <p className="text-xs text-slate-400">
            Inspect payment records, failure reasons, and run simulated payment retries with DB verification.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            navigate(
              `/command-center?q=${encodeURIComponent(
                'Find failed payments from last week, identify the most common failure reason, and export the results as CSV.'
              )}`
            )
          }
        >
          Analyze Failures via IntentOS
        </Button>
      </div>

      {failedData && (
        <Card className="border-rose-500/25 bg-rose-950/10">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-400" />
              <div>
                <div className="font-semibold text-rose-200">
                  {failedData.count} Failed Transactions ({formatCurrency(failedData.totalFailedVolume)} at risk)
                </div>
                <div className="text-slate-300">
                  Most common cause: {failedData.analysis?.mostCommonFailureReason}
                </div>
              </div>
            </div>
            <Badge variant="warning">{failedData.retryEligibleCount} retry-eligible</Badge>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-wrap">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search ID, customer, product, or failure reason..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
              <option value="pending">Pending</option>
              <option value="refunded">Refunded</option>
            </Select>
            <Select value={dateRange} onChange={(e) => setDateRange(e.target.value)}>
              <option value="all">All Dates</option>
              <option value="yesterday">Yesterday</option>
              <option value="last_week">Last 7 Days</option>
              <option value="this_month">This Month</option>
              <option value="november_2026">November 2026</option>
              <option value="october_2026">October 2026</option>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-3 font-medium">Transaction ID</th>
                    <th className="pb-3 font-medium">Customer</th>
                    <th className="pb-3 font-medium">Product</th>
                    <th className="pb-3 font-medium text-right">Amount</th>
                    <th className="pb-3 font-medium">Method</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Failure Reason</th>
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium text-right">Retry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {transactions.map((t) => (
                    <tr key={t.transactionId} className="hover:bg-slate-800/30">
                      <td
                        onClick={() => navigate(`/transactions/${t.transactionId}`)}
                        className="py-3 font-mono text-blue-400 hover:underline cursor-pointer"
                      >
                        {t.transactionId}
                      </td>
                      <td className="py-3">
                        <div className="font-medium text-slate-200">{t.customerName}</div>
                        <div className="text-[11px] text-slate-500">{t.customerEmail}</div>
                      </td>
                      <td className="py-3 text-slate-300">{t.productName}</td>
                      <td className="py-3 text-right font-mono font-semibold text-white">
                        {formatCurrency(t.amount)}
                      </td>
                      <td className="py-3 uppercase font-mono text-[11px] text-slate-400">
                        {t.paymentMethod}
                      </td>
                      <td className="py-3">
                        <Badge
                          variant={
                            t.status === 'succeeded'
                              ? 'success'
                              : t.status === 'failed'
                                ? 'danger'
                                : t.status === 'pending'
                                  ? 'warning'
                                  : 'violet'
                          }
                        >
                          {t.status}
                        </Badge>
                      </td>
                      <td className="py-3 max-w-xs truncate text-rose-300/90">
                        {t.failureReason ?? <span className="text-slate-600">—</span>}
                      </td>
                      <td className="py-3 text-slate-400 whitespace-nowrap">
                        {formatDateTime(t.createdAt)}
                      </td>
                      <td className="py-3 text-right">
                        {t.status === 'failed' && t.retryEligible ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!canRetry}
                            title={
                              canRetry
                                ? 'Simulate payment retry'
                                : 'Requires MANAGER or ADMIN role'
                            }
                            onClick={() => setConfirmRetryTxn(t)}
                          >
                            <RefreshCw className="h-3 w-3" />
                            Retry
                          </Button>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(confirmRetryTxn)}
        onClose={() => setConfirmRetryTxn(null)}
        title={`Confirm Simulated Payment Retry — ${confirmRetryTxn?.transactionId ?? ''}`}
        description="Simulates payment gateway recovery (no real financial charge is executed) and verifies database status."
      >
        {confirmRetryTxn && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#080C17] p-3 space-y-1">
              <div className="font-medium text-slate-200">
                Customer: {confirmRetryTxn.customerName} ({formatCurrency(confirmRetryTxn.amount)})
              </div>
              <div className="text-rose-300">Failure: {confirmRetryTxn.failureReason}</div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmRetryTxn(null)}>
                Cancel
              </Button>
              <Button
                variant="success"
                loading={retryMutation.isPending}
                onClick={() => retryMutation.mutate(confirmRetryTxn.transactionId)}
              >
                <ShieldCheck className="h-4 w-4" />
                Execute Simulated Retry
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
