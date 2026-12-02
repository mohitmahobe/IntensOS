import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Command,
  Cpu,
  Download,
  ExternalLink,
  HelpCircle,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiClientError, downloadReportCsv } from '@/lib/api';
import { cn, formatCurrency, formatDuration } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { StructuredIntent, Workflow } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { WorkflowGraph } from '@/components/workflow/WorkflowGraph';

type PipelineStage =
  | 'idle'
  | 'understanding'
  | 'planning'
  | 'permission_checking'
  | 'awaiting_approval'
  | 'executing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'clarification';

const PIPELINE_STAGES: Array<{ key: PipelineStage; label: string }> = [
  { key: 'understanding', label: '1. Understanding' },
  { key: 'planning', label: '2. Planning' },
  { key: 'permission_checking', label: '3. Permissions' },
  { key: 'awaiting_approval', label: '4. Approval' },
  { key: 'executing', label: '5. Executing' },
  { key: 'verifying', label: '6. Verifying' },
  { key: 'completed', label: '7. Result' },
];

const DEMO_SCENARIOS = [
  {
    badge: 'Demo 1 • Multi-Step + CSV',
    command:
      'Find failed payments from last week, identify the most common failure reason, and export the results as CSV.',
  },
  {
    badge: 'Demo 2 / 5 • RBAC & Verification',
    command: 'Update the inventory of product P-101 to 50.',
  },
  {
    badge: 'Demo 3 • Failure Recovery',
    command: 'Find transaction TXN-INVALID-999.',
  },
  {
    badge: 'Demo 4 • Clarification',
    command: 'Generate a report.',
  },
];

const EXAMPLE_PROMPTS = [
  'Compare the three highest-rated products.',
  'Find products with stock below 20 units.',
  'Find why transaction TXN-1004 failed.',
  'Compare October and November revenue.',
  'Generate a sales report for November 2026.',
  'Retry eligible failed payments from last week.',
  'Find low-stock products and generate a report for the inventory manager.',
];

