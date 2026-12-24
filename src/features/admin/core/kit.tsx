/* VCS · Milestone 4 · Platform Admin — shared admin kit: routing context, application shell, status badges, data states and dialogs.
   Built on the M1 design system (vcs/ui, vcs/shell). Everything is a prototype: no real records change. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Avatar, Badge, Breadcrumb, Button, EmptyState, ErrorState, Field, IconButton, Menu, Modal, SearchField, Skeleton, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { unifyMenu, useUnified } from '@/app/unified/embed';
import { HelpMenu, NotificationsButton, Sidebar, type NavGroup, type Notif } from '@/layouts/AppShell';
import { ADMIN, type AccountStatus, type Activity, type AdminUser, type MemberStatus, type Note, type Org, type OrgStatus } from '@/data/domain/admin';

/* ---------------- routing & context ---------------- */
export type UserTab = 'overview' | 'memberships' | 'activity' | 'security' | 'notes';
export type OrgTab = 'overview' | 'members' | 'verification' | 'activity' | 'notes';
export type UserDialog = 'edit' | 'suspend' | 'activate' | 'deactivate' | 'resend';
export type OrgDialog = 'edit' | 'approve' | 'reject' | 'suspend' | 'reactivate';
export type UserFilters = { q: string; type: string[]; status: string[]; verified: string; org: string; registered: string; login: string };
export type OrgFilters = { q: string; type: string; status: string[]; industry: string; country: string; registered: string };
export type AdminRoute =
  | { name: 'dashboard' }
  | { name: 'users'; filter?: Partial<UserFilters>; select?: string[]; bulk?: 'activate' | 'suspend' }
  | { name: 'user'; id: string; tab?: UserTab; dialog?: UserDialog }
  | { name: 'user-new' }
  | { name: 'user-import'; step?: number }
  | { name: 'orgs'; filter?: Partial<OrgFilters> }
  | { name: 'org'; id: string; tab?: OrgTab; dialog?: OrgDialog }
  | { name: 'org-new'; step?: number }
  /** Extension routes for later admin modules (M5+). M4 never produces these. */
  | { name: 'ext'; section: string; view?: string; id?: string; tab?: string; dialog?: string; filter?: Record<string, string>; select?: string[] };
