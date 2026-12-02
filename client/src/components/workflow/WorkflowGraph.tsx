import { useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  CheckCircle2,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  XCircle,
} from 'lucide-react';
import type { StepStatus, WorkflowStep } from '@/types';
import { cn, formatDuration } from '@/lib/utils';

const statusConfig: Record<
  StepStatus,
  { border: string; bg: string; badge: string; label: string }
> = {
  pending: {
    border: 'border-slate-700',
    bg: 'bg-[#0C1222]',
    badge: 'text-slate-400',
    label: 'Pending',
  },
  validating: {
    border: 'border-blue-500/70',
    bg: 'bg-blue-950/30',
    badge: 'text-blue-300',
    label: 'Validating',
  },
  awaiting_approval: {
    border: 'border-amber-500/80',
    bg: 'bg-amber-950/30',
    badge: 'text-amber-300',
    label: 'Awaiting Approval',
  },
  running: {
    border: 'border-violet-500',
    bg: 'bg-violet-950/35',
    badge: 'text-violet-300',
    label: 'Executing',
  },
  completed: {
    border: 'border-emerald-500/70',
    bg: 'bg-emerald-950/25',
    badge: 'text-emerald-300',
    label: 'Verified',
  },
  failed: {
    border: 'border-rose-500/80',
    bg: 'bg-rose-950/30',
    badge: 'text-rose-300',
    label: 'Failed',
  },
  skipped: {
    border: 'border-slate-700/70',
    bg: 'bg-slate-900/60 opacity-75',
    badge: 'text-slate-400',
    label: 'Skipped',
  },
  cancelled: {
    border: 'border-slate-700',
    bg: 'bg-slate-900/60 opacity-75',
    badge: 'text-slate-400',
    label: 'Cancelled',
  },
};

function StepNode({ data }: NodeProps) {
  const step = data.step as WorkflowStep;
  const cfg = statusConfig[step.status] ?? statusConfig.pending;

  const StatusIcon = () => {
    switch (step.status) {
      case 'completed':
        return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
      case 'failed':
        return <XCircle className="h-4 w-4 text-rose-400" />;
      case 'running':
      case 'validating':
        return <Loader2 className="h-4 w-4 animate-spin text-violet-400" />;
      case 'awaiting_approval':
        return <ShieldAlert className="h-4 w-4 text-amber-400" />;
      case 'skipped':
        return <SkipForward className="h-4 w-4 text-slate-400" />;
      default:
        return <Clock className="h-4 w-4 text-slate-400" />;
    }
  };

  return (
    <div
      className={cn(
        'w-64 rounded-xl border px-3.5 py-3 shadow-lg transition-all',
        cfg.border,
        cfg.bg
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-blue-500 !border-slate-900" />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium text-blue-400">{step.actionId}</span>
        <div className="flex items-center gap-1">
          {step.verification?.status === 'verified' && (
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <StatusIcon />
        </div>
      </div>
      <div className="mt-1.5 text-xs font-semibold text-slate-100 line-clamp-1">{step.title}</div>
      <div className="mt-2 flex items-center justify-between text-[11px]">
        <span className={cn('font-medium', cfg.badge)}>{cfg.label}</span>
        <span className="font-mono text-slate-500">{formatDuration(step.durationMs)}</span>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-violet-500 !border-slate-900" />
    </div>
  );
}

const nodeTypes = { workflowStep: StepNode };

export function WorkflowGraph({ steps }: { steps: WorkflowStep[] }) {
  const { nodes, edges } = useMemo(() => {
    // Compute topological depth for clean horizontal DAG layout
    const depthMap = new Map<string, number>();
    const laneCount = new Map<number, number>();

    for (const step of steps) {
      const depDepths = (step.dependencies ?? []).map((d) => depthMap.get(d) ?? 0);
      const depth = depDepths.length > 0 ? Math.max(...depDepths) + 1 : 0;
      depthMap.set(step.stepId, depth);
    }

    const builtNodes: Node[] = steps.map((step) => {
      const depth = depthMap.get(step.stepId) ?? 0;
      const lane = laneCount.get(depth) ?? 0;
      laneCount.set(depth, lane + 1);

      return {
        id: step.stepId,
        type: 'workflowStep',
        position: { x: depth * 310 + 30, y: lane * 130 + 30 },
        data: { step },
      };
    });

    const builtEdges: Edge[] = [];
    for (const step of steps) {
      for (const dep of step.dependencies ?? []) {
        builtEdges.push({
          id: `${dep}->${step.stepId}`,
          source: dep,
          target: step.stepId,
          animated: step.status === 'running' || step.status === 'validating',
          style: {
            stroke:
              step.status === 'completed'
                ? '#10b981'
                : step.status === 'failed'
                  ? '#f43f5e'
                  : '#3b82f6',
            strokeWidth: 2,
          },
        });
      }
    }

    return { nodes: builtNodes, edges: builtEdges };
  }, [steps]);

  if (steps.length === 0) return null;

  return (
    <div className="h-[280px] w-full overflow-hidden rounded-xl border border-slate-800 bg-[#060911]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1e293b" gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
