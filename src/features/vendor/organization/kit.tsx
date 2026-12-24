/* VCS · M7 · Academy Portal kit — context, permission helpers, badges and the Academy Portal application shell (screen 1).
   The Academy shell uses a light sidebar with the active organization pinned at the top, so it reads differently from the dark Platform Admin shell. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Breadcrumb, Button, ErrorState, IconButton, Menu, SearchField, Tooltip, cx, focusRing, type Tone } from '@/components/ui';
import { unifyMenu, useUnified } from '@/app/unified/embed';
import { HelpMenu, NotificationsButton, type Notif } from '@/layouts/AppShell';
import { CATS, CUSTOM_ROLES0, PERMS, SYSTEM_ROLES, TODAY, userById, fullName, type Activity, type GUser, type Invite, type Member, type MStatus, type OrgProfile, type Persona, type PERSONAS, type Role, type RoleEvent, type VStatus, type WsSettings, type InvStatus } from '@/data/domain/vendorIdentity';

/* ---------------- routing ---------------- */
export type Page = 'dashboard' | 'org' | 'team' | 'roles' | 'ws-settings' | 'account' | 'notify' | 'activity' | 'qm' | 'em' | 'mk' | 'wl' | 'fin' | 'an';
/** Optional navigation added by later milestones (e.g. Milestone 8 Question Management). Without it the sidebar is exactly the Milestone 7 one. */
export type NavExt = {
  groups: { title: string; items: { key: string; label: string; icon: IconName; route: VRoute; badge?: number; hidden?: boolean }[] }[];
  future: { title: string; items: { id: string; label: string; icon: IconName; milestone: string }[] }[];
  activeKey: (r: VRoute) => string | null;
};
export type VRoute = { page: Page; view?: string; id?: string; dialog?: string; filter?: Record<string, string>; select?: string[] };
export type DataMode = 'ready' | 'loading' | 'empty' | 'error';
export type NotifPrefs = Record<string, { email: boolean; app: boolean }>;
export type Account = { first: string; last: string; email: string; phone: string; photo: string | null; title: string };

