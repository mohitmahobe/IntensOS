# IntentOS — Intent-Based Web Navigation & Workflow Automation Platform

> **Tagline:** *"Stop Navigating. Start Achieving."*  
> **Hackathon Track:** SpectoV National Hackathon 2026 (SNH 26) — Track 2: Web Development (`SNH-WD-05`)

---

## Project Overview

**IntentOS** is an AI-powered, intent-native operating layer built around the **IntentOS Business Command Center**. Instead of forcing operators to understand menus, filters, multi-page forms, and navigation hierarchies, users express business objectives in natural language. IntentOS interprets the goal, validates every requested action against a strict **Central Action Registry**, verifies **Role-Based Access Control (RBAC)** permissions on the backend, constructs and executes an optimized **DAG Workflow**, performs **post-execution database state verification**, and records an **immutable append-only audit trail**.

---

## Problem Statement (`SNH-WD-05`)

Current web applications force users to translate high-level goals into low-level UI navigation paths across pages, tables, filters, and modals. Users think in goals:
- *"Compare the three highest-rated products."*
- *"Find why transaction TXN-1004 failed."*
- *"Find failed payments from last week, identify the most common failure reason, and export the results as CSV."*

**Mandatory Capabilities Demonstrated:**
1. Intent interpretation & structured JSON schema validation (with conversational follow-up context)
2. Executable workflow DAG generation & concurrent read execution
3. Central Action Registry (rejecting unregistered or arbitrary AI actions)
4. Independent backend RBAC permission validation (`ADMIN`, `MANAGER`, `ANALYST`, `VIEWER`)
5. Explicit confirmation gates for sensitive mutations + idempotency key protection
6. Genuine MongoDB API execution across Product, Transaction, and Analytics modules
7. Post-execution state verification (re-fetching mutated records and comparing expected vs actual state)
8. Failure detection, clarification prompts, and safe workflow retry/recovery
9. Append-only auditable action history & real CSV report exports

---

## Key Features

- **AI Intent Command Center**: Natural-language goal input, Web Speech API voice input, 8-stage live execution progress pipeline, interactive React Flow workflow DAG, clarification interface, confirmation approval gate, and CSV export preview.
- **Product & Inventory Management**: Search, filter by category/low-stock, multi-product comparison matrix, and verified stock updates.
- **Payment & Transaction Management**: Search & filter transactions, failure reason aggregation, transaction diagnostics, and simulated payment retry with confirmation & verification.
- **Analytics & Reports**: Real MongoDB aggregation pipelines, Recharts visualizations, October vs November revenue comparison, and RFC-4180 CSV downloads.
- **Execution History & Immutable Audit Trail**: Chronological step timelines, `ALLOWED`/`DENIED` RBAC decisions, and before/after state diffs protected by Mongoose pre-hooks.
- **Real-Time Socket.IO Updates**: Live workflow state transitions and notification alerts scoped to the user's workspace.

---

## System Architecture

