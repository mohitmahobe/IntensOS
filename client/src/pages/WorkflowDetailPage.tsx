import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Play, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatDateTime, formatDuration } from '@/lib/utils';
import type { AuditLog, Workflow } from '@/types';
import { useUiStore } from '@/stores/uiStore';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { WorkflowGraph } from '@/components/workflow/WorkflowGraph';

export default function WorkflowDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { addToast } = useUiStore();

  const { data, isLoading } = useQuery({
    queryKey: ['workflow', id],
    queryFn: () =>
      apiRequest<{ workflow: Workflow; auditLogs: AuditLog[] }>(`/workflows/${id}`),
    enabled: Boolean(id),
  });

  const approveMutation = useMutation({
    mutationFn: () => apiRequest<Workflow>(`/workflows/${id}/approve`, { method: 'POST' }),
    onSuccess: (wf) => {
      queryClient.invalidateQueries({ queryKey: ['workflow', id] });
      addToast({ variant: wf.status === 'completed' ? 'success' : 'error', title: `Workflow ${wf.status}` });
    },
  });

  const retryMutation = useMutation({
    mutationFn: () => apiRequest<Workflow>(`/workflows/${id}/retry`, { method: 'POST' }),
    onSuccess: (wf) => {
      queryClient.invalidateQueries({ queryKey: ['workflow', id] });
      addToast({ variant: wf.status === 'completed' ? 'success' : 'error', title: `Retry ${wf.status}` });
    },
  });

  if (isLoading || !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  const { workflow, auditLogs } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/workflows')}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-lg font-bold text-white">{workflow.workflowId}</h1>
              <Badge
                variant={
                  workflow.status === 'completed'
                    ? 'success'
                    : workflow.status === 'failed'
                      ? 'danger'
                      : workflow.status === 'awaiting_approval'
                        ? 'warning'
                        : 'blue'
                }
              >
                {workflow.status}
              </Badge>
            </div>
            <p className="text-xs text-slate-400">{workflow.originalCommand}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {workflow.status === 'awaiting_approval' && (
            <Button
              variant="success"
              size="sm"
              loading={approveMutation.isPending}
              onClick={() => approveMutation.mutate()}
            >
              <Play className="h-3.5 w-3.5" />
              Approve &amp; Execute
            </Button>
          )}
          {workflow.status === 'failed' && (
            <Button
              variant="secondary"
              size="sm"
              loading={retryMutation.isPending}
              onClick={() => retryMutation.mutate()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Failed Steps
            </Button>
          )}
        </div>
      </div>

      <WorkflowGraph steps={workflow.steps} />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Step Execution &amp; Verification Trace</CardTitle>
            <Badge variant={workflow.verificationStatus === 'verified' ? 'success' : 'default'}>
              {workflow.verificationStatus}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {workflow.steps.map((step) => (
              <div
                key={step.stepId}
                className="rounded-xl border border-slate-800 bg-[#080C17] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs text-blue-400">{step.stepId}</span>{' '}
                    <span className="font-mono text-xs text-slate-300">({step.actionId})</span>
                    <div className="text-sm font-semibold text-white">{step.title}</div>
                  </div>
                  <div className="text-right">
                    <Badge
                      variant={
                        step.status === 'completed'
                          ? 'success'
                          : step.status === 'failed'
                            ? 'danger'
                            : 'default'
                      }
                    >
                      {step.status}
                    </Badge>
                    <div className="mt-1 font-mono text-[11px] text-slate-500">
                      {formatDuration(step.durationMs)}
                    </div>
                  </div>
                </div>

                {step.verification && (
                  <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-[#060911] p-2.5 text-xs">
                    {step.verification.status === 'verified' ? (
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span className="text-slate-300">{step.verification.summary}</span>
                  </div>
                )}

                {step.error && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5 text-xs text-rose-200">
                    <strong>{step.error.code}:</strong> {step.error.message}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Audit Log Timeline ({auditLogs.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {auditLogs.map((log) => (
              <div
                key={log.auditId}
                className="rounded-xl border border-slate-800 bg-[#080C17] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-blue-400">{log.actionId}</span>
                  <Badge variant={log.permissionDecision === 'ALLOWED' ? 'success' : 'danger'}>
                    {log.permissionDecision}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-300">{log.reason}</p>
                <div className="mt-1 text-[11px] text-slate-500">
                  {log.actorName} ({log.actorRole}) • {formatDateTime(log.timestamp)}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
