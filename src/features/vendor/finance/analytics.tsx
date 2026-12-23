/* VCS · M11 · Sales analytics & breakdown, product performance / details / comparison, exam performance, customer analytics.
   Sales figures come from the transaction ledger. Traffic (visits, views) is illustrative. Exam attempts are a separate,
   demonstration dataset — attempts are not purchases. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Select, cx, focusRing } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { PageHead, Panel, SampleTag, fmtD } from '@/features/vendor/organization/kit';
import { FSel } from '@/features/vendor/examinations/home';
import { money } from '@/data/domain/platformFinance';
import { CURS, EXAM_PERF, REGION, bucketLabel, customersOf, defaultGran, figs, inRange, isCaptured, pct, prevRange, prodOf, prodsOf, r2, series, sline, sum, type Gran, type Txn } from '@/data/domain/vendorFinance';
import { CurrencyNote, FGate, FKpi, NoFinanceData, PeriodBar, Spark, useFa } from '@/features/vendor/finance/kit';
import { GRAN_LABEL } from '@/features/vendor/finance/finance';

/* Illustrative traffic: deterministic multiples of real orders, always labelled as illustrative. */
const VIEW_X: Record<string, number> = { 'p-csa-mock': 16.4, 'p-csa-bundle': 21.8, 'p-cap-sim': 27.5 };
const viewsOf = (pid: string, orders: number) => Math.round(orders * (VIEW_X[pid] ?? 20));
const CATEGORY: Record<string, string> = { 'p-csa-mock': 'Cloud security', 'p-csa-bundle': 'Cloud security', 'p-cap-sim': 'Cloud architecture' };
const Illus = () => <Badge tone="warning">Illustrative</Badge>;

/* ======================= 21 · Sales analytics ======================= */
export function SalesAnalytics() {
  const { txs, all, range, M, cur, go, org } = useFa();
  const [gran, setGran] = useState<Gran>(defaultGran(range));
  const f = figs(txs); const p = figs(all.filter((t) => inRange(t.at, prevRange(range))));
  const cs = customersOf(txs); const repeat = cs.length ? r2((cs.filter((c) => c.purchases > 1).length / cs.length) * 100) : 0;
  const prods = prodsOf(org.id);
  const views = sum(prods.map((x) => viewsOf(x.id, figs(txs.filter((t) => t.productId === x.id)).orders)));
  const visits = Math.round(views * 2.6), checkout = Math.round(f.orders * 1.9) + (txs.length - f.orders);
  const conv = visits ? r2((f.orders / visits) * 100) : 0;
  const aov = f.orders ? r2(f.eligible / f.orders) : 0, paov = p.orders ? r2(p.eligible / p.orders) : 0;
  const sg = series(all, range, gran, (t) => sline(t).gross); const sp = series(all, prevRange(range), gran, (t) => sline(t).gross);
  const so = series(all, range, gran, (t) => (isCaptured(t) ? 1 : 0));
  const funnel = [{ k: 'Marketplace visits', v: visits, illus: true }, { k: 'Product page views', v: views, illus: true }, { k: 'Checkouts started', v: checkout, illus: true }, { k: 'Purchases', v: f.orders, illus: false }];
  return (
    <FGate need={['an', 'dash']} what="view sales analytics" title="Sales analytics">
      <PageHead title="Sales analytics" meta={<SampleTag />} description="How your products are selling. Revenue figures come from your transactions; traffic figures are illustrative." actions={<Button variant="outline" leftIcon="chart" onClick={() => go({ page: 'an', view: 'breakdown' })}>Sales breakdown</Button>} />
      <PeriodBar gran={gran} setGran={setGran} />
      {!all.length ? <NoFinanceData /> : <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <FKpi label="Total sales" value={M(f.gross)} icon="trending-up" delta={pct(f.gross, p.gross)} spark={sg.values} hint="Gross sales" />
          <FKpi label="Orders" value={`${f.orders}`} icon="cart" delta={pct(f.orders, p.orders)} spark={so.values} hint={`${f.units} units`} />
          <FKpi label="Average order value" value={M(aov)} icon="receipt" delta={pct(aov, paov)} hint="Eligible sales ÷ orders" />
          <FKpi label="Conversion rate" value={`${conv}%`} icon="target" tone="warning" hint="Illustrative — purchases ÷ illustrative visits" />
          <FKpi label="Refund rate" value={`${f.orders ? r2((f.refunded / f.orders) * 100) : 0}%`} icon="refresh" tone="warning" invert delta={pct(f.refunded, p.refunded)} hint={`${f.refunded} of ${f.orders} orders`} />
          <FKpi label="Revenue growth" value={`${pct(f.eligible, p.eligible) ?? 0}%`} icon="trending-up" tone="success" hint="Eligible sales vs the previous period" />
          <FKpi label="Repeat purchase rate" value={`${repeat}%`} icon="users" tone="info" hint={`${cs.filter((c) => c.purchases > 1).length} of ${cs.length} customers bought more than once`} />
        </div>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="min-w-0"><ChartCard title="Sales trend" subtitle={`${GRAN_LABEL[gran]} gross sales · ${cur} · compared with the previous period`} legend={[{ name: 'This period', color: SERIES[0] }, { name: 'Previous period', color: SERIES[2] }]} table={{ head: ['Period', 'This period', 'Previous period'], rows: sg.labels.map((l, i) => [l, M(sg.values[i]), M(sp.values[i] ?? 0)]) }}>
            {sg.labels.length > 1 ? <LineMultiples labels={sg.labels} format={(n) => M(n)} panels={[{ name: 'This period', color: SERIES[0], values: sg.values }, { name: 'Previous period', color: SERIES[2], values: sg.labels.map((_, i) => sp.values[i] ?? 0) }]} /> : <EmptyState compact icon="chart" title="Choose a longer period" />}
          </ChartCard><CurrencyNote /></div>
          <Panel title="Sales funnel" actions={<Illus />}>
            <ol className="space-y-2">{funnel.map((s, i) => <li key={s.k}><div className="flex items-center justify-between text-[13px]"><span>{s.k}{s.illus ? <span className="text-ink-3"> *</span> : ''}</span><span className="font-semibold tabular">{s.v.toLocaleString('en-GB')}{i ? <span className="ms-2 font-normal text-ink-3">{funnel[i - 1].v ? r2((s.v / funnel[i - 1].v) * 100) : 0}%</span> : ''}</span></div><div className="mt-1 h-2.5 rounded-full bg-surface-2"><div className="h-2.5 rounded-full" style={{ width: `${Math.max(2, (s.v / (funnel[0].v || 1)) * 100)}%`, background: s.illus ? SERIES[2] : SERIES[0] }} /></div></li>)}</ol>
            <p className="mt-3 text-[12px] text-ink-3">* Illustrative traffic for demonstration — VCS doesn’t yet record visits. Purchases are your actual paid orders.</p>
          </Panel>
        </div>
      </>}
    </FGate>
  );
}

