/* VCS · M11 · Finance overview (custom range), transactions (+ details drawer), orders, order details, customer purchase history. */
import { useMemo, useState } from 'react';
import { type IconName } from '@/components/icons';
import { Alert, Button, Drawer, EmptyState, Modal, Pagination, SearchField, TextInput, cx, focusRing } from '@/components/ui';
import { DL, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { ChartCard, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, SampleTag, VLoadError, fmtD, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { FSel } from '@/features/vendor/examinations/home';
import { money } from '@/data/domain/platformFinance';
import { activityOf, balances, customersOf, defaultGran, examRefOf, figs, inRange, isCaptured, maskEmail, nextPayoutDate, oline, pct, prevRange, prodOf, prodsOf, refundsOf, series, sline, type FAct, type Gran, type Txn } from '@/data/domain/vendorFinance';
import { Breakdown, CUR_OPTS, CurrencyNote, ExportModal, FGate, FKpi, NoFinanceData, OrderBadge, PeriodBar, RefundBadge, SettleBadge, TxBadge, TxnDrawer, orderStatus, useFa } from '@/features/vendor/finance/kit';

const ACT_ICON: Record<FAct['kind'], { icon: IconName; tone: 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral' }> = { purchase: { icon: 'cart', tone: 'success' }, refund: { icon: 'refresh', tone: 'warning' }, commission: { icon: 'percent', tone: 'neutral' }, 'payout-req': { icon: 'wallet', tone: 'info' }, 'payout-paid': { icon: 'banknote', tone: 'brand' }, adjustment: { icon: 'sliders', tone: 'info' }, dispute: { icon: 'flag', tone: 'error' } };
const actItem = (a: FAct) => ({ id: a.id, at: a.at, actor: a.kind === 'purchase' ? 'Customer' : a.kind === 'commission' ? 'VCS' : a.kind.startsWith('payout') ? 'Payouts' : 'VCS Finance', text: <>{a.text}{a.amount != null && <span className={cx('ms-2 font-medium tabular', a.amount < 0 ? 'text-error-700' : 'text-ink')}>{money(a.amount, a.currency ?? 'USD', { sign: true })}</span>}</>, icon: ACT_ICON[a.kind].icon, tone: ACT_ICON[a.kind].tone });

/* ======================= 1–2 · Finance overview (incl. custom date range) ======================= */
export function FinanceOverview() {
  const { dataMode, toast } = useFa();
  if (dataMode === 'error') return <><PageHead title="Finance Overview" /><VLoadError what="finance data" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  return <FGate need={['dash']} what="view the finance overview" title="Finance Overview"><FinanceOverviewBody /></FGate>;
}
function FinanceOverviewBody() {
  const { txs, all, range, cur, M, go, payouts, org, v } = useFa();
  const loading = useLoading('fa-home');
  const [gran, setGran] = useState<Gran>(defaultGran(range));
  const [allAct, setAllAct] = useState(false);
  const [kind, setKind] = useState('');
  const f = figs(txs); const p = figs(all.filter((t) => inRange(t.at, prevRange(range))));
  const b = balances(org.id, payouts);
  const sr = (k: 'gross' | 'refund' | 'commission' | 'net') => series(all, range, gran, (t) => sline(t)[k]);
  const S = { gross: sr('gross'), refund: sr('refund'), commission: sr('commission'), net: sr('net') };
  const acts = activityOf(org.id, payouts);
  const byProd = prodsOf(org.id).map((x) => ({ x, f: figs(txs.filter((t) => t.productId === x.id)) })).sort((a, z) => z.f.gross - a.f.gross);
  return (
    <div>
      <PageHead title="Finance Overview" meta={<SampleTag />} description={`Sales, deductions and balances for ${org.name.replace(/\.$/, '')} only. Earnings settle in ${cur}.`}
        actions={<><Button variant="outline" leftIcon="list" onClick={() => go({ page: 'fin', view: 'transactions' })}>Transactions</Button><Button leftIcon="wallet" onClick={() => go({ page: 'fin', view: 'payouts' })}>Payouts</Button></>} />
      <PeriodBar gran={gran} setGran={setGran} />
      {!v || (!all.length && !loading) ? <NoFinanceData /> : <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <FKpi label="Gross sales" value={M(f.gross)} icon="trending-up" delta={pct(f.gross, p.gross)} spark={S.gross.values} hint="Before discounts, refunds and commission" loading={loading} onClick={() => go({ page: 'fin', view: 'transactions' })} />
          <FKpi label="Total refunds" value={M(f.refund)} icon="refresh" tone="warning" invert delta={pct(f.refund, p.refund)} spark={S.refund.values} hint={`${f.refunded} refunded order${f.refunded === 1 ? '' : 's'}`} loading={loading} onClick={() => go({ page: 'fin', view: 'refunds' })} />
          <FKpi label="Platform commission" value={M(f.commission)} icon="percent" tone="neutral" invert delta={pct(f.commission, p.commission)} spark={S.commission.values} hint="Set by VCS commission rules" loading={loading} onClick={() => go({ page: 'fin', view: 'commission' })} />
          <FKpi label="Net Academy earnings" value={M(f.net)} icon="wallet" tone="success" delta={pct(f.net, p.net)} spark={S.net.values} hint="What you earned after all deductions" loading={loading} onClick={() => go({ page: 'fin', view: 'earnings' })} />
          <FKpi label="Available balance" value={M(b.available)} icon="banknote" tone="brand" hint="All time · ready to request" loading={loading} onClick={() => go({ page: 'fin', view: 'payouts' })} />
          <FKpi label="Pending payout" value={M(b.inPayout)} icon="clock" tone="info" hint={b.inPayout ? 'Requested, not yet paid' : `No open request · next cycle ${fmtD(nextPayoutDate())}`} loading={loading} onClick={() => go({ page: 'fin', view: 'payouts' })} />
          <FKpi label="Total paid out" value={M(b.paid)} icon="check-circle" tone="success" hint="All time · paid payouts" loading={loading} onClick={() => go({ page: 'fin', view: 'payouts', filter: { tab: 'history' } })} />
          <FKpi label="Pending earnings" value={M(b.pending)} icon="lock" tone="neutral" hint="In the 7-day hold before becoming available" loading={loading} onClick={() => go({ page: 'fin', view: 'earnings' })} />
        </div>
        <div className="mt-4"><ChartCard title="Revenue trend" subtitle={`${GRAN_LABEL[gran]} · ${cur} · hover for values`} legend={[{ name: 'Gross sales', color: SERIES[0] }, { name: 'Refunds', color: SERIES[2] }, { name: 'Platform commission', color: SERIES[3] }, { name: 'Net Academy earnings', color: SERIES[1] }]}
          table={{ head: ['Period', 'Gross sales', 'Refunds', 'Commission', 'Net earnings'], rows: S.gross.labels.map((l, i) => [l, M(S.gross.values[i]), M(S.refund.values[i]), M(S.commission.values[i]), M(S.net.values[i])]) }}>
          {S.gross.labels.length > 1 ? <LineMultiples labels={S.gross.labels} format={(n) => M(n)} panels={[{ name: 'Gross sales', color: SERIES[0], values: S.gross.values }, { name: 'Refunds', color: SERIES[2], values: S.refund.values }, { name: 'Platform commission', color: SERIES[3], values: S.commission.values }, { name: 'Net Academy earnings', color: SERIES[1], values: S.net.values }]} /> : <EmptyState compact icon="chart" title="Choose a longer period or a finer granularity" />}
        </ChartCard><CurrencyNote /></div>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Product revenue summary" pad={false} actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'an', view: 'products' })}>Product performance</Button>}>
            <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Product and type', 'Sales', 'Gross revenue', 'Refunds', 'Commission', 'Net earnings'].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i > 0 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
              <tbody>{byProd.map(({ x, f: g }) => <tr key={x.id} className="border-b border-line last:border-0"><td className="px-3 py-2.5"><button onClick={() => go({ page: 'an', view: 'product', id: x.id })} className={cx('max-w-[260px] text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{x.title}</button>{x.prd ? <p className="font-mono text-[11px] text-ink-3">{x.prd}</p> : <p className="text-[11px] text-ink-3">Not in the current catalogue</p>}<p className="text-[12px] text-ink-2">{x.type}</p></td><td className="px-3 py-2.5 text-end tabular">{g.orders} · {g.units} units</td><td className="px-3 py-2.5 text-end tabular">{M(g.gross)}</td><td className="px-3 py-2.5 text-end tabular">{M(g.refund)}</td><td className="px-3 py-2.5 text-end tabular">{M(g.commission)}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{M(g.net)}</td></tr>)}
                <tr className="bg-surface-2 font-semibold"><td className="px-3 py-2.5">Total</td><td className="px-3 py-2.5 text-end tabular">{f.orders} · {f.units} units</td><td className="px-3 py-2.5 text-end tabular">{M(f.gross)}</td><td className="px-3 py-2.5 text-end tabular">{M(f.refund)}</td><td className="px-3 py-2.5 text-end tabular">{M(f.commission)}</td><td className="px-3 py-2.5 text-end tabular">{M(f.net)}</td></tr></tbody></table></div>
            <p className="px-5 py-2 text-[12px] text-ink-3">Gross revenue includes discounts given ({M(f.discount)}); net earnings are after discounts, refunds and commission.</p>
          </Panel>
          <Panel title="Finance activity" actions={<Button size="sm" variant="ghost" onClick={() => setAllAct(true)}>View all</Button>}><Timeline items={acts.slice(0, 7).map(actItem)} /></Panel>
        </div>
      </>}
      <Modal open={allAct} onClose={() => setAllAct(false)} size="lg" title="All finance activity" icon="clock" footer={<Button onClick={() => setAllAct(false)}>Close</Button>}>
        <div className="mb-3"><FSel label="Activity type" value={kind} onChange={setKind} all="All activity" options={[['purchase', 'Purchases'], ['refund', 'Refunds'], ['commission', 'Commission deductions'], ['payout-req', 'Payout requests'], ['payout-paid', 'Completed payouts'], ['adjustment', 'Adjustments'], ['dispute', 'Disputes']].map(([value, label]) => ({ value, label }))} /></div>
        <Timeline items={acts.filter((a) => !kind || a.kind === kind).slice(0, 40).map(actItem)} />
      </Modal>
    </div>
  );
}
export const GRAN_LABEL: Record<Gran, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', quarter: 'Quarterly', year: 'Yearly' };

/* ======================= 3–4 · Transactions + details drawer ======================= */
type TK = 'at' | 'gross' | 'net' | 'id';
const blankF = { status: '', product: '', ptype: '', method: '', currency: '', min: '', max: '' };
export function Transactions() {
  const { txs, all, go, route, org, M, cur } = useFa();
  const loading = useLoading('fa-tx');
  const [q, setQ] = useState(route.filter?.q ?? '');
  const [draft, setDraft] = useState({ ...blankF, status: route.filter?.status ?? '' });
  const [fl, setFl] = useState(draft);
  const [sort, setSort] = useState<Sort<TK>>({ k: 'at', d: -1 });
  const [page, setPage] = useState(1); const [size, setSize] = useState(10);
  const [open, setOpen] = useState<Txn | null>(route.id ? all.find((t) => t.id === route.id) ?? null : null);
  const [exp, setExp] = useState(false);
  const prods = prodsOf(org.id);
  const rows = useMemo(() => txs.filter((t) => (!q || `${t.id} ${t.order} ${t.customer.name} ${t.customer.email}`.toLowerCase().includes(q.toLowerCase()))
    && (!fl.status || t.status === fl.status) && (!fl.product || t.productId === fl.product) && (!fl.ptype || t.productType === fl.ptype) && (!fl.method || t.method === fl.method) && (!fl.currency || t.currency === fl.currency)
    && (!fl.min || t.gross >= +fl.min) && (!fl.max || t.gross <= +fl.max))
    .sort(cmp<Txn>((t) => ({ at: t.at, gross: t.gross, net: t.academyEarn, id: t.id }[sort.k]), sort.d)), [txs, q, fl, sort]);
  const shown = rows.slice((page - 1) * size, page * size);
  const active = q || Object.values(fl).some(Boolean);
  const reset = () => { setQ(''); setDraft(blankF); setFl(blankF); setPage(1); };
  const byCur = ['USD', 'EUR', 'GBP'].map((c) => ({ c, f: figs(rows, c as 'USD') })).filter((x) => x.f.orders);
  const rangeBad = draft.min && draft.max && +draft.min > +draft.max;
  return (
    <FGate need={['tx']} what="view transactions" title="Transactions">
      <PageHead title="Transactions" meta={<SampleTag />} description="Every payment for your products. Records are immutable — refunds and disputes are added as new entries." actions={<Button variant="outline" leftIcon="download" onClick={() => setExp(true)}>Export</Button>} />
      <PeriodBar showCur={false} />
      <div className="mb-3 rounded-card border border-line bg-surface p-3 shadow-card">
        <div className="flex flex-wrap items-end gap-2">
          <SearchField value={q} onChange={(x) => { setQ(x); setPage(1); }} placeholder="Search ID, order or customer" className="w-full sm:w-64" />
          <FSel label="Status" value={draft.status} onChange={(x) => setDraft({ ...draft, status: x })} all="All statuses" options={['Successful', 'Pending', 'Failed', 'Refunded', 'Partially refunded', 'Chargeback'].map((s) => ({ value: s, label: s === 'Successful' ? 'Paid' : s }))} />
          <FSel label="Product" value={draft.product} onChange={(x) => setDraft({ ...draft, product: x })} all="All products" options={prods.map((p) => ({ value: p.id, label: p.title }))} />
          <FSel label="Product type" value={draft.ptype} onChange={(x) => setDraft({ ...draft, ptype: x })} all="All types" options={[...new Set(prods.map((p) => p.type))].map((t) => ({ value: t, label: t }))} />
          <FSel label="Payment method" value={draft.method} onChange={(x) => setDraft({ ...draft, method: x })} all="All methods" options={['Card', 'Digital wallet', 'Bank transfer', 'Corporate invoice'].map((m) => ({ value: m, label: m }))} />
          <FSel label="Currency" value={draft.currency} onChange={(x) => setDraft({ ...draft, currency: x })} all="All currencies" options={CUR_OPTS} />
          <div className="flex items-center gap-1"><TextInput aria-label="Minimum gross amount" type="number" min={0} placeholder="Min" value={draft.min} onChange={(e) => setDraft({ ...draft, min: e.target.value })} className="w-24" invalid={!!rangeBad} /><span className="text-ink-3">–</span><TextInput aria-label="Maximum gross amount" type="number" min={0} placeholder="Max" value={draft.max} onChange={(e) => setDraft({ ...draft, max: e.target.value })} className="w-24" invalid={!!rangeBad} /></div>
          <Button disabled={!!rangeBad} onClick={() => { setFl(draft); setPage(1); }}>Apply filters</Button>
          <Button variant="ghost" disabled={!active && !Object.values(draft).some(Boolean)} onClick={reset}>Reset filters</Button>
        </div>
        {rangeBad && <p className="mt-2 text-[12px] text-error-700">Minimum amount is above the maximum.</p>}
        <p className="mt-2 text-[12px] text-ink-3">Amount range applies to the gross amount in each transaction’s own currency.</p>
      </div>
      {byCur.length > 0 && <div className="mb-3 flex flex-wrap gap-2 text-[13px]">{byCur.map(({ c, f }) => <span key={c} className="rounded-control border border-line bg-surface px-3 py-1.5"><b>{c}</b> · {f.orders} paid · gross {money(f.gross, c)} · net {money(f.net, c)}</span>)}<span className="self-center text-[12px] text-ink-3">Totals per currency — not added together.</span></div>}
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={8} cols={9} /> : !all.length ? <NoFinanceData /> : !rows.length ? <NoResults q={q} filtered={Object.values(fl).some(Boolean)} onClear={reset} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[1280px] text-[13px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><SortTh k="id" label="Transaction / order" sort={sort} setSort={setSort} /><SortTh k="at" label="Date & time (UTC)" sort={sort} setSort={setSort} />{['Customer', 'Product'].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">{h}</th>)}<SortTh k="gross" label="Gross" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-end font-semibold">Refund</th><th className="px-3 py-2.5 text-end font-semibold">Commission</th><SortTh k="net" label="Net earnings" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-start font-semibold">Payment status</th><th className="px-3 py-2.5"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{shown.map((t) => { const o = oline(t); return (
              <tr key={t.id} className="border-b border-line last:border-0 hover:bg-surface-2/60">
                <td className="px-3 py-2.5 font-mono text-[12px]">{t.id}<button onClick={() => go({ page: 'fin', view: 'order', id: t.order })} className={cx('block text-[11px] text-ink-3 hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.order}</button></td><td className="px-3 py-2.5"><span className="block [white-space:nowrap]">{fmtD(t.at)}</span><span className="block text-[11px] tabular text-ink-3">{t.at.slice(11, 16)}</span></td>
                <td className="px-3 py-2.5"><p className="max-w-[130px] truncate" title={t.customer.name}>{t.customer.name}</p><p className="text-[11px] text-ink-3">{t.customer.country}</p></td>
                <td className="px-3 py-2.5"><p className="max-w-[180px] truncate" title={prodOf(t.productId).title}>{prodOf(t.productId).title}</p>{t.qty > 1 && <p className="text-[11px] text-ink-3">{t.qty} seats</p>}</td>
                <td className="px-3 py-2.5 text-end tabular">{money(t.gross, t.currency)}</td><td className="px-3 py-2.5 text-end tabular">{o.refund ? money(-o.refund, t.currency) : '—'}</td><td className="px-3 py-2.5 text-end tabular">{o.commission ? money(-o.commission, t.currency) : '—'}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{isCaptured(t) ? money(o.net, t.currency) : '—'}</td>
                <td className="px-3 py-2.5"><TxBadge s={t.status} /></td>
                <td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => setOpen(t)}>Details</Button></td>
              </tr>); })}</tbody></table></div>)}
        {!loading && rows.length > 0 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / size))} onPage={setPage} total={rows.length} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Amounts are shown in the currency the customer paid. Net earnings settle in {cur}; {M(figs(rows).net)} for the filtered rows at recorded rates.</p>
      <TxnDrawer t={open} onClose={() => setOpen(null)} />
      <ExportModal open={exp} onClose={() => setExp(false)} what="transactions" />
    </FGate>
  );
}

/* ======================= 5 · Orders ======================= */
type OK = 'at' | 'gross' | 'net';
export function Orders() {
  const { txs, all, go, route } = useFa();
  const loading = useLoading('fa-orders');
  const [q, setQ] = useState('');
  const [st, setSt] = useState(route.filter?.status ?? '');
  const [sort, setSort] = useState<Sort<OK>>({ k: 'at', d: -1 });
  const [page, setPage] = useState(1);
  const [exp, setExp] = useState(false);
  const rows = txs.filter((t) => (!q || `${t.order} ${t.customer.name}`.toLowerCase().includes(q.toLowerCase())) && (!st || orderStatus(t) === st)).sort(cmp<Txn>((t) => ({ at: t.at, gross: t.gross, net: oline(t).net }[sort.k]), sort.d));
  const shown = rows.slice((page - 1) * 10, page * 10);
  return (
    <FGate need={['tx']} what="view orders" title="Orders">
      <PageHead title="Orders" meta={<SampleTag />} description="Each order has exactly one payment transaction — they’re the same sale, counted once." actions={<><Button variant="outline" leftIcon="users" onClick={() => go({ page: 'fin', view: 'customers' })}>Customer purchase history</Button><Button variant="outline" leftIcon="download" onClick={() => setExp(true)}>Export</Button></>} />
      <PeriodBar showCur={false} />
      <div className="mb-3 flex flex-wrap gap-2"><SearchField value={q} onChange={(x) => { setQ(x); setPage(1); }} placeholder="Search order or customer" className="w-full sm:w-64" /><FSel label="Order status" value={st} onChange={(x) => { setSt(x); setPage(1); }} all="All order statuses" options={['Fulfilled', 'Awaiting payment', 'Payment failed', 'Refunded', 'Partially refunded', 'Disputed'].map((s) => ({ value: s, label: s }))} />{(q || st) && <Button variant="ghost" onClick={() => { setQ(''); setSt(''); }}>Reset filters</Button>}</div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={8} cols={10} /> : !all.length ? <NoFinanceData /> : !rows.length ? <NoResults q={q} filtered={!!st} onClear={() => { setQ(''); setSt(''); }} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[1240px] text-[13px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-3 py-2.5 text-start font-semibold">Order ID</th><SortTh k="at" label="Order date" sort={sort} setSort={setSort} />{['Customer', 'Product'].map((h) => <th key={h} className="px-3 py-2.5 text-start font-semibold">{h}</th>)}<SortTh k="gross" label="Gross" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-end font-semibold">Discount</th><th className="px-3 py-2.5 text-end font-semibold">Refund</th><SortTh k="net" label="Net amount" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-start font-semibold">Payment and order</th><th className="px-3 py-2.5"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{shown.map((t) => { const o = oline(t); return <tr key={t.order} className="border-b border-line last:border-0">
              <td className="px-3 py-2.5 font-mono text-[12px]">{t.order}</td><td className="px-3 py-2.5"><span className="block [white-space:nowrap]">{fmtD(t.at)}</span><span className="block text-[11px] tabular text-ink-3">{t.at.slice(11, 16)}</span></td><td className="px-3 py-2.5"><p className="max-w-[130px] truncate" title={t.customer.name}>{t.customer.name}</p></td><td className="px-3 py-2.5"><p className="max-w-[180px] truncate" title={prodOf(t.productId).title}>{prodOf(t.productId).title}</p><p className="text-[11px] text-ink-3">Qty {t.qty}</p></td>
              <td className="px-3 py-2.5 text-end tabular">{money(t.gross, t.currency)}</td><td className="px-3 py-2.5 text-end tabular">{t.discount ? money(-t.discount, t.currency) : '—'}</td><td className="px-3 py-2.5 text-end tabular">{o.refund ? money(-o.refund, t.currency) : '—'}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{isCaptured(t) ? money(o.eligible, t.currency) : '—'}</td>
              <td className="px-3 py-2.5"><span className="flex flex-col items-start gap-1"><TxBadge s={t.status} /><OrderBadge t={t} /></span></td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'fin', view: 'order', id: t.order })}>View</Button></td></tr>; })}</tbody></table></div>)}
        {!loading && rows.length > 10 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.ceil(rows.length / 10)} onPage={setPage} total={rows.length} pageSize={10} /></div>}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Net amount = gross − discount − refund (before platform commission), in the customer’s currency.</p>
      <ExportModal open={exp} onClose={() => setExp(false)} what="orders" />
    </FGate>
  );
}

