/* VCS · M11 · Earnings overview & history, commission overview, history and per-transaction commission details.
   Commission is set by VCS (Milestone 6 rules). Academies see the rules that applied to them, read-only. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Pagination, cx, focusRing } from '@/components/ui';
import { DL, NoResults } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, SERIES } from '@/features/admin/core/charts';
import { SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, SampleTag, fmtD, fmtDT } from '@/features/vendor/organization/kit';
import { FSel } from '@/features/vendor/examinations/home';
import { money } from '@/data/domain/platformFinance';
import { ADJUSTMENTS } from '@/data/domain/platformFinance';
import { ILLUSTRATION, balances, basisOf, bucketLabel, bucketOf, buckets, defaultGran, figs, inRange, isCaptured, oline, prodOf, prodsOf, r2, ruleById, rulesFor, sline, sum, type Gran, type Txn } from '@/data/domain/vendorFinance';
import { Breakdown, CurrencyNote, ExportModal, FGate, FKpi, NoFinanceData, PeriodBar, useFa } from '@/features/vendor/finance/kit';
import { GRAN_LABEL } from '@/features/vendor/finance/finance';

const adjIn = (orgId: string, from: string, to: string) => ADJUSTMENTS.filter((a) => a.academyId === orgId && a.at.slice(0, 10) >= from && a.at.slice(0, 10) <= to);

/* ======================= 8 · Earnings overview ======================= */
export function EarningsOverview() {
  const { txs, all, range, org, payouts, M, cur, go, v } = useFa();
  const f = figs(txs); const adj = sum(adjIn(org.id, range.from, range.to).map((a) => a.amount));
  const b = balances(org.id, payouts);
  const I = ILLUSTRATION; const iEl = I.gross - I.discounts - I.refunds; const iCom = r2((iEl * I.rate) / 100);
  const current = ruleById('CR-005');
  return (
    <FGate need={['earn']} what="view earnings" title="Earnings">
      <PageHead title="Earnings" meta={<SampleTag />} description="What you earned from sales after discounts, refunds and platform commission." actions={<><Button variant="outline" leftIcon="calendar" onClick={() => go({ page: 'fin', view: 'earnings-history' })}>Earnings history</Button><Button leftIcon="wallet" onClick={() => go({ page: 'fin', view: 'payouts' })}>Payouts</Button></>} />
      <PeriodBar />
      {!all.length ? <NoFinanceData /> : <>
        <h2 className="mb-2 text-[15px] font-semibold">Selected period</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <FKpi label="Gross sales" value={M(f.gross)} icon="trending-up" hint={`${f.orders} paid orders`} />
          <FKpi label="Discounts" value={M(f.discount)} icon="ticket" tone="neutral" hint="Coupons and volume discounts you offered" />
          <FKpi label="Refunds" value={M(f.refund + f.chargeback)} icon="refresh" tone="warning" hint={f.chargeback ? `Includes ${M(f.chargeback)} chargebacks` : 'Processed refunds only'} />
          <FKpi label="Platform commission" value={M(f.commission)} icon="percent" tone="neutral" hint="Deducted by VCS" onClick={() => go({ page: 'fin', view: 'commission' })} />
          <FKpi label="Adjustments" value={money(adj, cur, { sign: true })} icon="sliders" tone="info" hint={adj ? 'Credits or corrections by VCS Finance' : 'None in this period'} />
          <FKpi label="Net Academy earnings" value={M(r2(f.net + adj))} icon="wallet" tone="success" hint="Sales earnings plus adjustments" />
        </div>
        <h2 className="mb-2 mt-5 text-[15px] font-semibold">Balances <span className="text-[13px] font-normal text-ink-3">· all time, not affected by the period filter</span></h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FKpi label="Available balance" value={M(b.available)} icon="banknote" tone="brand" hint="Cleared and ready to request" onClick={() => go({ page: 'fin', view: 'payouts' })} />
          <FKpi label="Pending earnings" value={M(b.pending + b.inPayout)} icon="clock" tone="info" hint={`${M(b.pending)} in 7-day hold${b.inPayout ? ` · ${M(b.inPayout)} in a payout request` : ''}`} />
          <FKpi label="Paid out" value={M(b.paid)} icon="check-circle" tone="success" hint="Payouts marked paid" onClick={() => go({ page: 'fin', view: 'payouts', filter: { tab: 'history' } })} />
        </div>
        <p className="mt-2 text-[12px] text-ink-3">All-time earnings {M(b.total)} = available {M(b.available)} + in hold {M(b.pending)} + in payout {M(b.inPayout)} + paid {M(b.paid)}.</p>
        <div className="mt-5 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
          <Panel title="How this period was calculated">
            <Breakdown cur={cur} rows={[{ label: 'Gross sales', value: f.gross }, { label: 'Discounts', value: f.discount, op: '−' }, { label: 'Refunds', value: f.refund, op: '−' }, ...(f.chargeback ? [{ label: 'Chargebacks', value: f.chargeback, op: '−' as const }] : []), { label: 'Eligible sales', value: f.eligible, op: '=', strong: true }, { label: 'Platform commission', value: f.commission, op: '−', note: 'Per-transaction rule — see Commission' }, { label: 'Earnings from sales', value: f.net, op: '=', strong: true }, { label: 'Adjustments', value: adj, op: '+' }, { label: 'Net Academy earnings', value: r2(f.net + adj), op: '=', strong: true }]} />
            <CurrencyNote />
          </Panel>
          <Panel title="Illustrative calculation" actions={<Badge tone="warning">Illustrative example — not your figures</Badge>}>
            <Breakdown cur="USD" caption="Illustrative calculation" rows={[{ label: 'Gross sales', value: I.gross }, { label: 'Discounts', value: I.discounts, op: '−' }, { label: 'Refunds', value: I.refunds, op: '−' }, { label: 'Eligible sales', value: iEl, op: '=', strong: true }, { label: `Platform commission at ${I.rate}%`, value: iCom, op: '−' }, { label: 'Net Academy earnings', value: r2(iEl - iCom), op: '=', strong: true }]} />
            <div className="mt-3 space-y-1 rounded-control bg-surface-2 p-3 font-mono text-[12px] text-ink-2"><p>Eligible sales = Gross sales − Discounts − Refunds</p><p>Platform commission = Eligible sales × Commission rate</p><p>Net Academy earnings = Eligible sales − Platform commission</p></div>
            <Alert tone="info" title="Your applicable method">{v ? <>Since {fmtD(current.from)}: <b>{current.rate}% of eligible sales</b> ({current.id} {current.name}). Earlier sales used the rules in force at the time. Other Academies may use tiered or fixed-fee methods.</> : 'No commission rule applies yet.'}</Alert>
          </Panel>
        </div>
      </>}
    </FGate>
  );
}

