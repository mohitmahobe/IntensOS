export type UserRole = 'ADMIN' | 'MANAGER' | 'ANALYST' | 'VIEWER';

export type Permission =
  | 'product:read'
  | 'product:compare'
  | 'product:write'
  | 'transaction:read'
  | 'transaction:analyze'
  | 'transaction:retry'
  | 'transaction:write'
  | 'report:read'
  | 'report:generate'
  | 'report:export'
  | 'workflow:read'
  | 'workflow:execute'
  | 'workflow:cancel'
  | 'workflow:approve'
  | 'audit:read'
  | 'user:read'
  | 'user:manage'
  | 'workspace:read'
  | 'workspace:manage'
  | 'notification:read'
  | 'notification:write';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: [
    'product:read',
    'product:compare',
    'product:write',
    'transaction:read',
    'transaction:analyze',
    'transaction:retry',
    'transaction:write',
    'report:read',
    'report:generate',
    'report:export',
    'workflow:read',
    'workflow:execute',
    'workflow:cancel',
    'workflow:approve',
    'audit:read',
    'user:read',
    'user:manage',
    'workspace:read',
    'workspace:manage',
    'notification:read',
    'notification:write',
  ],
  MANAGER: [
    'product:read',
    'product:compare',
    'product:write',
    'transaction:read',
    'transaction:analyze',
    'transaction:retry',
    'transaction:write',
    'report:read',
    'report:generate',
    'report:export',
    'workflow:read',
    'workflow:execute',
    'workflow:cancel',
    'workflow:approve',
    'audit:read',
    'user:read',
    'workspace:read',
    'notification:read',
    'notification:write',
  ],
  ANALYST: [
    'product:read',
    'product:compare',
    'transaction:read',
    'transaction:analyze',
    'report:read',
    'report:generate',
    'report:export',
    'workflow:read',
    'workflow:execute',
    'workflow:cancel',
    'audit:read',
    'user:read',
    'workspace:read',
    'notification:read',
  ],
  VIEWER: [
    'product:read',
    'product:compare',
    'transaction:read',
    'report:read',
    'workflow:read',
    'workflow:execute',
    'workspace:read',
    'notification:read',
  ],
} as const;

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRolePermissions(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  ADMIN: 'Full platform access including user/role management, product/transaction mutations, and audit governance.',
  MANAGER: 'Operational control: manage inventory, retry eligible payments, update transaction status, and generate reports.',
  ANALYST: 'Read & analytical access: compare products, inspect failures, generate & export reports. Cannot mutate state.',
  VIEWER: 'Read-only access to dashboards, products, transactions, and existing reports.',
};
