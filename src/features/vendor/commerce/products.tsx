/* VCS · M10 · Product dashboard (1), all products (2), product details (3) and the product creation wizard:
   examination selection (4), basic information (5), product type (6) and marketplace preview (7). */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, Pagination, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, SERIES } from '@/features/admin/core/charts';
import { KpiTile, SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, SampleTag, VLoadError, fmtD, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { TAX, taxName, taxChildren } from '@/data/domain/vendorIdentity';
import { FSel } from '@/features/vendor/examinations/home';
import { GuardBtn, fmtMin } from '@/features/vendor/examinations/kit';
import { EBadge } from '@/features/vendor/examinations/kit';
import { examType, type Exam } from '@/data/domain/vendorExaminations';
import { money } from '@/data/domain/platformFinance';
import { COVERS, CURRENCIES, LSTATUSES, PROD_TYPES, PSTATUSES, P_TREND, TODAY, promoStatus, prodType, type ExamRef, type LEvent, type MAct, type PStatus, type Product, type ProdType } from '@/data/domain/vendorCommerce';
import { CheckList, Cover, ExamStateBadge, LBadge, MarketCard, MarketDetail, MkTabs, PBadge, PROTO_M, TypeTag, blockers, eligibleExams, examInfo, fmtM, liveOf, listPrice, pricingErrors, productChecks, pstatus, useMk, warns } from '@/features/vendor/commerce/kit';

const uniq = <T,>(xs: T[]) => [...new Set(xs)];
export const ACT: Record<string, { icon: IconName; tone: 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral' }> = {
  created: { icon: 'plus', tone: 'brand' }, updated: { icon: 'edit', tone: 'neutral' }, submitted: { icon: 'eye', tone: 'info' }, approved: { icon: 'check-circle', tone: 'success' }, published: { icon: 'badge-check', tone: 'brand' },
  unpublished: { icon: 'x-circle', tone: 'warning' }, price: { icon: 'tags', tone: 'neutral' }, promotion: { icon: 'ticket', tone: 'info' }, archived: { icon: 'inbox', tone: 'neutral' }, exam: { icon: 'layers', tone: 'info' },
  listing: { icon: 'store', tone: 'warning' }, storefront: { icon: 'layout', tone: 'brand' }, domain: { icon: 'globe', tone: 'info' }, whitelabel: { icon: 'palette', tone: 'brand' },
};
export const actItems = (xs: MAct[]) => xs.map((a) => ({ id: a.id, at: a.at, actor: a.who, text: a.text, icon: ACT[a.kind]?.icon ?? 'info', tone: ACT[a.kind]?.tone ?? 'neutral' }));
const diffOf = (d: string): Product['difficulty'] => (d === 'Easy' ? 'Beginner' : d === 'Hard' ? 'Advanced' : 'Intermediate');
const certFor = (sub: string, cat: string) => ({ 'it-cloud-sec': 'c-csa', 'it-cloud-arch': 'c-cap', 'e-struct': 'c-sef' } as Record<string, string>)[sub] ?? ({ 'it-cloud': 'c-csa', 'e-struct': 'c-sef' } as Record<string, string>)[cat] ?? '';
const DEFAULT_FAQ = [
  { q: 'How long do I have access?', a: 'You can start within 90 days of purchase.' },
  { q: 'Is this the official exam?', a: 'No. This is independent practice material and is not affiliated with any certification body.' },
  { q: 'Can I get a refund?', a: 'Refunds follow the VCS marketplace refund policy: within 14 days if you haven’t started an attempt.' },
];

/** New draft product from one or more published examination versions. */
export function useCreateProduct() {
  const { setProducts, allProducts, org, allExams, go, toast, logM, myName } = useMk();
  return (refs: ExamRef[], type: ProdType) => {
    const all = allProducts.map((x) => x.id);
    const prefix = org.id === 'ORG-2003' ? 'PRD-AT-' : 'PRD-NW-';
    const id = `${prefix}${String(Math.max(0, ...all.filter((x) => x.startsWith(prefix)).map((x) => Number(x.slice(-3)) || 0)) + 1).padStart(3, '0')}`;
    const e0 = allExams.find((e) => e.id === refs[0].examId)!; const c = e0.versions.find((v) => v.v === refs[0].v)!.cfg; const b = c.basic;
    const name = type === 'bundle' ? `${b.name.split(' – ')[0]} – Bundle` : b.name;
    const ex = refs.map((r) => examInfo(allExams, r));
    const p: Product = {
      id, orgId: org.id, name, short: b.short, desc: b.desc, image: 'cover-shield', industry: b.industry, category: b.category, domain: b.domain, lang: b.lang, tags: [...b.tags], outcomes: [], audience: '', highlights: [`${ex.reduce((a, x) => a + x.questions, 0)} questions`, ex.length > 1 ? `${ex.length} examinations` : examType(b.type).label],
      type, exams: refs, certId: certFor(b.subcategory, b.category), difficulty: diffOf(b.difficulty), archived: false, created: TODAY, updated: TODAY, createdBy: myName,
      pricing: { free: false, base: 0, currency: 'USD', sale: null, saleFrom: '', saleTo: '', tax: 'exclusive', validFrom: TODAY, validTo: '', visibility: 'public', showCompare: true }, priceHistory: [],
      events: [{ id: `PE-${Date.now() % 100000}`, at: TODAY + 'T11:40', kind: 'created', by: myName, text: `created the product from ${refs.map((r) => `${r.examId} v${r.v}`).join(' and ')}` }],
      listing: { status: 'Draft', title: name, short: b.short, detail: b.desc, images: ['cover-shield'], highlights: [], features: ['Answer explanations after submission', 'Results by section'], outcomes: [], audience: '', faq: DEFAULT_FAQ, keywords: [...b.tags], category: b.subcategory || b.category, lang: b.lang, checks: {}, events: [], version: 1 },
    };
    setProducts((xs) => [p, ...xs]);
    logM({ kind: 'created', text: `created ${id} ${name}`, ref: id });
    toast({ tone: 'success', title: `Draft product ${id} created`, body: `Pinned to ${refs.map((r) => `${r.examId} v${r.v}`).join(', ')}. ${PROTO_M}` });
    go({ page: 'mk', view: 'edit', id, filter: { step: 'basic' } });
  };
}

/* ======================= 1 · Product dashboard ======================= */
const RANGES = [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }];
export function ProductDashboard() {
  const { products, promos, mact, org, go, can, why, dataMode, toast } = useMk();
  const loading = useLoading('mk-home');
  const [range, setRange] = useState('90');
  const [gran, setGran] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const st = (s: PStatus) => products.filter((p) => pstatus(p) === s).length;
  const promoted = products.filter((p) => promos.some((x) => promoStatus(x) === 'Active' && x.products.includes(p.id))).length;
  const by = (f: (p: Product) => string) => { const m: Record<string, number> = {}; products.forEach((p) => { const k = f(p); m[k] = (m[k] ?? 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v })); };
  const bucket = (p: Product) => (p.pricing.free ? 'Free' : p.pricing.base < 20 ? 'Under 20' : p.pricing.base < 30 ? '20–29' : p.pricing.base < 50 ? '30–49' : '50 and over');
  const priceB = ['Free', 'Under 20', '20–29', '30–49', '50 and over'].map((k) => ({ k, v: products.filter((p) => bucket(p) === k).length }));
  const T = P_TREND[gran];
  if (dataMode === 'error') return <><PageHead title="Product Management" /><VLoadError what="products" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  const charts: [string, string, { k: string; v: number }[]][] = [
    ['Products by industry', 'Taxonomy industry of each product', by((p) => taxName(p.industry))],
    ['Products by examination type', 'Type of the pinned examination', by((p) => prodType(p.type).label)],
    ['Products by publication status', 'Derived from listing status', PSTATUSES.map((s) => ({ k: s, v: st(s) })).filter((x) => x.v)],
    ['Products by language', 'Product language', by((p) => p.lang)],
  ];
  return (
    <div>
      <PageHead title="Product Management" meta={<SampleTag />} description={<>Turn published examinations from <b>{org.name.replace(/\.$/, '')}</b> into marketplace products. Today is {fmtD(TODAY)}.</>}
        actions={<><select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value)} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}>{RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
          <GuardBtn reason={why.create} leftIcon="plus" onClick={() => go({ page: 'mk', view: 'new' })}>Create product</GuardBtn></>} />
      <MkTabs value="home" counts={{ list: products.length }} />
      {!products.length && !loading ? <EmptyState icon="store" title="No products yet" body="Create a product from one of your published examinations. Products are reviewed by VCS before they appear in the marketplace." action={can.create ? <Button leftIcon="plus" onClick={() => go({ page: 'mk', view: 'new' })}>Create product</Button> : undefined} /> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile label="Total products" value={products.length} icon="store" loading={loading} onClick={() => go({ page: 'mk', view: 'list' })} />
          <KpiTile label="Active products" value={products.length - st('Archived') - st('Unpublished')} icon="check-circle" tone="success" hint="Draft, in review, approved or published" loading={loading} />
          <KpiTile label="Draft products" value={st('Draft')} icon="edit" tone="neutral" loading={loading} onClick={() => go({ page: 'mk', view: 'list', filter: { status: 'Draft' } })} />
          <KpiTile label="Pending review" value={st('Pending Review')} icon="eye" tone="info" hint="With the VCS marketplace review team" loading={loading} onClick={() => go({ page: 'mk', view: 'list', filter: { status: 'Pending Review' } })} />
          <KpiTile label="Published products" value={st('Published')} icon="badge-check" tone="brand" loading={loading} onClick={() => go({ page: 'mk', view: 'list', filter: { status: 'Published' } })} />
          <KpiTile label="Unpublished products" value={st('Unpublished')} icon="x-circle" tone="warning" loading={loading} onClick={() => go({ page: 'mk', view: 'list', filter: { status: 'Unpublished' } })} />
          <KpiTile label="With active promotions" value={promoted} icon="ticket" tone="info" loading={loading} onClick={() => go({ page: 'mk', view: 'promotions' })} />
          <KpiTile label="Archived products" value={st('Archived')} icon="inbox" tone="neutral" loading={loading} onClick={() => go({ page: 'mk', view: 'list', filter: { status: 'Archived' } })} />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <ChartCard title="Product creation trend" subtitle="Products created and published · illustrative sample" legend={[{ name: 'Created', color: SERIES[0] }, { name: 'Published', color: SERIES[1] }]}
            controls={<div role="radiogroup" aria-label="Granularity" className="inline-flex rounded-control border border-line p-0.5">{(['daily', 'weekly', 'monthly'] as const).map((g) => <button key={g} role="radio" aria-checked={gran === g} onClick={() => setGran(g)} className={cx('rounded-[6px] px-2 py-1 text-[12px] font-medium capitalize cursor-pointer', focusRing, gran === g ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{g}</button>)}</div>}
            table={{ head: ['Period', 'Created', 'Published'], rows: T.labels.map((l, i) => [l, T.created[i], T.published[i]]) }}>
            <GroupedBars labels={T.labels} series={[{ name: 'Created', color: SERIES[0], values: T.created }, { name: 'Published', color: SERIES[1], values: T.published }]} />
          </ChartCard>
          <ChartCard title="Product price distribution" subtitle="Base price in each product’s own currency" table={{ head: ['Price band', 'Products'], rows: priceB.map((x) => [x.k, x.v]) }}><HBarList items={priceB} color={SERIES[2]} /></ChartCard>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {charts.map(([t, s, items], i) => <ChartCard key={t} title={t} subtitle={s} table={{ head: ['Group', 'Products'], rows: items.map((x) => [x.k, x.v]) }}><HBarList items={items} color={SERIES[i % 4]} /></ChartCard>)}
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Recent activity" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'mk', view: 'list' })}>All products</Button>}>
            {loading ? <TableSkeleton rows={4} cols={2} /> : <Timeline items={actItems(mact.filter((a) => a.orgId === org.id).slice(0, 8))} />}
          </Panel>
          <Panel title="Quick actions">
            <div className="grid gap-2">
              {([['plus', 'Create product', 'From a published examination', () => go({ page: 'mk', view: 'new' }), why.create], ['tags', 'Manage pricing', 'Prices, discounts and price history', () => go({ page: 'mk', view: 'pricing' }), null], ['store', 'View marketplace listings', 'Review status and publication', () => go({ page: 'mk', view: 'listings' }), null], ['layout', 'Configure storefront', 'Your public Academy page', () => go({ page: 'wl', view: 'sf-home' }), null]] as [IconName, string, string, () => void, string | null][]).map(([icon, t, d, f, block]) => (
                <button key={t} onClick={f} disabled={!!block} title={block ?? undefined} className={cx('flex items-center gap-3 rounded-control border border-line px-3 py-2.5 text-start hover:border-brand-200 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer', focusRing)}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={icon} size={17} /></span><span className="min-w-0"><span className="block text-[14px] font-medium">{t}</span><span className="block text-[12px] text-ink-3">{d}</span></span></button>))}
            </div>
          </Panel>
        </div>
      </>}
    </div>
  );
}

