/* VCS · M12 · Candidate Portal kit — context, shell (shared VCS sidebar + top bar), workspace switcher and shared pieces. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Breadcrumb, Button, EmptyState, ErrorState, IconButton, Menu, Skeleton, cx, focusRing, type Tone } from '@/components/ui';
import { unifyMenu, useUnified } from '@/app/unified/embed';
import { HelpMenu, NotificationsButton, Sidebar, type NavGroup, type Notif } from '@/layouts/AppShell';
import { CANDIDATES, PLANS, READINESS_DISCLAIMER, categoryOf, fmtD, leftOf, mins, productOfEnt, statusOf, usd, academyOf, academyWorkspacesOf, type CandidateId, type Entitlement, type EStatus, type Goal, type Order, type PlanId, type Product, type Session, type Ticket } from '@/data/domain/candidate';

export type CRoute = { page: string; id?: string; tab?: string; q?: string; filter?: Record<string, string>; dialog?: string; /** invitation token from an Academy's exam invitation link */ invite?: string };
export type DataMode = 'ready' | 'loading' | 'empty' | 'error';
export type Profile = { first: string; last: string; display: string; email: string; phone: string; country: string; tz: string; lang: string; title: string; org: string; industry: string; level: string; interests: string[]; photo: boolean };
export type Prefs = { lang: string; currency: string; tz: string; dateFmt: string; theme: string; reduceMotion: boolean; largeText: boolean; highContrast: boolean; captions: boolean };
export type CpCtxT = {
  cid: CandidateId; route: CRoute; go: (r: CRoute) => void; toast: (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void; dataMode: DataMode;
  ents: Entitlement[]; setEnts: (f: (e: Entitlement[]) => Entitlement[]) => void;
  orders: Order[]; setOrders: (f: (o: Order[]) => Order[]) => void;
  wish: { productId: string; added: string }[]; setWish: (f: (w: { productId: string; added: string }[]) => { productId: string; added: string }[]) => void;
  sessions: Session[]; setSessions: (f: (s: Session[]) => Session[]) => void;
  goal: Goal | null; setGoal: (g: Goal | null) => void;
  certGoals: { certs: string[]; date: string; academies: string[]; priorities: string; career: string }; setCertGoals: (g: CpCtxT['certGoals']) => void;
  profile: Profile; setProfile: (p: Profile) => void; prefs: Prefs; setPrefs: (p: Prefs) => void;
  notif: { key: string; label: string; desc: string; email: boolean; inApp: boolean; locked?: boolean }[]; setNotif: (n: CpCtxT['notif']) => void;
  tickets: Ticket[]; setTickets: (f: (t: Ticket[]) => Ticket[]) => void;
  plan: PlanId; setPlan: (p: PlanId) => void; subUsed: number;
  workspace: string; setWorkspace: (w: string) => void;
  /** Other workspaces of the same account (e.g. a corporate membership, Milestone 14). */
  extraWorkspaces?: { label: string; onSelect: () => void }[];
};
export const CpCtx = createContext<CpCtxT | null>(null);
export const useCp = () => {
  const c = useContext(CpCtx)!;
  const empty = c.dataMode === 'empty';
  const ents = empty ? [] : c.ents;
  return { ...c, ents, orders: empty ? [] : c.orders, wish: empty ? [] : c.wish, sessions: empty ? [] : c.sessions, cand: CANDIDATES[c.cid], owned: (pid: string) => ents.find((e) => e.productId === pid && e.expires >= '2026-12-18') ?? null, entOf: (pid: string) => ents.find((e) => e.productId === pid) ?? null };
};
export const PROTO = 'Prototype — nothing is charged, sent or recorded outside this demo.';

/* ---------------- loading helper ---------------- */
export function useLoading(key: string) {
  const { dataMode } = useCp();
  const [busy, setBusy] = useState(true);
  useEffect(() => { setBusy(true); const t = setTimeout(() => setBusy(false), 380); return () => clearTimeout(t); }, [key]);
  return dataMode === 'loading' || busy;
}

/* ---------------- page header & panel ---------------- */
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
export const SampleTag = ({ label = 'Sample data' }: { label?: string }) => <Badge tone="warning">{label}</Badge>;
export const MockLabel = () => <Badge tone="info"><Icon name="clipboard" size={11} className="me-1" />Mock / practice exam</Badge>;
export const Disclaimer = ({ className }: { className?: string }) => <p className={cx('flex items-start gap-1.5 text-[12px] text-ink-3', className)}><Icon name="info" size={13} className="mt-0.5 shrink-0" />Independent practice exams by marketplace Academies. VCS doesn’t award certifications, and practice results don’t guarantee an official exam result.</p>;
export const ReadinessDisclaimer = () => <div role="note" className="flex items-start gap-2 rounded-control border border-warning/30 bg-warning-50 px-3 py-2.5 text-[13px] text-warning-700"><Icon name="alert" size={15} className="mt-0.5 shrink-0" /><p>{READINESS_DISCLAIMER}</p></div>;
export function LoadError({ what }: { what: string }) { const { toast } = useCp(); return <ErrorState title={`We couldn’t load ${what}`} body="The candidate service didn’t respond. Nothing was changed. Try again in a moment." code="CND-503" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} />; }