export default function CommandCenterPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthStore();
  const {
    recentCommands,
    contextCommand,
    contextIntent,
    pushRecentCommand,
    setConversationContext,
    addToast,
  } = useUiStore();

  const [command, setCommand] = useState('');
  const [stage, setStage] = useState<PipelineStage>('idle');
  const [interpreted, setInterpreted] = useState<StructuredIntent | null>(null);
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [errorBox, setErrorBox] = useState<{
    code: string;
    message: string;
    suggestion?: string;
  } | null>(null);
  const [isListening, setIsListening] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) {
      setCommand(q);
      setSearchParams({}, { replace: true });
      void runCommand(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleVoiceInput = () => {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addToast({
        variant: 'warning',
        title: 'Voice input unavailable',
        description: 'Your browser does not support Web Speech API recognition.',
      });
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new SpeechRecognition() as any;
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setIsListening(true);
    recognition.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setCommand(transcript);
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const runCommand = async (rawCmd?: string) => {
    const text = (rawCmd ?? command).trim();
    if (!text) return;

    setErrorBox(null);
    setWorkflow(null);
    setInterpreted(null);
    setStage('understanding');
    pushRecentCommand(text);

    try {
      const intentRes = await apiRequest<StructuredIntent>('/intent/interpret', {
        method: 'POST',
        body: JSON.stringify({
          command: text,
          previousCommand: contextCommand ?? undefined,
          previousIntent: contextIntent ?? undefined,
        }),
      });

      setInterpreted(intentRes);

      if (intentRes.requiresClarification) {
        setStage('clarification');
        return;
      }

      setConversationContext(text, intentRes);
      setStage('planning');

      const planned = await apiRequest<Workflow>('/workflows/plan', {
        method: 'POST',
        body: JSON.stringify({ command: text, intent: intentRes }),
      });

      setWorkflow(planned);
      setStage('permission_checking');

      const idempotencyKey = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const executed = await apiRequest<Workflow>('/workflows/execute', {
        method: 'POST',
        idempotencyKey,
        body: JSON.stringify({
          workflowId: planned.workflowId,
          approved: false,
        }),
      });

      setWorkflow(executed);
      updateStageFromWorkflow(executed);
      refreshCaches();
    } catch (err) {
      setStage('failed');
      if (err instanceof ApiClientError) {
        setErrorBox({
          code: err.code,
          message: err.message,
          suggestion: err.suggestion,
        });
      } else {
        setErrorBox({
          code: 'EXECUTION_ERROR',
          message: err instanceof Error ? err.message : 'Command execution failed.',
        });
      }
    }
  };

  const updateStageFromWorkflow = (wf: Workflow) => {
    if (wf.status === 'awaiting_approval') {
      setStage('awaiting_approval');
    } else if (wf.status === 'completed') {
      setStage('completed');
    } else if (wf.status === 'failed') {
      setStage('failed');
      setErrorBox({
        code: wf.steps.find((s) => s.status === 'failed')?.error?.code ?? 'WORKFLOW_FAILED',
        message: wf.errorSummary ?? 'Workflow execution failed.',
        suggestion: wf.steps.find((s) => s.status === 'failed')?.error?.suggestion,
      });
    } else if (wf.status === 'running') {
      setStage('executing');
    }
  };

  const refreshCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['workflows'] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleApprove = async () => {
    if (!workflow) return;
    setErrorBox(null);
    setStage('executing');
    try {
      const executed = await apiRequest<Workflow>(`/workflows/${workflow.workflowId}/approve`, {
        method: 'POST',
      });
      setStage('verifying');
      setWorkflow(executed);
      updateStageFromWorkflow(executed);
      refreshCaches();
      if (executed.status === 'completed') {
        addToast({
          variant: 'success',
          title: 'Mutation executed & verified',
          description: executed.verificationSummary,
        });
      }
    } catch (err) {
      setStage('failed');
      setErrorBox({
        code: err instanceof ApiClientError ? err.code : 'APPROVAL_FAILED',
        message: err instanceof Error ? err.message : 'Approval execution failed.',
      });
    }
  };

  const handleCancel = async () => {
    if (!workflow) return;
    const cancelled = await apiRequest<Workflow>(`/workflows/${workflow.workflowId}/cancel`, {
      method: 'POST',
    });
    setWorkflow(cancelled);
    setStage('idle');
    addToast({ variant: 'info', title: 'Workflow cancelled' });
  };

  const handleRetry = async () => {
    if (!workflow) return;
    setErrorBox(null);
    setStage('executing');
    try {
      const retried = await apiRequest<Workflow>(`/workflows/${workflow.workflowId}/retry`, {
        method: 'POST',
      });
      setWorkflow(retried);
      updateStageFromWorkflow(retried);
      refreshCaches();
    } catch (err) {
      setStage('failed');
      setErrorBox({
        code: err instanceof ApiClientError ? err.code : 'RETRY_FAILED',
        message: err instanceof Error ? err.message : 'Retry failed.',
      });
    }
  };

  const exportStep = workflow?.steps.find(
    (s) => s.actionId === 'report.export_csv' && s.status === 'completed'
  );
  const generatedReportStep = workflow?.steps.find(
    (s) => s.actionId === 'report.generate' && s.status === 'completed'
  );
  const downloadableReportId =
    (exportStep?.result as { reportId?: string } | undefined)?.reportId ||
    (generatedReportStep?.result as { reportId?: string } | undefined)?.reportId;

  const isBusy = stage === 'understanding' || stage === 'planning' || stage === 'permission_checking' || stage === 'executing' || stage === 'verifying';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Command className="h-5 w-5 text-blue-400" />
            AI Intent Command Center
          </h1>
          <p className="text-xs text-slate-400">
            Natural-language goal interpreter → Action Registry validator → DAG Workflow Orchestrator → State Verifier
          </p>
        </div>

        <div className="flex items-center gap-2">
          {contextCommand && (
            <button
              onClick={() => setConversationContext(null, null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-950/30 px-2.5 py-1 text-[11px] text-blue-300 hover:bg-blue-900/40 cursor-pointer"
              title="Clear follow-up context"
            >
              <span>Context active: &ldquo;{contextCommand.slice(0, 28)}...&rdquo;</span>
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          {user && <Badge variant="violet">Active Role: {user.role}</Badge>}
        </div>
      </div>

      {/* Main Input Card */}
      <Card className="border-blue-500/25 bg-gradient-to-b from-[#0E1528] to-[#0A0F1D]">
        <CardContent className="p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand();
            }}
          >
            <label className="mb-2 block text-xs font-medium text-slate-300">
              Describe what you want to achieve
            </label>
            <textarea
              rows={3}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void runCommand();
                }
              }}
              placeholder='e.g. "Find failed payments from last week, identify the most common failure reason, and export the results as CSV."'
              className="w-full rounded-xl border border-slate-700/90 bg-[#060911] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleVoiceInput}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5 text-rose-400" />
                      Listening...
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 text-blue-400" />
                      Voice Input
                    </>
                  )}
                </Button>
                <span className="hidden sm:inline text-[11px] text-slate-500">
                  Tip: Press Ctrl/Cmd + Enter to execute • Follow-ups like &ldquo;Only from yesterday&rdquo; preserve context
                </span>
              </div>

              <Button type="submit" loading={isBusy} disabled={!command.trim()}>
                <Send className="h-3.5 w-3.5" />
                Interpret &amp; Execute
              </Button>
            </div>
          </form>

          {/* 5 Official Hackathon Demos */}
          <div className="mt-5 border-t border-slate-800/80 pt-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Hackathon Live Demonstrations
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {DEMO_SCENARIOS.map((demo) => (
                <button
                  key={demo.badge}
                  type="button"
                  onClick={() => {
                    setCommand(demo.command);
                    void runCommand(demo.command);
                  }}
                  className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5 text-left transition-colors hover:border-blue-500/50 hover:bg-[#0D1426] cursor-pointer"
                >
                  <div className="text-[10px] font-semibold text-blue-400">{demo.badge}</div>
                  <div className="mt-1 line-clamp-2 text-xs text-slate-200">{demo.command}</div>
                </button>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => {
                    setCommand(prompt);
                    void runCommand(prompt);
                  }}
                  className="rounded-md border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-[11px] text-slate-300 hover:border-violet-500/40 hover:text-white cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Real Backend State Progress Bar */}
      {stage !== 'idle' && (
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {PIPELINE_STAGES.map((s, idx) => {
                const stageIndex = PIPELINE_STAGES.findIndex((p) => p.key === stage);
                const isDone =
                  stage === 'completed' ||
                  (stageIndex > idx && stage !== 'clarification');
                const isCurrent = s.key === stage;
                const isError = stage === 'failed' && idx === stageIndex;

                return (
                  <div key={s.key} className="flex items-center gap-2">
                    <div
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium',
                        isDone
                          ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                          : isCurrent
                            ? 'border-blue-500/70 bg-blue-950/40 text-blue-200'
                            : isError
                              ? 'border-rose-500/60 bg-rose-950/30 text-rose-300'
                              : 'border-slate-800 bg-slate-900/50 text-slate-500'
                      )}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : isCurrent && isBusy ? (
                        <Clock className="h-3.5 w-3.5 animate-spin text-blue-400" />
                      ) : null}
                      <span>{s.label}</span>
                    </div>
                  </div>
                );
              })}
              {stage === 'failed' && <Badge variant="danger">Execution Failed</Badge>}
              {stage === 'clarification' && <Badge variant="warning">Clarification Needed</Badge>}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Clarification Interface */}
      {stage === 'clarification' && interpreted && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-amber-500/40 bg-amber-950/10">
            <CardHeader>
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-amber-400" />
                <CardTitle className="text-amber-200">Clarification Required</CardTitle>
              </div>
              <Badge variant="warning">Confidence {Math.round(interpreted.confidence * 100)}%</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-100">{interpreted.clarificationQuestion}</p>
              <div className="flex flex-wrap gap-2">
                {(interpreted.clarificationOptions ?? []).map((opt) => (
                  <Button
                    key={opt}
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCommand(opt);
                      void runCommand(opt);
                    }}
                  >
                    {opt}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Awaiting Approval Banner */}
      {workflow && workflow.status === 'awaiting_approval' && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-amber-500/50 bg-amber-950/15">
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <h3 className="text-sm font-semibold text-amber-200">
                    Explicit Confirmation Required for Database Mutation
                  </h3>
                  <p className="mt-1 text-xs text-slate-300">
                    This workflow contains write actions (
                    <span className="font-mono text-amber-300">
                      {workflow.steps
                        .filter((s) => s.requiresConfirmation)
                        .map((s) => s.actionId)
                        .join(', ')}
                    </span>
                    ). Permissions passed for role <strong>{user?.role}</strong>. Confirm to persist
                    changes and verify resulting DB state.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="outline" size="sm" onClick={handleCancel}>
                  Cancel
                </Button>
                <Button variant="success" size="sm" onClick={handleApprove}>
                  <Play className="h-3.5 w-3.5" />
                  Approve &amp; Execute
                </Button>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Error Recovery Interface */}
      {errorBox && (
        <Card className="border-rose-500/40 bg-rose-950/15">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-rose-200">{errorBox.message}</span>
                  <Badge variant="danger">{errorBox.code}</Badge>
                </div>
                {errorBox.suggestion && (
                  <p className="mt-1 text-xs text-slate-300">
                    <strong>Recovery Suggestion:</strong> {errorBox.suggestion}
                  </p>
                )}
              </div>
            </div>
            {workflow && errorBox.code !== 'FORBIDDEN' && (
              <Button variant="secondary" size="sm" onClick={handleRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                Safe Retry
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Interpreted Intent + Workflow DAG + Execution Results */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {interpreted && !interpreted.requiresClarification && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-violet-400" />
                  <CardTitle>Structured Intent &amp; Workflow Plan</CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="violet">{interpreted.provider}</Badge>
                  <Badge variant="blue">
                    {Math.round(interpreted.confidence * 100)}% confidence
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3">
                    <div className="text-[11px] text-slate-400">Classified Intent</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-blue-300">
                      {interpreted.intent}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3">
                    <div className="text-[11px] text-slate-400">Extracted Entities</div>
                    <div className="mt-1 font-mono text-[11px] text-slate-200 break-all">
                      {JSON.stringify(interpreted.entities)}
                    </div>
                  </div>
                </div>

                {workflow && (
                  <>
                    <WorkflowGraph steps={workflow.steps} />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        Workflow <strong className="font-mono text-slate-200">{workflow.workflowId}</strong> •{' '}
                        {workflow.steps.length} steps • {formatDuration(workflow.durationMs)}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/workflows/${workflow.workflowId}`)}
                      >
                        Inspect full audit trace <ExternalLink className="h-3 w-3" />
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {/* Execution Result & Verification Panel */}
          {workflow && (workflow.status === 'completed' || workflow.steps.some((s) => s.status === 'completed')) && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <CardTitle>Execution Results &amp; State Verification</CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  {downloadableReportId && (
                    <Button
                      variant="success"
                      size="sm"
                      onClick={async () => {
                        const file = await downloadReportCsv(downloadableReportId);
                        addToast({ variant: 'success', title: `Downloaded ${file}` });
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download CSV
                    </Button>
                  )}
                  <Badge variant={workflow.verificationStatus === 'verified' ? 'success' : 'warning'}>
                    Verification: {workflow.verificationStatus}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {workflow.verificationSummary && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3.5 text-xs text-emerald-200">
                    <strong>Verified State:</strong> {workflow.verificationSummary}
                  </div>
                )}

                {workflow.steps.map((step) => (
                  <div
                    key={step.stepId}
                    className="rounded-xl border border-slate-800/90 bg-[#080C17] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-blue-400">{step.actionId}</span>
                        <span className="text-xs font-semibold text-slate-100">{step.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {step.verification && (
                          <Badge
                            variant={step.verification.status === 'verified' ? 'success' : 'danger'}
                          >
                            {step.verification.status}
                          </Badge>
                        )}
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatDuration(step.durationMs)}
                        </span>
                      </div>
                    </div>

                    {step.verification?.summary && (
                      <p className="mt-1.5 text-xs text-slate-400">{step.verification.summary}</p>
                    )}

                    {step.error && (
                      <div className="mt-2 flex items-center gap-2 text-xs text-rose-300">
                        <AlertCircle className="h-3.5 w-3.5" />
                        <span>{step.error.message}</span>
                      </div>
                    )}

                    {step.result !== undefined && step.status === 'completed' && (
                      <StepResultRenderer actionId={step.actionId} result={step.result} />
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Recent Commands */}
        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Recently Executed Commands</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {recentCommands.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Run any command above to build your command history.
                </p>
              ) : (
                recentCommands.map((cmd, i) => (
                  <button
                    key={`${cmd}-${i}`}
                    onClick={() => {
                      setCommand(cmd);
                      void runCommand(cmd);
                    }}
                    className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-left text-xs text-slate-300 hover:border-blue-500/40 hover:text-white cursor-pointer"
                  >
                    {cmd}
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Architecture Guardrails</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs text-slate-400">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>AI only emits registered Action IDs validated by Zod schemas.</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                <span>Backend RBAC independently authorizes every workflow step.</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                <span>Mutations require approval, idempotency protection, and DB re-fetch verification.</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function StepResultRenderer({ actionId, result }: { actionId: string; result: unknown }) {
  if (!result || typeof result !== 'object') return null;

  if (actionId === 'product.compare') {
    const data = result as {
      products: Array<{
        productId: string;
        name: string;
        price: number;
        stock: number;
        rating: number;
        revenue: number;
      }>;
    };
    return (
      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900/80 text-slate-400">
            <tr>
              <th className="p-2">Product</th>
              <th className="p-2 text-right">Price</th>
              <th className="p-2 text-right">Stock</th>
              <th className="p-2 text-right">Rating</th>
              <th className="p-2 text-right">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data.products?.map((p) => (
              <tr key={p.productId}>
                <td className="p-2 font-medium text-slate-200">
                  {p.productId} — {p.name}
                </td>
                <td className="p-2 text-right font-mono">{formatCurrency(p.price)}</td>
                <td className="p-2 text-right font-mono">{p.stock}</td>
                <td className="p-2 text-right font-mono text-amber-300">{p.rating}</td>
                <td className="p-2 text-right font-mono text-emerald-400">
                  {formatCurrency(p.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (actionId === 'transaction.analyze_failures') {
    const data = result as {
      mostCommonFailureReason: string;
      totalFailedTransactions: number;
      breakdown: Array<{ failureReason: string; count: number; percentage: number; totalAmount: number }>;
    };
    return (
      <div className="mt-3 space-y-2">
        <div className="text-xs font-medium text-rose-300">
          Most Common Failure: {data.mostCommonFailureReason}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.breakdown?.map((b) => (
            <div key={b.failureReason} className="rounded-lg border border-slate-800 bg-[#060911] p-2.5 text-xs">
              <div className="font-medium text-slate-200">{b.failureReason}</div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>
                  {b.count} failures ({b.percentage}%)
                </span>
                <span className="font-mono text-rose-300">{formatCurrency(b.totalAmount)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (actionId === 'report.export_csv') {
    const data = result as { filename: string; rowCount: number; csvPreview: string };
    return (
      <div className="mt-3 space-y-2">
        <div className="text-xs text-slate-300">
          Export file: <code className="text-blue-300">{data.filename}</code> ({data.rowCount} rows)
        </div>
        <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#05080F] p-2.5 font-mono text-[11px] text-slate-300">
          {data.csvPreview}
        </pre>
      </div>
    );
  }

  return (
    <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-[#05080F] p-2.5 font-mono text-[11px] text-slate-300">
      {JSON.stringify(result, null, 2)}
    </pre>
  );
}