/* ======================= 2 · All products ======================= */
type K = 'name' | 'id' | 'price' | 'status' | 'updated';
export function ProductList() {
  const { products, promos, route, go, can, why, dataMode, toast, allExams, update, logM, setProducts, myName, allProducts } = useMk();
  const f = route.filter ?? {};
  const loading = useLoading('mk-list');
  const [q, setQ] = useState(f.q ?? '');
  const empty0 = { exam: '', industry: '', type: '', price: '', currency: '', status: f.status ?? '', market: '', date: '' };
  const [fl, setFl] = useState(empty0);
  const [sort, setSort] = useState<Sort<K>>({ k: 'updated', d: -1 });
  const [page, setPage] = useState(1); const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>(route.select ?? []);
  const [dialog, setDialog] = useState(route.dialog ?? '');
  const inBand = (p: Product, b: string) => (b === 'free' ? p.pricing.free : b === 'lt20' ? !p.pricing.free && p.pricing.base < 20 : b === '20-49' ? p.pricing.base >= 20 && p.pricing.base < 50 : p.pricing.base >= 50);
  const rows = useMemo(() => products.filter((p) => (!q || `${p.id} ${p.name}`.toLowerCase().includes(q.toLowerCase())) && (!fl.exam || p.exams.some((e) => e.examId === fl.exam)) && (!fl.industry || p.industry === fl.industry)
    && (!fl.type || p.type === fl.type) && (!fl.price || inBand(p, fl.price)) && (!fl.currency || p.pricing.currency === fl.currency) && (!fl.status || pstatus(p) === fl.status) && (!fl.market || p.listing.status === fl.market)
    && (!fl.date || p.updated >= ({ '7': '2026-12-11', '30': '2026-11-18', '90': '2026-09-19' } as Record<string, string>)[fl.date]))
    .sort(cmp<Product>((p) => ({ name: p.name, id: p.id, price: p.pricing.free ? 0 : p.pricing.base, status: pstatus(p), updated: p.updated }[sort.k]), sort.d)), [products, q, fl, sort]);
  const shown = rows.slice((page - 1) * size, page * size);
  const selected = products.filter((p) => sel.includes(p.id));
  const setF = (k: keyof typeof fl, v: string) => { setFl((x) => ({ ...x, [k]: v })); setPage(1); };
  const anyF = q || Object.values(fl).some(Boolean);
  const clear = () => { setQ(''); setFl({ ...empty0, status: '' }); };
  const submittable = selected.filter((p) => ['Draft', 'Changes Requested', 'Not started'].includes(p.listing.status) && !p.archived && !blockers(productChecks(p, allExams)).length);
  const archivable = selected.filter((p) => !p.archived && !['Published', 'Submitted', 'Under Review'].includes(p.listing.status));
  const unpublishable = selected.filter((p) => p.listing.status === 'Published' && !p.archived);
  const dup = (p: Product) => {
    const n = Math.max(...allProducts.filter((x) => x.id.startsWith(p.id.slice(0, 7))).map((x) => Number(x.id.slice(-3)) || 0)) + 1; const id = `${p.id.slice(0, 7)}${String(n).padStart(3, '0')}`;
    setProducts((xs) => [{ ...p, id, name: `${p.name} (copy)`, created: TODAY, updated: TODAY, archived: false, createdBy: myName, priceHistory: [], events: [{ id: `PE-${n}`, at: `${TODAY}T11:40`, kind: 'created', by: myName, text: `duplicated from ${p.id}` }], listing: { ...p.listing, status: 'Draft', title: `${p.listing.title} (copy)`, submitted: undefined, reviewed: undefined, published: undefined, feedback: undefined, reviewer: undefined, events: [], version: 1 } }, ...xs]);
    logM({ kind: 'created', text: `duplicated ${p.id} as ${id}`, ref: id });
    toast({ tone: 'success', title: `Duplicated as ${id}`, body: `Same examination versions and price; the listing starts as a draft. ${p.id} is unchanged. ${PROTO_M}` });
  };
  const exams = uniq(products.flatMap((p) => p.exams.map((e) => e.examId)));
  if (dataMode === 'error') return <><PageHead title="All products" /><VLoadError what="products" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  return (
    <div>
      <PageHead title="All products" description="Every marketplace product in this organization, the examination version it sells, and its review and listing status."
        actions={<><Button variant="outline" leftIcon="download" onClick={() => setDialog('export')}>Export</Button><GuardBtn reason={why.create} leftIcon="plus" onClick={() => go({ page: 'mk', view: 'new' })}>Create product</GuardBtn></>} />
      <MkTabs value="list" counts={{ list: products.length }} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by product name or ID" className="w-full sm:w-72" />
        <FSel label="Examination" value={fl.exam} onChange={(v) => setF('exam', v)} all="All examinations" options={exams.map((e) => ({ value: e, label: e }))} />
        <FSel label="Industry" value={fl.industry} onChange={(v) => setF('industry', v)} all="All industries" options={uniq(products.map((p) => p.industry)).map((v) => ({ value: v, label: taxName(v) }))} />
        <FSel label="Product type" value={fl.type} onChange={(v) => setF('type', v)} all="All product types" options={PROD_TYPES.map((t) => ({ value: t.id, label: t.label }))} />
        <FSel label="Price range" value={fl.price} onChange={(v) => setF('price', v)} all="Any price" options={[{ value: 'free', label: 'Free' }, { value: 'lt20', label: 'Under 20' }, { value: '20-49', label: '20–49' }, { value: '50', label: '50 and over' }]} />
        <FSel label="Currency" value={fl.currency} onChange={(v) => setF('currency', v)} all="All currencies" options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        <FSel label="Publication status" value={fl.status} onChange={(v) => setF('status', v)} all="All statuses" options={PSTATUSES.map((s) => ({ value: s, label: s }))} />
        <FSel label="Marketplace status" value={fl.market} onChange={(v) => setF('market', v)} all="Any listing status" options={LSTATUSES.map((s) => ({ value: s, label: s === 'Published' ? 'Listed (published)' : s }))} />
        <FSel label="Updated date" value={fl.date} onChange={(v) => setF('date', v)} all="Any update date" options={[{ value: '7', label: 'Updated in last 7 days' }, { value: '30', label: 'Updated in last 30 days' }, { value: '90', label: 'Updated in last 90 days' }]} />
        {anyF && <Button variant="ghost" onClick={clear}>Clear filters</Button>}
      </div>
      {sel.length > 0 && (
        <div role="region" aria-label="Bulk actions" className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-brand-200 bg-brand-50 px-3 py-2 text-[14px]">
          <b>{sel.length} selected</b>
          <Button size="sm" variant="outline" leftIcon="eye" disabled={!can.edit} onClick={() => setDialog('submit')}>Submit for review</Button>
          <Button size="sm" variant="outline" leftIcon="x-circle" disabled={!can.publish} onClick={() => setDialog('unpublish')}>Unpublish</Button>
          <Button size="sm" variant="outline" leftIcon="inbox" disabled={!can.edit} onClick={() => setDialog('archive')}>Archive</Button>
          <Button size="sm" variant="ghost" onClick={() => setSel([])}>Clear</Button>
          <span className="w-full text-[12px] text-ink-2 md:ms-auto md:w-auto">Bulk actions never change a product’s examination or its published content.</span>
        </div>)}
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={8} cols={8} /> : !rows.length ? (products.length ? <NoResults q={q} filtered={!!anyF} onClear={clear} /> : <EmptyState icon="store" title="No products yet" body="Create your first product from a published examination." action={can.create ? <Button leftIcon="plus" onClick={() => go({ page: 'mk', view: 'new' })}>Create product</Button> : undefined} />) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-[14px]">
              <thead><tr className="border-b border-line bg-surface-2 text-start text-[12px] text-ink-3">
                <th scope="col" className="w-10 px-3 py-2"><Checkbox checked={shown.length > 0 && shown.every((p) => sel.includes(p.id))} indeterminate={shown.some((p) => sel.includes(p.id)) && !shown.every((p) => sel.includes(p.id))} onChange={(v) => setSel((s) => (v ? uniq([...s, ...shown.map((p) => p.id)]) : s.filter((x) => !shown.some((p) => p.id === x))))} label={<span className="sr-only">Select page</span>} /></th>
                <SortTh k="name" label="Product" sort={sort} setSort={setSort} /><SortTh k="id" label="Product ID" sort={sort} setSort={setSort} />
                <th scope="col" className="px-3 py-2 font-semibold">Examination</th><th scope="col" className="px-3 py-2 font-semibold">Industry</th><th scope="col" className="px-3 py-2 font-semibold">Product type</th>
                <SortTh k="price" label="Price" sort={sort} setSort={setSort} className="text-end" /><th scope="col" className="px-3 py-2 font-semibold">Currency</th>
                <SortTh k="status" label="Status" sort={sort} setSort={setSort} /><th scope="col" className="px-3 py-2 font-semibold">Marketplace</th>
                <SortTh k="updated" label="Updated" sort={sort} setSort={setSort} /><th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr></thead>
              <tbody>
                {shown.map((p) => { const ex = p.exams.map((r) => examInfo(allExams, r)); const bad = ex.find((x) => x.state !== 'ok' && x.state !== 'scheduled'); const lp = listPrice(p, promos); const perr = pricingErrors(p.pricing).length > 0; return (
                  <tr key={p.id} className={cx('border-b border-line last:border-0 hover:bg-surface-2/60', sel.includes(p.id) && 'bg-brand-50/50')}>
                    <td className="px-3 py-2.5"><Checkbox checked={sel.includes(p.id)} onChange={(v) => setSel((s) => (v ? [...s, p.id] : s.filter((x) => x !== p.id)))} label={<span className="sr-only">Select {p.name}</span>} /></td>
                    <td className="px-3 py-2.5"><div className="flex items-center gap-3"><Cover id={p.image} className="h-10 w-10 shrink-0" compact /><button onClick={() => go({ page: 'mk', view: 'product', id: p.id })} className={cx('max-w-[280px] text-start font-medium hover:text-brand-dark hover:underline cursor-pointer rounded', focusRing)}>{p.name}</button></div></td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-ink-3">{p.id}</td>
                    <td className="px-3 py-2.5"><div className="flex flex-col gap-1">{p.exams.map((r) => <span key={r.examId} className="whitespace-nowrap text-[13px]">{r.examId} <span className="text-ink-3">v{r.v}</span></span>)}{bad && <ExamStateBadge s={bad.state} note={bad.state === 'outdated' ? 'Version outdated' : bad.state === 'not-published' ? 'Exam not published' : 'Exam unavailable'} />}</div></td>
                    <td className="px-3 py-2.5 text-ink-2">{taxName(p.industry)}</td>
                    <td className="px-3 py-2.5"><TypeTag t={p.type} /></td>
                    <td className="px-3 py-2.5 text-end tabular">{perr ? <Badge tone="error" dot>Invalid</Badge> : <><span className="font-medium">{fmtM(lp.now, p.pricing.currency)}</span>{lp.was != null && <span className="block text-[12px] text-ink-3 line-through">{money(lp.was, p.pricing.currency)}</span>}</>}</td>
                    <td className="px-3 py-2.5 text-ink-2">{p.pricing.currency}</td>
                    <td className="px-3 py-2.5"><PBadge s={pstatus(p)} /></td>
                    <td className="px-3 py-2.5"><LBadge s={p.listing.status} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{fmtD(p.updated)}</td>
                    <td className="px-3 py-2.5 text-end"><Menu trigger={({ toggle, open }) => <Button size="sm" variant="ghost" aria-label={`Actions for ${p.id}`} aria-expanded={open} onClick={toggle}><Icon name="more" size={16} /></Button>}
                      items={[{ label: 'View', icon: 'eye', onSelect: () => go({ page: 'mk', view: 'product', id: p.id }) }, { label: 'Edit', icon: 'edit', disabled: !can.edit || p.archived, onSelect: () => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'basic' } }) }, { label: 'Duplicate', icon: 'copy', disabled: !can.create, onSelect: () => dup(p) }]} /></td>
                  </tr>); })}
              </tbody>
            </table>
          </div>)}
        {!loading && rows.length > 0 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / size))} onPage={setPage} total={rows.length} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>}
      </div>
      <BulkDialog open={dialog === 'submit'} onClose={() => setDialog('')} title="Submit products for marketplace review" icon="eye" tone="info" selected={selected} ok={submittable} confirm="Submit"
        why={(p) => (p.archived ? 'Archived' : !['Draft', 'Changes Requested', 'Not started'].includes(p.listing.status) ? `Listing is ${p.listing.status.toLowerCase()}` : `${blockers(productChecks(p, allExams)).length} blocking issue(s)`)}
        onConfirm={() => { submittable.forEach((p) => update(p.id, (x) => ({ ...x, listing: { ...x.listing, status: 'Submitted', submitted: TODAY, events: [lev('submitted', myName), ...x.listing.events] } }))); logM({ kind: 'submitted', text: `submitted ${submittable.length} product(s) for marketplace review` }); toast({ tone: 'success', title: `${submittable.length} submitted for review`, body: `VCS marketplace review usually takes 2–3 working days (simulated). ${PROTO_M}` }); setSel([]); setDialog(''); }} />
      <BulkDialog open={dialog === 'archive'} onClose={() => setDialog('')} title="Archive products" icon="inbox" tone="warning" selected={selected} ok={archivable} confirm="Archive"
        why={(p) => (p.archived ? 'Already archived' : p.listing.status === 'Published' ? 'Published — unpublish it first' : 'In marketplace review')}
        note="Archived products are hidden from your product list by default. Candidates who bought them keep access to the examination version they purchased."
        onConfirm={() => { archivable.forEach((p) => update(p.id, (x) => ({ ...x, archived: true }))); logM({ kind: 'archived', text: `archived ${archivable.length} product(s)` }); toast({ tone: 'success', title: `${archivable.length} archived`, body: PROTO_M }); setSel([]); setDialog(''); }} />
      <BulkDialog open={dialog === 'unpublish'} onClose={() => setDialog('')} title="Unpublish products" icon="x-circle" tone="warning" selected={selected} ok={unpublishable} confirm="Unpublish"
        why={() => 'Not published'} note="Unpublishing removes the listing from the marketplace and your storefront. Past purchasers keep access; prices of past purchases don’t change."
        onConfirm={() => { unpublishable.forEach((p) => update(p.id, (x) => ({ ...x, listing: { ...x.listing, status: 'Unpublished', events: [lev('unpublished', myName), ...x.listing.events] } }))); logM({ kind: 'unpublished', text: `unpublished ${unpublishable.length} product(s)` }); toast({ tone: 'success', title: `${unpublishable.length} unpublished (simulated)`, body: 'Nothing was removed from the real marketplace.' }); setSel([]); setDialog(''); }} />
      <Modal open={dialog === 'export'} onClose={() => setDialog('')} title="Export products" icon="download" tone="brand" description="Visual only — no file is created in this prototype." footer={<><Button variant="outline" onClick={() => setDialog('')}>Cancel</Button><Button leftIcon="download" onClick={() => { setDialog(''); toast({ tone: 'info', title: 'Export prepared (simulated)', body: `${sel.length || rows.length} products · CSV. No file was downloaded.` }); }}>Export CSV</Button></>}>
        <p className="text-[14px] text-ink-2">{sel.length ? `${sel.length} selected products` : `${rows.length} products matching the current filters`} · product, examination version, price, currency, status and listing status.</p>
      </Modal>
    </div>
  );
}
export const lev = (kind: LEvent['kind'], by: string, note?: string): LEvent => ({ id: `LE-${Date.now() % 100000}${Math.floor(Math.random() * 90 + 10)}`, at: `${TODAY}T11:40`, kind, by, note });
function BulkDialog({ open, onClose, title, icon, tone, selected, ok, why, confirm, note, onConfirm }: { open: boolean; onClose: () => void; title: string; icon: IconName; tone: 'info' | 'warning'; selected: Product[]; ok: Product[]; why: (p: Product) => string; confirm: string; note?: string; onConfirm: () => void }) {
  const skip = selected.filter((p) => !ok.includes(p));
  return (
    <Modal open={open} onClose={onClose} title={title} icon={icon} tone={tone} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok.length} onClick={onConfirm}>{confirm} {ok.length || ''}</Button></>}>
      <div className="space-y-3 text-[14px]">
        {note && <p className="text-ink-2">{note}</p>}
        <p><b>{ok.length}</b> of {selected.length} selected product(s) can be included.</p>
        {skip.length > 0 && <div className="rounded-control border border-line"><p className="border-b border-line bg-surface-2 px-3 py-2 text-[12px] font-semibold text-ink-3">Skipped</p><ul className="divide-y divide-line">{skip.map((p) => <li key={p.id} className="flex justify-between gap-3 px-3 py-2 text-[13px]"><span className="min-w-0 truncate">{p.id} · {p.name}</span><span className="shrink-0 text-ink-3">{why(p)}</span></li>)}</ul></div>}
        <p className="text-[12px] text-ink-3">{PROTO_M}</p>
      </div>
    </Modal>
  );
}

