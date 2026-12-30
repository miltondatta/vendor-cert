/* VCS · M7 · Academy Dashboard (screen 2). Team figures are live from the workspace; exam, product and customer figures come from those modules. */
import { useContext, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Avatar, Badge, Button, EmptyState, Skeleton, cx, focusRing } from '@/components/ui';
import { TableSkeleton } from '@/features/admin/core/kit';
import { Timeline, type TimelineItem } from '@/features/admin/operations/kit';
import { customersOf, txnsOf } from '@/data/domain/vendorFinance';
import type { Summary } from '@/features/academy-exams/api';
import { useAnyAcademyCan } from '@/features/academy-exams/common';
import { useOrganization } from '@/features/organization-members/api';
import { useApi } from '@/services/auth/useApi';
import { MkCtx } from '@/features/vendor/commerce/kit';
import { TODAY, taxName, userById, type ActKind } from '@/data/domain/vendorIdentity';
import { MemberBadge, OrgMark, PageHead, Panel, VBadge, VLoadError, ago, fmtD, nameOf, useLoading, useOrg } from '@/features/vendor/organization/kit';
import { completionOf } from '@/features/vendor/organization/org';

export const ACT_ICON: Record<ActKind, IconName> = { invite: 'mail', join: 'user', role: 'key', profile: 'building', settings: 'settings', security: 'shield', membership: 'users', expired: 'clock', suspended: 'lock' };
export const ACT_TONE: Record<ActKind, TimelineItem['tone']> = { invite: 'info', join: 'success', role: 'brand', profile: 'neutral', settings: 'neutral', security: 'warning', membership: 'neutral', expired: 'warning', suspended: 'error' };

function Kpi({ label, value, icon, hint, onClick, future, loading }: { label: string; value: number | string; icon: IconName; hint?: string; onClick?: () => void; future?: string; loading?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className={cx('group flex h-full flex-col rounded-card border bg-surface p-4 text-start shadow-card transition-all', focusRing, future ? 'border-dashed border-line-strong' : 'border-line', onClick && 'cursor-pointer hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-pop')}>
      <span className="flex items-start justify-between gap-2"><span className="text-[13px] font-medium text-ink-2">{label}</span><span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', future ? 'bg-surface-2 text-ink-3' : 'bg-brand-50 text-brand-dark')}><Icon name={icon} size={18} /></span></span>
      {loading ? <Skeleton className="mt-2 h-8 w-16" /> : <span className="mt-1 text-[28px] font-semibold leading-tight tabular">{typeof value === 'number' ? value.toLocaleString() : value}</span>}
      {hint && <span className="mt-1 text-[12px] text-ink-3">{hint}</span>}
      <span className="mt-auto pt-2 text-[12px] font-medium">{future ? <span className="flex min-w-0 items-center gap-1.5 text-ink-3"><Badge tone="warning">Sample</Badge><span className="truncate">{future}</span></span> : onClick ? <span className="inline-flex items-center gap-1 text-brand-dark">Open<Icon name="arrow-right" size={12} className="rtl:-scale-x-100" /></span> : null}</span>
    </button>
  );
}

