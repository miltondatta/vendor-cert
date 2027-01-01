/* VCS · One user's profile. Each tab reads its own endpoint when opened.
   Platform roles can be changed here; memberships and invitations cannot. */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, EmptyState, Menu, Pagination, cx, focusRing } from '@/components/ui';
import { SessionList } from '@/app/unified/SessionList';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiDelete } from '@/services/auth/apiClient';
import { dateTime, type AccountSecurityInfo } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { ProvisioningPanel } from '@/features/admin/core/createUser';
import { RoleHistory, RoleManager, useCanManageRoles } from '@/features/admin/core/roleManager';
import { AdminHeader, ConfirmDialog, DL, IdText, LoadError, Panel, TabStrip, TableSkeleton, VerifiedBadge, useAdmin, type UserDialog, type UserTab } from '@/features/admin/core/kit';
import { ACTIONS, AccountActionDialog, EditUserDialog, REGISTRATION_LABEL, StatusBadge, nameOf, statusOf, type Paginated, type Person, type UserDetail } from '@/features/admin/core/userActions';

type Member = { id: string; status: string; title: string | null; joinedAt: string | null; createdAt: string; deletedAt: string | null; invitationStatus: string; invitationExpiresAt?: string | null; invitedBy: Person | null; memberKind?: string };
type Memberships = { academyMembers: (Member & { academy: { id: string; name: string; status: string } })[]; corporateEmployees: (Member & { corporate: { id: string; legalName: string; status: string } })[] };
type Role = { id: string; roleName: string; scope: 'platform' | 'academy' | 'corporate' | 'candidate'; organizationName: string | null; givesAccess: boolean; inKeycloak: boolean | null; permissions: string[] };
type AuditEntry = { id: string; action: string; targetType: string | null; targetId: string | null; createdAt: string; actorUserId: string | null; actor: Person | null; metadata: Record<string, unknown> | null };

const TABS: { value: UserTab; label: string; icon: IconName }[] = [
  { value: 'overview', label: 'Overview', icon: 'user' }, { value: 'roles', label: 'Roles & permissions', icon: 'key' },
  { value: 'organizations', label: 'Organizations', icon: 'building' }, { value: 'invitations', label: 'Invitations', icon: 'mail' },
  { value: 'activity', label: 'Activity', icon: 'clock' }, { value: 'security', label: 'Security', icon: 'shield' },
];

export function UserDetailPage({ id, tab: asked = 'overview', dialog: opened }: { id: string; tab?: UserTab; dialog?: UserDialog }) {
  const { go } = useAdmin();
  const { me, user } = useRealAuth();
  const canManageRoles = useCanManageRoles();
  const { data: u, error, reload } = useApi<UserDetail>(`/platform-admin/users/${id}`);
  const [dialog, setDialog] = useState<UserDialog | null>(opened ?? null);
  // Re-reads the open tab after an account action.
  const [version, setVersion] = useState(0);
  const back = { label: 'All users', onClick: () => go({ name: 'users' }) };
  // An old link may name a tab that no longer exists.
  const tab = TABS.some((t) => t.value === asked) ? asked : 'overview';

  if (!u) return <><AdminHeader back={back} title="User" />{error ? <><Alert tone="error" title="Reason">{error.message}</Alert><div className="mt-3"><LoadError what="this user" onRetry={() => void reload()} /></div></> : <TableSkeleton rows={4} />}</>;

  const self = u.id === me?.id;
  const menu = u.actions.filter((a): a is Exclude<UserDialog, 'edit'> => a !== 'edit');
  const done = () => { void reload(); setVersion((v) => v + 1); };
  const by = u.deletedAt ? u.deletedBy : u.statusChangedBy;
  const why = [u.statusChangedAt && `Since ${dateTime(u.statusChangedAt)}`, by && `by ${nameOf(by)}`].filter(Boolean).join(' ');

  return (
    <>
      <AdminHeader back={back}
        title={<span className="flex items-center gap-3"><Avatar name={nameOf(u)} size={44} />{nameOf(u)}</span>}
        meta={<StatusBadge s={statusOf(u)} />}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{u.email}</span>{self && <Badge tone="brand">This is you</Badge>}</span>}
        actions={<>
          {u.actions.includes('edit') && <Button variant="outline" leftIcon="edit" onClick={() => setDialog('edit')}>Edit profile</Button>}
          {menu.length > 0 && <Menu width="w-64" items={menu.map((a) => ({ label: ACTIONS[a].label, icon: ACTIONS[a].icon, danger: ACTIONS[a].danger, onSelect: () => setDialog(a) }))} trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Account actions</Button>} />}
        </>} />
      {u.deletedAt ? <div className="mb-4"><Alert tone="error" title="This account is deleted">{why}. {u.statusReason && `Reason: ${u.statusReason}. `}The person can’t sign in; their history is kept.</Alert></div>
        : u.status === 'suspended' || u.status === 'inactive' ? <div className="mb-4"><Alert tone={u.status === 'suspended' ? 'error' : 'warning'} title={u.status === 'suspended' ? 'This account is suspended' : 'This account is deactivated'}>{why && `${why}. `}{u.statusReason && `Reason: ${u.statusReason}. `}The person can’t sign in. Organization memberships keep their own status.</Alert></div> : null}
      <TabStrip label="User details" tabs={TABS} value={tab} onChange={(t) => go({ name: 'user', id, tab: t })} />
      <div className="mt-5" key={`${tab}:${version}`}>
        {tab === 'overview' && <div className="space-y-5">{canManageRoles && u.provisioned && <ProvisioningPanel userId={id} invited={u.status === 'pending' && !u.deletedAt} onDone={() => void reload()} />}<Overview u={u} /></div>}
        {tab === 'roles' && <div className="space-y-5">
          {canManageRoles && <Panel title="Platform roles"><RoleManager person={u} onChanged={done} /></Panel>}
          <Roles id={id} canManage={canManageRoles} isSelf={id === me?.id} token={user?.access_token ?? ''} onChanged={done} />
          {canManageRoles && <Panel pad={false} title="Platform role history"><RoleHistory userId={id} /></Panel>}
        </div>}
        {tab === 'organizations' && <Organizations id={id} />}
        {tab === 'invitations' && <Invitations id={id} />}
        {tab === 'activity' && <Activity id={id} />}
        {tab === 'security' && <Security u={u} onAction={setDialog} />}
      </div>
      {dialog === 'edit' && <EditUserDialog u={u} onDone={done} onClose={() => setDialog(null)} />}
      {dialog && dialog !== 'edit' && <AccountActionDialog action={dialog} users={[u]} onDone={done} onClose={() => setDialog(null)} />}
    </>
  );
}

