import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { Transaction } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';

export default function TransactionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const { data: txn, isLoading, error } = useQuery({
    queryKey: ['transaction', id],
    queryFn: () => apiRequest<Transaction>(`/transactions/${id}`),
    enabled: Boolean(id),
  });

  const retryMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ verification: { summary: string } }>(`/transactions/${id}/retry`, {
        method: 'POST',
        idempotencyKey: `retry-detail-${id}-${Date.now()}`,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['transaction', id] });
      addToast({ variant: 'success', title: 'Retry verified', description: res.verification.summary });
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: 'Retry blocked',
        description: err instanceof ApiClientError ? err.message : 'Unable to retry.',
      });
    },
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  if (error || !txn) {
    return (
      <Card>
        <CardContent className="p-6 text-center space-y-3">
          <p className="text-sm text-rose-300">Transaction &lsquo;{id}&rsquo; was not found.</p>
          <p className="text-xs text-slate-400">
            Verify the transaction ID (e.g. TXN-1004) or search all transactions.
          </p>
          <Button variant="secondary" onClick={() => navigate('/transactions')}>
            Back to Transactions
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/transactions')}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-white">{txn.transactionId}</h1>
              <Badge
                variant={
                  txn.status === 'succeeded'
                    ? 'success'
                    : txn.status === 'failed'
                      ? 'danger'
                      : 'warning'
                }
              >
                {txn.status}
              </Badge>
            </div>
            <p className="text-xs text-slate-400">
              {txn.customerName} ({txn.customerEmail}) • {formatDateTime(txn.createdAt)}
            </p>
          </div>
        </div>

        {txn.status === 'failed' && txn.retryEligible && hasPermission('transaction:retry') && (
          <Button
            variant="success"
            loading={retryMutation.isPending}
            onClick={() => retryMutation.mutate()}
          >
            <RefreshCw className="h-4 w-4" />
            Retry Simulated Payment
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Amount</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">
              {formatCurrency(txn.amount)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Payment Method</div>
            <div className="mt-1 font-mono text-xl font-bold uppercase text-blue-300">
              {txn.paymentMethod}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Retry Attempts</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">{txn.retryCount}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Diagnostic &amp; Failure Inspection</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-slate-300">
          <div>
            Product: <strong className="text-white">{txn.productName}</strong> ({txn.productId})
          </div>
          {txn.failureReason ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-rose-200">
              <strong>Failure Reason ({txn.failureCode}):</strong> {txn.failureReason}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-emerald-200">
              <ShieldCheck className="h-4 w-4" />
              <span>Transaction settled cleanly with no errors.</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