/* ======================= 3 · Product details ======================= */
const TABS: { value: string; label: string; icon: IconName }[] = [{ value: 'overview', label: 'Overview', icon: 'info' }, { value: 'exam', label: 'Examination details', icon: 'clipboard' }, { value: 'pricing', label: 'Pricing', icon: 'tags' }, { value: 'listing', label: 'Marketplace listing', icon: 'store' }, { value: 'promotions', label: 'Promotions', icon: 'ticket' }, { value: 'activity', label: 'Activity history', icon: 'clock' }];
export function ProductDetails({ id }: { id?: string }) {
  const { productById, route, go, can, why, allExams, promos, update, toast, logM, myName, org, setProducts, allProducts } = useMk();
  const p = productById(id);
  const [tab, setTab] = useState(route.filter?.tab ?? 'overview');
  const [dialog, setDialog] = useState(route.dialog ?? '');
  if (!p || p.orgId !== org.id) return <><PageHead title="Product not found" back={{ label: 'All products', onClick: () => go({ page: 'mk', view: 'list' }) }} /><EmptyState icon="store" title="This product isn’t in this organization" /></>;
  const s = pstatus(p); const ex = p.exams.map((r) => examInfo(allExams, r)); const checks = productChecks(p, allExams); const lp = listPrice(p, promos);
  const outdated = ex.filter((x) => x.state === 'outdated'); const missing = ex.filter((x) => ['not-published', 'withdrawn', 'missing'].includes(x.state));
  const pe = pricingErrors(p.pricing);
  const myPromos = promos.filter((x) => x.products.includes(p.id));
  const newOnLive = () => {
    const n = Math.max(...allProducts.filter((x) => x.id.startsWith(p.id.slice(0, 7))).map((x) => Number(x.id.slice(-3)) || 0)) + 1; const nid = `${p.id.slice(0, 7)}${String(n).padStart(3, '0')}`;
    const refs = p.exams.map((r) => { const e = allExams.find((x) => x.id === r.examId); return e ? { examId: r.examId, v: liveOf(e)?.v ?? r.v } : r; });
    setProducts((xs) => [{ ...p, id: nid, exams: refs, name: p.name.replace(/ \(2025 edition\)/, ''), archived: false, created: TODAY, updated: TODAY, createdBy: myName, priceHistory: [], events: [{ id: `PE-${n}`, at: `${TODAY}T11:40`, kind: 'created', by: myName, text: `created from ${p.id} on ${refs.map((r) => `${r.examId} v${r.v}`).join(', ')}` }], listing: { ...p.listing, status: 'Draft', submitted: undefined, reviewed: undefined, published: undefined, feedback: undefined, events: [], version: 1 } }, ...xs]);
    logM({ kind: 'created', text: `created ${nid} on the current examination version (from ${p.id})`, ref: nid });
    toast({ tone: 'success', title: `Draft ${nid} created on ${refs.map((r) => `${r.examId} v${r.v}`).join(', ')}`, body: `${p.id} keeps v${p.exams[0].v}; past buyers are unaffected. ${PROTO_M}` });
    go({ page: 'mk', view: 'product', id: nid });
  };
  const L = p.listing;
  return (
    <div>
      <PageHead back={{ label: 'All products', onClick: () => go({ page: 'mk', view: 'list' }) }} title={p.name} meta={<><PBadge s={s} /><LBadge s={L.status} /></>}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-mono text-[12px] text-ink-3">{p.id}</span><TypeTag t={p.type} /><span>{p.exams.map((r) => `${r.examId} v${r.v}`).join(' + ')}</span></span>}
        actions={<>
          <Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'preview' } })}>Preview</Button>
          {!p.archived && ['Draft', 'Changes Requested', 'Rejected', 'Not started'].includes(L.status) && <GuardBtn reason={why.edit} leftIcon="edit" variant="outline" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'basic' } })}>Edit product</GuardBtn>}
          {L.status === 'Approved' && <GuardBtn reason={why.publish} leftIcon="badge-check" onClick={() => go({ page: 'mk', view: 'listing-publish', id: p.id })}>Publish listing</GuardBtn>}
          {L.status === 'Published' && <GuardBtn reason={why.publish} variant="outline" leftIcon="x-circle" onClick={() => setDialog('unpublish')}>Unpublish</GuardBtn>}
          {['Draft', 'Changes Requested'].includes(L.status) && !p.archived && <GuardBtn reason={why.edit} leftIcon="eye" onClick={() => go({ page: 'mk', view: 'listing-edit', id: p.id })}>Edit listing</GuardBtn>}
          {!p.archived && !['Published', 'Submitted', 'Under Review'].includes(L.status) && <GuardBtn reason={why.edit} variant="ghost" leftIcon="inbox" onClick={() => setDialog('archive')}>Archive</GuardBtn>}
        </>} />
      <div className="mb-4 space-y-3">
        {missing.length > 0 && <Alert tone="error" title="Examination not available for sale">{missing.map((x) => `${x.ref.examId} v${x.ref.v} — ${x.note}`).join('. ')}. This product can’t be submitted or published until the examination version is published in Examination Management.</Alert>}
        {outdated.length > 0 && <Alert tone="warning" title="A newer examination version is published" action={can.create ? <Button size="sm" variant="outline" onClick={newOnLive}>Create product on v{outdated[0].live?.v}</Button> : undefined}>{outdated.map((x) => `${x.ref.examId} v${x.ref.v} was superseded by v${x.live?.v}`).join('. ')}. This product keeps v{outdated[0].ref.v} — the version its buyers purchased. To sell the new version, create a product on it; this one isn’t changed automatically.</Alert>}
        {pe.length > 0 && <Alert tone="error" title="Invalid pricing" action={can.pricing ? <Button size="sm" variant="outline" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'pricing' } })}>Fix pricing</Button> : undefined}>{pe.join(' ')}</Alert>}
        {L.status === 'Changes Requested' && <Alert tone="warning" title="VCS requested changes to the listing" action={can.edit ? <Button size="sm" variant="outline" onClick={() => go({ page: 'mk', view: 'listing-edit', id: p.id })}>Edit listing</Button> : undefined}>{L.feedback}</Alert>}
        {L.status === 'Rejected' && <Alert tone="error" title="Listing rejected by VCS marketplace review">{L.feedback}</Alert>}
        {L.status === 'Approved' && <Alert tone="success" title="Listing approved — ready to publish">Approved by {L.reviewer} on {fmtD(L.reviewed)}. Publishing makes it visible in the marketplace (simulated in this prototype).</Alert>}
        {p.archived && <Alert tone="info" title="Archived product">Hidden from your active products and the marketplace. Past buyers keep access to the version they purchased.</Alert>}
      </div>
      <div className="mb-5 overflow-x-auto"><div role="tablist" aria-label="Product sections" className="flex gap-1 border-b border-line">
        {TABS.map((t) => <button key={t.value} role="tab" aria-selected={tab === t.value} onClick={() => setTab(t.value)} className={cx('relative flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2.5 text-[14px] font-medium cursor-pointer', focusRing, tab === t.value ? 'text-brand-dark' : 'text-ink-3 hover:text-ink')}><Icon name={t.icon} size={16} />{t.label}{tab === t.value && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}</button>)}
      </div></div>
      {tab === 'overview' && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Product">
          <div className="flex flex-col gap-5 sm:flex-row"><Cover id={p.image} className="h-32 w-full shrink-0 sm:w-48" />
            <div className="min-w-0 flex-1"><DL rows={[['Product name', p.name], ['Product ID', <span className="font-mono text-[13px]">{p.id}</span>], ['Product type', <TypeTag t={p.type} />], ['Industry & category', `${taxName(p.industry)} › ${taxName(p.category)}`], ['Certification domain', taxName(p.domain || null)], ['Language', p.lang], ['Difficulty', p.difficulty], ['Tags', p.tags.join(', ') || '—']]} /></div></div>
          <p className="mt-4 text-[14px] leading-6 text-ink-2">{p.desc}</p>
        </Panel>
        <div className="space-y-4">
          <Panel title="Commercial summary"><DL cols={1} rows={[['Price', pe.length ? <Badge tone="error" dot>Invalid pricing</Badge> : <span className="font-semibold">{fmtM(lp.now, p.pricing.currency)}{lp.was != null && <span className="ms-2 text-[13px] font-normal text-ink-3 line-through">{money(lp.was, p.pricing.currency)}</span>}</span>], ['Currency', p.pricing.currency], ['Discount', lp.reason || 'None'], ['Publication status', <PBadge s={s} />], ['Marketplace status', <LBadge s={L.status} />]]} /></Panel>
          <Panel title="History"><DL cols={1} rows={[['Created', `${fmtD(p.created)} · ${p.createdBy}`], ['Last updated', fmtD(p.updated)], ['Listing published', fmtD(L.published)], ['Listing version', `v${L.version}`]]} /></Panel>
        </div>
      </div>}
      {tab === 'exam' && <Panel title="Examination details" actions={<span className="text-[12px] text-ink-3">Read-only · managed in Examination Management</span>}>
        <div className="space-y-4">
          {ex.map((x) => (
            <div key={x.ref.examId} className="rounded-card border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{x.name}</p><p className="text-[13px] text-ink-3">{x.ref.examId} · pinned to version {x.ref.v}</p></div><div className="flex flex-wrap gap-2">{x.ver && <EBadge s={x.ver.status} />}<ExamStateBadge s={x.state} note={x.note} /></div></div>
              <div className="mt-3"><DL rows={[['Examination type', x.typeLabel], ['Questions', String(x.questions)], ['Duration', x.duration ? fmtMin(x.duration) : 'Untimed'], ['Language', x.lang], ['Difficulty', x.difficulty], ['Latest live version', x.live ? `v${x.live.v} (${x.live.status})` : 'None']]} /></div>
              <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" rightIcon="arrow-right" onClick={() => go({ page: 'em', view: 'exam', id: x.ref.examId })}>Open in Examination Management</Button></div>
            </div>))}
          <p className="text-[13px] text-ink-3">The product sells exactly these examination versions. Editing the product or its listing never changes the examination, and a newer examination version never replaces this one automatically.</p>
        </div>
      </Panel>}
      {tab === 'pricing' && <Panel title="Pricing" actions={<GuardBtn reason={why.pricing} size="sm" variant="outline" leftIcon="edit" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'pricing' } })}>Edit pricing</GuardBtn>}>
        <DL rows={[['Base price', p.pricing.free ? 'Free' : money(p.pricing.base, p.pricing.currency)], ['Discounted price', p.pricing.sale != null ? `${money(p.pricing.sale, p.pricing.currency)} · ${fmtD(p.pricing.saleFrom)} – ${fmtD(p.pricing.saleTo)}` : 'None'], ['Price shown today', fmtM(lp.now, p.pricing.currency)], ['Tax display', p.pricing.tax === 'inclusive' ? 'Prices include tax' : 'Tax added at checkout'], ['Price valid', `${fmtD(p.pricing.validFrom)} – ${p.pricing.validTo ? fmtD(p.pricing.validTo) : 'no end date'}`], ['Visibility', { public: 'Public', unlisted: 'Unlisted (direct link only)', 'signed-in': 'Signed-in candidates only' }[p.pricing.visibility]]]} />
        <div className="mt-4"><Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ page: 'mk', view: 'price-history', id: p.id })}>Pricing history ({p.priceHistory.length})</Button></div>
      </Panel>}
      {tab === 'listing' && <Panel title="Marketplace listing" actions={<Button size="sm" variant="outline" onClick={() => go({ page: 'mk', view: 'listing-review', id: p.id })}>Review status</Button>}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]"><DL cols={1} rows={[['Listing title', L.title], ['Short description', L.short], ['Category', taxName(L.category)], ['Language', L.lang], ['Keywords', L.keywords.join(', ') || '—'], ['Status', <LBadge s={L.status} />], ['Submitted', fmtD(L.submitted)], ['Reviewer', L.reviewer ?? '—'], ['Published', fmtD(L.published)]]} />
          <div className="min-w-0"><MarketCard p={p} academyName={org.name} /></div></div>
      </Panel>}
      {tab === 'promotions' && <Panel title="Promotions" pad={false} actions={<GuardBtn reason={why.pricing} size="sm" variant="outline" leftIcon="plus" onClick={() => go({ page: 'mk', view: 'promo-new', filter: { product: p.id } })}>Create promotion</GuardBtn>}>
        {myPromos.length ? <ul className="divide-y divide-line">{myPromos.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><div><p className="font-medium">{x.name} {x.code && <span className="ms-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px]">{x.code}</span>}</p><p className="text-[13px] text-ink-3">{x.type === 'percent' ? `${x.value}%` : money(x.value, x.currency)} off · {fmtD(x.start)} – {fmtD(x.end)}</p></div><Button size="sm" variant="ghost" onClick={() => go({ page: 'mk', view: 'promo', id: x.id })}>Performance</Button></li>)}</ul> : <EmptyState compact icon="ticket" title="No promotions include this product" />}
      </Panel>}
      {tab === 'activity' && <Panel title="Creation and update history"><Timeline items={p.events.map((e) => ({ id: e.id, at: e.at, actor: e.by, text: e.text, icon: ACT[e.kind]?.icon ?? 'info', tone: ACT[e.kind]?.tone ?? 'neutral' }))} /></Panel>}
      <ConfirmDialog open={dialog === 'unpublish'} onClose={() => setDialog('')} title={`Unpublish ${p.id}?`} icon="x-circle" tone="warning" confirmLabel="Unpublish" reason="required" reasonHint="Shown in the product history."
        body="The listing is removed from the marketplace and your storefront." consequences={['Candidates who bought it keep access to the examination version they purchased.', 'Historical purchase prices don’t change.', 'You can resubmit the listing later.']}
        onConfirm={(r) => { update(p.id, (x) => ({ ...x, listing: { ...x.listing, status: 'Unpublished', events: [lev('unpublished', myName, r), ...x.listing.events] }, events: [{ id: `PE-${Date.now() % 100000}`, at: `${TODAY}T11:40`, kind: 'unpublished', by: myName, text: `unpublished the listing — ${r}` }, ...x.events] })); logM({ kind: 'unpublished', text: `unpublished ${p.id}`, ref: p.id }); setDialog(''); toast({ tone: 'success', title: `${p.id} unpublished (simulated)`, body: 'Nothing was removed from the real marketplace.' }); }} />
      <ConfirmDialog open={dialog === 'archive'} onClose={() => setDialog('')} title={`Archive ${p.id}?`} icon="inbox" tone="warning" confirmLabel="Archive"
        body="Archived products are read-only and hidden from active lists." consequences={['The examination isn’t affected.', 'Past buyers keep access.']}
        onConfirm={() => { update(p.id, (x) => ({ ...x, archived: true, events: [{ id: `PE-${Date.now() % 100000}`, at: `${TODAY}T11:40`, kind: 'archived', by: myName, text: 'archived the product' }, ...x.events] })); logM({ kind: 'archived', text: `archived ${p.id}`, ref: p.id }); setDialog(''); toast({ tone: 'success', title: `${p.id} archived`, body: PROTO_M }); }} />
      {checks.length > 0 && tab === 'overview' && <Panel title="Readiness" className="mt-4"><CheckList items={checks} onFix={(f) => go(f === 'listing' ? { page: 'mk', view: 'listing-edit', id: p.id } : { page: 'mk', view: 'edit', id: p.id, filter: { step: f } })} /></Panel>}
    </div>
  );
}