/* ======================= 9 · Earnings history ======================= */
export function EarningsHistory() {
  const { all, range, org, M, cur, go } = useFa();
  const [gran, setGran] = useState<Gran>(defaultGran(range) === 'day' ? 'week' : defaultGran(range));
  const [exp, setExp] = useState(false);
  const keys = buckets(range, gran);
  const adj = adjIn(org.id, range.from, range.to);
  const rows = keys.map((k) => { const ts = all.filter((t) => inRange(t.at, range) && bucketOf(t.at, gran) === k); const a = sum(adj.filter((x) => bucketOf(x.at, gran) === k).map((x) => x.amount)); return { k, label: bucketLabel(k, gran), f: figs(ts), adj: a }; }).reverse();
  const tot = figs(all.filter((t) => inRange(t.at, range))); const tadj = sum(adj.map((a) => a.amount));
  const chartRows = [...rows].reverse().slice(-24);
  return (
    <FGate need={['earn']} what="view earnings" title="Earnings history">
      <PageHead back={{ label: 'Earnings', onClick: () => go({ page: 'fin', view: 'earnings' }) }} title="Earnings history" meta={<SampleTag />} description="Earnings grouped by period. Past periods never change — later refunds appear in the period they were processed." actions={<Button variant="outline" leftIcon="download" onClick={() => setExp(true)}>Export</Button>} />
      <PeriodBar gran={gran} setGran={setGran} />
      {!all.length ? <NoFinanceData /> : <>
        <ChartCard title="Net earnings and commission" subtitle={`${GRAN_LABEL[gran]} · ${cur}${rows.length > 24 ? ' · latest 24 periods' : ''}`} legend={[{ name: 'Net Academy earnings', color: SERIES[1] }, { name: 'Platform commission', color: SERIES[3] }]} table={{ head: ['Period', 'Net earnings', 'Commission'], rows: chartRows.map((r) => [r.label, M(r.f.net + r.adj), M(r.f.commission)]) }}>
          <GroupedBars labels={chartRows.map((r) => r.label)} format={(n) => M(n)} series={[{ name: 'Net Academy earnings', color: SERIES[1], values: chartRows.map((r) => r2(r.f.net + r.adj)) }, { name: 'Platform commission', color: SERIES[3], values: chartRows.map((r) => r.f.commission) }]} />
        </ChartCard>
        <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card"><div className="overflow-x-auto"><table className="w-full min-w-[980px] text-[13px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Period', 'Orders', 'Gross sales', 'Discounts', 'Refunds', 'Eligible sales', 'Commission', 'Adjustments', 'Net earnings'].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.k} className={cx('border-b border-line last:border-0', !r.f.orders && !r.adj && 'text-ink-3')}><th scope="row" className="px-3 py-2 text-start font-medium">{r.label}</th><td className="px-3 py-2 text-end tabular">{r.f.orders}</td><td className="px-3 py-2 text-end tabular">{M(r.f.gross)}</td><td className="px-3 py-2 text-end tabular">{M(r.f.discount)}</td><td className="px-3 py-2 text-end tabular">{M(r.f.refund + r.f.chargeback)}</td><td className="px-3 py-2 text-end tabular">{M(r.f.eligible)}</td><td className="px-3 py-2 text-end tabular">{M(r.f.commission)}</td><td className="px-3 py-2 text-end tabular">{r.adj ? money(r.adj, cur, { sign: true }) : '—'}</td><td className="px-3 py-2 text-end font-semibold tabular">{M(r2(r.f.net + r.adj))}</td></tr>)}
            <tr className="bg-surface-2 font-semibold"><th scope="row" className="px-3 py-2.5 text-start">Total</th><td className="px-3 py-2.5 text-end tabular">{tot.orders}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.gross)}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.discount)}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.refund + tot.chargeback)}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.eligible)}</td><td className="px-3 py-2.5 text-end tabular">{M(tot.commission)}</td><td className="px-3 py-2.5 text-end tabular">{tadj ? money(tadj, cur, { sign: true }) : '—'}</td><td className="px-3 py-2.5 text-end tabular">{M(r2(tot.net + tadj))}</td></tr></tbody></table></div></div>
        <CurrencyNote />
      </>}
      <ExportModal open={exp} onClose={() => setExp(false)} what="earnings history" />
    </FGate>
  );
}

