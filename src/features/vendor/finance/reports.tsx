/* VCS · M11 · Reports centre, report configuration and report preview. Exports are simulated: no file is produced.
   Each report type is gated by the permission that protects its underlying data; exporting needs an.export. */
import { useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Modal, RadioGroup, Select, TextInput, cx, focusRing } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { PageHead, Panel, SampleTag, fmtD, fmtDT } from '@/features/vendor/organization/kit';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { money } from '@/data/domain/platformFinance';
import { EXAM_PERF, GRANS, NOW, REGION, TZ_NOTE, bucketLabel, bucketOf, customersOf, figs, fmtDay, isCaptured, oline, prodOf, prodsOf, r2, refundsOf, sline, sum, txnsOf, type Gran, type Txn } from '@/data/domain/vendorFinance';
import { FGate, PROTO_F, orderStatus, useFa, type ReportRun } from '@/features/vendor/finance/kit';

type Need = 'dash' | 'tx' | 'earn' | 'an' | 'exam';
export const REPORTS: { id: string; name: string; desc: string; icon: IconName; need: Need[]; status?: string[]; grouped?: boolean }[] = [
  { id: 'sales', name: 'Sales summary', desc: 'Orders, gross sales, discounts, refunds and net earnings by period.', icon: 'trending-up', need: ['dash'], grouped: true },
  { id: 'transactions', name: 'Transaction report', desc: 'Every payment with its deductions and net earnings.', icon: 'list', need: ['tx'], status: ['Successful', 'Pending', 'Failed', 'Refunded', 'Partially refunded', 'Chargeback'] },
  { id: 'orders', name: 'Order report', desc: 'Orders with quantity, discounts, refunds and order status.', icon: 'cart', need: ['tx'], status: ['Fulfilled', 'Awaiting payment', 'Payment failed', 'Refunded', 'Partially refunded', 'Disputed'] },
  { id: 'earnings', name: 'Earnings report', desc: 'Eligible sales, commission and net earnings by period.', icon: 'wallet', need: ['earn'], grouped: true },
  { id: 'commission', name: 'Commission report', desc: 'Commission deducted by rule and period.', icon: 'percent', need: ['earn'], grouped: true },
  { id: 'payouts', name: 'Payout report', desc: 'Payout requests and their status. Destinations masked.', icon: 'banknote', need: ['earn'], status: ['Requested', 'Under review', 'Approved', 'Processing', 'Completed', 'Rejected', 'Failed', 'Cancelled'] },
  { id: 'refunds', name: 'Refund report', desc: 'Refund requests, amounts, reasons and decisions.', icon: 'refresh', need: ['tx'], status: ['Requested', 'Under review', 'Approved', 'Rejected', 'Processed'] },
  { id: 'products', name: 'Product performance report', desc: 'Orders, units, refunds and revenue for each product.', icon: 'store', need: ['an'] },
  { id: 'exams', name: 'Exam performance report', desc: 'Attempts, completion, scores and pass rates. Not financial.', icon: 'clipboard', need: ['an', 'exam'] },
  { id: 'customers', name: 'Customer analytics report', desc: 'Customers by region and buyer type. No contact details.', icon: 'users', need: ['an', 'dash'] },
];
const PLABEL: Record<Need, string> = { dash: 'View finance dashboard', tx: 'View transactions', earn: 'View earnings', an: 'View analytics', exam: 'View examinations' };
export const REPORTS0: ReportRun[] = [
  { id: 'RPT-0412', type: 'earnings', from: '2026-01-01', to: '2026-11-30', product: '', ptype: '', currency: 'settle', status: '', group: 'month', format: 'XLSX', at: '2026-12-02T09:14', by: 'Elena Petrova' },
  { id: 'RPT-0409', type: 'payouts', from: '2026-07-01', to: '2026-11-30', product: '', ptype: '', currency: 'settle', status: '', group: 'month', format: 'PDF', at: '2026-12-01T16:40', by: 'Elena Petrova' },
  { id: 'RPT-0397', type: 'products', from: '2026-09-01', to: '2026-11-30', product: '', ptype: '', currency: 'settle', status: '', group: 'month', format: 'CSV', at: '2026-11-28T11:05', by: 'Tomasz Nowak' },
];