/* ---------------- KPI ---------------- */
export function Kpi({ label, value, icon, hint, tone = 'brand', delta, onClick, loading }: { label: string; value: ReactNode; icon: IconName; hint?: ReactNode; tone?: Tone; delta?: { v: number; unit?: string; good?: boolean } | null; onClick?: () => void; loading?: boolean }) {
  const T: Record<Tone, string> = { brand: 'bg-brand-50 text-brand-dark', success: 'bg-success-50 text-success-700', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700', info: 'bg-info-50 text-info-700', neutral: 'bg-surface-2 text-ink-2' };
  const body = <>
    <div className="flex items-start justify-between gap-2"><p className="text-[13px] font-medium text-ink-2">{label}</p><span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-control', T[tone])}><Icon name={icon} size={16} /></span></div>
    {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="mt-1 text-[22px] font-semibold tabular leading-8">{value}</p>}
    {delta && <p className={cx('mt-0.5 inline-flex items-center gap-0.5 text-[12px] font-medium', delta.v === 0 ? 'text-ink-3' : (delta.good ?? delta.v > 0) ? 'text-success-700' : 'text-error-700')}><Icon name={delta.v === 0 ? 'minus' : delta.v > 0 ? 'arrow-up' : 'arrow-down'} size={12} />{Math.abs(delta.v)}{delta.unit ?? ''}</p>}
    {hint && <p className="mt-0.5 text-[12px] text-ink-3">{hint}</p>}
  </>;
  return onClick ? <button onClick={onClick} className={cx('min-w-0 rounded-card border border-line bg-surface p-4 text-start shadow-card hover:border-brand-200 cursor-pointer', focusRing)}>{body}</button> : <div className="rounded-card border border-line bg-surface p-4 shadow-card">{body}</div>;
}
export function Bar({ value, tone = 'brand', label }: { value: number; tone?: 'brand' | 'success' | 'warning' | 'error'; label?: string }) {
  const c = { brand: 'bg-brand', success: 'bg-success', warning: 'bg-warning', error: 'bg-error' }[tone];
  return <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}><div className={cx('h-full rounded-full', c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
const ST_TONE: Record<EStatus, Tone> = { 'Not started': 'neutral', 'In progress': 'info', Completed: 'success', Expired: 'error' };
export const StatusBadge = ({ s }: { s: EStatus }) => <Badge tone={ST_TONE[s]} dot>{s}</Badge>;
export const BandBadge = ({ pct }: { pct: number }) => pct >= 75 ? <Badge tone="success">Strong</Badge> : pct >= 60 ? <Badge tone="warning">Moderate</Badge> : <Badge tone="error">Needs improvement</Badge>;
export const ResultBadge = ({ pass }: { pass: boolean | null }) => pass == null ? <Badge tone="neutral">Practice — no pass mark</Badge> : pass ? <Badge tone="success" dot>Pass</Badge> : <Badge tone="error" dot>Below pass mark</Badge>;
export function ProductIcon({ p, size = 44 }: { p: Product; size?: number }) {
  const icon: Record<Product['type'], IconName> = { 'Mock examination': 'clipboard', 'Practice bundle': 'layers', 'Readiness assessment': 'target', 'Question set': 'list' };
  return <span className="flex shrink-0 items-center justify-center rounded-control bg-gradient-to-br from-brand to-brand-accent text-white" style={{ width: size, height: size }}><Icon name={icon[p.type]} size={Math.round(size * 0.45)} /></span>;
}

/* ---------------- exam product card ---------------- */
export function ExamCard({ p, compact }: { p: Product; compact?: boolean }) {
  const { go, wish, setWish, toast, owned } = useCp();
  const v = academyOf(p.academyId); const inWish = wish.some((w) => w.productId === p.id); const ent = owned(p.id);
  return (
    <article className="flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3"><ProductIcon p={p} /><div className="min-w-0 flex-1">
        <button onClick={() => go({ page: 'product', id: p.id })} className={cx('text-start text-[15px] font-semibold leading-5 text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.title}</button>
        <p className="mt-0.5 truncate text-[13px] text-ink-2">{v.name}</p></div>
        <IconButton icon="heart" tooltip={false} label={inWish ? 'Remove from wishlist' : 'Add to wishlist'} size="sm" className={inWish ? 'text-error' : ''} onClick={() => { setWish((w) => (inWish ? w.filter((x) => x.productId !== p.id) : [...w, { productId: p.id, added: '2026-12-18' }])); toast({ tone: 'success', title: inWish ? 'Removed from wishlist' : 'Added to wishlist' }); }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5"><MockLabel /><Badge tone="neutral">{p.type}</Badge>{p.availability === 'Coming soon' && <Badge tone="warning">Coming soon</Badge>}{ent && <Badge tone="success">Owned</Badge>}</div>
      {!compact && <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px] text-ink-2">
        <div><dt className="sr-only">Category</dt><dd className="truncate">{categoryOf(p)}</dd></div><div><dt className="sr-only">Difficulty</dt><dd>{p.difficulty}</dd></div>
        <div><dt className="sr-only">Duration</dt><dd className="inline-flex items-center gap-1"><Icon name="clock" size={12} />{mins(p.duration)}</dd></div><div><dt className="sr-only">Questions</dt><dd>{p.questions} questions</dd></div>
        <div className="col-span-2"><dt className="sr-only">Languages</dt><dd className="truncate">{p.languages.join(', ')}</dd></div>
      </dl>}
      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
        <div><p className="text-[18px] font-semibold tabular">{usd(p.price)}</p>{p.rating ? <p className="inline-flex items-center gap-1 text-[12px] text-ink-2"><Icon name="star" size={12} className="text-warning" />{p.rating.avg} <span className="text-ink-3">({p.rating.count})</span></p> : <p className="text-[12px] text-ink-3">No reviews yet</p>}</div>
        <Button size="sm" variant={ent ? 'outline' : 'primary'} onClick={() => go({ page: ent ? 'exam' : 'product', id: ent ? ent.id : p.id })}>{ent ? 'Go to exam' : 'View details'}</Button>
      </div>
    </article>
  );
}

/* ---------------- my-exam helpers ---------------- */
export const entTitle = (e: Entitlement) => productOfEnt(e).title;
export function accessText(e: Entitlement) { const s = statusOf(e); const d = Math.round((Date.parse(e.expires) - Date.parse('2026-12-18')) / 864e5); return s === 'Expired' ? `Expired ${fmtD(e.expires)}` : d <= 21 ? `Ends ${fmtD(e.expires)} · ${d} days left` : `Until ${fmtD(e.expires)}`; }
export const attemptsText = (e: Entitlement) => `${e.history.length} of ${e.attempts} used · ${leftOf(e)} left`;

/* ---------------- shell ---------------- */
const NAV: NavGroup[] = [
  { id: 'main', label: 'Main menu', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }, { id: 'explore', label: 'Explore Exams', icon: 'search' }, { id: 'my-exams', label: 'My Exams', icon: 'clipboard' }, { id: 'learning', label: 'My Learning', icon: 'book' },
    { id: 'planner', label: 'Study Planner', icon: 'calendar' }, { id: 'performance', label: 'Performance', icon: 'chart' }, { id: 'results', label: 'Results & Reports', icon: 'file' }, { id: 'purchases', label: 'Purchase History', icon: 'receipt' },
  ] },
  { id: 'account', label: 'Account', items: [
    { id: 'profile', label: 'My Profile', icon: 'user' }, { id: 'preferences', label: 'Preferences', icon: 'sliders' }, { id: 'notifications', label: 'Notifications', icon: 'bell' }, { id: 'security', label: 'Security', icon: 'shield' },
    { id: 'billing', label: 'Subscription & Billing', icon: 'credit-card' }, { id: 'help', label: 'Help & Support', icon: 'help' },
  ] },
];
export const SECTION: Record<string, string> = { dashboard: 'dashboard', explore: 'explore', search: 'explore', product: 'explore', wishlist: 'explore', 'my-exams': 'my-exams', exam: 'my-exams', instructions: 'my-exams', learning: 'learning', planner: 'planner', calendar: 'planner', session: 'planner', 'session-new': 'planner', 'session-edit': 'planner', goals: 'planner', performance: 'performance', results: 'results', result: 'results', readiness: 'results', purchases: 'purchases', purchase: 'purchases', invoice: 'purchases', billing: 'billing', profile: 'profile', 'cert-goals': 'profile', preferences: 'preferences', notifications: 'notifications', security: 'security', help: 'help', workspace: 'dashboard', 'workspace-done': 'dashboard', 'become-academy': 'dashboard' };

export function CandidateShell({ crumbs, notifs, children }: { crumbs: { label: string; onClick?: () => void }[]; notifs: Notif[]; children: ReactNode }) {
  const u = useUnified();
  const c = useCp();
  const [drawer, setDrawer] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { setDrawer(false); scroller.current?.scrollTo({ top: 0 }); }, [c.route]);
  const name = `${c.profile.first} ${c.profile.last}`;
  const academies = academyWorkspacesOf(c.cand.user.id);
  const active = SECTION[c.route.page] ?? 'dashboard';
  const groups = NAV.map((g) => ({ ...g, items: g.items.map((i) => (i.id === 'my-exams' ? { ...i, badge: c.ents.filter((e) => statusOf(e) === 'In progress').length || undefined } : i)) }));
  const side = (cls?: string) => <Sidebar portal="candidate" active={active} onNavigate={(id) => c.go({ page: id })} collapsed={false} showToggle={false} groups={groups} className={cls}
    footer={<div className="border-t border-white/10 p-3"><button onClick={() => c.go({ page: 'wishlist' })} className={cx('flex h-9 w-full items-center gap-3 rounded-control px-3 text-[13px] font-medium text-nav-text/80 hover:bg-nav-hover hover:text-nav-text cursor-pointer', focusRing)}><Icon name="heart" size={16} />Wishlist{c.wish.length > 0 && <span className="ms-auto rounded-full bg-brand-accent/20 px-1.5 text-[11px] text-brand-200">{c.wish.length}</span>}</button></div>} />;
  return (
    <div className="flex min-h-0 w-full flex-1 overflow-hidden">
      <div className="hidden h-full shrink-0 lg:block">{side()}</div>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-label="Navigation" className="relative h-full w-72 max-w-[85vw] shadow-pop">{side('w-full')}<IconButton icon="x" label="Close navigation" variant="nav" onClick={() => setDrawer(false)} className="absolute top-3.5 end-3" tooltip={false} /></div>
        </div>
      )}
      <div ref={scroller} className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-app">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          <div className="h-1 bg-gradient-to-r from-brand via-brand-accent to-brand" aria-hidden="true" />
          <div className="flex h-16 items-center gap-2 px-3 md:gap-3 md:px-6">
            <IconButton icon="menu" label="Open navigation" onClick={() => setDrawer(true)} className="lg:hidden" tooltip={false} />
            <span className="truncate text-[14px] font-semibold lg:hidden">Candidate Portal</span>
            <div className="hidden min-w-0 flex-1 lg:block"><Breadcrumb items={crumbs} /></div>
            <div className="ms-auto flex items-center gap-1">
              <span className="me-1 hidden items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] font-medium text-ink-2 xl:inline-flex"><Icon name="user" size={13} className="text-brand-dark" />Candidate workspace</span>
              <IconButton icon="search" label="Explore exams" onClick={() => c.go({ page: 'explore' })} />
              <HelpMenu />
              <NotificationsButton key={c.cid} initial={notifs} />
              <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
              <Menu width="w-72"
                header={<div className="px-2.5 py-2.5"><div className="flex items-center gap-3"><Avatar name={name} size={36} /><div className="min-w-0"><p className="truncate text-[14px] font-semibold">{name}</p><p className="truncate text-[12px] text-ink-3">{c.profile.email}</p></div></div>
                  <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Workspaces · same account</p></div>}
                items={unifyMenu([
                  { label: 'Candidate workspace', icon: 'user', checked: true, onSelect: () => c.go({ page: 'dashboard' }) },
                  ...academies.map((v) => ({ label: `Academy workspace · ${v.org}`, icon: 'building' as IconName, onSelect: () => c.go({ page: 'workspace', id: v.orgId }) })),
                  ...(c.extraWorkspaces ?? []).map((w) => ({ label: w.label, icon: 'briefcase' as IconName, onSelect: w.onSelect })),
                  ...(academies.length ? [] : [{ label: 'Register your Academy', icon: 'store' as IconName, onSelect: () => c.go({ page: 'become-academy' }) }]),
                  { label: '', divider: true },
                  { label: 'My Profile', icon: 'user', onSelect: () => c.go({ page: 'profile' }) },
                  { label: 'Subscription & Billing', icon: 'credit-card', onSelect: () => c.go({ page: 'billing' }) },
                  { label: 'Security', icon: 'shield', onSelect: () => c.go({ page: 'security' }) },
                  { label: 'Sign out', icon: 'logout', onSelect: () => c.go({ page: 'security', dialog: 'signout' }) },
                ], u)}
                trigger={({ toggle, open }) => (
                  <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`Account menu for ${name}`} className={cx('flex items-center gap-2 rounded-control p-1 hover:bg-surface-2 cursor-pointer', focusRing)}>
                    <Avatar name={name} size={30} /><span className="hidden flex-col items-start leading-tight 2xl:flex"><span className="text-[13px] font-semibold">{name}</span><span className="text-[11px] text-ink-3">{PLANS.find((p) => p.id === c.plan)!.name} plan</span></span><Icon name="chevron-down" size={14} className="hidden text-ink-3 sm:block" />
                  </button>)} />
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1"><div className="mx-auto w-full max-w-[1320px] px-4 py-5 md:px-6 lg:px-8 lg:py-6">{children}</div></main>
      </div>
    </div>
  );
}
export { Alert, EmptyState };

/* ---------------- definition list ---------------- */
export function DList({ rows, cols = 2 }: { rows: [string, ReactNode][]; cols?: 1 | 2 | 3 }) {
  return <dl className={cx('grid gap-x-6 gap-y-3 text-[14px]', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-2 lg:grid-cols-3')}>{rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] text-ink-3">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>;
}
