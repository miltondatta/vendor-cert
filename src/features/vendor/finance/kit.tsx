/* VCS · M11 · Finance & Analytics kit — context, Milestone 7 RBAC, period filter, KPI tiles with sparklines, status badges,
   the financial breakdown block and the transaction details drawer. */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Drawer, EmptyState, Field, Modal, Select, Skeleton, TextInput, cx, focusRing, type Tone } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { Timeline } from '@/features/admin/operations/kit';
import { NoPermission, PageHead, SampleTag, fmtDT, useOrg } from '@/features/vendor/organization/kit';
import { money } from '@/data/domain/platformFinance';
import { CURS, GRANS, PRESETS, TZ_NOTE, examRefOf, finAcademyOf, inRange, isCaptured, oline, prodOf, rangeLabel, rangeOf, refundsOf, settlementOf, sline, txnsOf, type Cur, type Gran, type Range, type Refund, type Txn, type VPayout, type DStatus, type VStatus } from '@/data/domain/vendorFinance';

/* ---------------- context ---------------- */
export type ReportRun = { id: string; type: string; from: string; to: string; product: string; ptype: string; currency: string; status: string; group: string; format: 'CSV' | 'XLSX' | 'PDF'; at: string; by: string };
export type FaCtxT = {
  payouts: VPayout[]; setPayouts: (f: (p: VPayout[]) => VPayout[]) => void;
  range: Range; setRange: (r: Range) => void;
  reports: ReportRun[]; setReports: (f: (r: ReportRun[]) => ReportRun[]) => void;
  evidence: Record<string, string>; setEvidence: (f: (e: Record<string, string>) => Record<string, string>) => void;
};
export const FaCtx = createContext<FaCtxT | null>(null);
export const PROTO_F = 'Prototype — no money moved and nothing was sent to a bank or payment provider.';

export function useFa() {
  const o = useOrg();
  const f = useContext(FaCtx)!;
  const v = finAcademyOf(o.org.id);
  const empty = o.dataMode === 'empty' || !v;
  const all = empty ? [] : txnsOf(o.org.id);
  const can = {
    dash: o.can('fin.dash'), tx: o.can('fin.tx'), earn: o.can('fin.earn'), payout: o.can('fin.payout'), an: o.can('an.view'), export: o.can('an.export'), exam: o.can('exam.view'),
  };
  const role = o.myRole?.name ?? 'no role';
  const need = (p: string, label: string) => `Your role (${role}) doesn’t include “${label}”.`;
  const why = {
    payout: can.payout ? null : need('fin.payout', 'Manage payout requests'),
    export: can.export ? null : need('an.export', 'Export reports'),
  };
  const cur: Cur = v?.settle ?? 'USD';
  const M = (n: number, c: string = cur) => money(n, c);
  const inR = all.filter((t) => inRange(t.at, f.range));
  return { ...o, ...f, v, all, txs: inR, can, why, cur, M, empty, payoutsMine: f.payouts.filter((p) => p.academyId === o.org.id) };
}
export const PERM_LABEL: Record<string, string> = { dash: 'fin.dash', tx: 'fin.tx', earn: 'fin.earn', payout: 'fin.payout', an: 'an.view', export: 'an.export', exam: 'exam.view' };
/** Page-level gate: every listed permission is required. */
export function FGate({ need, what, title, children }: { need: (keyof ReturnType<typeof useFa>['can'])[]; what: string; title: string; children: ReactNode }) {
  const { can } = useFa();
  const miss = need.find((n) => !can[n]);
  if (miss) return <><PageHead title={title} /><NoPermission perm={PERM_LABEL[miss]} what={what} /></>;
  return <>{children}</>;
}