/* ======================= 22 · Sales breakdown ======================= */
const DIMS = [{ value: 'product', label: 'Product' }, { value: 'type', label: 'Product type' }, { value: 'industry', label: 'Industry' }, { value: 'category', label: 'Certification category' }, { value: 'region', label: 'Country / region' }, { value: 'currency', label: 'Currency' }];
export function SalesBreakdown() {
  const { txs, all, M, cur, go } = useFa();
  const [dim, setDim] = useState('product'); const [geo, setGeo] = useState<'region' | 'country'>('region');
  const key = (t: Txn) => (dim === 'product' ? prodOf(t.productId).title : dim === 'type' ? t.productType : dim === 'industry' ? t.industry : dim === 'category' ? CATEGORY[t.productId] ?? 'Other' : dim === 'region' ? (geo === 'region' ? REGION[t.customer.country] ?? 'Other' : t.customer.country) : t.currency);
  const groups = [...new Set(txs.filter(isCaptured).map(key))].map((k) => ({ k, f: figs(txs.filter((t) => key(t) === k)) })).sort((a, b) => b.f.gross - a.f.gross);
  const tot = figs(txs);
  return (
    <FGate need={['an', 'dash']} what="view sales analytics" title="Sales breakdown">
      <PageHead back={{ label: 'Sales analytics', onClick: () => go({ page: 'an', view: 'sales' }) }} title="Sales breakdown" meta={<SampleTag />} description="Split your sales by product, market and currency." />
      <PeriodBar extra={<div className="w-full sm:w-56"><label htmlFor="an-dim" className="sr-only">Break down by</label><Select id="an-dim" value={dim} onChange={setDim} options={DIMS.map((d) => ({ ...d, label: `By ${d.label.toLowerCase()}` }))} /></div>} />
      {!all.length ? <NoFinanceData /> : dim === 'currency' ? (
        <div className="space-y-4">
          <Alert tone="info" title="Currencies are shown separately">Each currency is totalled in its own currency. The settlement column converts each transaction once at the rate recorded when it was paid ({cur}); no other exchange rate is used.</Alert>
          <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card"><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Currency', 'Orders', 'Gross (original)', 'Eligible (original)', 'Net earnings (original)', `Net earnings in ${cur}`].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody>{CURS.map((c) => ({ c, o: figs(txs, c), s: figs(txs.filter((t) => t.currency === c)) })).filter((x) => x.o.orders).map(({ c, o, s }) => <tr key={c} className="border-b border-line"><th scope="row" className="px-3 py-2.5 text-start">{c}</th><td className="px-3 py-2.5 text-end tabular">{o.orders}</td><td className="px-3 py-2.5 text-end tabular">{money(o.gross, c)}</td><td className="px-3 py-2.5 text-end tabular">{money(o.eligible, c)}</td><td className="px-3 py-2.5 text-end tabular">{money(o.net, c)}</td><td className="px-3 py-2.5 text-end tabular">{M(s.net)}</td></tr>)}
              <tr className="bg-surface-2 font-semibold"><th scope="row" className="px-3 py-2.5 text-start">Total</th><td className="px-3 py-2.5 text-end tabular">{tot.orders}</td><td className="px-3 py-2.5 text-end text-ink-3">Not added — mixed currencies</td><td className="px-3 py-2.5 text-end text-ink-3">—</td><td className="px-3 py-2.5 text-end text-ink-3">—</td><td className="px-3 py-2.5 text-end tabular">{M(tot.net)}</td></tr></tbody></table></div></div>
        </div>
      ) : (
        <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <ChartCard title={`Gross sales by ${DIMS.find((d) => d.value === dim)!.label.toLowerCase()}`} subtitle={cur} controls={dim === 'region' ? <div role="tablist" aria-label="Geography level" className="inline-flex rounded-control border border-line p-0.5">{(['region', 'country'] as const).map((k) => <button key={k} role="tab" aria-selected={geo === k} onClick={() => setGeo(k)} className={cx('rounded-[6px] px-2.5 py-1 text-[12px] font-medium cursor-pointer', focusRing, geo === k ? 'bg-brand-dark text-white' : 'text-ink-2')}>{k === 'region' ? 'Region' : 'Country'}</button>)}</div> : undefined} table={{ head: ['Group', 'Gross sales'], rows: groups.map((g) => [g.k, M(g.f.gross)]) }}>
            <HBarList items={groups.map((g) => ({ k: g.k, v: g.f.gross }))} format={(n) => M(n)} />
          </ChartCard>
          <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card"><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Group', 'Orders', 'Gross sales', 'Share', 'Refunds', 'Net earnings'].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody>{groups.map((g) => <tr key={g.k} className="border-b border-line"><th scope="row" className="max-w-[240px] px-3 py-2.5 text-start font-medium">{g.k}</th><td className="px-3 py-2.5 text-end tabular">{g.f.orders}</td><td className="px-3 py-2.5 text-end tabular">{M(g.f.gross)}</td><td className="px-3 py-2.5 text-end tabular">{tot.gross ? r2((g.f.gross / tot.gross) * 100) : 0}%</td><td className="px-3 py-2.5 text-end tabular">{M(g.f.refund)}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{M(g.f.net)}</td></tr>)}
              <tr className="bg-surface-2 font-semibold"><th scope="row" className="px-3 py-2.5 text-start">Total</th><td className="px-3 py-2.5 text-end tabular">{tot.orders}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.gross)}</td><td className="px-3 py-2.5 text-end">100%</td><td className="px-3 py-2.5 text-end tabular">{M(tot.refund)}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.net)}</td></tr></tbody></table></div>
            <p className="px-4 py-2 text-[12px] text-ink-3">Amounts in {cur} at each transaction’s recorded rate.{dim === 'industry' ? ' All your products are in one industry.' : ''}</p></div>
        </div>
      )}
    </FGate>
  );
}

