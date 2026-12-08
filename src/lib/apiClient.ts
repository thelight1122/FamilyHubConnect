import { runtimeConfig } from '../config/runtime';

export async function apiRequest<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; body?: unknown; csrfToken?: string | null } = {}
): Promise<{ ok: boolean; status: number; data: T & { ok?: boolean; message?: string; error?: string } }> {
  const { method = 'GET', body, csrfToken } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;

  const response = await fetch(`${runtimeConfig.apiBaseUrl}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    ok?: boolean;
    message?: string;
    error?: string;
  };
  return { ok: response.ok && data.ok !== false, status: response.status, data };
}
