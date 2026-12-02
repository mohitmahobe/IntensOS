# IntentOS REST API Reference

Base URL: `/api` (all protected routes require `Authorization: Bearer <token>` or HttpOnly cookie `intentos_token`).

## Health
- `GET /api/health` — Returns service status, MongoDB connection mode (`external` or `memory-server`), and AI provider configuration.

## Authentication
- `POST /api/auth/register` — Register a new user (assigned `VIEWER` role).
- `POST /api/auth/login` — Authenticate with email/password, returns JWT + user profile + permissions.
- `POST /api/auth/logout` — Clears auth cookie.
- `GET /api/auth/me` — Returns authenticated user and workspace metadata.
- `GET /api/auth/demo-accounts` — Lists seeded demo accounts when `NODE_ENV !== 'production'`.

## Products (`/api/products`)
- `GET /api/products` — Paginated product catalog (`search`, `category`, `status`, `maxStock`, `sortBy`, `sortOrder`).
- `GET /api/products/compare` — Compare products by `ids` or top `limit` sorted by `rating`, `revenue`, `price`, or `stock`.
- `GET /api/products/:id` — Fetch single product by `productId` (e.g. `P-101`).
- `POST /api/products` — Create product (`product:write`, idempotent).
- `PATCH /api/products/:id` — Update inventory/price/status (`product:write`, idempotent, audited, post-write verified).

## Transactions (`/api/transactions`)
- `GET /api/transactions` — Paginated transactions (`status`, `search`, `dateRange`, `startDate`, `endDate`, `paymentMethod`).
- `GET /api/transactions/failed` — Failed transactions and grouped failure-reason breakdown.
- `GET /api/transactions/:id` — Fetch single transaction (e.g. `TXN-1004`).
- `POST /api/transactions/:id/retry` — Execute simulated payment retry (`transaction:retry`, idempotent, verified).
- `PATCH /api/transactions/:id/status` — Update transaction status (`transaction:write`, idempotent, verified).

## Intent & Workflows
- `POST /api/intent/interpret` — Convert natural language command (+ optional follow-up context) into validated `StructuredIntent`.
- `GET /api/workflows/actions` — Inspect all actions registered in `ACTION_REGISTRY`.
- `POST /api/workflows/plan` — Create a persisted `Workflow` from a validated intent.
- `POST /api/workflows/execute` — Execute a planned workflow or plan+execute atomically (supports `Idempotency-Key`).
- `GET /api/workflows` — List workspace workflows.
- `GET /api/workflows/:id` — Inspect workflow steps, verification results, and linked audit logs.
- `POST /api/workflows/:id/approve` — Confirm and execute `awaiting_approval` write steps.
- `POST /api/workflows/:id/retry` — Safely retry only failed/skipped steps while preserving completed steps.
- `POST /api/workflows/:id/cancel` — Cancel pending or awaiting workflow steps.

## Reports & Analytics (`/api/reports`)
- `GET /api/reports/analytics` — Real MongoDB aggregations for KPIs, monthly revenue series, failure breakdown, and top products.
- `GET /api/reports/compare-months` — Compare `monthA` vs `monthB` revenue & delta.
- `GET /api/reports` — List generated reports.
- `POST /api/reports/generate` — Generate and persist a report (`report:generate`).
- `GET /api/reports/:id` — Fetch report summary and rows.
- `GET /api/reports/:id/export` — Download report as RFC-4180 CSV (`report:export`).

## Audit Logs, Team & Workspace
- `GET /api/audit-logs` — Filter append-only audit logs (`workflowId`, `actionId`, `permissionDecision`).
- `GET /api/audit-logs/:id` — Fetch a single audit entry.
- `GET /api/users` — List workspace members and RBAC permission matrix.
- `PATCH /api/users/:id/role` — Update member role (`ADMIN` only).
- `GET /api/workspace` & `PATCH /api/workspace/settings` — Read/update workspace policies.
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`.
