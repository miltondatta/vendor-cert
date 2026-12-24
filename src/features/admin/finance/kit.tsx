/* VCS · M6 — Finance & Settings kit: context, routing, money formatting, period/currency controls, status badges,
   the report export preview (screen 20) and the critical settings change review (screen 27). */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, DatePicker, Field, KpiCard, Modal, Select, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { useAdmin } from '@/features/admin/core/kit';
import { ADJUSTMENTS, CURS, MONTHS, REPORT_RATE, RATE_NOTE, TODAY, fxUsd, isCaptured, money, round2, subsUsd, type AuditEvent, type CommissionRule, type Cur, type Payout, type PayoutStatus, type Plan, type Refund, type RefundStatus, type RuleScope, type RuleStatus, type TxStatus, type Txn } from '@/data/domain/platformFinance';

/* ---------------- context ---------------- */
export type Settings = Record<string, unknown>;
export type FinCtxT = {
  rules: CommissionRule[]; setRules: (f: (r: CommissionRule[]) => CommissionRule[]) => void;
  refunds: Refund[]; setRefunds: (f: (r: Refund[]) => Refund[]) => void;
  payouts: Payout[]; setPayouts: (f: (p: Payout[]) => Payout[]) => void;
  plans: Plan[]; setPlans: (f: (p: Plan[]) => Plan[]) => void;
  audit: AuditEvent[]; logAudit: (e: Omit<AuditEvent, 'id' | 'at' | 'admin' | 'ip'>) => void;
  settings: Settings; setSettings: (f: (s: Settings) => Settings) => void;
  cur: Cur; setCur: (c: Cur) => void;
};
export const FinCtx = createContext<FinCtxT | null>(null);
export const useFin = () => useContext(FinCtx)!;
export type FinSection = 'fin-home' | 'fin-tx' | 'fin-commission' | 'fin-payouts' | 'fin-reports' | 'set-general' | 'set-payment' | 'set-pricing' | 'set-notify' | 'set-security' | 'set-audit';
export function useFinNav() {
  const { go, route } = useAdmin();
  const goFin = (section: FinSection, view?: string, extra: { id?: string; tab?: string; dialog?: string; filter?: Record<string, string> } = {}) => go({ name: 'ext', section, view, ...extra });
  const r = route.name === 'ext' ? route : null;
  return { goFin, view: r?.view, rid: r?.id, rtab: r?.tab, rdialog: r?.dialog, rfilter: r?.filter };
}
export const PROTO = 'Prototype — no money moved and no provider was contacted.';

/* ---------------- money ---------------- */
export const toRep = (usd: number, cur: Cur) => round2(usd * REPORT_RATE[cur]);
export function Money({ v, cur, sign, className, strong }: { v: number; cur: Cur | string; sign?: boolean; className?: string; strong?: boolean }) {
  return <span className={cx('tabular whitespace-nowrap', v < 0 && 'text-error-700', sign && v > 0 && 'text-success-700', strong && 'font-semibold', className)}>{money(v, cur, { sign })}</span>;
}
export const SampleBadge = () => <Badge tone="warning">Sample data</Badge>;

