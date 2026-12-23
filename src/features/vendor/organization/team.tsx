/* VCS · M7 · Team management (screens 7–13): team dashboard, member list, invite, invitations, member details, edit role, bulk actions.
   Membership ≠ account: suspending or removing a member only changes their membership in THIS organization; their global VCS account is untouched. */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, Drawer, EmptyState, Field, IconButton, Menu, Modal, MultiSelect, Pagination, SearchField, Select, Skeleton, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, StatStrip, TabStrip, TableSkeleton } from '@/features/admin/core/kit';
import { SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { GLOBAL_USERS, PERMS, TODAY, userById, fullName, type Invite, type Member, type Role } from '@/data/domain/vendorIdentity';
import { CATS, Guarded, InviteBadge, LevelChip, MemberBadge, NoPermission, PageHead, Panel, PROTO, RoleTag, SuspendedNote, VLoadError, ago, fmtD, fmtDT, levelOf, nameOf, permDiff, useLoading, useOrg } from '@/features/vendor/organization/kit';
import { ACT_ICON, ACT_TONE } from '@/features/vendor/organization/dashboard';

const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const roleName = (r: Role | undefined) => r?.name ?? 'Unknown role';

/* ---------------- governance rules ---------------- */
type Act = 'role' | 'suspend' | 'remove';
/** Why the signed-in member may not perform an action on a target membership (null = allowed; lastOwner handled separately). */
export function useGuard() {
  const o = useOrg();
  return (m: Member, act: Act): string | null => {
    const perm = act === 'role' ? 'team.role' : act === 'suspend' ? 'team.suspend' : 'team.remove';
    if (!o.can(perm)) return o.frozen ? 'Paused while VCS has this organization suspended.' : `Your role (${o.myRole?.name ?? 'none'}) doesn’t include “${PERMS.find((p) => p.id === perm)!.label}”.`;
    if (m.userId === o.me.id && act !== 'role') return act === 'remove' ? 'You can’t remove yourself here. Use “Leave organization” in account settings.' : 'You can’t suspend your own membership.';
    if (m.roleId === 'owner' && o.myRole?.id !== 'owner') return 'Only an Organization Owner can change another owner.';
    return null;
  };
}

/* ---------------- Last Owner protection + ownership transfer ---------------- */
export function LastOwnerDialog({ open, onClose, action, onTransfer }: { open: boolean; onClose: () => void; action: string; onTransfer: () => void }) {
  const { myRole } = useOrg();
  return (
    <Modal open={open} onClose={onClose} title="This is the only active Organization Owner" icon="shield" tone="warning" size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button>{myRole?.id === 'owner' && <Button leftIcon="key" onClick={onTransfer}>Transfer ownership first</Button>}</>}>
      <div className="space-y-3 text-[14px] text-ink-2">
        <p>You can’t {action} the last active owner. Every organization must always have at least one active Organization Owner who can manage the workspace and recover access.</p>
        <ul className="space-y-1.5 rounded-control border border-line bg-surface-2 p-3 text-[13px]">
          <li className="flex gap-2"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-ink-3" />Transfer ownership to another active member, or make another member an owner, then try again.</li>
          <li className="flex gap-2"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-ink-3" />If no owner can be reached, VCS support can help after identity checks.</li>
        </ul>
        {myRole?.id !== 'owner' && <Alert tone="info" title="Only an owner can transfer ownership">Ask the current owner to start the transfer.</Alert>}
      </div>
    </Modal>
  );
}
export function TransferDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const o = useOrg();
  const [to, setTo] = useState<string | null>(null);
  const [keep, setKeep] = useState<'admin' | 'owner'>('admin');
  const [ack, setAck] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (open) { setTo(null); setAck(false); setTouched(false); setKeep('admin'); } }, [open]);
  const candidates = o.members.filter((m) => m.status === 'Active' && m.userId !== o.me.id && m.roleId !== 'owner');
  const target = candidates.find((m) => m.id === to);
  const go = () => {
    setTouched(true); if (!target || !ack) return;
    o.setMembers((ms) => ms.map((m) => (m.id === target.id ? { ...m, roleId: 'owner' } : m.userId === o.me.id && m.orgId === o.org.id && keep === 'admin' ? { ...m, roleId: 'admin' } : m)));
    o.logRole({ kind: 'Role assigned', role: 'Organization Owner', target: nameOf(target.userId), detail: 'Ownership transfer' });
    if (keep === 'admin') o.logRole({ kind: 'Role assigned', role: 'Organization Administrator', target: fullName(o.me), detail: 'Former owner after transfer' });
    o.log({ kind: 'role', text: `transferred ownership to ${nameOf(target.userId)}`, target: nameOf(target.userId), detail: keep === 'admin' ? 'Former owner is now Organization Administrator' : 'Both remain owners' });
    onClose(); o.toast({ tone: 'success', title: 'Ownership transfer recorded in this prototype', body: `${nameOf(target.userId)} is shown as an owner. In the product they would confirm by email first. ${PROTO}` });
  };
  return (
    <Modal open={open} onClose={onClose} title="Transfer organization ownership" icon="key" tone="brand" size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={go}>Transfer ownership</Button></>}>
      <div className="space-y-4">
        <Field label="New owner" htmlFor="tr-to" required error={touched && !target ? 'Choose an active member' : undefined} hint="Only active members can become owners."><Select id="tr-to" value={to} invalid={touched && !target} onChange={setTo} options={candidates.map((m) => ({ value: m.id, label: `${nameOf(m.userId)} · ${roleName(o.roleById(m.roleId))}` }))} /></Field>
        <fieldset><legend className="mb-2 text-[13px] font-medium">Your role afterwards</legend>
          <div className="space-y-2">{([['admin', 'Organization Administrator', 'Recommended — the new owner holds sole ownership.'], ['owner', 'Stay an owner too', 'Two owners share full control.']] as const).map(([v, l, h]) => (
            <label key={v} className={cx('flex cursor-pointer gap-3 rounded-control border p-3', keep === v ? 'border-brand bg-brand-50' : 'border-line')}><input type="radio" name="keep" checked={keep === v} onChange={() => setKeep(v)} className="mt-1 accent-[var(--color-brand)]" /><span><b className="block text-[14px] font-medium">{l}</b><span className="text-[12px] text-ink-3">{h}</span></span></label>))}</div></fieldset>
        <Checkbox checked={ack} onChange={setAck} invalid={touched && !ack} label="I understand the new owner gets full control of this organization, including its team and settings." />
        {touched && !ack && <p className="text-[12px] text-error-700">Confirm you understand to continue.</p>}
      </div>
    </Modal>
  );
}

/* ---------------- tabs ---------------- */
function TeamTabs() {
  const { route, go, members, invites } = useOrg();
  const v = route.view === 'member' ? 'members' : route.view ?? 'overview';
  return <div className="mb-5"><TabStrip label="Team management" value={v} onChange={(x) => go({ page: 'team', view: x === 'overview' ? undefined : x })}
    tabs={[{ value: 'overview', label: 'Overview', icon: 'dashboard' }, { value: 'members', label: 'Members', icon: 'users', count: members.length }, { value: 'invitations', label: 'Invitations', icon: 'mail', count: invites.filter((i) => i.status === 'Pending').length }]} /></div>;
}
function TeamHead() {
  const { go } = useOrg();
  return <PageHead title="Team management" description="People with access to this organization’s Academy workspace. Each person keeps one VCS account; their membership and role here are managed by your organization."
    actions={<Guarded perm="team.invite" leftIcon="plus" onClick={() => go({ page: 'team', view: 'members', dialog: 'invite' })}>Invite member</Guarded>} />;
}

