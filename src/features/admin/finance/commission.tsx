/* VCS · M6 · Module C — Commission management (screens 5–9).
   Precedence: Academy-specific → industry-specific → global; inside a scope the lower priority number wins.
   Rules only apply from their effective date. Transactions keep the commission snapshot taken at payment time. */
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, DatePicker, EmptyState, Field, Modal, MultiSelect, Pagination, RadioGroup, SearchField, Select, Stepper, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, LoadError, NoResults, Panel, TableSkeleton, orgById, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ChartCard, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { ADMIN } from '@/data/domain/admin';
import { ModuleTabs, SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { ADJUSTMENTS, FIN_ACADEMIES, MONTHS, TODAY, TXNS, fxUsd, isCaptured, monthLabel, money, rateFor, resolveRule, round2, ruleMatches, ruleSummary, settlementOf, sortRules, type CommissionRule, type ProductType, type RuleScope, type RuleStatus, type RuleType } from '@/data/domain/platformFinance';
import { Breakdown, CurrencySelect, FinKpi, Money, PERIODS, PROTO, PeriodSelect, RuleBadge, SampleBadge, ScopeBadge, toRep, useFin, useFinNav, type PeriodKey } from '@/features/admin/finance/kit';

const INDUSTRIES = [...new Set(FIN_ACADEMIES.map((v) => v.industry))].concat(['Finance & Accounting', 'Aviation', 'Construction']).filter((x, i, a) => a.indexOf(x) === i);
const TYPES: ProductType[] = ['Mock examination', 'Practice bundle', 'Question set', 'Readiness assessment'];
const d = (iso: string | null) => (iso ? new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'No end date');
const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
export const effStatus = (r: CommissionRule): RuleStatus => (r.status === 'Inactive' || (r.to && r.to < TODAY) ? 'Inactive' : r.from > TODAY ? 'Scheduled' : 'Active');
const target = (r: CommissionRule, orgName: (id: string) => string) => (r.scope === 'Global' ? 'All Academies and industries' : r.scope === 'Industry' ? r.industry! : orgName(r.academyId!));
const windowsOverlap = (a: CommissionRule, b: CommissionRule) => a.from <= (b.to ?? '9999') && b.from <= (a.to ?? '9999');
const typesOverlap = (a: CommissionRule, b: CommissionRule) => !a.productTypes.length || !b.productTypes.length || a.productTypes.some((t) => b.productTypes.includes(t));
export const overlapsOf = (r: CommissionRule, rules: CommissionRule[]) => rules.filter((o) => o.id !== r.id && effStatus(o) !== 'Inactive' && effStatus(r) !== 'Inactive' && o.scope === r.scope && o.industry === r.industry && o.academyId === r.academyId && windowsOverlap(r, o) && typesOverlap(r, o));
/** Lower-precedence rules this rule overrides for its target. */
export const overridesOf = (r: CommissionRule, rules: CommissionRule[]) => {
  if (r.scope === 'Global') return [];
  const academies = r.scope === 'Academy' ? FIN_ACADEMIES.filter((v) => v.orgId === r.academyId) : FIN_ACADEMIES.filter((v) => v.industry === r.industry);
  const ind = r.scope === 'Academy' ? academies[0]?.industry : r.industry;
  return rules.filter((o) => o.id !== r.id && effStatus(o) !== 'Inactive' && windowsOverlap(r, o) && typesOverlap(r, o) && (o.scope === 'Global' || (r.scope === 'Academy' && o.scope === 'Industry' && o.industry === ind)));
};

function ComTabs({ value }: { value: 'home' | 'rules' | 'simulate' }) {
  const { goFin } = useFinNav();
  return <ModuleTabs label="Commission management" value={value} onChange={(v) => goFin('fin-commission', v)} tabs={[{ value: 'home', label: 'Overview', icon: 'dashboard' }, { value: 'rules', label: 'Commission rules', icon: 'percent' }, { value: 'simulate', label: 'Commission simulation', icon: 'calculator' }]} />;
}
const Header = ({ actions }: { actions?: React.ReactNode }) => <AdminHeader title="Commission Management" meta={<SampleBadge />} description="Configure how the platform’s share of each sale is calculated. Changes apply from their effective date and never alter past transactions." actions={actions} />;

/* ================= Screen 5 — commission dashboard ================= */
export function CommissionHome() {
  const { cur, rules } = useFin();
  const { orgs, dataMode } = useAdmin();
  const { goFin } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey>('quarter');
  const loading = useLoading('com-home');
  const P = PERIODS[period];
  const inP = (t: (typeof TXNS)[number], r = P) => t.at.slice(0, 10) >= r.from && t.at.slice(0, 10) <= r.to && isCaptured(t);
  const stats = (r = P) => { const xs = TXNS.filter((t) => inP(t, r)); const com = xs.reduce((s, t) => s + t.commission * t.fxUsd, 0); const net = xs.reduce((s, t) => s + (t.gross - t.discount - t.refund - t.chargeback) * t.fxUsd, 0);
    return { xs, com: round2(com), rate: net ? (com / net) * 100 : 0, hold: round2(xs.filter((t) => settlementOf(t) === 'In hold period').reduce((s, t) => s + t.commission * t.fxUsd, 0)), adj: round2(ADJUSTMENTS.filter((a) => a.at.slice(0, 10) >= r.from && a.at.slice(0, 10) <= r.to).reduce((s, a) => s + a.amount * fxUsd(a.currency, a.at.slice(0, 7)), 0)) }; };
  const a = useMemo(() => stats(), [period]);
  const b = useMemo(() => (P.prev ? stats(P.prev as typeof P) : undefined), [period]);
  const monthly = MONTHS.slice(12).map((m) => ({ m, v: toRep(TXNS.filter((t) => t.month === m && isCaptured(t)).reduce((s, t) => s + t.commission * t.fxUsd, 0), cur) }));
  const byInd = [...new Set(FIN_ACADEMIES.map((v) => v.industry))].map((k) => ({ k, v: toRep(a.xs.filter((t) => t.industry === k).reduce((s, t) => s + t.commission * t.fxUsd, 0), cur) })).filter((x) => x.v > 0).sort((x, y) => y.v - x.v);
  const byAcademy = FIN_ACADEMIES.map((v) => ({ k: orgById(orgs, v.orgId)?.name ?? v.orgId, v: toRep(a.xs.filter((t) => t.academyId === v.orgId).reduce((s, t) => s + t.commission * t.fxUsd, 0), cur) })).filter((x) => x.v > 0).sort((x, y) => y.v - x.v);
  const dist = new Map<string, number>();
  a.xs.forEach((t) => { if (t.status === 'Chargeback' || t.status === 'Refunded') return; const k = t.rateText.split(' · ')[0]; dist.set(k, (dist.get(k) ?? 0) + 1); });
  const distItems = [...dist.entries()].map(([k, v]) => ({ k, v })).sort((x, y) => y.v - x.v);
  if (dataMode === 'error') return <><Header /><ComTabs value="home" /><LoadError what="commission data" onRetry={() => goFin('fin-commission')} /></>;
  if (dataMode === 'empty') return <><Header /><ComTabs value="home" /><EmptyState icon="percent" title="No commission earned yet" body="Commission appears once the marketplace records its first captured payment." action={<Button onClick={() => goFin('fin-commission', 'rules')}>Review commission rules</Button>} /></>;
  const C = (v: number) => money(v, cur);
  return (
    <>
      <Header actions={<><div className="w-full sm:w-56"><PeriodSelect id="ch-p" value={period} onChange={setPeriod} /></div><div className="w-full sm:w-44"><CurrencySelect id="ch-c" /></div><Button leftIcon="plus" onClick={() => goFin('fin-commission', 'rules', { dialog: 'new' })}>Create rule</Button></>} />
      <ComTabs value="home" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <FinKpi loading={loading} cur={cur} label="Total commission earned" usd={a.com} prevUsd={b?.com} icon="percent" onClick={() => goFin('fin-reports', 'commission')} />
        <div className="h-full"><FinKpiRate loading={loading} rate={a.rate} prev={b?.rate} /></div>
        <FinKpi loading={loading} cur={cur} label="Commission pending settlement" usd={a.hold} icon="clock" hint="In the 7-day hold period" onClick={() => goFin('fin-tx', 'list', { filter: { range: 'month' } })} />
        <FinKpi loading={loading} cur={cur} label="Commission settled" usd={round2(a.com - a.hold)} prevUsd={b ? round2(b.com - b.hold) : undefined} icon="check-circle" />
        <FinKpi loading={loading} cur={cur} label="Commission adjustments" usd={-a.adj} prevUsd={b ? -b.adj : undefined} icon="sliders" hint="Academy credits net of corrections" />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ChartCard title="Commission earned over time" subtitle={`Monthly · 2026 · ${cur}`} table={{ head: ['Month', `Commission (${cur})`], rows: monthly.map((x) => [monthLabel(x.m), C(x.v)]) }}>
          <LineMultiples labels={monthly.map((x) => monthLabel(x.m).slice(0, 3))} format={(v) => money(v, cur, { compact: true })} panels={[{ name: 'Commission earned', color: SERIES[0], values: monthly.map((x) => x.v) }]} height={150} />
        </ChartCard>
        <ChartCard title="Commission rate distribution" subtitle="Transactions by the rate stored on them" table={{ head: ['Rate applied', 'Transactions'], rows: distItems.map((x) => [x.k, x.v]) }}><HBarList items={distItems} color={SERIES[3]} /></ChartCard>
        <ChartCard title="Commission by industry" subtitle={`${P.label} · ${cur}`} table={{ head: ['Industry', `Commission (${cur})`], rows: byInd.map((x) => [x.k, C(x.v)]) }}><HBarList items={byInd} format={C} /></ChartCard>
        <ChartCard title="Commission by Academy" subtitle={`${P.label} · ${cur}`} table={{ head: ['Academy', `Commission (${cur})`], rows: byAcademy.map((x) => [x.k, C(x.v)]) }}><HBarList items={byAcademy} color={SERIES[1]} format={C} /></ChartCard>
      </div>
      <div className="mt-5"><Panel title="Rules in force today" actions={<Button size="sm" variant="ghost" onClick={() => goFin('fin-commission', 'rules')}>All rules</Button>}>
        <ul className="divide-y divide-line">{rules.filter((r) => effStatus(r) === 'Active').sort(sortRules).map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2 py-2"><ScopeBadge s={r.scope} /><button onClick={() => goFin('fin-commission', 'rule', { id: r.id })} className={cx('text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{r.name}</button><span className="text-[13px] text-ink-3">{target(r, (id) => orgById(orgs, id)?.name ?? id)}</span><span className="ms-auto text-[13px] font-semibold tabular">{ruleSummary(r)}</span></li>)}</ul>
      </Panel></div>
    </>
  );
}
function FinKpiRate({ rate, prev, loading }: { rate: number; prev?: number; loading?: boolean }) {
  if (loading) return <div className="h-full min-h-[118px] animate-pulse rounded-card border border-line bg-surface" />;
  const diff = prev == null ? null : rate - prev;
  return (
    <div className="flex h-full flex-col rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between"><p className="text-[13px] font-medium text-ink-2">Average commission rate</p><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name="scale" size={16} /></span></div>
      <p className="mt-2 text-[24px] font-semibold tabular">{rate.toFixed(1)}%</p>
      <p className="mt-auto text-[12px] text-ink-3">{diff == null ? 'Commission ÷ net sales' : <><span className={cx('font-semibold', Math.abs(diff) < 0.05 ? 'text-ink-2' : diff > 0 ? 'text-success-700' : 'text-error-700')}>{diff >= 0 ? '+' : '−'}{Math.abs(diff).toFixed(1)} pts</span> vs previous period</>}</p>
    </div>
  );
}

/* ================= Screen 6 — rules list ================= */
type SK = 'name' | 'priority' | 'from' | 'scope';
export function RulesPage() {
  const { rules } = useFin();
  const { orgs, dataMode } = useAdmin();
  const { goFin, rdialog, rid } = useFinNav();
  const [q, setQ] = useState('');
  const [scope, setScope] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState<Sort<SK>>({ k: 'priority', d: 1 });
  const [page, setPage] = useState(1);
  const [wizard, setWizard] = useState<CommissionRule | 'new' | null>(rdialog === 'new' ? 'new' : rdialog === 'edit' && rid ? rules.find((r) => r.id === rid) ?? null : null);
  const loading = useLoading('rules');
  const oname = (id: string) => orgById(orgs, id)?.name ?? id;
  const all = dataMode === 'empty' ? [] : rules;
  const rows = all.filter((r) => (!q.trim() || `${r.id} ${r.name} ${r.industry ?? ''} ${r.academyId ? oname(r.academyId) : ''}`.toLowerCase().includes(q.trim().toLowerCase())) && (!scope || r.scope === scope) && (!status || effStatus(r) === status) && (!type || r.type === type))
    .sort(sort.k === 'priority' ? (a, b) => sortRules(a, b) * sort.d : cmp((r) => (sort.k === 'scope' ? r.scope : r[sort.k]), sort.d));
  useEffect(() => setPage(1), [q, scope, status, type]);
  const fc = [scope, status, type].filter(Boolean).length;
  return (
    <>
      <Header actions={<Button leftIcon="plus" onClick={() => setWizard('new')}>Create rule</Button>} />
      <ComTabs value="rules" />
      <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-card border border-brand-100 bg-brand-50/60 p-4">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-dark"><Icon name="layers" size={15} />How a sale’s commission rule is chosen</p>
          <ol className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><li><ScopeBadge s="Academy" /></li><Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" /><li><ScopeBadge s="Industry" /></li><Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" /><li><ScopeBadge s="Global" /></li></ol>
          <p className="mt-2 text-[12px] text-ink-2">The most specific matching rule wins. Within the same scope, the lower priority number wins. Only rules effective on the sale date are considered.</p>
        </div>
        <div className="rounded-card border border-line bg-surface p-4"><p className="flex items-center gap-1.5 text-[13px] font-semibold"><Icon name="lock" size={15} className="text-ink-3" />Historical transactions are protected</p><p className="mt-1 text-[12px] text-ink-2">Each transaction stores the rule and rate used when it was paid. Editing or deactivating a rule changes future sales only, from its effective date.</p></div>
      </div>
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:flex-wrap lg:items-end">
          <SearchField value={q} onChange={setQ} placeholder="Search rule, industry or Academy" className="lg:max-w-xs lg:flex-1" />
          <Field label="Scope" htmlFor="rl-s" className="lg:w-44"><Select id="rl-s" value={scope} onChange={setScope} options={[{ value: '', label: 'All scopes' }, ...(['Global', 'Industry', 'Academy'] as RuleScope[]).map((s) => ({ value: s, label: s }))]} /></Field>
          <Field label="Status" htmlFor="rl-st" className="lg:w-44"><Select id="rl-st" value={status} onChange={setStatus} options={[{ value: '', label: 'All statuses' }, ...(['Active', 'Scheduled', 'Inactive'] as RuleStatus[]).map((s) => ({ value: s, label: s }))]} /></Field>
          <Field label="Commission type" htmlFor="rl-t" className="lg:w-44"><Select id="rl-t" value={type} onChange={setType} options={[{ value: '', label: 'All types' }, ...(['Percentage', 'Fixed', 'Tiered'] as RuleType[]).map((s) => ({ value: s, label: s }))]} /></Field>
        </div>
        {dataMode === 'error' ? <LoadError what="commission rules" onRetry={() => goFin('fin-commission', 'rules')} /> : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="percent" title="No commission rules" body="Create the global default rule first. Every sale needs at least one applicable rule." action={<Button leftIcon="plus" onClick={() => setWizard('new')}>Create rule</Button>} />
          : !rows.length ? <NoResults q={q} filtered={fc > 0} onClear={() => { setQ(''); setScope(''); setStatus(''); setType(''); }} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1220px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <SortTh k="priority" label="Priority" sort={sort} setSort={setSort} /><SortTh k="name" label="Rule name" sort={sort} setSort={setSort} /><SortTh k="scope" label="Scope" sort={sort} setSort={setSort} /><SortTh label="Industry" sort={sort} setSort={setSort} /><SortTh label="Academy" sort={sort} setSort={setSort} />
                  <SortTh label="Commission type" sort={sort} setSort={setSort} /><SortTh label="Rate or amount" sort={sort} setSort={setSort} /><SortTh k="from" label="Effective date" sort={sort} setSort={setSort} /><SortTh label="Expiry date" sort={sort} setSort={setSort} /><SortTh label="Status" sort={sort} setSort={setSort} /><th className="w-28"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">{rows.slice((page - 1) * 12, page * 12).map((r) => { const ov = overlapsOf(r, rules); const orr = overridesOf(r, rules); const st = effStatus(r); return (
                  <tr key={r.id} className={cx('align-middle hover:bg-surface-2', st === 'Inactive' && 'text-ink-3')}>
                    <td className="px-3 py-2.5"><span className="inline-flex min-w-[44px] items-center justify-center rounded-control border border-line bg-surface-2 px-2 py-0.5 font-mono text-[12px] font-semibold">{r.priority}</span></td>
                    <td className="max-w-[260px] px-3 py-2.5"><button onClick={() => goFin('fin-commission', 'rule', { id: r.id })} className={cx('text-start text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{r.name}</button><span className="block font-mono text-[11px] text-ink-3">{r.id}</span>
                      {ov.length > 0 && <span className="mt-1 flex items-center gap-1 text-[12px] font-medium text-warning-700"><Icon name="alert" size={13} />Overlaps {ov.map((o) => o.id).join(', ')}</span>}
                      {orr.length > 0 && st !== 'Inactive' && <span className="mt-0.5 block text-[12px] text-ink-3">Overrides {orr.map((o) => o.id).join(', ')}</span>}</td>
                    <td className="px-3 py-2.5"><ScopeBadge s={r.scope} /></td>
                    <td className="px-3 py-2.5 text-[13px]">{r.industry ?? '—'}</td>
                    <td className="px-3 py-2.5 text-[13px]">{r.academyId ? oname(r.academyId) : '—'}</td>
                    <td className="px-3 py-2.5 text-[13px]">{r.type}{r.productTypes.length > 0 && <span className="block text-[11px] text-ink-3">{r.productTypes.join(', ')}</span>}</td>
                    <td className="px-3 py-2.5 text-[13px] font-semibold tabular">{ruleSummary(r)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px]">{d(r.from)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px]">{r.to ? d(r.to) : <span className="text-ink-3">None</span>}</td>
                    <td className="px-3 py-2.5"><RuleBadge s={st} /></td>
                    <td className="px-2 py-2"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => goFin('fin-commission', 'rule', { id: r.id })}>View</Button><Button size="sm" variant="ghost" onClick={() => setWizard(r)}>Edit</Button></div></td>
                  </tr>); })}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{rows.map((r) => (
              <li key={r.id}><button onClick={() => goFin('fin-commission', 'rule', { id: r.id })} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}><span className="flex items-center gap-2"><ScopeBadge s={r.scope} /><RuleBadge s={effStatus(r)} /><span className="ms-auto font-mono text-[12px] text-ink-3">P{r.priority}</span></span><span className="mt-1 block text-[14px] font-semibold">{r.name}</span><span className="text-[13px] text-ink-2">{ruleSummary(r)} · from {d(r.from)}</span>{overlapsOf(r, rules).length > 0 && <span className="mt-1 flex items-center gap-1 text-[12px] text-warning-700"><Icon name="alert" size={13} />Overlapping rule</span>}</button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 12))} onPage={setPage} total={rows.length} pageSize={12} /></div>
          </>}
      </section>
      {wizard && <RuleWizard rule={wizard === 'new' ? undefined : wizard} onClose={() => setWizard(null)} />}
    </>
  );
}

