import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { ensureSeeded } from '../db/seedData.js';
import { validateStructuredIntent } from '../engine/intentSchema.js';
import { deterministicInterpret } from '../engine/intentService.js';
import { AuditLog, Product } from '../models/index.js';
import { env } from '../config/env.js';

const app = createApp();

let adminToken = '';
let managerToken = '';
let analystToken = '';
let viewerToken = '';

beforeAll(async () => {
  await connectDatabase();
  await ensureSeeded(true);

  const loginAs = async (email: string) => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: env.DEMO_PASSWORD });
    expect(res.status).toBe(200);
    return res.body.data.token as string;
  };

  adminToken = await loginAs('admin@intentos.demo');
  managerToken = await loginAs('manager@intentos.demo');
  analystToken = await loginAs('analyst@intentos.demo');
  viewerToken = await loginAs('viewer@intentos.demo');
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('1. Authentication, Protected Routes & RBAC', () => {
  it('rejects unauthenticated access to protected endpoints', async () => {
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(401);
  });

  it('registers a new user with default VIEWER role (prevents privilege escalation)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Test Operator',
        email: 'operator@test.demo',
        password: 'StrongPassword123!',
        role: 'ADMIN', // Attempted mass-assignment must be ignored
      });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('VIEWER');
    expect(res.body.data.token).toBeTruthy();
  });

  it('authenticates JWT and returns profile via /api/auth/me', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe('manager@intentos.demo');
    expect(res.body.data.user.role).toBe('MANAGER');
  });

  it('blocks VIEWER from generating reports and ANALYST from mutating inventory', async () => {
    const viewerReportRes = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ type: 'sales' });
    expect(viewerReportRes.status).toBe(403);

    const analystWriteRes = await request(app)
      .patch('/api/products/P-101')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ stock: 99 });
    expect(analystWriteRes.status).toBe(403);
  });
});

describe('2. Intent Interpretation & Action Registry Validation', () => {
  it('rejects unregistered/hallucinated AI action IDs', () => {
    expect(() =>
      validateStructuredIntent(
        {
          intent: 'malicious_query',
          confidence: 0.9,
          entities: {},
          actions: [
            {
              actionId: 'db.drop_collection',
              parameters: { collection: 'users' },
            },
          ],
          requiresConfirmation: false,
          requiresClarification: false,
        },
        'gemini'
      )
    ).toThrow(/unregistered action/i);
  });

  it('rejects invalid Zod output structure from AI', () => {
    expect(() =>
      validateStructuredIntent({ confidence: 5.2, actions: 'bad' }, 'gemini')
    ).toThrow(/failed structured schema validation/i);
  });

  it('asks for clarification when report dataset is omitted (Demo 4)', async () => {
    const res = await request(app)
      .post('/api/intent/interpret')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ command: 'Generate a report.' });
    expect(res.status).toBe(200);
    expect(res.body.data.requiresClarification).toBe(true);
    expect(res.body.data.clarificationQuestion).toMatch(/which report/i);
    expect(res.body.data.clarificationOptions.length).toBeGreaterThan(1);
  });

  it('preserves conversational context across follow-up commands', () => {
    const first = deterministicInterpret('Show failed payments.');
    expect(first.actions[0].actionId).toBe('transaction.list');
    const second = deterministicInterpret('Only from yesterday.', first);
    expect(second.actions[0].parameters.dateRange).toBe('yesterday');
    expect(second.actions[0].parameters.status).toBe('failed');
  });
});