/* ---------------- period & currency ---------------- */
export type PeriodKey = 'month' | '30d' | 'quarter' | 'ytd' | '2025';
export const PERIODS: Record<PeriodKey, { label: string; from: string; to: string; prev?: { from: string; to: string }; prevLabel?: string }> = {
  month: { label: 'December 2026 to date', from: '2026-12-01', to: TODAY, prev: { from: '2026-11-01', to: '2026-11-18' }, prevLabel: 'vs 1–18 Nov' },
  '30d': { label: 'Last 30 days', from: '2026-11-19', to: TODAY, prev: { from: '2026-10-20', to: '2026-11-18' }, prevLabel: 'vs previous 30 days' },
  quarter: { label: 'Q4 2026 to date', from: '2026-10-01', to: TODAY, prev: { from: '2026-07-01', to: '2026-09-18' }, prevLabel: 'vs Q3 to same day' },
  ytd: { label: '2026 year to date', from: '2026-01-01', to: TODAY, prev: { from: '2025-01-01', to: '2025-12-18' }, prevLabel: 'vs 2025 to same day' },
  '2025': { label: 'Full year 2025', from: '2025-01-01', to: '2025-12-31' },
};
export function PeriodSelect({ value, onChange, id = 'period' }: { value: PeriodKey; onChange: (v: PeriodKey) => void; id?: string }) {
  return <Select id={id} value={value} onChange={(v) => onChange(v as PeriodKey)} options={(Object.keys(PERIODS) as PeriodKey[]).map((k) => ({ value: k, label: PERIODS[k].label }))} />;
}
export function CurrencySelect({ id = 'rep-cur' }: { id?: string }) {
  const { cur, setCur } = useFin();
  return <Select id={id} value={cur} onChange={(v) => setCur(v as Cur)} options={CURS.map((c) => ({ value: c, label: `${c} reporting`, hint: c === 'USD' ? 'Base' : 'Converted' }))} />;
}
export const RateNote = () => <p className="flex items-start gap-1.5 text-[12px] text-ink-3"><Icon name="info" size={13} className="mt-0.5 shrink-0" />{RATE_NOTE}</p>;

/* ---------------- aggregation (USD) ---------------- */
export type Agg = { count: number; captured: number; failed: number; pending: number; gross: number; discount: number; refunds: number; chargebacks: number; tax: number; commission: number; academyEarn: number; fees: number; cbFees: number; subs: number; adj: number; net: number; platformRev: number; netPlatform: number };
const daysIn = (m: string) => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
export function agg(txns: Txn[], from: string, to: string): Agg {
  const a: Agg = { count: 0, captured: 0, failed: 0, pending: 0, gross: 0, discount: 0, refunds: 0, chargebacks: 0, tax: 0, commission: 0, academyEarn: 0, fees: 0, cbFees: 0, subs: 0, adj: 0, net: 0, platformRev: 0, netPlatform: 0 };
  for (const t of txns) {
    const d = t.at.slice(0, 10); if (d < from || d > to) continue;
    a.count++; if (t.status === 'Failed') { a.failed++; continue; } if (t.status === 'Pending') { a.pending++; continue; }
    const f = t.fxUsd; a.captured++;
    a.gross += t.gross * f; a.discount += t.discount * f; a.refunds += t.refund * f; a.chargebacks += t.chargeback * f; a.tax += t.tax * f;
    a.commission += t.commission * f; a.academyEarn += t.academyEarn * f; a.fees += t.fee * f; a.cbFees += t.cbFee * f;
  }
  for (const m of MONTHS) {
    const ms = `${m}-01`, me = `${m}-${daysIn(m)}`; const s = ms > from ? ms : from, e = me < to ? me : to;
    if (s <= e) a.subs += subsUsd(m) * ((Date.parse(e) - Date.parse(s)) / 864e5 + 1) / daysIn(m);
  }
  a.adj = ADJUSTMENTS.filter((x) => x.at.slice(0, 10) >= from && x.at.slice(0, 10) <= to).reduce((s, x) => s + x.amount * fxUsd(x.currency, x.at.slice(0, 7)), 0);
  (Object.keys(a) as (keyof Agg)[]).forEach((k) => { if (!['count', 'captured', 'failed', 'pending'].includes(k)) a[k] = round2(a[k]); });
  a.net = round2(a.gross - a.discount - a.refunds - a.chargebacks);
  a.platformRev = round2(a.commission + a.subs);
  a.netPlatform = round2(a.platformRev - a.fees - a.cbFees - a.adj);
  return a;
}
export const payoutUsd = (p: Payout) => round2(p.payable * fxUsd(p.currency, p.requestDate.slice(0, 7)));
export const payoutDone = (p: Payout) => p.history.filter((h) => h.status === 'Completed').pop()?.at.slice(0, 10);
export const pct = (a: number, b: number | undefined) => (b == null || b === 0 ? null : ((a - b) / Math.abs(b)) * 100);
export const sumBy = <T,>(xs: T[], f: (x: T) => number) => round2(xs.reduce((a, x) => a + f(x), 0));
export const captured = isCaptured;

