/* One person's platform roles: what they hold, giving another, taking one
   away. Used on the user's own page and in Role & Permission Management.
   The backend decides what is offered here and checks every change again. */
import { useState } from 'react';
import { Alert, Badge, Button, EmptyState, Pagination, Select } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { accessFor } from '@/services/auth/access';
import { apiDelete, apiPost } from '@/services/auth/apiClient';
import { OUTCOME, dateTime, type IdentityProviderOutcome } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { ConfirmDialog, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { nameOf, type Paginated, type Person } from '@/features/admin/core/userActions';

export type RoleOptions = {
  reason: string | null; assignmentReason: string | null;
  current: { id: string; roleId: string; roleName: string; protected: boolean; assignedAt: string; canRevoke: boolean; inKeycloak: boolean | null }[];
  assignable: { roleId: string; name: string; description: string | null; protected: boolean }[];
};
export type RoleEvent = { id: string; event: 'assigned' | 'revoked' | 'refused'; attempted: 'assign' | 'revoke'; roleName: string | null; reason: string | null; userId: string | null; user: Person | null; actor: Person | null; createdAt: string };

/** Hides what the backend would refuse to everyone but Super Admin and Platform Admin. */
export function useCanManageRoles(): boolean {
  const { contexts } = useRealAuth();
  return contexts ? accessFor(contexts).canSeeAdminSection('roles') : false;
}

export const ProtectedBadge = () => <Badge tone="warning">Protected</Badge>;
export const KeycloakBadge = ({ v }: { v: boolean | null }) => (
  <Badge tone={v ? 'success' : v === false ? 'warning' : 'neutral'}>{v ? 'In Keycloak' : v === false ? 'Missing in Keycloak' : 'Keycloak not checked'}</Badge>
);

type Change = { kind: 'assign' | 'revoke'; id: string; name: string; protected: boolean };

export function RoleManager({ person, onChanged }: { person: Person; onChanged?: () => void }) {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const { data, error, reload } = useApi<RoleOptions>(`/platform-admin/platform-roles/users/${person.id}`);
  const [pick, setPick] = useState('');
  const [change, setChange] = useState<Change | null>(null);

  if (!data) return error ? <Alert tone="error" title="Couldn’t load the roles" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert> : <TableSkeleton rows={2} cols={3} />;
  const chosen = data.assignable.find((r) => r.roleId === pick);

  const run = async (reason: string) => {
    if (!user || !change) throw new Error('Sign in again to continue.');
    const path = `/platform/users/${person.id}/roles`;
    const why = reason ? { reason } : {};
    const { identityProvider } = change.kind === 'assign'
      ? await apiPost<{ identityProvider: IdentityProviderOutcome | null }>(path, user.access_token, { roleId: change.id, ...why })
      : await apiDelete<{ identityProvider: IdentityProviderOutcome | null }>(`${path}/${change.id}`, user.access_token, why);
    toast({
      tone: identityProvider ? OUTCOME[identityProvider].tone : 'info',
      title: !identityProvider ? `${nameOf(person)} already had this role` : change.kind === 'assign' ? `${change.name} assigned` : `${change.name} revoked`,
      body: identityProvider ? OUTCOME[identityProvider].text : undefined,
    });
    setChange(null); setPick('');
    void reload();
    onChanged?.();
  };

  return (
    <div className="space-y-4">
      {data.reason && <Alert tone="info" title="You can’t change these roles">{data.reason}</Alert>}
      {!data.current.length ? <EmptyState compact icon="key" title="No platform role" body="This account has no access to Platform Administration." /> : (
        <ul className="divide-y divide-line rounded-control border border-line">
          {data.current.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <span className="text-[14px] font-medium">{r.roleName}</span>
              {r.protected && <ProtectedBadge />}
              <KeycloakBadge v={r.inKeycloak} />
              <span className="text-[13px] text-ink-3">Since {dateTime(r.assignedAt)}</span>
              {r.canRevoke && <Button size="sm" variant="destructive" className="ms-auto" onClick={() => setChange({ kind: 'revoke', id: r.id, name: r.roleName, protected: r.protected })}>Revoke</Button>}
            </li>))}
        </ul>
      )}
      {!data.reason && (data.assignable.length > 0 ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="rm-role" className="mb-1 block text-[13px] font-medium text-ink">Assign another role</label>
            <Select id="rm-role" value={pick || null} onChange={setPick} placeholder="Choose a role" options={data.assignable.map((r) => ({ value: r.roleId, label: r.protected ? `${r.name} (protected)` : r.name, hint: r.description ?? undefined }))} />
          </div>
          <Button disabled={!chosen} onClick={() => chosen && setChange({ kind: 'assign', id: chosen.roleId, name: chosen.name, protected: chosen.protected })}>Assign role</Button>
        </div>
      ) : <p className="text-[13px] text-ink-3">{data.assignmentReason ?? 'There is no other role you can assign to this person.'}</p>)}
      {change && (
        <ConfirmDialog open onClose={() => setChange(null)} onConfirm={run} reason="optional" destructive={change.kind === 'revoke'}
          icon={change.kind === 'revoke' ? 'x-circle' : 'shield'} tone={change.kind === 'revoke' ? 'error' : change.protected ? 'warning' : 'brand'}
          title={change.kind === 'assign' ? `Assign ${change.name}?` : `Revoke ${change.name}?`} confirmLabel={change.kind === 'assign' ? 'Assign role' : 'Revoke role'}
          body={<>This applies to <b className="font-semibold text-ink">{nameOf(person)}</b> ({person.email}).</>}
          consequences={change.kind === 'assign'
            ? [...(change.protected ? [`${change.name} is a protected role with privileged access to the platform.`] : []), 'The person gets the permissions of this role. Their account and other roles stay as they are.', 'If the person is signed in, it can take up to five minutes or a new sign-in before every screen shows it.']
            : ['VCS stops honouring this role from the person’s next request.', 'Their account, other roles and history stay as they are.']} />
      )}
    </div>
  );
}