/* ======================= wizard frame (4–8) ======================= */
export const P_STEPS: { id: string; label: string; icon: IconName }[] = [{ id: 'exam', label: 'Examination', icon: 'clipboard' }, { id: 'basic', label: 'Basic information', icon: 'edit' }, { id: 'type', label: 'Product type', icon: 'layers' }, { id: 'pricing', label: 'Pricing', icon: 'tags' }, { id: 'preview', label: 'Preview & submit', icon: 'eye' }];
export function ProductFrame({ p, step, title, description, children, lockFor = 'edit' }: { p: Product; step: string; title: string; description: string; children: ReactNode; lockFor?: 'edit' | 'pricing' | 'none' }) {
  const { go, why, allExams } = useMk();
  const i = P_STEPS.findIndex((s) => s.id === step);
  const checks = productChecks(p, allExams); const bl = blockers(checks);
  const stateLock = p.archived ? 'Archived products are read-only.' : ['Submitted', 'Under Review'].includes(p.listing.status) ? 'Locked while VCS reviews the listing.' : ['Approved', 'Published', 'Unpublished'].includes(p.listing.status) ? `This product is ${pstatus(p).toLowerCase()}. Its examination and content are fixed; update the listing (it is re-reviewed) or create a new product.` : null;
  const lock = lockFor === 'none' ? null : lockFor === 'pricing' ? (p.archived ? 'Archived products are read-only.' : why.pricing) : stateLock ?? why.edit;
  const err = (id: string) => checks.find((c) => c.fix === id && c.level === 'error');
  return (
    <div>
      <PageHead back={{ label: p.id, onClick: () => go({ page: 'mk', view: 'product', id: p.id }) }} title={p.name || 'Untitled product'} meta={<><PBadge s={pstatus(p)} /><TypeTag t={p.type} /></>}
        actions={<Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'preview' } })}>Preview ({bl.length} blocking)</Button>} />
      <nav aria-label="Product steps" className="mb-5 overflow-x-auto">
        <ol className="flex min-w-max gap-1 rounded-card border border-line bg-surface p-1 shadow-card">
          {P_STEPS.map((s, k) => <li key={s.id}><button onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: s.id } })} aria-current={s.id === step ? 'step' : undefined}
            className={cx('flex items-center gap-2 rounded-control px-3 py-2 text-[13px] font-medium cursor-pointer', focusRing, s.id === step ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>
            <span className={cx('flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold', s.id === step ? 'bg-white/20' : err(s.id) ? 'bg-error-50 text-error-700' : 'bg-surface-2')}>{err(s.id) ? '!' : k + 1}</span>{s.label}</button></li>)}
        </ol>
      </nav>
      <p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">Step {i + 1} of {P_STEPS.length} · {P_STEPS[i].label}</p>
      <h2 className="mt-1 text-h2 font-semibold">{title}</h2><p className="mb-4 mt-1 max-w-3xl text-[14px] text-ink-2">{description}</p>
      {lock && <div className="mb-4"><Alert tone="info" title="View only">{lock}</Alert></div>}
      <fieldset disabled={!!lock} className="min-w-0 disabled:opacity-90">{children}</fieldset>
      <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
        <Button variant="outline" leftIcon="arrow-left" disabled={i === 0} onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: P_STEPS[i - 1]?.id } })}>Back</Button>
        {i < P_STEPS.length - 1 && <Button rightIcon="arrow-right" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: P_STEPS[i + 1].id } })}>Continue</Button>}
      </div>
    </div>
  );
}

