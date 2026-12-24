/* VCS · M14 · Corporate Portal kit: context, organization-scoped permissions, department scoping, shell and shared pieces. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Avatar, Badge, Breadcrumb, Button, EmptyState, ErrorState, IconButton, Menu, Skeleton, Tooltip, cx, focusRing, type Tone } from '@/components/ui';
import { unifyMenu, useUnified } from '@/app/unified/embed';
import { HelpMenu, NotificationsButton, Sidebar, type NavGroup, type Notif } from '@/layouts/AppShell';
import { CROLES, fmtD, nameOf, roleOf, type Act, type Assignment, type Audit, type COrder, type Campaign, type Dept, type Member, type OrgInfo, type Perm, type RoleId, type Unit, type UStatus, type AStatus, type CStatus, type MStatus } from '@/data/domain/corporate';

export type KRoute = { page: string; id?: string; tab?: string; step?: number; dialog?: string; filter?: Record<string, string> };
export type DataMode = 'ready' | 'loading' | 'empty' | 'error';
export type PersonaId = 'owner' | 'admin' | 'hr' | 'training' | 'finance' | 'dept' | 'analyst' | 'readonly' | 'employee' | 'amara';
export const PERSONAS: { id: PersonaId; memberId: string | null; label: string }[] = [
  { id: 'owner', memberId: 'CM-1001', label: 'Pieter de Vries · Corporate Owner' }, { id: 'admin', memberId: 'CM-1024', label: 'Ravi Menon · Corporate Admin' },
  { id: 'hr', memberId: 'CM-1021', label: 'Marloes Kuipers · HR Manager' }, { id: 'training', memberId: 'CM-1022', label: 'Lotte Mulder · Training Manager' },
  { id: 'finance', memberId: 'CM-1003', label: 'Sanne Visser · Finance Manager' }, { id: 'dept', memberId: 'CM-1010', label: 'Willem de Groot · Department Manager (OPS)' },
  { id: 'analyst', memberId: 'CM-1027', label: 'Emma de Wit · Analyst' }, { id: 'readonly', memberId: 'CM-1008', label: 'Hendrik Vos · Read-only' },
  { id: 'employee', memberId: 'CM-1004', label: 'Farah Siddiqui · Employee' }, { id: 'amara', memberId: null, label: 'Amara Okafor · no corporate membership' },
];
export type Toast = (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void;
export type CartLine = { productId: string; qty: number };
export type CoCtxT = {
  persona: PersonaId; me: Member | null; route: KRoute; go: (r: KRoute) => void; toast: Toast; dataMode: DataMode;
  org: OrgInfo; setOrg: (o: OrgInfo) => void;
  members: Member[]; setMembers: (f: (m: Member[]) => Member[]) => void;
  depts: Dept[]; setDepts: (f: (d: Dept[]) => Dept[]) => void;
  units: Unit[]; setUnits: (f: (u: Unit[]) => Unit[]) => void;
  assignments: Assignment[]; setAssignments: (f: (a: Assignment[]) => Assignment[]) => void;
  campaigns: Campaign[]; setCampaigns: (f: (c: Campaign[]) => Campaign[]) => void;
  orders: COrder[]; setOrders: (f: (o: COrder[]) => COrder[]) => void;
  acts: Act[]; log: (a: Omit<Act, 'id' | 'at' | 'actor'>, audit?: { action: string; target: string }) => void;
  audit: Audit[];
  notif: { key: string; label: string; desc: string; email: boolean; app: boolean }[]; setNotif: (n: CoCtxT['notif']) => void;
  cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void;
  toCandidate: () => void;
  /** 'harbor' = the established demo organization; 'new' / 'pending' = an organization created in the registration flow. */
  orgMode: 'harbor' | 'new' | 'pending'; createOrg: (o: OrgInfo, verified: boolean) => void; activate: () => void;
};
export const CoCtx = createContext<CoCtxT | null>(null);
export const useCo = () => useContext(CoCtx)!;
export const PROTO = 'Prototype — nothing was sent, charged or changed outside this demo.';