/* ======================= 6 · Order details ======================= */
export function OrderDetails({ id }: { id?: string }) {
  const { all, go, cur, org } = useFa();
  const [drawer, setDrawer] = useState(false);
  const t = all.find((x) => x.order === id);
  if (!t) return <FGate need={['tx']} what="view orders" title="Order"><PageHead title="Order not found" back={{ label: 'Orders', onClick: () => go({ page: 'fin', view: 'orders' }) }} /><EmptyState icon="search" title="This order isn’t in your organization’s records" /></FGate>;
  const o = oline(t), s = sline(t); const p = prodOf(t.productId); const rf = refundsOf(org.id).filter((r) => r.txnId === t.id);
  return (
    <FGate need={['tx']} what="view orders" title="Order">
      <PageHead back={{ label: 'Orders', onClick: () => go({ page: 'fin', view: 'orders' }) }} title={`Order ${t.order}`} meta={<><OrderBadge t={t} /><SampleTag /></>} description={`${fmtDT(t.at)} UTC · ${t.customer.name}`} actions={<Button variant="outline" leftIcon="receipt" onClick={() => setDrawer(true)}>Transaction {t.id}</Button>} />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Order summary"><DL rows={[['Order ID', t.order], ['Order date', `${fmtDT(t.at)} UTC`], ['Order status', <OrderBadge t={t} />], ['Payment status', <TxBadge s={t.status} />], ['Quantity', `${t.qty}${t.qty > 1 ? ' seats' : ''}`], ['Settlement', <SettleBadge t={t} />]]} /></Panel>
          <Panel title="Product & access"><DL rows={[['Product', p.title], ['Product ID', p.prd ?? `${p.id} (not in the current catalogue)`], ['Type', p.type], ['Unit price', money(t.unit, t.currency)], ['Examination / package', examRefOf(t).label]]} /></Panel>
          <Panel title="Customer"><DL rows={[['Name', t.customer.name], ['Email', t.customer.email], ['Customer type', t.customer.type], ['Country', t.customer.country]]} /><Button size="sm" variant="ghost" className="mt-2" onClick={() => go({ page: 'fin', view: 'customers', id: t.customer.email })}>Purchase history with you</Button></Panel>
          <Panel title="Refund history">{rf.length ? <ul className="space-y-2">{rf.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line px-3 py-2 text-[13px]"><span><b>{r.id}</b> · {money(r.amount, r.currency)} · {r.reason}</span><span className="flex items-center gap-2"><RefundBadge s={r.status} /><Button size="sm" variant="ghost" onClick={() => go({ page: 'fin', view: 'refund', id: r.id })}>Open</Button></span></li>)}</ul> : <p className="text-[13px] text-ink-3">No refunds requested for this order.</p>}</Panel>
        </div>
        <aside className="space-y-4">
          <Panel title={`Pricing breakdown (${t.currency})`}>{isCaptured(t) ? <Breakdown cur={t.currency} rows={[{ label: `Unit price × ${t.qty}`, value: o.gross }, { label: `Discount${t.coupon ? ` (${t.coupon})` : ''}`, value: o.discount, op: '−' }, { label: 'Refunds', value: o.refund, op: '−' }, { label: 'Eligible sales', value: o.eligible, op: '=', strong: true }, { label: 'Platform commission', value: o.commission, op: '−', note: t.rateText }, { label: 'Net Academy earnings', value: o.net, op: '=', strong: true }]} /> : <Alert tone="info" title="Not paid">{t.failure ?? 'Payment not captured yet.'}</Alert>}
            {t.currency !== cur && isCaptured(t) && <p className="mt-2 text-[12px] text-ink-3">Settles as {money(s.net, cur)} at the recorded rate {t.fxSettle}.</p>}
            {t.tax > 0 && <p className="mt-1 text-[12px] text-ink-3">Plus {money(t.tax, t.currency)} tax collected by VCS (not Academy revenue).</p>}</Panel>
          <Panel title="Payment information"><DL cols={1} rows={[['Method', t.method], ['Reference', t.ref], ['Related transaction', t.id]]} /><p className="mt-2 text-[12px] text-ink-3">Card and bank details are never shown to Academies.</p></Panel>
          <Panel title="Order timeline"><Timeline items={[{ id: '1', at: t.at, actor: t.customer.name, text: 'Order placed', icon: 'cart', tone: 'neutral' }, { id: '2', at: t.at, actor: 'Payment provider', text: t.status === 'Failed' ? 'Payment failed' : t.status === 'Pending' ? 'Awaiting capture' : 'Payment captured', icon: t.status === 'Failed' ? 'x-circle' : 'check-circle', tone: t.status === 'Failed' ? 'error' : 'success' },
            ...(isCaptured(t) ? [{ id: '3', at: t.at, actor: 'VCS', text: t.qty > 1 ? `${t.qty} seats issued to the organization` : 'Exam access granted', icon: 'key' as IconName, tone: 'brand' as const }] : []), ...rf.map((r) => ({ id: r.id, at: `${r.decided ?? r.requested}T12:00`, actor: 'VCS Finance', text: `Refund ${r.status.toLowerCase()}`, icon: 'refresh' as IconName, tone: 'warning' as const }))]} /></Panel>
        </aside>
      </div>
      <TxnDrawer t={drawer ? t : null} onClose={() => setDrawer(false)} />
    </FGate>
  );
}

/* ======================= 7 · Customer purchase history ======================= */
export function CustomerHistory({ id }: { id?: string }) {
  const { all, go, M, org } = useFa();
  const [q, setQ] = useState(''); const [type, setType] = useState('');
  const [sel, setSel] = useState<string | null>(id ?? null);
  const [page, setPage] = useState(1);
  const cs = customersOf(all);
  const rows = cs.filter((c) => (!q || `${c.name} ${c.email}`.toLowerCase().includes(q.toLowerCase())) && (!type || c.type === type));
  const cur = cs.find((c) => c.key === sel);
  const rfs = refundsOf(org.id);
  return (
    <FGate need={['tx']} what="view customer purchase history" title="Customer purchase history">
      <PageHead back={{ label: 'Orders', onClick: () => go({ page: 'fin', view: 'orders' }) }} title="Customer purchase history" meta={<SampleTag />} description="Purchases made with your organization only. Spending is shown in the settlement currency at recorded rates." />
      <Alert tone="info" title="Limited personal data">You see a customer’s name, email and country for orders with you. Payment credentials, addresses and purchases from other Academies are never shown.</Alert>
      <div className="mb-3 mt-4 flex flex-wrap gap-2"><SearchField value={q} onChange={(x) => { setQ(x); setPage(1); }} placeholder="Search name or email" className="w-full sm:w-64" /><FSel label="Customer type" value={type} onChange={setType} all="All customers" options={[{ value: 'Candidate', label: 'Individual candidates' }, { value: 'Corporate', label: 'Corporate buyers' }]} /></div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {!all.length ? <NoFinanceData /> : !rows.length ? <NoResults q={q} filtered={!!type} onClear={() => { setQ(''); setType(''); }} /> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Customer', 'Email', 'Purchases', 'Total spending', 'Last purchase', 'Refunds', ''].map((h, i) => <th key={h || i} scope="col" className={cx('px-3 py-2.5 font-semibold', i === 2 || i === 3 ? 'text-end' : 'text-start')}>{h || <span className="sr-only">Action</span>}</th>)}</tr></thead>
          <tbody>{rows.slice((page - 1) * 10, page * 10).map((c) => <tr key={c.key} className="border-b border-line last:border-0"><td className="px-3 py-2.5"><p className="font-medium">{c.name}</p><p className="text-[11px] text-ink-3">{c.type} · {c.country}</p></td><td className="px-3 py-2.5 text-ink-2">{c.email}</td><td className="px-3 py-2.5 text-end tabular">{c.purchases}</td><td className="px-3 py-2.5 text-end tabular">{M(c.spend)}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(c.last)}</td><td className="px-3 py-2.5">{c.refunds || '—'}</td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => setSel(c.key)}>History</Button></td></tr>)}</tbody></table></div>}
        {rows.length > 10 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.ceil(rows.length / 10)} onPage={setPage} total={rows.length} pageSize={10} /></div>}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Spending = eligible sales (after discounts and refunds), before platform commission.</p>
      <Drawer open={!!cur} onClose={() => setSel(null)} width="max-w-xl" title={cur?.name ?? ''} description={cur ? `${cur.type} · ${cur.country}` : ''} footer={<Button onClick={() => setSel(null)}>Close</Button>}>
        {cur && <div className="space-y-4">
          <DL cols={2} rows={[['Email', cur.email], ['Total purchases', `${cur.purchases}`], ['Total spending with you', M(cur.spend)], ['First purchase', fmtD(cur.first)], ['Last purchase', fmtD(cur.last)], ['Refunds', `${cur.refunds}`]]} />
          <div><h3 className="mb-2 text-[14px] font-semibold">Purchased products</h3><ul className="space-y-2">{[...cur.txs].reverse().map((t) => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line px-3 py-2 text-[13px]"><span><span className="font-medium">{prodOf(t.productId).title}</span><span className="block text-[12px] text-ink-3">{fmtD(t.at)} · {t.order} · {t.qty > 1 ? `${t.qty} seats · ` : ''}{money(t.gross - t.discount, t.currency)}</span></span><span className="flex items-center gap-2"><TxBadge s={t.status} /><Button size="sm" variant="ghost" onClick={() => go({ page: 'fin', view: 'order', id: t.order })}>Order</Button></span></li>)}</ul></div>
          <div><h3 className="mb-2 text-[14px] font-semibold">Refund history</h3>{rfs.filter((r) => cur.txs.some((t) => t.id === r.txnId)).length ? <ul className="space-y-1 text-[13px]">{rfs.filter((r) => cur.txs.some((t) => t.id === r.txnId)).map((r) => <li key={r.id} className="flex items-center justify-between gap-2"><span>{r.id} · {money(r.amount, r.currency)}</span><RefundBadge s={r.status} /></li>)}</ul> : <p className="text-[13px] text-ink-3">No refunds.</p>}</div>
        </div>}
      </Drawer>
    </FGate>
  );
}
export { maskEmail };