export function DashboardPage() {
  const c = useOrg();
  const { org, members, invites, can, go, toast, myRole, dataMode } = c;
  const loading = useLoading(`dash-${org.id}`);
  const has = dataMode !== 'empty';
  const allProducts = useContext(MkCtx)?.products;
  const mayExams = useAnyAcademyCan()('examination.view');
  const { organization } = useOrganization('academy');
  const examsPath = mayExams && organization ? `/academies/${organization.id}/examinations/summary` : null;
  const stages = useApi<Summary>(examsPath);
  const products = has ? (allProducts ?? []).filter((p) => p.orgId === org.id && !p.archived && p.listing.status === 'Published').length : 0;
  const customers = has ? customersOf(txnsOf(org.id)).length : 0;
  const active = members.filter((m) => m.status === 'Active');
  const pendingInv = invites.filter((i) => i.status === 'Pending');
  const pendingMembers = members.filter((m) => m.status === 'Pending');
  const comp = completionOf(org);
  const ws = c.ws[org.id];
  const checklist = [
    { label: 'Complete organization profile', done: comp.pct >= 100, detail: `${comp.pct}% complete`, go: () => go({ page: 'org', view: 'completion' }) },
    { label: 'Verify organization', done: org.vstatus === 'Approved', detail: org.vstatus === 'Approved' ? 'Verified by VCS' : org.vstatus, go: () => go({ page: 'org', view: 'verification' }) },
    { label: 'Invite team members', done: members.length + invites.length > 1, detail: `${members.length} member${members.length === 1 ? '' : 's'}`, go: () => go({ page: 'team', view: 'members', dialog: 'invite' }) },
    { label: 'Assign roles', done: new Set(members.map((m) => m.roleId)).size > 1, detail: `${new Set(members.map((m) => m.roleId)).size} roles in use`, go: () => go({ page: 'roles', view: 'assign' }) },
    { label: 'Configure workspace settings', done: !!ws?.touched, detail: ws?.touched ? 'Saved' : 'Defaults in use', go: () => go({ page: 'ws-settings' }) },
  ];
  const done = checklist.filter((x) => x.done).length;
  const pendingActions = pendingMembers.length + pendingInv.filter((i) => i.expires <= '2026-12-20').length + (org.vstatus === 'More Information Required' ? 1 : 0) + (comp.pct < 100 ? 1 : 0);
  const recent = [...members].filter((m) => m.status !== 'Suspended').sort((a, b) => (a.joined < b.joined ? 1 : -1)).slice(0, 5);
  const events = c.activity.filter((a) => a.orgId === org.id).slice(0, 7);
  const date = new Date(`${TODAY}T00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const firstName = c.account.first;
  if (dataMode === 'error') return <><PageHead title="Dashboard" /><VLoadError what="your dashboard" onRetry={() => go({ page: 'dashboard' })} /></>;
  return (
    <>
      <section className="mb-5 overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:p-6">
          <OrgMark o={org} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-ink-3">{date}</p>
            <h1 className="text-h1 font-semibold tracking-tight">Welcome back, {firstName}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-ink-2"><span className="font-medium text-ink">{org.name}</span><VBadge s={org.vstatus} /><span className="text-ink-3">You are {myRole ? `${/^[AEIOU]/.test(myRole.name) ? 'an' : 'a'} ${myRole.name}` : 'not assigned a role'}</span></p>
          </div>
          <div className="flex flex-wrap gap-2">
            {can('team.invite') && <Button leftIcon="plus" onClick={() => go({ page: 'team', view: 'members', dialog: 'invite' })}>Invite member</Button>}
            <Button variant="outline" leftIcon="building" onClick={() => go({ page: 'org' })}>Organization profile</Button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi loading={loading} label="Total team members" value={members.length} icon="users" onClick={() => go({ page: 'team', view: 'members' })} hint="All memberships in this organization" />
        <Kpi loading={loading} label="Active team members" value={active.length} icon="check-circle" onClick={() => go({ page: 'team', view: 'members', filter: { status: 'Active' } })} hint={`${members.length - active.length} pending or suspended`} />
        <Kpi loading={loading} label="Pending invitations" value={pendingInv.length} icon="mail" onClick={() => go({ page: 'team', view: 'invitations', filter: { status: 'Pending' } })} hint={pendingInv.length ? `Next expires ${fmtD([...pendingInv].sort((a, b) => (a.expires < b.expires ? -1 : 1))[0].expires)}` : 'None waiting'} />
        <Kpi loading={loading} label="Pending actions" value={pendingActions} icon="inbox" onClick={() => go({ page: 'dashboard', filter: { focus: 'actions' } })} hint="Approvals, expiring invites, profile" />
        <Kpi loading={!!examsPath && !stages.data && !stages.error} label="Published exams" value={stages.data?.stages.published ?? '–'} icon="clipboard" hint={stages.error ? 'Could not be loaded' : 'In Examination Management'} onClick={examsPath ? () => go({ page: 'em', view: 'list', filter: { stage: 'published' } }) : undefined} />
        <Kpi loading={!!examsPath && !stages.data && !stages.error} label="Draft exams" value={stages.data?.stages.draft ?? '–'} icon="edit" hint={stages.error ? 'Could not be loaded' : 'Not submitted for review yet'} onClick={examsPath ? () => go({ page: 'em', view: 'list', filter: { stage: 'draft' } }) : undefined} />
        <Kpi loading={loading} label="Published marketplace products" value={products} icon="store" hint="In Products & Marketplace" onClick={can('mkt.view') ? () => go({ page: 'mk', view: 'listing-list' }) : undefined} />
        <Kpi loading={loading} label="Customers" value={customers} icon="grad-cap" hint="From sample transactions" onClick={can('an.view') && can('fin.dash') ? () => go({ page: 'an', view: 'customers' }) : undefined} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <Panel title="Team overview" pad={false} actions={can('team.view') && <Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ page: 'team' })}>Team management</Button>}>
            <div className="grid grid-cols-3 divide-x divide-line border-b border-line rtl:divide-x-reverse">
              {([['Total', members.length], ['Active', active.length], ['Pending invitations', pendingInv.length]] as [string, number][]).map(([k, v]) => <div key={k} className="px-4 py-3"><p className="text-[12px] text-ink-3">{k}</p><p className="text-[20px] font-semibold tabular">{v}</p></div>)}
            </div>
            {loading ? <TableSkeleton rows={4} cols={5} /> : !recent.length ? <EmptyState compact icon="users" title="Only you so far" body="Invite colleagues to share the work." /> : <>
              <p className="px-5 pt-3 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Recently joined</p>
              <div className="relative overflow-x-auto"><table className="w-full min-w-[620px] text-[13px]">
                <thead><tr>{['Name', 'Email', 'Role', 'Status', 'Last active'].map((h) => <th key={h} scope="col" className="px-5 py-2 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{recent.map((m) => (
                  <tr key={m.id} className="hover:bg-surface-2">
                    <td className="px-5 py-2.5"><button onClick={() => go({ page: 'team' })} className={cx('flex items-center gap-2 font-medium hover:text-brand-dark cursor-pointer', focusRing)}><Avatar name={nameOf(m.userId)} size={28} />{nameOf(m.userId)}</button></td>
                    <td className="px-5 text-ink-2">{userById(m.userId).email}</td>
                    <td className="px-5">{c.roleById(m.roleId).name}</td><td className="px-5"><MemberBadge s={m.status} /></td><td className="px-5 text-ink-3">{ago(m.lastActive)}</td>
                  </tr>))}</tbody></table></div>
            </>}
          </Panel>
          <Panel title="Recent activity" actions={<Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ page: 'activity' })}>Activity log</Button>}>
            {events.length ? <Timeline items={events.map((a) => ({ id: a.id, at: a.at, actor: a.actor, text: a.text, detail: a.detail, icon: ACT_ICON[a.kind], tone: ACT_TONE[a.kind] }))} /> : <EmptyState compact icon="clock" title="No activity yet" />}
          </Panel>
        </div>
        <aside className="space-y-5">
          <Panel title="Organization status">
            <dl className="space-y-2.5 text-[14px]">
              {([['Organization', org.name], ['Verification', <VBadge s={org.vstatus} />], ['Registered', fmtD(org.registered)], ['Industry', `${taxName(org.industry)} · ${taxName(org.category)}`], ['Workspace', org.vstatus === 'Suspended' ? <Badge tone="error">Paused by VCS</Badge> : <Badge tone="success">Active</Badge>]] as [string, ReactNode][]).map(([k, v]) => <div key={k} className="flex items-start justify-between gap-3"><dt className="text-ink-3">{k}</dt><dd className="text-end font-medium">{v}</dd></div>)}
            </dl>
            <div className="mt-4"><div className="flex justify-between text-[13px]"><span className="text-ink-2">Profile completion</span><b className="tabular">{comp.pct}%</b></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={comp.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion"><div className="h-full rounded-full bg-brand" style={{ width: `${comp.pct}%` }} /></div></div>
            <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => go({ page: 'org', view: 'completion' })}>Improve profile</Button>
          </Panel>
          <Panel title="Getting started" actions={<span className="text-[12px] font-medium text-ink-3">{done} of {checklist.length}</span>}>
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand" style={{ width: `${(done / checklist.length) * 100}%` }} /></div>
            <ul className="space-y-1">{checklist.map((x) => (
              <li key={x.label}><button onClick={x.go} className={cx('flex w-full items-center gap-3 rounded-control p-2 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
                <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border', x.done ? 'border-brand-dark bg-brand-dark text-white' : 'border-line-strong text-transparent')}><Icon name="check" size={14} /></span>
                <span className="min-w-0 flex-1"><span className={cx('block text-[14px] font-medium', x.done && 'text-ink-3 line-through decoration-ink-3/40')}>{x.label}</span><span className="block text-[12px] text-ink-3">{x.detail}</span></span><Icon name="chevron-right" size={15} className="text-ink-3 rtl:-scale-x-100" /></button></li>))}</ul>
          </Panel>
          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-2">
              {([['Edit organization profile', 'edit', () => go({ page: 'org', view: 'edit' }), 'org.edit'], ['Invite team member', 'mail', () => go({ page: 'team', view: 'members', dialog: 'invite' }), 'team.invite'], ['Manage roles', 'key', () => go({ page: 'roles' }), 'team.view'], ['Organization settings', 'settings', () => go({ page: 'ws-settings' }), 'org.view']] as [string, IconName, () => void, string][]).map(([label, icon, fn, perm]) => (
                <button key={label} onClick={fn} disabled={!can(perm)} title={!can(perm) ? 'Not available for your role' : undefined} className={cx('flex flex-col items-start gap-2 rounded-control border border-line p-3 text-start text-[13px] font-medium hover:border-brand-200 hover:bg-brand-50/40 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50', focusRing)}><Icon name={icon} size={18} className="text-brand-dark" />{label}</button>))}
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