/* ======================= 10 · Commission overview ======================= */
export function CommissionOverview() {
  const { txs, all, org, v, M, cur, go } = useFa();
  const [by, setBy] = useState<'product' | 'month'>('product');
  const f = figs(txs);
  const cr = ruleById('CR-005');
  const prods = prodsOf(org.id).map((p) => ({ p, f: figs(txs.filter((t) => t.productId === p.id)) }));
  const months = [...new Set(txs.map((t) => t.month))].sort().reverse().map((m) => ({ m, f: figs(txs.filter((t) => t.month === m)) }));
  const effRate = f.eligible ? r2((f.commission / f.eligible) * 100) : 0;
  return (
    <FGate need={['earn']} what="view commission" title="Commission">
      <PageHead title="Commission breakdown" meta={<SampleTag />} description="How much platform commission was deducted from your sales, and which rule applied." actions={<Button variant="outline" leftIcon="clock" onClick={() => go({ page: 'fin', view: 'commission-history' })}>Commission history</Button>} />
      <PeriodBar />
      {!v ? <NoFinanceData /> : <>
        <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <FKpi label="Gross eligible amount" value={M(r2(f.gross - f.discount))} icon="trending-up" hint="Gross sales after discounts" />
              <FKpi label="Refund adjustments" value={M(-(f.refund + f.chargeback))} icon="refresh" tone="warning" hint="Refunds reduce the commission base" />
              <FKpi label="Commission deducted" value={M(f.commission)} icon="percent" tone="neutral" hint={`Effective rate ${effRate}% of eligible sales`} />
              <FKpi label="Net amount" value={M(f.net)} icon="wallet" tone="success" hint="Earnings after commission" />
            </div>
            <Panel title="Commission summary" pad={false} actions={<div role="tablist" aria-label="Group by" className="inline-flex rounded-control border border-line p-0.5">{(['product', 'month'] as const).map((k) => <button key={k} role="tab" aria-selected={by === k} onClick={() => setBy(k)} className={cx('rounded-[6px] px-2.5 py-1 text-[12px] font-medium cursor-pointer', focusRing, by === k ? 'bg-brand-dark text-white' : 'text-ink-2')}>{k === 'product' ? 'By product' : 'By period'}</button>)}</div>}>
              <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{[by === 'product' ? 'Product' : 'Month', 'Orders', 'Eligible sales', 'Rule(s)', 'Commission', 'Net amount'].map((h, i) => <th key={h} scope="col" className={cx('px-3 py-2.5 font-semibold', i === 0 || i === 3 ? 'text-start' : 'text-end')}>{h}</th>)}</tr></thead>
                <tbody>{(by === 'product' ? prods.map(({ p, f: g }) => ({ k: p.id, label: p.title, g, rules: [...new Set(txs.filter((t) => t.productId === p.id && isCaptured(t)).map((t) => t.ruleId))] })) : months.map(({ m, f: g }) => ({ k: m, label: bucketLabel(m, 'month'), g, rules: [...new Set(txs.filter((t) => t.month === m && isCaptured(t)).map((t) => t.ruleId))] }))).map((r) => <tr key={r.k} className="border-b border-line last:border-0"><th scope="row" className="max-w-[260px] px-3 py-2 text-start font-medium">{r.label}</th><td className="px-3 py-2 text-end tabular">{r.g.orders}</td><td className="px-3 py-2 text-end tabular">{M(r.g.eligible)}</td><td className="px-3 py-2"><span className="flex flex-wrap gap-1">{r.rules.map((id) => <Badge key={id} tone="neutral">{id} · {ruleById(id).rate}%</Badge>)}</span></td><td className="px-3 py-2 text-end tabular">{M(r.g.commission)}</td><td className="px-3 py-2 text-end font-semibold tabular">{M(r.g.net)}</td></tr>)}
                  <tr className="bg-surface-2 font-semibold"><th scope="row" className="px-3 py-2.5 text-start">Total</th><td className="px-3 py-2.5 text-end tabular">{f.orders}</td><td className="px-3 py-2.5 text-end tabular">{M(f.eligible)}</td><td /><td className="px-3 py-2.5 text-end tabular">{M(f.commission)}</td><td className="px-3 py-2.5 text-end tabular">{M(f.net)}</td></tr></tbody></table></div>
              {!all.length && <EmptyState compact icon="percent" title="No commission deducted yet" />}
            </Panel>
            <CurrencyNote />
          </div>
          <aside className="space-y-4">
            <Panel title="Current commission rule" actions={<Badge tone="neutral"><Icon name="lock" size={11} className="me-1" />Read-only</Badge>}>
              <DL cols={1} rows={[['Rule', `${cr.id} · ${cr.name}`], ['Commission rate', `${cr.rate}%`], ['Calculation basis', basisOf(cr)], ['Effective date', fmtD(cr.from)], ['Scope', 'Your organization only (Academy agreement)'], ['Takes precedence over', `CR-004 Information Technology tiered rate and CR-001 Global platform default`]]} />
            </Panel>
            <Panel title="Academy commercial agreement" actions={<Badge tone="neutral">Read-only</Badge>}>
              <DL cols={1} rows={[['Agreement', '2026 Marketplace partner agreement (sample)'], ['Parties', `VCS and ${org.name.replace(/\.$/, '')}`], ['Term', '01 Jan 2026 – 31 Dec 2027'], ['Commission', `${cr.rate}% of eligible sales, all product types`], ['Settlement', `${cur} · monthly payouts · 7-day hold`], ['Payment processing fees', 'Absorbed by VCS']]} />
              <Alert tone="info" title="Changes are made by VCS">Commission rates and platform policies are set by VCS. No Academy role can change them here. To discuss your agreement, contact your VCS partner manager.</Alert>
            </Panel>
          </aside>
        </div>
      </>}
    </FGate>
  );
}