function useReportAccess() {
  const fa = useFa();
  const missing = (r: typeof REPORTS[number]) => r.need.find((n) => !fa.can[n]);
  return { ...fa, missing, allowed: REPORTS.filter((r) => !missing(r)) };
}

/* ======================= 28 · Reports centre ======================= */
export function ReportsCenter() {
  const { go, reports, missing, allowed, org, why, can } = useReportAccess();
  const mine = reports.filter((r) => REPORTS.find((x) => x.id === r.type && !missing(x)));
  return (
    <FGate need={['an']} what="view reports" title="Reports">
      <PageHead title="Reports" meta={<SampleTag />} description={`Generate reports on ${org.name.replace(/\.$/, '')}’s data. Exports are simulated in this prototype.`} actions={<Button leftIcon="plus" disabled={!allowed.length} onClick={() => go({ page: 'an', view: 'report-new' })}>New report</Button>} />
      {why.export && <Alert tone="info" title="Preview only">{why.export} You can preview reports but not export them.</Alert>}
      <h2 className="mb-2 mt-4 text-[15px] font-semibold">Report types</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{REPORTS.map((r) => { const m = missing(r); return (
        <div key={r.id} className={cx('flex flex-col rounded-card border bg-surface p-4 shadow-card', m ? 'border-line opacity-80' : 'border-line')}>
          <div className="flex items-start gap-3"><span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', m ? 'bg-surface-2 text-ink-3' : 'bg-brand-50 text-brand-dark')}><Icon name={m ? 'lock' : r.icon} size={18} /></span><div className="min-w-0"><h3 className="text-[14px] font-semibold">{r.name}</h3><p className="mt-0.5 text-[13px] text-ink-2">{r.desc}</p></div></div>
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">{m ? <p className="text-[12px] text-ink-3">Needs “{PLABEL[m]}”</p> : <span />}<GuardBtn reason={m ? `Your role doesn’t include “${PLABEL[m]}”.` : null} size="sm" variant="outline" disabled={!!m} onClick={() => go({ page: 'an', view: 'report-new', filter: { type: r.id } })}>Configure</GuardBtn></div>
        </div>); })}</div>
      <h2 className="mb-2 mt-6 text-[15px] font-semibold">Recent reports</h2>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">{!mine.length ? <EmptyState compact icon="file" title="No reports yet" body="Reports you generate appear here." /> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Report', 'Type', 'Date range', 'Format', 'Generated', 'By', ''].map((h, i) => <th key={h || i} scope="col" className="px-3 py-2.5 text-start font-semibold">{h || <span className="sr-only">Action</span>}</th>)}</tr></thead>
        <tbody>{mine.map((r) => <tr key={r.id} className="border-b border-line last:border-0"><td className="px-3 py-2.5 font-mono text-[12px]">{r.id}</td><td className="px-3 py-2.5">{REPORTS.find((x) => x.id === r.type)!.name}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtDay(r.from)} – {fmtDay(r.to)}</td><td className="px-3 py-2.5"><Badge tone="neutral">{r.format}</Badge></td><td className="whitespace-nowrap px-3 py-2.5">{fmtDT(r.at)} UTC</td><td className="px-3 py-2.5">{r.by}</td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'an', view: 'report', id: r.id })}>Preview</Button></td></tr>)}</tbody></table></div>}</div>
      {!can.export && null}
    </FGate>
  );
}