/* ======================= 23 · Product performance ======================= */
const prodRow = (pid: string, txs: Txn[]) => { const f = figs(txs.filter((t) => t.productId === pid)); const views = viewsOf(pid, f.orders); return { f, views, conv: views ? r2((f.orders / views) * 100) : 0, refundRate: f.orders ? r2((f.refunded / f.orders) * 100) : 0 }; };
export function ProductPerformance() {
  const { txs, all, org, can, M, go, range } = useFa();
  const [sel, setSel] = useState<string[]>([]);
  const prods = prodsOf(org.id);
  const money_ = can.dash;
  return (
    <FGate need={['an']} what="view product analytics" title="Product performance">
      <PageHead title="Product performance" meta={<SampleTag />} description="Views, orders and revenue for each of your products." actions={<Button variant="outline" leftIcon="layers" disabled={sel.length < 2} onClick={() => go({ page: 'an', view: 'compare', filter: { ids: sel.join(',') } })}>Compare {sel.length >= 2 ? `(${sel.length})` : ''}</Button>} />
      <PeriodBar showCur={money_} />
      {!money_ && <div className="mb-3"><Alert tone="info" title="Revenue hidden">Your role doesn’t include “View finance dashboard”, so revenue columns are hidden. Views, orders and conversion are shown.</Alert></div>}
      {!all.length ? <NoFinanceData /> : <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card"><div className="overflow-x-auto"><table className="w-full min-w-[1080px] text-[13px]">
        <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="w-10 px-3 py-2.5"><span className="sr-only">Select to compare</span></th>{['Product', 'Type', 'Views *', 'Orders', 'Units', 'Conversion *', ...(money_ ? ['Gross revenue', 'Refunds', 'Net earnings'] : []), 'Trend', ''].map((h, i) => <th key={h || i} scope="col" className={cx('px-3 py-2.5 font-semibold', i < 2 || h === 'Trend' || !h ? 'text-start' : 'text-end')}>{h || <span className="sr-only">Action</span>}</th>)}</tr></thead>
        <tbody>{prods.map((p) => { const r = prodRow(p.id, txs); const tr = series(all, range, defaultGran(range) === 'day' ? 'week' : 'month', (t) => (t.productId === p.id && isCaptured(t) ? t.qty : 0)); return <tr key={p.id} className="border-b border-line last:border-0">
          <td className="px-3 py-2.5"><Checkbox checked={sel.includes(p.id)} onChange={(v) => setSel(v ? [...sel, p.id].slice(-3) : sel.filter((x) => x !== p.id))} label={<span className="sr-only">Compare {p.title}</span>} /></td>
          <td className="px-3 py-2.5"><button onClick={() => go({ page: 'an', view: 'product', id: p.id })} className={cx('max-w-[260px] text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.title}</button></td><td className="px-3 py-2.5 text-ink-2">{p.type}</td>
          <td className="px-3 py-2.5 text-end tabular">{r.views.toLocaleString('en-GB')}</td><td className="px-3 py-2.5 text-end tabular">{r.f.orders}</td><td className="px-3 py-2.5 text-end tabular">{r.f.units}</td><td className="px-3 py-2.5 text-end tabular">{r.conv}%</td>
          {money_ && <><td className="px-3 py-2.5 text-end tabular">{M(r.f.gross)}</td><td className="px-3 py-2.5 text-end tabular">{M(r.f.refund)}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{M(r.f.net)}</td></>}
          <td className="px-3 py-2.5"><Spark values={tr.values} /></td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'an', view: 'product', id: p.id })}>Details</Button></td></tr>; })}</tbody></table></div>
        <p className="px-4 py-2 text-[12px] text-ink-3">* Views and conversion are illustrative. Select 2–3 products to compare. Trend shows units sold.</p></div>}
    </FGate>
  );
}