/* ---------------- period filter ---------------- */
export function PeriodBar({ gran, setGran, extra, showCur = true }: { gran?: Gran; setGran?: (g: Gran) => void; extra?: ReactNode; showCur?: boolean }) {
  const { range, setRange, cur } = useFa();
  const [custom, setCustom] = useState(range.preset === 'custom');
  const [from, setFrom] = useState(range.from), [to, setTo] = useState(range.to);
  const bad = !from || !to || from > to ? 'The start date must be on or before the end date.' : from < '2025-01-01' || to > '2026-12-18' ? 'Data is available from 01 Jan 2025 to 18 Dec 2026.' : '';
  return (
    <div className="mb-4 rounded-card border border-line bg-surface p-3 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="fa-period">Period</label>
        <div className="w-full sm:w-56"><Select id="fa-period" value={custom ? 'custom' : range.preset} onChange={(p) => { if (p === 'custom') { setCustom(true); return; } setCustom(false); setRange(rangeOf(p)); }} options={PRESETS} /></div>
        {gran && setGran && <div role="tablist" aria-label="Granularity" className="flex flex-wrap gap-1">{GRANS.map((g) => <button key={g.value} role="tab" aria-selected={gran === g.value} onClick={() => setGran(g.value)} className={cx('rounded-full px-3 py-1 text-[13px] font-medium cursor-pointer', focusRing, gran === g.value ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2 hover:bg-brand-50')}>{g.label}</button>)}</div>}
        {extra}
        <span className="ms-auto flex flex-wrap items-center gap-2 text-[12px] text-ink-3"><Icon name="calendar" size={14} />{rangeLabel(range)} · {TZ_NOTE}{showCur && <Badge tone="info">Amounts in {cur} (settlement)</Badge>}<SampleTag /></span>
      </div>
      {custom && <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <Field label="From" htmlFor="fa-from"><TextInput id="fa-from" type="date" min="2025-01-01" max="2026-12-18" value={from} onChange={(e) => setFrom(e.target.value)} invalid={!!bad} /></Field>
        <Field label="To" htmlFor="fa-to"><TextInput id="fa-to" type="date" min="2025-01-01" max="2026-12-18" value={to} onChange={(e) => setTo(e.target.value)} invalid={!!bad} /></Field>
        <Button disabled={!!bad} onClick={() => setRange(rangeOf('custom', from, to))}>Apply range</Button>
        <Button variant="ghost" onClick={() => { setCustom(false); setRange(rangeOf('90d')); }}>Cancel</Button>
        {bad && <p className="w-full text-[12px] text-error-700">{bad}</p>}
      </div>}
    </div>
  );
}

/* ---------------- KPI with sparkline ---------------- */
export function Spark({ values, color = '#0D9488' }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values), min = Math.min(...values, 0); const W = 80, H = 24;
  const pts = values.map((v, i) => `${(i * W) / (values.length - 1)},${H - ((v - min) / (max - min || 1)) * (H - 2) - 1}`).join(' ');
  return <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className="shrink-0"><polyline points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
export function FKpi({ label, value, icon, delta, spark, hint, invert, tone = 'brand', loading, onClick }: { label: string; value: string; icon: IconName; delta?: number | null; spark?: number[]; hint?: string; invert?: boolean; tone?: Tone; loading?: boolean; onClick?: () => void }) {
  const up = (delta ?? 0) > 0; const good = invert ? !up : up;
  const T: Record<Tone, string> = { brand: 'bg-brand-50 text-brand-dark', success: 'bg-success-50 text-success-700', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700', info: 'bg-info-50 text-info-700', neutral: 'bg-surface-2 text-ink-2' };
  const body = (
    <>
      <div className="flex items-start justify-between gap-2"><p className="text-[13px] font-medium text-ink-2">{label}</p><span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-control', T[tone])}><Icon name={icon} size={16} /></span></div>
      {loading ? <Skeleton className="mt-2 h-7 w-28" /> : <p className="mt-1 text-[22px] font-semibold tabular leading-8">{value}</p>}
      <div className="mt-1 flex items-end justify-between gap-2">
        <p className="text-[12px] text-ink-3">{delta === undefined ? hint : delta === null ? 'New this period' : <span className={cx('inline-flex items-center gap-0.5 font-medium', delta === 0 ? 'text-ink-3' : good ? 'text-success-700' : 'text-error-700')}><Icon name={delta === 0 ? 'minus' : up ? 'arrow-up' : 'arrow-down'} size={12} />{Math.abs(delta).toFixed(1)}%<span className="ms-1 font-normal text-ink-3">vs previous period</span></span>}</p>
        {spark && !loading && <Spark values={spark} />}
      </div>
      {delta !== undefined && hint && <p className="mt-0.5 text-[11px] text-ink-3">{hint}</p>}
    </>
  );
  return onClick ? <button onClick={onClick} className={cx('min-w-0 rounded-card border border-line bg-surface p-4 text-start shadow-card hover:border-brand-200 cursor-pointer', focusRing)}>{body}</button> : <div className="rounded-card border border-line bg-surface p-4 shadow-card">{body}</div>;
}

/* ---------------- badges ---------------- */
const TX_TONE: Record<string, Tone> = { Successful: 'success', Pending: 'info', Failed: 'error', Refunded: 'warning', 'Partially refunded': 'warning', Chargeback: 'error' };
export const TxBadge = ({ s }: { s: string }) => <Badge tone={TX_TONE[s] ?? 'neutral'} dot>{s === 'Successful' ? 'Paid' : s}</Badge>;
export const orderStatus = (t: Txn) => (t.status === 'Pending' ? 'Awaiting payment' : t.status === 'Failed' ? 'Payment failed' : t.status === 'Refunded' ? 'Refunded' : t.status === 'Partially refunded' ? 'Partially refunded' : t.status === 'Chargeback' ? 'Disputed' : 'Fulfilled');
const ORD_TONE: Record<string, Tone> = { 'Awaiting payment': 'info', 'Payment failed': 'error', Refunded: 'warning', 'Partially refunded': 'warning', Disputed: 'error', Fulfilled: 'success' };
export const OrderBadge = ({ t }: { t: Txn }) => <Badge tone={ORD_TONE[orderStatus(t)]} dot>{orderStatus(t)}</Badge>;
const PO_TONE: Record<string, Tone> = { Requested: 'info', 'Under review': 'info', Approved: 'brand', Processing: 'warning', Completed: 'success', Failed: 'error', 'On hold': 'warning', Rejected: 'error', Cancelled: 'neutral' };
export const PayoutBadge = ({ s }: { s: VStatus }) => <Badge tone={PO_TONE[s]} dot>{s === 'Completed' ? 'Paid' : s}</Badge>;
const RF_TONE: Record<string, Tone> = { Requested: 'info', 'Under review': 'info', Approved: 'brand', Rejected: 'error', Processed: 'success' };
export const RefundBadge = ({ s }: { s: Refund['status'] }) => <Badge tone={RF_TONE[s]} dot>{s}</Badge>;
const DS_TONE: Record<DStatus, Tone> = { 'Needs response': 'warning', 'Under review': 'info', Won: 'success', Lost: 'error' };
export const DisputeBadge = ({ s }: { s: DStatus }) => <Badge tone={DS_TONE[s]} dot>{s}</Badge>;
const SET_TONE: Record<string, Tone> = { Settled: 'success', 'In hold period': 'info', Disputed: 'error', Refunded: 'warning', 'Not captured': 'neutral' };
export const SettleBadge = ({ t }: { t: Txn }) => { const s = settlementOf(t); return <Badge tone={SET_TONE[s]}>{s === 'Settled' ? 'Available' : s === 'In hold period' ? 'Pending (7-day hold)' : s}</Badge>; };

/* ---------------- breakdown ---------------- */
export type BRow = { label: string; value: number; op?: '−' | '+' | '='; strong?: boolean; note?: string };
export function Breakdown({ rows, cur, caption }: { rows: BRow[]; cur: string; caption?: string }) {
  return (
    <table className="w-full text-[14px]"><caption className="sr-only">{caption ?? 'Financial breakdown'}</caption>
      <tbody>{rows.map((r) => <tr key={r.label} className={cx('border-b border-line/70 last:border-0', r.op === '=' && 'border-t-2 border-t-line')}>
        <th scope="row" className={cx('py-2 pe-3 text-start font-normal', r.strong ? 'font-semibold text-ink' : 'text-ink-2')}><span className="inline-block w-4 text-ink-3">{r.op ?? ''}</span>{r.label}{r.note && <span className="block ps-4 text-[12px] text-ink-3">{r.note}</span>}</th>
        <td className={cx('py-2 text-end tabular', r.strong && 'font-semibold')}>{money(r.value, cur)}</td></tr>)}</tbody>
    </table>
  );
}

/* ---------------- transaction drawer ---------------- */
export function TxnDrawer({ t, onClose }: { t: Txn | null; onClose: () => void }) {
  const { can, go, cur, org } = useFa();
  const [view, setView] = useState<'orig' | 'settle'>('orig');
  if (!t) return <Drawer open={false} onClose={onClose} title="" />;
  const o = oline(t), s = sline(t); const L = view === 'orig' ? o : s; const c = view === 'orig' ? t.currency : cur;
  const p = prodOf(t.productId); const ex = examRefOf(t); const rf = refundsOf(org.id).filter((r) => r.txnId === t.id);
  const events = [{ id: 'e1', at: t.at, actor: 'Customer', text: `Checkout started · ${t.method}`, icon: 'cart' as IconName, tone: 'neutral' as const },
    { id: 'e2', at: t.at, actor: 'Payment provider', text: t.status === 'Failed' ? `Payment failed — ${t.failure}` : t.status === 'Pending' ? 'Payment authorised — awaiting capture' : 'Payment captured', icon: (t.status === 'Failed' ? 'x-circle' : 'check-circle') as IconName, tone: (t.status === 'Failed' ? 'error' : 'success') as 'error' | 'success' },
    ...(isCaptured(t) ? [{ id: 'e3', at: t.at, actor: 'VCS', text: `Commission recorded (${t.rateText})`, icon: 'percent' as IconName, tone: 'info' as const }] : []),
    ...rf.map((r) => ({ id: r.id, at: `${r.decided ?? r.requested}T12:00`, actor: 'VCS Finance', text: `Refund ${r.id} ${r.status.toLowerCase()} · ${money(r.amount, r.currency)}`, icon: 'refresh' as IconName, tone: 'warning' as const }))];
  return (
    <Drawer open onClose={onClose} width="max-w-xl" title={t.id} description={<span className="inline-flex flex-wrap items-center gap-2"><span>{fmtDT(t.at)} UTC</span><Badge tone="neutral"><Icon name="lock" size={11} className="me-1" />Immutable record</Badge></span>}
      footer={<><Button variant="outline" onClick={() => go({ page: 'fin', view: 'order', id: t.order })}>Open order {t.order}</Button><Button onClick={onClose}>Close</Button></>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><TxBadge s={t.status} /><SettleBadge t={t} /><SampleTag /></div>
        <section><h3 className="mb-2 text-[14px] font-semibold">Transaction</h3><DL cols={1} rows={[['Order', t.order], ['Payment reference', t.ref], ['Payment method', t.method], ['Currency', `${t.currency}${t.currency !== cur ? ` · settles in ${cur} at ${t.fxSettle} (recorded rate)` : ''}`], ...(t.failure ? [['Failure reason', t.failure] as [string, string]] : [])]} /></section>
        <section><h3 className="mb-2 text-[14px] font-semibold">Customer</h3>{can.tx ? <DL cols={1} rows={[['Name', t.customer.name], ['Email', t.customer.email], ['Type', t.customer.type], ['Country', t.customer.country]]} /> : <p className="text-[13px] text-ink-3">Customer details need “View transactions”.</p>}</section>
        <section><h3 className="mb-2 text-[14px] font-semibold">Purchased product</h3><DL cols={1} rows={[['Product', `${p.title}${p.prd ? ` (${p.prd})` : ''}`], ['Type', p.type], ['Quantity', `${t.qty} × ${money(t.unit, t.currency)}`], ['Examination version', ex.label]]} /></section>
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-[14px] font-semibold">Financial breakdown</h3>
            {t.currency !== cur && <div role="tablist" aria-label="Currency" className="inline-flex rounded-control border border-line p-0.5">{(['orig', 'settle'] as const).map((k) => <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={cx('rounded-[6px] px-2.5 py-1 text-[12px] font-medium cursor-pointer', focusRing, view === k ? 'bg-brand-dark text-white' : 'text-ink-2')}>{k === 'orig' ? `Paid (${t.currency})` : `Settlement (${cur})`}</button>)}</div>}</div>
          {isCaptured(t) ? <Breakdown cur={c} rows={[{ label: 'Gross amount', value: L.gross }, { label: `Discount${t.coupon ? ` (${t.coupon})` : ''}`, value: L.discount, op: '−' }, { label: 'Refunds', value: L.refund, op: '−' }, ...(L.chargeback ? [{ label: 'Chargeback', value: L.chargeback, op: '−' as const }] : []), { label: 'Eligible sales', value: L.eligible, op: '=', strong: true },
            { label: 'Platform commission', value: L.commission, op: '−', note: t.rateText }, { label: 'Net Academy earnings', value: L.net, op: '=', strong: true }]} /> : <Alert tone="info" title="No earnings">The payment was not captured, so nothing was earned or deducted.</Alert>}
          {t.tax > 0 && isCaptured(t) && <p className="mt-2 text-[12px] text-ink-3">Tax of {money(view === 'orig' ? t.tax : s.tax, c)} was collected and remitted by VCS. It isn’t Academy revenue.</p>}
        </section>
        <section><h3 className="mb-2 text-[14px] font-semibold">Timeline</h3><Timeline items={events} /></section>
      </div>
    </Drawer>
  );
}

/* ---------------- misc ---------------- */
export const NoFinanceData = () => { const { org } = useFa(); return <EmptyState icon="wallet" title="No transactions yet" body={`${org.name.replace(/\.$/, '')} has no marketplace sales in this period. Figures appear once candidates buy a published product.`} />; };
export const CurrencyNote = () => <p className="mt-2 text-[12px] text-ink-3">Converted to the settlement currency once per transaction at the rate recorded when it was paid. Original-currency totals are never added together.</p>;
export const CUR_OPTS = CURS.map((c) => ({ value: c, label: c }));
export function ExportModal({ open, onClose, what }: { open: boolean; onClose: () => void; what: string }) {
  const { why, toast } = useFa();
  const [fmt, setFmt] = useState('CSV');
  return (
    <Modal open={open} onClose={onClose} title={`Export ${what}`} icon="download" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!!why.export} onClick={() => { onClose(); toast({ tone: 'success', title: `${what} export prepared (simulated)`, body: `${fmt} · current filters. No file was created in this prototype.` }); }}>Export</Button></>}>
      {why.export ? <Alert tone="warning" title="You can’t export">{why.export}</Alert> : <Field label="Format" htmlFor="ex-fmt"><Select id="ex-fmt" value={fmt} onChange={setFmt} options={['CSV', 'XLSX', 'PDF'].map((f) => ({ value: f, label: f }))} /></Field>}
      <p className="mt-3 text-[12px] text-ink-3">Exports include only {`your organization’s`} records and mask payment details.</p>
    </Modal>
  );
}
