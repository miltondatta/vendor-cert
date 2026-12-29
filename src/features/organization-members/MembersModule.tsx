/* VCS · Organization members, used by both the Academy and the Corporate workspace. Lists come from the backend
   page by page; actions are shown only where the backend says the signed-in person may use them. */
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, EmptyState, ErrorState, Field, Menu, Pagination, SearchField, Select, Tabs, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, TableSkeleton } from '@/features/admin/core/kit';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { ApiError } from '@/services/auth/apiClient';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import {
  INVITATION_STATUS, MEMBER_STATUS, STATUS_ACTIONS, accessNote, errorText, teamPath, useDebounced, useOrganization, useSend,
  type HistoryEntry, type Invitation, type InvitationStatus, type Member, type MemberChange, type MemberStatus, type MyOrganization, type OrgKind, type Paginated, type RoleCatalogue, type StatusAction,
} from '@/features/organization-members/api';
import { AddPersonDialog, ChangeRoleDialog, StatusDialog } from '@/features/organization-members/dialogs';
import { OwnershipView } from '@/features/organization-members/ownership';

export type Toast = (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void;
export type MembersView = 'members' | 'member' | 'invitations' | 'roles' | 'ownership';
export type MembersModuleProps = { kind: OrgKind; view: MembersView; id?: string; /** Open the "Add a person" dialog straight away. */ adding?: boolean; go: (view: MembersView, id?: string) => void; toast: Toast };
export type TeamT = { organization: MyOrganization; path: string; catalogue: RoleCatalogue; canManage: boolean; isOwner: boolean; go: MembersModuleProps['go']; toast: Toast };

const th = 'whitespace-nowrap px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3';
export const Card = ({ title, children, pad = true }: { title?: string; children: ReactNode; pad?: boolean }) => (
  <section className="min-w-0 rounded-card border border-line bg-surface shadow-card">{title && <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold text-ink">{title}</h2>}<div className={pad ? 'p-5' : ''}>{children}</div></section>
);
/** Loading, refused or failed; null once there is data to show. */
export function loadState(what: string, r: { data: unknown; error: Error | null; reload: () => Promise<void> }): ReactNode {
  if (r.data) return null;
  if (!r.error) return <TableSkeleton />;
  if (r.error instanceof ApiError && r.error.status === 403) return <EmptyState icon="lock" title="Not available to your role" body={`Your role in this organization doesn’t include ${what}. Ask an administrator if you need it.`} />;
  return <ErrorState title={`We couldn’t load ${what}`} body={r.error.message} onRetry={() => void r.reload()} />;
}

export function MembersModule(p: MembersModuleProps) {
  const { choices, organization, choose, data, error, reload } = useOrganization(p.kind);
  if (!data) return error ? <ErrorState title="We couldn’t load your organizations" body={error.message} onRetry={() => void reload()} /> : <TableSkeleton />;
  if (!organization) return <EmptyState icon="building" title="No active organization" body="You have no active membership in an organization of this kind. If you were just added, your access may still be on its way." action={<Button variant="outline" onClick={() => window.location.assign('/invitations')}>See my invitations</Button>} />;
  return (
    <>
      {choices.length > 1 && <div className="mb-4 max-w-sm"><Field label="Organization" htmlFor="org-choice"><Select id="org-choice" value={organization.id} onChange={(id) => { choose(id); p.go('members'); }} options={choices.map((o) => ({ value: o.id, label: o.name }))} /></Field></div>}
      <Team key={organization.id} {...p} organization={organization} />
    </>
  );
}

function Team({ organization, view, id, adding, go, toast }: MembersModuleProps & { organization: MyOrganization }) {
  const path = teamPath(organization);
  const roles = useApi<RoleCatalogue>(`${path}/roles`);
  const [add, setAdd] = useState(!!adding);
  const [changed, setChanged] = useState(0);
  const waiting = loadState('its members', roles);
  if (waiting || !roles.data) return <><Title organization={organization} />{waiting}</>;
  const catalogue = roles.data;
  const canManage = catalogue.roles.some((r) => r.grantable);
  const isOwner = catalogue.roles.some((r) => r.isOwner && catalogue.callerRoles.includes(r.name));
  const team: TeamT = { organization, path, catalogue, canManage, isOwner, go, toast };
  if (view === 'member' && id) return <MemberPage key={id} team={team} id={id} />;

  const tabs = [
    { value: 'members', label: 'Members', icon: 'users' as const },
    ...(canManage ? [{ value: 'invitations', label: 'Invitations', icon: 'mail' as const }] : []),
    { value: 'roles', label: 'Roles & permissions', icon: 'key' as const },
    ...(canManage ? [{ value: 'ownership', label: 'Ownership', icon: 'shield' as const }] : []),
  ];
  const tab = tabs.some((t) => t.value === view) ? view : 'members';
  return (
    <>
      <Title organization={organization} actions={canManage && <Button leftIcon="plus" onClick={() => setAdd(true)}>Add a person</Button>} />
      <div className="[&>[role=tablist]]:overflow-y-hidden"><Tabs tabs={tabs} value={tab} onChange={(v) => go(v as MembersView)} /></div>
      <div className="mt-5" key={`${tab}-${changed}`}>
        {tab === 'members' && <Directory team={team} />}
        {tab === 'invitations' && <Invitations team={team} />}
        {tab === 'roles' && <Roles team={team} />}
        {tab === 'ownership' && <OwnershipView team={team} />}
      </div>
      {add && canManage && <AddPersonDialog path={path} roles={catalogue.roles} toast={toast} onDone={() => setChanged((n) => n + 1)} onClose={() => setAdd(false)} />}
    </>
  );
}

const Title = ({ organization, actions }: { organization: MyOrganization; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
    <div className="min-w-0"><h1 className="text-h1 font-semibold tracking-tight text-ink">Members</h1><p className="mt-1 max-w-3xl text-[14px] text-ink-2">Who works in {organization.name}, and what they may do here. Changes never affect a person’s VCS account or their other organizations.</p></div>
    {actions}
  </div>
);
const StatusBadge = ({ m }: { m: Member }) => (
  <span className="flex flex-wrap items-center gap-1.5"><Badge tone={MEMBER_STATUS[m.status].tone} dot>{MEMBER_STATUS[m.status].label}</Badge>
    {!m.accountActive && <Badge tone="warning">Account not active</Badge>}
    {m.provisioning.status === 'pending' && <Badge tone="warning">Access updating</Badge>}</span>
);

type Dialog = { member: Member; action: StatusAction | 'role' };
const actionsFor = (m: Member): StatusAction[] => (m.manageable ? (Object.keys(STATUS_ACTIONS) as StatusAction[]).filter((a) => STATUS_ACTIONS[a].from.includes(m.status)) : []);
const mayChangeRole = (m: Member) => m.manageable && ['active', 'suspended', 'deactivated'].includes(m.status);
function MemberDialog({ team, dialog, onDone, onClose }: { team: TeamT; dialog: Dialog; onDone: () => void; onClose: () => void }) {
  const base = { path: team.path, member: dialog.member, toast: team.toast, onDone, onClose };
  return dialog.action === 'role' ? <ChangeRoleDialog {...base} roles={team.catalogue.roles} /> : <StatusDialog {...base} action={dialog.action} />;
}

function Directory({ team }: { team: TeamT }) {
  const { me } = useRealAuth();
  const [f, setF] = useState({ search: '', roleId: '', status: '' as MemberStatus | '' });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const search = useDebounced(f.search.trim());
  const query = new URLSearchParams({ page: String(page), pageSize: String(size) });
  if (search) query.set('search', search);
  if (f.roleId) query.set('roleId', f.roleId);
  if (f.status) query.set('status', f.status);
  const list = useApi<Paginated<Member>>(`${team.path}/members?${query}`);
  const change = (next: Partial<typeof f>) => { setF({ ...f, ...next }); setPage(1); };
  const filtered = !!(f.search || f.roleId || f.status);
  const rows = list.data?.data ?? [];
  return (
    <Card pad={false}>
      <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
        <SearchField value={f.search} onChange={(v) => change({ search: v })} placeholder="Search name, email or title" className="md:max-w-sm md:flex-1" />
        <div className="grid grid-cols-2 gap-2 md:ms-auto md:flex">
          <div className="md:w-56"><label htmlFor="m-role" className="sr-only">Role</label><Select id="m-role" value={f.roleId} onChange={(roleId) => change({ roleId })} options={[{ value: '', label: 'Any role' }, ...team.catalogue.roles.map((r) => ({ value: r.id, label: r.name }))]} /></div>
          <div className="md:w-44"><label htmlFor="m-status" className="sr-only">Status</label><Select id="m-status" value={f.status} onChange={(s) => change({ status: s as MemberStatus | '' })} options={[{ value: '', label: 'All members' }, ...(['active', 'suspended', 'deactivated', 'removed'] as const).map((value) => ({ value, label: MEMBER_STATUS[value].label }))]} /></div>
        </div>
      </div>
      {list.error && list.data && <div className="border-b border-line p-3"><Alert tone="warning" title="Couldn’t refresh" action={<Button size="sm" variant="outline" onClick={() => void list.reload()}>Try again</Button>}>{list.error.message}</Alert></div>}
      {loadState('the members', list) ?? (!rows.length
        ? <EmptyState icon={filtered ? 'filter' : 'users'} title={filtered ? 'Nobody matches' : 'No members yet'} body={filtered ? 'Try another name, role or status.' : 'People appear here once they accept an invitation.'} action={filtered && <Button variant="outline" onClick={() => change({ search: '', roleId: '', status: '' })}>Clear search and filters</Button>} />
        : <div aria-busy={list.loading} className={cx(list.loading && 'opacity-60')}>
          <div className="overflow-x-auto"><table className="w-full min-w-[720px]">
            <thead className="border-b border-line bg-surface-2"><tr>{['Person', 'Role', 'Status', 'Member since'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}<th className="w-12"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-line text-[13px] text-ink-2">{rows.map((m) => (
              <tr key={m.membershipId} className="hover:bg-surface-2">
                <td className="max-w-[320px] px-4 py-2.5"><button onClick={() => team.go('member', m.userId)} className={cx('group flex w-full cursor-pointer items-center gap-2.5 text-start', focusRing)}><Avatar name={m.name} size={32} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium text-ink group-hover:text-brand-dark group-hover:underline">{m.name}{m.userId === me?.id && <Badge tone="brand" className="ms-1.5">You</Badge>}</span><span className="block truncate text-[12px] text-ink-3">{[m.email, m.title].filter(Boolean).join(' · ')}</span></span></button></td>
                <td className="px-4">{m.roles.map((r) => r.name).join(', ') || <span className="text-ink-3">None</span>}</td>
                <td className="px-4"><StatusBadge m={m} /></td>
                <td className="whitespace-nowrap px-4 tabular">{m.activatedAt ? new Date(m.activatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}</td>
                <td className="px-2 text-end"><Menu
                  items={[{ label: 'Open profile', icon: 'eye', onSelect: () => team.go('member', m.userId) }, ...(mayChangeRole(m) ? [{ label: 'Change role', icon: 'key' as const, onSelect: () => setDialog({ member: m, action: 'role' }) }] : []),
                    ...actionsFor(m).map((action) => ({ label: STATUS_ACTIONS[action].label, icon: STATUS_ACTIONS[action].icon, danger: STATUS_ACTIONS[action].danger, onSelect: () => setDialog({ member: m, action }) }))]}
                  trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${m.name}`} className={cx('flex h-8 w-8 cursor-pointer items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink', focusRing)}><Icon name="more" size={18} /></button>} /></td>
              </tr>))}</tbody>
          </table></div>
          <div className="border-t border-line"><Pagination page={page} pageCount={list.data!.pagination.totalPages || 1} onPage={setPage} total={list.data!.pagination.total} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>
        </div>)}
      {dialog && <MemberDialog team={team} dialog={dialog} onDone={() => void list.reload()} onClose={() => setDialog(null)} />}
    </Card>
  );
}

function MemberPage({ team, id }: { team: TeamT; id: string }) {
  const send = useSend();
  const member = useApi<Member>(`${team.path}/members/${id}`);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [version, setVersion] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const back = <button onClick={() => team.go('members')} className={cx('mb-3 inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-brand-dark', focusRing)}><Icon name="arrow-left" size={14} />Members</button>;
  const m = member.data;
  if (!m) return <>{back}{member.error instanceof ApiError && member.error.status === 404 ? <EmptyState icon="user" title="Not a member here" body="This person doesn’t belong to this organization." /> : loadState('this member', member)}</>;
  const refresh = () => { void member.reload(); setVersion((n) => n + 1); };
  const retry = async () => {
    setRetrying(true);
    try { const { identityProvider } = await send<MemberChange>('post', `${team.path}/members/${id}/provisioning/retry`); team.toast({ title: identityProvider === 'pending' ? 'Still waiting for the sign-in service' : 'Access is up to date', ...accessNote(identityProvider) }); }
    catch (e) { team.toast({ tone: 'error', title: 'Couldn’t retry', body: errorText(e) }); } finally { setRetrying(false); refresh(); }
  };
  return (
    <>
      {back}
      <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3"><Avatar name={m.name} size={48} /><div className="min-w-0"><h1 className="truncate text-h1 font-semibold tracking-tight text-ink">{m.name}</h1><p className="truncate text-[14px] text-ink-2">{m.email}</p></div></div>
        <div className="flex flex-wrap gap-2 md:ms-auto">
          {mayChangeRole(m) && <Button variant="outline" leftIcon="key" onClick={() => setDialog({ member: m, action: 'role' })}>Change role</Button>}
          {actionsFor(m).map((action) => <Button key={action} variant={action === 'remove' ? 'destructive' : 'outline'} leftIcon={STATUS_ACTIONS[action].icon} onClick={() => setDialog({ member: m, action })}>{STATUS_ACTIONS[action].label}</Button>)}
        </div>
      </div>
      {m.provisioning.status === 'pending' && <div className="mb-5"><Alert tone="warning" title="Access is being updated" action={m.manageable && <Button size="sm" variant="outline" loading={retrying} onClick={() => void retry()}>Try now</Button>}>The person can’t use this organization until the sign-in service confirms. VCS retries by itself{m.provisioning.failedAttempts > 0 && `; ${m.provisioning.failedAttempts} attempt${m.provisioning.failedAttempts === 1 ? ' has' : 's have'} failed so far`}.</Alert></div>}
      <div className="space-y-5">
        <Card title="Membership"><DL rows={[
          ['Status', <StatusBadge key="s" m={m} />], ['Role', m.roles.map((r) => r.name).join(', ') || 'None'], ['Job title', m.title || 'Not recorded'],
          ['Member since', dateTime(m.activatedAt)], ...(m.deactivatedAt ? [['Access ended', dateTime(m.deactivatedAt)] as [string, ReactNode]] : []), ...(m.statusReason ? [['Reason', m.statusReason] as [string, ReactNode]] : []),
          ['Added by', m.addedBy ?? 'Not recorded'], ['Last changed', `${dateTime(m.updatedAt)}${m.updatedBy ? ` by ${m.updatedBy}` : ''}`],
        ]} /></Card>
        {team.canManage && <History key={version} team={team} id={id} />}
      </div>
      {dialog && <MemberDialog team={team} dialog={dialog} onDone={refresh} onClose={() => setDialog(null)} />}
    </>
  );
}

const HISTORY: Record<string, string> = {
  'member.add': 'Invited with their existing account', 'member.invite': 'Invited', 'member.invitation.resend': 'Invitation sent again', 'member.invitation.revoke': 'Invitation revoked',
  'invitation.accept': 'Accepted the invitation', 'invitation.decline': 'Declined the invitation', 'invitation.refused': 'Invitation could not be accepted',
  'member.suspend': 'Suspended', 'member.deactivate': 'Deactivated', 'member.reactivate': 'Reactivated', 'member.remove': 'Removed', 'member.role.change': 'Role changed', 'member.provisioning.retry': 'Access update retried',
  'role.assign': 'Role given', 'role.revoke': 'Role taken away', 'ownership.request': 'Asked to become Owner', 'ownership.cancel': 'Ownership request withdrawn', 'ownership.reject': 'Declined ownership',
  'ownership.accept': 'Accepted ownership', 'ownership.accept.failed': 'Ownership transfer could not be completed', 'ownership.transfer': 'Became Owner',
};
const historyLabel = (action: string) => { const refused = action.endsWith('.refused') && !HISTORY[action]; const base = refused ? action.slice(0, -8) : action; const text = HISTORY[base] ?? base.replace(/[._]/g, ' '); return refused ? `Refused: ${text}` : text; };
const describe = (v: Record<string, unknown> | null) => {
  if (!v) return '';
  const { status, invitation, transfer, role, roles } = v as { status?: string; invitation?: string; transfer?: string; role?: string; roles?: string[] };
  return [status && (MEMBER_STATUS[status as MemberStatus]?.label ?? status), invitation && `Invitation ${invitation}`, transfer && `Request ${transfer}`, role, roles?.join(', ')].filter(Boolean).join(' · ');
};
function History({ team, id }: { team: TeamT; id: string }) {
  const [page, setPage] = useState(1);
  const list = useApi<Paginated<HistoryEntry>>(`${team.path}/members/${id}/history?page=${page}&pageSize=10`);
  return (
    <Card title="History" pad={false}>
      {loadState('the history', list) ?? (!list.data!.data.length ? <EmptyState compact icon="clock" title="No changes recorded" /> : <>
        <ol className="divide-y divide-line">{list.data!.data.map((e) => { const from = describe(e.previous), to = describe(e.next); return (
          <li key={e.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:gap-4">
            <span className="w-44 shrink-0 text-[12px] tabular text-ink-3">{dateTime(e.at)}</span>
            <span className="min-w-0 text-[13px] text-ink-2"><span className="block text-[14px] font-medium text-ink">{historyLabel(e.action)}</span>
              {(from || to) && <span className="block">{[from, to].filter(Boolean).join(' → ')}</span>}{e.reason && <span className="block">Reason: {e.reason}</span>}<span className="block text-[12px] text-ink-3">By {e.actor ?? 'VCS'}</span></span>
          </li>); })}</ol>
        {list.data!.pagination.totalPages > 1 && <div className="border-t border-line"><Pagination page={page} pageCount={list.data!.pagination.totalPages} onPage={setPage} total={list.data!.pagination.total} pageSize={10} /></div>}</>)}
    </Card>
  );
}

function Invitations({ team }: { team: TeamT }) {
  const send = useSend();
  const [status, setStatus] = useState<InvitationStatus | ''>('pending');
  const [page, setPage] = useState(1);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState('');
  const list = useApi<Paginated<Invitation>>(`${team.path}/invitations?page=${page}&pageSize=20${status ? `&status=${status}` : ''}`);
  const resend = async (i: Invitation) => {
    setBusy(i.userId);
    try { const sent = await send<Invitation>('post', `${team.path}/invitations/${i.userId}/resend`); team.toast(sent.sentAt ? { tone: 'success', title: 'Invitation sent again', body: 'The earlier link no longer works.' } : { tone: 'warning', title: 'The email was not sent', body: 'The mail server did not take it. Try again in a minute.' }); void list.reload(); }
    catch (e) { team.toast({ tone: 'error', title: 'Not sent', body: errorText(e) }); } finally { setBusy(''); }
  };
  return (
    <Card pad={false}>
      <div className="border-b border-line p-3"><div className="w-52"><label htmlFor="i-status" className="sr-only">Invitation status</label><Select id="i-status" value={status} onChange={(s) => { setStatus(s as InvitationStatus | ''); setPage(1); }} options={[{ value: '', label: 'All invitations' }, ...(Object.keys(INVITATION_STATUS) as InvitationStatus[]).map((value) => ({ value, label: INVITATION_STATUS[value].label }))]} /></div></div>
      {loadState('the invitations', list) ?? (!list.data!.data.length ? <EmptyState icon="mail" title={status ? `No ${INVITATION_STATUS[status].label.toLowerCase()} invitations` : 'No invitations'} body="Use “Add a person” to invite someone." /> : <>
        <div className={cx('overflow-x-auto', list.loading && 'opacity-60')}><table className="w-full min-w-[860px]">
          <thead className="border-b border-line bg-surface-2"><tr>{['Person', 'Role offered', 'Status', 'Invited by', 'Last sent', 'Expires'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}<th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-line text-[13px] text-ink-2">{list.data!.data.map((i) => (
            <tr key={i.userId} className="hover:bg-surface-2">
              <td className="max-w-[260px] px-4 py-2.5"><span className="block truncate text-[14px] font-medium text-ink">{i.name ?? i.email}</span>{i.name && <span className="block truncate text-[12px] text-ink-3">{i.email}</span>}</td>
              <td className="px-4">{i.roles.join(', ') || 'None'}</td><td className="px-4"><Badge tone={INVITATION_STATUS[i.status].tone} dot>{INVITATION_STATUS[i.status].label}</Badge></td>
              <td className="px-4">{i.invitedBy ?? 'Not recorded'}</td><td className="whitespace-nowrap px-4 tabular">{dateTime(i.sentAt, 'Not sent')}{i.sendCount > 1 && ` (${i.sendCount}×)`}</td><td className="whitespace-nowrap px-4 tabular">{dateTime(i.expiresAt, '—')}</td>
              <td className="whitespace-nowrap px-3 text-end">{(i.status === 'pending' || i.status === 'expired') && <><Button size="sm" variant="ghost" leftIcon="mail" loading={busy === i.userId} onClick={() => void resend(i)}>Send again</Button><Button size="sm" variant="ghost" onClick={() => setRevoking(i)}>Revoke</Button></>}</td>
            </tr>))}</tbody>
        </table></div>
        <div className="border-t border-line"><Pagination page={page} pageCount={list.data!.pagination.totalPages || 1} onPage={setPage} total={list.data!.pagination.total} pageSize={20} /></div></>)}
      {revoking && <ConfirmDialog open onClose={() => setRevoking(null)} title="Revoke this invitation?" icon="x-circle" tone="warning" destructive confirmLabel="Revoke invitation" reason="optional" reasonHint="Saved in this organization’s history."
        body={<>For <b className="font-semibold text-ink">{revoking.email}</b>.</>} consequences={['The link in the email stops working at once.', 'You can invite this person again later.']}
        onConfirm={async (reason) => { await send('post', `${team.path}/invitations/${revoking.userId}/revoke`, reason ? { reason } : {}); team.toast({ tone: 'success', title: 'Invitation revoked' }); setRevoking(null); void list.reload(); }} />}
    </Card>
  );
}

/** Read-only on purpose: organization roles are part of the system. */
function Roles({ team }: { team: TeamT }) {
  const { roles, permissions, callerRoles } = team.catalogue;
  const categories = [...new Set(permissions.map((p) => p.category))];
  return (
    <div className="space-y-4">
      <p className="text-[14px] text-ink-2">Roles are the same in every organization and can’t be edited. Your role here: <b className="font-semibold text-ink">{callerRoles.join(', ') || 'None'}</b>.</p>
      <Card pad={false}><div className="max-h-[70dvh] overflow-auto"><table className="w-full text-[13px]">
        <thead className="sticky top-0 z-10 bg-surface-2"><tr><th scope="col" className={cx(th, 'min-w-[220px]')}>Permission</th>{roles.map((r) => <th key={r.id} scope="col" className="min-w-[96px] px-2 py-2.5 text-center text-[12px] font-semibold text-ink-3">{r.name}</th>)}</tr></thead>
        {categories.map((c) => <tbody key={c} className="divide-y divide-line"><tr><th colSpan={roles.length + 1} scope="colgroup" className="bg-surface-2/60 px-4 py-2 text-start text-[12px] font-semibold text-ink">{c}</th></tr>
          {permissions.filter((p) => p.category === c).map((p) => <tr key={p.id}><th scope="row" className="px-4 py-2 text-start font-normal text-ink-2">{p.label}</th>{roles.map((r) => <td key={r.id} className="px-2 text-center">{r.permissions.includes(p.id) ? <><Icon name="check" size={15} className="mx-auto text-success-700" /><span className="sr-only">Yes</span></> : <span className="text-ink-3" aria-label="No">–</span>}</td>)}</tr>)}</tbody>)}
      </table></div></Card>
    </div>
  );
}
