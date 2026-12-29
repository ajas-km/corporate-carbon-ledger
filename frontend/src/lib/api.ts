import { hostedDemo } from './demo';
import { startupRead } from './startup';

export type ReviewWarning = {
  reviewDays: number; overdue: number; cutoff: string; asOf: string;
  reasons: { reason: string; count: number }[];
};
export type Identity = {
  user: { id: string; fullName: string; email: string; role: string; mustChangePassword: boolean };
  organization: { id: string; name: string; baseCurrency: string; country: string };
  permissions: string[];
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public details: { row?: number; path: string; message: string }[] = []) { super(message); }
}

export async function api<T>(path: string, body?: Record<string, string | string[] | boolean | number | null> | FormData, signal?: AbortSignal, method?: 'POST' | 'PATCH') {
  const response = hostedDemo && path === 'auth/me' && !body && !method
    ? await startupRead(path, signal)
    : await fetch('/api/v1/' + path, {
      method: body ? method ?? 'POST' : 'GET',
      headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
      body: body instanceof FormData ? body : body && JSON.stringify(body),
      credentials: 'same-origin', cache: 'no-store',
      signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout((path.startsWith('ledger/batches/') || path.includes('/bulk-review')) ? 90000 : 15000)]),
    });
  const json = await response.json();
  if (!response.ok || !json.success) {
    const error = json.error;
    throw new ApiError(response.status, error?.details?.[0]?.message || error?.message || 'Request failed.', error?.details);
  }
  return json as { data: T; meta: { reviewWarning?: ReviewWarning; pagination?: { totalPages: number; total: number } } };
}

export function message(error: unknown) {
  return error instanceof ApiError ? error.message : 'Could not reach the server. Check system status and try again.';
}
