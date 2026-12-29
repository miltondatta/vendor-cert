/* Thin, shared fetch helper for the real backend (Keycloak-authenticated,
   `{ success, data | error }` envelope — see backend's ResponseInterceptor/
   AllExceptionsFilter). */
import { API_BASE_URL, renewAccessToken } from './oidc';

/** Carries the status, so a screen can tell "not allowed" from "not available". */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/* A 401 means the token expired or the session was ended by an
   administrator. Ask Keycloak for a new token once: if it agrees the
   request is repeated, and if the session is really over the person is
   sent back to sign in rather than left with failing screens. */
async function send(path: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const call = (token: string) =>
    fetch(`${API_BASE_URL}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  const res = await call(accessToken);
  if (res.status !== 401) return res;
  const renewed = await renewAccessToken();
  return renewed ? call(renewed) : res;
}

async function unwrap<T>(res: Response, path: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok) throw new ApiError(body?.error?.message ?? `${path} responded ${res.status}`, res.status);
  return body?.data as T;
}

export async function apiGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await send(path, accessToken);
  return unwrap<T>(res, path);
}

export async function apiPost<T>(path: string, accessToken: string, payload?: unknown): Promise<T> {
  const res = await send(path, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return unwrap<T>(res, path);
}

export async function apiPostForm<T>(path: string, accessToken: string, form: FormData): Promise<T> {
  const res = await send(path, accessToken, {
    method: 'POST',
    body: form,
  });
  return unwrap<T>(res, path);
}

/** A file, with the access token in the request: there is no address that works without one. */
export async function apiDownload(path: string, accessToken: string): Promise<Blob> {
  const res = await send(path, accessToken);
  return res.ok ? res.blob() : unwrap<never>(res, path);
}

export async function apiPatch<T>(path: string, accessToken: string, payload?: unknown): Promise<T> {
  const res = await send(path, accessToken, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return unwrap<T>(res, path);
}

export async function apiPut<T>(path: string, accessToken: string, payload?: unknown): Promise<T> {
  const res = await send(path, accessToken, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return unwrap<T>(res, path);
}

export async function apiDelete<T>(path: string, accessToken: string, payload?: unknown): Promise<T> {
  const res = await send(path, accessToken, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return unwrap<T>(res, path);
}
