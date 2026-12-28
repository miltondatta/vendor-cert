/* User Management: shapes returned by /platform-admin/users, the account
   status vocabulary, and the dialogs that change an account. Every action
   is decided again by the backend; these screens only avoid offering what
   it would refuse. */
import { useState } from 'react';
import type { IconName } from '@/components/icons';
import { Alert, Badge, Button, Field, Modal, TextInput, type Tone } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiDelete, apiPatch, apiPost } from '@/services/auth/apiClient';
import { OUTCOME, type IdentityProviderOutcome } from '@/services/auth/accountStatus';
import { ConfirmDialog, useAdmin, type UserDialog, type UserStatusKey } from '@/features/admin/core/kit';

export type Person = { id: string; email: string; firstName: string | null; lastName: string | null; displayName: string | null };
export type UserRow = Person & {
  status: Exclude<UserStatusKey, 'deleted'>; registrationType: 'candidate' | 'company_academy' | null;
  lastLoginAt: string | null; lastActivityAt: string | null; createdAt: string; deletedAt: string | null;
  platformRoles: string[]; organizations: { type: 'academy' | 'corporate'; id: string; name: string; status: string }[];
};
export type AccountAction = UserDialog;
export type UserDetail = Omit<UserRow, 'platformRoles' | 'organizations'> & {
  authProviderId: string | null; emailVerifiedAt: string | null; profileImageUrl: string | null; phone: string | null;
  statusReason: string | null; statusChangedAt: string | null; statusChangedBy: Person | null; deletedBy: Person | null;
  updatedAt: string; actions: AccountAction[]; identityProviderConnected: boolean; /** Created in Create platform user. */ provisioned: boolean;
};
export type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };

export const nameOf = (u: Omit<Person, 'id'>) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email;
export const REGISTRATION_LABEL = { candidate: 'Candidate', company_academy: 'Company / Academy' } as const;

export const STATUS: Record<UserStatusKey, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'success' },
  pending: { label: 'Invited', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'error' },
  inactive: { label: 'Deactivated', tone: 'neutral' },
  deleted: { label: 'Deleted', tone: 'neutral' },
};
export const statusOf = (u: { status: UserStatusKey; deletedAt: string | null }): UserStatusKey => (u.deletedAt ? 'deleted' : u.status);
export const StatusBadge = ({ s }: { s: UserStatusKey }) => <Badge tone={STATUS[s].tone} dot>{STATUS[s].label}</Badge>;

type Confirmed = Exclude<UserDialog, 'edit'>;
export const ACTIONS: Record<Confirmed, { label: string; icon: IconName; danger?: boolean; tone: 'error' | 'warning' | 'success'; question: string; done: string; reason?: 'required' | 'optional'; consequences: string[] }> = {
  activate: { label: 'Activate account', icon: 'check-circle', tone: 'success', question: 'Activate this account?', done: 'Account activated', reason: 'optional', consequences: ['The person can sign in again.', 'Organization memberships and roles stay as they are now.'] },
  deactivate: { label: 'Deactivate account', icon: 'x-circle', tone: 'warning', question: 'Deactivate this account?', done: 'Account deactivated', reason: 'optional', consequences: ['The person is signed out everywhere and can’t sign in.', 'Memberships, purchases, exam attempts, certificates and audit history are kept.', 'An administrator can activate the account again.'] },
  suspend: { label: 'Suspend account', icon: 'lock', danger: true, tone: 'error', question: 'Suspend this account?', done: 'Account suspended', reason: 'optional', consequences: ['The person is signed out everywhere and can’t sign in to VCS or any organization workspace.', 'Memberships, purchases and exam history are kept unchanged.'] },
  reactivate: { label: 'Reactivate account', icon: 'refresh', tone: 'success', question: 'Reactivate this account?', done: 'Account reactivated', reason: 'optional', consequences: ['The person can sign in again.', 'Each organization membership keeps its own status; none is reactivated.'] },
  delete: { label: 'Delete account', icon: 'trash', danger: true, tone: 'error', question: 'Delete this account?', done: 'Account deleted', reason: 'required', consequences: ['The person is signed out everywhere and can’t sign in.', 'Their roles are removed, memberships end and open invitations are revoked.', 'Exam, certificate, purchase and audit history is kept.', 'The email address stays reserved. A Super Admin can restore the account, without its roles.'] },
  restore: { label: 'Restore account', icon: 'refresh', tone: 'success', question: 'Restore this account?', done: 'Account restored', reason: 'required', consequences: ['The account comes back as Deactivated. Activate it separately to allow sign-in.', 'No role or membership comes back.'] },
  reset_password: { label: 'Send password reset link', icon: 'mail', tone: 'warning', question: 'Send a password reset link?', done: 'Password reset link sent', consequences: ['Keycloak emails a link that works for one hour. The person chooses the new password.', 'Neither you nor VCS sees the link or the password.', 'The current password keeps working until it is changed.'] },
  revoke_sessions: { label: 'Sign out everywhere', icon: 'logout', tone: 'warning', question: 'End all sessions?', done: 'Sessions ended in VCS', consequences: ['The person is signed out of VCS everywhere, from their next request.', 'They can sign in again. Suspend the account to prevent that.'] },
};

