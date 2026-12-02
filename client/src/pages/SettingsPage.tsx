import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cpu, Lock, Save, Settings as SettingsIcon } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { Workspace } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

interface RegisteredAction {
  actionId: string;
  title: string;
  description: string;
  resourceType: string;
  requiredPermission: string;
  mode: 'read' | 'write';
  requiresConfirmation: boolean;
  timeoutMs: number;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const { data: wsData } = useQuery({
    queryKey: ['workspace-settings'],
    queryFn: () =>
      apiRequest<{
        workspace: Workspace;
        aiStatus: { provider: string; geminiConfigured: boolean; activeModel: string };
      }>('/workspace'),
  });

  const { data: actions } = useQuery({
    queryKey: ['action-registry'],
    queryFn: () => apiRequest<RegisteredAction[]>('/workflows/actions'),
  });

  const [name, setName] = useState('');
  const [requireConfirm, setRequireConfirm] = useState(true);
  const [maxSteps, setMaxSteps] = useState(12);

  useEffect(() => {
    if (wsData?.workspace) {
      setName(wsData.workspace.name);
      setRequireConfirm(wsData.workspace.settings.requireConfirmationForWrites);
      setMaxSteps(wsData.workspace.settings.maxWorkflowSteps);
    }
  }, [wsData]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<Workspace>('/workspace/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          requireConfirmationForWrites: requireConfirm,
          maxWorkflowSteps: maxSteps,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-settings'] });
      addToast({ variant: 'success', title: 'Workspace settings saved' });
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save settings.',
      });
    },
  });

  const canManage = hasPermission('workspace:manage');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <SettingsIcon className="h-5 w-5 text-blue-400" />
          Workspace Settings &amp; Action Registry
        </h1>
        <p className="text-xs text-slate-400">
          Configure orchestration safety policies and inspect all registered backend actions.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Workspace Configuration</CardTitle>
            {!canManage && <Badge variant="default">Read-only (ADMIN only)</Badge>}
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <label className="mb-1.5 block font-medium text-slate-300">Workspace Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canManage}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-slate-300">
                Max Workflow Steps
              </label>
              <Input
                type="number"
                min={1}
                max={25}
                value={maxSteps}
                onChange={(e) => setMaxSteps(Number(e.target.value))}
                disabled={!canManage}
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={requireConfirm}
                onChange={(e) => setRequireConfirm(e.target.checked)}
                disabled={!canManage}
                className="h-4 w-4 accent-blue-600"
              />
              <span className="text-slate-200">
                Require explicit confirmation before write mutations
              </span>
            </label>

            {canManage && (
              <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                <Save className="h-4 w-4" />
                Save Policy
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-violet-400" />
              <CardTitle>AI Orchestration Engine Status</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080C17] p-3">
              <span className="text-slate-400">Configured Provider</span>
              <Badge variant="violet">{wsData?.aiStatus.provider ?? 'gemini'}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080C17] p-3">
              <span className="text-slate-400">External Gemini API Key</span>
              <Badge variant={wsData?.aiStatus.geminiConfigured ? 'success' : 'warning'}>
                {wsData?.aiStatus.geminiConfigured ? 'Configured (Backend Only)' : 'Deterministic Fallback Active'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080C17] p-3">
              <span className="text-slate-400">Active Model / Engine</span>
              <span className="font-mono text-slate-200">{wsData?.aiStatus.activeModel}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Central Action Registry Inspector */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-400" />
            <CardTitle>Central Action Registry ({actions?.length ?? 0} Registered Actions)</CardTitle>
          </div>
          <Badge variant="success">Whitelist Enforced</Badge>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-3 font-medium">Action ID</th>
                  <th className="pb-3 font-medium">Description</th>
                  <th className="pb-3 font-medium">Mode</th>
                  <th className="pb-3 font-medium">Required Permission</th>
                  <th className="pb-3 font-medium">Confirmation</th>
                  <th className="pb-3 font-medium text-right">Timeout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(actions ?? []).map((a) => (
                  <tr key={a.actionId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 font-mono font-medium text-blue-400">{a.actionId}</td>
                    <td className="py-2.5 text-slate-300">{a.description}</td>
                    <td className="py-2.5">
                      <Badge variant={a.mode === 'write' ? 'warning' : 'blue'}>{a.mode}</Badge>
                    </td>
                    <td className="py-2.5 font-mono text-slate-300">{a.requiredPermission}</td>
                    <td className="py-2.5">
                      {a.requiresConfirmation ? (
                        <Badge variant="warning">Required</Badge>
                      ) : (
                        <span className="text-slate-500">Auto</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-400">{a.timeoutMs}ms</td>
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
