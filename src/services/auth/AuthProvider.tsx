/* Authentication Audit, Part C/D — the real authentication gate.
   Wraps the whole application (see src/main.tsx): nothing behind it is
   application functionality, so nothing behind it needs a real Keycloak
   session first. Which workspaces then open is decided from `contexts`
   (access.ts). */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from 'oidc-client-ts';
import {
  API_BASE_URL,
  CALLBACK_PATH,
  accountConsoleUrl,
  endSession,
  getUser,
  handleCallback,
  resetPasswordUrl,
  startLogin,
  startRegister,
  userManager,
} from './oidc';
import { setSignupIntent, takeSignupIntent, type SignupIntentType } from './signupIntent';

export type MeContexts = {
  platformRoles: string[];
  academies: { academyId: string; roleNames: string[] }[];
  corporates: { corporateId: string; roleNames: string[] }[];
  isCandidate: boolean;
};
export type Me = {
  id: string;
  authProviderId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  registrationType: SignupIntentType | null;
};

type Status = 'loading' | 'callback' | 'unauthenticated' | 'unavailable' | 'authenticated';

type RealAuthCtxT = {
  status: Status;
  user: User | null;
  me: Me | null;
  contexts: MeContexts | null;
  login: () => void;
  logout: () => void;
  register: (intent: SignupIntentType) => void;
  resetPassword: () => void;
  manageAccount: () => void;
  retry: () => void;
};

const RealAuthCtx = createContext<RealAuthCtxT | null>(null);
export const useRealAuth = (): RealAuthCtxT => {
  const ctx = useContext(RealAuthCtx);
  if (!ctx) throw new Error('useRealAuth() used outside <AuthProvider>.');
  return ctx;
};

async function fetchJson<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`${path} responded ${res.status}`);
  const body = (await res.json()) as { data: T };
  return body.data;
}

async function postJson<T>(path: string, accessToken: string, payload: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`${path} responded ${res.status}`);
  const body = (await res.json()) as { data: T };
  return body.data;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [contexts, setContexts] = useState<MeContexts | null>(null);
  const ran = useRef(false);

  const loadContexts = async (u: User) => {
    let [meData, ctxData] = await Promise.all([
      fetchJson<Me>('/me', u.access_token),
      fetchJson<MeContexts>('/me/contexts', u.access_token),
    ]);
    // Recorded at most once per signup choice: takeSignupIntent() clears the
    // stored value as soon as it's read, so a stale intent can never be
    // replayed on a later, unrelated sign-in. Never grants a role — see
    // UsersService.setRegistrationType.
    const intent = takeSignupIntent();
    if (intent && meData.registrationType !== intent) {
      try {
        meData = await postJson<Me>('/me/registration-intent', u.access_token, { type: intent });
      } catch (e) {
        console.error('Recording the signup choice failed (non-fatal):', e);
      }
    }
    setMe(meData);
    setContexts(ctxData);
    setUser(u);
    setStatus('authenticated');
  };

  const run = async () => {
    setStatus('loading');
    try {
      if (window.location.pathname === CALLBACK_PATH) {
        setStatus('callback');
        const returnTo = await handleCallback();
        const u = await getUser();
        if (!u) { setStatus('unauthenticated'); return; }
        window.history.replaceState(null, '', returnTo || '/');
        await loadContexts(u);
        return;
      }
      const u = await getUser();
      if (!u || u.expired) { setStatus('unauthenticated'); return; }
      await loadContexts(u);
    } catch (e) {
      console.error('Authentication check failed:', e);
      // The identity provider or backend is unreachable — per the
      // Infrastructure Interruption Protocol this must never be treated
      // as "signed out" (which would silently fall through to a route
      // that lets the visitor in some other way) or papered over as
      // success. It is its own, explicit state.
      setStatus('unavailable');
    }
  };

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void run();
  }, []);

  // automaticSilentRenew (oidc.ts) renews the access token in the background
  // via the refresh token before it expires; without this listener the live
  // `user` here would keep the original, soon-to-expire access_token forever,
  // and every real backend call from an open tab would eventually 401.
  useEffect(() => {
    const onUserLoaded = (u: User) => setUser(u);
    const onSilentRenewError = (e: Error) => console.error('Silent token renewal failed:', e);
    userManager.events.addUserLoaded(onUserLoaded);
    userManager.events.addSilentRenewError(onSilentRenewError);
    return () => {
      userManager.events.removeUserLoaded(onUserLoaded);
      userManager.events.removeSilentRenewError(onSilentRenewError);
    };
  }, []);

  const ctx: RealAuthCtxT = {
    status,
    user,
    me,
    contexts,
    login: () => { void startLogin(window.location.pathname + window.location.search); },
    logout: () => {
      if (!user) return;
      setStatus('loading');
      void endSession(user).finally(() => {
        setUser(null); setMe(null); setContexts(null); setStatus('unauthenticated');
        window.history.replaceState(null, '', '/');
      });
    },
    register: (intent) => {
      setSignupIntent(intent);
      void startRegister(window.location.pathname + window.location.search);
    },
    resetPassword: () => { window.location.href = resetPasswordUrl(); },
    manageAccount: () => { window.open(accountConsoleUrl(), '_blank', 'noopener'); },
    retry: () => { void run(); },
  };

  return <RealAuthCtx.Provider value={ctx}>{children}</RealAuthCtx.Provider>;
}