```mermaid
flowchart LR
    U[User / Browser UI] -->|Natural Language Goal| API[Express REST API + JWT/RBAC]
    API -->|Backend Only| INT[Intent Interpreter: Gemini API or Deterministic Parser]
    INT -->|Zod Validation| REG[Central Action Registry]
    REG -->|DAG Plan| ENG[Workflow Orchestration Engine]
    ENG -->|Permission Check| RBAC[RBAC Policy Engine]
    RBAC -->|DENIED| AUD[(Append-Only AuditLogs)]
    RBAC -->|ALLOWED| SVC[Business Services: Products / Transactions / Reports]
    SVC -->|Read / Write| DB[(MongoDB)]
    ENG -->|Post-Write Re-Fetch| VER[State Verifier]
    VER -->|Verified / Discrepancy| AUD
    ENG -->|Live Events| WS[Socket.IO Workspace Room]
    WS --> U
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for deep technical details.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, React Router, TanStack Query, Zustand, React Hook Form, Zod, Recharts, Framer Motion, React Flow (`@xyflow/react`), Socket.IO Client
- **Backend**: Node.js, Express.js, TypeScript, Mongoose, MongoDB (Atlas/local + automatic `mongodb-memory-server` fallback), JWT (`jsonwebtoken`), `bcryptjs`, Zod, Helmet, CORS, Express Rate Limit, Socket.IO
- **Testing**: Vitest, Supertest, React Testing Library, Playwright

---

## Project Folder Structure

```text
spectov/
├── client/                  # React 19 + TypeScript + Vite frontend
│   ├── src/
│   │   ├── components/      # UI primitives, AppShell layout, React Flow WorkflowGraph
│   │   ├── lib/             # API client, Socket.IO client, formatting utilities
│   │   ├── pages/           # All 13 public & protected application routes
│   │   ├── stores/          # Zustand auth & UI state stores
│   │   └── types/           # TypeScript domain contracts
│   └── vitest.config.ts
├── server/                  # Node.js + Express + TypeScript backend
│   ├── src/
│   │   ├── config/          # Zod-validated env & structured logger
│   │   ├── db/              # MongoDB connection manager & seed scripts
│   │   ├── engine/          # Action Registry, Intent Schema, Intent Service, Workflow Engine
│   │   ├── middleware/      # Auth, RBAC, Zod validation, Idempotency, Error handler
│   │   ├── models/          # 10 Mongoose schemas & indexes
│   │   ├── realtime/        # Socket.IO workspace event emitter
│   │   ├── routes/          # Modular REST API routers
│   │   ├── services/        # Controlled Product, Transaction, Report, Audit services
│   │   └── __tests__/       # Vitest + Supertest integration suite
│   └── vitest.config.ts
├── docs/                    # Architecture, API reference, and demo walkthrough
├── e2e/                     # Playwright end-to-end browser tests
├── .env.example             # Environment variable template
└── package.json             # NPM workspace scripts
```

---

## Database Schema Overview

Minimum collections implemented in `server/src/models/`:
- **Workspaces**: workspace config, write confirmation policy, workflow limits
- **Users**: credentials (`passwordHash`), `role` (`ADMIN | MANAGER | ANALYST | VIEWER`), `workspaceId`
- **Products**: `productId`, `name`, `category`, `price`, `stock`, `reorderThreshold`, `rating`, `unitsSold`, `status`, `sku`
- **Transactions**: `transactionId`, `customerName`, `productId`, `amount`, `status`, `paymentMethod`, `failureReason`, `failureCode`, `retryEligible`, `retryCount`
- **Workflows**: `workflowId`, `originalCommand`, `interpretedIntent`, `steps[]` (status, dependencies, verification, errors), `verificationStatus`
- **WorkflowExecutions**: per-attempt execution snapshots & durations
- **AuditLogs**: append-only audit trail (`actorId`, `actorRole`, `actionId`, `permissionDecision`, `previousState`, `newState`, `verificationStatus`)
- **Reports**: generated report metadata, aggregated rows, and downloadable CSV payload
- **Notifications**: real-time workspace alerts
- **IdempotencyRecords**: TTL-indexed duplicate submission protection

---

## Permission Model (RBAC)

| Role | Read & Compare | Analyze Failures | Generate & Export CSV | Mutate Inventory / Retry Payments | Manage Users & Settings |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **ADMIN** | Yes | Yes | Yes | Yes (with confirmation) | Yes |
| **MANAGER** | Yes | Yes | Yes | Yes (with confirmation) | No |
| **ANALYST** | Yes | Yes | Yes | **Denied (Audited)** | No |
| **VIEWER** | Yes | No | **Denied** | **Denied** | No |

---

## Environment Variables

Copy `.env.example` to `.env` at the repository root:

```bash
cp .env.example .env
```

Key variables:
- `PORT=4000`
- `CLIENT_URL=http://localhost:5173`
- `MONGODB_URI=mongodb://127.0.0.1:27017/intentos` (supports MongoDB Atlas SRV URI too)
- `USE_MEMORY_DB=auto` (`auto` connects to `MONGODB_URI` first and seamlessly starts a persistent embedded MongoDB instance if no external daemon is running)
- `JWT_SECRET=...`
- `AI_PROVIDER=gemini` (`gemini` or `deterministic`)
- `GEMINI_API_KEY=` *(optional; backend-only. Deterministic intent engine runs natively when unset)*
- `DEMO_PASSWORD=IntentOS@2026!` *(evaluation only)*

