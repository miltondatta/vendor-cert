/* VCS · M5 · Platform Operations — shared kit on top of the M4 admin kit: ops state, routing helpers, status vocabulary,
   KPI tiles, module tab strips, sortable headers and the review timeline. */
import { createContext, useContext, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Skeleton, cx, focusRing, type Tone } from '@/components/ui';
import { TabStrip, useAdmin } from '@/features/admin/core/kit';
import { fmtD } from '@/data/domain/admin';
import type { AppStatus, Application, CaseStatus, DocStatus, ModCase, ModEvent, Outcome, Priority, Report, ReportStatus, TaxChange, TaxItem, TaxStatus } from '@/data/domain/adminOperations';

/* ---------------- state ---------------- */
export type OpsCtxT = {
  apps: Application[]; setApps: (f: (a: Application[]) => Application[]) => void;
  tax: TaxItem[]; setTax: (f: (t: TaxItem[]) => TaxItem[]) => void; taxHistory: TaxChange[]; logTax: (c: Omit<TaxChange, 'id' | 'at' | 'admin'>) => void;
  cases: ModCase[]; setCases: (f: (c: ModCase[]) => ModCase[]) => void; reports: Report[]; setReports: (f: (r: Report[]) => Report[]) => void;
  modHistory: ModEvent[]; logMod: (e: Omit<ModEvent, 'id' | 'at' | 'moderator'>) => void;
};
export const OpsCtx = createContext<OpsCtxT | null>(null);
export const useOps = () => useContext(OpsCtx)!;
export const updateApp = (setApps: OpsCtxT['setApps'], id: string, f: (a: Application) => Application) => setApps((as) => as.map((a) => (a.id === id ? f(a) : a)));

/* ---------------- routing ---------------- */
export type Section = 'verify' | 'taxonomy' | 'moderation';
export type OpsGo = (section: Section, view?: string, extra?: { id?: string; tab?: string; dialog?: string; filter?: Record<string, string>; select?: string[] }) => void;
export function useOpsNav() {
  const { go, route } = useAdmin();
  const goOps: OpsGo = (section, view, extra = {}) => go({ name: 'ext', section, view, ...extra });
  const r = route.name === 'ext' ? route : null;
  return { goOps, view: r?.view, rid: r?.id, rtab: r?.tab, rdialog: r?.dialog, rfilter: r?.filter, rselect: r?.select };
}

/* ---------------- status vocabulary ---------------- */
export const APP_TONE: Record<AppStatus, Tone> = { 'Pending review': 'warning', 'Under review': 'info', 'More information required': 'brand', Approved: 'success', Rejected: 'error' };
export const APP_ICON: Record<AppStatus, IconName> = { 'Pending review': 'clock', 'Under review': 'eye', 'More information required': 'message', Approved: 'check-circle', Rejected: 'x-circle' };
export const AppBadge = ({ s }: { s: AppStatus }) => <Badge tone={APP_TONE[s]} dot>{s}</Badge>;
export const PRIORITY_TONE: Record<Priority, Tone> = { Normal: 'neutral', High: 'warning', Urgent: 'error' };
export const PriorityTag = ({ p }: { p: Priority }) => (
  <span className={cx('inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-medium', p === 'Urgent' ? 'text-error-700' : p === 'High' ? 'text-warning-700' : 'text-ink-3')}>
    <Icon name={p === 'Normal' ? 'minus' : 'arrow-up'} size={12} strokeWidth={p === 'Urgent' ? 2.75 : 2} />{p}
  </span>
);
export const DOC_TONE: Record<DocStatus, Tone> = { Verified: 'success', 'Pending check': 'neutral', Missing: 'error', 'Needs replacement': 'warning' };
export const CASE_TONE: Record<CaseStatus, Tone> = { Pending: 'warning', 'Under review': 'info', Resolved: 'success' };
export const CaseBadge = ({ c }: { c: Pick<ModCase, 'status' | 'outcome' | 'escalated'> }) => (
  <span className="inline-flex flex-wrap items-center gap-1">
    <Badge tone={CASE_TONE[c.status]} dot>{c.status}</Badge>
    {c.outcome && <Badge tone={OUTCOME_TONE[c.outcome]}>{c.outcome}</Badge>}
    {c.escalated && c.status !== 'Resolved' && <Badge tone="error"><Icon name="arrow-up" size={11} className="me-0.5 inline" />Escalated</Badge>}
  </span>
);
export const OUTCOME_TONE: Record<Outcome, Tone> = { Approved: 'success', 'Changes requested': 'brand', 'Hidden temporarily': 'warning', Rejected: 'error' };
export const REPORT_TONE: Record<ReportStatus, Tone> = { Open: 'warning', 'Under review': 'info', Upheld: 'error', 'No violation found': 'neutral' };
export const TaxStatusBadge = ({ s }: { s: TaxStatus }) => <Badge tone={s === 'Active' ? 'success' : 'neutral'} dot>{s}</Badge>;