export type DataMode = 'ready' | 'loading' | 'empty' | 'error';
export type Toast = (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void;

export type AdminCtxT = {
  route: AdminRoute; go: (r: AdminRoute) => void; toast: Toast;
  users: AdminUser[]; setUsers: (f: (u: AdminUser[]) => AdminUser[]) => void;
  orgs: Org[]; setOrgs: (f: (o: Org[]) => Org[]) => void;
  activity: Activity[]; log: (a: Omit<Activity, 'id' | 'at' | 'actor'>) => void;
  userNotes: Record<string, Note[]>; orgNotes: Record<string, Note[]>; addNote: (kind: 'user' | 'org', id: string, text: string) => void;
  dataMode: DataMode; denied: boolean; nowStamp: () => string;
};
export const AdminCtx = createContext<AdminCtxT | null>(null);
export const useAdmin = () => useContext(AdminCtx)!;
export const userById = (users: AdminUser[], id: string) => users.find((u) => u.id === id);
export const orgById = (orgs: Org[], id: string) => orgs.find((o) => o.id === id);

/** Simulated fetch: a brief skeleton on entry; permanent when the prototype is set to "Loading". */
export function useLoading(key: string) {
  const { dataMode } = useAdmin();
  const [busy, setBusy] = useState(true);
  useEffect(() => { setBusy(true); const t = setTimeout(() => setBusy(false), 450); return () => clearTimeout(t); }, [key]);
  return dataMode === 'loading' || busy;
}

/* ---------------- status vocabulary (one place, used everywhere) ---------------- */
export const ACCOUNT_TONE: Record<AccountStatus, Tone> = { Active: 'success', Pending: 'warning', Suspended: 'error', Inactive: 'neutral' };
export const ORG_TONE: Record<OrgStatus, Tone> = { Active: 'success', Pending: 'warning', Suspended: 'error', Rejected: 'neutral' };
export const MEMBER_TONE: Record<MemberStatus, Tone> = { Active: 'success', Invited: 'info', 'Pending approval': 'warning', Suspended: 'error' };
/** Global account status: solid dot badge. */
export const AccountBadge = ({ s }: { s: AccountStatus }) => <Badge tone={ACCOUNT_TONE[s]} dot>{s}</Badge>;
export const OrgBadge = ({ s }: { s: OrgStatus }) => <Badge tone={ORG_TONE[s]} dot>{s}</Badge>;
/** Membership status: outlined, labelled “Membership” so it never reads as the global account status. */
export const MemberBadge = ({ s }: { s: MemberStatus }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium', { success: 'border-success/40 text-success-700', info: 'border-info/40 text-info-700', warning: 'border-warning/40 text-warning-700', error: 'border-error/40 text-error-700', neutral: 'border-line-strong text-ink-2', brand: 'border-brand/40 text-brand-dark' }[MEMBER_TONE[s]])}>
    <Icon name="link" size={11} />{s}
  </span>
);
export const VerifiedBadge = ({ v }: { v: boolean }) => v
  ? <span className="inline-flex items-center gap-1 text-[13px] text-success-700"><Icon name="badge-check" size={15} />Verified</span>
  : <span className="inline-flex items-center gap-1 text-[13px] text-warning-700"><Icon name="alert" size={15} />Unverified</span>;
export const TYPE_ICON: Record<string, IconName> = { Candidate: 'grad-cap', 'Academy Member': 'store', 'Corporate Member': 'building', 'Platform Admin': 'shield', Academy: 'store', Corporate: 'building' };
export const TypeLabel = ({ t }: { t: string }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-2"><Icon name={TYPE_ICON[t] ?? 'user'} size={14} className="text-ink-3" />{t}</span>;
export const OrgLogo = ({ o, size = 36 }: { o: Pick<Org, 'initials' | 'tone'>; size?: number }) => (
  <span className={cx('flex shrink-0 items-center justify-center rounded-control font-bold', o.tone)} style={{ width: size, height: size, fontSize: size * 0.34 }} aria-hidden="true">{o.initials}</span>
);
export const IdText = ({ children }: { children: ReactNode }) => <span className="font-mono text-[11px] text-ink-3">{children}</span>;

/* ---------------- data states ---------------- */
export function TableSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3.5"><Skeleton className="h-4 w-4" /><Skeleton className="h-8 w-8 rounded-full" />
          <div className="flex-1"><Skeleton className="h-3.5 w-40" /><Skeleton className="mt-1.5 h-3 w-24" /></div>
          {Array.from({ length: cols - 2 }).map((__, j) => <Skeleton key={j} className="hidden h-3.5 w-20 md:block" />)}
        </div>
      ))}
    </div>
  );
}
export const LoadError = ({ what, onRetry }: { what: string; onRetry: () => void }) => (
  <ErrorState title={`We couldn’t load ${what}`} body="The admin service didn’t respond. Nothing was changed. Try again, or check VCS system status if this continues. Reference: ADM-503" onRetry={onRetry} />
);
export function Unauthorized() {
  const { toast } = useAdmin();
  return (
    <div className="mx-auto max-w-xl rounded-card border border-line bg-surface p-8 text-center shadow-card">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-error-50 text-error-700"><Icon name="lock" size={26} /></span>
      <h1 className="mt-4 text-h2 font-semibold">You don’t have access to Platform Administration</h1>
      <p className="mt-2 text-[14px] text-ink-2">You’re signed in with an Academy role. Platform Administration needs the Platform Admin role, granted only by VCS. Your Academy and candidate workspaces are unaffected.</p>
      <p className="mt-2 text-[12px] text-ink-3">Reference: AUTH-403</p>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Button onClick={() => toast({ tone: 'info', title: 'Workspace selection', body: 'Opens your list of workspaces.' })}>Go to my workspaces</Button>
        <Button variant="outline" onClick={() => toast({ tone: 'info', title: 'Access request sent', body: 'Prototype only — no request was sent.' })}>Request access</Button>
      </div>
    </div>
  );
}
export const NoResults = ({ q, onClear, filtered }: { q?: string; onClear: () => void; filtered?: boolean }) => (
  <EmptyState icon={filtered ? 'filter' : 'search'} title={filtered ? 'No records match these filters' : `No results for “${q}”`} body={filtered ? 'Try removing a filter or widening the date range.' : 'Check the spelling, or search by full email address or ID.'} action={<Button variant="outline" onClick={onClear}>{filtered ? 'Clear all filters' : 'Clear search'}</Button>} />
);

