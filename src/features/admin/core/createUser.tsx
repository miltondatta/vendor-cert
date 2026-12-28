/* Creating a platform user, and following a creation that is not finished.
   Nobody enters a password here: the person proves the address and chooses
   one through the link Keycloak emails. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Button, Field, Select, TextInput, Textarea, cx } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { ApiError, apiPost } from '@/services/auth/apiClient';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { AdminHeader, ConfirmDialog, Panel, TableSkeleton, useAdmin, type Toast } from '@/features/admin/core/kit';
import type { PlatformRole } from '@/features/admin/core/roles';

export type Provisioning = {
  userId: string; status: 'pending' | 'completed' | 'cancelled'; roleName: string; notes: string | null;
  identityCreatedAt: string | null; roleAssignedAt: string | null; emailSentAt: string | null; createdAt: string;
  lastError: 'identity' | 'role' | 'email' | 'account_blocked' | 'address_taken' | null; attempts: number; nextAttemptAt: string | null;
};
const PROBLEM: Record<NonNullable<Provisioning['lastError']>, string> = {
  identity: 'The sign-in account could not be created in Keycloak.',
  role: 'The role could not be assigned in Keycloak.',
  email: 'The account is ready, but the setup email could not be sent.',
  account_blocked: 'The account is suspended or deactivated, so no setup email is sent.',
  address_taken: 'Someone registered this address before the account was ready, so the role was not given.',
};

/** Success wording only when everything is really done. */
function announce(state: Provisioning, toast: Toast, done: string) {
  if (state.status === 'completed') toast({ tone: 'success', title: done, body: 'Keycloak accepted the setup email. The link works for seven days.' });
  else toast({ tone: 'warning', title: 'Not finished yet', body: `${state.lastError ? PROBLEM[state.lastError] : ''} Nobody can sign in with this account until it is.`.trim() });
}

type Form = { firstName: string; lastName: string; email: string; phone: string; roleId: string; notes: string };
const EMPTY: Form = { firstName: '', lastName: '', email: '', phone: '', roleId: '', notes: '' };

export function CreateUserPage() {
  const { go, toast } = useAdmin();
  const { user } = useRealAuth();
  const roles = useApi<PlatformRole[]>('/platform-admin/platform-roles');
  const [f, setF] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState<{ message: string; conflict: boolean } | null>(null);

  const offered = roles.data?.filter((r) => r.canCreateWith) ?? [];
  const role = offered.find((r) => r.id === f.roleId);
  const errors: Partial<Record<keyof Form, string>> = {
    ...(f.firstName.trim() ? {} : { firstName: 'Enter the first name' }),
    ...(f.lastName.trim() ? {} : { lastName: 'Enter the last name' }),
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) ? {} : { email: 'Enter a valid email address' }),
    ...(!f.phone.trim() || /^\+?[0-9][0-9 ().-]{5,24}$/.test(f.phone.trim()) ? {} : { phone: 'Enter a valid phone number' }),
    ...(role ? {} : { roleId: 'Choose a role' }),
  };
  const set = (key: keyof Form) => (value: string) => { setF((x) => ({ ...x, [key]: value })); setFailed(null); };
  const back = { label: 'All users', onClick: () => go({ name: 'users' }) };

  const create = async () => {
    if (!user) return;
    setBusy(true); setFailed(null);
    try {
      const state = await apiPost<Provisioning>('/platform-admin/users', user.access_token, Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)));
      announce(state, toast, 'Account created');
      go({ name: 'user', id: state.userId });
    } catch (e) {
      setFailed({ message: e instanceof Error ? e.message : 'Try again.', conflict: e instanceof ApiError && e.status === 409 });
    } finally { setBusy(false); setConfirming(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true);
    if (Object.keys(errors).length) return;
    if (role?.protected) setConfirming(true); else void create();
  };
  const text = (key: 'firstName' | 'lastName' | 'email' | 'phone', label: string, max: number, extra: { type?: string; hint?: string; optional?: boolean } = {}) => (
    <Field label={label} htmlFor={`cu-${key}`} required={!extra.optional} optional={extra.optional} hint={extra.hint} error={touched ? errors[key] : undefined}>
      <TextInput id={`cu-${key}`} type={extra.type ?? 'text'} maxLength={max} autoComplete="off" value={f[key]} invalid={touched && !!errors[key]} onChange={(e) => set(key)(e.target.value)} />
    </Field>
  );

  return (
    <>
      <AdminHeader back={back} title="Create platform user" description="For VCS staff. Academy and Corporate members are added by their own organization, and Candidates sign up themselves." />
      <form onSubmit={submit} noValidate className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Account">
          <div className="grid gap-4 sm:grid-cols-2">
            {failed && <div className="sm:col-span-2"><Alert tone="error" title="The account was not created" action={failed.conflict ? <Button type="button" size="sm" variant="outline" onClick={() => go({ name: 'ext', section: 'roles', view: 'assign', filter: { q: f.email.trim() } })}>Find existing account</Button> : undefined}>{failed.message}</Alert></div>}
            {roles.error && <div className="sm:col-span-2"><Alert tone="error" title="Couldn’t load the roles" action={<Button type="button" size="sm" variant="outline" onClick={() => void roles.reload()}>Try again</Button>}>{roles.error.message}</Alert></div>}
            {text('firstName', 'First name', 100)}
            {text('lastName', 'Last name', 100)}
            {text('email', 'Email', 254, { type: 'email', hint: 'The setup link goes to this address, and it becomes the sign-in name.' })}
            {text('phone', 'Phone', 25, { type: 'tel', optional: true })}
            <Field label="Platform role" htmlFor="cu-role" required hint={role?.description ?? 'Only roles you may assign are listed.'} error={touched ? errors.roleId : undefined} className="sm:col-span-2">
              <Select id="cu-role" value={f.roleId || null} onChange={set('roleId')} disabled={!roles.data} invalid={touched && !!errors.roleId} placeholder={roles.data ? 'Choose a role' : 'Loading…'} options={offered.map((r) => ({ value: r.id, label: r.protected ? `${r.name} (protected)` : r.name }))} />
            </Field>
            <Field label="Administrative notes" htmlFor="cu-notes" optional hint="Seen by administrators only." className="sm:col-span-2">
              <Textarea id="cu-notes" rows={3} maxLength={1000} value={f.notes} onChange={(e) => set('notes')(e.target.value)} />
            </Field>
          </div>
          <div className="mt-6 flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={back.onClick}>Cancel</Button><Button type="submit" loading={busy}>Create user</Button></div>
        </Panel>
        <Panel title="What happens next" className="h-fit">
          <ol className="list-decimal space-y-2 ps-4 text-[13px] text-ink-2">
            <li>VCS creates the sign-in account in Keycloak and assigns the role.</li>
            <li>Keycloak emails a setup link that works for seven days.</li>
            <li>The person confirms the address and chooses a password. You never see it.</li>
            <li>The account stays Invited until they sign in for the first time.</li>
          </ol>
        </Panel>
      </form>
      {confirming && role && <ConfirmDialog open onClose={() => setConfirming(false)} onConfirm={create} icon="shield" tone="warning" title={`Create a ${role.name}?`} confirmLabel="Create user"
        body={<><b className="font-semibold text-ink">{f.firstName} {f.lastName}</b> ({f.email.trim()}) will hold a protected role.</>} consequences={[role.description ?? role.name, 'Check the address: whoever opens the link at this address gets the account.']} />}
    </>
  );
}

