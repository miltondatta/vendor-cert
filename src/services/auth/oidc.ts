/* Authentication Audit, Part C — real Keycloak OIDC client (Authorization
   Code + PKCE). This is the only place browser code talks to Keycloak
   directly; everything else goes through AuthProvider/useRealAuth. */
import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts';

const env = import.meta.env;

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `${name} is not set. Real sign-in cannot start without it — see docs/KEYCLOAK_SETUP_AND_CONFIGURATION.md.`,
    );
  }
  return value;
}

export const KEYCLOAK_URL = required('VITE_KEYCLOAK_URL', env.VITE_KEYCLOAK_URL as string | undefined);
export const KEYCLOAK_REALM = required('VITE_KEYCLOAK_REALM', env.VITE_KEYCLOAK_REALM as string | undefined);
export const KEYCLOAK_CLIENT_ID = required('VITE_KEYCLOAK_CLIENT_ID', env.VITE_KEYCLOAK_CLIENT_ID as string | undefined);
export const API_BASE_URL = required('VITE_API_BASE_URL', env.VITE_API_BASE_URL as string | undefined);

const authority = `${KEYCLOAK_URL.replace(/\/+$/, '')}/realms/${KEYCLOAK_REALM}`;
export const CALLBACK_PATH = '/auth/callback';

// sessionStorage, never localStorage: tokens must not outlive the tab/browser
// session (Authentication Audit, Part C — "no insecure persistent storage").
export const userManager = new UserManager({
  authority,
  client_id: KEYCLOAK_CLIENT_ID,
  redirect_uri: `${window.location.origin}${CALLBACK_PATH}`,
  post_logout_redirect_uri: window.location.origin,
  response_type: 'code',
  scope: 'openid profile email',
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  // Keycloak issues a refresh token alongside the (short-lived) access token
  // for this flow, so renewal happens via a direct token-endpoint POST, not
  // an iframe — no silent_redirect_uri needed. Without this, a tab left open
  // past the access token's lifetime keeps calling the real backend with an
  // expired token and every request 401s (see AuthProvider's userLoaded
  // listener, which keeps the live `user` in sync with each renewal).
  automaticSilentRenew: true,
  loadUserInfo: false,
});

/**
 * Keycloak's own hosted registration form — no custom password form here.
 * `vendor-cert-web` requires PKCE, which a hand-built link to
 * `/protocol/openid-connect/registrations` cannot supply on its own
 * (Keycloak rejects it outright: "Missing parameter: code_challenge_method"
 * — that endpoint validates the exact same authorization-request
 * parameters `/auth` does). `oidc-client-ts` has no public option to target
 * `/registrations` instead of `/auth`, so this builds the request through
 * its own `OidcClient` (identical PKCE/state handling, and the state it
 * writes to `stateStore` is exactly what `signinCallback()` later expects —
 * same as an ordinary `signinRedirect()`) and only swaps the destination
 * path before navigating.
 */
export async function startRegister(returnTo: string): Promise<void> {
  try {
    sessionStorage.setItem('vcs-auth:return-to', returnTo);
  } catch {
    /* storage blocked — falls back to the app's default landing route */
  }
  // `_client` is a protected member in oidc-client-ts's public type
  // declarations, but TypeScript's `protected` has no runtime effect —
  // there is no other supported way to reach `/registrations` with PKCE.
  const client = (userManager as unknown as { _client: { createSigninRequest: (args: { request_type: string }) => Promise<{ url: string }> } })._client;
  const signinRequest = await client.createSigninRequest({ request_type: 'si:r' });
  window.location.assign(signinRequest.url.replace('/protocol/openid-connect/auth', '/protocol/openid-connect/registrations'));
}

/** Keycloak's own hosted password-reset action — no custom password form here. */
export function resetPasswordUrl(): string {
  return (
    `${authority}/login-actions/reset-credentials?` +
    new URLSearchParams({ client_id: KEYCLOAK_CLIENT_ID }).toString()
  );
}

/** Keycloak's own Account Console — MFA/OTP setup is never a custom VCS screen. */
export function accountConsoleUrl(): string {
  return `${authority}/account`;
}

export function startLogin(returnTo: string): Promise<void> {
  try {
    sessionStorage.setItem('vcs-auth:return-to', returnTo);
  } catch {
    /* storage blocked — falls back to the app's default landing route */
  }
  return userManager.signinRedirect();
}

export async function handleCallback(): Promise<string> {
  await userManager.signinCallback();
  let returnTo = '/';
  try {
    returnTo = sessionStorage.getItem('vcs-auth:return-to') ?? '/';
    sessionStorage.removeItem('vcs-auth:return-to');
  } catch {
    /* ignore */
  }
  return returnTo;
}

export function getUser(): Promise<User | null> {
  return userManager.getUser();
}

/**
 * Ends the session through the backend (Authentication Audit fix:
 * AuthController.logout revokes the refresh token via the public web
 * client — see provision-keycloak-realm.ts), then clears the local
 * session and leaves via Keycloak so its own browser cookie ends too.
 */
export async function endSession(user: User): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${user.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: user.refresh_token }),
    });
  } catch {
    // Identity provider unreachable — still clear the local session below so
    // the browser stops presenting itself as signed in (Infrastructure
    // Interruption Protocol: never silently fall back to a fake session).
  }
  await userManager.removeUser();
}
