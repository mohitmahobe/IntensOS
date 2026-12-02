export type UserRole = 'ADMIN' | 'MANAGER' | 'ANALYST' | 'VIEWER';

export interface AuthUser {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  title?: string;
  workspaceId: string;
  permissions: string[];
}

export interface Workspace {
  workspaceId: string;
  name: string;
  slug: string;
  plan: string;
  settings: {
    requireConfirmationForWrites: boolean;
    aiFallbackEnabled: boolean;
    maxWorkflowSteps: number;
  };
}

export interface Product {
  _id?: string;
  productId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  reorderThreshold: number;
  rating: number;
  unitsSold: number;
  revenue?: number;
  status: 'active' | 'low_stock' | 'out_of_stock' | 'discontinued';
  sku: string;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  _id?: string;
  transactionId: string;
  customerName: string;
  customerEmail: string;
  productId: string;
  productName: string;
  amount: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'pending' | 'refunded';
  paymentMethod: 'card' | 'ach' | 'wire' | 'wallet';
  failureReason: string | null;
  failureCode: string | null;
  retryEligible: boolean;
  retryCount: number;
  lastRetriedAt: string | null;
  createdAt: string;
}

export type StepStatus =
  | 'pending'
  | 'validating'
  | 'awaiting_approval'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export type WorkflowStatus =
  | 'planned'
  | 'awaiting_approval'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface WorkflowStep {
  stepId: string;
  actionId: string;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  dependencies: string[];
  status: StepStatus;
  isWrite: boolean;
  requiresConfirmation: boolean;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  result?: unknown;
  error?: {
    code: string;
    message: string;
    suggestion?: string;
    recoverable?: boolean;
  };
  verification?: {
    status: 'pending' | 'verified' | 'failed' | 'not_applicable';
    summary: string;
    expected?: Record<string, unknown>;
    actual?: Record<string, unknown>;
    verifiedAt?: string;
  };
}

export interface StructuredIntent {
  intent: string;
  confidence: number;
  provider: 'gemini' | 'deterministic';
  entities: Record<string, unknown>;
  actions: Array<{
    actionId: string;
    title?: string;
    description?: string;
    parameters: Record<string, unknown>;
    dependsOn?: number[];
  }>;
  requiresConfirmation: boolean;
  requiresClarification: boolean;
  clarificationQuestion?: string | null;
  clarificationOptions?: string[];
  reasoning?: string;
}

export interface Workflow {
  workflowId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  workspaceId: string;
  originalCommand: string;
  interpretedIntent: {
    intent: string;
    confidence: number;
    provider: 'gemini' | 'deterministic';
    entities: Record<string, unknown>;
    reasoning?: string;
  };
  steps: WorkflowStep[];
  status: WorkflowStatus;
  verificationStatus: 'pending' | 'verified' | 'failed' | 'not_applicable';
  verificationSummary?: string;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  finalResult?: Record<string, unknown>;
  errorSummary?: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  auditId: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  actionId: string;
  resourceType: string;
  resourceId?: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  permissionDecision: 'ALLOWED' | 'DENIED';
  reason?: string;
  workflowId?: string;
  stepId?: string;
  verificationStatus?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface Report {
  reportId: string;
  title: string;
  type: 'sales' | 'monthly_revenue' | 'transactions' | 'failed_payments' | 'inventory' | 'product_comparison';
  filters: Record<string, unknown>;
  generatedBy: string;
  generatedByName: string;
  generatedAt: string;
  resultSummary: Record<string, unknown>;
  rows?: Array<Record<string, unknown>>;
  csvContent?: string;
  workflowId?: string;
}

export interface AppNotification {
  notificationId: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  category: 'workflow' | 'permission' | 'verification' | 'system';
  read: boolean;
  link?: string;
  createdAt: string;
}