/** Loading and failure, the same in every tab. */
function Loaded<T>({ of, children }: { of: ReturnType<typeof useApi<T>>; children: (data: T) => ReactNode }) {
  if (of.data) return <>{children(of.data)}</>;
  if (of.error) return <div className="p-5"><Alert tone="error" title="Couldn’t load this" action={<Button size="sm" variant="outline" onClick={() => void of.reload()}>Try again</Button>}>{of.error.message}</Alert></div>;
  return <TableSkeleton rows={3} cols={3} />;
}

function Overview({ u }: { u: UserDetail }) {
  return (
    <Panel title="Global account">
      <DL rows={[
        ['First name', u.firstName], ['Last name', u.lastName], ['Display name', u.displayName],
        ['Email', <span className="inline-flex flex-wrap items-center gap-2">{u.email}<VerifiedBadge v={!!u.emailVerifiedAt} /></span>],
        ['Phone', u.phone], ['Registration type', u.registrationType && REGISTRATION_LABEL[u.registrationType]],
        ['Account status', <StatusBadge s={statusOf(u)} />], ['Account created', dateTime(u.createdAt)],
        ['Last login', dateTime(u.lastLoginAt)], ['Last activity', dateTime(u.lastActivityAt)],
        ['User ID', <IdText>{u.id}</IdText>], ['Keycloak subject ID', u.authProviderId ? <IdText>{u.authProviderId}</IdText> : 'Not signed in yet'],
      ]} />
    </Panel>
  );
}

