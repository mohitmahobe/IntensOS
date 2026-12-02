# IntentOS Hackathon Demo Walkthrough

## Setup Before Demo
1. Run `npm install`
2. Run `npm run seed`
3. Run `npm run dev`
4. Open `http://localhost:5173/login`

## Five Required Demonstrations

### Demo 1 — Intelligent Multi-Step Workflow & CSV Export
1. Click **Try Demo → ANALYST** (`analyst@intentos.demo`) or **ADMIN**.
2. In **AI Command Center**, click the **Demo 1** card or submit:
   > *"Find failed payments from last week, identify the most common failure reason, and export the results as CSV."*
3. Observe:
   - Intent classified as `transaction_analysis_and_export`
   - React Flow DAG showing `transaction.list`, `transaction.analyze_failures`, `report.generate`, and `report.export_csv`
   - Verification shields confirming all steps passed
   - Click **Download CSV** to download real filtered failed transactions.

### Demo 2 — Backend Permission Validation & Audit Denial
1. Sign in as **ANALYST** (`analyst@intentos.demo`).
2. Submit:
   > *"Update product P-101 inventory to 50."*
3. Observe:
   - Backend RBAC blocks `product.update_inventory` (requires `product:write`)
   - Clear error explanation displayed in Error Recovery panel
   - Navigate to **Execution History** -> filter by `DENIED` -> confirm `product.update_inventory` denial is permanently audited.

### Demo 3 — Failure Detection & Recovery Suggestion
1. Submit:
   > *"Find transaction TXN-INVALID-999."*
2. Observe:
   - Workflow marks `transaction.get` as `failed` with `NOT_FOUND`
   - Displays helpful recovery suggestion (check ID format or search transactions).

### Demo 4 — Ambiguity Detection & Clarification
1. Submit:
   > *"Generate a report."*
2. Observe:
   - System enters **Clarification Required** state
   - Asks which dataset (`sales`, `failed_payments`, `transactions`, `inventory`) with clickable resolution buttons.

### Demo 5 — Approval Gate & Post-Write State Verification
1. Sign in as **MANAGER** (`manager@intentos.demo`).
2. Submit:
   > *"Update the inventory of product P-101 to 50."*
3. Observe:
   - Workflow pauses at **Awaiting Approval**
   - Click **Approve & Execute**
   - MongoDB updates `P-101`, re-fetches `P-101`, verifies `stock === 50`, and records before/after state in **Execution History**.
