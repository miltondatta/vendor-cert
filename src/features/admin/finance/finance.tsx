/* VCS · M6 · Module A & B — Finance dashboard (1), transactions (2–3) and refunds (4).
   Refund actions are simulated: nothing is sent to a payment provider. */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Drawer, EmptyState, Field, IconButton, Menu, Modal, Pagination, SearchField, Select, Tabs, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, LoadError, NoResults, OrgLogo, Panel, TableSkeleton, orgById, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { ModuleTabs, SortTh, Timeline, cmp, type Sort, type TimelineItem } from '@/features/admin/operations/kit';
import { ADJUSTMENTS, CURS, FIN_ACADEMIES, HOLD_DAYS, MONTHS, TODAY, TXNS, addDays, finAcademy, monthLabel, productById, round2, settlementOf, txnById, type Cur, type PayMethod, type Refund, type RefundStatus, type TxStatus, type Txn } from '@/data/domain/platformFinance';
import { Breakdown, CurrencySelect, FinKpi, Money, PERIODS, PROTO, PeriodSelect, RateNote, RefundBadge, ReportPreview, SampleBadge, TxBadge, agg, payoutDone, payoutUsd, toRep, useFin, useFinNav, type PeriodKey, type ReportDoc } from '@/features/admin/finance/kit';
import { money } from '@/data/domain/platformFinance';

const STATUS_COLOR: Record<TxStatus, string> = { Successful: '#16A34A', Pending: '#D97706', Failed: '#DC2626', Refunded: '#64748B', 'Partially refunded': '#257DE0', Chargeback: '#9F1239' };
const vName = (orgs: ReturnType<typeof useAdmin>['orgs'], id: string) => orgById(orgs, id)?.name ?? id;
const short = (n: string) => n.split(' ')[0];
const dt = (iso: string) => new Date(iso.length > 10 ? iso : `${iso}T00:00`).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', ...(iso.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}) });
export const fmtDT = dt;

/* ================= Screen 1 — Finance dashboard ================= */
type Gran = 'daily' | 'weekly' | 'monthly' | 'yearly';
function trend(gran: Gran) {
  const day = new Map<string, { g: number; c: number }>();
  for (const t of TXNS) { if (t.status === 'Pending' || t.status === 'Failed') continue; const k = t.at.slice(0, 10); const x = day.get(k) ?? { g: 0, c: 0 }; x.g += t.gross * t.fxUsd; x.c += t.commission * t.fxUsd; day.set(k, x); }
  const sum = (from: string, to: string) => { let g = 0, c = 0; day.forEach((v, k) => { if (k >= from && k <= to) { g += v.g; c += v.c; } }); return { g, c }; };
  const buckets: { label: string; from: string; to: string }[] = [];
  if (gran === 'daily') for (let i = 29; i >= 0; i--) { const d = addDays(TODAY, -i); buckets.push({ label: d.slice(8) + ' ' + monthLabel(d.slice(0, 7)).slice(0, 3), from: d, to: d }); }
  if (gran === 'weekly') for (let i = 11; i >= 0; i--) { const to = addDays(TODAY, -7 * i), from = addDays(to, -6); buckets.push({ label: `${to.slice(8)} ${monthLabel(to.slice(0, 7)).slice(0, 3)}`, from, to }); }
  if (gran === 'monthly') MONTHS.slice(12).forEach((m) => buckets.push({ label: monthLabel(m).slice(0, 3), from: `${m}-01`, to: `${m}-31` }));
  if (gran === 'yearly') ['2025', '2026'].forEach((y) => buckets.push({ label: y === '2026' ? '2026 YTD' : y, from: `${y}-01-01`, to: `${y}-12-31` }));
  return buckets.map((b) => ({ label: b.label, ...sum(b.from, b.to) }));
}