/* ======================= 24 · Product performance details ======================= */
export function ProductDetails({ id }: { id?: string }) {
  const { txs, all, org, can, M, cur, go, range } = useFa();
  const p = prodsOf(org.id).find((x) => x.id === id);
  if (!p) return <FGate need={['an']} what="view product analytics" title="Product"><PageHead title="Product not found" back={{ label: 'Product performance', onClick: () => go({ page: 'an', view: 'products' }) }} /><EmptyState icon="search" title="This product isn’t in your organization’s catalogue" /></FGate>;
  const gran: Gran = defaultGran(range) === 'day' ? 'week' : 'month';
  const r = prodRow(p.id, txs); const mine = txs.filter((t) => t.productId === p.id && isCaptured(t));
  const s1 = series(all.filter((t) => t.productId === p.id), range, gran, (t) => (isCaptured(t) ? t.qty : 0));
  const s2 = series(all.filter((t) => t.productId === p.id), range, gran, (t) => sline(t).net);
  const byType = ['Candidate', 'Corporate'].map((k) => ({ k: k === 'Candidate' ? 'Individual candidates' : 'Corporate buyers', v: mine.filter((t) => t.customer.type === k).length }));
  const byRegion = [...new Set(mine.map((t) => REGION[t.customer.country] ?? 'Other'))].map((k) => ({ k, v: mine.filter((t) => (REGION[t.customer.country] ?? 'Other') === k).length })).sort((a, b) => b.v - a.v);
  const others = prodsOf(org.id).map((x) => ({ x, r: prodRow(x.id, txs) }));
  return (
    <FGate need={['an']} what="view product analytics" title="Product">
      <PageHead back={{ label: 'Product performance', onClick: () => go({ page: 'an', view: 'products' }) }} title={p.title} meta={<><Badge tone="neutral">{p.type}</Badge><SampleTag /></>} description={p.prd ? `${p.prd} · ${CATEGORY[p.id]}` : 'Sold earlier; no longer in the current catalogue'}
        actions={p.prd ? <Button variant="outline" leftIcon="external" onClick={() => go({ page: 'mk', view: 'product', id: p.prd })}>Open product page</Button> : undefined} />
      <PeriodBar showCur={can.dash} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <FKpi label="Purchases" value={`${r.f.orders}`} icon="cart" hint={`${r.f.units} units`} />
        <FKpi label="Conversion rate" value={`${r.conv}%`} icon="target" tone="warning" hint="Illustrative views" />
        <FKpi label="Refund rate" value={`${r.refundRate}%`} icon="refresh" tone="warning" hint={`${r.f.refunded} refunded orders`} />
        {can.dash ? <FKpi label="Net earnings" value={M(r.f.net)} icon="wallet" tone="success" hint={`Gross ${M(r.f.gross)}`} /> : <FKpi label="Revenue" value="Hidden" icon="lock" tone="neutral" hint="Needs “View finance dashboard”" />}
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <ChartCard title="Units sold" subtitle={GRAN_LABEL[gran]} table={{ head: ['Period', 'Units'], rows: s1.labels.map((l, i) => [l, s1.values[i]]) }}><GroupedBars labels={s1.labels} series={[{ name: 'Units', color: SERIES[0], values: s1.values }]} /></ChartCard>
        {can.dash ? <ChartCard title="Net earnings" subtitle={`${GRAN_LABEL[gran]} · ${cur}`} table={{ head: ['Period', 'Net earnings'], rows: s2.labels.map((l, i) => [l, M(s2.values[i])]) }}>{s2.labels.length > 1 ? <LineMultiples labels={s2.labels} format={(n) => M(n)} panels={[{ name: 'Net earnings', color: SERIES[1], values: s2.values }]} /> : <EmptyState compact icon="chart" title="Choose a longer period" />}</ChartCard> : <Panel title="Net earnings"><p className="text-[13px] text-ink-3">Hidden for your role.</p></Panel>}
        <ChartCard title="Customer distribution" subtitle="Orders by buyer type and region" table={{ head: ['Group', 'Orders'], rows: [...byType, ...byRegion].map((x) => [x.k, x.v]) }}><HBarList items={byType} color={SERIES[1]} /><div className="mt-3 border-t border-line pt-3"><HBarList items={byRegion} /></div></ChartCard>
        <Panel title="Compared with your other products" pad={false}><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Product', 'Orders', 'Conversion *', 'Refund rate', ...(can.dash ? ['Net'] : [])].map((h, i) => <th key={h} className={cx('px-3 py-2.5 font-semibold', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
          <tbody>{others.map(({ x, r: o }) => <tr key={x.id} className={cx('border-b border-line last:border-0', x.id === p.id && 'bg-brand-50/50 font-medium')}><th scope="row" className="max-w-[220px] px-3 py-2 text-start font-normal">{x.title}{x.id === p.id && <span className="ms-1 text-[11px] text-ink-3">(this)</span>}</th><td className="px-3 py-2 text-end tabular">{o.f.orders}</td><td className="px-3 py-2 text-end tabular">{o.conv}%</td><td className="px-3 py-2 text-end tabular">{o.refundRate}%</td>{can.dash && <td className="px-3 py-2 text-end tabular">{M(o.f.net)}</td>}</tr>)}</tbody></table></div></Panel>
      </div>
    </FGate>
  );
}