/* ---------------- permissions & scope ---------------- */
export function usePerm() {
  const c = useCo();
  const role = c.me ? roleOf(c.me.roleId) : null;
  const can = (p: Perm) => !!role && role.perms.includes(p);
  /** Department ids the signed-in person may see; null = whole organization. */
  const scope: string[] | null = role?.scoped ? c.depts.filter((d) => d.managerId === c.me!.id).map((d) => d.id) : null;
  const inScope = (deptId: string) => scope == null || scope.includes(deptId);
  return { role, can, scope, inScope, roleId: (c.me?.roleId ?? null) as RoleId | null };
}
export function useLoading(key: string) {
  const { dataMode } = useCo(); const [busy, setBusy] = useState(true);
  useEffect(() => { setBusy(true); const t = setTimeout(() => setBusy(false), 320); return () => clearTimeout(t); }, [key]);
  return dataMode === 'loading' || busy;
}

/* ---------------- shared presentation ---------------- */
export function PageHead({ title, description, actions, meta, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; back?: { label: string; onClick: () => void } }) {
  return (
    <div className="mb-5">
      {back && <button onClick={back.onClick} className={cx('mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-brand-dark cursor-pointer', focusRing)}><Icon name="arrow-left" size={14} />{back.label}</button>}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h1 className="text-h1 font-semibold tracking-tight text-ink">{title}</h1>{meta}</div>{description && <p className="mt-1 max-w-3xl text-[14px] text-ink-2">{description}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2 md:max-w-[70%] md:shrink-0 md:justify-end">{actions}</div>}
      </div>
    </div>
  );
}
export const Panel = ({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={cx('min-w-0 rounded-card border border-line bg-surface shadow-card', className)}>
    {(title || actions) && <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">{title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}{actions && <div className="flex flex-wrap items-center gap-2 sm:ms-auto sm:justify-end">{actions}</div>}</header>}
    <div className={pad ? 'p-5' : ''}>{children}</div>
  </section>
);
export function Kpi({ label, value, icon, hint, tone = 'brand', onClick, loading }: { label: string; value: ReactNode; icon: IconName; hint?: ReactNode; tone?: Tone; onClick?: () => void; loading?: boolean }) {
  const T: Record<Tone, string> = { brand: 'bg-brand-50 text-brand-dark', success: 'bg-success-50 text-success-700', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700', info: 'bg-info-50 text-info-700', neutral: 'bg-surface-2 text-ink-2' };
  const body = <><div className="flex items-start justify-between gap-2"><p className="text-[13px] font-medium text-ink-2">{label}</p><span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-control', T[tone])}><Icon name={icon} size={16} /></span></div>
    {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="mt-1 text-[22px] font-semibold tabular leading-8">{value}</p>}{hint && <p className="mt-0.5 text-[12px] text-ink-3">{hint}</p>}</>;
  return onClick ? <button onClick={onClick} className={cx('min-w-0 rounded-card border border-line bg-surface p-4 text-start shadow-card hover:border-brand-200 cursor-pointer', focusRing)}>{body}</button> : <div className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-card">{body}</div>;
}
export function Bar({ value, tone = 'brand', label }: { value: number; tone?: 'brand' | 'success' | 'warning' | 'error' | 'info'; label?: string }) {
  const c = { brand: 'bg-brand', success: 'bg-success', warning: 'bg-warning', error: 'bg-error', info: 'bg-info' }[tone];
  return <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}><div className={cx('h-full rounded-full', c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
export function DList({ rows, cols = 2 }: { rows: [string, ReactNode][]; cols?: 1 | 2 | 3 }) {
  return <dl className={cx('grid gap-x-6 gap-y-3 text-[14px]', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-2 lg:grid-cols-3')}>{rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] text-ink-3">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>;
}
export const SampleTag = ({ label = 'Sample data' }: { label?: string }) => <Badge tone="warning">{label}</Badge>;
export const Id = ({ children }: { children: ReactNode }) => <span className="font-mono text-[12px] text-ink-3">{children}</span>;
export const Person = ({ m, sub, onClick }: { m: Member; sub?: ReactNode; onClick?: () => void }) => (
  <span className="flex min-w-0 items-center gap-2.5"><Avatar name={nameOf(m)} size={30} /><span className="min-w-0">{onClick ? <button onClick={onClick} className={cx('block truncate text-start text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{nameOf(m)}</button> : <span className="block truncate text-[14px] font-medium">{nameOf(m)}</span>}{sub && <span className="block truncate text-[12px] text-ink-3">{sub}</span>}</span></span>
);
const MT: Record<MStatus, Tone> = { Active: 'success', Invited: 'info', Deactivated: 'neutral' };
export const MemberBadge = ({ s }: { s: MStatus }) => <Badge tone={MT[s]} dot>{s === 'Invited' ? 'Invitation pending' : s}</Badge>;
const UT: Record<UStatus, Tone> = { Available: 'success', Assigned: 'brand', 'In use': 'info', Used: 'neutral', Expired: 'error', 'Awaiting payment': 'warning' };
export const UnitBadge = ({ s }: { s: UStatus }) => <Badge tone={UT[s]} dot>{s}</Badge>;
const AT: Record<AStatus, Tone> = { 'Not started': 'warning', 'In progress': 'info', Completed: 'success', Expired: 'error', Revoked: 'neutral', 'Awaiting acceptance': 'neutral' };
export const AssignBadge = ({ s }: { s: AStatus }) => <Badge tone={AT[s]} dot>{s}</Badge>;
const CT: Record<CStatus, Tone> = { Planned: 'info', Active: 'success', Completed: 'brand', Archived: 'neutral' };
export const CampaignBadge = ({ s }: { s: CStatus }) => <Badge tone={CT[s]} dot>{s}</Badge>;
export const RoleChip = ({ id }: { id: RoleId }) => { const r = roleOf(id); return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-2"><Icon name={r.icon} size={12} />{r.name}</span>; };
export function NoAccess({ what, need }: { what: string; need?: string }) {
  const { go } = useCo(); const { role } = usePerm();
  return <div className="py-6"><h1 className="sr-only">Access restricted</h1><EmptyState icon="lock" title="You don’t have access to this page" body={`${what} isn’t available to the ${role?.name ?? 'current'} role at Harbor Logistics Group.${need ? ` It needs “${need}”.` : ''} Ask a Corporate Owner if you need it.`} action={<Button variant="outline" onClick={() => go({ page: 'dashboard' })}>Back to dashboard</Button>} /></div>;
}
export const LoadError = ({ what }: { what: string }) => { const { toast } = useCo(); return <><h1 className="sr-only">Couldn’t load {what}</h1><ErrorState title={`We couldn’t load ${what}`} body="The corporate workspace service didn’t respond. Nothing was changed. Try again in a moment." code="CORP-503" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>; };
/** Action button that stays visible but disabled with an explanation when the role lacks the permission. */
export function Can({ perm, children, ...b }: Parameters<typeof Button>[0] & { perm: Perm }) {
  const { can, role } = usePerm();
  if (can(perm)) return <Button {...b}>{children}</Button>;
  return <Tooltip label={`Not available to ${role?.name ?? 'your role'}`}><span tabIndex={0} className={cx('inline-flex rounded-control', focusRing)}><Button {...b} disabled aria-disabled onClick={undefined}>{children}</Button></span></Tooltip>;
}
export const PrivacyNote = ({ className }: { className?: string }) => <p className={cx('flex items-start gap-1.5 text-[12px] text-ink-3', className)}><Icon name="shield" size={13} className="mt-0.5 shrink-0" />Harbor sees only exams it assigned: status, score and domain summary. Employees’ own purchases, other practice and question-level answers stay private.</p>;
export const TableWrap = ({ children, label }: { children: ReactNode; label: string }) => <div className="overflow-x-auto" role="region" aria-label={label} tabIndex={0}><table className="w-full min-w-[720px] text-[14px]">{children}</table></div>;
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => <th scope="col" className={cx('whitespace-nowrap border-b border-line bg-surface-2 px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-ink-3', className)}>{children}</th>;
export const Td = ({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) => <td colSpan={colSpan} className={cx('border-b border-line/70 px-4 py-3 align-middle', className)}>{children}</td>;
export const ago = (iso: string | null) => { if (!iso) return 'Never'; const d = Math.round((Date.parse('2026-12-18') - Date.parse(iso.slice(0, 10))) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : fmtD(iso); };
export function Field2({ label, children, hint, error, htmlFor, required }: { label: string; children: ReactNode; hint?: string; error?: string; htmlFor?: string; required?: boolean }) {
  return <div className="min-w-0"><label htmlFor={htmlFor} className="mb-1 block text-[13px] font-medium text-ink">{label}{required && <span className="text-error-700"> *</span>}</label>{children}{error ? <p role="alert" className="mt-1 text-[12px] text-error-700">{error}</p> : hint ? <p className="mt-1 text-[12px] text-ink-3">{hint}</p> : null}</div>;
}
export const inputCls = cx('h-10 w-full min-w-0 rounded-control border border-line bg-surface px-3 text-[14px] disabled:bg-surface-2', focusRing);
export function Steps({ steps, at }: { steps: string[]; at: number }) {
  return <ol className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="Progress">{steps.map((s, i) => <li key={s} className="flex items-center gap-2" aria-current={i === at ? 'step' : undefined}><span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', i < at ? 'bg-success-700 text-white' : i === at ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-3')}>{i < at ? <Icon name="check" size={12} /> : i + 1}</span><span className={cx('text-[13px]', i === at ? 'font-semibold text-ink' : 'text-ink-3', i !== at && 'hidden md:inline')}>{s}</span>{i < steps.length - 1 && <span className="h-px w-4 bg-line md:w-6" aria-hidden="true" />}</li>)}</ol>;
}

/* ---------------- shell ---------------- */
type NItem = { id: string; label: string; icon: IconName; perm?: Perm[]; employee?: boolean };
const NAV: { id: string; label: string; items: NItem[] }[] = [
  { id: 'g0', label: 'Overview', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }, { id: 'my-assignments', label: 'My assigned exams', icon: 'clipboard', employee: true }] },
  { id: 'g1', label: 'Workforce', items: [{ id: 'employees', label: 'Employees', icon: 'users', perm: ['emp.view'] }, { id: 'departments', label: 'Departments', icon: 'building', perm: ['emp.view', 'dept.manage'] }, { id: 'roles', label: 'Roles & Permissions', icon: 'shield', perm: ['admins', 'emp.manage'] }] },
  { id: 'g2', label: 'Exams', items: [{ id: 'market', label: 'Exam Marketplace', icon: 'cart', perm: ['buy', 'assign'] }, { id: 'assignments', label: 'Assignments', icon: 'clipboard', perm: ['assign', 'monitor'] }, { id: 'campaigns', label: 'Campaigns', icon: 'flag', perm: ['campaign', 'monitor'] }, { id: 'monitoring', label: 'Exam Monitoring', icon: 'eye', perm: ['monitor'] }] },
  { id: 'g3', label: 'Insights', items: [{ id: 'analytics', label: 'Analytics', icon: 'chart', perm: ['analytics'] }, { id: 'reports', label: 'Reports', icon: 'file', perm: ['reports'] }] },
  { id: 'g4', label: 'Purchasing', items: [{ id: 'purchases', label: 'Purchases', icon: 'receipt', perm: ['buy', 'fin.view'] }, { id: 'entitlements', label: 'Entitlements', icon: 'layers', perm: ['buy', 'assign', 'fin.view'] }, { id: 'finance', label: 'Finance & Billing', icon: 'wallet', perm: ['fin.view'] }] },
  { id: 'g5', label: 'Organization', items: [{ id: 'settings', label: 'Settings', icon: 'settings', perm: ['org.settings', 'audit', 'admins'] }] },
];
export const SECTION: Record<string, string> = { employee: 'employees', 'employee-new': 'employees', 'employee-edit': 'employees', import: 'employees', department: 'departments', 'dept-new': 'departments', product: 'market', cart: 'market', purchase: 'purchases', entitlement: 'entitlements', assign: 'assignments', 'bulk-assign': 'assignments', assignment: 'assignments', campaign: 'campaigns', 'campaign-new': 'campaigns', report: 'reports', invoice: 'finance' };
export function CorpShell({ crumbs, notifs, children }: { crumbs: { label: string; onClick?: () => void }[]; notifs: Notif[]; children: ReactNode }) {
  const u = useUnified();
  const c = useCo(); const { can, role } = usePerm();
  const [drawer, setDrawer] = useState(false); const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { setDrawer(false); scroller.current?.scrollTo({ top: 0 }); }, [c.route]);
  const isEmp = c.me?.roleId === 'employee';
  const member = !!c.me; // M15: a person with no membership sees no organization workspace
  const groups: NavGroup[] = !member ? [] : NAV.map((g) => ({ id: g.id, label: g.label, items: g.items.filter((i) => (i.employee ? isEmp : !i.perm || i.perm.some(can))).map((i) => ({ id: i.id, label: i.label, icon: i.icon })) })).filter((g) => g.items.length);
  const active = SECTION[c.route.page] ?? c.route.page;
  const name = c.me ? nameOf(c.me) : 'Amara Okafor';
  const side = (cls?: string) => <Sidebar portal="corporate" active={active} onNavigate={(id) => c.go({ page: id })} collapsed={false} showToggle={false} groups={groups} className={cls}
    footer={!member ? <div className="border-t border-white/10 p-3 text-[12px] text-nav-text/70">No corporate organization yet</div> : <div className="border-t border-white/10 p-3 text-[12px] text-nav-text/70"><p className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded bg-white/15 text-[11px] font-bold text-white">{c.org.initials}</span><span className="truncate font-medium text-nav-text">{c.org.name}</span></p><p className="mt-1 truncate">{role?.name ?? '—'} · {c.org.status}</p></div>} />;
  return (
    <div className="flex min-h-0 w-full flex-1 overflow-hidden">
      <div className="hidden h-full shrink-0 lg:block">{side()}</div>
      {drawer && <div className="fixed inset-0 z-50 lg:hidden"><div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} aria-hidden="true" /><div role="dialog" aria-modal="true" aria-label="Navigation" className="relative h-full w-72 max-w-[85vw] shadow-pop">{side('w-full')}<IconButton icon="x" label="Close navigation" variant="nav" onClick={() => setDrawer(false)} className="absolute top-3.5 end-3" tooltip={false} /></div></div>}
      <div ref={scroller} className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-app">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          <div className="flex h-16 items-center gap-2 px-3 md:gap-3 md:px-6">
            <IconButton icon="menu" label="Open navigation" onClick={() => setDrawer(true)} className="lg:hidden" tooltip={false} />
            <span className="truncate text-[14px] font-semibold lg:hidden">Corporate Portal</span>
            <div className="hidden min-w-0 flex-1 lg:block"><Breadcrumb items={crumbs} /></div>
            <div className="ms-auto flex items-center gap-1">
              {member && <span className="me-1 hidden items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] font-medium text-ink-2 xl:inline-flex"><Icon name="briefcase" size={13} className="text-brand-dark" />Corporate workspace · {c.org.name}</span>}
              <HelpMenu />
              <NotificationsButton key={c.persona} initial={notifs} />
              <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
              <Menu width="w-72"
                header={<div className="px-2.5 py-2.5"><div className="flex items-center gap-3"><Avatar name={name} size={36} /><div className="min-w-0"><p className="truncate text-[14px] font-semibold">{name}</p><p className="truncate text-[12px] text-ink-3">{c.me?.email ?? 'amara.okafor@example.com'}</p></div></div><p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Workspaces · same VCS account</p></div>}
                items={unifyMenu([
                  ...(member ? [{ label: `Corporate workspace · ${c.org.name}`, icon: 'briefcase' as IconName, checked: true, onSelect: () => c.go({ page: 'dashboard' }) }] : []),
                  ...(c.me?.userId ? [{ label: 'Candidate workspace', icon: 'user' as IconName, onSelect: c.toCandidate }] : []),
                  { label: '', divider: true },
                  { label: 'Create another organization', icon: 'building', onSelect: () => c.go({ page: 'register' }) },
                  ...(can('org.settings') ? [{ label: 'Organization settings', icon: 'settings' as IconName, onSelect: () => c.go({ page: 'settings' }) }] : []),
                  { label: 'Sign out', icon: 'logout', onSelect: () => c.toast({ tone: 'info', title: 'Prototype: sign-out isn’t simulated here' }) },
                ], u)}
                trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`Account menu for ${name}`} className={cx('flex items-center gap-2 rounded-control p-1 hover:bg-surface-2 cursor-pointer', focusRing)}><Avatar name={name} size={30} /><span className="hidden flex-col items-start leading-tight 2xl:flex"><span className="text-[13px] font-semibold">{name}</span><span className="text-[11px] text-ink-3">{role?.name}</span></span><Icon name="chevron-down" size={14} className="hidden text-ink-3 sm:block" /></button>} />
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1"><div className="mx-auto w-full max-w-[1320px] px-4 py-5 md:px-6 lg:px-8 lg:py-6">{children}</div></main>
      </div>
    </div>
  );
}
export { CROLES };