/* ======================= 11 · Commission history ======================= */
type CK = 'at' | 'eligible' | 'commission';
export function CommissionHistory() {
  const { all, org, v, go } = useFa();
  const [rule, setRule] = useState(''); const [prod, setProd] = useState('');
  const [sort, setSort] = useState<Sort<CK>>({ k: 'at', d: -1 }); const [page, setPage] = useState(1);
  const applied = [...new Set(all.filter(isCaptured).map((t) => t.ruleId))];
  const rules = v ? rulesFor(org.id, v.industry).filter((r) => applied.includes(r.id) || (r.scope !== 'Global' && r.status !== 'Inactive')) : [];
  const rows = all.filter((t) => isCaptured(t) && (!rule || t.ruleId === rule) && (!prod || t.productId === prod)).sort(cmp<Txn>((t) => ({ at: t.at, eligible: oline(t).eligible, commission: t.commission }[sort.k]), sort.d));
  const periods = [{ id: 'CR-002', span: '01 Jan – 31 Mar 2025', note: 'Marketplace launch promotion for all Academies.' }, { id: 'CR-001', span: '01 Apr – 31 Dec 2025', note: 'Global default after the promotion ended.' }, { id: 'CR-005', span: '01 Jan 2026 – present', note: 'Your negotiated partner rate. It continued to apply when the Information Technology tiered rate (CR-004) started on 01 Mar 2026, because Academy rules take precedence.' }];
  return (
    <FGate need={['earn']} what="view commission history" title="Commission history">
      <PageHead back={{ label: 'Commission', onClick: () => go({ page: 'fin', view: 'commission' }) }} title="Commission history" meta={<SampleTag />} description="Rules that applied to your sales over time, and the commission recorded on every transaction. Records can’t be edited." />
      {!all.length ? <NoFinanceData /> : <>
        <Panel title="Rules applied to your sales">
          <Timeline items={periods.map((p) => { const r = ruleById(p.id); return { id: p.id, at: `${r.from}T00:00`, actor: 'VCS Finance', text: <><b>{r.id} · {r.name}</b> — {r.rate}% of eligible sales · {p.span}<span className="block text-[12px] text-ink-3">{p.note}</span></>, icon: 'percent' as const, tone: p.id === 'CR-005' ? 'brand' as const : 'neutral' as const }; })} />
          {rules.some((r) => r.id === 'CR-004') && <p className="mt-2 text-[12px] text-ink-3">Also defined for your industry but not applied to you: CR-004 Information Technology tiered rate (22% / 18% / 15%).</p>}
        </Panel>
        <div className="mb-3 mt-4 flex flex-wrap gap-2"><FSel label="Rule" value={rule} onChange={(x) => { setRule(x); setPage(1); }} all="All rules" options={applied.map((id) => ({ value: id, label: `${id} · ${ruleById(id).name}` }))} /><FSel label="Product" value={prod} onChange={(x) => { setProd(x); setPage(1); }} all="All products" options={prodsOf(org.id).map((p) => ({ value: p.id, label: p.title }))} /></div>
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">{!rows.length ? <NoResults filtered onClear={() => { setRule(''); setProd(''); }} /> : <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-[13px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><SortTh k="at" label="Date (UTC)" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Transaction</th><th className="px-3 py-2.5 text-start font-semibold">Product</th><SortTh k="eligible" label="Eligible sales" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-start font-semibold">Rule · rate</th><SortTh k="commission" label="Commission" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-end font-semibold">Net</th><th className="px-3 py-2.5"><span className="sr-only">Action</span></th></tr></thead>
          <tbody>{rows.slice((page - 1) * 12, page * 12).map((t) => { const o = oline(t); return <tr key={t.id} className="border-b border-line last:border-0"><td className="whitespace-nowrap px-3 py-2">{fmtDT(t.at)}</td><td className="px-3 py-2 font-mono text-[12px]">{t.id}</td><td className="px-3 py-2"><p className="max-w-[220px] truncate">{prodOf(t.productId).title}</p></td><td className="px-3 py-2 text-end tabular">{money(o.eligible, t.currency)}</td><td className="px-3 py-2">{t.ruleId} · {ruleById(t.ruleId).rate}%</td><td className="px-3 py-2 text-end tabular">{money(o.commission, t.currency)}</td><td className="px-3 py-2 text-end font-semibold tabular">{money(o.net, t.currency)}</td><td className="px-3 py-2 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'fin', view: 'commission-txn', id: t.id })}>Details</Button></td></tr>; })}</tbody></table></div>}
          {rows.length > 12 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.ceil(rows.length / 12)} onPage={setPage} total={rows.length} pageSize={12} /></div>}</div>
        <p className="mt-2 text-[12px] text-ink-3">Amounts in each transaction’s own currency. Converted totals are on Commission breakdown.</p>
      </>}
    </FGate>
  );
}

/* ======================= 12 · Commission — transaction details ======================= */
export function CommissionTxnDetails({ id }: { id?: string }) {
  const { all, org, v, cur, go } = useFa();
  const t = all.find((x) => x.id === id);
  if (!t || !v) return <FGate need={['earn']} what="view commission" title="Commission details"><PageHead title="Transaction not found" back={{ label: 'Commission history', onClick: () => go({ page: 'fin', view: 'commission-history' }) }} /><EmptyState icon="search" title="This transaction isn’t in your organization’s records" /></FGate>;
  const o = oline(t), s = sline(t); const r = ruleById(t.ruleId); const d = t.at.slice(0, 10);
  const cands = rulesFor(org.id, v.industry).filter((x) => x.from <= d && (!x.to || x.to >= d)).sort((a, b) => a.priority - b.priority);
  return (
    <FGate need={['earn']} what="view commission" title="Commission details">
      <PageHead back={{ label: 'Commission history', onClick: () => go({ page: 'fin', view: 'commission-history' }) }} title={`Commission on ${t.id}`} meta={<><Badge tone="neutral"><Icon name="lock" size={11} className="me-1" />Immutable record</Badge><SampleTag /></>} description={`${fmtDT(t.at)} UTC · ${prodOf(t.productId).title}`} />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title={`Calculation (${t.currency})`}>
          {isCaptured(t) ? <Breakdown cur={t.currency} rows={[{ label: 'Gross amount', value: o.gross }, { label: 'Discounts', value: o.discount, op: '−' }, { label: 'Refunds', value: o.refund, op: '−' }, ...(o.chargeback ? [{ label: 'Chargebacks', value: o.chargeback, op: '−' as const }] : []), { label: 'Eligible sales', value: o.eligible, op: '=', strong: true }, { label: `Commission at ${r.rate}%`, value: o.commission, op: '−', note: `${money(o.eligible, t.currency)} × ${r.rate}% = ${money(o.commission, t.currency)}` }, { label: 'Net Academy earnings', value: o.net, op: '=', strong: true }]} /> : <Alert tone="info" title="No commission">This payment wasn’t captured, so no commission was charged.</Alert>}
          {t.currency !== cur && isCaptured(t) && <p className="mt-2 text-[12px] text-ink-3">In {cur} at the recorded rate {t.fxSettle}: eligible {money(s.eligible, cur)}, commission {money(s.commission, cur)}, net {money(s.net, cur)}.</p>}
        </Panel>
        <Panel title="Which rule applied">
          <DL cols={1} rows={[['Applied rule', `${r.id} · ${r.name}`], ['Rate', `${r.rate}%`], ['Basis', basisOf(r)], ['Effective', `${fmtD(r.from)}${r.to ? ` – ${fmtD(r.to)}` : ' onwards'}`]]} />
          <h3 className="mb-2 mt-4 text-[13px] font-semibold">Rules in force on {fmtD(d)}</h3>
          <ul className="space-y-1.5 text-[13px]">{cands.map((x) => <li key={x.id} className={cx('flex flex-wrap items-center justify-between gap-2 rounded-control border px-3 py-2', x.id === r.id ? 'border-brand-200 bg-brand-50' : 'border-line')}><span>{x.id} · {x.name} <span className="text-ink-3">({x.scope.toLowerCase()})</span></span>{x.id === r.id ? <Badge tone="brand">Applied</Badge> : <Badge tone="neutral">Not applied — lower precedence</Badge>}</li>)}</ul>
          <p className="mt-2 text-[12px] text-ink-3">Precedence: Academy agreement, then industry, then global. Time-limited promotions take precedence over the global default while active.</p>
        </Panel>
      </div>
    </FGate>
  );
}
