/* VCS Public Marketplace — page compositions (Milestone 2). */
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, Drawer, EmptyState, Field, Modal, SearchField, Select, Skeleton, Stepper, Tabs, TextInput, cx, focusRing } from '@/components/ui';
import { CERTS, PRODUCTS, listedProducts, TAXONOMY, ACADEMIES, certOf, academyOf, findPath, descendants, industryOfCert, categoryOfCert, fmtPrice, fmtDuration, certCountUnder, productCountUnder, countNodes, type Product } from '@/data/domain/marketplace';
import { CategoryCard, CertificationCard, CheckoutSummary, ConfirmationPanel, Container, CouponInput, CartItem, DisclaimerNote, FilterSidebar, IndustryCard, MarketBreadcrumb, MarketSearch, PricingPanel, ProductCard, SampleBadge, SectionHead, SortDropdown, SpecList, Thumb, AcademyCard, AcademyHeader, emptyFilters, industryIcon, quoteFor, tr, useApp, type Coupon, type Filters, type PayStatus, type Route, type SortKey } from '@/features/marketplace/market/components';

/* =============== PAGE 1 · HOMEPAGE =============== */
export function HomePage() {
  const { go, lang, startAcademy, toast } = useApp();
  const featuredCerts = ['c-csa', 'c-rccn', 'c-sef', 'c-ppp'].map(certOf);
  const popular = listedProducts().filter((p) => p.availability === 'Available').sort((a, b) => b.popularity - a.popularity).slice(0, 4);
  const latest = listedProducts().sort((a, b) => b.added.localeCompare(a.added)).slice(0, 3);
  const popularCats = TAXONOMY.flatMap((t) => (t.children ?? []).map((c) => ({ c, t }))).sort((a, b) => productCountUnder(b.c) - productCountUnder(a.c)).slice(0, 10);
  const [faq, setFaq] = useState<number | null>(0);
  return (
    <>
      {/* Hero */}
      <section className="border-b border-line bg-surface">
        <Container className="grid gap-10 py-10 md:py-16 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            <Badge tone="brand" className="mb-4">Independent certification preparation</Badge>
            <h1 className="text-[32px] font-bold leading-[40px] tracking-tight text-ink md:text-[44px] md:leading-[52px]">{tr('heroTitle', lang)}</h1>
            <p className="mt-4 max-w-xl text-[16px] leading-7 text-ink-2">{tr('heroBody', lang)}</p>
            <div className="mt-7 max-w-xl"><MarketSearch /></div>
            <div className="mt-3 flex max-w-xl flex-wrap items-center gap-2 text-[13px]">
              <span className="text-ink-3">Try:</span>
              {['Critical care nursing', 'Cloud security', 'Structural engineering', 'Management accountant'].map((s) => <button key={s} onClick={() => go({ name: 'search', q: s.split(' ')[0] === 'Critical' ? 'Critical Care' : s.split(' ').slice(0, 2).join(' ') })} className={cx('rounded-full border border-line bg-surface-2 px-3 py-1 text-ink-2 hover:border-brand hover:text-brand-dark cursor-pointer', focusRing)}>{s}</button>)}
            </div>
            <div className="mt-6 flex flex-wrap gap-3"><Button variant="secondary" size="lg" leftIcon="layers" onClick={() => go({ name: 'industries' })}>Browse all industries</Button></div>
          </div>
          <div className="hidden lg:block" aria-hidden="true">
            <div className="relative rounded-card border border-line bg-app p-5 pb-12">
              <div className="rounded-card border border-line bg-surface p-4 shadow-card">
                <div className="flex items-center justify-between"><p className="text-[12px] font-medium text-ink-3">Readiness report · sample</p><Badge tone="success" dot>Ready</Badge></div>
                <p className="mt-2 text-display font-semibold tabular">78%</p>
                <div className="mt-3 space-y-2.5">{[['Identity & access', 86], ['Data protection', 74], ['Threat response', 69], ['Governance', 81]].map(([d, v]) => <div key={d as string}><div className="flex justify-between text-[12px]"><span className="text-ink-2">{d}</span><span className="tabular text-ink-3">{v}%</span></div><div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${v}%` }} /></div></div>)}</div>
              </div>
              <div className="absolute -bottom-6 -start-6 flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-pop"><Thumb icon="clock" size="sm" /><div><p className="text-[12px] text-ink-3">Timed simulation</p><p className="text-[14px] font-semibold">65 questions · 90 min</p></div></div>
            </div>
          </div>
        </Container>
      </section>

      {/* Industries */}
      <Container className="py-12 md:py-16">
        <SectionHead title="Explore by industry" body="Preparation products across professional fields. Industries and categories are managed by the platform and grow over time." action={<Button variant="link" rightIcon="arrow-right" onClick={() => go({ name: 'industries' })}>All {TAXONOMY.length} industries</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{TAXONOMY.slice(0, 8).map((n) => <IndustryCard key={n.id} n={n} />)}</div>
      </Container>

      {/* Featured certifications */}
      <section className="border-y border-line bg-surface py-12 md:py-16">
        <Container>
          <SectionHead title="Featured certifications" body="Find practice material mapped to publicly available examination objectives." action={<Button variant="link" rightIcon="arrow-right" onClick={() => go({ name: 'search' })}>Explore certifications</Button>} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{featuredCerts.map((c) => <CertificationCard key={c.id} c={c} />)}</div>
        </Container>
      </section>

      {/* Popular mock exams */}
      <Container className="py-12 md:py-16">
        <SectionHead title="Popular mock examinations" body="Timed examination simulations with readiness reports." action={<Button variant="link" rightIcon="arrow-right" onClick={() => go({ name: 'search', type: 'Mock examination' })}>All mock exams</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{popular.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        <p className="mt-3 flex items-center gap-2 text-[12px] text-ink-3"><SampleBadge />Ratings appear only when verified purchaser reviews exist; values shown here are illustrative.</p>
      </Container>

      {/* How it works */}
      <section className="border-y border-line bg-surface py-12 md:py-16">
        <Container>
          <SectionHead title="How VCS works" />
          <ol className="grid gap-4 md:grid-cols-4">
            {[['search', 'Explore', 'Browse preparation products by industry, certification or Academy.'], ['clipboard', 'Choose', 'Compare specifications, languages and prices, then pick a mock examination.'], ['clock', 'Practise', 'Sit a timed simulation that mirrors the official exam format.'], ['chart', 'Review & improve', 'Use your readiness report to target weak areas before exam day.']].map(([ic, h, b], i) => (
              <li key={h} className="relative rounded-card border border-line bg-surface-2 p-5">
                <span className="text-[12px] font-semibold tabular text-brand-dark">Step {i + 1}</span>
                <div className="mt-2 flex items-center gap-3"><Thumb icon={ic as 'search'} size="sm" tone="solid" /><h3 className="text-h3 font-semibold">{h}</h3></div>
                <p className="mt-2 text-[13px] text-ink-3">{b}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Featured Academies + why */}
      <Container className="py-12 md:py-16">
        <SectionHead title="Featured preparation providers" body="Organizations publishing practice content on VCS." action={<Button variant="link" rightIcon="arrow-right" onClick={() => go({ name: 'academies' })}>All Academies</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ACADEMIES.slice(0, 3).map((v) => <AcademyCard key={v.id} v={v} />)}</div>

        <div className="mt-14 grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:items-start">
          <div><h2 className="text-h2 font-semibold tracking-tight">Why practise with VCS</h2><p className="mt-2 text-[14px] text-ink-3">A neutral marketplace for many providers and many professions — with clear information before you buy.</p></div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {[['badge-check', 'Reviewed providers', 'Academies are verified before they can publish.'], ['clock', 'Realistic simulations', 'Timed exams with section structure and navigation like the real thing.'], ['chart', 'Readiness reports', 'Domain-level results show where to focus next.'], ['globe', 'Multilingual', 'Content in English, Bengali, Arabic, French and Spanish where providers offer it.']].map(([ic, h, b]) => (
              <li key={h} className="flex gap-3"><Thumb icon={ic as 'chart'} size="sm" /><div><p className="text-[14px] font-semibold">{h}</p><p className="text-[13px] text-ink-3">{b}</p></div></li>
            ))}
          </ul>
        </div>
      </Container>

      {/* Popular categories + latest */}
      <section className="border-y border-line bg-surface py-12 md:py-16">
        <Container className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-h2 font-semibold tracking-tight">Popular preparation categories</h2>
            <ul className="mt-4 flex flex-wrap gap-2">{popularCats.map(({ c, t }) => <li key={c.id}><button onClick={() => go({ name: 'category', id: c.id })} className={cx('flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] text-ink-2 hover:border-brand hover:text-brand-dark cursor-pointer', focusRing)}><Icon name={industryIcon(t)} size={14} className="text-ink-3" />{c.name}<span className="tabular text-ink-3">{productCountUnder(c)}</span></button></li>)}</ul>
          </div>
          <div>
            <h2 className="text-h2 font-semibold tracking-tight">Latest additions</h2>
            <ul className="mt-4 divide-y divide-line rounded-card border border-line">
              {latest.map((p) => (
                <li key={p.id}><button onClick={() => go({ name: 'product', id: p.id })} className={cx('flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
                  <Thumb icon={industryIcon(industryOfCert(certOf(p.certId)))} size="sm" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{p.title}</span><span className="text-[12px] text-ink-3">{academyOf(p.academyId).name} · added {new Date(p.added).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span></span>
                  <span className="text-[14px] font-semibold tabular">{fmtPrice(p.price)}</span>
                </button></li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      {/* Academy CTA + FAQ */}
      <Container className="py-12 md:py-16">
        <div className="flex flex-col gap-6 rounded-card bg-nav p-8 text-nav-text md:flex-row md:items-center md:justify-between md:p-10">
          <div className="max-w-xl"><p className="text-[12px] font-semibold uppercase tracking-wider text-nav-muted">For training providers</p><h2 className="mt-2 text-h1 font-semibold">Publish your practice examinations on VCS</h2><p className="mt-2 text-[14px] text-nav-muted">Reach candidates across industries and regions, or run your own white-label portal.</p></div>
          <div className="flex flex-wrap gap-3"><Button size="lg" className="bg-surface !text-brand-dark hover:bg-brand-50" onClick={() => (startAcademy ? startAcademy() : toast({ tone: 'info', title: 'Academy registration', body: 'Registration isn’t available in this preview.' }))}>Register your Academy</Button><Button size="lg" variant="ghost" className="!text-nav-text hover:bg-white/10" onClick={() => go({ name: 'academies' })}>See published Academies</Button></div>
        </div>

        <div className="mt-14 grid gap-8 lg:grid-cols-[1fr_1.6fr]">
          <div><h2 className="text-h2 font-semibold tracking-tight">Frequently asked questions</h2><p className="mt-2 text-[14px] text-ink-3">Still unsure? Our support team can help.</p></div>
          <div className="divide-y divide-line rounded-card border border-line bg-surface">
            {[['Is this the official certification exam?', 'No. VCS offers independent practice examinations and readiness assessments. Official examinations are delivered by the relevant certifying bodies; VCS does not issue certifications or guarantee results.'],
              ['How long do I have access after purchase?', 'Each product shows its access period and number of attempts before you buy — commonly 90 days and 3 attempts.'],
              ['Which languages are available?', 'Languages are set per product by the provider. Use the Language filter to find products in your preferred language.'],
              ['Can I get a refund?', 'Refunds follow the VCS refund policy, which is shown at checkout. Products that have been started are generally not refundable.']].map(([q, a], i) => (
              <div key={q}>
                <button onClick={() => setFaq(faq === i ? null : i)} aria-expanded={faq === i} className={cx('flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-[15px] font-medium cursor-pointer', focusRing)}>{q}<Icon name="chevron-down" size={18} className={cx('shrink-0 text-ink-3 transition-transform', faq === i && 'rotate-180')} /></button>
                {faq === i && <p className="px-5 pb-4 text-[14px] text-ink-2">{a}</p>}
              </div>
            ))}
          </div>
        </div>
      </Container>
    </>
  );
}

/* =============== PAGE 2 · INDUSTRY LISTING =============== */
export function IndustriesPage() {
  const { go } = useApp();
  const [q, setQ] = useState('');
  const list = TAXONOMY.filter((n) => (n.name + n.desc + (n.children ?? []).map((c) => c.name).join(' ')).toLowerCase().includes(q.toLowerCase()));
  const featuredCats = ['h-nursing', 'it-cloud', 'f-risk', 'pm-agile', 'e-struct', 'a-maint'].map((id) => findPath(id)!.at(-1)!);
  return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Industries' }]} />
      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div><h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">Browse industries</h1><p className="mt-1 max-w-2xl text-[14px] text-ink-2">Choose a professional field to see its categories, certifications and preparation products.</p></div>
        <SearchField value={q} onChange={setQ} placeholder="Filter industries or categories" className="md:w-80" />
      </div>
      <p className="mt-4 text-[13px] text-ink-3" aria-live="polite">{list.length} of {TAXONOMY.length} industries</p>
      {list.length ? <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((n) => <IndustryCard key={n.id} n={n} variant="detailed" />)}</div>
        : <EmptyState icon="search" title={`No industries match “${q}”`} body="Try a broader term, or search all certifications instead." action={<Button variant="outline" onClick={() => go({ name: 'search', q })}>Search certifications</Button>} />}
      <section className="mt-12">
        <SectionHead title="Featured categories" body="Categories with the most preparation products right now." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{featuredCats.map((c) => <CategoryCard key={c.id} n={c} />)}</div>
      </section>
    </Container>
  );
}

/* =============== PAGE 3 · CATEGORY / SUBCATEGORY =============== */
export function CategoryPage({ id }: { id: string }) {
  const { go } = useApp();
  const path = findPath(id) ?? [TAXONOMY[0]];
  const node = path[path.length - 1];
  const industry = path[0];
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('relevance');
  const [view, setView] = useState('certs');
  const ids = descendants(node);
  const certs = CERTS.filter((c) => ids.includes(c.categoryId) && c.name.toLowerCase().includes(q.toLowerCase()));
  const prods = sortProducts(listedProducts().filter((p) => ids.includes(certOf(p.certId).categoryId) && p.title.toLowerCase().includes(q.toLowerCase())), sort);
  return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Industries', route: { name: 'industries' } }, ...path.map((n, i) => ({ label: n.name, route: i < path.length - 1 ? ({ name: 'category', id: n.id } as const) : undefined }))]} />
      <div className="mt-6 grid gap-8 lg:grid-cols-[260px_1fr]">
        {/* hierarchy tree */}
        <nav aria-label={`${industry.name} categories`} className="hidden lg:block">
          <p className="mb-2 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-ink-3"><Icon name={industryIcon(industry)} size={14} />{industry.name}</p>
          <TreeNav nodes={[industry]} activePath={path.map((n) => n.id)} />
        </nav>
        <div className="min-w-0">
          <div className="flex items-start gap-4">
            <Thumb icon={industryIcon(industry)} size="lg" />
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-brand-dark">{path.length > 1 ? path.slice(0, -1).map((n) => n.name).join(' › ') : 'Industry'}</p>
              <h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">{node.name}</h1>
              <p className="mt-1 max-w-2xl text-[14px] text-ink-2">{node.desc}</p>
              <p className="mt-2 text-[13px] tabular text-ink-3">{countNodes(node)} subcategories · {certCountUnder(node)} certifications · {productCountUnder(node)} products</p>
            </div>
          </div>
          {path.length > 1 && <Button variant="ghost" size="sm" leftIcon="arrow-left" className="mt-4" onClick={() => go({ name: 'category', id: path[path.length - 2].id })}>Back to {path[path.length - 2].name}</Button>}

          {node.children?.length ? (
            <section className="mt-6"><h2 className="mb-3 text-h3 font-semibold">Subcategories</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{node.children.map((c) => <CategoryCard key={c.id} n={c} />)}</div></section>
          ) : null}

          <section className="mt-8">
            <div className="flex flex-col gap-3 border-b border-line pb-3 md:flex-row md:items-center">
              <Tabs variant="pill" value={view} onChange={setView} tabs={[{ value: 'certs', label: 'Certifications', count: certs.length }, { value: 'products', label: 'Preparation products', count: prods.length }]} />
              <SearchField value={q} onChange={setQ} placeholder={`Search in ${node.name}`} className="md:ms-auto md:w-64" />
              {view === 'products' && <SortDropdown value={sort} onChange={setSort} />}
            </div>
            <div className="mt-4">
              {view === 'certs' ? (certs.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{certs.map((c) => <CertificationCard key={c.id} c={c} />)}</div> : <EmptyState compact icon="award" title="No certifications here yet" body="Providers have not published preparation for this category yet." />)
                : (prods.length ? <div className="flex flex-col gap-3">{prods.map((p) => <ProductCard key={p.id} p={p} layout="row" />)}</div> : <EmptyState compact icon="clipboard" title="No products match" body="Clear the search to see all products in this category." />)}
            </div>
          </section>
        </div>
      </div>
    </Container>
  );
}
function TreeNav({ nodes, activePath, depth = 0 }: { nodes: import('@/data/domain/marketplace').TaxNode[]; activePath: string[]; depth?: number }) {
  const { go } = useApp();
  return (
    <ul className={cx(depth > 0 && 'ms-3 border-s border-line ps-2')}>
      {nodes.map((n) => {
        const on = activePath[activePath.length - 1] === n.id, inPath = activePath.includes(n.id);
        return (
          <li key={n.id}>
            <button onClick={() => go({ name: 'category', id: n.id })} aria-current={on ? 'page' : undefined} className={cx('flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-start text-[13px] cursor-pointer', focusRing, on ? 'bg-brand-50 font-semibold text-brand-dark' : inPath ? 'font-medium text-ink' : 'text-ink-2 hover:bg-surface hover:text-ink')}>
              {n.children?.length ? <Icon name="chevron-right" size={13} className={cx('shrink-0 text-ink-3 transition-transform rtl:-scale-x-100', inPath && 'rotate-90 rtl:rotate-90')} /> : <span className="w-[13px] shrink-0" />}
              <span className="flex-1 truncate">{n.name}</span><span className="text-[11px] tabular text-ink-3">{productCountUnder(n)}</span>
            </button>
            {n.children?.length && inPath ? <TreeNav nodes={n.children} activePath={activePath} depth={depth + 1} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/* =============== PAGE 4 · SEARCH RESULTS =============== */
export function sortProducts(list: Product[], s: SortKey) {
  const l = [...list];
  if (s === 'newest') l.sort((a, b) => b.added.localeCompare(a.added));
  if (s === 'price-asc') l.sort((a, b) => a.price - b.price);
  if (s === 'price-desc') l.sort((a, b) => b.price - a.price);
  if (s === 'popular') l.sort((a, b) => b.popularity - a.popularity);
  return l;
}
const matches = (p: Product, f: Filters, q: string, skip?: keyof Filters) => {
  const c = certOf(p.certId), ind = industryOfCert(c), path = findPath(c.categoryId)!.map((n) => n.id), v = academyOf(p.academyId);
  const ql = q.trim().toLowerCase();
  return (!ql || [p.title, c.name, c.code, v.name, ind.name, categoryOfCert(c).name].join(' ').toLowerCase().includes(ql))
    && (skip === 'industries' || !f.industries.length || f.industries.includes(ind.id))
    && (skip === 'categories' || !f.categories.length || f.categories.some((x) => path.includes(x)))
    && (skip === 'certs' || !f.certs.length || f.certs.includes(c.id))
    && (skip === 'academies' || !f.academies.length || f.academies.includes(v.id))
    && (skip === 'price' || (p.price >= f.price[0] && p.price <= f.price[1]))
    && (skip === 'langs' || !f.langs.length || f.langs.some((l) => p.languages.includes(l)))
    && (skip === 'types' || !f.types.length || f.types.includes(p.type))
    && (skip === 'difficulty' || !f.difficulty.length || f.difficulty.includes(p.difficulty))
    && (skip === 'availability' || f.availability === 'all' || p.availability === f.availability);
};
export function SearchPage({ q: q0 = '', industry, type, academy }: { q?: string; industry?: string; type?: string; academy?: string }) {
  const [q, setQ] = useState(q0);
  const [f, setF] = useState<Filters>({ ...emptyFilters, industries: industry ? [industry] : [], types: type ? [type] : [], academies: academy ? [academy] : [] });
  const [sort, setSort] = useState<SortKey>('relevance');
  const [shown, setShown] = useState(6);
  const [drawer, setDrawer] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => { setQ(q0); setF({ ...emptyFilters, industries: industry ? [industry] : [], types: type ? [type] : [], academies: academy ? [academy] : [] }); }, [q0, industry, type, academy]);
  useEffect(() => { setLoading(true); setShown(6); const t = setTimeout(() => setLoading(false), 350); return () => clearTimeout(t); }, [q, f, sort]);
  const results = useMemo(() => sortProducts(listedProducts().filter((p) => matches(p, f, q)), sort), [f, q, sort]);
  const counts = (key: keyof Filters, value: string) => listedProducts().filter((p) => matches(p, f, q, key)).filter((p) => {
    const c = certOf(p.certId);
    return key === 'industries' ? industryOfCert(c).id === value : key === 'categories' ? findPath(c.categoryId)!.some((n) => n.id === value) : key === 'certs' ? c.id === value : key === 'academies' ? p.academyId === value : key === 'langs' ? p.languages.includes(value) : key === 'types' ? p.type === value : key === 'difficulty' ? p.difficulty === value : false;
  }).length;
  const chips: { label: string; clear: () => void }[] = [
    ...f.industries.map((i) => ({ label: TAXONOMY.find((t) => t.id === i)!.name, clear: () => setF({ ...f, industries: f.industries.filter((x) => x !== i) }) })),
    ...f.categories.map((i) => ({ label: findPath(i)!.at(-1)!.name, clear: () => setF({ ...f, categories: f.categories.filter((x) => x !== i) }) })),
    ...f.certs.map((i) => ({ label: certOf(i).code, clear: () => setF({ ...f, certs: f.certs.filter((x) => x !== i) }) })),
    ...f.academies.map((i) => ({ label: academyOf(i).name, clear: () => setF({ ...f, academies: f.academies.filter((x) => x !== i) }) })),
    ...f.langs.map((i) => ({ label: i, clear: () => setF({ ...f, langs: f.langs.filter((x) => x !== i) }) })),
    ...f.types.map((i) => ({ label: i, clear: () => setF({ ...f, types: f.types.filter((x) => x !== i) }) })),
    ...f.difficulty.map((i) => ({ label: i, clear: () => setF({ ...f, difficulty: f.difficulty.filter((x) => x !== i) }) })),
    ...(f.price[0] !== 0 || f.price[1] !== 100 ? [{ label: `$${f.price[0]}–$${f.price[1]}`, clear: () => setF({ ...f, price: [0, 100] }) }] : []),
    ...(f.availability !== 'all' ? [{ label: f.availability, clear: () => setF({ ...f, availability: 'all' }) }] : []),
  ];
  return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: type ? 'Mock exams' : 'Certifications' }]} />
      <div className="mt-4"><h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">{q ? <>Results for “{q}”</> : type ? 'Mock examinations' : 'Explore certification preparation'}</h1></div>
      <div className="mt-4 max-w-3xl"><MarketSearch size="md" initial={q} key={q} /></div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[272px_1fr]">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-card border border-line bg-surface p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between"><p className="text-[14px] font-semibold">Filters</p>{chips.length > 0 && <button onClick={() => setF(emptyFilters)} className={cx('text-[12px] font-medium text-brand-dark hover:underline cursor-pointer rounded', focusRing)}>Clear all</button>}</div>
            <FilterSidebar f={f} set={setF} counts={counts} />
          </div>
        </aside>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[14px] text-ink-2" aria-live="polite"><b className="font-semibold text-ink tabular">{results.length}</b> product{results.length === 1 ? '' : 's'}</p>
            <div className="ms-auto flex items-center gap-2">
              <Button variant="outline" leftIcon="filter" className="lg:hidden" onClick={() => setDrawer(true)}>Filters{chips.length ? ` (${chips.length})` : ''}</Button>
              <SortDropdown value={sort} onChange={setSort} />
            </div>
          </div>
          {chips.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{chips.map((c) => <li key={c.label}><button onClick={c.clear} className={cx('inline-flex items-center gap-1 rounded-full border border-brand-100 bg-brand-50 py-1 ps-3 pe-2 text-[12px] font-medium text-brand-dark hover:bg-brand-100 cursor-pointer', focusRing)} aria-label={`Remove filter ${c.label}`}>{c.label}<Icon name="x" size={13} /></button></li>)}<li><button onClick={() => setF(emptyFilters)} className="px-2 py-1 text-[12px] font-medium text-ink-3 hover:text-ink cursor-pointer">Clear all</button></li></ul>}
          <div className="mt-4 flex flex-col gap-3">
            {loading ? Array.from({ length: 3 }).map((_, i) => <div key={i} className="flex gap-4 rounded-card border border-line bg-surface p-5"><Skeleton className="h-16 w-16 rounded-card" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-5 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div>)
              : results.length === 0 ? <div className="rounded-card border border-line bg-surface"><EmptyState icon="search" title="No preparation products match" body="Try removing a filter or searching for a broader term such as an industry name." action={<Button variant="outline" onClick={() => { setF(emptyFilters); setQ(''); }}>Reset search</Button>} /></div>
              : results.slice(0, shown).map((p) => <ProductCard key={p.id} p={p} layout="row" />)}
          </div>
          {!loading && results.length > shown && <div className="mt-6 flex flex-col items-center gap-2"><p className="text-[12px] text-ink-3 tabular">Showing {shown} of {results.length}</p><Button variant="outline" onClick={() => setShown(shown + 6)}>Load more</Button></div>}
        </div>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filters" description={`${results.length} matching products`} footer={<><Button variant="outline" onClick={() => setF(emptyFilters)}>Clear all</Button><Button onClick={() => setDrawer(false)}>Show {results.length} results</Button></>}>
        <FilterSidebar f={f} set={setF} counts={counts} />
      </Drawer>
    </Container>
  );
}

/* =============== ACADEMY DIRECTORY (header link) =============== */
export function AcademiesPage() {
  const [q, setQ] = useState('');
  const list = ACADEMIES.filter((v) => (v.name + v.tagline).toLowerCase().includes(q.toLowerCase()));
  return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Academies' }]} />
      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between"><div><h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">Preparation providers</h1><p className="mt-1 text-[14px] text-ink-2">Compare Academies by industry focus, languages and published products.</p></div><SearchField value={q} onChange={setQ} placeholder="Search Academies" className="md:w-72" /></div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((v) => <AcademyCard key={v.id} v={v} />)}</div>
      {!list.length && <EmptyState icon="store" title="No Academies found" />}
    </Container>
  );
}

/* =============== PAGE 5 · ACADEMY PROFILE =============== */
export function AcademyPage({ id }: { id: string }) {
  const { go, toast } = useApp();
  const v = academyOf(id);
  const prods = listedProducts().filter((p) => p.academyId === v.id);
  const certs = [...new Set(prods.map((p) => p.certId))].map(certOf);
  const cats = [...new Set(certs.map((c) => categoryOfCert(c).name))];
  const [tab, setTab] = useState('products');
  const [sort, setSort] = useState<SortKey>('popular');
  const [contact, setContact] = useState(false);
  const [msg, setMsg] = useState({ topic: null as string | null, text: '', touched: false });
  return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Academies', route: { name: 'academies' } }, { label: v.name }]} />
      <div className="mt-4"><AcademyHeader v={v} /></div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'products', label: 'Products', count: prods.length }, { value: 'certs', label: 'Certifications', count: certs.length }, { value: 'about', label: 'About' }]} />
          <div className="mt-5">
            {tab === 'products' && <><div className="mb-3 flex justify-end"><SortDropdown value={sort} onChange={setSort} /></div><div className="grid gap-4 sm:grid-cols-2">{sortProducts(prods, sort).map((p) => <ProductCard key={p.id} p={p} />)}</div></>}
            {tab === 'certs' && <ul className="divide-y divide-line rounded-card border border-line bg-surface">{certs.map((c) => { const ps = prods.filter((p) => p.certId === c.id); return (
              <li key={c.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <Thumb icon={industryIcon(industryOfCert(c))} size="sm" />
                <div className="min-w-0 flex-1"><p className="text-[15px] font-semibold">{c.name} <span className="font-mono text-[12px] font-normal text-ink-3">{c.code}</span></p><p className="text-[12px] text-ink-3">{industryOfCert(c).name} › {categoryOfCert(c).name}</p></div>
                <div className="flex flex-wrap gap-2">{ps.map((p) => <Button key={p.id} variant="outline" size="sm" onClick={() => go({ name: 'product', id: p.id })}>{p.type} · {fmtPrice(p.price)}</Button>)}</div>
              </li>); })}</ul>}
            {tab === 'about' && (
              <div className="space-y-5 rounded-card border border-line bg-surface p-5">
                <div><h2 className="text-h3 font-semibold">Overview</h2><p className="mt-1 text-[14px] leading-6 text-ink-2">{v.about}</p></div>
                <div><h3 className="text-[13px] font-semibold">Areas of expertise</h3><ul className="mt-2 flex flex-wrap gap-2">{v.expertise.map((e) => <li key={e}><Badge tone="brand">{e}</Badge></li>)}</ul></div>
                <div><h3 className="text-[13px] font-semibold">Certification categories</h3><ul className="mt-2 flex flex-wrap gap-2">{cats.map((e) => <li key={e}><Badge tone="neutral">{e}</Badge></li>)}</ul></div>
              </div>
            )}
          </div>
        </div>
        <aside className="space-y-4">
          <div className="rounded-card border border-line bg-surface p-5 shadow-card">
            <h2 className="text-h3 font-semibold">At a glance</h2>
            <dl className="mt-3 space-y-3 text-[13px]">
              <div><dt className="text-ink-3">Industries</dt><dd className="mt-1 flex flex-wrap gap-1.5">{v.industries.map((i) => <Badge key={i} tone="neutral">{TAXONOMY.find((t) => t.id === i)!.name}</Badge>)}</dd></div>
              <div><dt className="text-ink-3">Content languages</dt><dd className="mt-0.5 font-medium">{v.languages.join(', ')}</dd></div>
              <div><dt className="text-ink-3">Verification</dt><dd className="mt-0.5 font-medium">{v.verified ? 'Identity and content policy verified by VCS' : 'Under review'}</dd></div>
            </dl>
          </div>
          <div className="rounded-card border border-line bg-surface p-5 shadow-card">
            <h2 className="text-h3 font-semibold">Questions about content?</h2>
            <p className="mt-1 text-[13px] text-ink-3">Messages go through VCS support and are forwarded to the Academy. Contact details are not shared.</p>
            <Button variant="outline" className="mt-3 w-full" leftIcon="message" onClick={() => setContact(true)}>Send a message</Button>
          </div>
        </aside>
      </div>
      <Modal open={contact} onClose={() => setContact(false)} title={`Message ${v.name}`} description="Sent via VCS support · typical reply within 2 business days"
        footer={<><Button variant="outline" onClick={() => setContact(false)}>Cancel</Button><Button onClick={() => { setMsg({ ...msg, touched: true }); if (msg.topic && msg.text.trim().length >= 10) { setContact(false); setMsg({ topic: null, text: '', touched: false }); toast({ tone: 'success', title: 'Message sent to VCS support', body: 'Reference SUP-SAMPLE-204' }); } }}>Send message</Button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Topic" required error={msg.touched && !msg.topic ? 'Choose a topic' : undefined}><Select value={msg.topic} onChange={(t) => setMsg({ ...msg, topic: t })} invalid={msg.touched && !msg.topic} options={[{ value: 'content', label: 'Question about product content' }, { value: 'error', label: 'Report a content error' }, { value: 'group', label: 'Group or corporate purchase' }]} placeholder="Choose a topic" /></Field>
          <Field label="Message" required error={msg.touched && msg.text.trim().length < 10 ? 'Write at least 10 characters' : undefined}><textarea value={msg.text} onChange={(e) => setMsg({ ...msg, text: e.target.value })} rows={4} className={cx('w-full rounded-control border px-3 py-2 text-[14px] focus:outline-none focus:ring-2', msg.touched && msg.text.trim().length < 10 ? 'border-error focus:ring-error/25' : 'border-line focus:border-brand focus:ring-brand-accent/25')} /></Field>
          <Alert tone="info" title="Sign-in required in production">The live marketplace asks visitors to sign in before messaging Academies.</Alert>
        </div>
      </Modal>
    </Container>
  );
}

/* =============== PAGE 6 · PRODUCT DETAILS =============== */
export function ProductPage({ id }: { id: string }) {
  const { go, add, cart } = useApp();
  const p = PRODUCTS.find((x) => x.id === id) ?? PRODUCTS[0];
  const c = certOf(p.certId), v = academyOf(p.academyId), path = findPath(c.categoryId)!;
  const related = listedProducts().filter((x) => x.id !== p.id && (x.certId === p.certId || industryOfCert(certOf(x.certId)).id === path[0].id)).slice(0, 3);
  const inCart = cart.some((l) => l.productId === p.id);
  const soon = p.availability === 'Coming soon';
  const [faq, setFaq] = useState<number | null>(null);
  return (
    <>
      <Container className="py-8 pb-28 lg:pb-8">
        <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, ...path.map((n) => ({ label: n.name, route: { name: 'category', id: n.id } as const })), { label: c.code }]} />
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-8">
            {/* header */}
            <header className="flex flex-col gap-5 sm:flex-row">
              <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-card bg-nav text-nav-text"><Icon name={industryIcon(path[0])} size={40} /></span>
              <div className="min-w-0">
                <div className="flex flex-wrap gap-1.5"><Badge tone="brand">{p.type}</Badge><Badge tone={soon ? 'warning' : 'success'} dot>{p.availability}</Badge><Badge tone="neutral">{p.difficulty}</Badge></div>
                <h1 className="mt-2 text-h1 font-semibold tracking-tight md:text-[28px] md:leading-9">{p.title}</h1>
                <p className="mt-1 text-[14px] text-ink-2">Prepares for <b className="font-medium text-ink">{c.name}</b> ({c.code}) · {path.map((n) => n.name).join(' › ')}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-2">by <button onClick={() => go({ name: 'academy', id: v.id })} className={cx('inline-flex items-center gap-1 font-semibold text-brand-dark hover:underline cursor-pointer rounded', focusRing)}>{v.name}{v.verified && <Icon name="badge-check" size={15} />}</button>
                  {p.rating && <span className="inline-flex items-center gap-1"><Icon name="star" size={14} className="text-warning" fill="currentColor" /><b className="tabular">{p.rating.avg}</b><span className="text-ink-3">({p.rating.count} reviews)</span><SampleBadge /></span>}</p>
              </div>
            </header>
            <Alert tone="info" title="Independent practice examination">This product is created by {v.name} and is not the official {c.name} examination. Neither VCS nor {v.name} is affiliated with {c.body}, and passing this simulation does not award a certification.</Alert>

            {/* overview */}
            <section><h2 className="text-h2 font-semibold">Overview</h2>
              <p className="mt-2 text-[15px] leading-7 text-ink-2">A full-length {p.type.toLowerCase()} that mirrors the structure, timing and question styles of the {c.name} examination, followed by a domain-level readiness report that shows where to focus your study.</p>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <div><h3 className="text-[13px] font-semibold">Preparation objectives</h3><ul className="mt-2 space-y-1.5 text-[14px] text-ink-2">{p.sections.slice(0, 4).map((s) => <li key={s.name} className="flex gap-2"><Icon name="target" size={15} className="mt-1 shrink-0 text-brand" />Assess your readiness in {s.name.toLowerCase()}</li>)}</ul></div>
                <div className="space-y-3"><div><h3 className="text-[13px] font-semibold">Who it’s for</h3><p className="mt-1 text-[14px] text-ink-2">Professionals planning to sit the {c.code} examination within the next 1–3 months.</p></div>
                  <div><h3 className="text-[13px] font-semibold">Recommended experience</h3><p className="mt-1 text-[14px] text-ink-2">{c.level} level · {p.difficulty.toLowerCase()} difficulty</p></div>
                  <div><h3 className="text-[13px] font-semibold">Languages</h3><p className="mt-1 flex flex-wrap gap-1.5">{p.languages.map((l) => <Badge key={l} tone="neutral">{l}</Badge>)}</p></div></div>
              </div>
            </section>

            {/* specs */}
            <section><h2 className="mb-3 text-h2 font-semibold">Examination specifications</h2>
              <SpecList items={[
                { icon: 'list', label: 'Total questions', value: <span className="tabular">{p.questions}</span> },
                { icon: 'clock', label: 'Duration', value: fmtDuration(p.duration) },
                { icon: 'layers', label: 'Question types', value: p.questionTypes.join(', ') },
                { icon: 'grid', label: 'Examination sections', value: `${p.sections.length} sections` },
                { icon: 'chart', label: 'Evaluation method', value: 'Automatic scoring, weighted by section' },
                { icon: 'target', label: 'Passing criteria', value: p.passMark ? `${p.passMark}% overall (practice benchmark)` : 'Not applicable — practice set' },
                { icon: 'refresh', label: 'Attempts included', value: `${p.attempts} attempt${p.attempts > 1 ? 's' : ''}` },
                { icon: 'calendar', label: 'Access period', value: `${p.accessDays} days from purchase` },
                { icon: 'file', label: 'Results & readiness report', value: 'Available immediately after each attempt' },
                { icon: 'lock', label: 'Answer review', value: 'Explanations unlock after submission' },
              ]} />
              <div className="mt-4 rounded-card border border-line bg-surface p-4">
                <p className="text-[13px] font-semibold">Section weighting</p>
                <ul className="mt-3 space-y-2.5">{p.sections.map((s) => <li key={s.name}><div className="flex justify-between text-[13px]"><span className="text-ink-2">{s.name}</span><span className="tabular text-ink-3">{s.weight}%</span></div><div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-brand-accent" style={{ width: `${s.weight}%` }} /></div></li>)}</ul>
              </div>
            </section>

            {/* Academy */}
            <section className="rounded-card border border-line bg-surface p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center"><div className="flex flex-1 items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-control border border-line font-bold text-brand-dark">{v.initials}</span><div><p className="text-[12px] text-ink-3">Provided by</p><p className="flex items-center gap-1.5 text-[15px] font-semibold">{v.name}{v.verified && <Badge tone="success" dot>Verified</Badge>}</p><p className="text-[13px] text-ink-3">{v.tagline}</p></div></div><Button variant="outline" onClick={() => go({ name: 'academy', id: v.id })}>View Academy</Button></div>
            </section>

            {/* reviews */}
            <section><h2 className="text-h2 font-semibold">Reviews</h2>
              {p.rating ? (
                <div className="mt-3 rounded-card border border-line bg-surface p-5"><div className="flex items-center gap-3"><p className="text-display font-semibold tabular">{p.rating.avg}</p><div><div className="flex text-warning">{[1, 2, 3, 4, 5].map((i) => <Icon key={i} name="star" size={16} fill={i <= Math.round(p.rating!.avg) ? 'currentColor' : 'none'} />)}</div><p className="text-[12px] text-ink-3">{p.rating.count} verified purchaser reviews</p></div><SampleBadge className="ms-auto" /></div>
                  <blockquote className="mt-4 border-s-2 border-brand-200 ps-3 text-[14px] text-ink-2">“The section timing felt close to what I expected and the report showed exactly which domains to revisit.” <span className="block text-[12px] text-ink-3">— Verified purchaser (illustrative)</span></blockquote></div>
              ) : <div className="mt-3 rounded-card border border-line bg-surface"><EmptyState compact icon="star" title="No reviews yet" body="Reviews appear here once verified purchasers have completed an attempt." /></div>}
            </section>

            {/* FAQ + support */}
            <section><h2 className="text-h2 font-semibold">Frequently asked questions</h2>
              <div className="mt-3 divide-y divide-line rounded-card border border-line bg-surface">
                {[['When can I start after purchase?', 'Immediately after the payment is confirmed by our server — usually within seconds.'], ['Can I pause the exam?', 'Timed simulations follow official rules and cannot be paused; question sets are untimed.'], ['Are the questions the real exam questions?', 'No. Questions are original practice items written by the provider to reflect published exam objectives.']].map(([q, a], i) => (
                  <div key={q}><button onClick={() => setFaq(faq === i ? null : i)} aria-expanded={faq === i} className={cx('flex w-full items-center justify-between gap-4 px-5 py-3.5 text-start text-[14px] font-medium cursor-pointer', focusRing)}>{q}<Icon name="chevron-down" size={17} className={cx('shrink-0 text-ink-3 transition-transform', faq === i && 'rotate-180')} /></button>{faq === i && <p className="px-5 pb-4 text-[14px] text-ink-2">{a}</p>}</div>
                ))}
              </div>
              <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-3"><Icon name="help" size={15} />Need help? Contact VCS support from the Help Center — technical issues are answered within 1 business day.</p>
            </section>
          </div>

          <div className="hidden lg:block"><PricingPanel p={p} sticky /></div>
        </div>

        {related.length > 0 && <section className="mt-12"><SectionHead title="Related preparation products" /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{related.map((r) => <ProductCard key={r.id} p={r} />)}</div></section>}
        <div className="mt-8"><DisclaimerNote /></div>
      </Container>

      {/* Mobile/tablet sticky purchase bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 p-3 shadow-modal backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-1">
          <div className="min-w-0 flex-1"><p className="text-h2 font-semibold tabular">{fmtPrice(p.price)}</p><p className="truncate text-[12px] text-ink-3">{p.attempts} attempts · {p.accessDays}-day access</p></div>
          {soon ? <Button disabled>Coming soon</Button> : inCart ? <Button leftIcon="cart" onClick={() => go({ name: 'cart' })}>Go to cart</Button> : <Button leftIcon="cart" onClick={() => add(p.id)}>Add to cart</Button>}
        </div>
      </div>
    </>
  );
}

/* =============== PAGE 7 · CART & CHECKOUT =============== */
type Step = 'cart' | 'details' | 'review';
export function CartPage() {
  const { cart, remove, setQty, go, toast, setLastOrder, route, session, requestAuth } = useApp();
  const resumed = route.name === 'cart' && !!route.resumed;
  const [step, setStep] = useState<Step>(route.name === 'cart' && route.step === 'details' && cart.length ? 'details' : 'cart');
  // In the M3 prototype, checkout requires a signed-in identity; the cart (purchase intent) is preserved across sign-in.
  const proceed = () => { if (requestAuth && !session) { requestAuth('login', { name: 'cart', step: 'details', resumed: true }, 'checkout'); return; } setStep('details'); };
  const [coupon, setCoupon] = useState<Coupon>(null);
  const [bill, setBill] = useState({ name: session?.name ?? '', email: session?.email ?? '', country: null as string | null, touched: false });
  const [terms, setTerms] = useState(false);
  const [termsErr, setTermsErr] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'quoting' | 'redirecting' | 'provider' | 'error'>('idle');
  const [simFail, setSimFail] = useState(false);
  const q = quoteFor(cart, coupon, bill.country);
  const count = cart.reduce((a, l) => a + l.qty, 0);
  const eligible = cart.some((l) => PRODUCTS.find((p) => p.id === l.productId)!.couponEligible);
  const billErr = { name: !bill.name.trim() ? 'Enter your full name' : '', email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bill.email) ? 'Enter a valid email address' : '', country: !bill.country ? 'Select your billing country' : '' };
  const stepIdx = { cart: 0, details: 1, review: 2 }[step];
  const toReview = () => { setBill({ ...bill, touched: true }); if (!billErr.name && !billErr.email && !billErr.country) { setPhase('quoting'); setTimeout(() => { setPhase('idle'); setStep('review'); }, 700); } };
  const pay = () => {
    if (!terms) { setTermsErr(true); return; }
    setPhase('redirecting');
    setTimeout(() => setPhase(simFail ? 'error' : 'provider'), 1300);
  };
  // The browser return is never proof of payment: paid/pending/declined all land on 'processing' until the server reports the order status.
  const outcome = (s: PayStatus) => { sessionOutcome.value = s; sessionOutcome.amount = q; setLastOrder(cart); setPhase('idle'); go({ name: 'confirmation', status: s === 'cancelled' ? 'cancelled' : 'processing' }); };

  if (cart.length === 0) return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Cart' }]} />
      <div className="mt-6 rounded-card border border-line bg-surface"><EmptyState icon="cart" title="Your cart is empty" body="Browse preparation products and add a mock examination to get started." action={<><Button onClick={() => go({ name: 'search', type: 'Mock examination' })}>Browse mock exams</Button><Button variant="outline" onClick={() => go({ name: 'industries' })}>Browse industries</Button></>} /></div>
    </Container>
  );
  return (
    <Container className="py-8 pb-32 lg:pb-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Cart' }, ...(step !== 'cart' ? [{ label: 'Checkout' }] : [])]} />
      <h1 className="mt-4 text-h1 font-semibold tracking-tight md:text-[28px]">{step === 'cart' ? 'Your cart' : 'Checkout'}</h1>
      <div className="mt-5 max-w-2xl"><Stepper steps={[{ label: 'Cart' }, { label: 'Billing details' }, { label: 'Review & pay' }]} current={stepIdx} onStep={(i) => (i > 0 && requestAuth && !session ? proceed() : setStep((['cart', 'details', 'review'] as Step[])[i]))} /></div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {step === 'cart' && (
            <section className="rounded-card border border-line bg-surface p-5 shadow-card">
              <div className="mb-4 flex items-center justify-between"><h2 className="text-h3 font-semibold">{count} item{count === 1 ? '' : 's'}</h2><Button variant="link" size="sm" onClick={() => go({ name: 'search' })}>Continue browsing</Button></div>
              <ul className="divide-y divide-line">{cart.map((l) => <CartItem key={l.productId} line={l} onRemove={() => { remove(l.productId); toast({ tone: 'info', title: 'Removed from cart' }); }} onQty={(n) => setQty(l.productId, n)} />)}</ul>
              <p className="mt-4 text-[12px] text-ink-3">Multiple licenses let you assign attempts to colleagues later. Products from different Academies are paid in one checkout.</p>
            </section>
          )}
          {step === 'details' && resumed && session && <Alert tone="success" title={`Signed in as ${session.name}`}>Your cart was kept. Prices, coupon and availability are re-checked by the server before payment can continue.</Alert>}
          {step === 'details' && (
            <section className="rounded-card border border-line bg-surface p-5 shadow-card">
              <h2 className="text-h3 font-semibold">Billing details</h2>
              <p className="mt-1 text-[13px] text-ink-3">Used for your receipt and to determine applicable tax. Payment details are entered on the provider’s secure page.</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field label="Full name" required htmlFor="bn" error={bill.touched ? billErr.name : undefined}><TextInput id="bn" value={bill.name} onChange={(e) => setBill({ ...bill, name: e.target.value })} invalid={bill.touched && !!billErr.name} autoComplete="name" /></Field>
                <Field label="Email for receipt" required htmlFor="be" error={bill.touched ? billErr.email : undefined}><TextInput id="be" type="email" value={bill.email} onChange={(e) => setBill({ ...bill, email: e.target.value })} invalid={bill.touched && !!billErr.email} autoComplete="email" /></Field>
                <Field label="Billing country" required htmlFor="bc" error={bill.touched ? billErr.country : undefined} className="sm:col-span-2"><Select id="bc" value={bill.country} onChange={(c) => setBill({ ...bill, country: c })} invalid={bill.touched && !!billErr.country} placeholder="Select country" options={[{ value: 'bd', label: 'Bangladesh' }, { value: 'ae', label: 'United Arab Emirates' }, { value: 'fr', label: 'France' }, { value: 'es', label: 'Spain' }, { value: 'gb', label: 'United Kingdom' }, { value: 'us', label: 'United States' }]} /></Field>
              </div>
              <div className="mt-5 flex justify-between gap-2"><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep('cart')}>Back to cart</Button><Button rightIcon="arrow-right" loading={phase === 'quoting'} onClick={toReview}>Review order</Button></div>
            </section>
          )}
          {step === 'review' && (
            <section className="space-y-4">
              <div className="rounded-card border border-line bg-surface p-5 shadow-card">
                <div className="flex items-center justify-between"><h2 className="text-h3 font-semibold">Review your order</h2><Button variant="link" size="sm" onClick={() => setStep('details')}>Edit details</Button></div>
                <dl className="mt-3 grid gap-3 text-[13px] sm:grid-cols-3"><div><dt className="text-ink-3">Name</dt><dd className="font-medium">{bill.name}</dd></div><div><dt className="text-ink-3">Receipt to</dt><dd className="break-all font-medium">{bill.email}</dd></div><div><dt className="text-ink-3">Country</dt><dd className="font-medium uppercase">{bill.country}</dd></div></dl>
                <ul className="mt-4 divide-y divide-line border-t border-line">{cart.map((l) => { const p = PRODUCTS.find((x) => x.id === l.productId)!; return <li key={l.productId} className="flex justify-between gap-3 py-2.5 text-[14px]"><span className="min-w-0 truncate">{p.title} <span className="text-ink-3">× {l.qty}</span></span><span className="tabular">{fmtPrice(p.price * l.qty)}</span></li>; })}</ul>
              </div>
              <div className="rounded-card border border-line bg-surface p-5 shadow-card">
                <h2 className="text-h3 font-semibold">Payment</h2>
                <div className="mt-3 flex items-start gap-3 rounded-control border border-line bg-surface-2 p-4"><Icon name="credit-card" size={20} className="mt-0.5 text-brand-dark" /><div className="text-[13px]"><p className="font-medium text-ink">You’ll be redirected to our payment provider’s secure page</p><p className="mt-0.5 text-ink-3">Card, wallet and local payment methods are offered by the provider. VCS does not collect or store card details.</p></div></div>
                <div className="mt-4"><Checkbox checked={terms} onChange={(v) => { setTerms(v); setTermsErr(false); }} invalid={termsErr} label={<>I agree to the <a href="#" onClick={(e) => e.preventDefault()} className="font-medium text-brand-dark hover:underline">Terms of Service</a> and <a href="#" onClick={(e) => e.preventDefault()} className="font-medium text-brand-dark hover:underline">Refund Policy</a>, and understand these are practice products, not official examinations.</>} />{termsErr && <p role="alert" className="ms-6 mt-1 text-[12px] text-error-700">Accept the terms to continue</p>}</div>
                {phase === 'error' && <div className="mt-4"><Alert tone="error" title="We couldn’t start the payment" action={<Button size="sm" variant="outline" leftIcon="refresh" onClick={() => { setSimFail(false); pay(); }}>Try again</Button>}>The payment provider did not respond (ref. PAY-SAMPLE-503). You have not been charged.</Alert></div>}
                <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between"><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep('details')}>Back</Button><Button size="lg" leftIcon="lock" loading={phase === 'redirecting'} onClick={pay}>{phase === 'redirecting' ? 'Connecting to payment provider…' : 'Continue to payment'}</Button></div>
                <label className="mt-4 flex items-center gap-2 border-t border-dashed border-line pt-3 text-[12px] text-ink-3"><input type="checkbox" checked={simFail} onChange={(e) => setSimFail(e.target.checked)} className="accent-[var(--vcs-primary)]" />Prototype control: simulate provider unavailable</label>
              </div>
            </section>
          )}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <CheckoutSummary q={q} count={count} confirmedByServer={step === 'review'}>
            <CouponInput value={coupon} onApply={(c) => { setCoupon(c); if (c) toast({ tone: 'success', title: 'Coupon applied', body: 'Discount will be re-validated at payment.' }); }} eligible={eligible} />
          </CheckoutSummary>
          {step === 'cart' && <div className="hidden lg:block"><Button size="lg" className="w-full" rightIcon="arrow-right" onClick={proceed}>Proceed to checkout</Button></div>}
          <p className="flex items-center justify-center gap-1.5 text-[12px] text-ink-3"><Icon name="lock" size={13} className="text-success" />Secure, encrypted checkout</p>
        </div>
      </div>

      {/* mobile sticky total */}
      {step === 'cart' && <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 p-3 shadow-modal backdrop-blur lg:hidden"><div className="mx-auto flex max-w-[1280px] items-center gap-3"><div className="flex-1"><p className="text-[12px] text-ink-3">Estimated total</p><p className="text-h2 font-semibold tabular">{fmtPrice(q.total)}</p></div><Button size="lg" rightIcon="arrow-right" onClick={proceed}>Checkout</Button></div></div>}

      {/* Hosted payment page placeholder (provider-neutral) */}
      <Modal open={phase === 'provider'} onClose={() => outcome('cancelled')} title="External payment provider" description="Placeholder for the provider’s hosted payment page. VCS never renders card fields." icon="credit-card">
        <div className="rounded-card border border-dashed border-line-strong bg-surface-2 p-4 text-center text-[13px] text-ink-3"><p className="font-medium text-ink">Hosted checkout · {fmtPrice(q.total)} USD</p><p className="mt-1">The provider collects payment details and then returns the visitor to VCS. The return URL alone never confirms payment.</p></div>
        <p className="mt-4 mb-2 text-[12px] font-semibold uppercase tracking-wider text-ink-3">Prototype: choose provider outcome</p>
        <div className="grid grid-cols-2 gap-2"><Button variant="outline" leftIcon="check-circle" onClick={() => outcome('confirmed')}>Paid</Button><Button variant="outline" leftIcon="clock" onClick={() => outcome('pending')}>Pending review</Button><Button variant="outline" leftIcon="x-circle" onClick={() => outcome('failed')}>Declined</Button><Button variant="outline" leftIcon="x" onClick={() => outcome('cancelled')}>Cancelled</Button></div>
      </Modal>
    </Container>
  );
}
/* holds the provider outcome so the confirmation page can "receive" the server webhook result */
export const sessionOutcome: { value: PayStatus; amount?: import('@/features/marketplace/market/components').Quote } = { value: 'confirmed' };

/* =============== PAGE 8 · PURCHASE CONFIRMATION =============== */
export function ConfirmationPage({ status }: { status: PayStatus }) {
  const { go, lastOrder, cart, toast, clearCart, confirmed, openCandidate } = useApp();
  const [s, setS] = useState<PayStatus>(status);
  const [order, setOrder] = useState<{ id: string; at: string } | undefined>();
  const lines = lastOrder.length ? lastOrder : cart.length ? cart : [{ productId: 'p-csa-mock', qty: 1 }];
  useEffect(() => { setS(status); }, [status]);
  // Processing → poll the order endpoint until the server reports a final status (simulated).
  useEffect(() => {
    if (s !== 'processing') return;
    const t = setTimeout(() => { const next = sessionOutcome.value === 'cancelled' ? 'confirmed' : sessionOutcome.value; setS(next); if (next === 'confirmed') { clearCart(); Promise.resolve(confirmed?.(lines)).then((o) => { if (o) setOrder(o); }); } }, 2200);
    return () => clearTimeout(t);
  }, [s]);
  const later = (what: string) => (openCandidate ? openCandidate() : toast({ tone: 'info', title: what, body: 'Open it from your candidate workspace after signing in.' }));
  return (
    <Container className="py-8">
      <MarketBreadcrumb items={[{ label: 'Home', route: { name: 'home' } }, { label: 'Order status' }]} />
      <div className="mx-auto mt-6 max-w-3xl">
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-control border border-dashed border-warning/50 bg-warning-50 px-3 py-2 text-[12px] text-warning-700"><Icon name="info" size={14} /><b>Prototype</b> — no real transaction has taken place. Status shown reflects the backend order record, never the browser redirect.</div>
        <ConfirmationPanel status={s} lines={lines} order={order} amount={lastOrder.length ? sessionOutcome.amount : undefined} onRetry={() => (s === 'processing' || s === 'pending' ? setS('processing') : go({ name: 'cart' }))} onStart={() => later('Examination environment')} onDashboard={() => later('Candidate dashboard')} onHistory={() => later('Purchase history')} onCart={() => go({ name: 'cart' })} />
        <div className="mt-6"><p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-ink-3">Prototype: preview payment states</p>
          <Tabs variant="pill" value={s} onChange={(v) => { sessionOutcome.value = v === 'processing' ? 'confirmed' : (v as PayStatus); setS(v as PayStatus); }} tabs={[{ value: 'processing', label: 'Processing' }, { value: 'confirmed', label: 'Confirmed' }, { value: 'pending', label: 'Pending verification' }, { value: 'failed', label: 'Failed' }, { value: 'cancelled', label: 'Cancelled' }]} />
        </div>
        <div className="mt-6"><DisclaimerNote compact /></div>
      </div>
    </Container>
  );
}


/* =============== Unknown Academy or checkout status typed into the address bar =============== */
export function MarketNotFound({ title, body, label, to }: { title: string; body: string; label: string; to: Route }) {
  const { go } = useApp();
  return (
    <Container className="py-12">
      <EmptyState icon="search" title={title} body={body} action={<Button onClick={() => go(to)}>{label}</Button>} />
    </Container>
  );
}
