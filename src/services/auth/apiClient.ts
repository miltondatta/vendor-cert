/* Thin, shared fetch helper for the real backend (Keycloak-authenticated,
   `{ success, data | error }` envelope — see backend's ResponseInterceptor/
   AllExceptionsFilter). Same pattern as AuthProvider's own fetchJson/postJson
   and SuperAdminRoles' call(), pulled out once a third real caller needed it. */
import { API_BASE_URL } from './oidc';

async function unwrap<T>(res: Response, path: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok) throw new Error(body?.error?.message ?? `${path} responded ${res.status}`);
  return body?.data as T;
}

export async function apiGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  return unwrap<T>(res, path);
}

export async function apiPost<T>(path: string, accessToken: string, payload?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return unwrap<T>(res, path);
}

export async function apiPostForm<T>(path: string, accessToken: string, form: FormData): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  return unwrap<T>(res, path);
}

export async function apiPatch<T>(path: string, accessToken: string, payload?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return unwrap<T>(res, path);
}
