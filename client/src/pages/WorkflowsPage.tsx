import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, GitBranch, Plus, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatDateTime, formatDuration } from '@/lib/utils';
import type { Workflow } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';

export default function WorkflowsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', statusFilter],
    queryFn: () =>
      apiRequest<{ items: Workflow[] }>(`/workflows?status=${encodeURIComponent(statusFilter)}&limit=30`),
  });

  const workflows = data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-blue-400" />
            Workflow Orchestrator
          </h1>
          <p className="text-xs text-slate-400">
            Inspect generated DAG plans, approval gates, execution timings, and verification status.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Button onClick={() => navigate('/command-center')}>
            <Plus className="h-4 w-4" />
            New Intent Workflow
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Workflow Executions ({workflows.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : workflows.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title="No workflows match this filter"
              description="Submit a natural-language goal in the AI Command Center to generate an executable workflow."
              action={
                <Button onClick={() => navigate('/command-center')}>Open Command Center</Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-3 font-medium">Workflow ID</th>
                    <th className="pb-3 font-medium">Command</th>
                    <th className="pb-3 font-medium">Operator</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Verification</th>
                    <th className="pb-3 font-medium text-right">Duration</th>
                    <th className="pb-3 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {workflows.map((wf) => (
                    <tr
                      key={wf.workflowId}
                      onClick={() => navigate(`/workflows/${wf.workflowId}`)}
                      className="hover:bg-slate-800/35 cursor-pointer"
                    >
                      <td className="py-3 font-mono text-blue-400">{wf.workflowId}</td>
                      <td className="py-3 max-w-md">
                        <div className="truncate font-medium text-slate-200">{wf.originalCommand}</div>
                        <div className="text-[11px] text-slate-500">
                          {wf.interpretedIntent?.intent} • {wf.steps.length} steps
                        </div>
                      </td>
                      <td className="py-3">
                        <div className="text-slate-200">{wf.userName}</div>
                        <div className="text-[11px] text-slate-500">{wf.userRole}</div>
                      </td>
                      <td className="py-3">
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
                      </td>
                      <td className="py-3">
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          {wf.verificationStatus === 'verified' && (
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                          {wf.verificationStatus}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono text-slate-400">
                        <div>{formatDuration(wf.durationMs)}</div>
                        <div className="text-[10px] text-slate-500">{formatDateTime(wf.createdAt)}</div>
                      </td>
                      <td className="py-3 text-right">
                        <Button variant="ghost" size="sm">
                          <ExternalLink className="h-3.5 w-3.5" />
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
    </div>
  );
}