const send = (u: Person, action: Confirmed, token: string, reason: string) => {
  const path = `/platform-admin/users/${u.id}`;
  const body = reason ? { reason } : {};
  if (action === 'delete') return apiDelete<{ identityProvider?: IdentityProviderOutcome | null }>(path, token, body);
  const route = { reset_password: 'password-reset', revoke_sessions: 'revoke-sessions' }[action as string] ?? action;
  return apiPost<{ identityProvider?: IdentityProviderOutcome | null }>(`${path}/${route}`, token, ACTIONS[action].reason ? body : {});
};

/** One account, or several for a bulk action. Stays open with the reason when nothing could be done. */
export function AccountActionDialog({ action, users, onDone, onClose }: { action: Confirmed; users: Person[]; onDone: () => void; onClose: () => void }) {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const copy = ACTIONS[action];
  const many = users.length > 1;

  const run = async (reason: string) => {
    if (!user) throw new Error('Sign in again to continue.');
    const results = await Promise.allSettled(users.map((u) => send(u, action, user.access_token, reason)));
    const refused = results.flatMap((r, i) => (r.status === 'rejected' ? [`${nameOf(users[i])}: ${r.reason instanceof Error ? r.reason.message : 'failed'}`] : []));
    if (refused.length === users.length) throw new Error(many ? refused.join(' ') : refused[0].slice(nameOf(users[0]).length + 2));
    const outcomes = results.flatMap((r) => (r.status === 'fulfilled' && r.value?.identityProvider ? [r.value.identityProvider] : []));
    const outcome = (['not_connected', 'pending', 'no_identity', 'confirmed'] as const).find((o) => outcomes.includes(o));
    toast({
      tone: refused.length ? 'warning' : outcome ? OUTCOME[outcome].tone : 'success',
      title: many ? `${copy.done}: ${users.length - refused.length} of ${users.length}` : copy.done,
      body: [outcome && OUTCOME[outcome].text, ...refused].filter(Boolean).join(' ') || undefined,
    });
    onDone();
    onClose();
  };

  return (
    <ConfirmDialog open onClose={onClose} title={copy.question} icon={copy.icon} tone={copy.tone} destructive={copy.danger} confirmLabel={copy.label} reason={copy.reason}
      body={many ? <>This applies to <b className="font-semibold text-ink">{users.length} accounts</b>: {users.map(nameOf).join(', ')}.</> : <>This applies to <b className="font-semibold text-ink">{nameOf(users[0])}</b> ({users[0].email}).</>}
      consequences={copy.consequences} onConfirm={run} />
  );
}

export function EditUserDialog({ u, onDone, onClose }: { u: UserDetail; onDone: () => void; onClose: () => void }) {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const before = { firstName: u.firstName ?? '', lastName: u.lastName ?? '', displayName: u.displayName ?? '', profileImageUrl: u.profileImageUrl ?? '' };
  const [f, setF] = useState(before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!user) return;
    const changes: Record<string, string | null> = {};
    for (const key of ['firstName', 'lastName'] as const) if (f[key].trim() !== before[key]) changes[key] = f[key].trim();
    for (const key of ['displayName', 'profileImageUrl'] as const) if (f[key].trim() !== before[key]) changes[key] = f[key].trim() || null;
    if (!Object.keys(changes).length) { onClose(); return; }
    setBusy(true); setError('');
    try {
      const { identityProvider } = await apiPatch<{ identityProvider: IdentityProviderOutcome | null }>(`/platform-admin/users/${u.id}`, user.access_token, changes);
      const renamed = 'firstName' in changes || 'lastName' in changes;
      toast({ tone: renamed && identityProvider ? OUTCOME[identityProvider].tone : 'success', title: 'Profile saved', body: renamed && identityProvider ? OUTCOME[identityProvider].text : undefined });
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
      setBusy(false);
    }
  };
  const field = (key: keyof typeof f, label: string, max: number, optional = false) => (
    <Field label={label} htmlFor={`eu-${key}`} optional={optional} className={optional ? 'sm:col-span-2' : undefined}><TextInput id={`eu-${key}`} maxLength={max} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></Field>
  );
  return (
    <Modal open onClose={onClose} title={`Edit ${nameOf(u)}`} size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={() => void save()}>Save changes</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><Alert tone="error" title="Couldn’t save">{error}</Alert></div>}
        {field('firstName', 'First name', 100)}
        {field('lastName', 'Last name', 100)}
        {field('displayName', 'Display name', 150, true)}
        {field('profileImageUrl', 'Profile image URL', 2000, true)}
        <p className="text-[13px] text-ink-3 sm:col-span-2">Email, status, roles and the Keycloak identity can’t be changed here. The person changes their own email in Keycloak.</p>
      </div>
    </Modal>
  );
}