/* ---------------- screen 7 · team dashboard ---------------- */
export function TeamHome() {
  const o = useOrg();
  const { members, invites, roles, go, can, dataMode, org } = o;
  const loading = useLoading(`team-${org.id}`);
  if (!can('team.view')) return <NoPermission perm="team.view" what="view the team" />;
  if (dataMode === 'error') return <><TeamHead /><VLoadError what="the team" onRetry={() => go({ page: 'team' })} /></>;
  const pendingApproval = members.filter((m) => m.status === 'Pending');
  const byRole = roles.map((r) => ({ r, n: members.filter((m) => m.roleId === r.id).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...byRole.map((x) => x.n));
  return (
    <>
      <TeamHead /><TeamTabs /><SuspendedNote />
      <StatStrip loading={loading} items={[
        { label: 'Total members', value: members.length, icon: 'users', onClick: () => go({ page: 'team', view: 'members' }) },
        { label: 'Active members', value: members.filter((m) => m.status === 'Active').length, icon: 'check-circle', tone: 'bg-success-50 text-success-700', onClick: () => go({ page: 'team', view: 'members', filter: { status: 'Active' } }) },
        { label: 'Pending invitations', value: invites.filter((i) => i.status === 'Pending').length, icon: 'mail', tone: 'bg-warning-50 text-warning-700', onClick: () => go({ page: 'team', view: 'invitations', filter: { status: 'Pending' } }) },
        { label: 'Suspended members', value: members.filter((m) => m.status === 'Suspended').length, icon: 'lock', tone: 'bg-error-50 text-error-700', onClick: () => go({ page: 'team', view: 'members', filter: { status: 'Suspended' } }) },
        { label: 'Available role types', value: roles.filter((r) => r.status === 'Active').length, icon: 'key', tone: 'bg-info-50 text-info-700', onClick: () => go({ page: 'roles', view: 'list' }) },
      ]} />
      {members.length <= 1 && !loading ? <div className="mt-5"><Panel><EmptyState icon="users" title="You’re the only member" body="Invite colleagues to write questions, review content and manage your Academy workspace." action={<Guarded perm="team.invite" leftIcon="plus" onClick={() => go({ page: 'team', view: 'members', dialog: 'invite' })}>Invite your first member</Guarded>} /></Panel></div> : (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Panel title="Waiting for approval" actions={<Badge tone="warning">{pendingApproval.length}</Badge>} pad={false}>
            {loading ? <TableSkeleton rows={2} cols={3} /> : pendingApproval.length ? <ul className="divide-y divide-line">{pendingApproval.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><Avatar name={nameOf(m.userId)} size={32} /><div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{nameOf(m.userId)}</p><p className="text-[12px] text-ink-3">Accepted an invitation as {roleName(o.roleById(m.roleId))} · {fmtD(m.joined)}</p></div>
                <Button size="sm" variant="outline" onClick={() => go({ page: 'team', view: 'member', id: m.id })}>Review</Button></li>))}</ul> : <EmptyState compact icon="check-circle" title="Nobody is waiting" body="New members who accept an invitation appear here until approved." />}
          </Panel>
          <Panel title="Members by role" actions={<Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ page: 'roles', view: 'matrix' })}>Permission matrix</Button>}>
            {loading ? <Skeleton className="h-40" /> : <ul className="space-y-2.5">{byRole.map(({ r, n }) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,180px)_1fr_28px] items-center gap-3 text-[13px]"><button onClick={() => go({ page: 'roles', view: 'role', id: r.id })} className={cx('truncate text-start font-medium hover:text-brand-dark cursor-pointer', focusRing)}>{r.name}</button>
                <span className="h-2.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full" style={{ width: `${(n / max) * 100}%`, background: r.color }} /></span><span className="text-end tabular">{n}</span></li>))}</ul>}
          </Panel>
          <Panel title="Recent invitations" className="xl:col-span-2" pad={false} actions={<Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ page: 'team', view: 'invitations' })}>All invitations</Button>}>
            {loading ? <TableSkeleton rows={3} cols={4} /> : invites.length ? <ul className="divide-y divide-line">{invites.slice(0, 4).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-ink-3"><Icon name="mail" size={15} /></span><div className="min-w-0 flex-1"><p className="truncate text-[14px] font-medium">{i.email}</p><p className="text-[12px] text-ink-3">{roleName(o.roleById(i.roleId))} · invited by {i.invitedBy} · {fmtD(i.sent)}</p></div><InviteBadge s={i.status} /></li>))}</ul> : <EmptyState compact icon="mail" title="No invitations yet" />}
          </Panel>
        </div>
      )}
    </>
  );
}

/* ---------------- shared member actions (dialogs) ---------------- */
type DialogState = { kind: 'role' | 'suspend' | 'reactivate' | 'remove' | 'approve' | 'last-owner' | 'transfer'; m: Member; action?: string } | null;
export function useMemberActions() {
  const o = useOrg();
  const guard = useGuard();
  const [d, setD] = useState<DialogState>(null);
  const open = (kind: 'role' | 'suspend' | 'remove' | 'reactivate' | 'approve', m: Member) => {
    const act: Act = kind === 'role' ? 'role' : kind === 'remove' ? 'remove' : 'suspend';
    const why = guard(m, act);
    if (why) { o.toast({ tone: 'warning', title: 'Not allowed', body: why }); return; }
    if ((kind === 'suspend' || kind === 'remove') && o.isLastOwner(m)) { setD({ kind: 'last-owner', m, action: kind === 'remove' ? 'remove' : 'suspend' }); return; }
    setD({ kind, m });
  };
  const setStatus = (m: Member, status: Member['status'], text: string, kind: 'suspended' | 'membership' = 'membership', detail?: string) => {
    o.setMembers((ms) => ms.map((x) => (x.id === m.id ? { ...x, status } : x)));
    o.log({ kind, text, target: nameOf(m.userId), detail });
  };
  const dialogs = (
    <>
      {d?.kind === 'role' && <EditRoleDialog m={d.m} onClose={() => setD(null)} onLastOwner={() => setD({ kind: 'last-owner', m: d.m, action: 'change the role of' })} />}
      <ConfirmDialog open={d?.kind === 'suspend'} onClose={() => setD(null)} title={`Suspend ${d ? nameOf(d.m.userId) : ''}’s membership?`} icon="lock" tone="warning" confirmLabel="Suspend membership" reason="required" reasonLabel="Reason for suspension" reasonHint="Recorded in the workspace activity log. Visible to owners and administrators."
        body={<>They’ll lose access to <b>{o.org.name}</b> until reactivated.</>}
        consequences={['Their VCS account stays active — they can still sign in and use other organizations and the candidate marketplace.', 'Their role and history are kept, so reactivation restores access exactly.', 'Content they created stays in this organization.']}
        onConfirm={(r) => { setStatus(d!.m, 'Suspended', `suspended ${nameOf(d!.m.userId)}’s membership`, 'suspended', r); setD(null); o.toast({ tone: 'success', title: 'Membership suspended in this prototype', body: PROTO }); }} />
      <ConfirmDialog open={d?.kind === 'reactivate'} onClose={() => setD(null)} title={`Reactivate ${d ? nameOf(d.m.userId) : ''}?`} icon="refresh" tone="success" confirmLabel="Reactivate membership" reason="optional" reasonHint="Recorded in the workspace activity log."
        body={<>Access to {o.org.name} returns with their previous role: <b>{d ? roleName(o.roleById(d.m.roleId)) : ''}</b>.</>}
        consequences={['If their VCS account itself is inactive, they still can’t sign in until VCS reactivates it.', 'You can change their role after reactivation.']}
        onConfirm={(r) => { setStatus(d!.m, 'Active', `reactivated ${nameOf(d!.m.userId)}’s membership`, 'membership', r || undefined); setD(null); o.toast({ tone: 'success', title: 'Membership reactivated in this prototype', body: PROTO }); }} />
      <ConfirmDialog open={d?.kind === 'approve'} onClose={() => setD(null)} title={`Approve ${d ? nameOf(d.m.userId) : ''}?`} icon="check-circle" tone="success" confirmLabel="Approve membership"
        body={<>They accepted an invitation with their existing VCS account. Approving gives them access as <b>{d ? roleName(o.roleById(d.m.roleId)) : ''}</b>.</>}
        consequences={['No new account is created — the membership links to their existing VCS identity.', 'You can change the role at any time.']}
        onConfirm={() => { setStatus(d!.m, 'Active', `approved ${nameOf(d!.m.userId)}’s membership`, 'membership'); setD(null); o.toast({ tone: 'success', title: 'Membership approved in this prototype', body: PROTO }); }} />
      <ConfirmDialog open={d?.kind === 'remove'} destructive onClose={() => setD(null)} title={`Remove ${d ? nameOf(d.m.userId) : ''} from ${o.org.name}?`} icon="trash" tone="error" confirmLabel="Remove from organization" reason="required" reasonLabel="Reason for removal" reasonHint="Recorded in the workspace activity log."
        body={<>This removes their membership in this organization only.</>}
        consequences={[<><b>Their VCS account is not deleted.</b> They keep access to other organizations, purchases and certificates.</>, 'Content they authored stays with the organization and keeps their name for audit.', 'To give access again you’ll need to send a new invitation.']}
        onConfirm={(r) => { const m = d!.m; o.setMembers((ms) => ms.filter((x) => x.id !== m.id)); o.log({ kind: 'membership', text: `removed ${nameOf(m.userId)} from the organization`, target: nameOf(m.userId), detail: r }); o.logRole({ kind: 'Role revoked', role: roleName(o.roleById(m.roleId)), target: nameOf(m.userId), detail: 'Membership removed' }); setD(null); if (o.route.view === 'member') o.go({ page: 'team', view: 'members' }); o.toast({ tone: 'success', title: 'Member removed in this prototype', body: 'Their VCS account was not affected. ' + PROTO }); }} />
      <LastOwnerDialog open={d?.kind === 'last-owner'} action={d?.action ?? 'change'} onClose={() => setD(null)} onTransfer={() => setD({ kind: 'transfer', m: d!.m })} />
      <TransferDialog open={d?.kind === 'transfer'} onClose={() => setD(null)} />
    </>
  );
  const lastOwner = (m: Member, action = 'remove') => setD({ kind: 'last-owner', m, action });
  return { open, dialogs, guard, lastOwner };
}