/** KPI card from the M1 kit, made clickable, with the comparison label. */
export function FinKpi({ label, usd, prevUsd, icon, onClick, hint, invert, cur, count, loading }: { label: string; usd: number; prevUsd?: number; icon: IconName; onClick?: () => void; hint?: string; invert?: boolean; cur: Cur; count?: boolean; loading?: boolean }) {
  const d = pct(usd, prevUsd);
  const value = count ? usd.toLocaleString() : money(toRep(usd, cur), cur);
  const body = loading ? <div className="h-[118px] animate-pulse rounded-card border border-line bg-surface p-4"><div className="h-3 w-24 rounded bg-surface-2" /><div className="mt-4 h-6 w-32 rounded bg-surface-2" /></div>
    : <KpiCard label={label} value={value} icon={icon} invert={invert} delta={d == null ? undefined : `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}%`} trend={d == null ? 'flat' : d > 0.5 ? 'up' : d < -0.5 ? 'down' : 'flat'} hint={hint ?? (d == null ? 'No comparable prior period' : undefined)} />;
  return onClick ? <button onClick={onClick} className={cx('block h-full w-full rounded-card text-start cursor-pointer transition-shadow hover:shadow-pop [&>*]:h-full', focusRing)} aria-label={`${label}: ${value}. Open details`}>{body}</button> : <div className="h-full [&>*]:h-full">{body}</div>;
}

/* ---------------- status vocabulary ---------------- */
export const TX_TONE: Record<TxStatus, Tone> = { Successful: 'success', Pending: 'warning', Failed: 'error', Refunded: 'neutral', 'Partially refunded': 'info', Chargeback: 'error' };
export const TX_ICON: Record<TxStatus, IconName> = { Successful: 'check-circle', Pending: 'clock', Failed: 'x-circle', Refunded: 'refresh', 'Partially refunded': 'refresh', Chargeback: 'alert' };
export const TxBadge = ({ s }: { s: TxStatus }) => <Badge tone={TX_TONE[s]} dot>{s === 'Chargeback' ? 'Chargeback (disputed)' : s}</Badge>;
export const REFUND_TONE: Record<RefundStatus, Tone> = { Requested: 'warning', 'Under review': 'info', Approved: 'brand', Rejected: 'error', Processed: 'success' };
export const RefundBadge = ({ s }: { s: RefundStatus }) => <Badge tone={REFUND_TONE[s]} dot>{s}</Badge>;
export const PAYOUT_TONE: Record<PayoutStatus, Tone> = { Requested: 'warning', 'Under review': 'info', Approved: 'brand', Processing: 'info', Completed: 'success', Failed: 'error', 'On hold': 'neutral', Rejected: 'error' };
export const PAYOUT_ICON: Record<PayoutStatus, IconName> = { Requested: 'inbox', 'Under review': 'eye', Approved: 'check', Processing: 'refresh', Completed: 'check-circle', Failed: 'x-circle', 'On hold': 'lock', Rejected: 'x-circle' };
export const PayoutBadge = ({ s }: { s: PayoutStatus }) => <Badge tone={PAYOUT_TONE[s]} dot>{s}</Badge>;
export const RULE_TONE: Record<RuleStatus, Tone> = { Active: 'success', Scheduled: 'info', Inactive: 'neutral' };
export const RuleBadge = ({ s }: { s: RuleStatus }) => <Badge tone={RULE_TONE[s]} dot>{s}</Badge>;
export const SCOPE_TONE: Record<RuleScope, Tone> = { Academy: 'brand', Industry: 'info', Global: 'neutral' };
export const ScopeBadge = ({ s }: { s: RuleScope }) => <Badge tone={SCOPE_TONE[s]}>{s === 'Global' ? 'Global' : `${s}-specific`}</Badge>;