/* ======================= 29 · Report configuration ======================= */
export function ReportConfig() {
  const { go, route, allowed, org, cur, setReports, me, reports } = useReportAccess();
  const first = allowed.find((r) => r.id === route.filter?.type) ?? allowed[0];
  const [type, setType] = useState(first?.id ?? '');
  const [from, setFrom] = useState('2026-09-01'); const [to, setTo] = useState('2026-12-18');
  const [product, setProduct] = useState(''); const [ptype, setPtype] = useState(''); const [currency, setCurrency] = useState('settle');
  const [status, setStatus] = useState(''); const [group, setGroup] = useState('month'); const [format, setFormat] = useState<'CSV' | 'XLSX' | 'PDF'>('XLSX');
  const def = allowed.find((r) => r.id === type);
  const prods = prodsOf(org.id);
  const dateErr = !from || !to ? 'Choose both dates.' : from > to ? 'The start date must be on or before the end date.' : from < '2025-01-01' || to > '2026-12-18' ? 'Data is available from 01 Jan 2025 to 18 Dec 2026.' : null;
  const financial = !!def && !['exams'].includes(def.id);
  if (!def) return <FGate need={['an']} what="create reports" title="New report"><PageHead title="New report" /><EmptyState icon="lock" title="No report types available for your role" /></FGate>;
  return (
    <FGate need={['an']} what="create reports" title="New report">
      <PageHead back={{ label: 'Reports', onClick: () => go({ page: 'an', view: 'reports' }) }} title="Configure report" meta={<SampleTag />} description="Choose the data, filters and format. You’ll see a preview before exporting." />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="min-w-0"><div className="grid gap-4 sm:grid-cols-2">
          <Field label="Report type" htmlFor="rp-type" required className="sm:col-span-2"><Select id="rp-type" value={type} onChange={(v) => { setType(v); setStatus(''); }} options={allowed.map((r) => ({ value: r.id, label: r.name }))} /></Field>
          <Field label="From" htmlFor="rp-from" required error={dateErr ?? undefined}><TextInput id="rp-from" type="date" value={from} min="2025-01-01" max="2026-12-18" onChange={(e) => setFrom(e.target.value)} invalid={!!dateErr} /></Field>
          <Field label="To" htmlFor="rp-to" required hint={TZ_NOTE}><TextInput id="rp-to" type="date" value={to} min="2025-01-01" max="2026-12-18" onChange={(e) => setTo(e.target.value)} invalid={!!dateErr} /></Field>
          {def.id !== 'exams' && <><Field label="Product" htmlFor="rp-prod"><Select id="rp-prod" value={product} onChange={setProduct} options={[{ value: '', label: 'All products' }, ...prods.map((p) => ({ value: p.id, label: p.title }))]} /></Field>
          <Field label="Product type" htmlFor="rp-ptype"><Select id="rp-ptype" value={ptype} onChange={setPtype} options={[{ value: '', label: 'All types' }, ...[...new Set(prods.map((p) => p.type))].map((t) => ({ value: t, label: t }))]} /></Field></>}
          {financial && <Field label="Currency" htmlFor="rp-cur" hint={currency === 'settle' ? 'Each transaction converted once at its recorded rate.' : 'Only transactions paid in this currency; no conversion.'}><Select id="rp-cur" value={currency} onChange={setCurrency} options={[{ value: 'settle', label: `${cur} — settlement (converted)` }, ...['USD', 'EUR', 'GBP'].map((c) => ({ value: c, label: `${c} — original currency only` }))]} /></Field>}
          <Field label="Status" htmlFor="rp-status" hint={def.status ? undefined : 'Not applicable to this report.'}><Select id="rp-status" value={status} onChange={setStatus} disabled={!def.status} options={[{ value: '', label: 'All statuses' }, ...(def.status ?? []).map((s) => ({ value: s, label: s === 'Completed' ? 'Paid' : s === 'Successful' ? 'Paid' : s }))]} /></Field>
          {def.grouped && <Field label="Group by" htmlFor="rp-group"><Select id="rp-group" value={group} onChange={setGroup} options={GRANS.map((g) => ({ value: g.value, label: g.label }))} /></Field>}
          <div className="sm:col-span-2"><p className="mb-1.5 text-[14px] font-medium">Export format</p><RadioGroup name="rp-format" inline value={format} onChange={(v) => setFormat(v as 'CSV')} options={[{ value: 'CSV', label: 'CSV' }, { value: 'XLSX', label: 'Excel (XLSX)' }, { value: 'PDF', label: 'PDF' }]} /></div>
        </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => go({ page: 'an', view: 'reports' })}>Cancel</Button><Button leftIcon="eye" disabled={!!dateErr} onClick={() => { const id = `RPT-${413 + reports.length}`.replace('RPT-', 'RPT-0'); setReports((rs) => [{ id, type, from, to, product, ptype, currency: financial ? currency : 'settle', status, group, format, at: NOW, by: `${me.first} ${me.last}` }, ...rs]); go({ page: 'an', view: 'report', id }); }}>Generate preview</Button></div>
        </Panel>
        <aside><Panel title="About this report"><p className="text-[13px] text-ink-2">{def.desc}</p><ul className="mt-3 list-disc space-y-1 ps-5 text-[12px] text-ink-3"><li>Includes only {org.name.replace(/\.$/, '')}’s records.</li><li>Payment details and destinations are masked.</li><li>{PROTO_F}</li></ul></Panel></aside>
      </div>
    </FGate>
  );
}

