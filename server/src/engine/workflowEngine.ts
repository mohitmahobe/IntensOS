import crypto from 'node:crypto';
import type { AuthUser } from '../middleware/auth.js';
import {
  Workflow,
  WorkflowExecution,
  type IWorkflow,
  type IWorkflowStep,
  type VerificationStatus,
} from '../models/index.js';
import { emitWorkspaceEvent } from '../realtime/socket.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { hasPermission } from '../utils/rbac.js';
import { getRegisteredAction, validateActionParameters } from './actionRegistry.js';
import type { StructuredIntent } from './intentSchema.js';

function createWorkflowId(): string {
  return `WF-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
}

function createExecutionId(): string {
  return `EXEC-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, actionId: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        new AppError({
          message: `Action '${actionId}' timed out after ${timeoutMs}ms.`,
          statusCode: 504,
          code: 'ACTION_TIMEOUT',
          recoverable: true,
          suggestion: 'Retry the workflow step or narrow the query date range.',
        })
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function planWorkflow(
  user: AuthUser,
  interpretedIntent: StructuredIntent,
  originalCommand: string,
  idempotencyKey?: string
): Promise<IWorkflow> {
  if (interpretedIntent.requiresClarification || interpretedIntent.actions.length === 0) {
    throw new ValidationError(
      interpretedIntent.clarificationQuestion ?? 'Clarification is required before planning a workflow.',
      { clarificationOptions: interpretedIntent.clarificationOptions }
    );
  }

  const steps: IWorkflowStep[] = interpretedIntent.actions.map((planned, idx) => {
    const def = getRegisteredAction(planned.actionId);
    if (!def) {
      throw new ValidationError(`Action '${planned.actionId}' is not registered.`);
    }
    const validatedParams = validateActionParameters(planned.actionId, planned.parameters ?? {});
    const deps = (planned.dependsOn ?? [])
      .filter((d) => d >= 0 && d < idx)
      .map((d) => `step-${d + 1}`);

    return {
      stepId: `step-${idx + 1}`,
      actionId: def.actionId,
      title: planned.title || def.title,
      description: planned.description || def.description,
      parameters: validatedParams,
      dependencies: deps,
      status: 'pending',
      isWrite: def.mode === 'write',
      requiresConfirmation: def.requiresConfirmation,
    };
  });

  const needsApproval = steps.some((s) => s.requiresConfirmation);
  const workflow = await Workflow.create({
    workflowId: createWorkflowId(),
    userId: user.userId,
    userName: user.name,
    userRole: user.role,
    workspaceId: user.workspaceId,
    originalCommand,
    interpretedIntent: {
      intent: interpretedIntent.intent,
      confidence: interpretedIntent.confidence,
      provider: interpretedIntent.provider,
      entities: interpretedIntent.entities,
      reasoning: interpretedIntent.reasoning,
    },
    steps,
    status: needsApproval ? 'awaiting_approval' : 'planned',
    verificationStatus: 'pending',
    idempotencyKey,
  });

  emitWorkspaceEvent(user.workspaceId, 'workflow:planned', workflow.toObject());
  return workflow;
}

export async function executeWorkflow(
  workflowId: string,
  user: AuthUser,
  options: { approved?: boolean; retryOnlyFailed?: boolean } = {}
): Promise<IWorkflow> {
  const workflow = await Workflow.findOne({ workflowId, workspaceId: user.workspaceId });
  if (!workflow) {
    throw new NotFoundError('Workflow', workflowId);
  }

  if (workflow.status === 'cancelled') {
    throw new ValidationError(`Workflow '${workflowId}' has been cancelled.`);
  }

  const startMs = Date.now();
  workflow.startedAt = workflow.startedAt ?? new Date();
  workflow.status = 'running';
  await workflow.save();

  emitWorkspaceEvent(user.workspaceId, 'workflow:updated', workflow.toObject());

  const execution = await WorkflowExecution.create({
    executionId: createExecutionId(),
    workflowId: workflow.workflowId,
    userId: user.userId,
    workspaceId: user.workspaceId,
    attemptNumber: (workflow.retryCount ?? 0) + 1,
    status: 'running',
    startedAt: new Date(),
  });

  // Step 1: Validate every action in registry + check RBAC permissions upfront
  let permissionBlocked = false;
  let blockedReason = '';

  for (const step of workflow.steps) {
    if (options.retryOnlyFailed && step.status === 'completed') {
      continue;
    }

    step.status = 'validating';
    const def = getRegisteredAction(step.actionId);
    if (!def) {
      step.status = 'failed';
      step.error = {
        code: 'ACTION_REGISTRY_ERROR',
        message: `Unregistered action '${step.actionId}' rejected.`,
        recoverable: false,
      };
      permissionBlocked = true;
      blockedReason = step.error.message;
      continue;
    }

    if (!hasPermission(user.role, def.requiredPermission)) {
      permissionBlocked = true;
      blockedReason = `Role '${user.role}' is not permitted to execute '${def.actionId}' (requires '${def.requiredPermission}').`;
      step.status = 'failed';
      step.error = {
        code: 'FORBIDDEN',
        message: blockedReason,
        suggestion: 'Switch to a MANAGER or ADMIN account, or request approval from an administrator.',
        recoverable: false,
      };

      await recordAuditLog({
        actorId: user.userId,
        actorName: user.name,
        actorRole: user.role,
        workspaceId: user.workspaceId,
        actionId: def.actionId,
        resourceType: def.resourceType,
        permissionDecision: 'DENIED',
        reason: blockedReason,
        workflowId: workflow.workflowId,
        stepId: step.stepId,
      });
    }
  }

  if (permissionBlocked) {
    for (const step of workflow.steps) {
      if (step.status === 'validating' || step.status === 'pending') {
        step.status = 'skipped';
      }
    }
    workflow.status = 'failed';
    workflow.verificationStatus = 'not_applicable';
    workflow.errorSummary = blockedReason;
    workflow.completedAt = new Date();
    workflow.durationMs = Date.now() - startMs;
    await workflow.save();

    execution.status = 'failed';
    execution.error = blockedReason;
    execution.completedAt = new Date();
    execution.durationMs = workflow.durationMs;
    execution.stepSnapshots = workflow.steps.map((s) => ({
      stepId: s.stepId,
      actionId: s.actionId,
      status: s.status,
      errorMessage: s.error?.message,
    }));
    await execution.save();

    await createNotification({
      workspaceId: user.workspaceId,
      userId: user.userId,
      title: 'Permission Denied by RBAC Engine',
      message: blockedReason,
      severity: 'error',
      category: 'permission',
      link: `/workflows/${workflow.workflowId}`,
    });

    emitWorkspaceEvent(user.workspaceId, 'workflow:failed', workflow.toObject());
    return workflow;
  }

  // Step 2: Check confirmation requirement for sensitive write steps
  const needsApproval = workflow.steps.some(
    (s) => s.requiresConfirmation && s.status !== 'completed'
  );
  if (needsApproval && !options.approved) {
    for (const step of workflow.steps) {
      if (step.status === 'validating') {
        step.status = step.requiresConfirmation ? 'awaiting_approval' : 'pending';
      }
    }
    workflow.status = 'awaiting_approval';
    await workflow.save();

    execution.status = 'awaiting_approval';
    await execution.save();

    emitWorkspaceEvent(user.workspaceId, 'workflow:awaiting_approval', workflow.toObject());
    return workflow;
  }

  // Reset pending/failed/skipped steps before DAG execution
  for (const step of workflow.steps) {
    if (options.retryOnlyFailed && step.status === 'completed') {
      continue;
    }
    step.status = 'pending';
    step.error = undefined;
  }

  const resultsByStep: Record<string, unknown> = {};
  for (const step of workflow.steps) {
    if (step.status === 'completed' && step.result !== undefined) {
      resultsByStep[step.stepId] = step.result;
    }
  }

  // Step 3: Topological wave execution (independent read-only steps run concurrently!)
  while (true) {
    const remaining = workflow.steps.filter(
      (s) => s.status === 'pending' || s.status === 'validating'
    );
    if (remaining.length === 0) break;

    // Skip any step whose dependency failed or was skipped
    let skippedAny = false;
    for (const step of remaining) {
      const depsFailed = step.dependencies.some((depId) => {
        const dep = workflow.steps.find((s) => s.stepId === depId);
        return dep && (dep.status === 'failed' || dep.status === 'skipped' || dep.status === 'cancelled');
      });
      if (depsFailed) {
        step.status = 'skipped';
        step.error = {
          code: 'PREREQUISITE_FAILED',
          message: 'Skipped because a prerequisite step did not complete successfully.',
          recoverable: true,
        };
        skippedAny = true;
      }
    }
    if (skippedAny) {
      await workflow.save();
      emitWorkspaceEvent(user.workspaceId, 'workflow:updated', workflow.toObject());
      continue;
    }

    const readySteps = remaining.filter((step) =>
      step.dependencies.every((depId) => {
        const dep = workflow.steps.find((s) => s.stepId === depId);
        return dep?.status === 'completed';
      })
    );

    if (readySteps.length === 0) {
      break;
    }

    // Execute ready read-only steps concurrently; serialize write steps for safety
    const batch = readySteps.every((s) => !s.isWrite) ? readySteps : [readySteps[0]];

    for (const step of batch) {
      step.status = 'running';
      step.startedAt = new Date();
    }
    await workflow.save();
    emitWorkspaceEvent(user.workspaceId, 'workflow:updated', workflow.toObject());

    await Promise.all(
      batch.map(async (step) => {
        const def = getRegisteredAction(step.actionId)!;
        const stepStart = Date.now();
        try {
          const validatedParams = validateActionParameters(step.actionId, step.parameters ?? {});
          const ctx = {
            workspaceId: user.workspaceId,
            userId: user.userId,
            userName: user.name,
            workflowId: workflow.workflowId,
            stepId: step.stepId,
          };

          const output = await withTimeout(
            def.execute(ctx, validatedParams, resultsByStep),
            def.timeoutMs,
            def.actionId
          );

          const verification = await def.verify(ctx, validatedParams, output);

          step.status = verification.status === 'verified' ? 'completed' : 'failed';
          step.completedAt = new Date();
          step.durationMs = Date.now() - stepStart;
          step.result = output.data;
          step.verification = verification;
          resultsByStep[step.stepId] = output.data;

          await recordAuditLog({
            actorId: user.userId,
            actorName: user.name,
            actorRole: user.role,
            workspaceId: user.workspaceId,
            actionId: def.actionId,
            resourceType: output.resourceType,
            resourceId: output.resourceId,
            previousState: output.previousState ?? null,
            newState: output.newState ?? null,
            permissionDecision: 'ALLOWED',
            reason: `Role ${user.role} authorized (${def.requiredPermission})`,
            workflowId: workflow.workflowId,
            stepId: step.stepId,
            verificationStatus: verification.status,
            metadata: { summary: output.summary, durationMs: step.durationMs },
          });
        } catch (err) {
          const appErr =
            err instanceof AppError
              ? err
              : new AppError({
                  message: err instanceof Error ? err.message : 'Step execution failed.',
                  statusCode: 500,
                  code: 'STEP_EXECUTION_ERROR',
                  recoverable: true,
                });

          step.status = 'failed';
          step.completedAt = new Date();
          step.durationMs = Date.now() - stepStart;
          step.error = {
            code: appErr.code,
            message: appErr.message,
            suggestion: appErr.suggestion,
            recoverable: appErr.recoverable,
          };
          step.verification = {
            status: 'failed',
            summary: appErr.message,
            verifiedAt: new Date(),
          };

          await recordAuditLog({
            actorId: user.userId,
            actorName: user.name,
            actorRole: user.role,
            workspaceId: user.workspaceId,
            actionId: def.actionId,
            resourceType: def.resourceType,
            permissionDecision: err instanceof ForbiddenError ? 'DENIED' : 'ALLOWED',
            reason: appErr.message,
            workflowId: workflow.workflowId,
            stepId: step.stepId,
            verificationStatus: 'failed',
          });
        }
      })
    );

    await workflow.save();
    emitWorkspaceEvent(user.workspaceId, 'workflow:updated', workflow.toObject());
  }

  // Step 4: Finalize workflow state & verification rollup
  const failedSteps = workflow.steps.filter((s) => s.status === 'failed');
  const completedSteps = workflow.steps.filter((s) => s.status === 'completed');

  const allVerified =
    failedSteps.length === 0 &&
    completedSteps.length > 0 &&
    completedSteps.every((s) => s.verification?.status === 'verified');

  const overallVerification: VerificationStatus =
    failedSteps.length > 0 ? 'failed' : allVerified ? 'verified' : 'pending';

  workflow.status = failedSteps.length > 0 ? 'failed' : 'completed';
  workflow.verificationStatus = overallVerification;
  workflow.completedAt = new Date();
  workflow.durationMs = Date.now() - startMs;

  if (failedSteps.length > 0) {
    workflow.errorSummary = failedSteps.map((s) => s.error?.message).filter(Boolean).join(' | ');
    workflow.verificationSummary = `Workflow failed at step '${failedSteps[0].title}'. ${completedSteps.length} step(s) completed and preserved for safe retry.`;
  } else {
    const lastCompleted = completedSteps[completedSteps.length - 1];
    workflow.verificationSummary =
      lastCompleted?.verification?.summary ??
      `All ${completedSteps.length} steps executed and verified successfully.`;
  }

  workflow.finalResult = {
    completedSteps: completedSteps.length,
    totalSteps: workflow.steps.length,
    stepResults: workflow.steps.map((s) => ({
      stepId: s.stepId,
      actionId: s.actionId,
      title: s.title,
      status: s.status,
      durationMs: s.durationMs,
      verification: s.verification,
      result: s.result,
      error: s.error,
    })),
  };

  await workflow.save();

  execution.status = workflow.status === 'completed' ? 'completed' : 'failed';
  execution.completedAt = workflow.completedAt;
  execution.durationMs = workflow.durationMs;
  execution.error = workflow.errorSummary;
  execution.stepSnapshots = workflow.steps.map((s) => ({
    stepId: s.stepId,
    actionId: s.actionId,
    status: s.status,
    durationMs: s.durationMs,
    errorMessage: s.error?.message,
    verificationStatus: s.verification?.status,
  }));
  await execution.save();

  await createNotification({
    workspaceId: user.workspaceId,
    userId: user.userId,
    title:
      workflow.status === 'completed'
        ? `Workflow ${workflow.workflowId} Verified`
        : `Workflow ${workflow.workflowId} Failed`,
    message:
      workflow.status === 'completed'
        ? workflow.verificationSummary ?? 'Workflow completed and verified.'
        : workflow.errorSummary ?? 'Workflow encountered a failure.',
    severity: workflow.status === 'completed' ? 'success' : 'error',
    category: workflow.status === 'completed' ? 'verification' : 'workflow',
    link: `/workflows/${workflow.workflowId}`,
  });

  emitWorkspaceEvent(
    user.workspaceId,
    workflow.status === 'completed' ? 'workflow:completed' : 'workflow:failed',
    workflow.toObject()
  );

  return workflow;
}

export async function retryWorkflow(
  workflowId: string,
  user: AuthUser,
  approved = true
): Promise<IWorkflow> {
  const workflow = await Workflow.findOne({ workflowId, workspaceId: user.workspaceId });
  if (!workflow) {
    throw new NotFoundError('Workflow', workflowId);
  }
  workflow.retryCount = (workflow.retryCount ?? 0) + 1;
  await workflow.save();
  return executeWorkflow(workflowId, user, { approved, retryOnlyFailed: true });
}

export async function cancelWorkflow(workflowId: string, user: AuthUser): Promise<IWorkflow> {
  const workflow = await Workflow.findOne({ workflowId, workspaceId: user.workspaceId });
  if (!workflow) {
    throw new NotFoundError('Workflow', workflowId);
  }

  for (const step of workflow.steps) {
    if (step.status === 'pending' || step.status === 'awaiting_approval') {
      step.status = 'cancelled';
    }
  }
  workflow.status = 'cancelled';
  workflow.completedAt = new Date();
  await workflow.save();

  emitWorkspaceEvent(user.workspaceId, 'workflow:updated', workflow.toObject());
  return workflow;
}