const EVENT = { assigned: { label: 'Assigned', tone: 'success' }, revoked: { label: 'Revoked', tone: 'neutral' }, refused: { label: 'Refused', tone: 'error' } } as const;

/** Newest first. Without `userId` it covers everyone. */
export function RoleHistory({ userId, role, event, includeMissing, onMissing }: { userId?: string; role?: string; event?: string; includeMissing?: boolean; onMissing?: (n: number) => React.ReactNode }) {
  const { go } = useAdmin();
  const [page, setPage] = useState(1);
  const q = new URLSearchParams({ page: String(page), pageSize: userId ? '10' : '20' });
  if (userId) q.set('userId', userId);
  if (role) q.set('role', role);
  if (event) q.set('event', event);
  if (includeMissing) q.set('includeMissing', 'true');
  const { data, error, reload } = useApi<Paginated<RoleEvent> & { missingAccounts: number }>(`/platform-admin/platform-roles/history?${q}`);
  if (!data) return error ? <div className="p-5"><Alert tone="error" title="Couldn’t load the history" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert></div> : <TableSkeleton rows={3} cols={4} />;
  const heads = ['When', ...(userId ? [] : ['User']), 'Role', 'Result', 'Administrator', 'Reason'];
  return (
    <>
      {!data.data.length ? <EmptyState compact icon="clock" title="No role changes recorded" /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[720px]">
          <thead className="border-b border-line bg-surface-2"><tr>{heads.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line text-[13px] text-ink-2">{data.data.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap px-4 py-2.5 tabular">{dateTime(e.createdAt)}</td>
              {!userId && <td className="px-4">{e.user ? <button className="cursor-pointer text-start font-medium text-ink hover:text-brand-dark hover:underline" onClick={() => go({ name: 'user', id: e.user!.id, tab: 'roles' })}>{nameOf(e.user)}</button> : <span className="text-ink-3">Account no longer exists</span>}</td>}
              <td className="whitespace-nowrap px-4">{e.roleName ?? 'Not recorded'}</td>
              <td className="whitespace-nowrap px-4"><Badge tone={EVENT[e.event].tone}>{EVENT[e.event].label}</Badge>{e.event === 'refused' && <span className="ms-2 text-ink-3">{e.attempted === 'assign' ? 'Assignment' : 'Revocation'}</span>}</td>
              <td className="px-4">{e.actor ? nameOf(e.actor) : <span className="text-ink-3">System or removed account</span>}</td>
              <td className="px-4">{e.reason ?? <span className="text-ink-3">None given</span>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {data.pagination.totalPages > 1 && <div className="border-t border-line"><Pagination page={page} pageCount={data.pagination.totalPages} onPage={setPage} total={data.pagination.total} pageSize={data.pagination.pageSize} /></div>}
      {data.missingAccounts > 0 && onMissing?.(data.missingAccounts)}
    </>
  );
}