/* ======================= 30 · Report preview ======================= */
type Table = { summary: [string, string][]; head: string[]; rows: string[][]; totals?: string[]; note?: string; numeric: number[] };
function build(run: ReportRun, ctx: { orgId: string; cur: string; can: Record<string, boolean>; payouts: { id: string; vendorId: string; requestDate: string; period: string; payable: number; currency: string; method: { type: string; masked: string }; status: string }[] }): Table {
  const g = run.group as Gran;
  const M = (n: number, c = run.currency === 'settle' ? ctx.cur : run.currency) => money(n, c);
  const base = txnsOf(ctx.orgId).filter((t) => t.at.slice(0, 10) >= run.from && t.at.slice(0, 10) <= run.to && (!run.product || t.productId === run.product) && (!run.ptype || t.productType === run.ptype) && (run.currency === 'settle' || t.currency === run.currency));
  const L = (t: Txn) => (run.currency === 'settle' ? sline(t) : oline(t));
  const F = (ts: Txn[]) => figs(ts, run.currency === 'settle' ? 'settle' : (run.currency as 'USD'));
  const all = F(base);
  const sumry: [string, string][] = [['Orders', `${all.orders}`], ['Gross sales', M(all.gross)], ['Net earnings', M(all.net)]];
  if (run.type === 'sales' || run.type === 'earnings' || run.type === 'commission') {
    const keys = [...new Set(base.map((t) => bucketOf(t.at, g)))].sort();
    const rows = keys.map((k) => ({ k, f: F(base.filter((t) => bucketOf(t.at, g) === k)) }));
    if (run.type === 'sales') return { summary: sumry, numeric: [1, 2, 3, 4, 5], head: ['Period', 'Orders', 'Gross sales', 'Discounts', 'Refunds', 'Net earnings'], rows: rows.map(({ k, f }) => [bucketLabel(k, g), `${f.orders}`, M(f.gross), M(f.discount), M(f.refund + f.chargeback), M(f.net)]), totals: ['Total', `${all.orders}`, M(all.gross), M(all.discount), M(all.refund + all.chargeback), M(all.net)] };
    if (run.type === 'earnings') return { summary: [['Eligible sales', M(all.eligible)], ['Commission', M(all.commission)], ['Net earnings', M(all.net)]], numeric: [1, 2, 3, 4], head: ['Period', 'Gross sales', 'Eligible sales', 'Commission', 'Net earnings'], rows: rows.map(({ k, f }) => [bucketLabel(k, g), M(f.gross), M(f.eligible), M(f.commission), M(f.net)]), totals: ['Total', M(all.gross), M(all.eligible), M(all.commission), M(all.net)], note: 'Adjustments by VCS Finance are not included; see Earnings.' };
    return { summary: [['Eligible sales', M(all.eligible)], ['Commission deducted', M(all.commission)], ['Effective rate', `${all.eligible ? r2((all.commission / all.eligible) * 100) : 0}%`]], numeric: [2, 3, 4], head: ['Period', 'Rule(s)', 'Eligible sales', 'Commission', 'Net'], rows: rows.map(({ k, f }) => [bucketLabel(k, g), [...new Set(base.filter((t) => bucketOf(t.at, g) === k && isCaptured(t)).map((t) => t.ruleId))].join(', '), M(f.eligible), M(f.commission), M(f.net)]), totals: ['Total', '', M(all.eligible), M(all.commission), M(all.net)] };
  }
  if (run.type === 'transactions' || run.type === 'orders') {
    const ts = base.filter((t) => !run.status || (run.type === 'orders' ? orderStatus(t) : t.status) === run.status);
    const f = F(ts);
    return { summary: [['Records', `${ts.length}`], ['Gross', M(f.gross)], ['Net earnings', M(f.net)]], numeric: [3, 4, 5], head: run.type === 'orders' ? ['Order', 'Date (UTC)', 'Product', 'Qty', 'Gross', 'Net amount', 'Order status'] : ['Transaction', 'Date (UTC)', 'Product', 'Gross', 'Commission', 'Net earnings', 'Status'],
      rows: ts.map((t) => { const l = L(t); return run.type === 'orders' ? [t.order, fmtDT(t.at), prodOf(t.productId).title, `${t.qty}`, M(l.gross), M(l.eligible), orderStatus(t)] : [t.id, fmtDT(t.at), prodOf(t.productId).title, M(l.gross), M(l.commission), M(l.net), t.status === 'Successful' ? 'Paid' : t.status]; }),
      totals: run.type === 'orders' ? ['Total', '', '', `${f.units}`, M(f.gross), M(f.eligible), ''] : ['Total', '', '', M(f.gross), M(f.commission), M(f.net), ''] };
  }
  if (run.type === 'refunds') {
    const ids = new Map(base.map((t) => [t.id, t]));
    const rs = refundsOf(ctx.orgId).filter((r) => r.requested >= run.from && r.requested <= run.to && ids.has(r.txnId) && (!run.status || r.status === run.status));
    const curs = [...new Set(rs.map((r) => r.currency))];
    return { summary: [['Refund requests', `${rs.length}`], ['Processed', `${rs.filter((r) => r.status === 'Processed').length}`], ['Rejected', `${rs.filter((r) => r.status === 'Rejected').length}`]], numeric: [3], head: ['Refund', 'Requested', 'Order', 'Amount', 'Reason', 'Status'], rows: rs.map((r) => [r.id, fmtD(r.requested), ids.get(r.txnId)!.order, money(r.amount, r.currency), r.reason, r.status]),
      totals: curs.length === 1 ? ['Total', '', '', money(sum(rs.map((r) => r.amount)), curs[0]), '', ''] : undefined, note: curs.length > 1 ? 'Refund amounts are in their original currencies and are not added together.' : undefined };
  }
  if (run.type === 'payouts') {
    const ps = ctx.payouts.filter((p) => p.vendorId === ctx.orgId && p.requestDate >= run.from && p.requestDate <= run.to && (!run.status || p.status === run.status));
    return { summary: [['Payouts', `${ps.length}`], ['Paid', money(sum(ps.filter((p) => p.status === 'Completed').map((p) => p.payable)), ctx.cur)], ['Open', money(sum(ps.filter((p) => !['Completed', 'Rejected', 'Failed', 'Cancelled'].includes(p.status)).map((p) => p.payable)), ctx.cur)]], numeric: [3],
      head: ['Payout', 'Requested', 'Period', 'Amount', 'Destination', 'Status'], rows: ps.map((p) => [p.id, fmtD(p.requestDate), p.period, money(p.payable, p.currency), `${p.method.type} ${p.method.masked}`, p.status === 'Completed' ? 'Paid' : p.status]), totals: ['Total', '', '', money(sum(ps.map((p) => p.payable)), ctx.cur), '', ''], note: 'Rejected, failed and cancelled payouts are listed but were never paid.' };
  }
  if (run.type === 'products') {
    const ps = prodsOf(ctx.orgId).filter((p) => (!run.product || p.id === run.product) && (!run.ptype || p.type === run.ptype));
    return { summary: sumry, numeric: [2, 3, 4, 5, 6], head: ['Product', 'Type', 'Orders', 'Units', 'Gross', 'Refunds', 'Net earnings'], rows: ps.map((p) => { const f = F(base.filter((t) => t.productId === p.id)); return [p.title, p.type, `${f.orders}`, `${f.units}`, ctx.can.dash ? M(f.gross) : 'Hidden', ctx.can.dash ? M(f.refund) : 'Hidden', ctx.can.dash ? M(f.net) : 'Hidden']; }), totals: ['Total', '', `${all.orders}`, `${all.units}`, ctx.can.dash ? M(all.gross) : '', ctx.can.dash ? M(all.refund) : '', ctx.can.dash ? M(all.net) : ''] };
  }
  if (run.type === 'exams') {
    const es = EXAM_PERF[ctx.orgId] ?? []; const mf = run.from.slice(0, 7), mt = run.to.slice(0, 7);
    const rows = es.map((e) => { const a = sum(e.months.map((m, i) => (m >= mf && m <= mt ? e.attempts[i] : 0))); return [e.examId, e.title, `${a}`, `${e.completedPct}%`, `${e.avg[e.avg.length - 1]}%`, `${e.pass}%`, `${e.minutes} min`]; });
    return { summary: [['Exams', `${es.length}`], ['Attempts', `${sum(rows.map((r) => +r[2]))}`], ['Data', 'Demonstration']], numeric: [2, 3, 4, 5, 6], head: ['Exam', 'Title', 'Attempts', 'Completed', 'Avg score', 'Pass rate', 'Avg time'], rows, note: 'Attempts are not purchases and are not financial data.' };
  }
  const cs = customersOf(base); const regions = [...new Set(cs.map((c) => REGION[c.country] ?? 'Other'))];
  return { summary: [['Customers', `${cs.length}`], ['Repeat customers', `${cs.filter((c) => c.purchases > 1).length}`], ['Average spend', M(cs.length ? sum(cs.map((c) => c.spend)) / cs.length : 0)]], numeric: [1, 2, 3, 4], head: ['Region', 'Customers', 'Individual', 'Corporate', 'Spend'],
    rows: regions.map((r) => { const x = cs.filter((c) => (REGION[c.country] ?? 'Other') === r); return [r, `${x.length}`, `${x.filter((c) => c.type === 'Candidate').length}`, `${x.filter((c) => c.type === 'Corporate').length}`, M(sum(x.map((c) => c.spend)))]; }), totals: ['Total', `${cs.length}`, '', '', M(sum(cs.map((c) => c.spend)))], note: 'Aggregated — no names or contact details.' };
}