---

## Installation, Database Setup & Running

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Seed the database (28 products, 64 transactions, 4 demo users, baseline logs):**
   ```bash
   npm run seed
   ```

3. **Start both backend and frontend in development mode:**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000`
   - Health check: `GET http://localhost:4000/api/health`

4. **Typecheck & production build:**
   ```bash
   npm run typecheck
   npm run build
   ```

5. **Run automated tests:**
   ```bash
   npm test          # Vitest frontend unit tests + Supertest backend integration suite
   npm run test:e2e  # Playwright end-to-end browser verification
   ```

---

## Automated Test Results Summary

- **Typecheck & Production Build (`npm run typecheck && npm run build`):** Passed across `server` and `client`
- **Backend Integration Suite (`npm run test:server`):** `14/14` tests passing (JWT auth, RBAC enforcement, Action Registry & Zod validation rejection, clarification, conversational context, Demos 1–5, DB state verification, CSV export, idempotency replay, append-only audit log protection)
- **Frontend Unit Suite (`npm run test:client`):** `1/1` test passing (`LoginPage` rendering & Try Demo accounts)
- **Playwright Browser E2E (`npm run test:e2e`):** `1/1` full end-to-end Chrome workflow passing across Try Demo login, Demos 1–5, and all primary navigation routes

---

## Demo Credentials (Hackathon Evaluation Only)

Use the one-click **"Try Demo"** cards on `/login` or sign in with password `IntentOS@2026!`:

| Role | Email | Capabilities |
| :--- | :--- | :--- |
| **ADMIN** | `admin@intentos.demo` | Full platform control, team RBAC, approvals |
| **MANAGER** | `manager@intentos.demo` | Inventory updates, payment retries, reports |
| **ANALYST** | `analyst@intentos.demo` | Analytics, product comparison, CSV export (writes blocked) |
| **VIEWER** | `viewer@intentos.demo` | Read-only catalog & transaction dashboards |

---

## Five Key Demonstrations & Example Commands

See [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md) for step-by-step verification:
1. **Intelligent Workflow**: `"Find failed payments from last week, identify the most common failure reason, and export the results as CSV."`
2. **Permission Validation** *(as ANALYST)*: `"Update product P-101 inventory to 50."` -> Blocked & logged in AuditLogs as `DENIED`.
3. **Failure Recovery**: `"Find transaction TXN-INVALID-999."` -> Resource-not-found error + actionable recovery suggestion.
4. **Clarification**: `"Generate a report."` -> Clarification prompt asking which dataset (`sales`, `failed_payments`, `transactions`, or `inventory`).
5. **State Verification** *(as MANAGER)*: `"Update the inventory of product P-101 to 50."` -> Approval gate -> DB update -> Re-fetch verification -> Audit entry.

---

## Documentation Index

- [Architecture & Workflow Engine](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Hackathon Demo Walkthrough](docs/DEMO_WALKTHROUGH.md)

---

## Known Limitations

- Payment retries (`transaction.retry_simulated`) execute simulated recovery state transitions and do not integrate with live payment gateways (Stripe/Razorpay) by design for hackathon safety.
- Web Speech API voice input in the Command Center relies on browser speech recognition support (Chrome/Edge/Safari).
- When `GEMINI_API_KEY` is omitted, IntentOS uses its deterministic structured intent parser rather than an external LLM call.

---

## Contributors

| Name | Role | Contact |
| :--- | :--- | :--- |
| **Mohit Mahobe** | Full-Stack Architecture, AI Workflow Engine, Security & UI | `mahobemohit@gmail.com` |

---

<p align="center">
  Made with ❤️ by <strong>Mohit</strong> · Built for SpectoV National Hackathon 2026 (SNH 26)
</p>
