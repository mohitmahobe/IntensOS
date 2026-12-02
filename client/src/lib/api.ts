export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly suggestion?: string;
  public readonly details?: unknown;
  public readonly recoverable?: boolean;

  constructor(opts: {
    message: string;
    statusCode: number;
    code?: string;
    suggestion?: string;
    details?: unknown;
    recoverable?: boolean;
  }) {
    super(opts.message);
    this.statusCode = opts.statusCode;
    this.code = opts.code ?? 'API_ERROR';
    this.suggestion = opts.suggestion;
    this.details = opts.details;
    this.recoverable = opts.recoverable;
  }
}

const API_BASE = '/api';

export function getStoredToken(): string | null {
  return localStorage.getItem('intentos_token');
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new ApiClientError({
        message: `Request failed with status ${res.status}`,
        statusCode: res.status,
      });
    }
    return (await res.text()) as unknown as T;
  }

  const payload = (await res.json()) as {
    success?: boolean;
    data?: T;
    error?: {
      code?: string;
      message?: string;
      suggestion?: string;
      details?: unknown;
      recoverable?: boolean;
    };
  };

  if (!res.ok || payload.success === false) {
    throw new ApiClientError({
      message: payload.error?.message ?? `Request failed (${res.status})`,
      statusCode: res.status,
      code: payload.error?.code,
      suggestion: payload.error?.suggestion,
      details: payload.error?.details,
      recoverable: payload.error?.recoverable,
    });
  }

  return payload.data as T;
}

export async function downloadReportCsv(reportId: string): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/reports/${reportId}/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  });
  if (!res.ok) {
    throw new ApiClientError({
      message: `CSV export failed (${res.status})`,
      statusCode: res.status,
    });
  }
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? `intentos_report_${reportId}.csv`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}
