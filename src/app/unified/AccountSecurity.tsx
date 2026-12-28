/* The signed-in person's own account: profile, password and sessions.
   Password and two-step verification live in Keycloak: changing or
   recovering a password always happens on Keycloak's page, and no password
   is ever typed into VCS. */
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Skeleton, TextInput } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiPatch, apiPost } from '@/services/auth/apiClient';
import { OUTCOME, dateTime, type AccountSecurityInfo, type IdentityProviderOutcome } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { SessionList } from '@/app/unified/SessionList';
import type { UnifiedT } from '@/app/unified/embed';

type Profile = { email: string; emailVerifiedAt: string | null; firstName: string | null; lastName: string | null; displayName: string | null; profileImageUrl: string | null };

export function AccountSecurity({ account }: { account: UnifiedT }) {
  const { changePassword, resetPassword, manageAccount } = useRealAuth();
  const security = useApi<AccountSecurityInfo>('/me/security');
  return (
    <div className="space-y-4">
      <OwnProfile />
      <Card>
        <h2 className="text-[16px] font-semibold">Password and two-step verification</h2>
        <p className="mt-1 text-[14px] text-ink-2">Keycloak, our identity provider, keeps your password. You’ll be asked for your current password, then for a new one that meets its rules, and brought back here.</p>
        {security.data?.passwordSetAt && <p className="mt-2 text-[13px] text-ink-3">Password last changed {dateTime(security.data.passwordSetAt)}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button leftIcon="lock" onClick={changePassword}>Change password</Button>
          <Button variant="outline" onClick={resetPassword}>Forgot current password</Button>
          <Button variant="outline" leftIcon="external" onClick={manageAccount}>Two-step verification</Button>
        </div>
      </Card>
      <Sessions security={security} onSignOut={account.signOut} />
    </div>
  );
}

function OwnProfile() {
  const { user } = useRealAuth();
  const { data, error, reload } = useApi<Profile>('/me/profile');
  const [f, setF] = useState({ firstName: '', lastName: '', displayName: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; title: string; body: string } | null>(null);
  useEffect(() => { if (data) setF({ firstName: data.firstName ?? '', lastName: data.lastName ?? '', displayName: data.displayName ?? '' }); }, [data]);

  const save = async () => {
    if (!user || !data) return;
    const changes: Record<string, string | null> = {};
    if (f.firstName.trim() !== (data.firstName ?? '')) changes.firstName = f.firstName.trim();
    if (f.lastName.trim() !== (data.lastName ?? '')) changes.lastName = f.lastName.trim();
    if (f.displayName.trim() !== (data.displayName ?? '')) changes.displayName = f.displayName.trim() || null;
    if (!Object.keys(changes).length) { setMessage(null); return; }
    setBusy(true);
    try {
      await apiPatch('/me/profile', user.access_token, changes);
      await reload();
      setMessage({ tone: 'success', title: 'Profile saved', body: 'Menus show your new name after the page is next loaded.' });
    } catch (e) {
      setMessage({ tone: 'error', title: 'Profile not saved', body: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-[16px] font-semibold">Your profile</h2>
      {error && !data ? <div className="mt-3"><Alert tone="error" title="Couldn’t load your profile" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert></div>
        : !data ? <Skeleton className="mt-3 h-24 w-full" /> : <>
          <p className="mt-1 text-[14px] text-ink-2 [overflow-wrap:anywhere]">Signed in as <b className="font-semibold">{data.email}</b>{data.emailVerifiedAt ? ' (verified)' : ' (not verified)'}. Your email address is part of your Keycloak sign-in and can’t be changed here.</p>
          {message && <div className="mt-3"><Alert tone={message.tone} title={message.title}>{message.body}</Alert></div>}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="First name" htmlFor="me-first"><TextInput id="me-first" autoComplete="given-name" maxLength={100} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
            <Field label="Last name" htmlFor="me-last"><TextInput id="me-last" autoComplete="family-name" maxLength={100} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
            <Field label="Display name" htmlFor="me-display" optional><TextInput id="me-display" maxLength={150} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
          </div>
          <Button className="mt-4" loading={busy} onClick={() => void save()}>Save profile</Button>
        </>}
    </Card>
  );
}

function Sessions({ security, onSignOut }: { security: ReturnType<typeof useApi<AccountSecurityInfo>>; onSignOut: () => void }) {
  const { user } = useRealAuth();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [outcome, setOutcome] = useState<IdentityProviderOutcome | null>(null);
  const { data, error, reload } = security;

  const revoke = async () => {
    if (!user) return;
    setBusy(true); setFailed('');
    try {
      const result = await apiPost<{ identityProvider: IdentityProviderOutcome }>('/me/sessions/revoke', user.access_token, {});
      setOutcome(result.identityProvider);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false); setAsking(false);
    }
  };

  return (
    <Card>
      <h2 className="text-[16px] font-semibold">Active sessions</h2>
      <div className="mt-2">
        {outcome ? (
          <Alert tone={OUTCOME[outcome].tone} title="Earlier sign-ins no longer work in VCS" action={<Button size="sm" onClick={onSignOut}>Continue to sign in</Button>}>{OUTCOME[outcome].text}</Alert>
        ) : <>
          {error ? <Alert tone="warning" title="Sessions can’t be shown right now" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert>
            : data ? <SessionList info={data} /> : <Skeleton className="h-12 w-full" />}
          {failed && <div className="mt-3"><Alert tone="error" title="Nothing was signed out">{failed}</Alert></div>}
          {asking ? (
            <div className="mt-4 rounded-control border border-line bg-surface-2 p-3 text-[14px]">
              <p>Sign out everywhere, including this browser? You can sign in again at once.</p>
              <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="destructive" loading={busy} onClick={() => void revoke()}>Sign out everywhere</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button></div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setAsking(true)}>Sign out everywhere</Button>
              <Button variant="outline" leftIcon="logout" onClick={onSignOut}>Sign out here</Button>
            </div>
          )}
        </>}
      </div>
    </Card>
  );
}