/* ---------------- screen 12 · edit member role ---------------- */
export function EditRoleDialog({ m, onClose, onLastOwner, presetRole }: { m: Member; onClose: () => void; onLastOwner: () => void; presetRole?: string }) {
  const o = useOrg();
  const cur = o.roleById(m.roleId);
  const [to, setTo] = useState<string>(presetRole ?? m.roleId);
  const [ack, setAck] = useState(false);
  const [touched, setTouched] = useState(false);
  const next = o.roleById(to);
  const diff = permDiff(cur.perms, next.perms);
  const self = m.userId === o.me.id;
  const ownerOnly = (r: Role) => r.id === 'owner' && o.myRole?.id !== 'owner';
  const save = () => {
    setTouched(true);
    if (to === m.roleId) return;
    if (o.isLastOwner(m) && to !== 'owner') { onLastOwner(); return; }
    if (!ack) return;
    o.setMembers((ms) => ms.map((x) => (x.id === m.id ? { ...x, roleId: to } : x)));
    o.logRole({ kind: 'Role revoked', role: cur.name, target: nameOf(m.userId) });
    o.logRole({ kind: 'Role assigned', role: next.name, target: nameOf(m.userId), detail: `Previously ${cur.name}` });
    o.log({ kind: 'role', text: `changed ${nameOf(m.userId)}’s role to ${next.name}`, target: nameOf(m.userId), detail: `${cur.name} → ${next.name}` });
    onClose(); o.toast({ tone: 'success', title: 'Role change recorded in this prototype', body: `${nameOf(m.userId)} is shown as ${next.name}. Permissions are not enforced by this prototype.` });
  };
  return (
    <Modal open onClose={onClose} title="Change member role" icon="key" tone="brand" size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={to === m.roleId}>Change role</Button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-control border border-line bg-surface-2 p-3"><Avatar name={nameOf(m.userId)} size={36} /><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">{nameOf(m.userId)}{self && <span className="ms-1 text-[12px] font-normal text-ink-3">(you)</span>}</p><p className="text-[12px] text-ink-3">{userById(m.userId).email} · <span className="font-mono">{m.userId}</span></p></div><span className="text-[13px] text-ink-2">Current: <RoleTag r={cur} /></span></div>
        {o.isLastOwner(m) && <Alert tone="warning" title="Last active owner">This member is the only active Organization Owner. Transfer ownership before choosing a different role.</Alert>}
        {self && !o.isLastOwner(m) && <Alert tone="warning" title="You’re changing your own role">You may lose access to this page. Another administrator would need to restore it.</Alert>}
        <fieldset><legend className="mb-2 text-[13px] font-medium">New role</legend>
          <div className="grid gap-2 sm:grid-cols-2">{o.roles.map((r) => { const dis = r.status === 'Inactive' || ownerOnly(r); return (
            <label key={r.id} className={cx('flex gap-3 rounded-control border p-3', dis ? 'cursor-not-allowed opacity-55' : 'cursor-pointer', to === r.id ? 'border-brand bg-brand-50' : 'border-line hover:border-brand-200')}>
              <input type="radio" name="new-role" disabled={dis} checked={to === r.id} onChange={() => { setTo(r.id); setAck(false); }} className="mt-1 accent-[var(--color-brand)]" />
              <span className="min-w-0"><span className="flex flex-wrap items-center gap-1.5 text-[14px] font-medium"><span className="h-2 w-2 rounded-full" style={{ background: r.color }} />{r.name}{r.type === 'Custom' && <Badge tone="neutral">Custom</Badge>}{r.id === m.roleId && <Badge tone="brand">Current</Badge>}</span>
                <span className="mt-0.5 block text-[12px] text-ink-3">{r.status === 'Inactive' ? 'Inactive — reactivate the role before assigning it.' : ownerOnly(r) ? 'Only an owner can assign the Owner role.' : r.desc}</span></span></label>); })}</div></fieldset>
        <div className="rounded-control border border-line bg-surface-2 p-3 text-[13px] text-ink-3"><Icon name="lock" size={13} className="me-1 inline" />Platform Admin access can’t be granted from an organization. It is managed only by VCS.</div>
        {to !== m.roleId && <ChangeSummary from={cur} to={next} diff={diff} who={nameOf(m.userId)} />}
        {to !== m.roleId && <Checkbox checked={ack} onChange={setAck} invalid={touched && !ack} label={`I’ve reviewed the permission changes for ${nameOf(m.userId)}.`} />}
        {touched && to !== m.roleId && !ack && <p className="text-[12px] text-error-700">Confirm you’ve reviewed the changes.</p>}
      </div>
    </Modal>
  );
}
export function ChangeSummary({ from, to, diff, who }: { from: Role; to: Role; diff: { added: string[]; removed: string[] }; who: string }) {
  return (
    <div className="rounded-control border border-line p-3">
      <p className="text-[13px] font-semibold">Change summary</p>
      <p className="mt-1 text-[13px] text-ink-2">{who}: <b>{from.name}</b> → <b>{to.name}</b> · {diff.added.length} permission{diff.added.length === 1 ? '' : 's'} added, {diff.removed.length} removed</p>
      <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[420px] text-[12px]"><thead><tr><th className="py-1 text-start font-medium text-ink-3">Area</th><th className="py-1 text-start font-medium text-ink-3">Now</th><th className="py-1 text-start font-medium text-ink-3">After</th></tr></thead>
        <tbody>{CATS.map((c) => { const a = levelOf(from.perms, c.id), b = levelOf(to.perms, c.id); return <tr key={c.id} className={cx(a !== b && 'bg-brand-50/50')}><td className="py-1 pe-2">{c.short}</td><td className="py-1 pe-2"><LevelChip l={a} compact /></td><td className="py-1"><LevelChip l={b} compact />{a !== b && <span className="ms-1 text-brand-dark">•</span>}</td></tr>; })}</tbody></table></div>
      {(diff.added.length > 0 || diff.removed.length > 0) && <div className="mt-2 grid gap-2 sm:grid-cols-2 text-[12px]">
        {diff.added.length > 0 && <div><p className="font-medium text-success-700">Gains</p><ul className="mt-1 space-y-0.5">{diff.added.slice(0, 8).map((p) => <li key={p}>+ {PERMS.find((x) => x.id === p)?.label}</li>)}{diff.added.length > 8 && <li className="text-ink-3">+ {diff.added.length - 8} more</li>}</ul></div>}
        {diff.removed.length > 0 && <div><p className="font-medium text-error-700">Loses</p><ul className="mt-1 space-y-0.5">{diff.removed.slice(0, 8).map((p) => <li key={p}>− {PERMS.find((x) => x.id === p)?.label}</li>)}{diff.removed.length > 8 && <li className="text-ink-3">− {diff.removed.length - 8} more</li>}</ul></div>}
      </div>}
    </div>
  );
}