function Roles({ id, canManage, isSelf, token, onChanged }: { id: string; canManage: boolean; isSelf: boolean; token: string; onChanged?: () => void }) {
  const roles = useApi<Role[]>(`/platform-admin/users/${id}/roles`);
  const [removing, setRemoving] = useState<Role | null>(null);
  const remove = async (reason: string) => {
    if (!removing) return;
    await apiDelete(`/platform/users/${id}/roles/${removing.id}`, token, reason ? { reason } : {});
    setRemoving(null);
    void roles.reload();
    onChanged?.();
  };
  return (
    <Panel pad={false} title="All roles and permissions">
      <Loaded of={roles}>{(rows) => !rows.length ? <EmptyState compact icon="key" title="No roles assigned" /> : (
        <ul className="divide-y divide-line">{rows.map((r) => (
          <li key={r.id} className="px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-medium">{r.roleName}</span>
              <span className="text-[13px] text-ink-3">{r.organizationName ?? (r.scope === 'platform' ? 'Platform' : 'Personal')}</span>
              {canManage && r.scope === 'platform' && !isSelf && (
                <Button size="sm" variant="destructive" className="sm:ms-auto" onClick={() => setRemoving(r)}>Remove role</Button>
              )}
            </div>
            {!r.givesAccess && <p className="mt-1 text-[13px] text-ink-3">The account or this organization membership isn’t active.</p>}
            <details className="mt-1 text-[13px]"><summary className={cx('cursor-pointer text-brand-dark', focusRing)}>{r.permissions.length} permissions</summary><p className="mt-1 font-mono text-[12px] leading-5 text-ink-2 [overflow-wrap:anywhere]">{r.permissions.join(', ')}</p></details>
          </li>))}
        </ul>
      )}</Loaded>
      {removing && (
        <ConfirmDialog open onClose={() => setRemoving(null)} onConfirm={remove} reason="optional" destructive
          icon="x-circle" tone="error" title={`Remove ${removing.roleName}?`} confirmLabel="Remove role"
          body={<>This takes away <b className="font-semibold text-ink">{removing.roleName}</b> and every permission it gives.</>}
          consequences={['VCS stops honouring this role from the person’s next request.', 'Their account, other roles and history stay as they are.']} />
      )}
    </Panel>
  );
}

const rowsOf = (m: Memberships) => [
  ...m.academyMembers.map((x) => ({ ...x, type: 'Academy' as const, org: x.academy.id, orgName: x.academy.name })),
  ...m.corporateEmployees.map((x) => ({ ...x, type: 'Corporate' as const, org: x.corporate.id, orgName: x.corporate.legalName })),
];

function OrgLink({ id, type, name }: { id: string; type: 'Academy' | 'Corporate'; name: string }) {
  const { go } = useAdmin();
  return <button onClick={() => go({ name: 'org', id, type })} className={cx('text-start text-[14px] font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{name}</button>;
}

function Organizations({ id }: { id: string }) {
  const memberships = useApi<Memberships>(`/platform-admin/users/${id}/memberships`);
  return (
    <Panel pad={false} title="Organization memberships">
      <Loaded of={memberships}>{(data) => { const rows = rowsOf(data); return !rows.length ? <EmptyState compact icon="building" title="No organization memberships" body="This account isn’t a member of any Academy or Corporate workspace." /> : (
        <ul className="divide-y divide-line">{rows.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
            <div className="min-w-0 flex-1"><OrgLink id={m.org} type={m.type} name={m.orgName} /><p className="text-[13px] text-ink-3">{m.type} · {m.title ?? (m.memberKind === 'candidate' ? 'Candidate' : m.type === 'Corporate' ? 'Employee' : 'Staff')} · {m.joinedAt ? `Joined ${dateTime(m.joinedAt)}` : `Added ${dateTime(m.createdAt)}`}</p></div>
            <Badge tone={m.deletedAt ? 'neutral' : m.status === 'active' ? 'success' : 'warning'}>Membership {m.deletedAt ? 'removed' : m.status}</Badge>
          </li>))}
        </ul>
      ); }}</Loaded>
    </Panel>
  );
}

const INVITATION_TONE = { invited: 'info', accepted: 'success', declined: 'warning', expired: 'neutral', revoked: 'neutral' } as const;
function Invitations({ id }: { id: string }) {
  const memberships = useApi<Memberships>(`/platform-admin/users/${id}/memberships`);
  return (
    <Panel pad={false} title="Invitations">
      <Loaded of={memberships}>{(data) => { const rows = rowsOf(data).filter((m) => m.invitationStatus !== 'not_applicable'); return !rows.length ? <EmptyState compact icon="mail" title="No invitations" body="Nobody has invited this person to an organization." /> : (
        <ul className="divide-y divide-line">{rows.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
            <div className="min-w-0 flex-1"><OrgLink id={m.org} type={m.type} name={m.orgName} /><p className="text-[13px] text-ink-3">Invited {dateTime(m.createdAt)}{m.invitedBy && ` by ${nameOf(m.invitedBy)}`}{m.invitationStatus === 'invited' && m.invitationExpiresAt && ` · expires ${dateTime(m.invitationExpiresAt)}`}</p></div>
            <Badge tone={INVITATION_TONE[m.invitationStatus as keyof typeof INVITATION_TONE] ?? 'neutral'}>{m.invitationStatus}</Badge>
          </li>))}
        </ul>
      ); }}</Loaded>
    </Panel>
  );
}