export type AcademyCtxT = {
  route: VRoute; go: (r: VRoute) => void; toast: (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void;
  persona: Persona; me: GUser; orgId: string; setOrgId: (id: string) => void; dataMode: DataMode;
  orgs: OrgProfile[]; setOrgs: (f: (o: OrgProfile[]) => OrgProfile[]) => void;
  members: Member[]; setMembers: (f: (m: Member[]) => Member[]) => void;
  invites: Invite[]; setInvites: (f: (i: Invite[]) => Invite[]) => void;
  custom: Record<string, Role[]>; setCustom: (f: (c: Record<string, Role[]>) => Record<string, Role[]>) => void;
  activity: Activity[]; log: (a: Omit<Activity, 'id' | 'at' | 'orgId' | 'actor'>) => void;
  roleHistory: RoleEvent[]; logRole: (e: Omit<RoleEvent, 'id' | 'at' | 'orgId' | 'admin'>) => void;
  ws: Record<string, WsSettings>; setWs: (orgId: string, s: WsSettings) => void;
  account: Account; setAccount: (a: Account) => void;
  notif: NotifPrefs; setNotif: (n: NotifPrefs) => void;
};
export const AcademyCtx = createContext<AcademyCtxT | null>(null);
export const useV = () => useContext(AcademyCtx)!;
export const PROTO = 'Prototype — nothing was sent and no access was changed.';

export function useLoading(key: string) {
  const { dataMode } = useV();
  const [busy, setBusy] = useState(true);
  useEffect(() => { setBusy(true); const t = setTimeout(() => setBusy(false), 420); return () => clearTimeout(t); }, [key]);
  return dataMode === 'loading' || busy;
}

/* ---------------- organization helpers ---------------- */
export function useOrg() {
  const c = useV();
  const org = c.orgs.find((o) => o.id === c.orgId)!;
  const roles: Role[] = [...SYSTEM_ROLES, ...(c.custom[c.orgId] ?? [])];
  const roleById = (id: string) => roles.find((r) => r.id === id) ?? SYSTEM_ROLES[7];
  const members = c.dataMode === 'empty' ? c.members.filter((m) => m.orgId === c.orgId && m.userId === c.me.id) : c.members.filter((m) => m.orgId === c.orgId);
  /** The member's role in this Academy, and “Name · Role” for anywhere work is assigned to someone. */
  const roleOfUser = (userId?: string) => { const m = c.members.find((x) => x.orgId === c.orgId && x.userId === userId); return m ? roleById(m.roleId).name : ''; };
  const withRole = (name: string, userId?: string) => [name, roleOfUser(userId)].filter(Boolean).join(' · ');
  const invites = c.dataMode === 'empty' ? [] : c.invites.filter((i) => i.orgId === c.orgId);
  const mine = c.members.find((m) => m.orgId === c.orgId && m.userId === c.me.id && m.status === 'Active');
  const myRole = mine ? roleById(mine.roleId) : null;
  const frozen = org.vstatus === 'Suspended';
  const can = (perm: string) => !!myRole && myRole.status === 'Active' && myRole.perms.includes(perm) && (!frozen || !!PERMS.find((x) => x.id === perm)?.view);
  const activeOwners = members.filter((m) => m.roleId === 'owner' && m.status === 'Active');
  const isLastOwner = (m: Member) => m.roleId === 'owner' && m.status === 'Active' && activeOwners.length <= 1;
  const usage = (roleId: string) => members.filter((m) => m.roleId === roleId && m.status !== 'Suspended').length;
  return { ...c, org, roles, roleById, roleOfUser, withRole, members, invites, mine, myRole, can, frozen, activeOwners, isLastOwner, usage };
}
/** Academy memberships of the signed-in user (Milestone 3 identity → organization membership model). */
export function useMyOrgs() {
  const c = useV();
  return c.members.filter((m) => m.userId === c.me.id).map((m) => ({ m, o: c.orgs.find((o) => o.id === m.orgId)! })).filter((x) => x.o);
}

/* ---------------- permission levels ---------------- */
export type Level = 'Full Access' | 'Limited Access' | 'View Only' | 'No Access';
export const levelOf = (perms: string[], cat: string): Level => {
  const all = PERMS.filter((x) => x.cat === cat); const has = all.filter((x) => perms.includes(x.id));
  if (!has.length) return 'No Access'; if (has.length === all.length) return 'Full Access'; if (has.every((x) => x.view)) return 'View Only'; return 'Limited Access';
};
export const LEVEL_STYLE: Record<Level, { cls: string; icon: IconName; short: string }> = {
  'Full Access': { cls: 'bg-brand-dark text-white', icon: 'check-circle', short: 'Full' },
  'Limited Access': { cls: 'bg-brand-50 text-brand-dark ring-1 ring-inset ring-brand-200', icon: 'sliders', short: 'Limited' },
  'View Only': { cls: 'bg-info-50 text-info-700 ring-1 ring-inset ring-info/30', icon: 'eye', short: 'View' },
  'No Access': { cls: 'bg-surface-2 text-ink-3 ring-1 ring-inset ring-line', icon: 'minus', short: 'None' },
};
export const LevelChip = ({ l, compact }: { l: Level; compact?: boolean }) => <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium', LEVEL_STYLE[l].cls)}><Icon name={LEVEL_STYLE[l].icon} size={12} />{compact ? LEVEL_STYLE[l].short : l}</span>;
export const permDiff = (from: string[], to: string[]) => ({ added: to.filter((x) => !from.includes(x)), removed: from.filter((x) => !to.includes(x)) });
export { CATS, PERMS };

/* ---------------- badges ---------------- */
export const M_TONE: Record<MStatus, Tone> = { Active: 'success', Pending: 'warning', Suspended: 'error' };
export const MemberBadge = ({ s }: { s: MStatus }) => <Badge tone={M_TONE[s]} dot>{s}</Badge>;
export const I_TONE: Record<InvStatus, Tone> = { Pending: 'warning', Accepted: 'success', Expired: 'neutral', Revoked: 'error' };
export const InviteBadge = ({ s }: { s: InvStatus }) => <Badge tone={I_TONE[s]} dot>{s}</Badge>;
export const V_TONE: Record<VStatus, Tone> = { 'Pending Verification': 'warning', Approved: 'success', 'More Information Required': 'info', Suspended: 'error' };
export const V_ICON: Record<VStatus, IconName> = { 'Pending Verification': 'clock', Approved: 'badge-check', 'More Information Required': 'alert', Suspended: 'lock' };
export const VBadge = ({ s }: { s: VStatus }) => <Badge tone={V_TONE[s]} dot>{s === 'Approved' ? 'Verified' : s}</Badge>;
export function RoleTag({ r, onClick }: { r: Role; onClick?: () => void }) {
  const inner = <><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden="true" />{r.name}{r.type === 'Custom' && <span className="text-[11px] font-semibold uppercase text-ink-3">custom</span>}{r.status === 'Inactive' && <span className="text-[11px] font-semibold uppercase text-error-700">inactive</span>}</>;
  return onClick ? <button onClick={onClick} className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-0.5 text-[12px] font-medium hover:border-brand-200 hover:text-brand-dark cursor-pointer', focusRing)}>{inner}</button> : <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-0.5 text-[12px] font-medium">{inner}</span>;
}
export const OrgMark = ({ o, size = 36 }: { o: Pick<OrgProfile, 'initials' | 'tone'>; size?: number }) => <span style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }} className={cx('flex shrink-0 items-center justify-center rounded-control font-bold', o.tone)}>{o.initials}</span>;
export const nameOf = (userId: string) => fullName(userById(userId));
export const fmtD = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDT = (iso: string | null | undefined) => (iso ? `${fmtD(iso)}${iso.length > 10 ? ` · ${iso.slice(11, 16)}` : ''}` : '—');
export const ago = (iso: string | null) => {
  if (!iso) return 'Never'; const d = Math.round((Date.parse(`${TODAY}T12:00`) - Date.parse(iso)) / 864e5);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : fmtD(iso);
};

