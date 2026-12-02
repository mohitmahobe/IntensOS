import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, History, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatDateTime, formatDuration } from '@/lib/utils';
import type { AuditLog, Workflow } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';

export default function HistoryPage() {
  const navigate = useNavigate();
  const [decisionFilter, setDecisionFilter] = useState<'all' | 'ALLOWED' | 'DENIED'>('all');
  const [selectedWorkflow, setSelectedWorkflow] = useState<Workflow | null>(null);

  const { data: workflowsData, isLoading: loadingWf } = useQuery({
    queryKey: ['workflows', 'history'],
    queryFn: () => apiRequest<{ items: Workflow[] }>('/workflows?limit=30'),
  });

  const { data: auditData, isLoading: loadingAudit } = useQuery({
    queryKey: ['audit-logs', decisionFilter],
    queryFn: () => {
      const qs =
        decisionFilter !== 'all' ? `?permissionDecision=${decisionFilter}&limit=50` : '?limit=50';
      return apiRequest<{ items: AuditLog[] }>(`/audit-logs${qs}`);
    },
  });

  const workflows = workflowsData?.items ?? [];
  const auditLogs = auditData?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <History className="h-5 w-5 text-blue-400" />
          Execution History &amp; Immutable Audit Trail
        </h1>
        <p className="text-xs text-slate-400">
          Append-only ledger recording every workflow, permission decision, state mutation diff, and verification outcome.
        </p>
      </div>

      {/* Workflow Execution Table */}
      <Card>
        <CardHeader>
          <CardTitle>Workflow Executions</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingWf ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-3 font-medium">Workflow ID</th>
                    <th className="pb-3 font-medium">User</th>
                    <th className="pb-3 font-medium">Command</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium text-right">Duration</th>
                    <th className="pb-3 font-medium text-right">Actions</th>
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {workflows.map((wf) => (
                    <tr key={wf.workflowId} className="hover:bg-slate-800/30">
                      <td className="py-3 font-mono text-blue-400">{wf.workflowId}</td>
                      <td className="py-3">
                        <span className="text-slate-200">{wf.userName}</span>{' '}
                        <Badge variant="default">{wf.userRole}</Badge>
                      </td>
                      <td className="py-3 max-w-xs truncate text-slate-300">{wf.originalCommand}</td>
                      <td className="py-3">
                        <Badge
                          variant={
                            wf.status === 'completed'
                              ? 'success'
                              : wf.status === 'failed'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {wf.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right font-mono text-slate-400">
                        {formatDuration(wf.durationMs)}
                      </td>
                      <td className="py-3 text-right font-mono text-slate-300">{wf.steps.length}</td>
                      <td className="py-3 text-slate-400 whitespace-nowrap">
                        {formatDateTime(wf.createdAt)}
                      </td>
                      <td className="py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedWorkflow(wf)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Timeline
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Append-only Audit Logs */}
      <Card>
        <CardHeader>
          <CardTitle>Append-Only Audit Logs ({auditLogs.length})</CardTitle>
          <Select
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value as 'all' | 'ALLOWED' | 'DENIED')}
          >
            <option value="all">All Decisions</option>
            <option value="ALLOWED">ALLOWED</option>
            <option value="DENIED">DENIED (RBAC Blocked)</option>
          </Select>
        </CardHeader>
        <CardContent>
          {loadingAudit ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <div className="space-y-2.5">
              {auditLogs.map((log) => (
                <div
                  key={log.auditId}
                  className="flex flex-col gap-2 rounded-xl border border-slate-800/90 bg-[#080C17] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {log.permissionDecision === 'ALLOWED' ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-rose-400" />
                      )}
                      <span className="font-mono font-semibold text-blue-400">{log.actionId}</span>
                      <Badge variant={log.permissionDecision === 'ALLOWED' ? 'success' : 'danger'}>
                        {log.permissionDecision}
                      </Badge>
                      {log.resourceId && (
                        <span className="font-mono text-slate-300">Target: {log.resourceId}</span>
                      )}
                    </div>
                    <p className="text-slate-300">{log.reason}</p>
                    {(log.previousState || log.newState) && (
                      <div className="font-mono text-[11px] text-slate-400">
                        Prev: {JSON.stringify(log.previousState)} → New:{' '}
                        {JSON.stringify(log.newState)}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-[11px] text-slate-500">
                    <div>
                      {log.actorName} ({log.actorRole})
                    </div>
                    <div>{formatDateTime(log.timestamp)}</div>
                    {log.workflowId && (
                      <button
                        onClick={() => navigate(`/workflows/${log.workflowId}`)}
                        className="mt-0.5 font-mono text-blue-400 hover:underline cursor-pointer"
                      >
                        {log.workflowId}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chronological Execution Timeline Modal */}
      <Modal
        open={Boolean(selectedWorkflow)}
        onClose={() => setSelectedWorkflow(null)}
        title={`Execution Timeline — ${selectedWorkflow?.workflowId ?? ''}`}
        description={selectedWorkflow?.originalCommand}
        className="max-w-2xl"
      >
        {selectedWorkflow && (
          <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1 text-xs">
            {selectedWorkflow.steps.map((step, i) => (
              <div
                key={step.stepId}
                className="rounded-xl border border-slate-800 bg-[#080C17] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    {i + 1}. {step.title}{' '}
                    <code className="text-blue-400 font-mono">({step.actionId})</code>
                  </span>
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
                </div>
                {step.verification && (
                  <div className="text-emerald-300">
                    Verification ({step.verification.status}): {step.verification.summary}
                  </div>
                )}
                {step.error && <div className="text-rose-300">Error: {step.error.message}</div>}
                <div className="text-[11px] text-slate-500">
                  Duration: {formatDuration(step.durationMs)}
                </div>
              </div>
            ))}
            <div className="flex justify-end pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const id = selectedWorkflow.workflowId;
                  setSelectedWorkflow(null);
                  navigate(`/workflows/${id}`);
                }}
              >
                Open Full Workflow Inspector
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