/* ---------------- breakdown table (reconciliation) ---------------- */
export type Line = { k: string; v: number; op?: '−' | '+' | '='; strong?: boolean; note?: string; muted?: boolean };
export function Breakdown({ lines, cur }: { lines: Line[]; cur: Cur | string }) {
  return (
    <dl className="divide-y divide-line text-[14px]">
      {lines.map((l) => (
        <div key={l.k} className={cx('flex items-baseline justify-between gap-3 py-2', l.op === '=' && 'bg-surface-2 -mx-3 px-3', l.muted && 'text-ink-3')}>
          <dt className={cx('flex min-w-0 items-baseline gap-2', l.strong && 'font-semibold')}><span className="w-3 shrink-0 text-center text-ink-3">{l.op ?? ''}</span><span>{l.k}{l.note && <span className="block text-[12px] font-normal text-ink-3">{l.note}</span>}</span></dt>
          <dd className={cx(l.strong && 'font-semibold')}><Money v={l.op === '−' ? -Math.abs(l.v) : l.v} cur={cur} /></dd>
        </div>))}
    </dl>
  );
}

/* ---------------- Screen 20 — report export preview ---------------- */
export type ReportDoc = { title: string; period: string; filters: string[]; summary: { k: string; v: string }[]; head: string[]; rows: (string | number)[][]; note?: string };
export function ReportPreview({ doc, onClose }: { doc: ReportDoc; onClose: () => void }) {
  const { toast } = useAdmin();
  const { logAudit } = useFin();
  const [busy, setBusy] = useState<string | null>(null);
  const exp = async (f: string) => {
    setBusy(f); await new Promise((r) => setTimeout(r, 800)); setBusy(null);
    logAudit({ action: 'Exported report', module: 'Reports', target: `${doc.title} · ${doc.period}`, result: 'Success', desc: `${f} export prepared (prototype, no file generated).` });
    toast({ tone: 'success', title: `${f} export ready`, body: `${doc.title} · ${doc.rows.length} rows. Prototype — no file was generated.` });
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="file" tone="brand" title="Report export preview" description="Check the report before exporting. Exports are simulated in this prototype."
      footer={<><Button variant="ghost" onClick={onClose}>Close</Button>{['CSV', 'Excel', 'PDF'].map((f) => <Button key={f} variant={f === 'PDF' ? 'primary' : 'outline'} leftIcon="download" loading={busy === f} disabled={!!busy && busy !== f} onClick={() => exp(f)}>Export {f}</Button>)}</>}>
      <article className="rounded-card border border-line bg-surface">
        <header className="border-b border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[12px] font-semibold uppercase tracking-wide text-brand-dark">Vendor Certification Simulator · Finance</p><h3 className="text-[18px] font-semibold">{doc.title}</h3><p className="text-[13px] text-ink-2">Reporting period: {doc.period}</p></div><SampleBadge /></div>
          <div className="mt-2 flex flex-wrap gap-1.5">{doc.filters.length ? doc.filters.map((f) => <Badge key={f} tone="neutral">{f}</Badge>) : <Badge tone="neutral">No filters applied</Badge>}</div>
        </header>
        <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">{doc.summary.map((s) => <div key={s.k} className="bg-surface p-3"><p className="text-[12px] text-ink-3">{s.k}</p><p className="text-[15px] font-semibold tabular">{s.v}</p></div>)}</div>
        <div className="relative max-h-[300px] overflow-auto border-t border-line">
          <table className="w-full min-w-[560px] text-[12px]"><thead className="sticky top-0 bg-surface-2"><tr>{doc.head.map((h, i) => <th key={h} scope="col" className={cx('whitespace-nowrap px-2 py-2 font-semibold text-ink-3', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{doc.rows.slice(0, 12).map((r, ri) => <tr key={ri}>{r.map((c, i) => <td key={i} className={cx('whitespace-nowrap px-2 py-1.5 tabular', i ? 'text-end' : 'text-start')}>{c}</td>)}</tr>)}</tbody></table>
        </div>
        <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">Showing {Math.min(12, doc.rows.length)} of {doc.rows.length} rows in the preview. {doc.note ?? RATE_NOTE}</p>
      </article>
    </Modal>
  );
}

/* ---------------- Screen 27 — settings change review ---------------- */
export type Change = { setting: string; before: string; after: string };
export function ChangeReview({ area, module, changes, critical, onClose, onConfirm }: { area: string; module: string; changes: Change[]; critical?: string; onClose: () => void; onConfirm: (effective: string, reason: string) => void }) {
  const { logAudit } = useFin();
  const [eff, setEff] = useState<'now' | 'date'>('now');
  const [date, setDate] = useState<Date | null>(null);
  const [reason, setReason] = useState('');
  const [ok, setOk] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const e = { reason: reason.trim().length < 10 ? 'Explain the change in at least 10 characters' : '', date: eff === 'date' && !date ? 'Choose the effective date' : '', ok: !ok ? 'Confirm that you have reviewed the change' : '' };
  const confirm = async () => {
    if (Object.values(e).some(Boolean)) { setTouched(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 700)); setBusy(false);
    const effective = eff === 'now' ? 'Immediately' : date!.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    changes.forEach((c) => logAudit({ action: 'Changed setting', module, target: `${area} · ${c.setting}`, result: 'Success', desc: `Effective ${effective.toLowerCase()}.`, before: c.before, after: c.after, reason: reason.trim() }));
    onConfirm(effective, reason.trim());
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="shield" tone="warning" title="Review critical setting change" description={`${area} · ${changes.length} change${changes.length === 1 ? '' : 's'}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Back to editing</Button><Button loading={busy} onClick={confirm}>Confirm change</Button></>}>
      <div className="space-y-4">
        {critical && <Alert tone="warning" title="This change affects money or security">{critical}</Alert>}
        <div className="relative overflow-x-auto rounded-control border border-line">
          <table className="w-full min-w-[480px] text-[13px]"><thead className="bg-surface-2"><tr>{['Setting', 'Previous value', 'New value'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-semibold text-ink-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{changes.map((c) => <tr key={c.setting}><td className="px-3 py-2 font-medium">{c.setting}</td><td className="px-3 py-2 text-ink-3"><span className="line-through decoration-ink-3/40">{c.before}</span></td><td className="px-3 py-2 font-medium text-brand-dark">{c.after}</td></tr>)}</tbody></table>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Effective" htmlFor="cr-eff"><Select id="cr-eff" value={eff} onChange={(v) => setEff(v as 'now' | 'date')} options={[{ value: 'now', label: 'Immediately after confirmation' }, { value: 'date', label: 'On a future date' }]} /></Field>
          {eff === 'date' && <Field label="Effective date" htmlFor="cr-date" required error={touched && e.date ? e.date : undefined}><DatePicker id="cr-date" value={date} onChange={setDate} minDate={new Date(2026, 11, 19)} invalid={touched && !!e.date} /></Field>}
        </div>
        <Field label="Reason for change" htmlFor="cr-reason" required hint="Saved to the audit log with your name and the time." error={touched && e.reason ? e.reason : undefined}><Textarea id="cr-reason" rows={3} value={reason} invalid={touched && !!e.reason} onChange={(x) => setReason(x.target.value)} /></Field>
        <Checkbox checked={ok} onChange={setOk} invalid={touched && !!e.ok} label="I have reviewed the previous and new values" description={touched && e.ok ? e.ok : 'Existing transactions, commission snapshots and payouts are not changed retroactively.'} />
      </div>
    </Modal>
  );
}

/* ---------------- small layout helpers ---------------- */
export function Section({ title, desc, children, actions }: { title: string; desc?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-5 py-4"><div><h2 className="text-h3 font-semibold">{title}</h2>{desc && <p className="text-[13px] text-ink-3">{desc}</p>}</div>{actions && <div className="flex flex-wrap items-center gap-2 sm:ms-auto sm:justify-end">{actions}</div>}</header>
      <div className="p-5">{children}</div>
    </section>
  );
}
export const masked = (s: string) => `${s.slice(0, Math.min(8, s.length))}••••••••${s.slice(-4)}`;
export const curOf = (t: Txn) => t.currency;