/* ---------------- confirm dialog (with reason / note) ---------------- */
export function ConfirmDialog({ open, onClose, onConfirm, title, icon, tone, body, consequences, confirmLabel, reason, reasonLabel = 'Reason', reasonHint, destructive }: {
  open: boolean; onClose: () => void; onConfirm: (reason: string) => void; title: string; icon: IconName; tone: 'error' | 'warning' | 'success' | 'info' | 'brand'; body: ReactNode; consequences: ReactNode[];
  confirmLabel: string; reason?: 'required' | 'optional'; reasonLabel?: string; reasonHint?: string; destructive?: boolean;
}) {
  const [r, setR] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setR(''); setTouched(false); setBusy(false); } }, [open]);
  const bad = reason === 'required' && r.trim().length < 10;
  const go = async () => { if (bad) { setTouched(true); return; } setBusy(true); await new Promise((x) => setTimeout(x, 700)); setBusy(false); onConfirm(r.trim()); };
  return (
    <Modal open={open} onClose={onClose} title={title} icon={icon} tone={tone} size="md"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={destructive ? 'destructive' : 'primary'} loading={busy} onClick={go}>{confirmLabel}</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">
        <div>{body}</div>
        <ul className="space-y-1.5 rounded-control border border-line bg-surface-2 p-3">
          {consequences.map((c, i) => <li key={i} className="flex gap-2 text-[13px]"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-ink-3" /><span>{c}</span></li>)}
        </ul>
        {reason && (
          <Field label={reasonLabel} htmlFor="cd-reason" required={reason === 'required'} optional={reason === 'optional'} hint={reasonHint ?? 'Saved to the audit history. Visible to VCS administrators only.'} error={touched && bad ? 'Enter a reason of at least 10 characters' : undefined}>
            <Textarea id="cd-reason" rows={3} maxLength={500} value={r} invalid={touched && bad} onChange={(e) => setR(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- notes (shared by users & orgs) ---------------- */
export function NotesPanel({ kind, id }: { kind: 'user' | 'org'; id: string }) {
  const { userNotes, orgNotes, addNote, toast } = useAdmin();
  const notes = (kind === 'user' ? userNotes : orgNotes)[id] ?? [];
  const [t, setT] = useState('');
  const [err, setErr] = useState(false);
  const save = () => { if (t.trim().length < 3) { setErr(true); return; } addNote(kind, id, t.trim()); setT(''); setErr(false); toast({ tone: 'success', title: 'Note added', body: 'Saved to the audit history (prototype).' }); };
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="min-w-0 rounded-card border border-line bg-surface shadow-card">
        <header className="flex items-center justify-between border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">Administrative notes</h2><Badge tone="neutral">{notes.length}</Badge></header>
        {notes.length === 0 ? <EmptyState compact icon="message" title="No notes yet" body="Notes are internal. Users and organizations never see them." /> : (
          <ol className="divide-y divide-line">
            {[...notes].reverse().map((n) => (
              <li key={n.id} className="flex gap-3 px-5 py-4"><Avatar name={n.author} size={32} />
                <div className="min-w-0 flex-1"><p className="text-[13px]"><b className="font-semibold text-ink">{n.author}</b> <span className="text-ink-3">· {n.at.replace('T', ' at ')}</span></p><p className="mt-1 whitespace-pre-line text-[14px] text-ink-2">{n.text}</p></div>
              </li>
            ))}
          </ol>
        )}
        <footer className="border-t border-line px-5 py-3 text-[12px] text-ink-3"><Icon name="lock" size={12} className="me-1 inline" />Notes can’t be edited or deleted once saved — add a follow-up note to correct one. This keeps the history auditable.</footer>
      </section>
      <section className="h-fit rounded-card border border-line bg-surface p-5 shadow-card">
        <Field label="Add internal note" htmlFor="note-new" error={err ? 'Write a note before saving' : undefined} hint={`Signed as ${ADMIN.name}`}>
          <Textarea id="note-new" rows={5} maxLength={1000} value={t} invalid={err} onChange={(e) => { setT(e.target.value); setErr(false); }} placeholder="What happened, what you decided, and why." />
        </Field>
        <Button className="mt-3 w-full" leftIcon="plus" onClick={save}>Save note</Button>
      </section>
    </div>
  );
}

/* ---------------- activity list ---------------- */
const KIND_ICON: Record<Activity['kind'], IconName> = { user: 'user', org: 'building', security: 'shield', admin: 'sliders' };
export function ActivityList({ items, empty = 'No activity recorded yet.', compact }: { items: Activity[]; empty?: string; compact?: boolean }) {
  const { go } = useAdmin();
  if (!items.length) return <EmptyState compact icon="clock" title="No activity" body={empty} />;
  return (
    <ol className="relative">
      {items.map((a, i) => (
        <li key={a.id} className={cx('relative flex gap-3', compact ? 'py-2.5' : 'py-3')}>
          {i < items.length - 1 && <span className="absolute start-4 top-10 bottom-0 w-px bg-line" aria-hidden="true" />}
          <span className={cx('relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border', a.kind === 'admin' ? 'border-brand-200 bg-brand-50 text-brand-dark' : a.kind === 'security' ? 'border-info/30 bg-info-50 text-info-700' : 'border-line bg-surface-2 text-ink-2')}><Icon name={KIND_ICON[a.kind]} size={15} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] text-ink-2"><b className="font-semibold text-ink">{a.actor}</b> {a.text}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
              <span className="tabular">{a.at.replace('T', ' · ')}</span>
              {a.status && <Badge tone={({ Active: 'success', Pending: 'warning', Suspended: 'error', Rejected: 'neutral', Approved: 'success' } as Record<string, Tone>)[a.status] ?? 'neutral'}>{a.status}</Badge>}
              {a.target && <button onClick={() => go(a.target!.kind === 'user' ? { name: 'user', id: a.target!.id } : { name: 'org', id: a.target!.id })} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Open {a.target.kind === 'user' ? 'user' : 'organization'}</button>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- detail-page helpers ---------------- */
export const DL = ({ rows, cols = 2 }: { rows: [string, ReactNode][]; cols?: 1 | 2 }) => (
  <dl className={cx('grid gap-x-8 gap-y-4', cols === 2 && 'sm:grid-cols-2')}>
    {rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] font-medium uppercase tracking-wide text-ink-3">{k}</dt><dd className="mt-1 break-words text-[14px] text-ink">{v || <span className="text-ink-3">Not provided</span>}</dd></div>)}
  </dl>
);
export const Panel = ({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={cx('min-w-0 rounded-card border border-line bg-surface shadow-card', className)}>
    {title && <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">{title}</h2>{actions && <div className="flex flex-wrap items-center gap-2 sm:ms-auto sm:justify-end">{actions}</div>}</header>}
    <div className={pad ? 'p-5' : ''}>{children}</div>
  </section>
);
/** Scrollable tab strip that keeps the M1 Tabs look but never overflows on mobile. */
export function TabStrip<T extends string>({ tabs, value, onChange, label }: { tabs: { value: T; label: string; count?: number; icon: IconName }[]; value: T; onChange: (v: T) => void; label: string }) {
  const strip = useRef<HTMLDivElement>(null);
  // The strip has no visible scrollbar, so bring the selected tab into view when some are cut off.
  useEffect(() => { const el = strip.current, on = el?.querySelector<HTMLElement>('[aria-selected="true"]'); if (!el || !on) return;
    const a = el.getBoundingClientRect(), b = on.getBoundingClientRect();
    if (b.left < a.left) el.scrollLeft -= a.left - b.left + 48; else if (b.right > a.right) el.scrollLeft += b.right - a.right + 48; }, [value]);
  return (
    <div ref={strip} role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-1 [scrollbar-width:none]">
      {tabs.map((t) => { const on = t.value === value; return (
        <button key={t.value} role="tab" aria-selected={on} id={`tab-${t.value}`} onClick={() => onChange(t.value)}
          className={cx('relative flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2.5 text-[14px] font-medium cursor-pointer transition-colors', focusRing, on ? 'text-brand-dark' : 'text-ink-3 hover:text-ink')}>
          <Icon name={t.icon} size={16} />{t.label}{t.count != null && <span className={cx('rounded-full px-1.5 text-[11px] font-semibold tabular', on ? 'bg-brand-50 text-brand-dark' : 'bg-surface-2 text-ink-3')}>{t.count}</span>}
          {on && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
        </button>); })}
    </div>
  );
}

/* ---------------- application shell ---------------- */
export const NAV: NavGroup[] = [
  { id: 'core', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }, { id: 'users', label: 'User Management', icon: 'users' }, { id: 'orgs', label: 'Organization Management', icon: 'building' }] },
  { id: 'later', label: 'Other modules', items: [
    { id: 'x-academy', label: 'Academy applications', icon: 'clipboard', disabled: true, hint: 'Later' },
    { id: 'x-catalog', label: 'Products & pricing', icon: 'cart', disabled: true, hint: 'Later' },
    { id: 'x-taxonomy', label: 'Taxonomy', icon: 'tags', disabled: true, hint: 'Later' },
    { id: 'x-finance', label: 'Finance', icon: 'wallet', disabled: true, hint: 'Later' },
    { id: 'x-audit', label: 'Audit log', icon: 'shield', disabled: true, hint: 'Later' },
    { id: 'x-settings', label: 'Platform settings', icon: 'settings', disabled: true, hint: 'Later' },
  ] },
];
export const ADMIN_NOTIFS: Notif[] = [
  { id: 1, icon: 'clipboard', tone: 'text-warning', title: 'Brightpath Learning submitted an Academy application', time: '12 min ago', unread: true },
  { id: 2, icon: 'alert', tone: 'text-error', title: '3 accounts locked after failed sign-in attempts', time: '1 h ago', unread: true },
  { id: 3, icon: 'building', tone: 'text-info', title: 'Sahel Construction Corp registered (corporate)', time: '6 days ago', unread: true },
  { id: 4, icon: 'check-circle', tone: 'text-success', title: 'Weekly user export completed', time: '2 days ago', unread: false },
];
export const sectionOf = (r: AdminRoute) => (r.name === 'ext' ? r.section : r.name.startsWith('user') ? 'users' : r.name.startsWith('org') ? 'orgs' : 'dashboard');
const CORE = ['dashboard', 'users', 'orgs'];

export function AdminShell({ title, crumbs, children, nav: navGroups = NAV, notifs = ADMIN_NOTIFS }: { title: string; crumbs: { label: string; onClick?: () => void }[]; children: ReactNode; /** Optional nav override (later milestones add groups). */ nav?: NavGroup[]; notifs?: Notif[] }) {
  const u = useUnified();
  const { route, go, toast, denied } = useAdmin();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { setDrawer(false); scroller.current?.scrollTo({ top: 0 }); }, [route]);
  const nav = (id: string) => go(CORE.includes(id) ? { name: id as 'dashboard' | 'users' | 'orgs' } : { name: 'ext', section: id });
  const signOut = () => u ? u.signOut() : toast({ tone: 'info', title: 'Sign out', body: 'Prototype — returns to the sign-in page in the product.' });
  const footer = (c: boolean) => (
    <div className={cx('border-t border-white/10 p-3', c && 'flex flex-col items-center gap-2')}>
      {c ? <><Avatar name={ADMIN.name} size={32} tone="light" /><button onClick={signOut} aria-label="Sign out" className="flex h-9 w-9 items-center justify-center rounded-control text-nav-text/80 hover:bg-nav-hover hover:text-nav-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"><Icon name="logout" size={17} /></button></>
        : <div className="flex items-center gap-3 rounded-control px-2 py-1.5"><Avatar name={ADMIN.name} size={34} tone="light" /><div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold">{ADMIN.name}</p><p className="truncate text-[11px] text-nav-muted">{ADMIN.role}</p></div>
          <button onClick={signOut} aria-label="Sign out" title="Sign out" className="flex h-10 w-10 shrink-0 items-center lg:h-8 lg:w-8 justify-center rounded-control text-nav-text/80 hover:bg-nav-hover hover:text-nav-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"><Icon name="logout" size={16} /></button></div>}
    </div>
  );
  const active = denied ? '' : sectionOf(route);
  return (
    <div className="flex min-h-0 w-full flex-1 overflow-hidden">
      <div className="hidden h-full shrink-0 lg:block">
        <Sidebar portal="admin" groups={navGroups} active={active} onNavigate={nav} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} footer={footer(collapsed)} className="h-full" />
      </div>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-label="Navigation" className="relative h-full w-72 max-w-[85vw]">
            <Sidebar portal="admin" groups={navGroups} active={active} onNavigate={nav} collapsed={false} showToggle={false} footer={footer(false)} className="h-full w-full" />
            <IconButton icon="x" label="Close navigation" variant="nav" onClick={() => setDrawer(false)} className="absolute top-3.5 end-3" tooltip={false} />
          </div>
        </div>
      )}
      <div ref={scroller} className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          <div className="flex h-16 items-center gap-2 px-3 md:gap-3 md:px-6">
            <IconButton icon="menu" label="Open navigation" onClick={() => setDrawer(true)} className="lg:hidden" tooltip={false} />
            <div className="min-w-0 flex-1">
              <div className="hidden md:block"><Breadcrumb items={crumbs} /></div>
              <p className="truncate text-[15px] font-semibold md:text-[13px] md:font-normal md:text-ink-3 md:hidden">{title}</p>
            </div>
            <SearchField value={q} onChange={setQ} placeholder="Search users, organizations… (coming later)" className="hidden w-72 shrink-0 2xl:block" />
            <div className="ms-auto flex items-center gap-1">
              <span className="me-1 hidden items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[12px] font-semibold text-brand-dark xl:inline-flex" title="Platform-wide access. Every action is audited."><Icon name="shield" size={13} />Platform Admin</span>
              <IconButton icon="search" label="Search" className="2xl:hidden" onClick={() => toast({ tone: 'info', title: 'Global search', body: 'Global search isn’t part of this prototype. Use the search inside each section.' })} />
              <HelpMenu />
              <NotificationsButton initial={notifs} />
              <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
              <Menu width="w-64"
                header={<div className="flex items-center gap-3 px-2.5 py-2.5"><Avatar name={ADMIN.name} size={36} /><div className="min-w-0"><p className="truncate text-[14px] font-semibold">{ADMIN.name}</p><p className="truncate text-[12px] text-ink-3">{ADMIN.email}</p><Badge tone="brand" className="mt-1">Platform Admin</Badge></div></div>}
                items={unifyMenu([{ label: 'Profile settings', icon: 'user', onSelect: () => toast({ tone: 'info', title: 'Profile settings', body: 'Uses the account preferences.' }) }, { label: 'Security & two-step', icon: 'lock', onSelect: () => toast({ tone: 'info', title: 'Security', body: 'Two-step verification is required for platform admins.' }) }, { divider: true, label: '' }, { label: 'Sign out', icon: 'logout', danger: true, onSelect: signOut }], u)}
                trigger={({ toggle, open }) => (
                  <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`Account menu for ${ADMIN.name}`} className={cx('flex items-center gap-2 rounded-control p-1 hover:bg-surface-2 cursor-pointer', focusRing)}>
                    <Avatar name={ADMIN.name} size={30} /><span className="hidden flex-col items-start leading-tight 2xl:flex"><span className="text-[13px] font-semibold">{ADMIN.name}</span><span className="text-[11px] text-ink-3">Platform Admin</span></span><Icon name="chevron-down" size={14} className="hidden text-ink-3 sm:block" />
                  </button>)} />
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-[1320px] px-4 py-5 md:px-6 lg:px-8 lg:py-6">{denied ? <Unauthorized /> : children}</div>
        </main>
      </div>
    </div>
  );
}

/* ---------------- page header used by every admin screen ---------------- */
export function AdminHeader({ title, description, actions, meta, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; back?: { label: string; onClick: () => void } }) {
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

/* ---------------- stat strip (management overviews) ---------------- */
export function StatStrip({ items, loading }: { items: { label: string; value: number; icon: IconName; tone?: string; onClick?: () => void; active?: boolean }[]; loading?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {items.map((s) => (
        <button key={s.label} type="button" onClick={s.onClick} disabled={!s.onClick} aria-pressed={s.active}
          className={cx('flex items-center gap-3 rounded-card border bg-surface p-3.5 text-start shadow-card transition-colors', focusRing, s.onClick && 'cursor-pointer hover:border-brand-200', s.active ? 'border-brand ring-1 ring-brand/30' : 'border-line')}>
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', s.tone ?? 'bg-brand-50 text-brand-dark')}><Icon name={s.icon} size={17} /></span>
          <span className="min-w-0"><span className="block truncate text-[12px] text-ink-3">{s.label}</span>{loading ? <Skeleton className="mt-1 h-5 w-12" /> : <span className="block text-[20px] font-semibold leading-tight tabular">{s.value.toLocaleString()}</span>}</span>
        </button>
      ))}
    </div>
  );
}