/* ---------------- KPI tile (status-coloured, clickable) ---------------- */
const TILE_TONE: Record<Tone, string> = { neutral: 'bg-surface-2 text-ink-2', brand: 'bg-brand-50 text-brand-dark', success: 'bg-success-50 text-success-700', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700', info: 'bg-info-50 text-info-700' };
export function KpiTile({ label, value, icon, tone = 'brand', hint, onClick, loading }: { label: string; value: number | string; icon: IconName; tone?: Tone; hint?: string; onClick?: () => void; loading?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} aria-label={`${label}: ${value}${onClick ? '. Open list' : ''}`}
      className={cx('group flex h-full min-w-0 flex-col rounded-card border border-line bg-surface p-4 text-start shadow-card transition-all', focusRing, onClick && 'cursor-pointer hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-pop')}>
      <span className="flex items-start justify-between gap-2"><span className="text-[13px] font-medium text-ink-2">{label}</span><span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', TILE_TONE[tone])}><Icon name={icon} size={18} /></span></span>
      {loading ? <Skeleton className="mt-2 h-8 w-16" /> : <span className="mt-1 text-[28px] font-semibold leading-tight tabular">{typeof value === 'number' ? value.toLocaleString() : value}</span>}
      {hint && <span className="mt-1 text-[12px] text-ink-3">{hint}</span>}
      {onClick && <span className="mt-auto inline-flex items-center gap-1 pt-2 text-[12px] font-medium text-brand-dark opacity-80 group-hover:opacity-100">View list<Icon name="arrow-right" size={12} className="rtl:-scale-x-100" /></span>}
    </button>
  );
}

/* ---------------- module sub-navigation ---------------- */
export function ModuleTabs<T extends string>({ tabs, value, onChange, label }: { tabs: { value: T; label: string; icon: IconName; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="mb-5"><TabStrip label={label} tabs={tabs} value={value} onChange={onChange} /></div>;
}

/* ---------------- sortable header ---------------- */
export type Sort<K extends string> = { k: K; d: 1 | -1 };
export function SortTh<K extends string>({ k, label, sort, setSort, className }: { k?: K; label: string; sort: Sort<K>; setSort: (s: Sort<K>) => void; className?: string }) {
  return (
    <th scope="col" aria-sort={k && sort.k === k ? (sort.d === 1 ? 'ascending' : 'descending') : undefined} className={cx('whitespace-nowrap px-3 py-2.5 text-[12px] font-semibold text-ink-3', className)}>
      {k ? <button onClick={() => setSort({ k, d: sort.k === k ? (-sort.d as 1 | -1) : 1 })} className={cx('inline-flex items-center gap-1 [letter-spacing:inherit] [text-transform:inherit] hover:text-ink cursor-pointer', focusRing)}>{label}<Icon name={sort.k === k ? (sort.d === 1 ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'} size={12} className={sort.k === k ? 'text-brand-dark' : 'opacity-50'} /></button> : label}
    </th>
  );
}
export const cmp = <T,>(key: (x: T) => string | number, d: 1 | -1) => (a: T, b: T) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * d; };

/* ---------------- timeline (review / moderation / taxonomy history) ---------------- */
export type TimelineItem = { id: string; at: string; actor: string; text: ReactNode; detail?: ReactNode; icon: IconName; tone?: 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral' };
const DOT: Record<string, string> = { brand: 'border-brand-200 bg-brand-50 text-brand-dark', success: 'border-success/30 bg-success-50 text-success-700', warning: 'border-warning/30 bg-warning-50 text-warning-700', error: 'border-error/30 bg-error-50 text-error-700', info: 'border-info/30 bg-info-50 text-info-700', neutral: 'border-line bg-surface-2 text-ink-2' };
export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative">
      {items.map((e, i) => (
        <li key={e.id} className="relative flex gap-3 py-3">
          {i < items.length - 1 && <span className="absolute start-4 top-11 bottom-0 w-px bg-line" aria-hidden="true" />}
          <span className={cx('relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border', DOT[e.tone ?? 'neutral'])}><Icon name={e.icon} size={15} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] text-ink-2"><b className="font-semibold text-ink">{e.actor}</b> {e.text}</p>
            {e.detail && <div className="mt-1 rounded-control bg-surface-2 px-3 py-2 text-[13px] text-ink-2">{e.detail}</div>}
            <p className="mt-0.5 text-[12px] tabular text-ink-3">{fmtD(e.at)} · {e.at.slice(11, 16)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- filter select (compact, labelled) ---------------- */
export const PROTO_NOTE = 'Prototype — no real record changed.';
export const daysUntil = (iso: string | null) => (iso ? Math.round((Date.parse(iso) - Date.parse('2026-12-18')) / 864e5) : null);
export const DueText = ({ iso }: { iso: string | null }) => {
  const d = daysUntil(iso);
  if (d == null) return <span className="text-ink-3">—</span>;
  return <span className={cx('whitespace-nowrap tabular', d < 0 ? 'font-medium text-error-700' : d <= 2 ? 'font-medium text-warning-700' : 'text-ink-2')}>{d < 0 ? `${-d} d overdue` : d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : `${fmtD(iso)}`}</span>;
};
