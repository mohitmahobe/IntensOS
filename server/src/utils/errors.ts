export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly suggestion?: string;
  public readonly recoverable: boolean;

  constructor(options: {
    message: string;
    statusCode?: number;
    code?: string;
    details?: unknown;
    suggestion?: string;
    recoverable?: boolean;
  }) {
    super(options.message);
    this.name = this.constructor.name;
    this.statusCode = options.statusCode ?? 500;
    this.code = options.code ?? 'INTERNAL_ERROR';
    this.details = options.details;
    this.suggestion = options.suggestion;
    this.recoverable = options.recoverable ?? false;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown, suggestion?: string) {
    super({
      message,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      details,
      suggestion: suggestion ?? 'Check the provided parameters and try again.',
      recoverable: true,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super({
      message,
      statusCode: 401,
      code: 'UNAUTHORIZED',
      suggestion: 'Sign in with a valid account to continue.',
      recoverable: true,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string, details?: unknown) {
    super({
      message,
      statusCode: 403,
      code: 'FORBIDDEN',
      details,
      suggestion: 'Contact a workspace administrator or switch to a role with sufficient permissions.',
      recoverable: false,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, identifier?: string, suggestion?: string) {
    super({
      message: identifier
        ? `${resource} '${identifier}' was not found.`
        : `${resource} was not found.`,
      statusCode: 404,
      code: 'NOT_FOUND',
      details: { resource, identifier },
      suggestion:
        suggestion ??
        `Verify the ${resource.toLowerCase()} ID or search existing ${resource.toLowerCase()}s first.`,
      recoverable: true,
    });
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super({
      message,
      statusCode: 409,
      code: 'CONFLICT',
      details,
      recoverable: true,
    });
  }
}

export class ActionRegistryError extends AppError {
  constructor(message: string, details?: unknown, suggestion?: string) {
    super({
      message,
      statusCode: 400,
      code: 'ACTION_REGISTRY_ERROR',
      details,
      suggestion: suggestion ?? 'Only registered IntentOS actions are permitted.',
      recoverable: false,
    });
  }
}

export class VerificationError extends AppError {
  constructor(message: string, details?: unknown) {
    super({
      message,
      statusCode: 500,
      code: 'STATE_VERIFICATION_FAILED',
      details,
      suggestion: 'Database state did not match expected state after mutation. Inspect audit logs.',
      recoverable: true,
    });
  }
}