/** Shown on the account's own page for accounts created above. */
export function ProvisioningPanel({ userId, invited, onDone }: { userId: string; invited: boolean; onDone: () => void }) {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const { data, error, reload } = useApi<Provisioning>(`/platform-admin/users/${userId}/provisioning`);
  const [busy, setBusy] = useState(false);
  if (!data) return error ? <Alert tone="error" title="Couldn’t load the account setup" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert> : <TableSkeleton rows={2} cols={3} />;

  const retry = async () => {
    if (!user) return;
    setBusy(true);
    try {
      announce(await apiPost<Provisioning>(`/platform-admin/users/${userId}/provisioning/retry`, user.access_token), toast, 'Setup link sent');
      onDone();
    } catch (e) { toast({ tone: 'error', title: 'No setup link was sent', body: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(false); void reload(); }
  };
  const steps: [string, string | null][] = [['Sign-in account created', data.identityCreatedAt], [`${data.roleName} assigned in Keycloak`, data.roleAssignedAt], ['Setup email sent', data.emailSentAt]];
  return (
    <Panel title="Account setup" actions={invited && data.status !== 'cancelled' ? <Button size="sm" variant="outline" leftIcon="mail" loading={busy} onClick={() => void retry()}>{data.status === 'completed' ? 'Send a new setup link' : 'Try again now'}</Button> : undefined}>
      {data.status !== 'completed' && data.lastError && <div className="mb-4"><Alert tone={data.status === 'cancelled' ? 'error' : 'warning'} title={data.status === 'cancelled' ? 'Setup was stopped' : 'Setup is not finished'}>{PROBLEM[data.lastError]} {data.status === 'pending' && (data.nextAttemptAt ? `VCS tries again after ${dateTime(data.nextAttemptAt)}.` : 'VCS does not try again by itself.')}</Alert></div>}
      <ul className="space-y-2">{steps.map(([label, at]) => (
        <li key={label} className="flex items-center gap-2 text-[14px]"><Icon name={at ? 'check-circle' : 'clock'} size={16} className={cx(at ? 'text-success-700' : 'text-ink-3')} />{label}<span className="text-[13px] text-ink-3">{dateTime(at, 'Not yet')}</span></li>))}
      </ul>
      {data.notes && <p className="mt-4 text-[13px] text-ink-2"><b className="font-semibold text-ink">Notes: </b>{data.notes}</p>}
    </Panel>
  );
}

/** On the user list, so an unfinished creation is not forgotten. */
export function UnfinishedCreations() {
  const { go } = useAdmin();
  const { data } = useApi<(Provisioning & { email: string })[]>('/platform-admin/user-provisioning');
  if (!data?.length) return null;
  return (
    <div className="mb-4"><Alert tone="warning" title={data.length === 1 ? 'One new account is not ready yet' : `${data.length} new accounts are not ready yet`}>
      <span className="flex flex-wrap gap-x-3 gap-y-1">{data.map((j) => <button key={j.userId} className="cursor-pointer font-medium underline" onClick={() => go({ name: 'user', id: j.userId })}>{j.email}</button>)}</span>
    </Alert></div>
  );
}