export function ReportPreview({ id }: { id?: string }) {
  const { reports, go, org, cur, can, payouts, why, toast, missing } = useReportAccess();
  const [exp, setExp] = useState(false); const [busy, setBusy] = useState(false); const [shown, setShown] = useState(25);
  const run = reports.find((r) => r.id === id); const def = run && REPORTS.find((r) => r.id === run.type);
  if (!run || !def) return <FGate need={['an']} what="view reports" title="Report"><PageHead title="Report not found" back={{ label: 'Reports', onClick: () => go({ page: 'an', view: 'reports' }) }} /><EmptyState icon="file" title="This report isn’t available" /></FGate>;
  const m = missing(def);
  if (m) return <FGate need={['an']} what="view reports" title="Report"><PageHead title={def.name} back={{ label: 'Reports', onClick: () => go({ page: 'an', view: 'reports' }) }} /><Alert tone="warning" title="You can’t view this report">Your role doesn’t include “{PLABEL[m]}”.</Alert></FGate>;
  const T = build(run, { orgId: org.id, cur, can, payouts });
  const filters: [string, string][] = [['Date range', `${fmtDay(run.from)} – ${fmtDay(run.to)} (UTC)`], ['Product', run.product ? prodOf(run.product).title : 'All products'], ['Product type', run.ptype || 'All types'], ['Currency', run.type === 'exams' ? 'Not applicable' : run.currency === 'settle' ? `${cur} settlement, converted at recorded rates` : `${run.currency} only, original amounts`], ['Status', run.status || 'All'], ...(def.grouped ? [['Grouping', GRANS.find((g) => g.value === run.group)!.label] as [string, string]] : []), ['Format', run.format]];
  return (
    <FGate need={['an']} what="view reports" title="Report">
      <PageHead back={{ label: 'Reports', onClick: () => go({ page: 'an', view: 'reports' }) }} title={def.name} meta={<><Badge tone="neutral">{run.id}</Badge><SampleTag /></>} description={`Generated ${fmtDT(run.at)} UTC by ${run.by} · ${org.name.replace(/\.$/, '')}`}
        actions={<><Button variant="outline" leftIcon="sliders" onClick={() => go({ page: 'an', view: 'report-new', filter: { type: run.type } })}>New configuration</Button><GuardBtn reason={why.export} leftIcon="download" disabled={!!why.export} onClick={() => setExp(true)}>Export {run.format}</GuardBtn></>} />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{T.summary.map(([k, v]) => <div key={k} className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="text-[13px] text-ink-2">{k}</p><p className="mt-1 text-[20px] font-semibold tabular">{v}</p></div>)}</div>
          <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">{!T.rows.length ? <EmptyState compact icon="search" title="No records match this configuration" action={<Button variant="outline" onClick={() => go({ page: 'an', view: 'report-new', filter: { type: run.type } })}>Change filters</Button>} /> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-[13px]"><caption className="sr-only">{def.name} preview</caption>
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{T.head.map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', T.numeric.includes(i) ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody>{T.rows.slice(0, shown).map((r, j) => <tr key={j} className="border-b border-line last:border-0">{r.map((c, i) => <td key={i} className={cx('px-3 py-2', T.numeric.includes(i) ? 'text-end tabular' : '', i === 0 && 'font-medium')}>{c}</td>)}</tr>)}
              {T.totals && <tr className="bg-surface-2 font-semibold">{T.totals.map((c, i) => <td key={i} className={cx('px-3 py-2.5', T.numeric.includes(i) ? 'text-end tabular' : '')}>{c}</td>)}</tr>}</tbody></table></div>}
            {T.rows.length > shown && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-[12px] text-ink-3"><span>Showing {shown} of {T.rows.length} rows. Totals include all rows.</span><Button size="sm" variant="ghost" onClick={() => setShown(shown + 50)}>Show more</Button></div>}</div>
          {T.note && <p className="text-[12px] text-ink-3">{T.note}</p>}
        </div>
        <aside><Panel title="Filters applied"><DL cols={1} rows={filters} /></Panel></aside>
      </div>
      <Modal open={exp} onClose={() => !busy && setExp(false)} title={`Export ${def.name}`} icon="download" footer={<><Button variant="outline" disabled={busy} onClick={() => setExp(false)}>Cancel</Button><Button loading={busy} onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); setExp(false); toast({ tone: 'success', title: `${run.id}.${run.format.toLowerCase()} prepared (simulated)`, body: 'No file was generated or downloaded in this prototype.' }); }, 900); }}>Export</Button></>}>
        <p className="text-[14px] text-ink-2">{T.rows.length} rows · {run.format}. Includes only your organization’s data with masked payment details.</p>
        <Alert tone="info" title="Simulated export">{PROTO_F}</Alert>
      </Modal>
    </FGate>
  );
}
