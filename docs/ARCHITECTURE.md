# IntentOS Architecture & Security Model

## 1. AI Orchestration Flow

1. **Natural Language Input**: Operator submits a goal (and optional `previousIntent` / `previousCommand` context) to `POST /api/intent/interpret`.
2. **LLM Provider Abstraction**:
   - When `GEMINI_API_KEY` is configured and `AI_PROVIDER=gemini`, the backend calls Gemini (`responseMimeType: "application/json"`) with a strict catalog of registered `actionId`s.
   - When unavailable or if external inference errors, the deterministic parser interprets the command and extracts dates, IDs, filters, and multi-step actions.
3. **Strict Validation Gate (`validateStructuredIntent`)**:
   - Validates JSON structure against `structuredIntentSchema` (Zod).
   - Verifies every `actionId` exists in `ACTION_REGISTRY`. Any unknown or arbitrary action ID throws `ActionRegistryError` and is rejected before reaching the workflow engine.
   - Validates each step's parameters against its action's Zod `parameterSchema`.

## 2. Workflow Execution Lifecycle

1. **Plan (`POST /api/workflows/plan`)**: Converts `StructuredIntent` into a `Workflow` document with ordered `WorkflowStep` nodes and `dependencies` (`step-1`, `step-2`, ...).
2. **Validate & Authorize (`executeWorkflow`)**:
   - Re-validates every step against `ACTION_REGISTRY` and Zod schemas.
   - Independently checks `hasPermission(user.role, def.requiredPermission)` for every step.
   - Any unauthorized step records a `DENIED` entry in `AuditLog`, marks the step `failed` (`FORBIDDEN`), skips dependent steps, and emits a workspace permission alert.
3. **Confirmation Gate**: Write actions (`requiresConfirmation: true`) pause the workflow at `awaiting_approval` until `POST /api/workflows/:id/approve` is called explicitly.
4. **Topological Wave Execution**:
   - Independent read-only steps whose dependencies are satisfied execute concurrently via `Promise.all` with bounded timeouts (`withTimeout`).
   - Dependent steps receive prior outputs and are automatically marked `skipped` if an upstream prerequisite fails.
5. **Post-Execution State Verification (`verify()`)**:
   - Every write action re-fetches the persisted MongoDB document independently and verifies expected vs actual field values (`VerificationError` on mismatch).
   - Every read action validates returned records against requested filter constraints.
6. **Immutable Audit Logging**:
   - Every `ALLOWED` and `DENIED` step appends an entry to `AuditLog`. Mongoose pre-hooks reject `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, and `findOneAndDelete`.

## 3. Reliability & Security Controls

- **Idempotency**: `Idempotency-Key` header on mutation and workflow execution endpoints prevents duplicate database mutations on double-clicks or network retries.
- **Mass Assignment Protection**: Self-registration (`POST /api/auth/register`) enforces `role: 'VIEWER'` regardless of body input; role changes are restricted to `ADMIN` via `PATCH /api/users/:id/role`.
- **Safe Error Handling**: Centralized `errorHandler` maps `AppError` subclasses to structured `{ code, message, suggestion, recoverable }` payloads without leaking stack traces in production.