/* ---------------- screen 8 · member list (+ 13 bulk) ---------------- */
type MK = 'name' | 'role' | 'status' | 'joined' | 'last';
export function MemberList() {
  const o = useOrg();
  const { members, go, route, can, dataMode, org } = o;
  const loading = useLoading(`members-${org.id}`);
  const acts = useMemberActions();
  const [q, setQ] = useState(route.filter?.q ?? '');
  const [role, setRole] = useState<string | null>(route.filter?.role ?? null);
  const [status, setStatus] = useState<string | null>(route.filter?.status ?? null);
  const [joined, setJoined] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort<MK>>({ k: 'name', d: 1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>(route.select ?? []);
  const [bulk, setBulk] = useState<string | null>(route.dialog?.startsWith('bulk-') ? route.dialog.slice(5) : null);
  const [invite, setInvite] = useState(route.dialog === 'invite');
  useEffect(() => { setInvite(route.dialog === 'invite'); setStatus(route.filter?.status ?? null); setSel(route.select ?? []); setBulk(route.dialog?.startsWith('bulk-') ? route.dialog.slice(5) : null); if (route.dialog === 'last-owner') { const m = members.find((x) => x.roleId === 'owner' && x.status === 'Active'); if (m) acts.lastOwner(m); } }, [route]);
  useEffect(() => setPage(1), [q, role, status, joined]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const since = joined === '30' ? addDays(TODAY, -30) : joined === '365' ? addDays(TODAY, -365) : joined === 'older' ? null : null;
    return members.filter((m) => {
      const u = userById(m.userId);
      if (needle && !`${fullName(u)} ${u.email} ${m.userId}`.toLowerCase().includes(needle)) return false;
      if (role && m.roleId !== role) return false;
      if (status && m.status !== status) return false;
      if (since && m.joined < since) return false;
      if (joined === 'older' && m.joined >= addDays(TODAY, -365)) return false;
      return true;
    }).sort(cmp((m) => (sort.k === 'name' ? nameOf(m.userId) : sort.k === 'role' ? o.roleById(m.roleId).name : sort.k === 'status' ? m.status : sort.k === 'joined' ? m.joined : m.lastActive ?? ''), sort.d));
  }, [members, q, role, status, joined, sort]);
  const pageRows = rows.slice((page - 1) * size, page * size);
  const filtered = !!(role || status || joined);
  const allOn = pageRows.length > 0 && pageRows.every((m) => sel.includes(m.id));
  if (!can('team.view')) return <NoPermission perm="team.view" what="view the team" />;
  const exportCsv = (n: number) => o.toast({ tone: 'success', title: `Export prepared (${n} member${n === 1 ? '' : 's'})`, body: 'Prototype — no file was downloaded. Exports include name, email, role, status and dates; never passwords.' });
  return (
    <>
      <TeamHead /><TeamTabs /><SuspendedNote />
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search by name, email or user ID" className="lg:w-80" />
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
            <Select value={role} onChange={(v) => setRole(v || null)} placeholder="All roles" options={[{ value: '', label: 'All roles' }, ...o.roles.map((r) => ({ value: r.id, label: r.name }))]} />
            <Select value={status} onChange={(v) => setStatus(v || null)} placeholder="All statuses" options={[{ value: '', label: 'All statuses' }, ...['Active', 'Pending', 'Suspended'].map((s) => ({ value: s, label: s }))]} />
            <Select value={joined} onChange={(v) => setJoined(v || null)} placeholder="Joined any time" options={[{ value: '', label: 'Joined any time' }, { value: '30', label: 'Last 30 days' }, { value: '365', label: 'Last 12 months' }, { value: 'older', label: 'More than a year ago' }]} />
          </div>
          <Button variant="outline" leftIcon="download" onClick={() => exportCsv(rows.length)}>Export</Button>
        </div>
        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-200 bg-brand-50 px-4 py-2.5" role="region" aria-label="Bulk actions">
            <b className="text-[13px] font-semibold text-brand-dark">{sel.length} selected</b><button onClick={() => setSel([])} className={cx('text-[13px] text-brand-dark underline cursor-pointer', focusRing)}>Clear</button>
            <div className="ms-auto flex flex-wrap gap-2">
              <Guarded perm="team.role" size="sm" variant="outline" leftIcon="key" onClick={() => setBulk('role')}>Change role</Guarded>
              <Guarded perm="team.suspend" size="sm" variant="outline" leftIcon="lock" onClick={() => setBulk('suspend')}>Suspend</Guarded>
              <Guarded perm="team.suspend" size="sm" variant="outline" leftIcon="refresh" onClick={() => setBulk('reactivate')}>Reactivate</Guarded>
              <Guarded perm="team.remove" size="sm" variant="outline" leftIcon="trash" onClick={() => setBulk('remove')}>Remove</Guarded>
              <Button size="sm" variant="outline" leftIcon="download" onClick={() => exportCsv(sel.length)}>Export</Button>
            </div>
          </div>
        )}
        {dataMode === 'error' ? <div className="p-5"><VLoadError what="team members" onRetry={() => go({ page: 'team', view: 'members' })} /></div>
          : loading ? <TableSkeleton rows={6} cols={7} />
          : members.length <= 1 && !q && !filtered ? <EmptyState icon="users" title="No other members yet" body="Invite colleagues to start building your team." action={<Guarded perm="team.invite" leftIcon="plus" onClick={() => setInvite(true)}>Invite member</Guarded>} />
          : !rows.length ? <NoResults q={q} filtered={!q && filtered} onClear={() => { setQ(''); setRole(null); setStatus(null); setJoined(null); }} />
          : <>
            <div className="overflow-x-auto"><table className="w-full min-w-[960px] text-[13px]">
              <thead className="border-b border-line bg-surface-2/60"><tr>
                <th scope="col" className="w-10 px-4"><Checkbox checked={allOn} indeterminate={!allOn && pageRows.some((m) => sel.includes(m.id))} onChange={(v) => setSel((s) => (v ? [...new Set([...s, ...pageRows.map((m) => m.id)])] : s.filter((x) => !pageRows.some((m) => m.id === x))))} label={<span className="sr-only">Select all on this page</span>} /></th>
                <SortTh k="name" label="Member" sort={sort} setSort={setSort} /><SortTh label="Email" sort={sort} setSort={setSort} /><SortTh k="role" label="Role" sort={sort} setSort={setSort} /><SortTh k="status" label="Membership" sort={sort} setSort={setSort} /><SortTh k="joined" label="Joined" sort={sort} setSort={setSort} /><SortTh k="last" label="Last active" sort={sort} setSort={setSort} /><th scope="col" className="sticky end-0 bg-surface-2 px-3 text-end text-[12px] font-semibold text-ink-3 shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]">Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-line">{pageRows.map((m) => { const u = userById(m.userId); const r = o.roleById(m.roleId); const self = m.userId === o.me.id; return (
                <tr key={m.id} className={cx('hover:bg-surface-2', sel.includes(m.id) && 'bg-brand-50/40')}>
                  <td className="px-4"><Checkbox checked={sel.includes(m.id)} onChange={(v) => setSel((s) => (v ? [...s, m.id] : s.filter((x) => x !== m.id)))} label={<span className="sr-only">Select {fullName(u)}</span>} /></td>
                  <td className="px-3 py-2.5"><button onClick={() => go({ page: 'team', view: 'member', id: m.id })} className={cx('flex items-center gap-2.5 text-start cursor-pointer', focusRing)}><Avatar name={fullName(u)} size={32} /><span><span className="block font-medium hover:text-brand-dark">{fullName(u)}{self && <span className="ms-1 text-[12px] font-normal text-ink-3">(you)</span>}</span><span className="block text-[12px] text-ink-3">{m.title}</span></span></button></td>
                  <td className="px-3 text-ink-2 break-all">{u.email}</td>
                  <td className="px-3"><RoleTag r={r} onClick={() => go({ page: 'roles', view: 'role', id: r.id })} />{o.isLastOwner(m) && <span className="ms-1 inline-flex align-middle" title="Last active owner — protected"><Icon name="shield" size={14} className="text-warning-700" /></span>}</td>
                  <td className="px-3"><MemberBadge s={m.status} /></td><td className="px-3 tabular text-ink-2">{fmtD(m.joined)}</td><td className="px-3 text-ink-3">{ago(m.lastActive)}</td>
                  <td className={cx('sticky end-0 px-3 text-end shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]', sel.includes(m.id) ? 'bg-brand-50' : 'bg-surface')}><Menu width="w-56" trigger={({ toggle, open }) => <IconButton icon="more" label={`Actions for ${fullName(u)}`} onClick={toggle} aria-expanded={open} tooltip={false} />}
                    items={[{ label: 'View details', icon: 'eye', onSelect: () => go({ page: 'team', view: 'member', id: m.id }) }, { label: 'Edit role', icon: 'key', onSelect: () => acts.open('role', m), disabled: !!acts.guard(m, 'role') },
                      ...(m.status === 'Pending' ? [{ label: 'Approve membership', icon: 'check-circle' as IconName, onSelect: () => acts.open('approve', m), disabled: !!acts.guard(m, 'suspend') }] : m.status === 'Suspended' ? [{ label: 'Reactivate', icon: 'refresh' as IconName, onSelect: () => acts.open('reactivate', m), disabled: !!acts.guard(m, 'suspend') }] : [{ label: 'Suspend', icon: 'lock' as IconName, onSelect: () => acts.open('suspend', m), disabled: !!acts.guard(m, 'suspend') }]),
                      { divider: true, label: '' }, { label: 'Remove from organization', icon: 'trash', danger: true, onSelect: () => acts.open('remove', m), disabled: !!acts.guard(m, 'remove') }]} /></td>
                </tr>); })}</tbody></table></div>
            <div className="border-t border-line p-3"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / size))} onPage={setPage} total={rows.length} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>
          </>}
      </Panel>
      {acts.dialogs}
      <InviteDialog open={invite} onClose={() => { setInvite(false); if (route.dialog) go({ ...route, dialog: undefined }); }} />
      {bulk && <BulkDialog kind={bulk} ids={sel} onClose={() => setBulk(null)} onDone={() => { setBulk(null); setSel([]); }} />}
    </>
  );
}