export function FinanceHome() {
  const { cur, payouts, refunds } = useFin();
  const { dataMode, orgs } = useAdmin();
  const { goFin } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [gran, setGran] = useState<Gran>('monthly');
  const [refresh, setRefresh] = useState(0);
  const [exp, setExp] = useState<ReportDoc | null>(null);
  const loading = useLoading(`fin-home-${refresh}`);
  const P = PERIODS[period];
  const a = useMemo(() => agg(TXNS, P.from, P.to), [period]);
  const b = useMemo(() => (P.prev ? agg(TXNS, P.prev.from, P.prev.to) : undefined), [period]);
  const tr = useMemo(() => trend(gran), [gran]);
  const inRange = (d?: string, r = P) => !!d && d >= r.from && d <= r.to;
  const pendingPay = payouts.filter((p) => ['Requested', 'Under review', 'Approved', 'Processing', 'On hold'].includes(p.status));
  const done = (r: { from: string; to: string }) => payouts.filter((p) => p.status === 'Completed' && inRange(payoutDone(p), r as typeof P)).reduce((s, p) => s + payoutUsd(p), 0);
  const C = (usd: number) => money(toRep(usd, cur), cur);
  const fmt = (v: number) => money(v, cur, { compact: true });
  const tx = TXNS.filter((t) => t.at.slice(0, 10) >= P.from && t.at.slice(0, 10) <= P.to);
  const byInd = [...new Set(FIN_ACADEMIES.map((v) => v.industry))].map((k) => ({ k, v: toRep(tx.filter((t) => t.industry === k && t.status !== 'Failed' && t.status !== 'Pending').reduce((s, t) => s + t.gross * t.fxUsd, 0), cur) })).sort((x, y) => y.v - x.v);
  const byAcademy = FIN_ACADEMIES.map((v) => { const xs = tx.filter((t) => t.academyId === v.orgId && t.status !== 'Failed' && t.status !== 'Pending'); return { id: v.orgId, n: vName(orgs, v.orgId), g: toRep(xs.reduce((s, t) => s + t.gross * t.fxUsd, 0), cur), c: toRep(xs.reduce((s, t) => s + t.commission * t.fxUsd, 0), cur) }; }).filter((x) => x.g > 0).sort((x, y) => y.g - x.g).slice(0, 6);
  const methods = (['Card', 'Digital wallet', 'Bank transfer', 'Corporate invoice'] as PayMethod[]).map((m) => ({ k: m, v: tx.filter((t) => t.method === m).length }));
  const statuses = (Object.keys(STATUS_COLOR) as TxStatus[]).map((s) => ({ k: s, v: tx.filter((t) => t.status === s).length, color: STATUS_COLOR[s] }));
  if (dataMode === 'error') return <><FinHeader /><LoadError what="financial data" onRetry={() => setRefresh(refresh + 1)} /></>;
  if (dataMode === 'empty') return <><FinHeader /><EmptyState icon="wallet" title="No financial activity yet" body="Sales, refunds and payouts appear here once the marketplace takes its first payment." /></>;
  const activity: (TimelineItem & { sort: string })[] = [
    ...TXNS.filter((t) => t.status === 'Successful').slice(0, 2).map((t) => ({ sort: t.at, id: t.id, at: t.at, actor: t.customer.name, icon: 'check-circle' as IconName, tone: 'success' as const, text: <>purchase · <TxLink id={t.id} /> · {money(t.gross - t.discount + t.tax, t.currency)}</>, detail: productById(t.productId).title })),
    ...TXNS.filter((t) => t.status === 'Failed').slice(0, 1).map((t) => ({ sort: t.at, id: t.id + 'f', at: t.at, actor: t.customer.name, icon: 'x-circle' as IconName, tone: 'error' as const, text: <>payment failed · <TxLink id={t.id} /></>, detail: t.failure })),
    ...refunds.filter((r) => r.status === 'Processed').slice(0, 1).map((r) => ({ sort: `${r.decided}T12:00`, id: r.id, at: `${r.decided}T12:00`, actor: 'Finance team', icon: 'refresh' as IconName, tone: 'neutral' as const, text: <>refund marked processed · {r.id} · {money(r.amount, r.currency)}</>, detail: r.reason })),
    ...payouts.filter((p) => p.status === 'Completed').sort((x, y) => ((payoutDone(x) ?? '') < (payoutDone(y) ?? '') ? 1 : -1)).slice(0, 1).map((p) => ({ sort: `${payoutDone(p)}T15:00`, id: p.id, at: `${payoutDone(p)}T15:00`, actor: 'System', icon: 'banknote' as IconName, tone: 'success' as const, text: <>Academy payout completed · {p.id} · {money(p.payable, p.currency)}</>, detail: vName(orgs, p.academyId) })),
    ...ADJUSTMENTS.slice(-1).map((x) => ({ sort: x.at, id: x.id, at: x.at, actor: x.by, icon: 'percent' as IconName, tone: 'brand' as const, text: <>commission adjustment · {x.id} · {money(x.amount, x.currency, { sign: true })}</>, detail: x.reason })),
    ...payouts.filter((p) => p.status === 'Requested').slice(0, 1).map((p) => ({ sort: p.history[0].at, id: p.id + 'r', at: p.history[0].at, actor: p.history[0].by, icon: 'inbox' as IconName, tone: 'warning' as const, text: <>payout request submitted · {p.id} · {money(p.requested, p.currency)}</>, detail: vName(orgs, p.academyId) })),
  ].sort((x, y) => (x.sort < y.sort ? 1 : -1));
  const doc: ReportDoc = { title: 'Finance summary', period: P.label, filters: [`Reporting currency: ${cur}`], summary: [{ k: 'Gross sales', v: C(a.gross) }, { k: 'Platform revenue', v: C(a.platformRev) }, { k: 'Academy earnings', v: C(a.academyEarn) }, { k: 'Net platform revenue', v: C(a.netPlatform) }],
    head: ['Line', `Amount (${cur})`], rows: [['Gross sales', C(a.gross)], ['Discounts', C(-a.discount)], ['Refunds', C(-a.refunds)], ['Chargebacks', C(-a.chargebacks)], ['Net sales', C(a.net)], ['Academy earnings', C(-a.academyEarn)], ['Platform commission', C(a.commission)], ['Subscription fees', C(a.subs)], ['Processing fees', C(-a.fees)], ['Chargeback fees', C(-a.cbFees)], ['Academy adjustments', C(-a.adj)], ['Net platform revenue', C(a.netPlatform)]] };
  return (
    <>
      <FinHeader actions={<>
        <div className="w-full sm:w-56"><PeriodSelect value={period} onChange={setPeriod} id="fh-period" /></div>
        <div className="w-full sm:w-44"><CurrencySelect id="fh-cur" /></div>
        <Button variant="outline" leftIcon="download" onClick={() => setExp(doc)}>Export report</Button>
        <IconButton icon="refresh" label="Refresh (visual only)" onClick={() => setRefresh(refresh + 1)} />
      </>} period={P.label} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <FinKpi loading={loading} cur={cur} label="Total gross sales" usd={a.gross} prevUsd={b?.gross} icon="cart" onClick={() => goFin('fin-tx')} />
        <FinKpi loading={loading} cur={cur} label="Platform revenue" usd={a.platformRev} prevUsd={b?.platformRev} icon="chart" hint="Commission + subscription fees" onClick={() => goFin('fin-reports', 'revenue')} />
        <FinKpi loading={loading} cur={cur} label="Academy earnings" usd={a.academyEarn} prevUsd={b?.academyEarn} icon="store" onClick={() => goFin('fin-reports', 'academies')} />
        <FinKpi loading={loading} cur={cur} label="Total commission earned" usd={a.commission} prevUsd={b?.commission} icon="percent" onClick={() => goFin('fin-commission')} />
        <FinKpi loading={loading} cur={cur} label="Pending Academy payouts" usd={pendingPay.reduce((s, p) => s + payoutUsd(p), 0)} icon="clock" hint={`${pendingPay.length} payouts in progress · current`} onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'open' } })} />
        <FinKpi loading={loading} cur={cur} label="Completed Academy payouts" usd={done(P)} prevUsd={P.prev ? done(P.prev) : undefined} icon="banknote" onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'Completed' } })} />
        <FinKpi loading={loading} cur={cur} label="Refund amount" usd={a.refunds} prevUsd={b?.refunds} icon="refresh" invert onClick={() => goFin('fin-tx', 'refunds')} />
        <FinKpi loading={loading} cur={cur} label="Net platform revenue" usd={a.netPlatform} prevUsd={b?.netPlatform} icon="wallet" hint="After fees and adjustments" onClick={() => goFin('fin-reports', 'revenue')} />
      </div>
      <p className="mt-2 text-[12px] text-ink-3">{P.prevLabel ? `Changes compare ${P.label.toLowerCase()} ${P.prevLabel}.` : 'No earlier period is available for comparison.'} Every figure is in {cur}. <span className="hidden sm:inline">{cur !== 'USD' && 'Converted from USD at sample rates.'}</span></p>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ChartCard title="Revenue trend" subtitle={`Gross sales and platform commission · ${cur}`} controls={<Tabs variant="pill" value={gran} onChange={(v) => setGran(v as Gran)} tabs={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />}
          legend={[{ name: 'Gross sales', color: SERIES[0] }, { name: 'Platform commission', color: SERIES[1] }]} table={{ head: ['Period', `Gross sales (${cur})`, `Platform commission (${cur})`], rows: tr.map((x) => [x.label, C(x.g), C(x.c)]) }}>
          <LineMultiples labels={tr.map((x) => x.label)} format={fmt} height={110} panels={[{ name: 'Gross sales', color: SERIES[0], values: tr.map((x) => toRep(x.g, cur)) }, { name: 'Platform commission', color: SERIES[1], values: tr.map((x) => toRep(x.c, cur)) }]} />
        </ChartCard>
        <Panel title={`Financial summary · ${P.label}`}>
          <Breakdown cur={cur} lines={[
            { k: 'Gross sales', v: toRep(a.gross, cur), strong: true }, { k: 'Discounts', v: toRep(a.discount, cur), op: '−' }, { k: 'Refunds', v: toRep(a.refunds, cur), op: '−' }, { k: 'Chargebacks', v: toRep(a.chargebacks, cur), op: '−', note: 'Disputes, shown apart from refunds' },
            { k: 'Net sales', v: toRep(a.net, cur), op: '=', strong: true }, { k: 'Academy payable (earnings)', v: toRep(a.academyEarn, cur), op: '−' },
            { k: 'Platform commission', v: toRep(a.commission, cur), op: '=', strong: true }, { k: 'Subscription fees', v: toRep(a.subs, cur), op: '+' }, { k: 'Payment processing fees', v: toRep(a.fees, cur), op: '−' }, { k: 'Chargeback fees', v: toRep(a.cbFees, cur), op: '−' }, { k: 'Academy adjustments', v: toRep(a.adj, cur), op: '−', note: 'Credits net of corrections' },
            { k: 'Net platform revenue', v: toRep(a.netPlatform, cur), op: '=', strong: true }]} />
          <p className="mt-3 text-[12px] text-ink-3">Tax collected ({C(a.tax)}) is held for tax authorities and is not revenue.</p>
        </Panel>
        <ChartCard title="Revenue by industry" subtitle={`Gross sales · ${cur}`} table={{ head: ['Industry', `Gross sales (${cur})`], rows: byInd.map((x) => [x.k, money(x.v, cur)]) }}><HBarList items={byInd} format={(v) => money(v, cur)} /></ChartCard>
        <ChartCard title="Revenue by Academy" subtitle={`Top Academies · ${cur}`} legend={[{ name: 'Gross sales', color: SERIES[0] }, { name: 'Platform commission', color: SERIES[1] }]} table={{ head: ['Academy', `Gross (${cur})`, `Commission (${cur})`], rows: byAcademy.map((x) => [x.n, money(x.g, cur), money(x.c, cur)]) }}>
          <GroupedBars labels={byAcademy.map((x) => short(x.n))} format={(v) => money(v, cur)} series={[{ name: 'Gross sales', color: SERIES[0], values: byAcademy.map((x) => x.g) }, { name: 'Platform commission', color: SERIES[1], values: byAcademy.map((x) => x.c) }]} height={170} />
        </ChartCard>
        <ChartCard title="Payment method distribution" subtitle={`${tx.length} transactions`} table={{ head: ['Method', 'Transactions'], rows: methods.map((x) => [x.k, x.v]) }}><HBarList items={methods} /></ChartCard>
        <ChartCard title="Transaction status" subtitle="Count of transactions in the period" table={{ head: ['Status', 'Transactions'], rows: statuses.map((x) => [x.k, x.v]) }}>
          <HBarList items={statuses.map((s) => ({ ...s, icon: <span className="h-2 w-2 rounded-full" style={{ background: s.color }} /> }))} />
        </ChartCard>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Recent financial activity" actions={<Button size="sm" variant="ghost" onClick={() => goFin('fin-tx')}>All transactions</Button>}><Timeline items={activity} /></Panel>
        <Panel title="About these figures"><div className="space-y-3 text-[13px] text-ink-2"><RateNote /><p className="flex gap-1.5"><Icon name="lock" size={13} className="mt-0.5 shrink-0 text-ink-3" />Each transaction keeps the commission rate and exchange rate that applied when it was paid. Changing a rule never changes past figures.</p><p className="flex gap-1.5"><Icon name="clock" size={13} className="mt-0.5 shrink-0 text-ink-3" />Academy earnings become available for payout {HOLD_DAYS} days after payment.</p></div></Panel>
      </div>
      {exp && <ReportPreview doc={exp} onClose={() => setExp(null)} />}
    </>
  );
}
function FinHeader({ actions, period }: { actions?: React.ReactNode; period?: string }) {
  return <AdminHeader title="Finance Dashboard" meta={<SampleBadge />} description={period ? `Current reporting period: ${period}. Sales, commission, refunds and Academy payouts across the marketplace.` : 'Sales, commission, refunds and Academy payouts across the marketplace.'} actions={actions} />;
}
function TxLink({ id }: { id: string }) {
  const { goFin } = useFinNav();
  return <button onClick={() => goFin('fin-tx', 'tx', { id })} className={cx('font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{id}</button>;
}

/* ================= Screen 2 — Transaction list ================= */
type F = { q: string; status: string; range: string; method: string; academy: string; currency: string };
const EMPTY: F = { q: '', status: '', range: 'all', method: '', academy: '', currency: '' };
type SK = 'at' | 'gross' | 'commission' | 'academyEarn' | 'id';
const RANGES: Record<string, { label: string; from: string; to: string }> = { all: { label: 'Any date', from: '0', to: '9' }, ...Object.fromEntries((Object.keys(PERIODS) as PeriodKey[]).map((k) => [k, PERIODS[k]])) };
function TxTabs({ value }: { value: 'list' | 'refunds' }) {
  const { goFin } = useFinNav();
  const { refunds } = useFin();
  return <ModuleTabs label="Transactions and refunds" value={value} onChange={(v) => goFin('fin-tx', v)} tabs={[{ value: 'list', label: 'All transactions', icon: 'receipt' }, { value: 'refunds', label: 'Refund management', icon: 'refresh', count: refunds.filter((r) => r.status === 'Requested' || r.status === 'Under review' || r.status === 'Approved').length }]} />;
}
const TxHeader = ({ actions }: { actions?: React.ReactNode }) => <AdminHeader title="Transactions" meta={<SampleBadge />} description="Every marketplace payment with its commission snapshot. Amounts are shown in the currency the customer paid." actions={actions} />;
export function TransactionsPage() {
  const { orgs, dataMode } = useAdmin();
  const { goFin, rfilter } = useFinNav();
  const [f, setF] = useState<F>({ ...EMPTY, ...rfilter });
  const [showF, setShowF] = useState(!!rfilter);
  const [sort, setSort] = useState<Sort<SK>>({ k: 'at', d: -1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(15);
  const [retry, setRetry] = useState(0);
  const [exp, setExp] = useState<ReportDoc | null>(null);
  const loading = useLoading(`tx-${retry}`);
  useEffect(() => setPage(1), [f, size]);
  const all = dataMode === 'empty' ? [] : TXNS;
  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase(); const r = RANGES[f.range];
    return all.filter((t) => (!q || `${t.id} ${t.order} ${t.customer.name} ${vName(orgs, t.academyId)}`.toLowerCase().includes(q)) && (!f.status || t.status === f.status) && t.at.slice(0, 10) >= r.from && t.at.slice(0, 10) <= r.to
      && (!f.method || t.method === f.method) && (!f.academy || t.academyId === f.academy) && (!f.currency || t.currency === f.currency)).sort(cmp((t) => (sort.k === 'at' || sort.k === 'id' ? t[sort.k] : t[sort.k] * t.fxUsd), sort.d));
  }, [all, f, sort, orgs]);
  const fc = (['status', 'method', 'academy', 'currency'] as const).filter((k) => f[k]).length + (f.range !== 'all' ? 1 : 0);
  const visible = rows.slice((page - 1) * size, page * size);
  const export_ = () => setExp({ title: 'Transaction report', period: RANGES[f.range].label, filters: [f.status && `Status: ${f.status}`, f.method && `Method: ${f.method}`, f.academy && `Academy: ${vName(orgs, f.academy)}`, f.currency && `Currency: ${f.currency}`, f.q && `Search: “${f.q}”`].filter(Boolean) as string[],
    summary: [{ k: 'Transactions', v: rows.length.toLocaleString() }, ...(['USD', 'EUR', 'GBP'] as Cur[]).map((c) => ({ k: `Gross (${c})`, v: money(rows.filter((t) => t.currency === c).reduce((s, t) => s + t.gross, 0), c) }))],
    head: ['Transaction', 'Date', 'Customer', 'Academy', 'Gross', 'Commission', 'Academy earnings', 'Status'], rows: rows.map((t) => [t.id, dt(t.at), t.customer.name, vName(orgs, t.academyId), money(t.gross, t.currency), money(t.commission, t.currency), money(t.academyEarn, t.currency), t.status]),
    note: 'Totals are kept per currency; no conversion is applied in this report.' });
  return (
    <>
      <TxHeader actions={<Button variant="outline" leftIcon="download" onClick={export_}>Export</Button>} />
      <TxTabs value="list" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search transaction ID, order ID, customer or Academy" className="md:max-w-md md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            {(['Failed', 'Pending', 'Chargeback'] as TxStatus[]).map((s) => <Button key={s} size="sm" variant={f.status === s ? 'secondary' : 'outline'} onClick={() => setF({ ...f, status: f.status === s ? '' : s })}>{s}</Button>)}
            <Button variant={showF ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowF(!showF)} aria-expanded={showF}>Filters{fc > 0 && <Badge tone="brand" className="ms-1">{fc}</Badge>}</Button>
          </div>
        </div>
        {showF && (
          <div className="grid grid-cols-1 gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Field label="Payment status" htmlFor="tf-s"><Select id="tf-s" value={f.status} onChange={(status) => setF({ ...f, status })} options={[{ value: '', label: 'All statuses' }, ...(Object.keys(STATUS_COLOR) as TxStatus[]).map((s) => ({ value: s, label: s }))]} /></Field>
            <Field label="Date range" htmlFor="tf-d"><Select id="tf-d" value={f.range} onChange={(range) => setF({ ...f, range })} options={Object.entries(RANGES).map(([k, r]) => ({ value: k, label: r.label }))} /></Field>
            <Field label="Payment method" htmlFor="tf-m"><Select id="tf-m" value={f.method} onChange={(method) => setF({ ...f, method })} options={[{ value: '', label: 'All methods' }, ...['Card', 'Digital wallet', 'Bank transfer', 'Corporate invoice'].map((m) => ({ value: m, label: m }))]} /></Field>
            <Field label="Academy" htmlFor="tf-v"><Select id="tf-v" value={f.academy} onChange={(academy) => setF({ ...f, academy })} options={[{ value: '', label: 'All Academies' }, ...FIN_ACADEMIES.map((v) => ({ value: v.orgId, label: vName(orgs, v.orgId) }))]} /></Field>
            <Field label="Currency" htmlFor="tf-c"><Select id="tf-c" value={f.currency} onChange={(currency) => setF({ ...f, currency })} options={[{ value: '', label: 'All currencies' }, ...CURS.map((c) => ({ value: c, label: c }))]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!fc} onClick={() => setF({ ...EMPTY, q: f.q })}>Clear filters</Button></div>
          </div>
        )}
        {dataMode === 'error' ? <LoadError what="transactions" onRetry={() => setRetry(retry + 1)} />
          : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="receipt" title="No transactions yet" body="Marketplace payments appear here as soon as a customer buys a product." />
          : !rows.length ? <NoResults q={f.q} filtered={fc > 0} onClear={() => setF(fc ? { ...EMPTY, q: f.q } : { ...f, q: '' })} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1500px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <SortTh k="id" label="Transaction ID" sort={sort} setSort={setSort} /><SortTh label="Order ID" sort={sort} setSort={setSort} /><SortTh label="Customer" sort={sort} setSort={setSort} /><SortTh label="Academy" sort={sort} setSort={setSort} /><SortTh label="Product" sort={sort} setSort={setSort} />
                  <SortTh k="gross" label="Gross amount" sort={sort} setSort={setSort} className="text-end" /><SortTh label="Discount" sort={sort} setSort={setSort} className="text-end" /><SortTh k="commission" label="Platform commission" sort={sort} setSort={setSort} className="text-end" /><SortTh k="academyEarn" label="Academy earnings" sort={sort} setSort={setSort} className="text-end" />
                  <SortTh label="Currency" sort={sort} setSort={setSort} /><SortTh label="Payment method" sort={sort} setSort={setSort} /><SortTh label="Payment status" sort={sort} setSort={setSort} /><SortTh k="at" label="Transaction date" sort={sort} setSort={setSort} /><th className="w-20"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">{visible.map((t) => (
                  <tr key={t.id} className="hover:bg-surface-2">
                    <td className="px-3 py-2.5"><TxLink id={t.id} /></td>
                    <td className="whitespace-nowrap px-3 font-mono text-[12px] text-ink-3">{t.order}</td>
                    <td className="px-3"><span className="block whitespace-nowrap text-[13px] font-medium">{t.customer.name}</span><span className="text-[11px] text-ink-3">{t.customer.type}{t.qty > 1 ? ` · ${t.qty} seats` : ''}</span></td>
                    <td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{vName(orgs, t.academyId)}</td>
                    <td className="max-w-[220px] px-3 text-[13px]"><span className="line-clamp-1" title={productById(t.productId).title}>{productById(t.productId).title}</span></td>
                    <td className="px-3 text-end text-[13px]"><Money v={t.gross} cur={t.currency} /></td>
                    <td className="px-3 text-end text-[13px]">{t.discount ? <Money v={-t.discount} cur={t.currency} /> : <span className="text-ink-3">—</span>}</td>
                    <td className="px-3 text-end text-[13px]">{t.commission ? <Money v={t.commission} cur={t.currency} /> : <span className="text-ink-3">—</span>}</td>
                    <td className="px-3 text-end text-[13px]">{t.academyEarn ? <Money v={t.academyEarn} cur={t.currency} /> : <span className="text-ink-3">—</span>}</td>
                    <td className="px-3 text-[13px]">{t.currency}</td>
                    <td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{t.method}</td>
                    <td className="px-3"><TxBadge s={t.status} /></td>
                    <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{dt(t.at)}</td>
                    <td className="px-2"><Button size="sm" variant="ghost" onClick={() => goFin('fin-tx', 'tx', { id: t.id })}>View</Button></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{visible.map((t) => (
              <li key={t.id}><button onClick={() => goFin('fin-tx', 'tx', { id: t.id })} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}>
                <span className="flex items-center justify-between gap-2"><span className="font-mono text-[12px] text-ink-3">{t.id}</span><TxBadge s={t.status} /></span>
                <span className="mt-0.5 block truncate text-[14px] font-semibold">{productById(t.productId).title}</span>
                <span className="mt-1 flex items-center justify-between text-[13px] text-ink-2"><span className="truncate">{t.customer.name} · {dt(t.at)}</span><Money v={t.gross} cur={t.currency} strong /></span></button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / size))} onPage={setPage} total={rows.length} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      {exp && <ReportPreview doc={exp} onClose={() => setExp(null)} />}
    </>
  );
}

/* ================= refund review dialog (shared by screens 3 and 4) ================= */
type RAct = 'review' | 'approve' | 'reject' | 'process';
export function RefundDialog({ r, act, onClose }: { r: Refund; act: RAct; onClose: () => void }) {
  const { setRefunds, logAudit } = useFin();
  const { toast, orgs } = useAdmin();
  const t = txnById(r.txnId)!;
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const need = act === 'reject' || act === 'process';
  const err = need && note.trim().length < 10 ? (act === 'reject' ? 'Give the reason for rejecting (at least 10 characters)' : 'Enter the provider confirmation reference or note (at least 10 characters)') : '';
  const T = { review: ['Start refund review', 'eye', 'info', 'Start review'], approve: ['Approve refund', 'check-circle', 'success', 'Approve refund'], reject: ['Reject refund request', 'x-circle', 'error', 'Reject request'], process: ['Mark refund as processed', 'refresh', 'brand', 'Mark as processed'] } as const;
  const [title, icon, tone, cta] = T[act];
  const next: RefundStatus = act === 'review' ? 'Under review' : act === 'approve' ? 'Approved' : act === 'reject' ? 'Rejected' : 'Processed';
  const go = async () => {
    if (err) { setTouched(true); return; }
    setBusy(true); await new Promise((x) => setTimeout(x, 700)); setBusy(false);
    setRefunds((rs) => rs.map((x) => (x.id === r.id ? { ...x, status: next, decided: act === 'review' ? x.decided : TODAY, note: note.trim() || x.note, ref: act === 'process' ? `re_••••${r.id.slice(-4)}` : x.ref } : x)));
    logAudit({ action: `${next === 'Under review' ? 'Started review of' : next} refund`, module: 'Finance', target: `${r.id} · ${r.txnId}`, result: 'Success', desc: `Refund of ${money(r.amount, r.currency)} moved to ${next}.`, before: r.status, after: next, reason: note.trim() || undefined });
    toast({ tone: 'success', title: `${r.id}: ${next}`, body: act === 'process' ? 'Recorded as processed in the prototype. No refund was sent to a payment provider.' : PROTO });
    onClose();
  };
  return (
    <Modal open onClose={onClose} icon={icon} tone={tone} title={title} description={`${r.id} · ${r.txnId} · ${vName(orgs, t.academyId)}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={act === 'reject' ? 'destructive' : 'primary'} loading={busy} onClick={go}>{cta}</Button></>}>
      <div className="space-y-4 text-[14px]">
        <DL rows={[['Customer', t.customer.name], ['Product', productById(t.productId).title], ['Amount paid', money(t.gross - t.discount + t.tax, t.currency)], ['Refund requested', <b>{money(r.amount, r.currency)}{r.partial ? ' (partial)' : ''}</b>], ['Reason', r.reason], ['Requested', dt(r.requested)]]} />
        {act === 'approve' && <Alert tone="info" title="Approval is not payment">Approving records the decision. The refund is sent separately and marked processed once the provider confirms it.</Alert>}
        {act === 'process' && <Alert tone="warning" title="Prototype only">In the live product this status is set when the payment provider confirms the refund. Nothing is sent from this prototype.</Alert>}
        {(act === 'approve' || act === 'process') && <p className="text-[13px] text-ink-2">Effect on this sale: net sales fall by {money(r.amount, r.currency)}. Commission is recalculated with the rate stored on the transaction ({t.rateText.split(' · ')[0]}), not today’s rule.</p>}
        <Field label={act === 'reject' ? 'Reason for rejection (sent to customer)' : act === 'process' ? 'Provider reference / note' : 'Note'} htmlFor="rf-note" required={need} optional={!need} error={touched && err ? err : undefined}><Textarea id="rf-note" rows={3} value={note} invalid={touched && !!err} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
function NewRefundDialog({ t, onClose }: { t: Txn; onClose: () => void }) {
  const { setRefunds, refunds, logAudit } = useFin();
  const { toast } = useAdmin();
  const max = round2(t.gross - t.discount - t.refund);
  const [amt, setAmt] = useState(String(max));
  const [reason, setReason] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const v = Number(amt);
  const e = { amt: !(v > 0) ? 'Enter an amount above zero' : v > max ? `Cannot exceed the refundable amount of ${money(max, t.currency)}` : '', reason: !reason ? 'Choose a reason' : '' };
  const save = () => {
    if (e.amt || e.reason) { setTouched(true); return; }
    const id = `RFD-${String(800 + refunds.length).padStart(5, '0')}`;
    setRefunds((rs) => [{ id, txnId: t.id, amount: round2(v), currency: t.currency, reason: reason!, requested: TODAY, status: 'Requested', partial: v < max }, ...rs]);
    logAudit({ action: 'Recorded refund request', module: 'Finance', target: `${id} · ${t.id}`, result: 'Success', desc: `Refund request of ${money(v, t.currency)} recorded for review.`, after: 'Requested', reason: reason! });
    toast({ tone: 'success', title: `Refund request ${id} recorded`, body: PROTO }); onClose();
  };
  return (
    <Modal open onClose={onClose} icon="refresh" tone="brand" title="Record a refund request" description={`${t.id} · ${t.customer.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>Record request</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={`Refund amount (${t.currency})`} htmlFor="nr-amt" required hint={`Refundable: ${money(max, t.currency)}`} error={touched && e.amt ? e.amt : undefined}><TextInput id="nr-amt" type="number" step="0.01" min={0} value={amt} invalid={touched && !!e.amt} onChange={(x) => setAmt(x.target.value)} /></Field>
        <Field label="Reason" htmlFor="nr-r" required error={touched && e.reason ? e.reason : undefined}><Select id="nr-r" value={reason} onChange={setReason} invalid={touched && !!e.reason} placeholder="Choose a reason" options={['Purchased the wrong product', 'Duplicate purchase', 'Technical issue prevented access to the exam', 'Product content did not match the description', 'Corporate seat no longer needed'].map((x) => ({ value: x, label: x }))} /></Field>
        <div className="sm:col-span-2"><Alert tone="info" title="Starts the review workflow">The request goes to Requested and needs review and approval. Nothing is refunded to the customer from here.</Alert></div>
      </div>
    </Modal>
  );
}

/* ================= Screen 3 — Transaction details ================= */
export function TransactionPage() {
  const { refunds, payouts } = useFin();
  const { orgs, users, go } = useAdmin();
  const { goFin, rid, rdialog } = useFinNav();
  const t = rid ? txnById(rid) : undefined;
  const [dlg, setDlg] = useState<{ r: Refund; act: RAct } | 'new' | null>(null);
  const loading = useLoading(`txd-${rid}`);
  const r = t ? refunds.find((x) => x.txnId === t.id) : undefined;
  useEffect(() => { if (rdialog === 'refund' && r) setDlg({ r, act: r.status === 'Requested' ? 'review' : r.status === 'Under review' ? 'approve' : 'process' }); }, []);
  if (!t) return <EmptyState icon="receipt" title="Transaction not found" action={<Button onClick={() => goFin('fin-tx')}>Back to transactions</Button>} />;
  const o = orgById(orgs, t.academyId); const v = finAcademy(t.academyId); const p = productById(t.productId);
  // A refund processed in this session (prototype) is reflected using the stored commission rate.
  const sessionRefund = r?.status === 'Processed' && !t.refund ? r.amount : 0;
  const refund = t.refund + sessionRefund;
  const capturedT = t.status !== 'Pending' && t.status !== 'Failed';
  const net = capturedT ? round2(t.gross - t.discount - refund - t.chargeback) : 0;
  const baseNet = round2(t.gross - t.discount - t.refund - t.chargeback);
  const commission = sessionRefund && baseNet ? round2((t.commission * net) / baseNet) : t.commission;
  const academyEarn = round2(net - commission);
  const settlement = settlementOf(t);
  const payout = payouts.find((x) => x.academyId === t.academyId && x.period === t.month && x.status !== 'Rejected' && !x.replaces && x.status !== 'Failed') ?? payouts.find((x) => x.academyId === t.academyId && x.period === t.month);
  const events = ([
    { id: 'e1', at: t.at, actor: t.customer.name, icon: 'cart', tone: 'neutral', text: `started checkout · ${t.method}`, detail: `Order ${t.order}` },
    t.status === 'Failed' ? { id: 'e2', at: t.at, actor: 'Payment provider', icon: 'x-circle', tone: 'error', text: 'payment failed', detail: t.failure } :
    t.status === 'Pending' ? { id: 'e2', at: t.at, actor: 'Payment provider', icon: 'clock', tone: 'warning', text: 'payment authorised, awaiting capture', detail: 'Bank transfers and invoices can take up to 3 business days.' } :
      { id: 'e2', at: t.at, actor: 'Payment provider', icon: 'check-circle', tone: 'success', text: `payment captured · ${money(t.gross - t.discount + t.tax, t.currency)}`, detail: `Reference ${t.ref}` },
    ...(capturedT ? [{ id: 'e3', at: t.at, actor: 'System', icon: 'percent' as IconName, tone: 'brand' as const, text: `commission snapshot stored · ${t.rateText.split(' · ')[0]}`, detail: t.rateText.split(' · ').slice(1).join(' · ') }] : []),
    ...(r ? [{ id: 'e4', at: `${r.requested}T10:00`, actor: t.customer.name, icon: 'refresh' as IconName, tone: 'warning' as const, text: `refund requested · ${money(r.amount, r.currency)}`, detail: r.reason }] : []),
    ...(r && r.decided && r.status !== 'Under review' && r.status !== 'Requested' ? [{ id: 'e5', at: `${r.decided}T12:00`, actor: 'Finance team', icon: (r.status === 'Rejected' ? 'x-circle' : 'check') as IconName, tone: (r.status === 'Rejected' ? 'error' : 'success') as 'error' | 'success', text: `refund ${r.status.toLowerCase()}`, detail: r.note ?? (r.ref ? `Refund reference ${r.ref}` : undefined) }] : []),
    ...(t.status === 'Chargeback' ? [{ id: 'e6', at: `${addDays(t.at, 18)}T09:00`, actor: 'Card issuer', icon: 'alert' as IconName, tone: 'error' as const, text: `chargeback received · ${money(t.chargeback, t.currency)}`, detail: `Dispute fee ${money(t.cbFee, t.currency)} charged to the platform.` }] : []),
    ...(settlement === 'Settled' || settlement === 'Refunded' ? [{ id: 'e7', at: `${addDays(t.at, HOLD_DAYS)}T00:00`, actor: 'System', icon: 'wallet' as IconName, tone: 'success' as const, text: 'Academy earnings settled to Academy balance', detail: `${money(t.settleEarn, v.settle)} at snapshot rate ${t.fxSettle}` }] : []),
    ...(payout && payout.status === 'Completed' ? [{ id: 'e8', at: `${payoutDone(payout)}T15:00`, actor: 'System', icon: 'banknote' as IconName, tone: 'success' as const, text: `included in payout ${payout.id}`, detail: 'Payout completed (simulated)' }] : []),
  ] as TimelineItem[]).sort((a, b) => (a.at < b.at ? 1 : -1));
  const contact = users.find((u) => u.id === o?.contactId);
  return (
    <>
      <AdminHeader back={{ label: 'Transactions', onClick: () => goFin('fin-tx') }} title={t.id} meta={<><TxBadge s={t.status} /><SampleBadge /></>}
        description={<span className="flex flex-wrap gap-x-3"><span>Order {t.order}</span><span>{dt(t.at)}</span><span>{t.currency}</span></span>}
        actions={<>{t.status === 'Successful' && !r && <Button variant="outline" leftIcon="refresh" onClick={() => setDlg('new')}>Record refund request</Button>}
          {r && r.status !== 'Processed' && r.status !== 'Rejected' && <Button leftIcon="eye" onClick={() => setDlg({ r, act: r.status === 'Requested' ? 'review' : r.status === 'Under review' ? 'approve' : 'process' })}>Review refund</Button>}</>} />
      {t.status === 'Failed' && <div className="mb-4"><Alert tone="error" title="Payment failed">{t.failure}. No money was captured, so no commission or Academy earnings were recorded.</Alert></div>}
      {t.status === 'Pending' && <div className="mb-4"><Alert tone="warning" title="Payment pending">The payment is authorised but not captured. Commission and Academy earnings are recorded once it is captured.</Alert></div>}
      {t.status === 'Chargeback' && <div className="mb-4"><Alert tone="error" title="Chargeback (dispute)">The customer’s card issuer reversed this payment. Chargebacks are recorded separately from refunds and are excluded from Academy payouts.</Alert></div>}
      {sessionRefund > 0 && <div className="mb-4"><Alert tone="info" title="Refund recorded in this session">Figures below include the refund marked processed in this prototype session, using the stored commission rate.</Alert></div>}
      {loading ? <TableSkeleton rows={6} /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-5">
            <Panel title="Transaction information"><DL rows={[['Transaction ID', <span className="font-mono text-[13px]">{t.id}</span>], ['Order ID', <span className="font-mono text-[13px]">{t.order}</span>], ['Payment reference', <span className="font-mono text-[13px]">{t.ref}</span>], ['Transaction date', dt(t.at)], ['Payment method', t.method], ['Payment status', <TxBadge s={t.status} />], ['Settlement', settlement === 'In hold period' ? `In ${HOLD_DAYS}-day hold period` : settlement], ['Currency', `${t.currency} · snapshot rate 1 ${t.currency} = ${t.fxUsd} USD`]]} /></Panel>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Panel title="Customer"><DL cols={1} rows={[['Name', t.customer.name], ['Email', t.customer.email], ['Customer type', t.customer.type], ['Billing', t.customer.billing]]} /></Panel>
              <Panel title="Academy"><div className="mb-3 flex items-center gap-3">{o && <OrgLogo o={o} size={36} />}<div><button onClick={() => go({ name: 'org', id: t.academyId })} className={cx('text-[14px] font-semibold text-brand-dark hover:underline cursor-pointer', focusRing)}>{o?.name}</button><p className="text-[12px] text-ink-3">{t.academyId} · {o?.country}</p></div></div>
                <DL cols={1} rows={[['Academy contact', contact ? `${contact.first} ${contact.last}` : v.contact.name], ['Contact email', v.contact.email], ['Settlement currency', v.settle]]} />
                <Button size="sm" variant="ghost" className="mt-2" onClick={() => goFin('fin-payouts', 'account', { id: t.academyId })}>Academy financial account</Button></Panel>
            </div>
            <Panel title="Product"><DL rows={[['Product name', p.title], ['Product type', p.type], ['Quantity', String(t.qty)], ['Unit price', money(t.unit, t.currency)], ['Coupon', t.coupon ?? 'None']]} /></Panel>
            <Panel title="Payment history"><Timeline items={events} /></Panel>
          </div>
          <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
            <Panel title={`Financial breakdown · ${t.currency}`}>
              <Breakdown cur={t.currency} lines={[
                { k: 'Gross amount', v: t.gross, strong: true, note: `${t.qty} × ${money(t.unit, t.currency)}` }, { k: 'Discount', v: t.discount, op: '−', note: t.coupon }, { k: 'Refund amount', v: refund, op: '−' }, ...(t.chargeback ? [{ k: 'Chargeback', v: t.chargeback, op: '−' as const }] : []),
                { k: 'Net sales', v: net, op: '=', strong: true }, { k: 'Platform commission', v: commission, op: '−', note: capturedT ? `Snapshot: ${t.rateText}` : 'Not recorded — payment not captured' },
                { k: 'Academy earnings', v: academyEarn, op: '=', strong: true, note: `${money(round2(academyEarn * t.fxSettle), v.settle)} in settlement currency` },
              ]} />
              <div className="mt-4 border-t border-line pt-3"><p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Platform side</p>
                <Breakdown cur={t.currency} lines={[{ k: 'Platform commission', v: commission }, { k: 'Payment processing fee', v: t.fee, op: '−', note: 'Paid by the platform · 2.9% + fixed fee' }, ...(t.cbFee ? [{ k: 'Chargeback fee', v: t.cbFee, op: '−' as const }] : []), { k: 'Net platform revenue', v: round2(commission - t.fee - t.cbFee), op: '=', strong: true }]} /></div>
              <div className="mt-4 rounded-control bg-surface-2 p-3 text-[12px] text-ink-2"><p><b className="font-semibold">Tax, where applicable:</b> {t.tax ? `${money(t.tax, t.currency)} VAT (20%) collected and held for the tax authority. Not revenue.` : 'No tax collected on this sale.'}</p><p className="mt-1"><b className="font-semibold">Customer paid:</b> {capturedT ? money(t.gross - t.discount + t.tax, t.currency) : '—'}</p></div>
              <p className="mt-3 flex items-start gap-1.5 text-[12px] text-ink-3"><Icon name="lock" size={13} className="mt-0.5 shrink-0" />Commission snapshot is fixed at payment time. Later rule changes do not alter this transaction.</p>
            </Panel>
            <Panel title="Refund information">{r ? <>
              <DL cols={1} rows={[['Refund status', <RefundBadge s={r.status} />], ['Refund amount', money(r.amount, r.currency) + (r.partial ? ' (partial)' : '')], ['Refund reason', r.reason], ['Refund reference', r.ref ?? (r.status === 'Processed' ? '—' : 'Not yet issued')], ['Refund date', r.status === 'Processed' && r.decided ? dt(r.decided) : 'Not processed'], ['Requested', dt(r.requested)]]} />
              {r.note && <p className="mt-2 text-[13px] text-ink-2">Note: {r.note}</p>}
              {r.status !== 'Processed' && r.status !== 'Rejected' && <Button className="mt-3 w-full" leftIcon="eye" onClick={() => setDlg({ r, act: r.status === 'Requested' ? 'review' : r.status === 'Under review' ? 'approve' : 'process' })}>Review refund</Button>}
            </> : <EmptyState compact icon="refresh" title="No refund" body={t.status === 'Successful' ? 'No refund has been requested for this transaction.' : 'Refunds apply only to captured payments.'} />}</Panel>
          </aside>
        </div>
      )}
      {dlg === 'new' && <NewRefundDialog t={t} onClose={() => setDlg(null)} />}
      {dlg && dlg !== 'new' && <RefundDialog r={dlg.r} act={dlg.act} onClose={() => setDlg(null)} />}
    </>
  );
}

/* ================= Screen 4 — Refund management ================= */
export function RefundsPage() {
  const { refunds } = useFin();
  const { orgs, dataMode } = useAdmin();
  const { goFin, rfilter } = useFinNav();
  const [status, setStatus] = useState(rfilter?.status ?? '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Refund | null>(null);
  const [dlg, setDlg] = useState<RAct | null>(null);
  const loading = useLoading('refunds');
  useEffect(() => setPage(1), [status, q]);
  const all = dataMode === 'empty' ? [] : refunds;
  const rows = all.filter((r) => { const t = txnById(r.txnId)!; return (!status || r.status === status) && (!q.trim() || `${r.id} ${r.txnId} ${t.customer.name} ${vName(orgs, t.academyId)}`.toLowerCase().includes(q.trim().toLowerCase())); });
  const cur = open && refunds.find((x) => x.id === open.id);
  const counts = (s: RefundStatus) => all.filter((r) => r.status === s).length;
  return (
    <>
      <TxHeader /><TxTabs value="refunds" />
      <div className="mb-4"><Alert tone="info" title="Refunds are reviewed here, not sent from here">Approving a refund records the decision. In this prototype no refund reaches a payment provider; “Processed” is a simulated status.</Alert></div>
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search refund, transaction, customer or Academy" className="lg:max-w-sm lg:flex-1" />
          <div className="flex flex-wrap gap-1.5 lg:ms-auto" role="group" aria-label="Refund status">{(['', 'Requested', 'Under review', 'Approved', 'Rejected', 'Processed'] as const).map((s) => <Button key={s || 'all'} size="sm" variant={status === s ? 'secondary' : 'ghost'} onClick={() => setStatus(s)}>{s || 'All'}{s && <span className="ms-1 text-ink-3">{counts(s)}</span>}</Button>)}</div>
        </div>
        {dataMode === 'error' ? <LoadError what="refunds" onRetry={() => goFin('fin-tx', 'refunds')} /> : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="refresh" title="No refund requests" body="Refund requests from customers appear here for review." />
          : !rows.length ? <NoResults q={q} filtered={!!status} onClear={() => { setQ(''); setStatus(''); }} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1100px]">
                <thead className="border-b border-line bg-surface-2"><tr>{['Refund ID', 'Transaction ID', 'Customer', 'Academy', 'Refund amount', 'Refund reason', 'Request date', 'Refund status', ''].map((h, i) => <th key={i} scope="col" className={cx('whitespace-nowrap px-3 py-2.5 text-[12px] font-semibold text-ink-3', h === 'Refund amount' ? 'text-end' : 'text-start')}>{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{rows.slice((page - 1) * 12, page * 12).map((r) => { const t = txnById(r.txnId)!; return (
                  <tr key={r.id} className="hover:bg-surface-2">
                    <td className="px-3 py-2.5"><button onClick={() => setOpen(r)} className={cx('font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{r.id}</button></td>
                    <td className="px-3"><TxLink id={r.txnId} /></td>
                    <td className="whitespace-nowrap px-3 text-[13px]">{t.customer.name}</td>
                    <td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{vName(orgs, t.academyId)}</td>
                    <td className="px-3 text-end text-[13px]"><Money v={r.amount} cur={r.currency} />{r.partial && <span className="block text-[11px] text-ink-3">Partial</span>}</td>
                    <td className="max-w-[240px] px-3 text-[13px] text-ink-2"><span className="line-clamp-1">{r.reason}</span></td>
                    <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{dt(r.requested)}</td>
                    <td className="px-3"><RefundBadge s={r.status} /></td>
                    <td className="px-2"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setOpen(r)}>Details</Button>
                      <Menu items={[{ label: 'Start review', icon: 'eye', disabled: r.status !== 'Requested', onSelect: () => { setOpen(r); setDlg('review'); } }, { label: 'Approve', icon: 'check-circle', disabled: r.status !== 'Under review' && r.status !== 'Requested', onSelect: () => { setOpen(r); setDlg('approve'); } }, { label: 'Reject', icon: 'x-circle', danger: true, disabled: r.status === 'Processed' || r.status === 'Rejected', onSelect: () => { setOpen(r); setDlg('reject'); } }, { label: '', divider: true }, { label: 'Mark processed (simulated)', icon: 'refresh', disabled: r.status !== 'Approved', onSelect: () => { setOpen(r); setDlg('process'); } }]}
                        trigger={({ toggle, open: o }) => <button onClick={toggle} aria-expanded={o} aria-label={`Actions for ${r.id}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></div></td>
                  </tr>); })}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{rows.slice((page - 1) * 12, page * 12).map((r) => (
              <li key={r.id}><button onClick={() => setOpen(r)} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}><span className="flex items-center justify-between gap-2"><span className="font-mono text-[12px] text-ink-3">{r.id}</span><RefundBadge s={r.status} /></span><span className="mt-1 flex items-center justify-between text-[14px]"><span className="truncate">{txnById(r.txnId)!.customer.name}</span><Money v={r.amount} cur={r.currency} strong /></span><span className="block truncate text-[12px] text-ink-3">{r.reason}</span></button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 12))} onPage={setPage} total={rows.length} pageSize={12} /></div>
          </>}
      </section>
      <Drawer open={!!cur && !dlg} onClose={() => setOpen(null)} title={cur ? `Refund ${cur.id}` : ''} description={cur ? `${cur.txnId}` : undefined}
        footer={cur && cur.status !== 'Processed' && cur.status !== 'Rejected' ? <>
          <Button variant="outline" onClick={() => setDlg('reject')}>Reject</Button>
          {cur.status === 'Requested' && <Button variant="outline" onClick={() => setDlg('review')}>Start review</Button>}
          {(cur.status === 'Requested' || cur.status === 'Under review') && <Button onClick={() => setDlg('approve')}>Approve</Button>}
          {cur.status === 'Approved' && <Button onClick={() => setDlg('process')}>Mark processed</Button>}</> : undefined}>
        {cur && (() => { const t = txnById(cur.txnId)!; return <div className="space-y-4">
          <DL cols={1} rows={[['Status', <RefundBadge s={cur.status} />], ['Refund amount', money(cur.amount, cur.currency) + (cur.partial ? ' (partial)' : '')], ['Reason', cur.reason], ['Requested', dt(cur.requested)], ['Decision date', cur.decided ? dt(cur.decided) : '—'], ['Refund reference', cur.ref ?? '—'], ['Customer', `${t.customer.name} · ${t.customer.type}`], ['Academy', vName(orgs, t.academyId)], ['Product', productById(t.productId).title], ['Customer paid', money(t.gross - t.discount + t.tax, t.currency)]]} />
          {cur.note && <Alert tone={cur.status === 'Rejected' ? 'error' : 'info'} title="Decision note">{cur.note}</Alert>}
          <Button variant="outline" leftIcon="receipt" onClick={() => goFin('fin-tx', 'tx', { id: t.id })}>Open transaction</Button>
        </div>; })()}
      </Drawer>
      {cur && dlg && <RefundDialog r={cur} act={dlg} onClose={() => { setDlg(null); }} />}
    </>
  );
}