/* ---------------- page furniture ---------------- */
export function PageHead({ title, description, actions, meta, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; back?: { label: string; onClick: () => void } }) {
  return (
    <div className="mb-5">
      {back && <button onClick={back.onClick} className={cx('mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-ink-3 hover:text-ink cursor-pointer', focusRing)}><Icon name="arrow-left" size={14} className="rtl:-scale-x-100" />{back.label}</button>}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h1 className="text-h1 font-semibold tracking-tight">{title}</h1>{meta}</div>{description && <p className="mt-1 max-w-3xl text-[14px] text-ink-2">{description}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2 md:max-w-[70%] md:shrink-0 md:justify-end">{actions}</div>}
      </div>
    </div>
  );
}
export const VLoadError = ({ what, onRetry }: { what: string; onRetry: () => void }) => <ErrorState title={`We couldn’t load ${what}`} body="The Academy workspace service didn’t respond. Nothing was changed. Try again in a moment. Reference: VND-503" onRetry={onRetry} />;
/** A button that is disabled (with an explanation) when the signed-in member's role lacks the permission. */
export function Guarded({ perm, children, ...b }: Parameters<typeof Button>[0] & { perm: string }) {
  const { can, myRole, frozen } = useOrg();
  const ok = can(perm);
  if (ok) return <Button {...b}>{children}</Button>;
  const p = PERMS.find((x) => x.id === perm);
  return <Tooltip label={frozen && myRole?.perms.includes(perm) ? 'Paused while VCS has this organization suspended.' : `Your role (${myRole?.name ?? 'no role'}) doesn’t include “${p?.label ?? perm}”.`}><span tabIndex={0} className="inline-flex rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"><Button {...b} disabled aria-disabled="true">{children}</Button></span></Tooltip>;
}
/** Full-page "no permission" state for a screen the member's role cannot open. */
export function NoPermission({ perm, what }: { perm: string; what: string }) {
  const { myRole, go, roleById, members } = useOrg();
  const p = PERMS.find((x) => x.id === perm);
  const admins = members.filter((m) => (m.roleId === 'owner' || m.roleId === 'admin') && m.status === 'Active').slice(0, 2).map((m) => nameOf(m.userId));
  return (
    <div className="mx-auto max-w-xl rounded-card border border-line bg-surface p-8 text-center shadow-card">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warning-50 text-warning-700"><Icon name="lock" size={26} /></span>
      <h2 className="mt-4 text-h2 font-semibold">You don’t have permission to {what}</h2>
      <p className="mt-2 text-[14px] text-ink-2">This needs the “{p?.label}” permission. Your role in this organization is <b>{myRole?.name ?? 'not assigned'}</b>{myRole && roleById(myRole.id).status === 'Inactive' ? ' (inactive)' : ''}.</p>
      {admins.length > 0 && <p className="mt-1 text-[13px] text-ink-3">Ask an organization administrator: {admins.join(' or ')}.</p>}
      <p className="mt-2 text-[12px] text-ink-3">Reference: VND-403</p>
      <div className="mt-6 flex justify-center"><Button variant="outline" onClick={() => go({ page: 'dashboard' })}>Back to dashboard</Button></div>
    </div>
  );
}
export const Panel = ({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={cx('min-w-0 rounded-card border border-line bg-surface shadow-card', className)}>
    {(title || actions) && <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">{title && <h2 className="text-h3 font-semibold">{title}</h2>}{actions && <div className="flex flex-wrap items-center gap-2 sm:ms-auto sm:justify-end">{actions}</div>}</header>}
    <div className={cx(pad && 'p-5')}>{children}</div>
  </section>
);
export const SampleTag = ({ label = 'Sample data' }: { label?: string }) => <Badge tone="warning">{label}</Badge>;

/* ---------------- Academy Portal shell (screen 1) ---------------- */
export const FUTURE: { id: string; label: string; icon: IconName; milestone: string }[] = [
  { id: 'qb', label: 'Question Bank', icon: 'book', milestone: 'Not enabled' },
  { id: 'exams', label: 'Examination Management', icon: 'clipboard', milestone: 'Not enabled' },
  { id: 'products', label: 'Products & Marketplace', icon: 'store', milestone: 'Not enabled' },
  { id: 'sales', label: 'Sales & Analytics', icon: 'chart', milestone: 'Not enabled' },
  { id: 'finance', label: 'Finance & Payouts', icon: 'wallet', milestone: 'Not enabled' },
];
const WORKSPACE: { id: Page; label: string; icon: IconName }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }, { id: 'org', label: 'Organization Profile', icon: 'building' }, { id: 'team', label: 'Team Management', icon: 'users' }, { id: 'roles', label: 'Roles & Permissions', icon: 'key' },
];
const SETTINGS: { id: Page; label: string; icon: IconName }[] = [{ id: 'ws-settings', label: 'Workspace Settings', icon: 'settings' }, { id: 'account', label: 'Account Settings', icon: 'user' }];

export function OrgSwitcherV({ compact }: { compact?: boolean }) {
  const c = useV();
  const { org, myRole } = useOrg();
  const list = useMyOrgs();
  const pendingInv = c.invites.filter((i) => i.existingUserId === c.me.id && i.status === 'Pending');
  const multi = list.length + pendingInv.length > 1;
  const card = (
    <span className="flex min-w-0 items-center gap-2.5">
      <OrgMark o={org} size={compact ? 30 : 36} />
      <span className="min-w-0 text-start leading-tight"><span className="block truncate text-[14px] font-semibold text-ink">{org.name}</span><span className="block truncate text-[12px] text-ink-3">{myRole?.name ?? 'No active role'}</span></span>
    </span>
  );
  if (!multi) return <div className={cx('flex items-center gap-2 rounded-control', !compact && 'border border-line bg-surface p-2')} aria-label={`Active organization: ${org.name}`}>{card}</div>;
  return (
    <Menu width="w-80" align="start" block={!compact}
      header={<p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">Your Academies</p>}
      items={[
        ...list.map(({ m, o }) => ({ label: `${o.name} · ${m.status === 'Active' ? [...SYSTEM_ROLES, ...(c.custom[o.id] ?? [])].find((r) => r.id === m.roleId)?.name ?? 'Member' : m.status === 'Suspended' ? 'Membership suspended' : 'Membership pending approval'}`, icon: (o.id === c.orgId ? 'check' : 'building') as IconName, checked: o.id === c.orgId, disabled: m.status !== 'Active',
          onSelect: () => { c.setOrgId(o.id); c.go({ page: 'dashboard' }); c.toast({ tone: 'info', title: `Switched to ${o.name}`, body: 'Navigation, dashboard, team and permissions now reflect this organization.' }); } })),
        ...pendingInv.map((i) => ({ label: `${c.orgs.find((o) => o.id === i.orgId)?.name ?? i.orgId} · invitation pending`, icon: 'mail' as IconName, onSelect: () => c.toast({ tone: 'info', title: 'Invitation waiting', body: 'Accepting opens the invitation page and adds a membership to your existing VCS account.' }) })),
        { divider: true, label: '' },
        { label: 'All workspaces (candidate, corporate…)', icon: 'grid', onSelect: () => c.toast({ tone: 'info', title: 'Workspace selection', body: 'Opens your list of workspaces.' }) },
      ]}
      trigger={({ toggle, open }) => (
        <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`Switch organization. Active: ${org.name}`} className={cx('flex w-full items-center gap-2 rounded-control text-start cursor-pointer hover:bg-surface-2', !compact && 'border border-line bg-surface p-2', focusRing)}>
          <span className="min-w-0 flex-1">{card}</span><Icon name="chevrons-up-down" size={15} className="shrink-0 text-ink-3" />
        </button>)} />
  );
}

function AcademySidebar({ active, onNav, className, ext }: { active: string; onNav: (p: Page) => void; className?: string; ext?: NavExt }) {
  const { route, go } = useV();
  const extOn = ext?.activeKey(route) ?? null;
  const { org, can, invites, members } = useOrg();
  const pendingCount = invites.filter((i) => i.status === 'Pending').length + members.filter((m) => m.status === 'Pending').length;
  const item = (it: { id: Page; label: string; icon: IconName }, badge?: number) => {
    const on = !extOn && active === it.id;
    return (
      <li key={it.id}><button onClick={() => onNav(it.id)} aria-current={on ? 'page' : undefined} className={cx('relative flex h-11 w-full items-center gap-3 rounded-control px-3 text-[14px] font-medium cursor-pointer lg:h-9', focusRing, on ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
        {on && <span className="absolute -start-3 top-1.5 bottom-1.5 w-1 rounded-e bg-brand" aria-hidden="true" />}<Icon name={it.icon} size={18} className="shrink-0" /><span className="flex-1 truncate text-start">{it.label}</span>
        {badge ? <span className="rounded-full bg-brand-dark px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular">{badge}</span> : null}
      </button></li>
    );
  };
  return (
    <aside aria-label="Academy Portal navigation" className={cx('flex h-full w-64 flex-col border-e border-line bg-surface', className)}>
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white"><Icon name="award" size={18} /></span>
        <span className="leading-tight"><span className="block text-[15px] font-bold tracking-tight">VCS</span><span className="block text-[11px] font-semibold uppercase tracking-wider text-brand-dark">Academy Portal</span></span>
      </div>
      <div className="border-b border-line p-3"><OrgSwitcherV /><p className="mt-2 flex items-center gap-1.5 px-1 text-[12px] text-ink-3"><Icon name={V_ICON[org.vstatus]} size={13} />{org.vstatus === 'Approved' ? 'Verified Academy' : org.vstatus}</p></div>
      <nav className="flex-1 overflow-y-auto px-3 py-3">
        <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Workspace</p>
        <ul className="flex flex-col gap-0.5">{WORKSPACE.map((w) => item(w, w.id === 'team' && can('team.view') ? pendingCount : undefined))}</ul>
        {ext?.groups.map((g) => (<div key={g.title}>
          <p className="mb-1 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{g.title}</p>
          <ul className="flex flex-col gap-0.5">{g.items.filter((i) => !i.hidden).map((i) => { const on = extOn === i.key; return (
            <li key={i.key}><button onClick={() => go(i.route)} aria-current={on ? 'page' : undefined} className={cx('relative flex h-11 w-full items-center gap-3 rounded-control px-3 text-[14px] font-medium cursor-pointer lg:h-9', focusRing, on ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
              {on && <span className="absolute -start-3 top-1.5 bottom-1.5 w-1 rounded-e bg-brand" aria-hidden="true" />}<Icon name={i.icon} size={18} className="shrink-0" /><span className="flex-1 truncate text-start">{i.label}</span>
              {i.badge ? <span className="rounded-full bg-brand-dark px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular">{i.badge}</span> : null}</button></li>); })}</ul></div>))}
        {(ext?.future ?? [{ title: 'Other modules', items: FUTURE }]).map((g) => (<div key={g.title}>
          <p className="mb-1 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{g.title}</p>
          <ul className="flex flex-col gap-0.5">{g.items.map((f) => (
            <li key={f.id}><span aria-disabled="true" title={`${f.label} — ${f.milestone}`} className="flex h-11 items-center gap-3 rounded-control px-3 text-[14px] font-medium text-ink-3/70 cursor-not-allowed lg:h-9"><Icon name={f.icon} size={18} /><span className="flex-1 truncate">{f.label}</span><span className="rounded-full border border-line px-1.5 text-[11px] leading-[16px]">Soon</span></span></li>))}</ul></div>))}
        <p className="mb-1 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Settings</p>
        <ul className="flex flex-col gap-0.5">{SETTINGS.map((s) => item(s))}</ul>
      </nav>
    </aside>
  );
}
export const sectionOf = (r: VRoute): string => (r.page === 'notify' ? 'account' : r.page === 'activity' ? 'ws-settings' : r.page);

export function AcademyShell({ crumbs, children, notifs, blocked, ext }: { crumbs: { label: string; onClick?: () => void }[]; children: ReactNode; notifs: Notif[]; blocked?: ReactNode; ext?: NavExt }) {
  const u = useUnified();
  const c = useV();
  const { org, myRole } = useOrg();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { setDrawer(false); scroller.current?.scrollTo({ top: 0 }); }, [c.route, c.orgId]);
  const nav = (p: Page) => c.go({ page: p });
  const signOut = () => u ? u.signOut() : c.toast({ tone: 'info', title: 'Sign out', body: 'Prototype — returns to the sign-in page in the product.' });
  const meName = `${c.account.first} ${c.account.last}`;
  return (
    <div className="flex min-h-0 w-full flex-1 overflow-hidden">
      <div className="hidden h-full shrink-0 lg:block"><AcademySidebar active={sectionOf(c.route)} onNav={nav} ext={ext} /></div>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-label="Navigation" className="relative h-full w-72 max-w-[85vw] shadow-pop">
            <AcademySidebar active={sectionOf(c.route)} onNav={nav} className="w-full" ext={ext} />
            <IconButton icon="x" label="Close navigation" onClick={() => setDrawer(false)} className="absolute top-3.5 end-3" tooltip={false} />
          </div>
        </div>
      )}
      <div ref={scroller} className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-app">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          <div className="h-1 bg-gradient-to-r from-brand via-brand-accent to-brand" aria-hidden="true" />
          <div className="flex h-[60px] items-center gap-2 px-3 md:gap-3 md:px-6">
            <IconButton icon="menu" label="Open navigation" onClick={() => setDrawer(true)} className="lg:hidden" tooltip={false} />
            <div className="flex min-w-0 items-center gap-2 lg:hidden"><OrgMark o={org} size={28} /><span className="truncate text-[14px] font-semibold">{org.name}</span></div>
            <div className="hidden min-w-0 flex-1 lg:block"><Breadcrumb items={crumbs} /></div>
            <SearchField value={q} onChange={setQ} placeholder="Search (not in this prototype)" className="hidden w-72 shrink-0 2xl:block" />
            <div className="ms-auto flex items-center gap-1">
              <span className="me-1 hidden max-w-[260px] items-center gap-1.5 truncate rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] font-medium text-ink-2 xl:inline-flex" title="Active organization"><Icon name="building" size={13} className="text-brand-dark" />{org.name}</span>
              <IconButton icon="search" label="Search" className="2xl:hidden" onClick={() => c.toast({ tone: 'info', title: 'Workspace search', body: 'Workspace search isn’t part of this prototype. Use the search inside each section.' })} />
              <HelpMenu />
              <NotificationsButton key={c.orgId} initial={notifs} />
              <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
              <Menu width="w-72"
                header={<div className="flex items-center gap-3 px-2.5 py-2.5"><Avatar name={meName} size={36} /><div className="min-w-0"><p className="truncate text-[14px] font-semibold">{meName}</p><p className="truncate text-[12px] text-ink-3">{c.account.email}</p><p className="mt-1 flex flex-wrap gap-1"><Badge tone="brand">{myRole?.name ?? 'No role'}</Badge><Badge tone="neutral">{c.me.id}</Badge></p></div></div>}
                items={unifyMenu([{ label: 'Account settings', icon: 'user', onSelect: () => c.go({ page: 'account' }) }, { label: 'Notification preferences', icon: 'bell', onSelect: () => c.go({ page: 'notify' }) }, { label: 'Switch workspace', icon: 'grid', onSelect: () => c.toast({ tone: 'info', title: 'Workspace selection', body: 'Opens your list of workspaces.' }) }, { divider: true, label: '' }, { label: 'Log out', icon: 'logout', danger: true, onSelect: signOut }], u)}
                trigger={({ toggle, open }) => (
                  <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`Account menu for ${meName}`} className={cx('flex items-center gap-2 rounded-control p-1 hover:bg-surface-2 cursor-pointer', focusRing)}>
                    <Avatar name={meName} size={30} /><span className="hidden flex-col items-start leading-tight 2xl:flex"><span className="text-[13px] font-semibold">{meName}</span><span className="text-[11px] text-ink-3">{myRole?.name ?? '—'}</span></span><Icon name="chevron-down" size={14} className="hidden text-ink-3 sm:block" />
                  </button>)} />
            </div>
          </div>
        </header>
        {org.vstatus !== 'Approved' && !blocked && <VerificationBanner />}
        <main className="min-w-0 flex-1"><div className="mx-auto w-full max-w-[1320px] px-4 py-5 md:px-6 lg:px-8 lg:py-6">{blocked ?? children}</div></main>
      </div>
    </div>
  );
}
function VerificationBanner() {
  const { org, go } = useOrg();
  const msg: Record<VStatus, string> = { 'Pending Verification': 'VCS is reviewing your organization. You can set up your profile and team now; publishing opens after approval.', 'More Information Required': 'VCS needs more information before it can approve your organization.', Suspended: 'This organization is suspended by VCS. Team members can sign in, but changes and publishing are paused.', Approved: '' };
  return (
    <div className={cx('border-b px-4 py-2.5 text-[13px] md:px-8', org.vstatus === 'Suspended' ? 'border-error/20 bg-error-50 text-error-700' : org.vstatus === 'More Information Required' ? 'border-info/20 bg-info-50 text-info-700' : 'border-warning/20 bg-warning-50 text-warning-700')} role="status">
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-2"><Icon name={V_ICON[org.vstatus]} size={15} /><b className="font-semibold">{org.vstatus}.</b><span>{msg[org.vstatus]}</span>
        <button onClick={() => go({ page: 'org', view: 'verification' })} className={cx('ms-auto font-semibold underline underline-offset-2 cursor-pointer', focusRing)}>View verification status</button></div>
    </div>
  );
}
/** Read-only notice used when the organization is suspended by VCS. */
export function SuspendedNote() {
  const { org } = useOrg();
  return org.vstatus === 'Suspended' ? <div className="mb-4"><Alert tone="error" title="Changes are paused">VCS has suspended this organization. Profile, team and role changes are disabled until the suspension is lifted.</Alert></div> : null;
}
export type { Role, Member, Invite, OrgProfile, GUser, VStatus };
export { CUSTOM_ROLES0, SYSTEM_ROLES, userById, fullName };
export type PersonaList = typeof PERSONAS;