describe('3. End-to-End Hackathon Demos (Workflow Engine, Verification, Audit & CSV)', () => {
  it('DEMO 1: Multi-step failed payment analysis + CSV export + verified completion', async () => {
    const interpretRes = await request(app)
      .post('/api/intent/interpret')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({
        command:
          'Find failed payments from last week, identify the most common failure reason, and export the results as CSV.',
      });
    expect(interpretRes.status).toBe(200);
    const intent = interpretRes.body.data;
    expect(intent.actions.length).toBeGreaterThanOrEqual(3);

    const execRes = await request(app)
      .post('/api/workflows/execute')
      .set('Authorization', `Bearer ${analystToken}`)
      .set('Idempotency-Key', 'demo-1-idemp-key')
      .send({
        command:
          'Find failed payments from last week, identify the most common failure reason, and export the results as CSV.',
        intent,
      });

    expect(execRes.status).toBe(200);
    const wf = execRes.body.data;
    expect(wf.status).toBe('completed');
    expect(wf.verificationStatus).toBe('verified');

    const exportStep = wf.steps.find((s: { actionId: string }) => s.actionId === 'report.export_csv');
    expect(exportStep).toBeDefined();
    expect(exportStep.result.reportId).toBeTruthy();

    // Verify CSV download endpoint returns real CSV rows
    const csvRes = await request(app)
      .get(`/api/reports/${exportStep.result.reportId}/export`)
      .set('Authorization', `Bearer ${analystToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('transactionId,customerName');
    expect(csvRes.text).toContain('TXN-');
  });

  it('DEMO 2: Blocks ANALYST from updating product P-101 inventory and records DENIED audit log', async () => {
    const interpretRes = await request(app)
      .post('/api/intent/interpret')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ command: 'Update product P-101 inventory to 50.' });
    expect(interpretRes.status).toBe(200);

    const execRes = await request(app)
      .post('/api/workflows/execute')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({
        command: 'Update product P-101 inventory to 50.',
        intent: interpretRes.body.data,
      });

    expect(execRes.status).toBe(200);
    const wf = execRes.body.data;
    expect(wf.status).toBe('failed');
    expect(wf.errorSummary).toMatch(/not permitted/i);

    const deniedLog = await AuditLog.findOne({
      workflowId: wf.workflowId,
      permissionDecision: 'DENIED',
    }).lean();
    expect(deniedLog).toBeTruthy();
    expect(deniedLog?.actorRole).toBe('ANALYST');
  });

  it('DEMO 3: Detects missing resource TXN-INVALID-999 with recovery suggestion', async () => {
    const interpretRes = await request(app)
      .post('/api/intent/interpret')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ command: 'Find transaction TXN-INVALID-999.' });

    const execRes = await request(app)
      .post('/api/workflows/execute')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        command: 'Find transaction TXN-INVALID-999.',
        intent: interpretRes.body.data,
      });

    expect(execRes.status).toBe(200);
    const wf = execRes.body.data;
    expect(wf.status).toBe('failed');
    expect(wf.steps[0].error.code).toBe('NOT_FOUND');
    expect(wf.steps[0].error.suggestion).toBeTruthy();
  });

  it('DEMO 5: MANAGER updates P-101 inventory to 50 with approval gate & DB state verification', async () => {
    const interpretRes = await request(app)
      .post('/api/intent/interpret')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ command: 'Update the inventory of product P-101 to 50.' });

    // Initial execute pauses at awaiting_approval because mutation requires explicit confirmation
    const pauseRes = await request(app)
      .post('/api/workflows/execute')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        command: 'Update the inventory of product P-101 to 50.',
        intent: interpretRes.body.data,
      });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.status).toBe('awaiting_approval');

    // Explicit approval executes mutation and verifies DB state
    const approveRes = await request(app)
      .post(`/api/workflows/${pauseRes.body.data.workflowId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('completed');
    expect(approveRes.body.data.verificationStatus).toBe('verified');

    const updated = await Product.findOne({ productId: 'P-101' }).lean();
    expect(updated?.stock).toBe(50);

    const audit = await AuditLog.findOne({
      workflowId: pauseRes.body.data.workflowId,
      actionId: 'product.update_inventory',
      permissionDecision: 'ALLOWED',
    }).lean();
    expect(audit).toBeTruthy();
    expect(audit?.verificationStatus).toBe('verified');
  });

  it('enforces idempotency on duplicate mutation submissions', async () => {
    const key = `idemp-test-${Date.now()}`;
    const first = await request(app)
      .patch('/api/products/P-102')
      .set('Authorization', `Bearer ${managerToken}`)
      .set('Idempotency-Key', key)
      .send({ stock: 40 });
    expect(first.status).toBe(200);

    const duplicate = await request(app)
      .patch('/api/products/P-102')
      .set('Authorization', `Bearer ${managerToken}`)
      .set('Idempotency-Key', key)
      .send({ stock: 40 });
    expect(duplicate.status).toBe(200);
    expect(duplicate.headers['x-idempotency-replay']).toBe('true');
  });

  it('enforces append-only audit logs (blocks modification/deletion)', async () => {
    const sample = await AuditLog.findOne().lean();
    expect(sample).toBeTruthy();
    await expect(
      AuditLog.deleteOne({ auditId: sample!.auditId })
    ).rejects.toThrow(/append-only/i);
  });
});