/* ======================= 4 · Examination selection ======================= */
function ExamPicker({ selected, multi, onToggle }: { selected: ExamRef[]; multi: boolean; onToggle: (e: Exam) => void }) {
  const { allExams, org } = useMk();
  const elig = eligibleExams(allExams, org.id);
  const others = allExams.filter((e) => e.orgId === org.id && !elig.includes(e));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {elig.map((e) => { const v = liveOf(e); const c = v.cfg; const on = selected.some((r) => r.examId === e.id); const info = examInfo(allExams, { examId: e.id, v: v.v }); return (
          <label key={e.id} className={cx('flex min-w-0 cursor-pointer flex-col rounded-card border bg-surface p-4 shadow-card transition-colors', on ? 'border-brand ring-2 ring-brand/30' : 'border-line hover:border-brand-200')}>
            <span className="flex items-start gap-3"><input type={multi ? 'checkbox' : 'radio'} name="exam-pick" checked={on} onChange={() => onToggle(e)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]" />
              <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{c.basic.name}</span><span className="block text-[12px] text-ink-3">{e.id} · version {v.v}</span></span><EBadge s={v.status} /></span>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
              {([['Industry', taxName(c.basic.industry)], ['Category', taxName(c.basic.subcategory || c.basic.category)], ['Exam type', examType(c.basic.type).label], ['Questions', String(info.questions)], ['Duration', info.duration ? fmtMin(info.duration) : 'Untimed'], ['Language', c.basic.lang]] as [string, string][]).map(([k, val]) => <div key={k} className="min-w-0"><dt className="text-ink-3">{k}</dt><dd className="truncate font-medium text-ink-2">{val}</dd></div>)}
            </dl>
            {v.status === 'Scheduled' && <p className="mt-2 text-[12px] text-info-700">Scheduled — candidates can start from {fmtD(c.availability.start)}.</p>}
          </label>); })}
      </div>
      {others.length > 0 && <details className="rounded-card border border-line bg-surface"><summary className={cx('cursor-pointer px-4 py-3 text-[14px] font-medium', focusRing)}>Not eligible ({others.length}) — only examinations with a published version can be sold</summary>
        <ul className="divide-y divide-line border-t border-line">{others.map((e) => { const c = e.versions[e.versions.length - 1]; return <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]"><span className="min-w-0">{c.cfg.basic.name || 'Untitled'} <span className="text-ink-3">· {e.id} v{c.v}</span></span><EBadge s={e.status} /></li>; })}</ul></details>}
    </div>
  );
}
export function ExamSelection() {
  const { allExams, org, can, route } = useMk();
  const create = useCreateProduct();
  const [bundle, setBundle] = useState(route.filter?.bundle === '1');
  const [sel, setSel] = useState<ExamRef[]>([]);
  const elig = eligibleExams(allExams, org.id);
  const toggle = (e: Exam) => { const r = { examId: e.id, v: liveOf(e).v }; setSel((s) => (bundle ? (s.some((x) => x.examId === e.id) ? s.filter((x) => x.examId !== e.id) : [...s, r]) : [r])); };
  const ok = bundle ? sel.length >= 2 && sel.length <= 5 : sel.length === 1;
  return (
    <div>
      <PageHead title="Create product" description="Products are built from examinations published in Examination Management. The product pins the examination version you choose, so later exam changes never alter what buyers receive." />
      <ol className="mb-5 flex flex-wrap gap-2 text-[13px] text-ink-3">{P_STEPS.map((s, i) => <li key={s.id} className={cx('flex items-center gap-1.5 rounded-full px-2.5 py-1', i === 0 ? 'bg-brand-dark text-white' : 'bg-surface-2')}><span className="font-semibold">{i + 1}</span>{s.label}</li>)}</ol>
      <p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">Step 1 of 5 · Examination</p>
      <div className="mb-4 mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="text-h2 font-semibold">Choose the examination to sell</h2><p className="mt-1 text-[14px] text-ink-2">{elig.length} eligible examination{elig.length === 1 ? '' : 's'} · approved and published.</p></div>
        <div className="rounded-control border border-line bg-surface px-3 py-2"><Checkbox checked={bundle} onChange={(v) => { setBundle(v); setSel([]); }} label="Create a bundle of several examinations" description="Optional — pick two to five." /></div></div>
      {!elig.length ? <EmptyState icon="clipboard" title="No published examinations yet" body="Publish an examination in Examination Management first. Drafts, examinations in review and approved-but-unpublished versions can’t be sold." /> : <ExamPicker selected={sel} multi={bundle} onToggle={toggle} />}
      <div className="sticky bottom-0 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface/95 px-4 py-3 shadow-pop backdrop-blur">
        <p className="text-[14px]">{sel.length ? <>Selected: <b>{sel.map((r) => `${r.examId} v${r.v}`).join(', ')}</b></> : 'No examination selected'}{bundle && <span className="ms-2 text-ink-3">({sel.length}/2–5)</span>}</p>
        <GuardBtn reason={!can.create ? 'Your role doesn’t include “Create products”.' : !ok ? (bundle ? 'Choose two to five examinations.' : 'Choose one examination.') : null} rightIcon="arrow-right" onClick={() => create(sel, bundle ? 'bundle' : (allExams.find((e) => e.id === sel[0].examId) && ['practice', 'random'].includes(liveOf(allExams.find((e) => e.id === sel[0].examId)!).cfg.basic.type) ? 'practice' : 'single'))}>Create draft product</GuardBtn>
      </div>
    </div>
  );
}
/** Step 1 for an existing product — shows the pinned examination(s). */
export function ProductExamStep({ p }: { p: Product }) {
  const { allExams, update } = useMk();
  const ex = p.exams.map((r) => examInfo(allExams, r));
  const draft = ['Draft', 'Changes Requested', 'Rejected', 'Not started'].includes(p.listing.status);
  return (
    <ProductFrame p={p} step="exam" title="Examination" description="The examination versions this product sells. Changing them is only possible while the product is a draft.">
      <div className="space-y-3">
        {ex.map((x) => <div key={x.ref.examId} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4"><div className="min-w-0"><p className="font-semibold">{x.name}</p><p className="text-[13px] text-ink-3">{x.ref.examId} · version {x.ref.v} · {x.questions} questions · {x.duration ? fmtMin(x.duration) : 'untimed'}</p></div><ExamStateBadge s={x.state} note={x.note} /></div>)}
        {draft && ex.some((x) => x.state === 'outdated') && <Button variant="outline" onClick={() => update(p.id, (q) => ({ ...q, exams: q.exams.map((r) => { const e = allExams.find((y) => y.id === r.examId); return e ? { ...r, v: liveOf(e)?.v ?? r.v } : r; }) }))}>Use the current published versions in this draft</Button>}
        {draft && p.type !== 'bundle' && <ExamPicker selected={p.exams} multi={false} onToggle={(e) => update(p.id, (q) => ({ ...q, exams: [{ examId: e.id, v: liveOf(e).v }] }))} />}
      </div>
    </ProductFrame>
  );
}

/* ======================= 5 · Basic information ======================= */
export function ChipInput({ id, value, onChange, placeholder, max = 10 }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder: string; max?: number }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim(); if (v && !value.includes(v) && value.length < max) onChange([...value, v]); setT(''); };
  return (
    <div className="rounded-control border border-line bg-surface p-1.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand-accent/25">
      <ul className="flex flex-wrap gap-1.5">{value.map((v) => <li key={v} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[13px] text-brand-dark">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className={cx('-my-1 -me-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-brand-100 cursor-pointer', focusRing)}><Icon name="x" size={12} /></button></li>)}
        <li className="min-w-[140px] flex-1"><input id={id} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} onBlur={add} placeholder={value.length >= max ? `Up to ${max}` : placeholder} className="w-full bg-transparent px-1.5 py-1 text-[14px] outline-none" /></li></ul>
    </div>
  );
}
export function ListInput({ id, value, onChange, placeholder, max = 8 }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder: string; max?: number }) {
  return (
    <div className="space-y-2">
      {value.map((v, i) => <div key={i} className="flex gap-2"><TextInput id={i === 0 ? id : undefined} aria-label={`${placeholder} ${i + 1}`} value={v} onChange={(e) => onChange(value.map((x, k) => (k === i ? e.target.value : x)))} /><Button type="button" variant="ghost" aria-label="Remove" onClick={() => onChange(value.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></Button></div>)}
      {value.length < max && <Button type="button" size="sm" variant="outline" leftIcon="plus" onClick={() => onChange([...value, ''])}>Add</Button>}
    </div>
  );
}
export function CoverPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Product image" className="grid grid-cols-4 gap-2 sm:grid-cols-8">
      {Object.entries(COVERS).filter(([k]) => k !== 'cover-thirdparty').map(([k, c]) => <button type="button" key={k} role="radio" aria-checked={value === k} aria-label={c.label} onClick={() => onChange(k)} className={cx('rounded-control p-0.5 cursor-pointer', focusRing, value === k ? 'ring-2 ring-brand' : 'ring-1 ring-line hover:ring-brand-200')}><Cover id={k} className="h-12 w-full" compact /></button>)}
    </div>
  );
}
export function BasicStep({ p }: { p: Product }) {
  const { update, allExams } = useMk();
  const set = (f: Partial<Product>) => update(p.id, (x) => ({ ...x, ...f }));
  const c = allExams.find((e) => e.id === p.exams[0]?.examId)?.versions.find((v) => v.v === p.exams[0]?.v)?.cfg.basic;
  const inds = taxChildren(null, 'industry'); const cats = p.industry ? taxChildren(p.industry, 'category') : [];
  const subs = TAX.filter((t) => t.kind === 'subcategory' && t.parentId === p.category);
  const doms = TAX.filter((t) => t.kind === 'domain' && [p.category, ...subs.map((s) => s.id)].includes(t.parentId ?? ''));
  const nameErr = !p.name.trim() ? 'Product name is required.' : p.name.length > 90 ? 'Keep the name under 90 characters.' : '';
  return (
    <ProductFrame p={p} step="basic" title="Basic information" description="How the product is described to candidates. These fields belong to the product only — they never change the examination.">
      {c && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-brand-200 bg-brand-50 px-3 py-2 text-[13px]"><span>Prefilled from <b>{p.exams[0].examId} v{p.exams[0].v}</b> where relevant.</span><Button type="button" size="sm" variant="ghost" onClick={() => set({ name: c.name, short: c.short, desc: c.desc, industry: c.industry, category: c.category, domain: c.domain, lang: c.lang })}>Reset to examination details</Button></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="Product name" htmlFor="pb-name" required error={nameErr}><TextInput id="pb-name" value={p.name} invalid={!!nameErr} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Product language" htmlFor="pb-lang" hint="Must match the examination language."><Select id="pb-lang" value={p.lang} onChange={(v) => set({ lang: v })} options={['English', 'French', 'Spanish', 'Arabic', 'Bengali'].map((l) => ({ value: l, label: l }))} /></Field>
        <Field label="Short description" htmlFor="pb-short" required hint={`${p.short.length}/160`} error={!p.short.trim() ? 'Short description is required.' : p.short.length > 160 ? 'Keep it under 160 characters.' : ''} className="lg:col-span-2"><TextInput id="pb-short" value={p.short} onChange={(e) => set({ short: e.target.value })} /></Field>
        <Field label="Full description" htmlFor="pb-desc" hint={`${p.desc.length} characters · aim for 80–1,500`} className="lg:col-span-2"><Textarea id="pb-desc" rows={4} value={p.desc} onChange={(e) => set({ desc: e.target.value })} /></Field>
        <Field label="Product image" className="lg:col-span-2" hint="Choose preset artwork. Uploading your own image is simulated in this prototype."><CoverPicker value={p.image} onChange={(v) => set({ image: v })} /></Field>
        <Field label="Industry" htmlFor="pb-ind"><Select id="pb-ind" value={p.industry} onChange={(v) => set({ industry: v, category: '', domain: '' })} options={inds.map((t) => ({ value: t.id, label: t.name }))} /></Field>
        <Field label="Product category" htmlFor="pb-cat"><Select id="pb-cat" value={p.category || null} onChange={(v) => set({ category: v, domain: '' })} options={cats.map((t) => ({ value: t.id, label: t.name }))} /></Field>
        <Field label="Certification domain" htmlFor="pb-dom" optional><Select id="pb-dom" value={p.domain || null} onChange={(v) => set({ domain: v })} options={doms.map((t) => ({ value: t.id, label: t.name }))} placeholder={doms.length ? 'Select…' : 'No domains for this category'} /></Field>
        <Field label="Difficulty" htmlFor="pb-diff"><Select id="pb-diff" value={p.difficulty} onChange={(v) => set({ difficulty: v as Product['difficulty'] })} options={['Beginner', 'Intermediate', 'Advanced'].map((d) => ({ value: d, label: d }))} /></Field>
        <Field label="Product tags" htmlFor="pb-tags" hint="Press Enter to add. Up to 10." className="lg:col-span-2"><ChipInput id="pb-tags" value={p.tags} onChange={(v) => set({ tags: v })} placeholder="Add a tag" /></Field>
        <Field label="Learning outcomes" htmlFor="pb-out" hint="What candidates will practise." className="lg:col-span-2"><ListInput id="pb-out" value={p.outcomes} onChange={(v) => set({ outcomes: v })} placeholder="Learning outcome" /></Field>
        <Field label="Intended candidate audience" htmlFor="pb-aud" className="lg:col-span-2"><Textarea id="pb-aud" rows={2} value={p.audience} onChange={(e) => set({ audience: e.target.value })} placeholder="e.g. Cloud engineers with a year of hands-on security experience" /></Field>
      </div>
    </ProductFrame>
  );
}

/* ======================= 6 · Product type ======================= */
export function TypeStep({ p }: { p: Product }) {
  const { update, allExams, org } = useMk();
  const elig = eligibleExams(allExams, org.id);
  const setType = (t: ProdType) => update(p.id, (x) => ({ ...x, type: t, exams: t === 'bundle' ? x.exams : x.exams.slice(0, 1) }));
  const ex = p.exams.map((r) => examInfo(allExams, r));
  const err = p.type === 'bundle' && (p.exams.length < 2 || p.exams.length > 5) ? 'A bundle needs two to five examinations.' : p.type === 'practice' && ex[0] && !['Practice Exam', 'Randomized Question Exam'].includes(ex[0].typeLabel) ? `Practice packages use a practice or randomized examination — ${ex[0].ref.examId} is a ${ex[0].typeLabel}.` : '';
  return (
    <ProductFrame p={p} step="type" title="Product type" description="How the product is packaged for candidates.">
      <div role="radiogroup" aria-label="Product type" className="grid gap-3 md:grid-cols-3">
        {PROD_TYPES.map((t) => <button type="button" key={t.id} role="radio" aria-checked={p.type === t.id} onClick={() => setType(t.id)} className={cx('flex flex-col rounded-card border bg-surface p-4 text-start shadow-card cursor-pointer', focusRing, p.type === t.id ? 'border-brand ring-2 ring-brand/30' : 'border-line hover:border-brand-200')}>
          <span className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={t.icon} size={18} /></span><b className="text-[15px]">{t.label}</b></span>
          <span className="mt-2 text-[13px] text-ink-2">{t.desc}</span><span className="mt-2 text-[12px] text-ink-3">{t.rule}</span></button>)}
      </div>
      {err && <div className="mt-4"><Alert tone={p.type === 'bundle' ? 'error' : 'warning'} title={p.type === 'bundle' ? 'Bundle incomplete' : 'Check the product type'}>{err}</Alert></div>}
      <Panel title={p.type === 'bundle' ? `Included examinations (${p.exams.length})` : 'Examination'} className="mt-4" pad={false}>
        <ul className="divide-y divide-line">{ex.map((x) => <li key={x.ref.examId} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><div className="min-w-0"><p className="font-medium">{x.name}</p><p className="text-[13px] text-ink-3">{x.ref.examId} · <b>version {x.ref.v}</b> · {x.typeLabel} · {x.questions} questions</p></div><div className="flex flex-wrap items-center gap-2"><ExamStateBadge s={x.state} note={x.note} />{p.type === 'bundle' && p.exams.length > 1 && <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${x.ref.examId}`} onClick={() => update(p.id, (q) => ({ ...q, exams: q.exams.filter((r) => r.examId !== x.ref.examId) }))}><Icon name="trash" size={15} /></Button>}</div></li>)}</ul>
        {p.type === 'bundle' && p.exams.length < 5 && <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3"><span className="text-[13px] text-ink-3">Add a published examination:</span>{elig.filter((e) => !p.exams.some((r) => r.examId === e.id)).map((e) => <Button type="button" key={e.id} size="sm" variant="outline" leftIcon="plus" onClick={() => update(p.id, (q) => ({ ...q, exams: [...q.exams, { examId: e.id, v: liveOf(e).v }] }))}>{e.id} v{liveOf(e).v}</Button>)}</div>}
      </Panel>
    </ProductFrame>
  );
}

/* ======================= 7 · Product preview ======================= */
export function PreviewStep({ p }: { p: Product }) {
  const { org, allExams, update, toast, logM, myName, can, why, go } = useMk();
  const [view, setView] = useState<'card' | 'detail'>('detail');
  const [confirm, setConfirm] = useState(false);
  const checks = productChecks(p, allExams); const bl = blockers(checks); const wn = warns(checks);
  const draft = ['Draft', 'Changes Requested', 'Rejected', 'Not started'].includes(p.listing.status) && !p.archived;
  return (
    <ProductFrame p={p} step="preview" lockFor="none" title="Product preview" description="How the product appears in the public marketplace, using the marketplace card and product page. This is a preview — nothing is listed.">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Preview type" className="inline-flex rounded-control border border-line bg-surface p-0.5">{(['detail', 'card'] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cx('rounded-[6px] px-3 py-1.5 text-[13px] font-medium cursor-pointer', focusRing, view === v ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{v === 'detail' ? 'Product page' : 'Marketplace card'}</button>)}</div>
        <Badge tone="warning">Preview · not listed</Badge>
      </div>
      {view === 'card' ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><MarketCard p={p} academyName={org.name} /><div className="md:col-span-1 xl:col-span-2"><MarketCard p={p} academyName={org.name} layout="row" /></div></div> : <MarketDetail p={p} academyName={org.name} />}
      <Panel title={`Submission checklist · ${bl.length} blocking · ${wn.length} warning${wn.length === 1 ? '' : 's'}`} className="mt-5"
        actions={draft ? <GuardBtn reason={why.edit ?? (bl.length ? 'Resolve the blocking issues first.' : null)} leftIcon="eye" onClick={() => setConfirm(true)}>Submit for marketplace review</GuardBtn> : <LBadge s={p.listing.status} />}>
        <CheckList items={checks} onFix={can.edit ? (f) => go(f === 'listing' ? { page: 'mk', view: 'listing-edit', id: p.id } : { page: 'mk', view: 'edit', id: p.id, filter: { step: f } }) : undefined} />
      </Panel>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit for marketplace review?" icon="eye" tone="info" footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={() => { update(p.id, (x) => ({ ...x, listing: { ...x.listing, status: 'Submitted', submitted: TODAY, events: [lev(x.listing.status === 'Changes Requested' ? 'resubmitted' : 'submitted', myName), ...x.listing.events] }, events: [{ id: `PE-${Date.now() % 100000}`, at: `${TODAY}T11:40`, kind: 'submitted', by: myName, text: 'submitted the listing for marketplace review' }, ...x.events] })); logM({ kind: 'submitted', text: `submitted ${p.id} for marketplace review`, ref: p.id }); setConfirm(false); toast({ tone: 'success', title: `${p.id} submitted (simulated)`, body: 'VCS marketplace review usually responds in 2–3 working days. Nothing was sent.' }); go({ page: 'mk', view: 'listing-review', id: p.id }); }}>Submit</Button></>}>
        <ul className="list-disc space-y-1 ps-5 text-[14px] text-ink-2"><li>The VCS marketplace team checks the listing against the publishing guidelines.</li><li>The product, listing and examination versions are locked while in review.</li>{wn.length > 0 && <li>{wn.length} warning(s) will be visible to the reviewer.</li>}<li>Approval doesn’t publish the product — you publish it afterwards.</li></ul>
      </Modal>
    </ProductFrame>
  );
}
export { SampleTag, fmtDT };
