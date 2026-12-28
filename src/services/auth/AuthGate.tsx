/* Authentication Audit, Part C — the screen shown before any real Keycloak
   session exists. There is no password field here: "Sign in" and "Create
   account" both hand off to Keycloak's own hosted pages (Authorization
   Code + PKCE, then Part D's JWT verification on the backend). */
import type { ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';
import { useRealAuth } from './AuthProvider';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-app px-4 text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <div className="mb-8"><BrandMark sub="Certification Preparation Marketplace" /></div>
      <div className="w-full max-w-[420px] rounded-card border border-line bg-surface p-8 text-center shadow-card">{children}</div>
    </div>
  );
}

export function AuthLoading({ label }: { label: string }) {
  return (
    <Shell>
      <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-brand" aria-hidden="true" />
      <p className="text-[14px] text-ink-2">{label}</p>
    </Shell>
  );
}

export function SignInScreen() {
  const { login, register, resetPassword } = useRealAuth();
  return (
    <Shell>
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-dark"><Icon name="lock" size={26} /></span>
      <h1 className="text-[22px] font-semibold tracking-tight">Sign in to continue</h1>
      <p className="mt-2 text-[14px] leading-6 text-ink-2">Every VCS workspace — marketplace, Academy, corporate and platform administration — requires a real, signed-in account. You'll be taken to our identity provider to sign in securely.</p>
      <Button className="mt-6 w-full" onClick={login}>Continue to sign in</Button>
      <Button variant="link" className="mt-3" onClick={resetPassword}>Forgot your password?</Button>
      <div className="mt-5 border-t border-line pt-5 text-left">
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3">New here? Create an account</p>
        <Button variant="outline" className="w-full justify-start" leftIcon="user" onClick={() => register('candidate')}>Sign up as Candidate</Button>
        <Button variant="outline" className="mt-2 w-full justify-start" leftIcon="building" onClick={() => register('company_academy')}>Sign up as Company / Academy</Button>
        <p className="mt-2 text-[12px] leading-5 text-ink-3">Either way you create one real account with Keycloak. Choosing Company/Academy lets you apply to register your organization afterward — it does not grant Academy or Corporate access by itself; a Platform Admin still reviews and approves every organization.</p>
      </div>
      <p className="mt-5 text-[12px] text-ink-3">Sign-in and account creation are handled by Keycloak, VCS's identity provider — VCS never sees or stores your password.</p>
    </Shell>
  );
}

export function AuthUnavailableScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <Shell>
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-warning-50 text-warning-700"><Icon name="alert" size={26} /></span>
      <h1 className="text-[22px] font-semibold tracking-tight">Sign-in is temporarily unavailable</h1>
      <p className="mt-2 text-[14px] leading-6 text-ink-2">We couldn't reach the identity provider or the VCS API. No action is needed from you — this is not a sign-out. Please try again in a moment.</p>
      <Button className="mt-6 w-full" onClick={onRetry} leftIcon="refresh">Try again</Button>
    </Shell>
  );
}

/** Keycloak accepted the sign-in; VCS does not admit the account. */
export function AccountDeniedScreen() {
  const { deniedReason, logout, retry } = useRealAuth();
  return (
    <Shell>
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-error-50 text-error-700"><Icon name="lock" size={26} /></span>
      <h1 className="text-[22px] font-semibold tracking-tight">You can’t open VCS with this account</h1>
      <p className="mt-2 text-[14px] leading-6 text-ink-2">{deniedReason}</p>
      <p className="mt-2 text-[14px] leading-6 text-ink-2">If you think this is a mistake, contact VCS support or your organization’s administrator.</p>
      <Button className="mt-6 w-full" onClick={logout} leftIcon="logout">Sign out</Button>
      <Button variant="outline" className="mt-2 w-full" onClick={retry} leftIcon="refresh">Check again</Button>
    </Shell>
  );
}