/* ---------------- screen 13 · bulk ---------------- */
function BulkDialog({ kind, ids, onClose, onDone }: { kind: string; ids: string[]; onClose: () => void; onDone: () => void }) {
  const o = useOrg();
  const guard = useGuard();
  const [to, setTo] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const chosen = o.members.filter((m) => ids.includes(m.id));
  const act: Act = kind === 'role' ? 'role' : kind === 'remove' ? 'remove' : 'suspend';
  const skip = chosen.map((m) => {
    const why = guard(m, act) ?? (o.isLastOwner(m) && (kind !== 'role' || to !== 'owner') ? 'Last active owner — transfer ownership first' : null)
      ?? (kind === 'suspend' && m.status === 'Suspended' ? 'Already suspended' : null) ?? (kind === 'reactivate' && m.status !== 'Suspended' ? 'Not suspended' : null) ?? (kind === 'role' && to === m.roleId ? 'Already has this role' : null);
    return { m, why };
  });
  const ok = skip.filter((x) => !x.why).map((x) => x.m);
  const needReason = kind === 'suspend' || kind === 'remove';
  const label = { role: 'Change role', suspend: 'Suspend memberships', reactivate: 'Reactivate memberships', remove: 'Remove from organization' }[kind] ?? kind;
  const run = () => {
    setTouched(true);
    if (kind === 'role' && !to) return; if (needReason && reason.trim().length < 10) return; if (!ok.length) return;
    const okIds = ok.map((m) => m.id);
    if (kind === 'remove') o.setMembers((ms) => ms.filter((m) => !okIds.includes(m.id)));
    else o.setMembers((ms) => ms.map((m) => (okIds.includes(m.id) ? (kind === 'role' ? { ...m, roleId: to! } : { ...m, status: kind === 'suspend' ? 'Suspended' : 'Active' }) : m)));
    o.log({ kind: kind === 'suspend' ? 'suspended' : kind === 'role' ? 'role' : 'membership', text: `${kind === 'role' ? `changed the role of ${ok.length} members to ${o.roleById(to!).name}` : `${kind === 'suspend' ? 'suspended' : kind === 'reactivate' ? 'reactivated' : 'removed'} ${ok.length} member${ok.length > 1 ? 's' : ''}`} (bulk action)`, target: ok.map((m) => nameOf(m.userId)).join(', '), detail: reason || undefined });
    if (kind === 'role') ok.forEach((m) => o.logRole({ kind: 'Role assigned', role: o.roleById(to!).name, target: nameOf(m.userId), detail: `Bulk change from ${o.roleById(m.roleId).name}` }));
    onDone(); o.toast({ tone: 'success', title: `${label}: ${ok.length} updated in this prototype`, body: `${skip.length - ok.length ? `${skip.length - ok.length} skipped. ` : ''}${kind === 'remove' ? 'VCS accounts were not deleted. ' : ''}${PROTO}` });
  };
  return (
    <Modal open onClose={onClose} title={`${label} · ${chosen.length} selected`} icon={kind === 'remove' ? 'trash' : kind === 'role' ? 'key' : kind === 'suspend' ? 'lock' : 'refresh'} tone={kind === 'remove' ? 'error' : kind === 'suspend' ? 'warning' : 'brand'} size="md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={kind === 'remove' ? 'destructive' : 'primary'} disabled={!ok.length} onClick={run}>{label} ({ok.length})</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">
        {kind === 'role' && <Field label="New role" htmlFor="b-role" required error={touched && !to ? 'Choose a role' : undefined}><Select id="b-role" value={to} invalid={touched && !to} onChange={setTo} options={o.roles.filter((r) => r.status === 'Active' && !(r.id === 'owner' && o.myRole?.id !== 'owner')).map((r) => ({ value: r.id, label: r.name }))} /></Field>}
        <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-control border border-line">{skip.map(({ m, why }) => (
          <li key={m.id} className="flex items-center gap-2.5 px-3 py-2"><Avatar name={nameOf(m.userId)} size={26} /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-ink">{nameOf(m.userId)}</span>{why && <span className="block text-[12px] text-warning-700">Skipped: {why}</span>}</span>{why ? <Badge tone="warning">Skipped</Badge> : <Badge tone="success">Included</Badge>}</li>))}</ul>
        {kind === 'remove' && <Alert tone="info" title="Accounts are kept">Only memberships in {o.org.name} are removed. Each person’s VCS account stays active.</Alert>}
        {kind === 'suspend' && <Alert tone="info" title="Membership only">Suspended members keep their VCS accounts and access to other organizations.</Alert>}
        {needReason && <Field label="Reason" htmlFor="b-reason" required error={touched && reason.trim().length < 10 ? 'Enter a reason of at least 10 characters' : undefined} hint="Recorded in the workspace activity log."><Textarea id="b-reason" rows={2} maxLength={300} value={reason} invalid={touched && reason.trim().length < 10} onChange={(e) => setReason(e.target.value)} /></Field>}
        {!ok.length && <Alert tone="warning" title="Nothing to update">Every selected member is protected or already in this state.</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------- screen 9 · invite member ---------------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const o = useOrg();
  const blank = { email: '', first: '', last: '', role: null as string | null, extra: [] as string[], message: '' };
  const [f, setF] = useState(blank);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF(blank); setTouched(false); } }, [open]);
  const email = f.email.trim().toLowerCase();
  const existing = GLOBAL_USERS.find((u) => u.email.toLowerCase() === email);
  const already = existing && o.members.find((m) => m.userId === existing.id);
  const invited = o.invites.find((i) => i.email.toLowerCase() === email && i.status === 'Pending');
  const role = f.role ? o.roleById(f.role) : null;
  const extraOptions = PERMS.filter((p) => p.view && CATS.find((c) => c.id === p.cat)?.available !== undefined && !(role?.perms.includes(p.id)));
  const errs = {
    email: !email ? 'Enter an email address' : !EMAIL_RE.test(email) ? 'Enter a valid email address, like name@company.com' : already ? `${fullName(existing!)} is already a member (${already.status.toLowerCase()})` : invited ? `An invitation to this email is already pending (${invited.id})` : undefined,
    role: !f.role ? 'Choose a role' : undefined,
    message: f.message.length > 500 ? 'Keep the message to 500 characters' : undefined,
  };
  const bad = Object.values(errs).some(Boolean);
  const send = async () => {
    setTouched(true); if (bad) return;
    setBusy(true); await new Promise((x) => setTimeout(x, 700)); setBusy(false);
    const id = `INV-${7013 + o.invites.length}`;
    const inv: Invite = { id, orgId: o.org.id, email, first: f.first || undefined, last: f.last || undefined, roleId: f.role!, invitedBy: fullName(o.me), sent: TODAY, expires: addDays(TODAY, 7), status: 'Pending', message: f.message || undefined, existingUserId: existing?.id, extra: f.extra.length ? f.extra : undefined };
    o.setInvites((xs) => [inv, ...xs]);
    o.log({ kind: 'invite', text: `invited ${email} as ${role!.name}`, target: id, detail: existing ? 'Existing VCS account — membership links after acceptance' : 'New to VCS — will register before joining' });
    onClose(); o.toast({ tone: 'success', title: 'Invitation created in this prototype', body: `${id} is listed as pending. No email was sent.` });
  };
  if (!open) return null;
  if (!o.can('team.invite')) return <Modal open onClose={onClose} title="You can’t invite members" icon="lock" tone="warning" footer={<Button onClick={onClose}>Close</Button>}><p className="text-[14px] text-ink-2">Your role ({o.myRole?.name}) doesn’t include “Invite members”. Ask an organization administrator.</p></Modal>;
  return (
    <Modal open onClose={onClose} title={`Invite a member to ${o.org.name}`} icon="mail" tone="brand" size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button leftIcon="mail" loading={busy} onClick={send}>Send invitation</Button></>}>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-4">
          <Field label="Email address" htmlFor="i-email" required error={touched ? errs.email : undefined}><TextInput id="i-email" type="email" autoComplete="off" value={f.email} invalid={touched && !!errs.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="name@company.com" /></Field>
          {EMAIL_RE.test(email) && !already && !invited && <div className={cx('flex gap-2 rounded-control border p-3 text-[13px]', existing ? 'border-info/30 bg-info-50 text-info-700' : 'border-line bg-surface-2 text-ink-2')}><Icon name={existing ? 'user' : 'plus'} size={16} className="mt-0.5 shrink-0" />{existing ? <span><b>Existing VCS account.</b> After they accept, this membership is added to their current account. No new account is created.</span> : <span><b>New to VCS.</b> They’ll create a VCS account (or sign in) from the invitation, then join {o.org.name}.</span>}</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" htmlFor="i-first" optional><TextInput id="i-first" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></Field>
            <Field label="Last name" htmlFor="i-last" optional><TextInput id="i-last" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} /></Field>
          </div>
          <Field label="Role" htmlFor="i-role" required error={touched ? errs.role : undefined} hint={role ? role.desc : 'Choose what they can do in this organization.'}><Select id="i-role" value={f.role} invalid={touched && !!errs.role} onChange={(v) => setF({ ...f, role: v, extra: [] })} options={o.roles.filter((r) => r.status === 'Active' && !(r.id === 'owner' && o.myRole?.id !== 'owner')).map((r) => ({ value: r.id, label: r.name, hint: r.type === 'Custom' ? 'Custom role' : undefined }))} /></Field>
          <Field label="Additional view permissions" htmlFor="i-extra" optional hint="Your organization’s policy allows adding view-only access on invitation. Editing, approval and financial permissions come only from roles.">
            <MultiSelect id="i-extra" value={f.extra} onChange={(v) => setF({ ...f, extra: v })} options={extraOptions.map((p) => ({ value: p.id, label: p.label }))} placeholder={role ? 'None' : 'Choose a role first'} /></Field>
          <Field label="Personal message" htmlFor="i-msg" optional error={touched ? errs.message : undefined}><Textarea id="i-msg" rows={3} maxLength={500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="Add a short welcome note" /></Field>
        </div>
        <aside className="rounded-card border border-line bg-surface-2 p-4" aria-label="Invitation preview">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Invitation preview</p>
          <div className="mt-3 rounded-control border border-line bg-surface p-4 text-[13px]">
            <p className="text-ink-3">From VCS on behalf of {o.org.name}</p>
            <p className="mt-2 font-semibold">{f.first ? `Hi ${f.first},` : 'Hi,'}</p>
            <p className="mt-1 text-ink-2">{fullName(o.me)} invited you to join <b>{o.org.name}</b> as <b>{role?.name ?? '…'}</b>.</p>
            {f.message && <p className="mt-2 rounded-control bg-surface-2 p-2 italic text-ink-2">“{f.message}”</p>}
            <span className="mt-3 inline-block rounded-control bg-brand-dark px-3 py-1.5 text-[12px] font-semibold text-white">{existing ? 'Sign in to accept' : 'Create account and accept'}</span>
            <p className="mt-3 text-[11px] text-ink-3">Expires in 7 days ({fmtD(addDays(TODAY, 7))}).</p>
          </div>
          {role && <div className="mt-3"><p className="text-[12px] font-medium text-ink-2">Access they’ll get</p><ul className="mt-1.5 space-y-1">{CATS.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 text-[12px]"><span>{c.short}</span><LevelChip l={levelOf([...role.perms, ...f.extra], c.id)} compact /></li>)}</ul></div>}
        </aside>
      </div>
    </Modal>
  );
}

/* ---------------- screen 10 · invitations ---------------- */
type IK = 'email' | 'sent' | 'expires' | 'status';
export function InvitationsPage() {
  const o = useOrg();
  const { invites, route, go, dataMode, can, org } = o;
  const loading = useLoading(`inv-${org.id}`);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | null>(route.filter?.status ?? null);
  const [sort, setSort] = useState<Sort<IK>>({ k: 'sent', d: -1 });
  const [detail, setDetail] = useState<Invite | null>(route.id ? invites.find((i) => i.id === route.id) ?? null : null);
  const [revoke, setRevoke] = useState<Invite | null>(route.dialog === 'revoke' ? invites.find((i) => i.status === 'Pending') ?? null : null);
  const [invite, setInvite] = useState(false);
  useEffect(() => { setStatus(route.filter?.status ?? null); }, [route]);
  const rows = invites.filter((i) => (!status || i.status === status) && (!q || `${i.email} ${i.id} ${i.invitedBy}`.toLowerCase().includes(q.toLowerCase()))).sort(cmp((i) => i[sort.k] as string, sort.d));
  const resend = (i: Invite) => {
    o.setInvites((xs) => xs.map((x) => (x.id === i.id ? { ...x, status: 'Pending', sent: TODAY, expires: addDays(TODAY, 7) } : x)));
    o.log({ kind: 'invite', text: `resent the invitation to ${i.email}`, target: i.id, detail: `New expiry ${fmtD(addDays(TODAY, 7))}` });
    o.toast({ tone: 'success', title: 'Invitation renewed in this prototype', body: `${i.id} now expires ${fmtD(addDays(TODAY, 7))}. No email was sent.` }); setDetail(null);
  };
  if (!can('team.view')) return <NoPermission perm="team.view" what="view invitations" />;
  return (
    <>
      <TeamHead /><TeamTabs /><SuspendedNote />
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search email, ID or inviter" className="sm:w-80" />
          <div className="flex flex-wrap gap-1.5">{[null, 'Pending', 'Accepted', 'Expired', 'Revoked'].map((s) => <button key={s ?? 'all'} onClick={() => setStatus(s)} aria-pressed={status === s} className={cx('rounded-full border px-3 py-1 text-[13px] font-medium cursor-pointer', focusRing, status === s ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line text-ink-2 hover:border-brand-200')}>{s ?? 'All'} <span className="tabular text-ink-3">{s ? invites.filter((i) => i.status === s).length : invites.length}</span></button>)}</div>
        </div>
        {dataMode === 'error' ? <div className="p-5"><VLoadError what="invitations" onRetry={() => go({ page: 'team', view: 'invitations' })} /></div>
          : loading ? <TableSkeleton rows={5} cols={6} />
          : !invites.length ? <EmptyState icon="mail" title="No invitations yet" body="Invitations you send appear here with their status." action={<Guarded perm="team.invite" leftIcon="plus" onClick={() => setInvite(true)}>Invite member</Guarded>} />
          : !rows.length ? <NoResults q={q} filtered={!q} onClear={() => { setQ(''); setStatus(null); }} />
          : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
            <thead className="border-b border-line bg-surface-2/60"><tr><th className="px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">Invitation</th><SortTh k="email" label="Email" sort={sort} setSort={setSort} /><th className="px-3 text-start text-[12px] font-semibold text-ink-3">Role</th><th className="px-3 text-start text-[12px] font-semibold text-ink-3">Invited by</th><SortTh k="sent" label="Sent" sort={sort} setSort={setSort} /><SortTh k="expires" label="Expires" sort={sort} setSort={setSort} /><SortTh k="status" label="Status" sort={sort} setSort={setSort} /><th className="px-3 text-end text-[12px] font-semibold text-ink-3">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">{rows.map((i) => { const soon = i.status === 'Pending' && i.expires <= addDays(TODAY, 2); return (
              <tr key={i.id} className="hover:bg-surface-2">
                <td className="px-4 py-2.5 font-mono text-[12px]">{i.id}</td>
                <td className="px-3"><span className="font-medium">{i.email}</span>{i.existingUserId && <span className="block text-[11px] text-info-700">Existing VCS account</span>}</td>
                <td className="px-3">{o.roleById(i.roleId).name}</td><td className="px-3 text-ink-2">{i.invitedBy}</td><td className="px-3 tabular">{fmtD(i.sent)}</td>
                <td className={cx('px-3 tabular', soon && 'font-medium text-warning-700')}>{fmtD(i.expires)}{soon && <span className="block text-[11px]">Expires soon</span>}</td>
                <td className="px-3"><InviteBadge s={i.status} /></td>
                <td className="px-3 text-end"><div className="flex justify-end gap-1">
                  {(i.status === 'Pending' || i.status === 'Expired') && can('team.invites') && <Button size="sm" variant="ghost" onClick={() => resend(i)}>Resend</Button>}
                  {i.status === 'Pending' && can('team.invites') && <Button size="sm" variant="ghost" className="text-error-700" onClick={() => setRevoke(i)}>Revoke</Button>}
                  <Button size="sm" variant="outline" onClick={() => setDetail(i)}>Details</Button></div></td>
              </tr>); })}</tbody></table></div>}
      </Panel>
      <Drawer open={!!detail} onClose={() => setDetail(null)} title={detail ? `Invitation ${detail.id}` : ''} description={detail?.email}
        footer={detail && <>{(detail.status === 'Pending' || detail.status === 'Expired') && can('team.invites') && <Button variant="outline" onClick={() => resend(detail)}>{detail.status === 'Expired' ? 'Send again' : 'Resend'}</Button>}{detail.status === 'Pending' && can('team.invites') && <Button variant="destructive" onClick={() => { setRevoke(detail); setDetail(null); }}>Revoke</Button>}</>}>
        {detail && <div className="space-y-4">
          <InviteBadge s={detail.status} />
          {detail.status === 'Expired' && <Alert tone="warning" title="This invitation expired">The link no longer works. Send it again to give a new 7-day link.</Alert>}
          {detail.status === 'Revoked' && <Alert tone="error" title="Revoked">The link was disabled and can’t be used.</Alert>}
          <DL cols={1} rows={[['Email', detail.email], ['Name', [detail.first, detail.last].filter(Boolean).join(' ')], ['Role', o.roleById(detail.roleId).name], ['Extra permissions', detail.extra?.map((p) => PERMS.find((x) => x.id === p)?.label).join(', ')], ['Invited by', detail.invitedBy], ['Sent', fmtD(detail.sent)], ['Expires', fmtD(detail.expires)], ['Account', detail.existingUserId ? <>Existing VCS account <span className="font-mono text-[12px]">{detail.existingUserId}</span></> : 'Will register on acceptance'], ['Message', detail.message]]} />
          <p className="text-[12px] text-ink-3">Accepting creates a membership in {o.org.name}. VCS never creates a second account for the same person.</p>
        </div>}
      </Drawer>
      <ConfirmDialog open={!!revoke} onClose={() => setRevoke(null)} destructive title="Revoke this invitation?" icon="x-circle" tone="error" confirmLabel="Revoke invitation" reason="optional" reasonHint="Recorded in the workspace activity log."
        body={<>The link sent to <b>{revoke?.email}</b> will stop working.</>} consequences={['They aren’t notified in this prototype.', 'You can send a new invitation later.']}
        onConfirm={(r) => { const i = revoke!; o.setInvites((xs) => xs.map((x) => (x.id === i.id ? { ...x, status: 'Revoked' } : x))); o.log({ kind: 'invite', text: `revoked the invitation to ${i.email}`, target: i.id, detail: r || undefined }); setRevoke(null); o.toast({ tone: 'success', title: 'Invitation revoked in this prototype', body: PROTO }); }} />
      <InviteDialog open={invite} onClose={() => setInvite(false)} />
    </>
  );
}

/* ---------------- screen 11 · member details ---------------- */
export function MemberPage({ id }: { id?: string }) {
  const o = useOrg();
  const acts = useMemberActions();
  const loading = useLoading(`member-${id}`);
  const m = o.members.find((x) => x.id === id);
  useEffect(() => { if (m && o.route.dialog === 'role') acts.open('role', m); }, [id, o.route.dialog]);
  if (!o.can('team.view')) return <NoPermission perm="team.view" what="view team members" />;
  if (!m) return <><PageHead back={{ label: 'Members', onClick: () => o.go({ page: 'team', view: 'members' }) }} title="Member not found" /><EmptyState icon="user" title="This member isn’t in this organization" body="They may have been removed, or the link belongs to another organization." action={<Button onClick={() => o.go({ page: 'team', view: 'members' })}>Back to members</Button>} /></>;
  const u = userById(m.userId);
  const r = o.roleById(m.roleId);
  const self = u.id === o.me.id;
  const acts2 = o.activity.filter((a) => a.target === fullName(u) || a.actor === fullName(u)).slice(0, 6);
  return (
    <>
      <PageHead back={{ label: 'Members', onClick: () => o.go({ page: 'team', view: 'members' }) }} title={<span className="flex items-center gap-3"><Avatar name={fullName(u)} size={40} />{fullName(u)}{self && <span className="text-[14px] font-normal text-ink-3">(you)</span>}</span>} meta={<MemberBadge s={m.status} />}
        actions={<>
          {m.status === 'Pending' && <Button leftIcon="check-circle" onClick={() => acts.open('approve', m)} disabled={!!acts.guard(m, 'suspend')}>Approve</Button>}
          <Button variant="outline" leftIcon="key" onClick={() => acts.open('role', m)} disabled={!!acts.guard(m, 'role')} title={acts.guard(m, 'role') ?? undefined}>Change role</Button>
          {m.status === 'Suspended' ? <Button variant="outline" leftIcon="refresh" onClick={() => acts.open('reactivate', m)} disabled={!!acts.guard(m, 'suspend')}>Reactivate</Button> : m.status === 'Active' && <Button variant="outline" leftIcon="lock" onClick={() => acts.open('suspend', m)} disabled={!!acts.guard(m, 'suspend')} title={acts.guard(m, 'suspend') ?? undefined}>Suspend</Button>}
          <Button variant="destructive" leftIcon="trash" onClick={() => acts.open('remove', m)} disabled={!!acts.guard(m, 'remove')} title={acts.guard(m, 'remove') ?? undefined}>Remove</Button></>} />
      <SuspendedNote />
      {o.isLastOwner(m) && <div className="mb-4"><Alert tone="warning" title="Protected: last active owner">This member can’t be removed, suspended or given another role until ownership is transferred to someone else.</Alert></div>}
      {m.status === 'Suspended' && <div className="mb-4"><Alert tone="error" title="Membership suspended">{m.note ?? 'They can’t access this organization.'} Their VCS account is still <b>{u.status.toLowerCase()}</b>.</Alert></div>}
      {m.status === 'Pending' && <div className="mb-4"><Alert tone="warning" title="Waiting for approval">{m.note ?? 'Accepted an invitation; an administrator must approve the membership.'}</Alert></div>}
      {loading ? <Skeleton className="h-72 rounded-card" /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <Panel title="Membership in this organization"><DL rows={[['Organization', o.org.name], ['Membership ID', <span className="font-mono">{m.id}</span>], ['Role', <RoleTag r={r} onClick={() => o.go({ page: 'roles', view: 'role', id: r.id })} />], ['Membership status', <MemberBadge s={m.status} />], ['Job title', m.title], ['Joined', fmtD(m.joined)], ['Last active here', m.lastActive ? fmtDT(m.lastActive) : 'Never']]} /></Panel>
            <Panel title="Effective permissions" actions={<Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => o.go({ page: 'roles', view: 'role', id: r.id })}>View role</Button>}>
              {m.status !== 'Active' && <div className="mb-3"><Alert tone="warning" title="Not in effect">{m.status === 'Suspended' ? 'Suspended members have no access, whatever their role allows.' : 'Permissions apply once the membership is approved.'}</Alert></div>}
              {r.status === 'Inactive' && <div className="mb-3"><Alert tone="warning" title="Role is inactive">Members with an inactive role have no permissions until it’s reactivated or they’re given another role.</Alert></div>}
              <ul className="divide-y divide-line">{CATS.map((c) => { const ps = PERMS.filter((p) => p.cat === c.id && r.perms.includes(p.id)); return (
                <li key={c.id} className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-start"><span className="flex w-48 shrink-0 items-center gap-2 text-[14px] font-medium"><Icon name={c.icon as IconName} size={15} className="text-ink-3" />{c.label}</span>
                  <span className="min-w-0 flex-1"><LevelChip l={levelOf(r.perms, c.id)} />{ps.length > 0 && <span className="mt-1 block text-[12px] text-ink-3">{ps.map((p) => p.label).join(' · ')}</span>}{!c.available && ps.length > 0 && <span className="mt-0.5 block text-[11px] text-ink-3">Takes effect when this module is available.</span>}</span></li>); })}</ul>
            </Panel>
            <Panel title="Recent activity">{acts2.length ? <Timeline items={acts2.map((a) => ({ id: a.id, at: a.at, actor: a.actor, text: a.text, detail: a.detail, icon: ACT_ICON[a.kind], tone: ACT_TONE[a.kind] }))} /> : <EmptyState compact icon="clock" title="No recorded activity" />}</Panel>
          </div>
          <aside className="space-y-5">
            <Panel title="VCS account (global identity)">
              <DL cols={1} rows={[['Name', fullName(u)], ['Email', u.email], ['User ID', <span className="font-mono">{u.id}</span>], ['Account status', <Badge tone={u.status === 'Active' ? 'success' : u.status === 'Suspended' ? 'error' : 'neutral'} dot>{u.status}</Badge>], ['Two-step verification', u.mfa ? <Badge tone="success">On</Badge> : <Badge tone="warning">Off</Badge>], ['VCS member since', fmtD(u.since)]]} />
              <p className="mt-4 rounded-control bg-surface-2 p-3 text-[12px] text-ink-2"><Icon name="info" size={13} className="me-1 inline" />The account belongs to the person, not your organization. You can manage their membership here but not their account, password or memberships in other organizations, which stay private to them.</p>
            </Panel>
          </aside>
        </div>
      )}
      {acts.dialogs}
    </>
  );
}
export { TeamTabs };