const EVENT: Record<string, string> = {
  'user.create': 'Account created', 'identity.sync.created': 'Account created at first sign-in', 'user.update': 'Profile changed', 'user.email.changed': 'Email changed in Keycloak',
  'user.activate': 'Account activated', 'user.deactivate': 'Account deactivated', 'user.suspend': 'Account suspended', 'user.reactivate': 'Account reactivated',
  'user.delete': 'Account deleted', 'user.restore': 'Account restored', 'user.password.reset': 'Password reset link requested', 'user.password.changed': 'Password changed',
  'user.sessions.revoke': 'Sessions ended', 'identity.sync.confirmed': 'Keycloak confirmed the change', 'identity.sync.deferred': 'Keycloak did not answer; VCS is retrying', 'identity.conflict': 'Sign-in refused: email belongs to this account', 'access.denied.account_status': 'Sign-in refused: account not active', 'auth.logout': 'Signed out',
};
export const eventLabel = (action: string) => {
  const refused = action.endsWith('.refused');
  const base = refused ? action.slice(0, -'.refused'.length) : action;
  const words = base.replace(/[._]/g, ' ');
  return (EVENT[base] ?? words.charAt(0).toUpperCase() + words.slice(1)) + (refused ? ' — refused' : '');
};
export const eventDetail = (m: AuditEntry['metadata']) => m && [
  typeof m.result === 'string' && m.result !== 'success' && m.result !== 'refused' && `Result: ${m.result}`,
  typeof m.previousStatus === 'string' && typeof m.newStatus === 'string' && `${m.previousStatus} → ${m.newStatus}`,
  Array.isArray(m.fields) && `Changed: ${m.fields.join(', ')}`,
  typeof m.reason === 'string' && m.reason && `Reason: ${m.reason}`,
].filter(Boolean).join(' · ');

function Activity({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const history = useApi<Paginated<AuditEntry>>(`/platform-admin/users/${id}/activity?page=${page}&pageSize=${size}`);
  return (
    <Panel pad={false} title="Activity" actions={<span className="text-[12px] text-ink-3">From the audit log, which can’t be edited</span>}>
      <Loaded of={history}>{({ data, pagination }) => !data.length ? <EmptyState compact icon="clock" title="No activity recorded yet" /> : <>
        <ul className={cx('divide-y divide-line', history.loading && 'opacity-60')}>{data.map((a) => { const detail = eventDetail(a.metadata); return (
          <li key={a.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-5 py-3">
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium">{eventLabel(a.action)}</span>
              <span className="block text-[13px] text-ink-3 [overflow-wrap:anywhere]">{a.actor ? `By ${nameOf(a.actor)}` : 'By VCS'}{a.targetId !== id && a.targetType ? ` · on ${a.targetType} ${a.targetId ?? ''}` : ''}{detail && ` · ${detail}`}</span></span>
            <time dateTime={a.createdAt} className="shrink-0 text-[12px] text-ink-3">{dateTime(a.createdAt)}</time>
          </li>); })}
        </ul>
        <div className="border-t border-line"><Pagination page={page} pageCount={pagination.totalPages || 1} onPage={setPage} total={pagination.total} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>
      </>}</Loaded>
    </Panel>
  );
}

function Security({ u, onAction }: { u: UserDetail; onAction: (a: UserDialog) => void }) {
  const security = useApi<AccountSecurityInfo>(`/platform-admin/users/${u.id}/security`);
  const can = (a: UserDialog) => u.actions.includes(a);
  return (
    <div className="space-y-5">
      {!u.identityProviderConnected && <Alert tone="warning" title="Not connected to Keycloak administration">Reset links can’t be sent and sessions can’t be listed. Suspending, deleting and signing out still block access to VCS at once.</Alert>}
      <Panel title="Password" actions={can('reset_password') && <Button size="sm" variant="outline" leftIcon="mail" disabled={!u.identityProviderConnected} onClick={() => onAction('reset_password')}>Send reset link</Button>}>
        <p className="text-[14px] text-ink-2">Kept by Keycloak. Administrators can’t see or set it.</p>
        {security.data?.passwordSetAt && <p className="mt-1 text-[13px] text-ink-3">Last changed {dateTime(security.data.passwordSetAt)}</p>}
      </Panel>
      <Panel title="Active sessions" actions={can('revoke_sessions') && <Button size="sm" variant="outline" leftIcon="logout" onClick={() => onAction('revoke_sessions')}>Sign out everywhere</Button>}>
        <Loaded of={security}>{(info) => <SessionList info={info} />}</Loaded>
      </Panel>
      <p className="flex items-center gap-1.5 text-[13px] text-ink-3"><Icon name="info" size={14} />Two-step verification is set up by the person in Keycloak.</p>
    </div>
  );
}
