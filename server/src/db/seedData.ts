import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  AuditLog,
  Notification,
  Product,
  Report,
  Transaction,
  User,
  Workflow,
  Workspace,
} from '../models/index.js';

export const DEFAULT_WORKSPACE_ID = 'ws-intentos-prod';

function daysAgo(days: number, hoursOffset = 10): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hoursOffset, 15, 0, 0);
  return d;
}

export async function ensureSeeded(forceReset = false): Promise<{ seeded: boolean }> {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0 && !forceReset) {
    return { seeded: false };
  }

  if (forceReset) {
    await Promise.all([
      Workspace.deleteMany({}),
      User.deleteMany({}),
      Product.deleteMany({}),
      Transaction.deleteMany({}),
      Workflow.deleteMany({}),
      Report.deleteMany({}),
      Notification.deleteMany({}),
    ]);
  }

  await Workspace.create({
    workspaceId: DEFAULT_WORKSPACE_ID,
    name: 'IntentOS Business Command Center',
    slug: 'intentos-hq',
    plan: 'enterprise',
    settings: {
      requireConfirmationForWrites: true,
      aiFallbackEnabled: true,
      maxWorkflowSteps: 12,
    },
  });

  const passwordHash = await bcrypt.hash(env.DEMO_PASSWORD, 10);

  const users = await User.insertMany([
    {
      name: 'Elena Vance',
      email: 'admin@intentos.demo',
      passwordHash,
      role: 'ADMIN',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: 'Chief Platform Architect',
    },
    {
      name: 'Marcus Sterling',
      email: 'manager@intentos.demo',
      passwordHash,
      role: 'MANAGER',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: 'Operations & Inventory Manager',
    },
    {
      name: 'Priya Nair',
      email: 'analyst@intentos.demo',
      passwordHash,
      role: 'ANALYST',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: 'Senior Revenue Analyst',
    },
    {
      name: 'Devon Brooks',
      email: 'viewer@intentos.demo',
      passwordHash,
      role: 'VIEWER',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: 'Executive Stakeholder',
    },
  ]);

  const productSeeds = [
    { productId: 'P-101', name: 'Quantum Telemetry Gateway', category: 'Hardware', price: 499, stock: 34, rating: 4.9, unitsSold: 412, sku: 'HW-QTG-101', description: 'Edge telemetry router with hardware-enforced TLS and sub-millisecond stream buffering.' },
    { productId: 'P-102', name: 'Aegis Zero-Trust Firewall', category: 'Security', price: 1299, stock: 14, rating: 4.8, unitsSold: 285, sku: 'SEC-AZF-102', description: 'Enterprise micro-segmentation appliance with real-time packet inspection.' },
    { productId: 'P-103', name: 'Hyperion Inference Node', category: 'AI Modules', price: 2499, stock: 8, rating: 4.95, unitsSold: 194, sku: 'AI-HIN-103', description: 'Dedicated low-latency tensor compute blade for on-prem intent classification.' },
    { productId: 'P-104', name: 'Stratos Cloud Mesh Pro', category: 'Cloud Infrastructure', price: 799, stock: 62, rating: 4.7, unitsSold: 530, sku: 'CLD-SCM-104', description: 'Multi-region service mesh control plane with automated failover.' },
    { productId: 'P-105', name: 'Pulse Stream Analytics Core', category: 'Analytics', price: 649, stock: 45, rating: 4.6, unitsSold: 378, sku: 'ANL-PSA-105', description: 'Real-time OLAP ingestion engine with anomaly detection pipelines.' },
    { productId: 'P-106', name: 'Nexus Biometric Vault Key', category: 'Security', price: 189, stock: 11, rating: 4.85, unitsSold: 890, sku: 'SEC-NBV-106', description: 'FIDO2 hardware security module for privileged workflow approvals.' },
    { productId: 'P-107', name: 'VectorDB Cluster License', category: 'AI Modules', price: 1490, stock: 28, rating: 4.75, unitsSold: 240, sku: 'AI-VDB-107', description: 'High-throughput semantic indexing cluster for enterprise RAG workloads.' },
    { productId: 'P-108', name: 'Chronos Time-Series Rack', category: 'Hardware', price: 1850, stock: 6, rating: 4.5, unitsSold: 118, sku: 'HW-CTR-108', description: 'High-IOPS NVMe storage array tuned for telemetry retention.' },
    { productId: 'P-109', name: 'Sentinel Audit Ledger', category: 'Security', price: 950, stock: 39, rating: 4.8, unitsSold: 310, sku: 'SEC-SAL-109', description: 'Cryptographically verifiable append-only compliance log sink.' },
    { productId: 'P-110', name: 'Lumina KPI Studio', category: 'Analytics', price: 399, stock: 85, rating: 4.4, unitsSold: 620, sku: 'ANL-LKS-110', description: 'Self-service cohort and revenue attribution visualization suite.' },
    { productId: 'P-111', name: 'Orbit Edge Switch 48P', category: 'Hardware', price: 1120, stock: 17, rating: 4.6, unitsSold: 205, sku: 'HW-OES-111', description: '48-port 10GbE managed switch with PoE++ and zero-touch provisioning.' },
    { productId: 'P-112', name: 'Vortex Autoscaler Engine', category: 'Cloud Infrastructure', price: 540, stock: 54, rating: 4.55, unitsSold: 442, sku: 'CLD-VAE-112', description: 'Predictive Kubernetes workload autoscaler powered by traffic forecasting.' },
    { productId: 'P-113', name: 'Kinetix Payment Shield', category: 'Security', price: 890, stock: 19, rating: 4.7, unitsSold: 334, sku: 'SEC-KPS-113', description: 'Real-time payment fraud scoring and velocity rule engine.' },
    { productId: 'P-114', name: 'Helios Neural Router', category: 'AI Modules', price: 1650, stock: 12, rating: 4.82, unitsSold: 176, sku: 'AI-HNR-114', description: 'Multi-model LLM traffic router with schema guardrails and fallback.' },
    { productId: 'P-115', name: 'Atlas Multi-Cloud Bridge', category: 'Cloud Infrastructure', price: 1190, stock: 31, rating: 4.45, unitsSold: 198, sku: 'CLD-AMB-115', description: 'Encrypted cross-cloud private interconnect orchestrator.' },
    { productId: 'P-116', name: 'Prism Anomaly Inspector', category: 'Analytics', price: 720, stock: 24, rating: 4.65, unitsSold: 264, sku: 'ANL-PAI-116', description: 'Automated root-cause analyzer for payment and pipeline failures.' },
    { productId: 'P-117', name: 'Titan UPS Power Matrix', category: 'Hardware', price: 680, stock: 9, rating: 4.3, unitsSold: 145, sku: 'HW-TUP-117', description: 'Rack-mounted intelligent battery backup with SNMP telemetry.' },
    { productId: 'P-118', name: 'Cipher KMS Enterprise', category: 'Security', price: 1420, stock: 42, rating: 4.9, unitsSold: 229, sku: 'SEC-CKM-118', description: 'Hardware-backed envelope encryption and key rotation manager.' },
    { productId: 'P-119', name: 'Nova Prompt Guardrail SDK', category: 'AI Modules', price: 450, stock: 73, rating: 4.6, unitsSold: 512, sku: 'AI-NPG-119', description: 'Deterministic schema validation and PII redaction layer for AI workflows.' },
    { productId: 'P-120', name: 'Meridian Data Warehouse', category: 'Analytics', price: 2100, stock: 15, rating: 4.78, unitsSold: 160, sku: 'ANL-MDW-120', description: 'Columnar cloud data warehouse with sub-second SQL federation.' },
    { productId: 'P-121', name: 'Zephyr CDN Accelerator', category: 'Cloud Infrastructure', price: 320, stock: 94, rating: 4.35, unitsSold: 740, sku: 'CLD-ZCA-121', description: 'Global edge caching network with programmable edge workers.' },
    { productId: 'P-122', name: 'Cobalt Thermal Sensor Kit', category: 'Hardware', price: 245, stock: 5, rating: 4.2, unitsSold: 310, sku: 'HW-CTS-122', description: 'Precision data center environmental sensor array with alert webhooks.' },
    { productId: 'P-123', name: 'Beacon RBAC Policy Server', category: 'Security', price: 610, stock: 37, rating: 4.72, unitsSold: 390, sku: 'SEC-BRP-123', description: 'Centralized attribute and role-based policy enforcement engine.' },
    { productId: 'P-124', name: 'Synthetix Eval Harness', category: 'AI Modules', price: 580, stock: 48, rating: 4.5, unitsSold: 275, sku: 'AI-SEH-124', description: 'Continuous regression benchmark suite for structured AI outputs.' },
    { productId: 'P-125', name: 'Delta Event Bus Pro', category: 'Cloud Infrastructure', price: 830, stock: 29, rating: 4.68, unitsSold: 305, sku: 'CLD-DEB-125', description: 'Exactly-once distributed event streaming backbone with dead-letter queues.' },
    { productId: 'P-126', name: 'Spectrum Revenue Modeler', category: 'Analytics', price: 890, stock: 18, rating: 4.74, unitsSold: 218, sku: 'ANL-SRM-126', description: 'MRR/ARR cohort forecasting engine with automated variance alerts.' },
    { productId: 'P-127', name: 'Vertex Fiber Transceiver Pack', category: 'Hardware', price: 310, stock: 0, rating: 4.4, unitsSold: 460, sku: 'HW-VFT-127', description: '100G QSFP28 optical transceiver 4-pack for spine-leaf fabrics.' },
    { productId: 'P-128', name: 'Aura Compliance Copilot', category: 'AI Modules', price: 990, stock: 22, rating: 4.86, unitsSold: 254, sku: 'AI-ACC-128', description: 'Automated SOC2 and PCI evidence collector and workflow verifier.' },
  ];

  await Product.insertMany(
    productSeeds.map((p) => ({
      ...p,
      reorderThreshold: 20,
      status: p.stock === 0 ? 'out_of_stock' : p.stock < 20 ? 'low_stock' : 'active',
      workspaceId: DEFAULT_WORKSPACE_ID,
    }))
  );

  const customers = [
    ['Apex Robotics', 'billing@apexrobotics.io'],
    ['Northstar Financial', 'ap@northstarfin.com'],
    ['Vanguard Health', 'finance@vanguardhealth.org'],
    ['Solstice Energy', 'procurement@solsticeenergy.com'],
    ['Helix BioLabs', 'ops@helixbiolabs.io'],
    ['Kestrel Logistics', 'accounts@kestrellogistics.net'],
    ['Obsidian Media', 'pay@obsidianmedia.co'],
    ['BluePeak Retail', 'vendor@bluepeakretail.com'],
    ['Crestline Aviation', 'treasury@crestlineair.com'],
    ['Monolith Cloud', 'billing@monolithcloud.dev'],
  ];

  const paymentMethods: Array<'card' | 'ach' | 'wire' | 'wallet'> = ['card', 'ach', 'wire', 'wallet'];
  const failureOptions = [
    { reason: 'Insufficient funds — issuing bank declined authorization', code: 'insufficient_funds', retryEligible: true },
    { reason: 'Insufficient funds — account balance below capture amount', code: 'insufficient_funds', retryEligible: true },
    { reason: '3D Secure authentication timed out before completion', code: '3ds_timeout', retryEligible: true },
    { reason: 'Payment gateway rate limit exceeded — transient upstream error', code: 'gateway_timeout', retryEligible: true },
    { reason: 'Card expired — customer must update billing instrument', code: 'expired_card', retryEligible: false },
    { reason: 'Velocity fraud check triggered — manual review required', code: 'fraud_velocity', retryEligible: false },
  ];

  const txns: Array<Record<string, unknown>> = [];

  // Specific guaranteed Demo Transactions (TXN-1001 to TXN-1015 in recent 7 days)
  txns.push({
    transactionId: 'TXN-1001',
    customerName: 'Apex Robotics',
    customerEmail: 'billing@apexrobotics.io',
    productId: 'P-103',
    productName: 'Hyperion Inference Node',
    amount: 4998,
    currency: 'USD',
    status: 'succeeded',
    paymentMethod: 'wire',
    failureReason: null,
    failureCode: null,
    retryEligible: false,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(0, 9),
  });
  txns.push({
    transactionId: 'TXN-1002',
    customerName: 'Northstar Financial',
    customerEmail: 'ap@northstarfin.com',
    productId: 'P-102',
    productName: 'Aegis Zero-Trust Firewall',
    amount: 2598,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'card',
    failureReason: 'Insufficient funds — issuing bank declined authorization',
    failureCode: 'insufficient_funds',
    retryEligible: true,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(1, 14),
  });
  txns.push({
    transactionId: 'TXN-1003',
    customerName: 'Vanguard Health',
    customerEmail: 'finance@vanguardhealth.org',
    productId: 'P-104',
    productName: 'Stratos Cloud Mesh Pro',
    amount: 1598,
    currency: 'USD',
    status: 'succeeded',
    paymentMethod: 'ach',
    failureReason: null,
    failureCode: null,
    retryEligible: false,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(1, 11),
  });
  txns.push({
    transactionId: 'TXN-1004',
    customerName: 'Obsidian Media',
    customerEmail: 'pay@obsidianmedia.co',
    productId: 'P-101',
    productName: 'Quantum Telemetry Gateway',
    amount: 1497,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'card',
    failureReason: 'Insufficient funds — issuing bank declined authorization',
    failureCode: 'insufficient_funds',
    retryEligible: true,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(1, 16),
  });
  txns.push({
    transactionId: 'TXN-1005',
    customerName: 'Solstice Energy',
    customerEmail: 'procurement@solsticeenergy.com',
    productId: 'P-107',
    productName: 'VectorDB Cluster License',
    amount: 2980,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'card',
    failureReason: '3D Secure authentication timed out before completion',
    failureCode: '3ds_timeout',
    retryEligible: true,
    retryCount: 1,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(2, 13),
  });
  txns.push({
    transactionId: 'TXN-1006',
    customerName: 'Helix BioLabs',
    customerEmail: 'ops@helixbiolabs.io',
    productId: 'P-109',
    productName: 'Sentinel Audit Ledger',
    amount: 1900,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'ach',
    failureReason: 'Insufficient funds — account balance below capture amount',
    failureCode: 'insufficient_funds',
    retryEligible: true,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(3, 10),
  });
  txns.push({
    transactionId: 'TXN-1007',
    customerName: 'Kestrel Logistics',
    customerEmail: 'accounts@kestrellogistics.net',
    productId: 'P-114',
    productName: 'Helios Neural Router',
    amount: 3300,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'card',
    failureReason: 'Card expired — customer must update billing instrument',
    failureCode: 'expired_card',
    retryEligible: false,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(4, 15),
  });
  txns.push({
    transactionId: 'TXN-1008',
    customerName: 'BluePeak Retail',
    customerEmail: 'vendor@bluepeakretail.com',
    productId: 'P-118',
    productName: 'Cipher KMS Enterprise',
    amount: 2840,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'wallet',
    failureReason: 'Payment gateway rate limit exceeded — transient upstream error',
    failureCode: 'gateway_timeout',
    retryEligible: true,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(5, 17),
  });
  txns.push({
    transactionId: 'TXN-1009',
    customerName: 'Crestline Aviation',
    customerEmail: 'treasury@crestlineair.com',
    productId: 'P-120',
    productName: 'Meridian Data Warehouse',
    amount: 4200,
    currency: 'USD',
    status: 'failed',
    paymentMethod: 'card',
    failureReason: 'Insufficient funds — issuing bank declined authorization',
    failureCode: 'insufficient_funds',
    retryEligible: true,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(6, 12),
  });
  txns.push({
    transactionId: 'TXN-1010',
    customerName: 'Monolith Cloud',
    customerEmail: 'billing@monolithcloud.dev',
    productId: 'P-113',
    productName: 'Kinetix Payment Shield',
    amount: 1780,
    currency: 'USD',
    status: 'pending',
    paymentMethod: 'ach',
    failureReason: null,
    failureCode: null,
    retryEligible: false,
    retryCount: 0,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdAt: daysAgo(2, 9),
  });

  // Generate 54 more transactions spanning recent days + Oct/Nov/Sep/Aug 2026
  const historicalDates: Date[] = [];
  for (let i = 1; i <= 14; i++) {
    historicalDates.push(daysAgo(i % 7, 8 + (i % 9)));
  }
  // November 2026 (22 transactions)
  for (let i = 1; i <= 22; i++) {
    historicalDates.push(new Date(Date.UTC(2026, 10, Math.min(28, i + 2), 10 + (i % 8), 20, 0)));
  }
  // October 2026 (12 transactions)
  for (let i = 1; i <= 12; i++) {
    historicalDates.push(new Date(Date.UTC(2026, 9, Math.min(28, i * 2), 11 + (i % 6), 30, 0)));
  }
  // September & August 2026 (6 transactions)
  for (let i = 1; i <= 6; i++) {
    const month = i <= 3 ? 8 : 7;
    historicalDates.push(new Date(Date.UTC(2026, month, 5 + i * 3, 14, 0, 0)));
  }

  for (let i = 0; i < historicalDates.length; i++) {
    const txnNum = 1011 + i;
    const product = productSeeds[(i * 3 + 1) % productSeeds.length];
    const [customerName, customerEmail] = customers[i % customers.length];
    const qty = (i % 4) + 1;
    const amount = product.price * qty;

    let status: 'succeeded' | 'failed' | 'pending' | 'refunded' = 'succeeded';
    if (i % 7 === 2) status = 'failed';
    else if (i % 13 === 5) status = 'pending';
    else if (i % 19 === 11) status = 'refunded';

    const fail = status === 'failed' ? failureOptions[i % failureOptions.length] : null;

    txns.push({
      transactionId: `TXN-${txnNum}`,
      customerName,
      customerEmail,
      productId: product.productId,
      productName: product.name,
      amount,
      currency: 'USD',
      status,
      paymentMethod: paymentMethods[i % paymentMethods.length],
      failureReason: fail ? fail.reason : null,
      failureCode: fail ? fail.code : null,
      retryEligible: fail ? fail.retryEligible : false,
      retryCount: 0,
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: historicalDates[i],
    });
  }

  await Transaction.insertMany(txns);

  const adminUser = users[0];
  const managerUser = users[1];

  await Workflow.create({
    workflowId: 'WF-SEED-001',
    userId: String(adminUser._id),
    userName: adminUser.name,
    userRole: adminUser.role,
    workspaceId: DEFAULT_WORKSPACE_ID,
    originalCommand: 'Compare the three highest-rated products',
    interpretedIntent: {
      intent: 'product_comparison',
      confidence: 0.97,
      provider: 'deterministic',
      entities: { resource: 'products', sortBy: 'rating', limit: 3 },
      reasoning: 'Seeded baseline workflow showing top-rated product comparison.',
    },
    steps: [
      {
        stepId: 'step-1',
        actionId: 'product.compare',
        title: 'Compare top 3 rated products',
        description: 'Fetch and compare the 3 highest-rated products by price, stock, and revenue.',
        parameters: { sortBy: 'rating', limit: 3 },
        dependencies: [],
        status: 'completed',
        isWrite: false,
        requiresConfirmation: false,
        startedAt: daysAgo(1, 9),
        completedAt: daysAgo(1, 9),
        durationMs: 42,
        verification: {
          status: 'verified',
          summary: 'Verified 3 products returned sorted descending by rating.',
          verifiedAt: daysAgo(1, 9),
        },
      },
    ],
    status: 'completed',
    verificationStatus: 'verified',
    verificationSummary: 'All read constraints verified against product catalog.',
    startedAt: daysAgo(1, 9),
    completedAt: daysAgo(1, 9),
    durationMs: 42,
    finalResult: { summary: 'Compared top 3 products: Hyperion Inference Node, Quantum Telemetry Gateway, Cipher KMS Enterprise.' },
  });

  await AuditLog.create([
    {
      auditId: 'AUD-SEED-001',
      actorId: String(adminUser._id),
      actorName: adminUser.name,
      actorRole: adminUser.role,
      workspaceId: DEFAULT_WORKSPACE_ID,
      actionId: 'product.compare',
      resourceType: 'product',
      permissionDecision: 'ALLOWED',
      reason: 'Role ADMIN satisfies permission product:compare',
      workflowId: 'WF-SEED-001',
      stepId: 'step-1',
      verificationStatus: 'verified',
      timestamp: daysAgo(1, 9),
    },
    {
      auditId: 'AUD-SEED-002',
      actorId: String(managerUser._id),
      actorName: managerUser.name,
      actorRole: managerUser.role,
      workspaceId: DEFAULT_WORKSPACE_ID,
      actionId: 'system.seed',
      resourceType: 'workspace',
      resourceId: DEFAULT_WORKSPACE_ID,
      permissionDecision: 'ALLOWED',
      reason: 'Workspace initialized with seeded business dataset',
      timestamp: daysAgo(1, 8),
    },
  ]);

  await Notification.insertMany([
    {
      notificationId: 'NOTIF-SEED-001',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: 'Failed Payment Spike Detected',
      message: 'Multiple insufficient_funds failures detected in recent transactions (TXN-1002, TXN-1004).',
      severity: 'warning',
      category: 'workflow',
      read: false,
      link: '/transactions',
    },
    {
      notificationId: 'NOTIF-SEED-002',
      workspaceId: DEFAULT_WORKSPACE_ID,
      title: 'Low Stock Alert',
      message: '9 products are currently below the 20-unit reorder threshold including P-103 and P-127.',
      severity: 'info',
      category: 'system',
      read: false,
      link: '/products',
    },
  ]);

  await Report.create({
    reportId: 'RPT-SEED-001',
    title: 'Baseline Sales & Revenue Overview',
    type: 'sales',
    filters: { dateRange: 'all' },
    generatedBy: String(adminUser._id),
    generatedByName: adminUser.name,
    workspaceId: DEFAULT_WORKSPACE_ID,
    generatedAt: daysAgo(1, 10),
    resultSummary: {
      totalTransactions: txns.length,
      note: 'Initial seeded sales baseline',
    },
    rows: [],
    csvContent: 'reportId,title,note\nRPT-SEED-001,Baseline Sales & Revenue Overview,Initial seeded sales baseline',
  });

  logger.info('Seeded IntentOS workspace, 4 demo users, 28 products, and 64 transactions');
  return { seeded: true };
}