/* ======================= 25 · Product comparison ======================= */
export function ProductComparison() {
  const { txs, org, can, M, cur, go, route } = useFa();
  const prods = prodsOf(org.id);
  const [ids, setIds] = useState<string[]>(route.filter?.ids ? route.filter.ids.split(',') : prods.slice(0, 3).map((p) => p.id));
  const rows = ids.map((id) => ({ p: prods.find((x) => x.id === id)!, r: prodRow(id, txs) })).filter((x) => x.p);
  const metrics: [string, (r: ReturnType<typeof prodRow>) => string, boolean][] = [['Views *', (r) => r.views.toLocaleString('en-GB'), false], ['Purchases', (r) => `${r.f.orders}`, false], ['Conversion *', (r) => `${r.conv}%`, false], ['Refund rate', (r) => `${r.refundRate}%`, false], ['Gross revenue', (r) => M(r.f.gross), true], ['Net earnings', (r) => M(r.f.net), true]];
  return (
    <FGate need={['an']} what="compare products" title="Product comparison">
      <PageHead back={{ label: 'Product performance', onClick: () => go({ page: 'an', view: 'products' }) }} title="Product comparison" meta={<SampleTag />} description="Compare up to three of your products side by side." />
      <PeriodBar showCur={can.dash} />
      <div className="mb-4 flex flex-wrap gap-3 rounded-card border border-line bg-surface p-3 shadow-card">{prods.map((p) => <Checkbox key={p.id} checked={ids.includes(p.id)} disabled={!ids.includes(p.id) && ids.length >= 3} onChange={(v) => setIds(v ? [...ids, p.id] : ids.filter((x) => x !== p.id))} label={p.title} />)}</div>
      {rows.length < 2 ? <EmptyState icon="layers" title="Select at least two products" /> : <>
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card"><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-3 py-2.5 text-start font-semibold">Metric</th>{rows.map(({ p }, i) => <th key={p.id} scope="col" className="px-3 py-2.5 text-end font-semibold"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: SERIES[i] }} />{p.title}</span></th>)}</tr></thead>
          <tbody>{metrics.filter((m) => !m[2] || can.dash).map(([k, fn]) => <tr key={k} className="border-b border-line last:border-0"><th scope="row" className="px-3 py-2.5 text-start font-medium">{k}</th>{rows.map(({ p, r }) => <td key={p.id} className="px-3 py-2.5 text-end tabular">{fn(r)}</td>)}</tr>)}</tbody></table></div>
          <p className="px-4 py-2 text-[12px] text-ink-3">* Illustrative.{can.dash ? ` Money in ${cur}.` : ' Revenue rows hidden for your role.'}</p></div>
        <div className="mt-4"><ChartCard title="Purchases and refunds" legend={rows.map(({ p }, i) => ({ name: p.title, color: SERIES[i] }))} table={{ head: ['Metric', ...rows.map(({ p }) => p.title)], rows: [['Purchases', ...rows.map(({ r }) => r.f.orders)], ['Refunded orders', ...rows.map(({ r }) => r.f.refunded)]] }}>
          <GroupedBars labels={['Purchases', 'Refunded orders']} series={rows.map(({ p, r }, i) => ({ name: p.title, color: SERIES[i], values: [r.f.orders, r.f.refunded] }))} />
        </ChartCard></div>
      </>}
    </FGate>
  );
}