/* ================= Screen 7 — create / edit wizard ================= */
type Draft = { name: string; desc: string; scope: RuleScope; type: RuleType; rate: string; fixed: string; tiers: { from: string; to: string; rate: string }[]; industry: string | null; academyId: string | null; productTypes: string[]; from: Date | null; to: Date | null; active: boolean; priority: string };
const toDate = (s: string | null) => (s ? new Date(`${s}T00:00`) : null);
export function RuleWizard({ rule, onClose }: { rule?: CommissionRule; onClose: () => void }) {
  const { rules, setRules, logAudit } = useFin();
  const { orgs, toast } = useAdmin();
  const { goFin } = useFinNav();
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [ack, setAck] = useState(false);
  const [x, setX] = useState<Draft>(() => ({
    name: rule?.name ?? '', desc: rule?.desc ?? '', scope: rule?.scope ?? 'Industry', type: rule?.type ?? 'Percentage', rate: String(rule?.rate ?? ''), fixed: String(rule?.fixedUsd ?? ''),
    tiers: (rule?.tiers ?? [{ from: 0, to: 50, rate: 20 }, { from: 50, to: null, rate: 16 }]).map((t) => ({ from: String(t.from), to: t.to == null ? '' : String(t.to), rate: String(t.rate) })),
    industry: rule?.industry ?? null, academyId: rule?.academyId ?? null, productTypes: rule?.productTypes ?? [], from: toDate(rule?.from ?? null), to: toDate(rule?.to ?? null), active: rule ? rule.status !== 'Inactive' : true, priority: String(rule?.priority ?? ''),
  }));
  const set = (p: Partial<Draft>) => setX((s) => ({ ...s, ...p }));
  const oname = (id: string) => orgById(orgs, id)?.name ?? id;
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const tierErr = (() => {
    if (x.type !== 'Tiered') return '';
    for (let i = 0; i < x.tiers.length; i++) { const t = x.tiers[i]; const f = num(t.from), to = t.to === '' ? null : num(t.to), r = num(t.rate);
      if (isNaN(f) || isNaN(r) || r <= 0 || r >= 100) return `Tier ${i + 1}: enter a starting amount and a rate between 0 and 100`;
      if (i === 0 && f !== 0) return 'The first tier must start at 0';
      if (i > 0 && f !== num(x.tiers[i - 1].to)) return `Tier ${i + 1} must start where tier ${i} ends`;
      if (i < x.tiers.length - 1 && (to == null || isNaN(to) || to <= f)) return `Tier ${i + 1}: the upper limit must be above its start`;
      if (i === x.tiers.length - 1 && to != null) return 'Leave the last tier’s upper limit empty (no maximum)'; }
    return '';
  })();
  const errs: Record<string, string>[] = [
    { name: x.name.trim().length < 3 ? 'Enter a rule name' : rules.some((r) => r.name.toLowerCase() === x.name.trim().toLowerCase() && r.id !== rule?.id) ? 'A rule with this name already exists' : '', desc: x.desc.trim().length < 10 ? 'Describe the rule in at least 10 characters' : '' },
    { rate: x.type === 'Percentage' && !(num(x.rate) > 0 && num(x.rate) < 100) ? 'Enter a percentage between 0 and 100' : '', fixed: x.type === 'Fixed' && !(num(x.fixed) > 0) ? 'Enter an amount above zero' : '', tiers: tierErr },
    { industry: x.scope === 'Industry' && !x.industry ? 'Choose the industry' : '', academyId: x.scope === 'Academy' && !x.academyId ? 'Choose the Academy' : '' },
    { from: !x.from ? 'Choose the effective start date' : !rule && iso(x.from) < TODAY ? 'New rules cannot start in the past — past transactions keep their snapshot' : '', to: x.to && x.from && x.to <= x.from ? 'Expiry must be after the start date' : '', priority: !(Number.isInteger(num(x.priority)) && num(x.priority) > 0) ? 'Enter a whole number (lower = higher priority)' : '' },
    { reason: reason.trim().length < 10 ? 'Give a reason for this change (at least 10 characters)' : '', ack: !ack ? 'Confirm that you have reviewed the rule' : '' },
  ];
  const E = (k: string) => (touched.includes(step) && errs[step][k] ? errs[step][k] : undefined);
  const draftRule: CommissionRule = {
    id: rule?.id ?? `CR-${String(rules.length + 1).padStart(3, '0')}`, name: x.name.trim(), desc: x.desc.trim(), scope: x.scope, type: x.type, industry: x.scope === 'Industry' ? x.industry ?? undefined : undefined, academyId: x.scope === 'Academy' ? x.academyId ?? undefined : undefined,
    rate: x.type === 'Percentage' ? num(x.rate) : undefined, fixedUsd: x.type === 'Fixed' ? num(x.fixed) : undefined, tiers: x.type === 'Tiered' ? x.tiers.map((t) => ({ from: num(t.from), to: t.to === '' ? null : num(t.to), rate: num(t.rate) })) : undefined,
    productTypes: x.productTypes as ProductType[], from: x.from ? iso(x.from) : TODAY, to: x.to ? iso(x.to) : null, priority: num(x.priority) || 0, status: !x.active ? 'Inactive' : x.from && iso(x.from) > TODAY ? 'Scheduled' : 'Active', history: rule?.history ?? [],
  };
  const others = rules.filter((r) => r.id !== draftRule.id);
  const ov = step === 4 ? overlapsOf(draftRule, [...others, draftRule]) : [];
  const orr = step === 4 ? overridesOf(draftRule, others) : [];
  const diff = rule ? ([['Name', rule.name, draftRule.name], ['Scope', `${rule.scope}${rule.industry ? ` · ${rule.industry}` : ''}${rule.academyId ? ` · ${oname(rule.academyId)}` : ''}`, `${draftRule.scope}${draftRule.industry ? ` · ${draftRule.industry}` : ''}${draftRule.academyId ? ` · ${oname(draftRule.academyId)}` : ''}`], ['Rate', ruleSummary(rule), ruleSummary(draftRule)], ['Product types', rule.productTypes.join(', ') || 'All', draftRule.productTypes.join(', ') || 'All'], ['Effective', `${d(rule.from)} – ${d(rule.to)}`, `${d(draftRule.from)} – ${d(draftRule.to)}`], ['Priority', String(rule.priority), String(draftRule.priority)], ['Status', effStatus(rule), draftRule.status]] as [string, string, string][]).filter(([, a, b]) => a !== b) : [];
  const next = () => { if (Object.values(errs[step]).some(Boolean)) { setTouched((t) => [...t, step]); return; } setStep(step + 1); };
  const save = async () => {
    if (Object.values(errs[4]).some(Boolean)) { setTouched((t) => [...t, 4]); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 750)); setBusy(false);
    const now = `${TODAY}T${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
    const entry = rule ? diff.map(([k, a, b]) => ({ at: now, by: ADMIN.name, text: `Updated ${k.toLowerCase()} — ${reason.trim()}`, before: a, after: b })) : [{ at: now, by: ADMIN.name, text: `Created rule — ${reason.trim()}`, after: `${ruleSummary(draftRule)} · from ${d(draftRule.from)}` }];
    const saved = { ...draftRule, history: [...entry, ...draftRule.history] };
    setRules((rs) => (rule ? rs.map((r) => (r.id === rule.id ? saved : r)) : [...rs, saved]));
    logAudit({ action: rule ? 'Updated commission rule' : 'Created commission rule', module: 'Commission', target: `${saved.id} ${saved.name}`, result: 'Success', desc: rule ? `${diff.length} field(s) changed.` : 'New rule saved.', before: rule ? diff.map(([k, a]) => `${k}: ${a}`).join('; ') : undefined, after: rule ? diff.map(([k, , b]) => `${k}: ${b}`).join('; ') : `${ruleSummary(saved)} · ${saved.scope}`, reason: reason.trim() });
    toast({ tone: 'success', title: rule ? `${saved.id} updated` : `${saved.id} created`, body: `Applies to sales from ${d(saved.from)}. Existing transactions keep their commission snapshot. ${PROTO}` });
    onClose(); goFin('fin-commission', 'rule', { id: saved.id });
  };
  const steps = ['Rule information', 'Commission configuration', 'Applicability', 'Effective period', 'Review'];
  return (
    <Modal open onClose={onClose} size="lg" icon="percent" tone="brand" title={rule ? `Edit ${rule.id}` : 'Create commission rule'} description={rule ? rule.name : 'Five steps. Nothing applies until you confirm on the review step.'}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>{step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)} disabled={busy}>Back</Button>}{step < 4 ? <Button rightIcon="arrow-right" onClick={next}>Continue</Button> : <Button loading={busy} onClick={save}>{rule ? 'Save changes' : 'Create rule'}</Button>}</>}>
      <div className="mb-5 overflow-x-auto"><Stepper steps={steps.map((label, i) => ({ label, error: touched.includes(i) && Object.values(errs[i]).some(Boolean) }))} current={step} onStep={(i) => i < step && setStep(i)} /></div>
      {step === 0 && <div className="grid grid-cols-1 gap-4">
        <Field label="Rule name" htmlFor="rw-n" required error={E('name')}><TextInput id="rw-n" value={x.name} invalid={!!E('name')} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Description" htmlFor="rw-d" required error={E('desc')}><Textarea id="rw-d" rows={2} value={x.desc} invalid={!!E('desc')} onChange={(e) => set({ desc: e.target.value })} /></Field>
        <fieldset><legend className="mb-2 text-[13px] font-medium">Rule scope</legend>
          <RadioGroup name="rw-scope" value={x.scope} onChange={(v) => set({ scope: v as RuleScope })} options={[{ value: 'Global', label: 'Global', hint: 'Default for every sale without a more specific rule' }, { value: 'Industry', label: 'Industry-specific', hint: 'Overrides the global default for one industry' }, { value: 'Academy', label: 'Academy-specific', hint: 'Overrides industry and global rules for one Academy' }]} /></fieldset>
      </div>}
      {step === 1 && <div className="space-y-4">
        <fieldset><legend className="mb-2 text-[13px] font-medium">Commission type</legend><RadioGroup name="rw-type" inline value={x.type} onChange={(v) => set({ type: v as RuleType })} options={[{ value: 'Percentage', label: 'Percentage-based' }, { value: 'Fixed', label: 'Fixed amount per transaction' }, { value: 'Tiered', label: 'Tiered commission' }]} /></fieldset>
        {x.type === 'Percentage' && <Field label="Commission rate (%)" htmlFor="rw-r" required error={E('rate')} hint="Applied to net sales (after discounts and refunds)."><TextInput id="rw-r" type="number" step="0.5" value={x.rate} invalid={!!E('rate')} onChange={(e) => set({ rate: e.target.value })} className="max-w-[200px]" /></Field>}
        {x.type === 'Fixed' && <Field label="Fixed amount per unit (USD)" htmlFor="rw-f" required error={E('fixed')} hint="Converted to the sale currency at the payment snapshot rate. Never more than the net sale."><TextInput id="rw-f" type="number" step="0.01" value={x.fixed} invalid={!!E('fixed')} onChange={(e) => set({ fixed: e.target.value })} className="max-w-[200px]" /></Field>}
        {x.type === 'Tiered' && <div>
          <p className="mb-2 text-[13px] text-ink-2">Tiers are chosen by unit price (USD equivalent). The rate of the matching tier applies to the whole net sale.</p>
          <div className="overflow-x-auto rounded-control border border-line"><table className="w-full min-w-[460px] text-[13px]"><thead className="bg-surface-2"><tr>{['Tier', 'From (USD)', 'Up to (USD)', 'Rate (%)', ''].map((h, i) => <th key={i} scope="col" className="px-3 py-2 text-start font-semibold text-ink-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{x.tiers.map((t, i) => (
              <tr key={i}><td className="px-3 py-2 font-medium">{i + 1}</td>
                {(['from', 'to', 'rate'] as const).map((k) => <td key={k} className="px-2 py-1.5"><TextInput aria-label={`Tier ${i + 1} ${k}`} type="number" value={t[k]} placeholder={k === 'to' && i === x.tiers.length - 1 ? 'No maximum' : ''} onChange={(e) => set({ tiers: x.tiers.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)) })} /></td>)}
                <td className="px-2 text-end"><Button size="sm" variant="ghost" disabled={x.tiers.length < 2} onClick={() => set({ tiers: x.tiers.filter((_, j) => j !== i) })} aria-label={`Remove tier ${i + 1}`}>Remove</Button></td></tr>))}</tbody></table></div>
          <Button size="sm" variant="outline" leftIcon="plus" className="mt-2" onClick={() => { const last = x.tiers[x.tiers.length - 1]; const start = Number(last.from) + 100; set({ tiers: [...x.tiers.slice(0, -1), { ...last, to: String(start) }, { from: String(start), to: '', rate: String(Math.max(1, Number(last.rate) - 2)) }] }); }}>Add tier</Button>
          {E('tiers') && <p className="mt-2 text-[13px] text-error-700" role="alert">{E('tiers')}</p>}
        </div>}
      </div>}
      {step === 2 && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {x.scope === 'Global' && <div className="sm:col-span-2"><Alert tone="info" title="Global rule">Applies to every industry and Academy unless a more specific rule matches.</Alert></div>}
        {x.scope === 'Industry' && <Field label="Industry" htmlFor="rw-i" required error={E('industry')}><Select id="rw-i" value={x.industry} onChange={(v) => set({ industry: v })} invalid={!!E('industry')} placeholder="Choose industry" options={INDUSTRIES.map((i) => ({ value: i, label: i, hint: `${FIN_ACADEMIES.filter((v) => v.industry === i).length} Academies` }))} /></Field>}
        {x.scope === 'Academy' && <Field label="Academy" htmlFor="rw-v" required error={E('academyId')}><Select id="rw-v" value={x.academyId} onChange={(v) => set({ academyId: v })} invalid={!!E('academyId')} placeholder="Choose Academy" options={FIN_ACADEMIES.map((v) => ({ value: v.orgId, label: oname(v.orgId), hint: v.industry }))} /></Field>}
        <Field label="Applicable product types" htmlFor="rw-pt" optional hint="Leave empty to apply to every product type." className="sm:col-span-2"><MultiSelect id="rw-pt" value={x.productTypes} onChange={(v) => set({ productTypes: v })} placeholder="All product types" options={TYPES.map((t) => ({ value: t, label: t }))} /></Field>
      </div>}
      {step === 3 && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Effective start date" htmlFor="rw-from" required error={E('from')}><DatePicker id="rw-from" value={x.from} onChange={(v) => set({ from: v })} invalid={!!E('from')} minDate={rule ? undefined : new Date(2026, 11, 18)} /></Field>
        <Field label="Expiry date" htmlFor="rw-to" optional error={E('to')} hint="Leave empty for no end date."><DatePicker id="rw-to" value={x.to} onChange={(v) => set({ to: v })} invalid={!!E('to')} /></Field>
        {x.to && <div className="sm:col-span-2"><Button size="sm" variant="ghost" onClick={() => set({ to: null })}>Remove expiry date</Button></div>}
        <Field label="Priority" htmlFor="rw-p" required error={E('priority')} hint="Lower number wins inside the same scope. Academy 100s, industry 200s, global 300s by convention."><TextInput id="rw-p" type="number" value={x.priority} invalid={!!E('priority')} onChange={(e) => set({ priority: e.target.value })} /></Field>
        <fieldset><legend className="mb-2 text-[13px] font-medium">Rule status</legend><RadioGroup name="rw-st" inline value={x.active ? 'on' : 'off'} onChange={(v) => set({ active: v === 'on' })} options={[{ value: 'on', label: 'Active from start date' }, { value: 'off', label: 'Inactive' }]} /></fieldset>
        {rule && x.from && iso(x.from) < TODAY && rule.from !== iso(x.from) && <div className="sm:col-span-2"><Alert tone="warning" title="Back-dated change">Changing the start date does not recalculate past transactions. They keep the commission snapshot recorded at payment time.</Alert></div>}
      </div>}
      {step === 4 && <div className="space-y-4">
        <div className="rounded-card border border-line">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3"><ScopeBadge s={draftRule.scope} /><RuleBadge s={draftRule.status} /><span className="font-semibold">{draftRule.name}</span><span className="ms-auto font-mono text-[12px] text-ink-3">{draftRule.id} · P{draftRule.priority}</span></div>
          <div className="p-4"><DL rows={[['Description', draftRule.desc], ['Applies to', target(draftRule, oname)], ['Commission', `${draftRule.type} · ${ruleSummary(draftRule)}`], ['Tiers', draftRule.tiers ? draftRule.tiers.map((t) => `${t.from}–${t.to ?? '∞'} USD: ${t.rate}%`).join('; ') : '—'], ['Product types', draftRule.productTypes.join(', ') || 'All product types'], ['Effective', `${d(draftRule.from)} – ${d(draftRule.to)}`]]} /></div>
        </div>
        {rule && diff.length > 0 && <div className="overflow-x-auto rounded-control border border-line"><table className="w-full min-w-[440px] text-[13px]"><thead className="bg-surface-2"><tr>{['Field', 'Previous value', 'New value'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-semibold text-ink-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-line">{diff.map(([k, a, b]) => <tr key={k}><td className="px-3 py-2 font-medium">{k}</td><td className="px-3 py-2 text-ink-3 line-through decoration-ink-3/40">{a}</td><td className="px-3 py-2 font-medium text-brand-dark">{b}</td></tr>)}</tbody></table></div>}
        {rule && !diff.length && <Alert tone="info" title="No changes yet">Go back to change a value, or cancel.</Alert>}
        {ov.length > 0 && <Alert tone="warning" title="Overlapping rule">{`This rule overlaps ${ov.map((o) => `${o.id} ${o.name} (P${o.priority})`).join(', ')} for the same ${draftRule.scope === 'Global' ? 'scope' : 'target'} and dates. `}{[draftRule, ...ov].sort(sortRules)[0].id === draftRule.id ? 'This rule has the higher priority and will apply.' : 'The other rule has the higher priority and will apply where they overlap.'}</Alert>}
        {orr.length > 0 && <Alert tone="info" title="Override">{`For ${target(draftRule, oname)}, this rule overrides ${orr.map((o) => `${o.id} ${o.name}`).join(', ')}.`}</Alert>}
        <Alert tone="info" title="Past transactions are not changed">Sales before {d(draftRule.from)} keep the commission snapshot recorded at payment time.</Alert>
        <Field label="Reason for this change" htmlFor="rw-reason" required error={E('reason')} hint="Saved to the rule’s change history and the audit log."><Textarea id="rw-reason" rows={2} value={reason} invalid={!!E('reason')} onChange={(e) => setReason(e.target.value)} /></Field>
        <Checkbox checked={ack} onChange={setAck} invalid={!!E('ack')} label="I have reviewed this rule, its priority and any overlap" description={E('ack')} />
      </div>}
    </Modal>
  );
}

/* ================= Screen 8 — rule details ================= */
export function RulePage() {
  const { rules, setRules, logAudit, cur } = useFin();
  const { orgs, toast } = useAdmin();
  const { goFin, rid, rdialog } = useFinNav();
  const r = rules.find((x) => x.id === rid);
  const [edit, setEdit] = useState(rdialog === 'edit');
  const [toggle, setToggle] = useState(false);
  const loading = useLoading(`rule-${rid}`);
  if (!r) return <EmptyState icon="percent" title="Rule not found" action={<Button onClick={() => goFin('fin-commission', 'rules')}>Back to rules</Button>} />;
  const st = effStatus(r);
  const oname = (id: string) => orgById(orgs, id)?.name ?? id;
  const used = TXNS.filter((t) => t.ruleId === r.id && isCaptured(t));
  const usd = (f: (t: (typeof TXNS)[number]) => number) => round2(used.reduce((s, t) => s + f(t) * t.fxUsd, 0));
  const academies = FIN_ACADEMIES.filter((v) => r.scope === 'Global' || (r.scope === 'Industry' && v.industry === r.industry) || (r.scope === 'Academy' && v.orgId === r.academyId));
  const ov = overlapsOf(r, rules); const orr = overridesOf(r, rules);
  const applyToggle = (reason: string) => {
    const nextStatus: RuleStatus = st === 'Inactive' ? (r.from > TODAY ? 'Scheduled' : 'Active') : 'Inactive';
    setRules((rs) => rs.map((x) => (x.id === r.id ? { ...x, status: nextStatus, history: [{ at: `${TODAY}T12:00`, by: ADMIN.name, text: `${nextStatus === 'Inactive' ? 'Deactivated' : 'Activated'} — ${reason}`, before: st, after: nextStatus }, ...x.history] } : x)));
    logAudit({ action: nextStatus === 'Inactive' ? 'Deactivated commission rule' : 'Activated commission rule', module: 'Commission', target: `${r.id} ${r.name}`, result: 'Success', desc: 'Applies to future sales only.', before: st, after: nextStatus, reason });
    toast({ tone: 'success', title: `${r.id} ${nextStatus === 'Inactive' ? 'deactivated' : 'activated'}`, body: `Past transactions keep their snapshot. ${PROTO}` });
  };
  return (
    <>
      <AdminHeader back={{ label: 'Commission rules', onClick: () => goFin('fin-commission', 'rules') }} title={r.name} meta={<><ScopeBadge s={r.scope} /><RuleBadge s={st} /></>} description={<span className="flex flex-wrap gap-x-3"><span className="font-mono">{r.id}</span><span>Priority {r.priority}</span><span>{d(r.from)} – {d(r.to)}</span></span>}
        actions={<><Button variant="outline" leftIcon="calculator" onClick={() => goFin('fin-commission', 'simulate', { id: r.id })}>Simulate</Button><Button variant="outline" onClick={() => setToggle(true)} disabled={!!r.to && r.to < TODAY}>{st === 'Inactive' ? 'Activate' : 'Deactivate'}</Button><Button leftIcon="edit" onClick={() => setEdit(true)}>Edit rule</Button></>} />
      {ov.length > 0 && <div className="mb-4"><Alert tone="warning" title="Overlapping rule">{`Overlaps ${ov.map((o) => `${o.id} ${o.name} (P${o.priority})`).join(', ')}. `}{[r, ...ov].sort(sortRules)[0].id === r.id ? 'This rule has the higher priority where they overlap.' : 'The other rule wins where they overlap.'}</Alert></div>}
      {loading ? <TableSkeleton rows={5} /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <Panel title="Rule configuration"><DL rows={[['Description', r.desc], ['Scope', r.scope === 'Global' ? 'Global' : `${r.scope}-specific`], ['Applies to', target(r, oname)], ['Commission type', r.type], ['Rate or amount', ruleSummary(r)], ['Product types', r.productTypes.join(', ') || 'All product types'], ['Effective date', d(r.from)], ['Expiry date', d(r.to)], ['Priority', `${r.priority} (lower wins within ${r.scope.toLowerCase()} rules)`], ['Current status', <RuleBadge s={st} />]]} /></Panel>
            {r.type === 'Tiered' && <Panel title="Rate structure"><div className="overflow-x-auto"><table className="w-full min-w-[360px] text-[13px]"><thead className="border-b border-line"><tr>{['Unit price (USD)', 'Rate'].map((h) => <th key={h} scope="col" className="py-2 text-start font-semibold text-ink-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-line">{r.tiers!.map((t) => <tr key={t.from}><td className="py-2">{t.to == null ? `${t.from} and above` : `${t.from} to under ${t.to}`}</td><td className="py-2 font-semibold">{t.rate}%</td></tr>)}</tbody></table></div></Panel>}
            <Panel title="Applicable Academies">
              <ul className="divide-y divide-line">{academies.map((v) => { const res = resolveRule(rules, v.orgId, v.industry, 'Mock examination', TODAY); const wins = res.rule?.id === r.id; return (
                <li key={v.orgId} className="flex flex-wrap items-center gap-2 py-2 text-[13px]"><span className="font-medium">{oname(v.orgId)}</span><span className="text-ink-3">{v.industry}</span><span className="ms-auto">{st !== 'Active' ? <Badge tone="neutral">{st}</Badge> : wins ? <Badge tone="success">Applies today</Badge> : <Badge tone="neutral">Overridden by {res.rule?.id}</Badge>}</span></li>); })}</ul>
              {orr.length > 0 && <p className="mt-3 text-[12px] text-ink-3">This rule overrides {orr.map((o) => `${o.id} ${o.name}`).join(', ')} for its target.</p>}
            </Panel>
            <Panel title="Change history"><Timeline items={r.history.map((h, i) => ({ id: `${r.id}-${i}`, at: h.at, actor: h.by, icon: 'edit', tone: 'neutral', text: h.text, detail: h.before || h.after ? `${h.before ? `${h.before} → ` : ''}${h.after ?? ''}` : undefined }))} /></Panel>
          </div>
          <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
            <Panel title="Usage summary" actions={<div className="w-36"><CurrencySelect id="rd-c" /></div>}>
              {used.length ? <DL cols={1} rows={[['Transactions using this rule', used.length.toLocaleString()], ['Net sales', money(toRep(usd((t) => t.gross - t.discount - t.refund - t.chargeback), cur), cur)], ['Commission recorded', money(toRep(usd((t) => t.commission), cur), cur)], ['First used', d(used[used.length - 1].at.slice(0, 10))], ['Last used', d(used[0].at.slice(0, 10))]]} />
                : <EmptyState compact icon="clock" title="Not used yet" body={st === 'Scheduled' ? `Applies to sales from ${d(r.from)}.` : 'No transaction has used this rule.'} />}
              <p className="mt-3 text-[12px] text-ink-3">Counted from each transaction’s stored snapshot, so the figures never change when the rule is edited.</p>
            </Panel>
          </aside>
        </div>)}
      {edit && <RuleWizard rule={r} onClose={() => setEdit(false)} />}
      <ConfirmDialog open={toggle} onClose={() => setToggle(false)} title={`${st === 'Inactive' ? 'Activate' : 'Deactivate'} ${r.name}?`} icon={st === 'Inactive' ? 'check-circle' : 'alert'} tone={st === 'Inactive' ? 'success' : 'warning'} destructive={st !== 'Inactive'} confirmLabel={st === 'Inactive' ? 'Activate rule' : 'Deactivate rule'} reason="required" reasonLabel="Reason"
        body={<>{r.id} · {ruleSummary(r)} · {target(r, oname)}</>} consequences={[st === 'Inactive' ? 'Applies to new sales that match it from today (or its start date).' : 'New sales fall back to the next matching rule.', 'Past transactions keep their commission snapshot.', 'Recorded in the change history and audit log.']} onConfirm={(reason) => { applyToggle(reason); setToggle(false); }} />
    </>
  );
}

/* ================= Screen 9 — commission simulation ================= */
export function SimulationPage() {
  if (!FIN_ACADEMIES.length) return <><Header /><ComTabs value="simulate" /><EmptyState icon="chart" title="No Academies yet" body="The simulator needs at least one Academy." /></>;
  return <Simulation />;
}
function Simulation() {
  const { rules } = useFin();
  const { orgs } = useAdmin();
  const { rid } = useFinNav();
  const [academy, setAcademy] = useState<string>(FIN_ACADEMIES[0].orgId);
  const [ptype, setPtype] = useState<ProductType>('Mock examination');
  const [ruleSel, setRuleSel] = useState<string>(rid ?? 'auto');
  const [date, setDate] = useState<Date | null>(new Date(2026, 11, 18));
  const [v, setV] = useState({ price: '159.00', qty: '1', disc: '10', tax: '0', feePct: '2.9', feeFixed: '0.30' });
  const n = (s: string) => (isNaN(Number(s)) ? 0 : Number(s));
  const fv = FIN_ACADEMIES.find((x) => x.orgId === academy)!;
  const when = date ? iso(date) : TODAY;
  const res = resolveRule(rules, academy, fv.industry, ptype, when);
  const rule = ruleSel === 'auto' ? res.rule : rules.find((r) => r.id === ruleSel);
  const invalid = n(v.price) <= 0 || n(v.qty) < 1 || n(v.disc) < 0 || n(v.disc) > 100 || n(v.tax) < 0;
  const gross = round2(n(v.price) * Math.max(1, Math.floor(n(v.qty))));
  const discount = round2((gross * n(v.disc)) / 100);
  const net = round2(gross - discount);
  const tax = round2((net * n(v.tax)) / 100);
  const commission = rule ? (rule.type === 'Fixed' ? Math.min(net, round2(rule.fixedUsd! * Math.floor(n(v.qty)))) : round2((net * rateFor(rule, n(v.price))) / 100)) : 0;
  const fee = round2(((net + tax) * n(v.feePct)) / 100 + n(v.feeFixed));
  const academyEarn = round2(net - commission);
  const candidates = rules.filter((r) => ruleMatches(r, academy, fv.industry, ptype, when)).sort(sortRules);
  const oname = (id: string) => orgById(orgs, id)?.name ?? id;
  return (
    <>
      <Header /><ComTabs value="simulate" />
      <div className="mb-4"><Alert tone="info" title="Sample calculation only">Amounts in USD. The simulator does not create a transaction or change any rule.</Alert></div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Inputs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Academy" htmlFor="sm-v"><Select id="sm-v" value={academy} onChange={setAcademy} options={FIN_ACADEMIES.map((x) => ({ value: x.orgId, label: oname(x.orgId), hint: x.industry }))} /></Field>
            <Field label="Product type" htmlFor="sm-pt"><Select id="sm-pt" value={ptype} onChange={(x) => setPtype(x as ProductType)} options={TYPES.map((t) => ({ value: t, label: t }))} /></Field>
            <Field label="Product selling price (USD)" htmlFor="sm-p" required error={n(v.price) <= 0 ? 'Enter a price above zero' : undefined}><TextInput id="sm-p" type="number" step="0.01" value={v.price} invalid={n(v.price) <= 0} onChange={(e) => setV({ ...v, price: e.target.value })} /></Field>
            <Field label="Quantity" htmlFor="sm-q" error={n(v.qty) < 1 ? 'At least 1' : undefined}><TextInput id="sm-q" type="number" min={1} value={v.qty} invalid={n(v.qty) < 1} onChange={(e) => setV({ ...v, qty: e.target.value })} /></Field>
            <Field label="Discount (%)" htmlFor="sm-d" error={n(v.disc) < 0 || n(v.disc) > 100 ? '0 to 100' : undefined}><TextInput id="sm-d" type="number" value={v.disc} onChange={(e) => setV({ ...v, disc: e.target.value })} /></Field>
            <Field label="Tax, if applicable (%)" htmlFor="sm-t" hint="Collected for the tax authority, not revenue."><TextInput id="sm-t" type="number" value={v.tax} onChange={(e) => setV({ ...v, tax: e.target.value })} /></Field>
            <Field label="Processing fee (%)" htmlFor="sm-fp"><TextInput id="sm-fp" type="number" step="0.1" value={v.feePct} onChange={(e) => setV({ ...v, feePct: e.target.value })} /></Field>
            <Field label="Processing fee (fixed, USD)" htmlFor="sm-ff"><TextInput id="sm-ff" type="number" step="0.01" value={v.feeFixed} onChange={(e) => setV({ ...v, feeFixed: e.target.value })} /></Field>
            <Field label="Sale date" htmlFor="sm-date" hint="Rules are matched by their effective dates."><DatePicker id="sm-date" value={date} onChange={setDate} /></Field>
            <Field label="Commission rule" htmlFor="sm-r"><Select id="sm-r" value={ruleSel} onChange={setRuleSel} options={[{ value: 'auto', label: `Automatic (${res.rule?.id ?? 'none'})`, hint: 'Uses precedence' }, ...rules.map((r) => ({ value: r.id, label: `${r.id} ${r.name}`, hint: effStatus(r) }))]} /></Field>
          </div>
        </Panel>
        <div className="space-y-5">
          <Panel title="Breakdown · USD">
            {invalid ? <Alert tone="error" title="Check the inputs">Fix the highlighted values to see the calculation.</Alert> : !rule ? <Alert tone="warning" title="No rule applies">No active rule matches this Academy, product type and date. Create a global default rule.</Alert> : <>
              <Breakdown cur="USD" lines={[{ k: 'Gross transaction amount', v: gross, strong: true }, { k: 'Discount', v: discount, op: '−' }, { k: 'Discounted amount (net sales)', v: net, op: '=', strong: true }, { k: `Commission · ${rule.type === 'Fixed' ? `USD ${rule.fixedUsd?.toFixed(2)} per unit` : `${rateFor(rule, n(v.price))}%`}`, v: commission, op: '−', note: `${rule.id} ${rule.name}` }, { k: 'Academy earnings (net settlement amount)', v: academyEarn, op: '=', strong: true }]} />
              <div className="mt-4 border-t border-line pt-3"><Breakdown cur="USD" lines={[{ k: 'Platform commission', v: commission }, { k: 'Processing fee', v: fee, op: '−', note: 'Paid by the platform' }, { k: 'Platform revenue (net)', v: round2(commission - fee), op: '=', strong: true }]} /></div>
              <p className="mt-3 text-[13px] text-ink-2">Customer pays <Money v={net + tax} cur="USD" strong />{tax > 0 && <> including <Money v={tax} cur="USD" /> tax</>}.</p>
              {commission - fee < 0 && <div className="mt-3"><Alert tone="warning" title="Negative platform revenue">The processing fee is higher than the commission on this sale.</Alert></div>}
            </>}
          </Panel>
          <Panel title="Rule resolution">
            {candidates.length ? <ol className="space-y-2">{candidates.map((c, i) => <li key={c.id} className={cx('flex flex-wrap items-center gap-2 rounded-control border p-2 text-[13px]', i === 0 ? 'border-brand/40 bg-brand-50' : 'border-line text-ink-3')}><span className="font-mono text-[12px]">{i + 1}.</span><ScopeBadge s={c.scope} /><span className="font-medium">{c.id} {c.name}</span><span className="ms-auto">{ruleSummary(c)}</span>{i === 0 ? <Badge tone="success">Applies</Badge> : <Badge tone="neutral">Overridden</Badge>}</li>)}</ol> : <EmptyState compact icon="percent" title="No matching rule" />}
            {ruleSel !== 'auto' && rule && candidates[0]?.id !== rule.id && <p className="mt-2 text-[12px] text-warning-700">You chose {rule.id} manually; automatic resolution would use {candidates[0]?.id ?? 'no rule'}.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
