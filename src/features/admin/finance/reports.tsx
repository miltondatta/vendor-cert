/* VCS · M6 · Module E — Financial reports (screens 15–20). Every report reads the same ledger as the dashboard. */
import { useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, EmptyState, Field, Select, Tabs, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, TableSkeleton, orgById, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { ModuleTabs } from '@/features/admin/operations/kit';
import { CURS, FIN_ACADEMIES, MONTHS, TXNS, isCaptured, monthLabel, money, productById, round2, academyLedger, type Cur } from '@/data/domain/platformFinance';
import { CurrencySelect, Money, PERIODS, PeriodSelect, RateNote, ReportPreview, SampleBadge, agg, payoutDone, toRep, useFin, useFinNav, type PeriodKey, type ReportDoc } from '@/features/admin/finance/kit';

type View = 'home' | 'revenue' | 'academies' | 'commission' | 'payouts';
function RepTabs({ value }: { value: View }) {
  const { goFin } = useFinNav();
  return <ModuleTabs label="Financial reports" value={value} onChange={(v) => goFin('fin-reports', v)} tabs={[{ value: 'home', label: 'Report center', icon: 'file' }, { value: 'revenue', label: 'Revenue', icon: 'chart' }, { value: 'academies', label: 'Academy earnings', icon: 'store' }, { value: 'commission', label: 'Commission', icon: 'percent' }, { value: 'payouts', label: 'Payouts', icon: 'banknote' }]} />;
}
const Header = ({ actions }: { actions?: React.ReactNode }) => <AdminHeader title="Financial Reports" meta={<SampleBadge />} description="Generate, preview and export finance reports. Exports are simulated in this prototype." actions={actions} />;
const dd = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
function Shell({ view, children, actions }: { view: View; children: React.ReactNode; actions?: React.ReactNode }) {
  const { dataMode } = useAdmin();
  const { goFin } = useFinNav();
  const loading = useLoading(`rep-${view}`);
  return <><Header actions={actions} /><RepTabs value={view} />{dataMode === 'error' ? <LoadError what="the report" onRetry={() => goFin('fin-reports', view)} /> : dataMode === 'empty' ? <EmptyState icon="file" title="Nothing to report yet" body="Reports fill in once the marketplace records payments." /> : loading ? <TableSkeleton rows={6} /> : children}</>;
}
function Table({ head, rows, foot, minW = 760, numFrom = 1 }: { head: string[]; rows: React.ReactNode[][]; foot?: React.ReactNode[]; minW?: number; numFrom?: number }) {
  return (
    <div className="relative overflow-x-auto"><table className="w-full min-w-[var(--table-min)] text-[13px]" style={{ '--table-min': `${minW}px` } as React.CSSProperties}>
      <thead className="border-b border-line bg-surface-2"><tr>{head.map((h, i) => <th key={h} scope="col" className={cx('whitespace-nowrap px-2 py-2.5 font-semibold text-ink-3', i >= numFrom ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{rows.map((r, ri) => <tr key={ri} className="hover:bg-surface-2">{r.map((c, i) => <td key={i} className={cx('whitespace-nowrap px-2 py-2 tabular', i >= numFrom ? 'text-end' : 'text-start')}>{c}</td>)}</tr>)}</tbody>
      {foot && <tfoot className="border-t-2 border-line-strong bg-surface-2 font-semibold"><tr>{foot.map((c, i) => <td key={i} className={cx('whitespace-nowrap px-2 py-2 tabular', i >= numFrom ? 'text-end' : 'text-start')}>{c}</td>)}</tr></tfoot>}
    </table></div>
  );
}

/* ================= Screen 15 — report center ================= */
const REPORTS: { k: string; title: string; icon: IconName; desc: string; view?: View }[] = [
  { k: 'revenue', title: 'Revenue report', icon: 'chart', desc: 'Gross sales through to net platform revenue, with discounts, refunds, taxes and fees.', view: 'revenue' },
  { k: 'commission', title: 'Commission report', icon: 'percent', desc: 'Commission earned by Academy, industry, product, period and rule.', view: 'commission' },
  { k: 'academies', title: 'Academy earnings report', icon: 'store', desc: 'Earnings, settlement and outstanding balance for each Academy.', view: 'academies' },
  { k: 'payouts', title: 'Payout report', icon: 'banknote', desc: 'Requested, approved and completed payout amounts by status.', view: 'payouts' },
  { k: 'transactions', title: 'Transaction report', icon: 'receipt', desc: 'Every payment with its commission snapshot and status.' },
  { k: 'refunds', title: 'Refund report', icon: 'refresh', desc: 'Refund requests, decisions and processed amounts.' },
  { k: 'failures', title: 'Payment failure report', icon: 'x-circle', desc: 'Failed payments by reason and method, to spot checkout problems.' },
  { k: 'tax', title: 'Tax summary report', icon: 'scale', desc: 'Tax collected by currency and country. Tax is not platform revenue.' },
];
export function ReportsHome() {
  const { refunds } = useFin();
  const { orgs } = useAdmin();
  const { goFin } = useFinNav();
  const [per, setPer] = useState<Record<string, PeriodKey>>({});
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const build = (k: string, p: PeriodKey): ReportDoc => {
    const P = PERIODS[p]; const tx = TXNS.filter((t) => t.at.slice(0, 10) >= P.from && t.at.slice(0, 10) <= P.to);
    const name = (id: string) => orgById(orgs, id)?.name ?? id;
    if (k === 'transactions') return { title: 'Transaction report', period: P.label, filters: [], summary: [{ k: 'Transactions', v: String(tx.length) }, ...CURS.map((c) => ({ k: `Gross (${c})`, v: money(tx.filter((t) => t.currency === c && isCaptured(t)).reduce((s, t) => s + t.gross, 0), c) }))], head: ['Transaction', 'Date', 'Academy', 'Gross', 'Commission', 'Status'], rows: tx.map((t) => [t.id, dd(t.at), name(t.academyId), money(t.gross, t.currency), money(t.commission, t.currency), t.status]), note: 'Totals are kept per currency.' };
    if (k === 'refunds') { const rs = refunds.filter((r) => r.requested >= P.from && r.requested <= P.to); return { title: 'Refund report', period: P.label, filters: [], summary: [{ k: 'Requests', v: String(rs.length) }, { k: 'Processed', v: String(rs.filter((r) => r.status === 'Processed').length) }, { k: 'Rejected', v: String(rs.filter((r) => r.status === 'Rejected').length) }, { k: 'Open', v: String(rs.filter((r) => ['Requested', 'Under review', 'Approved'].includes(r.status)).length) }], head: ['Refund', 'Transaction', 'Amount', 'Reason', 'Status', 'Requested'], rows: rs.map((r) => [r.id, r.txnId, money(r.amount, r.currency), r.reason, r.status, dd(r.requested)]), note: 'Chargebacks are reported separately in the transaction report.' }; }
    if (k === 'failures') { const fs = tx.filter((t) => t.status === 'Failed'); const by = [...new Set(fs.map((t) => t.failure!))].map((f) => [f, fs.filter((t) => t.failure === f).length] as [string, number]); return { title: 'Payment failure report', period: P.label, filters: [], summary: [{ k: 'Failed payments', v: String(fs.length) }, { k: 'Failure rate', v: `${tx.length ? ((fs.length / tx.length) * 100).toFixed(1) : '0'}%` }, ...by.slice(0, 2).map(([f, n]) => ({ k: f, v: String(n) }))], head: ['Transaction', 'Date', 'Method', 'Reason', 'Amount'], rows: fs.map((t) => [t.id, dd(t.at), t.method, t.failure!, money(t.gross - t.discount + t.tax, t.currency)]) }; }
    const tc = CURS.map((c) => ({ c, tax: round2(tx.filter((t) => t.currency === c && isCaptured(t)).reduce((s, t) => s + t.tax, 0)) }));
    return { title: 'Tax summary report', period: P.label, filters: [], summary: tc.map((x) => ({ k: `Tax collected (${x.c})`, v: money(x.tax, x.c) })).concat([{ k: 'Taxable sales', v: String(tx.filter((t) => t.tax > 0).length) }]),
      head: ['Country', 'Currency', 'Taxable sales', 'Tax rate', 'Tax collected'], rows: [...new Set(tx.filter((t) => t.tax > 0).map((t) => `${t.customer.country}|${t.currency}`))].map((key) => { const [country, c] = key.split('|'); const xs = tx.filter((t) => t.customer.country === country && t.currency === c && t.tax > 0 && isCaptured(t)); return [country, c, money(xs.reduce((s, t) => s + t.gross - t.discount, 0), c), '20% VAT (sample)', money(xs.reduce((s, t) => s + t.tax, 0), c)]; }),
      note: 'Tax is collected on behalf of tax authorities and is not platform revenue. Sample rates only; not tax advice.' };
  };
  return (
    <>
      <Header /><RepTabs value="home" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {REPORTS.map((r) => { const p = per[r.k] ?? 'month'; return (
          <article key={r.k} className="flex flex-col rounded-card border border-line bg-surface p-5 shadow-card">
            <span className="flex h-10 w-10 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={r.icon} size={20} /></span>
            <h2 className="mt-3 text-[16px] font-semibold">{r.title}</h2>
            <p className="mt-1 text-[13px] text-ink-2">{r.desc}</p>
            <Field label="Date filter" htmlFor={`rc-${r.k}`} className="mt-4"><PeriodSelect id={`rc-${r.k}`} value={p} onChange={(v) => setPer({ ...per, [r.k]: v })} /></Field>
            <p className="mt-3 text-[12px] text-ink-3">Export formats</p>
            <div className="mt-1 flex gap-1.5">{['CSV', 'Excel', 'PDF'].map((f) => <Badge key={f} tone="neutral">{f}</Badge>)}</div>
            <div className="mt-auto pt-4"><Button className="w-full" leftIcon={r.view ? 'chart' : 'file'} onClick={() => (r.view ? goFin('fin-reports', r.view, { filter: { period: p } }) : setDoc(build(r.k, p)))}>Generate report</Button></div>
          </article>); })}
      </div>
      {doc && <ReportPreview doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

/* ================= Screen 16 — revenue report ================= */
export function RevenueReport() {
  const { cur } = useFin();
  const { rfilter, rdialog } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey>((rfilter?.period as PeriodKey) ?? 'ytd');
  const [trend, setTrend] = useState<'monthly' | 'yearly'>('monthly');
  const P = PERIODS[period];
  const a = useMemo(() => agg(TXNS, P.from, P.to), [period]);
  const year = P.from.slice(0, 4);
  const months = MONTHS.filter((m) => m.startsWith(year) && `${m}-01` <= P.to);
  const rows = trend === 'monthly' ? months.map((m) => ({ k: `${monthLabel(m).slice(0, 3)} ${year}`, a: agg(TXNS, `${m}-01`, `${m}-31`) })) : ['2025', '2026'].map((y) => ({ k: y === '2026' ? '2026 (to 18 Dec)' : y, a: agg(TXNS, `${y}-01-01`, `${y}-12-31`) }));
  const R = (v: number) => toRep(v, cur);
  const head = ['Period', 'Gross sales', 'Discounts', 'Refunds', 'Taxes', 'Platform commission', 'Processing fees', 'Net platform revenue'];
  const line = (x: (typeof rows)[number]['a']) => [x.gross, -x.discount, -x.refunds - x.chargebacks, x.tax, x.commission, -x.fees - x.cbFees, x.netPlatform].map(R);
  const docFor = (): ReportDoc => ({ title: 'Revenue report', period: P.label, filters: [`Reporting currency: ${cur}`, `Trend: ${trend}`], summary: [{ k: 'Gross sales', v: money(R(a.gross), cur) }, { k: 'Platform commission', v: money(R(a.commission), cur) }, { k: 'Processing fees', v: money(-R(a.fees), cur) }, { k: 'Net platform revenue', v: money(R(a.netPlatform), cur) }], head, rows: rows.map((r) => [r.k, ...line(r.a).map((v) => money(v, cur))]) });
  const [doc, setDoc] = useState<ReportDoc | null>(rdialog === 'preview' ? docFor() : null);
  const cards: [string, number, string?][] = [['Gross sales', a.gross], ['Discounts', -a.discount], ['Refunds', -a.refunds, `Chargebacks ${money(-R(a.chargebacks), cur)} reported separately`], ['Taxes collected', a.tax, 'Held for authorities — not revenue'], ['Platform commission', a.commission], ['Processing fees', -(a.fees + a.cbFees), 'Incl. chargeback fees'], ['Net platform revenue', a.netPlatform, `Incl. ${money(R(a.subs), cur)} subscription fees, after adjustments`]];
  return (
    <Shell view="revenue" actions={<><div className="w-full sm:w-56"><PeriodSelect id="rr-p" value={period} onChange={setPeriod} /></div><div className="w-full sm:w-44"><CurrencySelect id="rr-c" /></div><Button leftIcon="download" onClick={() => setDoc(docFor())}>Preview & export</Button></>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 2xl:grid-cols-7">{cards.map(([k, v, hint]) => <div key={k} className={cx('rounded-card border bg-surface p-4 shadow-card', k === 'Net platform revenue' ? 'border-brand/40 bg-brand-50/50' : 'border-line')}><p className="text-[13px] text-ink-2">{k}</p><p className="mt-1 text-[18px] font-semibold"><Money v={R(v)} cur={cur} /></p>{hint && <p className="text-[11px] text-ink-3">{hint}</p>}</div>)}</div>
      <div className="mt-5"><ChartCard title={trend === 'monthly' ? `Monthly trend · ${year}` : 'Yearly trend'} subtitle={`Gross sales and net platform revenue · ${cur}`} controls={<Tabs variant="pill" value={trend} onChange={(v) => setTrend(v as 'monthly' | 'yearly')} tabs={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />} legend={[{ name: 'Gross sales', color: SERIES[0] }, { name: 'Net platform revenue', color: SERIES[1] }]} table={{ head: ['Period', `Gross (${cur})`, `Net platform revenue (${cur})`], rows: rows.map((r) => [r.k, money(R(r.a.gross), cur), money(R(r.a.netPlatform), cur)]) }}>
        {trend === 'monthly' && rows.length > 1 ? <LineMultiples labels={rows.map((r) => r.k.slice(0, 3))} format={(v) => money(v, cur, { compact: true })} height={110} panels={[{ name: 'Gross sales', color: SERIES[0], values: rows.map((r) => R(r.a.gross)) }, { name: 'Net platform revenue', color: SERIES[1], values: rows.map((r) => R(r.a.netPlatform)) }]} />
          : <GroupedBars labels={rows.map((r) => r.k.slice(0, 4))} format={(v) => money(v, cur)} series={[{ name: 'Gross sales', color: SERIES[0], values: rows.map((r) => R(r.a.gross)) }, { name: 'Net platform revenue', color: SERIES[1], values: rows.map((r) => R(r.a.netPlatform)) }]} height={180} />}
      </ChartCard></div>
      <section className="mt-5 rounded-card border border-line bg-surface shadow-card"><header className="border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">Revenue detail · {cur}</h2></header>
        <Table head={head} minW={980} rows={rows.map((r) => [r.k, ...line(r.a).map((v, i) => <Money key={i} v={v} cur={cur} strong={i === 6} />)])} foot={trend === 'monthly' ? ['Total', ...line(rows.reduce((s, r) => { (Object.keys(s) as (keyof typeof s)[]).forEach((k) => { (s[k] as number) += r.a[k] as number; }); return s; }, { ...agg([], '1', '0') })).map((v, i) => <Money key={i} v={round2(v)} cur={cur} />)] : undefined} />
        <div className="border-t border-line px-5 py-3"><RateNote /></div></section>
      {doc && <ReportPreview doc={doc} onClose={() => setDoc(null)} />}
    </Shell>
  );
}

/* ================= Screen 17 — Academy earnings report ================= */
export function AcademyEarningsReport() {
  const { payouts } = useFin();
  const { orgs } = useAdmin();
  const { rfilter } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey>((rfilter?.period as PeriodKey) ?? 'ytd');
  const [industry, setIndustry] = useState('');
  const [academy, setAcademy] = useState('');
  const [country, setCountry] = useState('');
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const P = PERIODS[period];
  const name = (id: string) => orgById(orgs, id)?.name ?? id;
  const vs = FIN_ACADEMIES.filter((v) => (!industry || v.industry === industry) && (!academy || v.orgId === academy) && (!country || orgById(orgs, v.orgId)?.country === country));
  const rows = vs.map((v) => { const l = academyLedger(v.orgId, payouts, P.from, P.to); const paid = round2(payouts.filter((p) => p.academyId === v.orgId && p.status === 'Completed' && (payoutDone(p) ?? '') >= P.from && (payoutDone(p) ?? '') <= P.to).reduce((s, p) => s + p.payable, 0)); const all = academyLedger(v.orgId, payouts);
    return { v, l, paid, outstanding: round2(all.available + all.inFlight + all.hold) }; });
  const head = ['Academy', 'Currency', 'Gross sales', 'Refunds', 'Commission', 'Net earnings', 'Pending settlement', 'Paid amount', 'Outstanding balance'];
  const exportIt = () => setDoc({ title: 'Academy earnings report', period: P.label, filters: [industry && `Industry: ${industry}`, academy && `Academy: ${name(academy)}`, country && `Country: ${country}`].filter(Boolean) as string[], summary: CURS.map((c) => ({ k: `Net earnings (${c})`, v: money(rows.filter((r) => r.l.currency === c).reduce((s, r) => s + r.l.earnings, 0), c) })).concat([{ k: 'Academies', v: String(rows.length) }]), head, rows: rows.map((r) => [name(r.v.orgId), r.l.currency, ...[r.l.sales, -r.l.refunds - r.l.chargebacks, -r.l.commission, r.l.earnings, r.l.hold, r.paid, r.outstanding].map((x) => money(x, r.l.currency))]), note: 'Each Academy is reported in its settlement currency; totals are kept per currency.' });
  return (
    <Shell view="academies" actions={<Button leftIcon="download" onClick={exportIt}>Preview & export</Button>}>
      <div className="mb-4 grid grid-cols-1 gap-3 rounded-card border border-line bg-surface p-3 shadow-card sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Date" htmlFor="ve-p"><PeriodSelect id="ve-p" value={period} onChange={setPeriod} /></Field>
        <Field label="Industry" htmlFor="ve-i"><Select id="ve-i" value={industry} onChange={setIndustry} options={[{ value: '', label: 'All industries' }, ...[...new Set(FIN_ACADEMIES.map((v) => v.industry))].map((i) => ({ value: i, label: i }))]} /></Field>
        <Field label="Academy" htmlFor="ve-v"><Select id="ve-v" value={academy} onChange={setAcademy} options={[{ value: '', label: 'All Academies' }, ...FIN_ACADEMIES.map((v) => ({ value: v.orgId, label: name(v.orgId) }))]} /></Field>
        <Field label="Country" htmlFor="ve-c"><Select id="ve-c" value={country} onChange={setCountry} options={[{ value: '', label: 'All countries' }, ...[...new Set(FIN_ACADEMIES.map((v) => orgById(orgs, v.orgId)?.country ?? ''))].map((c) => ({ value: c, label: c }))]} /></Field>
      </div>
      <section className="rounded-card border border-line bg-surface shadow-card">
        {!rows.length ? <EmptyState compact icon="filter" title="No Academies match these filters" action={<Button variant="outline" onClick={() => { setIndustry(''); setAcademy(''); setCountry(''); }}>Clear filters</Button>} /> :
          <Table head={head} minW={1100} numFrom={2} rows={rows.map((r) => [<span className="font-medium">{name(r.v.orgId)}</span>, r.l.currency, ...[r.l.sales, -(r.l.refunds + r.l.chargebacks), -r.l.commission, r.l.earnings, r.l.hold, r.paid, r.outstanding].map((x, i) => <Money key={i} v={x} cur={r.l.currency} strong={i === 3 || i === 6} />)])} />}
        <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">Amounts are in each Academy’s settlement currency, converted from the sale currency at the snapshot rate. Outstanding balance is as of today (available + in hold + payouts in progress). Currencies are not added together.</p>
      </section>
      {doc && <ReportPreview doc={doc} onClose={() => setDoc(null)} />}
    </Shell>
  );
}

/* ================= Screen 18 — commission report ================= */
type By = 'academy' | 'industry' | 'product' | 'month' | 'rule';
export function CommissionReport() {
  const { cur, rules } = useFin();
  const { orgs } = useAdmin();
  const { rfilter } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey>((rfilter?.period as PeriodKey) ?? 'ytd');
  const [by, setBy] = useState<By>('academy');
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const P = PERIODS[period];
  const tx = TXNS.filter((t) => t.at.slice(0, 10) >= P.from && t.at.slice(0, 10) <= P.to && isCaptured(t));
  const keyOf = (t: (typeof tx)[number]) => (by === 'academy' ? orgById(orgs, t.academyId)?.name ?? t.academyId : by === 'industry' ? t.industry : by === 'product' ? productById(t.productId).title : by === 'month' ? t.month : `${t.ruleId} ${rules.find((r) => r.id === t.ruleId)?.name ?? ''}`);
  const groups = new Map<string, { n: number; net: number; com: number }>();
  tx.forEach((t) => { const k = keyOf(t); const g = groups.get(k) ?? { n: 0, net: 0, com: 0 }; g.n++; g.net += (t.gross - t.discount - t.refund - t.chargeback) * t.fxUsd; g.com += t.commission * t.fxUsd; groups.set(k, g); });
  const rows = [...groups.entries()].map(([k, g]) => ({ k: by === 'month' ? `${monthLabel(k).slice(0, 3)} ${k.slice(0, 4)}` : k, sort: by === 'month' ? k : '', ...g })).sort((a, b) => (by === 'month' ? (a.sort < b.sort ? -1 : 1) : b.com - a.com));
  const tot = rows.reduce((s, r) => ({ n: s.n + r.n, net: s.net + r.net, com: s.com + r.com }), { n: 0, net: 0, com: 0 });
  const R = (v: number) => toRep(v, cur);
  const label = { academy: 'Academy', industry: 'Industry', product: 'Product', month: 'Month', rule: 'Commission rule' }[by];
  const head = [label, 'Transactions', `Net sales (${cur})`, `Commission (${cur})`, 'Effective rate'];
  return (
    <Shell view="commission" actions={<><div className="w-full sm:w-56"><PeriodSelect id="cr-p" value={period} onChange={setPeriod} /></div><div className="w-full sm:w-44"><CurrencySelect id="cr-c" /></div><Button leftIcon="download" onClick={() => setDoc({ title: 'Commission report', period: P.label, filters: [`Grouped by: ${label}`, `Reporting currency: ${cur}`], summary: [{ k: 'Transactions', v: tot.n.toLocaleString() }, { k: 'Net sales', v: money(R(tot.net), cur) }, { k: 'Commission', v: money(R(tot.com), cur) }, { k: 'Effective rate', v: `${tot.net ? ((tot.com / tot.net) * 100).toFixed(1) : 0}%` }], head, rows: rows.map((r) => [r.k, r.n, money(R(r.net), cur), money(R(r.com), cur), `${r.net ? ((r.com / r.net) * 100).toFixed(1) : 0}%`]) })}>Preview & export</Button></>}>
      <div className="mb-4 flex flex-wrap items-center gap-2"><span className="text-[13px] font-medium text-ink-2">Group by</span><Tabs variant="pill" value={by} onChange={(v) => setBy(v as By)} tabs={[{ value: 'academy', label: 'Academy' }, { value: 'industry', label: 'Industry' }, { value: 'product', label: 'Product' }, { value: 'month', label: 'Date period' }, { value: 'rule', label: 'Commission rule' }]} /></div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ChartCard title={`Commission by ${label.toLowerCase()}`} subtitle={`${P.label} · ${cur}`} table={{ head: [label, `Commission (${cur})`], rows: rows.map((r) => [r.k, money(R(r.com), cur)]) }}><HBarList items={rows.slice(0, 10).map((r) => ({ k: r.k, v: R(r.com) }))} format={(v) => money(v, cur)} /></ChartCard>
        <section className="rounded-card border border-line bg-surface shadow-card"><Table head={head} minW={620} rows={rows.map((r) => [<span className="block max-w-[280px] truncate" title={r.k}>{r.k}</span>, r.n.toLocaleString(), <Money v={R(r.net)} cur={cur} />, <Money v={R(r.com)} cur={cur} strong />, `${r.net ? ((r.com / r.net) * 100).toFixed(1) : 0}%`])} foot={['Total', tot.n.toLocaleString(), <Money v={R(tot.net)} cur={cur} />, <Money v={R(tot.com)} cur={cur} />, `${tot.net ? ((tot.com / tot.net) * 100).toFixed(1) : 0}%`]} />
          <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">Commission is taken from each transaction’s stored snapshot. Grouping by rule shows the rule that applied at payment time, even if it was edited later.</p></section>
      </div>
      {doc && <ReportPreview doc={doc} onClose={() => setDoc(null)} />}
    </Shell>
  );
}

/* ================= Screen 19 — payout report ================= */
export function PayoutReport() {
  const { payouts } = useFin();
  const { orgs } = useAdmin();
  const { goFin, rfilter } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey>((rfilter?.period as PeriodKey) ?? 'quarter');
  const [status, setStatus] = useState('');
  const [currency, setCurrency] = useState('');
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const P = PERIODS[period];
  const name = (id: string) => orgById(orgs, id)?.name ?? id;
  const approvedStates = ['Approved', 'Processing', 'Completed', 'Failed'];
  const rows = payouts.filter((p) => p.requestDate >= P.from && p.requestDate <= P.to && (!status || p.status === status) && (!currency || p.currency === currency)).map((p) => ({ p, approved: approvedStates.includes(p.status) ? p.payable : 0, completed: p.status === 'Completed' ? p.payable : 0, processed: p.history.find((h) => h.status === 'Processing')?.at }));
  const head = ['Payout reference', 'Academy', 'Requested amount', 'Approved amount', 'Completed amount', 'Currency', 'Payout status', 'Processing date'];
  const byCur = (c: Cur) => rows.filter((r) => r.p.currency === c);
  return (
    <Shell view="payouts" actions={<Button leftIcon="download" onClick={() => setDoc({ title: 'Payout report', period: P.label, filters: [status && `Status: ${status}`, currency && `Currency: ${currency}`].filter(Boolean) as string[], summary: CURS.map((c) => ({ k: `Completed (${c})`, v: money(byCur(c).reduce((s, r) => s + r.completed, 0), c) })).concat([{ k: 'Payouts', v: String(rows.length) }]), head, rows: rows.map((r) => [r.p.id, name(r.p.academyId), money(r.p.requested, r.p.currency), money(r.approved, r.p.currency), money(r.completed, r.p.currency), r.p.currency, r.p.status, r.processed ? dd(r.processed) : '—']), note: 'Totals are kept per settlement currency.' })}>Preview & export</Button>}>
      <div className="mb-4 grid grid-cols-1 gap-3 rounded-card border border-line bg-surface p-3 shadow-card sm:grid-cols-3">
        <Field label="Request date" htmlFor="pr-p"><PeriodSelect id="pr-p" value={period} onChange={setPeriod} /></Field>
        <Field label="Payout status" htmlFor="pr-s"><Select id="pr-s" value={status} onChange={setStatus} options={[{ value: '', label: 'All statuses' }, ...['Requested', 'Under review', 'Approved', 'Processing', 'Completed', 'Failed', 'On hold', 'Rejected'].map((s) => ({ value: s, label: s }))]} /></Field>
        <Field label="Currency" htmlFor="pr-c"><Select id="pr-c" value={currency} onChange={setCurrency} options={[{ value: '', label: 'All currencies' }, ...CURS.map((c) => ({ value: c, label: c }))]} /></Field>
      </div>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">{CURS.filter((c) => byCur(c).length).map((c) => <div key={c} className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="text-[13px] font-medium text-ink-2">{c} payouts · {byCur(c).length}</p><dl className="mt-2 space-y-1 text-[13px]">{([['Requested', byCur(c).reduce((s, r) => s + r.p.requested, 0)], ['Approved', byCur(c).reduce((s, r) => s + r.approved, 0)], ['Completed', byCur(c).reduce((s, r) => s + r.completed, 0)]] as [string, number][]).map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-ink-3">{k}</dt><dd><Money v={round2(v)} cur={c} strong={k === 'Completed'} /></dd></div>)}</dl></div>)}</div>
      <section className="rounded-card border border-line bg-surface shadow-card">
        {!rows.length ? <EmptyState compact icon="filter" title="No payouts match these filters" action={<Button variant="outline" onClick={() => { setStatus(''); setCurrency(''); }}>Clear filters</Button>} /> :
          <Table head={head} minW={1040} numFrom={2} rows={rows.map((r) => [<button onClick={() => goFin('fin-payouts', 'payout', { id: r.p.id })} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{r.p.id}</button>, name(r.p.academyId), <Money v={r.p.requested} cur={r.p.currency} />, r.approved ? <Money v={r.approved} cur={r.p.currency} /> : '—', r.completed ? <Money v={r.completed} cur={r.p.currency} /> : '—', r.p.currency, r.p.status, r.processed ? dd(r.processed) : '—'])} />}
      </section>
      {doc && <ReportPreview doc={doc} onClose={() => setDoc(null)} />}
    </Shell>
  );
}