/* ======================= 26 · Exam performance ======================= */
export function ExamPerformance() {
  const { org, go, dataMode } = useFa();
  const data = dataMode === 'empty' ? [] : EXAM_PERF[org.id] ?? [];
  const [ex, setEx] = useState(''); const [prod, setProd] = useState(''); const [cat, setCat] = useState(''); const [period, setPeriod] = useState('all');
  const rows = data.filter((e) => (!ex || e.examId === ex) && (!prod || e.product.includes(prod)) && (!cat || e.category === cat));
  const months = [...new Set(data.flatMap((e) => e.months))].sort().filter((m) => period === 'all' || (period === '3m' ? m >= '2026-10' : m >= '2026-12'));
  const att = (e: typeof data[number]) => sum(e.months.map((m, i) => (months.includes(m) ? e.attempts[i] : 0)));
  return (
    <FGate need={['an', 'exam']} what="view exam performance" title="Exam performance">
      <PageHead title="Exam performance" meta={<Badge tone="warning">Demonstration data</Badge>} description="How candidates engage with your examinations. This is separate from sales: one purchase can include many attempts, and attempts can come from free practice." actions={<Button variant="outline" leftIcon="clipboard" onClick={() => go({ page: 'em', view: 'list' })}>Examinations</Button>} />
      <Alert tone="info" title="Attempts are not purchases">Attempt counts include retakes and free practice. Don’t compare them with order counts. Scores are practice indicators and don’t predict results in any official certification.</Alert>
      <div className="my-4 flex flex-wrap gap-2 rounded-card border border-line bg-surface p-3 shadow-card">
        <FSel label="Exam" value={ex} onChange={setEx} all="All exams" options={data.map((e) => ({ value: e.examId, label: `${e.examId} · ${e.title}` }))} />
        <FSel label="Product" value={prod} onChange={setProd} all="All products" options={['PRD-NW-001', 'PRD-NW-002', 'PRD-NW-003'].map((p) => ({ value: p, label: p }))} />
        <FSel label="Category" value={cat} onChange={setCat} all="All categories" options={[...new Set(data.map((e) => e.category))].map((c) => ({ value: c, label: c }))} />
        <div className="w-full sm:w-52"><label htmlFor="ep-period" className="sr-only">Period</label><Select id="ep-period" value={period} onChange={setPeriod} options={[{ value: 'all', label: 'Since publication' }, { value: '3m', label: 'Last 3 months' }, { value: '1m', label: 'This month (to 18 Dec)' }]} /></div>
        {(ex || prod || cat) && <Button variant="ghost" onClick={() => { setEx(''); setProd(''); setCat(''); }}>Reset filters</Button>}
      </div>
      {!data.length ? <EmptyState icon="clipboard" title="No exam activity yet" body="Performance appears once candidates attempt a published examination." /> : !rows.length ? <EmptyState icon="search" title="No exams match these filters" action={<Button variant="outline" onClick={() => { setEx(''); setProd(''); setCat(''); }}>Reset filters</Button>} /> : <>
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card"><div className="overflow-x-auto"><table className="w-full min-w-[1080px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Exam', 'Related product', 'Attempts', 'Unique candidates', 'Completed', 'Avg score', 'Pass rate', 'Avg time', 'Feedback'].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i < 2 ? 'text-start' : 'text-end')}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((e) => { const a = att(e); return <tr key={e.examId} className="border-b border-line last:border-0"><th scope="row" className="max-w-[260px] px-3 py-2.5 text-start font-medium">{e.title}<span className="block font-mono text-[11px] font-normal text-ink-3">{e.examId}</span></th><td className="px-3 py-2.5 text-ink-2">{e.product}</td><td className="px-3 py-2.5 text-end tabular">{a.toLocaleString('en-GB')}</td><td className="px-3 py-2.5 text-end tabular">{period === 'all' ? e.candidates.toLocaleString('en-GB') : '—'}</td><td className="px-3 py-2.5 text-end tabular">{Math.round((a * e.completedPct) / 100).toLocaleString('en-GB')} ({e.completedPct}%)</td><td className="px-3 py-2.5 text-end tabular">{e.avg[e.avg.length - 1]}%</td><td className="px-3 py-2.5 text-end tabular">{e.pass}%</td><td className="px-3 py-2.5 text-end tabular">{e.minutes} min</td><td className="px-3 py-2.5 text-end"><span className="inline-flex items-center gap-1"><Icon name="star" size={13} className="text-warning-700" />{e.rating} <span className="text-ink-3">({e.ratings})</span></span></td></tr>; })}</tbody></table></div>
          {period !== 'all' && <p className="px-4 py-2 text-[12px] text-ink-3">Unique candidates are only counted since publication.</p>}</div>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
          <ChartCard title="Attempts over time" legend={rows.map((e, i) => ({ name: e.examId, color: SERIES[i] }))} table={{ head: ['Month', ...rows.map((e) => e.examId)], rows: months.map((m) => [bucketLabel(m, 'month'), ...rows.map((e) => e.attempts[e.months.indexOf(m)] ?? 0)]) }}>
            <GroupedBars labels={months.map((m) => bucketLabel(m, 'month'))} series={rows.map((e, i) => ({ name: e.examId, color: SERIES[i], values: months.map((m) => e.attempts[e.months.indexOf(m)] ?? 0) }))} />
          </ChartCard>
          <ChartCard title="Average score trend" subtitle="Percent" legend={rows.map((e, i) => ({ name: e.examId, color: SERIES[i] }))} table={{ head: ['Month', ...rows.map((e) => e.examId)], rows: months.map((m) => [bucketLabel(m, 'month'), ...rows.map((e) => e.avg[e.months.indexOf(m)] ?? '—')]) }}>
            {months.length > 1 ? <LineMultiples labels={months.map((m) => bucketLabel(m, 'month'))} format={(n) => `${n}%`} panels={rows.map((e, i) => ({ name: e.examId, color: SERIES[i], values: months.map((m) => e.avg[e.months.indexOf(m)] ?? e.avg[0]) }))} /> : <EmptyState compact icon="chart" title="Choose a longer period" />}
          </ChartCard>
          <ChartCard title="Completion and pass / fail" subtitle="Share of attempts" table={{ head: ['Exam', 'Completed', 'Passed', 'Failed'], rows: rows.map((e) => [e.examId, `${e.completedPct}%`, `${e.pass}%`, `${100 - e.pass}%`]) }}>
            <div className="space-y-3">{rows.map((e) => <div key={e.examId}><p className="mb-1 text-[13px] font-medium">{e.examId}</p><div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${e.examId}: ${e.pass}% passed, ${100 - e.pass}% failed`}><div style={{ width: `${e.pass}%`, background: SERIES[0] }} /><div style={{ width: `${100 - e.pass}%`, background: SERIES[2] }} className="border-s-2 border-surface" /></div><p className="mt-1 text-[12px] text-ink-3">Passed {e.pass}% · failed {100 - e.pass}% · completed {e.completedPct}% of attempts</p></div>)}</div>
          </ChartCard>
          <Panel title="Engagement and feedback"><ul className="space-y-3">{rows.map((e) => <li key={e.examId}><DL rows={[['Average time', `${e.minutes} min`], ['Attempts per candidate', `${r2(e.attempts.reduce((a, b) => a + b, 0) / e.candidates)}`], ['Rating', `${e.rating} / 5 from ${e.ratings} candidates`]]} /><ul className="mt-2 space-y-1 text-[13px] text-ink-2">{e.feedback.map((f) => <li key={f} className="rounded-control bg-surface-2 px-3 py-1.5">“{f}”</li>)}</ul></li>)}</ul></Panel>
        </div>
      </>}
    </FGate>
  );
}

/* ======================= 27 · Customer analytics ======================= */
export function CustomerAnalytics() {
  const { txs, all, range, can, M, cur } = useFa();
  const gran: Gran = defaultGran(range) === 'day' ? 'week' : defaultGran(range);
  const allC = customersOf(all); const firstOf = new Map(allC.map((c) => [c.key, c.first]));
  const cs = customersOf(txs);
  const isNew = (t: Txn) => firstOf.get(t.customer.email) === t.at;
  const nw = cs.filter((c) => inRange(firstOf.get(c.key)!, range)).length;
  const ret = cs.length - nw;
  const repeat = cs.length ? r2((cs.filter((c) => c.purchases > 1).length / cs.length) * 100) : 0;
  const spend = cs.length ? r2(sum(cs.map((c) => c.spend)) / cs.length) : 0;
  const life = sum(allC.map((c) => c.spend));
  const sN = series(txs.filter(isCaptured), range, gran, (t) => (isNew(t) ? 1 : 0)); const sR = series(txs.filter(isCaptured), range, gran, (t) => (isNew(t) ? 0 : 1));
  const regions = [...new Set(cs.map((c) => REGION[c.country] ?? 'Other'))].map((k) => ({ k, v: cs.filter((c) => (REGION[c.country] ?? 'Other') === k).length })).sort((a, b) => b.v - a.v);
  const prefs = prodsOf(all[0]?.academyId ?? '').map((p) => ({ k: p.title, v: new Set(txs.filter((t) => t.productId === p.id && isCaptured(t)).map((t) => t.customer.email)).size }));
  const nameOf = (c: typeof cs[number], i: number) => (can.tx ? c.name : c.type === 'Corporate' ? `Corporate buyer ${i + 1}` : `Candidate ${i + 1}`);
  return (
    <FGate need={['an', 'dash']} what="view customer analytics" title="Customer analytics">
      <PageHead title="Customer analytics" meta={<SampleTag />} description="Who buys your products. Only customers of your organization are included; contact details are never shown here." />
      <PeriodBar />
      {!all.length ? <NoFinanceData /> : <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <FKpi label="Customers" value={`${cs.length}`} icon="users" hint="Bought at least once in this period" />
          <FKpi label="New customers" value={`${nw}`} icon="user" tone="success" hint="First purchase in this period" />
          <FKpi label="Returning customers" value={`${ret}`} icon="refresh" tone="info" hint="Bought before this period" />
          <FKpi label="Repeat purchase rate" value={`${repeat}%`} icon="target" tone="info" hint="Customers with 2+ orders in this period" />
          <FKpi label="Average spend per customer" value={M(spend)} icon="receipt" hint="Eligible sales ÷ customers" />
          <FKpi label="Lifetime customer revenue" value={M(life)} icon="wallet" tone="success" hint={`All time · ${allC.length} customers since Jan 2025`} />
        </div>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
          <ChartCard title="Orders from new and returning customers" subtitle={GRAN_LABEL[gran]} legend={[{ name: 'New', color: SERIES[0] }, { name: 'Returning', color: SERIES[1] }]} table={{ head: ['Period', 'New', 'Returning'], rows: sN.labels.map((l, i) => [l, sN.values[i], sR.values[i]]) }}>
            <GroupedBars labels={sN.labels} series={[{ name: 'New', color: SERIES[0], values: sN.values }, { name: 'Returning', color: SERIES[1], values: sR.values }]} />
          </ChartCard>
          <ChartCard title="Customer geography" subtitle="Customers by region" table={{ head: ['Region', 'Customers'], rows: regions.map((r) => [r.k, r.v]) }}><HBarList items={regions} /></ChartCard>
          <ChartCard title="Product preferences" subtitle="Customers who bought each product" table={{ head: ['Product', 'Customers'], rows: prefs.map((r) => [r.k, r.v]) }}><HBarList items={prefs} color={SERIES[1]} /></ChartCard>
          <Panel title="Top customers" pad={false}><div className="overflow-x-auto"><table className="w-full min-w-[460px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Customer', 'Type', 'Orders', `Spend (${cur})`].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i > 1 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody>{cs.slice(0, 8).map((c, i) => <tr key={c.key} className="border-b border-line last:border-0"><th scope="row" className="px-3 py-2 text-start font-medium">{nameOf(c, i)}</th><td className="px-3 py-2 text-ink-2">{c.type}</td><td className="px-3 py-2 text-end tabular">{c.purchases}</td><td className="px-3 py-2 text-end tabular">{M(c.spend)}</td></tr>)}</tbody></table></div>
            {!can.tx && <p className="px-4 py-2 text-[12px] text-ink-3">Names are hidden for your role (needs “View transactions”).</p>}</Panel>
        </div>
        <p className="mt-2 text-[12px] text-ink-3">Customers are identified by their account email, which isn’t displayed. Spend = eligible sales in {cur} at recorded rates. Dates in UTC (first purchase {fmtD(allC.length ? allC.map((c) => c.first).sort()[0] : null)}).</p>
      </>}
    </FGate>
  );
}
