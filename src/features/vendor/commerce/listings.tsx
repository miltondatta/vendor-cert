/* VCS · M10 · Marketplace listings dashboard (14), listing list (15), listing editor (16), listing review (17) and publication confirmation (18). */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, Pagination, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { DL, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { ChartCard, HBarList, SERIES } from '@/features/admin/core/charts';
import { KpiTile, SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, SampleTag, VBadge, VLoadError, fmtD, useLoading } from '@/features/vendor/organization/kit';
import { TAX, taxName } from '@/data/domain/vendorIdentity';
import { FSel } from '@/features/vendor/examinations/home';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { money } from '@/data/domain/platformFinance';
import { COVERS, LCHECKS, LSTATUSES, TODAY, type Faq, type LEvent, type LStatus, type Product } from '@/data/domain/vendorCommerce';
import { CheckList, Cover, ExamStateBadge, LBadge, MarketCard, MarketDetail, MkTabs, PBadge, PROTO_M, SimNote, blockers, examInfo, fmtM, listPrice, pricingErrors, productChecks, pstatus, useMk, warns } from '@/features/vendor/commerce/kit';
import { ChipInput, ListInput, lev } from '@/features/vendor/commerce/products';

const L_ICON: Record<LEvent['kind'], { icon: 'plus' | 'edit' | 'eye' | 'refresh' | 'x-circle' | 'check-circle' | 'badge-check' | 'inbox' | 'message'; tone: 'brand' | 'neutral' | 'info' | 'warning' | 'error' | 'success' }> = {
  created: { icon: 'plus', tone: 'brand' }, edited: { icon: 'edit', tone: 'neutral' }, submitted: { icon: 'eye', tone: 'info' }, resubmitted: { icon: 'eye', tone: 'info' }, review: { icon: 'eye', tone: 'info' }, changes: { icon: 'refresh', tone: 'warning' },
  rejected: { icon: 'x-circle', tone: 'error' }, approved: { icon: 'check-circle', tone: 'success' }, published: { icon: 'badge-check', tone: 'brand' }, unpublished: { icon: 'inbox', tone: 'warning' }, note: { icon: 'message', tone: 'neutral' },
};
const LTXT: Record<LEvent['kind'], string> = { created: 'created the listing', edited: 'edited the listing', submitted: 'submitted the listing for review', resubmitted: 'resubmitted the listing', review: 'started the review', changes: 'requested changes', rejected: 'rejected the listing', approved: 'approved the listing', published: 'published the listing', unpublished: 'unpublished the listing', note: 'added a note' };
const levItems = (p: Product) => p.listing.events.map((e) => ({ id: e.id, at: e.at, actor: e.by, text: <>{LTXT[e.kind]} <span className="text-ink-3">· {p.id}</span></>, detail: e.note, icon: L_ICON[e.kind].icon, tone: L_ICON[e.kind].tone }));
const pending = (s: LStatus) => s === 'Submitted' || s === 'Under Review';
const catOptions = TAX.filter((t) => t.kind === 'category' || t.kind === 'subcategory').map((t) => ({ value: t.id, label: `${t.kind === 'subcategory' ? '— ' : ''}${t.name}` }));

/* ======================= 14 · Listings dashboard ======================= */
export function ListingsDashboard() {
  const { products, go, org } = useMk();
  const loading = useLoading('mk-ld');
  const ls = products.filter((p) => p.listing.status !== 'Not started');
  const n = (f: (s: LStatus) => boolean) => ls.filter((p) => f(p.listing.status)).length;
  const live = ls.filter((p) => p.listing.status === 'Published');
  const perf = live.map((p, i) => ({ p, views: [4820, 2310, 1640, 980][i % 4], visits: [1210, 640, 402, 233][i % 4] }));
  const events = products.flatMap((p) => p.listing.events.map((e) => ({ p, e }))).sort((a, b) => b.e.at.localeCompare(a.e.at)).slice(0, 8);
  return (
    <div>
      <PageHead title="Marketplace Listings" description={`How ${org.name.replace(/\.$/, '')}’s products appear in the VCS marketplace, and where each listing is in VCS review.`} actions={<Button variant="outline" leftIcon="list" onClick={() => go({ page: 'mk', view: 'listing-list' })}>All listings</Button>} />
      <MkTabs value="listings" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label="Total listings" value={ls.length} icon="store" loading={loading} onClick={() => go({ page: 'mk', view: 'listing-list' })} />
        <KpiTile label="Published listings" value={n((s) => s === 'Published')} icon="badge-check" tone="brand" loading={loading} onClick={() => go({ page: 'mk', view: 'listing-list', filter: { status: 'Published' } })} />
        <KpiTile label="Draft listings" value={n((s) => s === 'Draft' || s === 'Changes Requested')} icon="edit" tone="neutral" hint="Incl. changes requested" loading={loading} onClick={() => go({ page: 'mk', view: 'listing-list', filter: { status: 'Draft' } })} />
        <KpiTile label="Pending review" value={n(pending)} icon="eye" tone="info" loading={loading} onClick={() => go({ page: 'mk', view: 'listing-list', filter: { status: 'Under Review' } })} />
        <KpiTile label="Rejected listings" value={n((s) => s === 'Rejected')} icon="x-circle" tone="error" loading={loading} onClick={() => go({ page: 'mk', view: 'listing-list', filter: { status: 'Rejected' } })} />
        <KpiTile label="Unpublished listings" value={n((s) => s === 'Unpublished')} icon="inbox" tone="warning" loading={loading} onClick={() => go({ page: 'mk', view: 'listing-list', filter: { status: 'Unpublished' } })} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ChartCard title="Listing performance preview" subtitle="Marketplace views of published listings · demonstration data, not real traffic" table={{ head: ['Listing', 'Views', 'Product visits'], rows: perf.map((x) => [x.p.id, x.views, x.visits]) }}>
          {perf.length ? <><HBarList items={perf.map((x) => ({ k: `${x.p.id} · ${x.p.listing.title.slice(0, 34)}…`, v: x.views }))} color={SERIES[0]} /><p className="mt-3"><SampleTag label="Demonstration data" /></p></> : <EmptyState compact icon="chart" title="No published listings yet" />}
        </ChartCard>
        <Panel title="Recent listing activity">{events.length ? <Timeline items={events.map(({ p, e }) => ({ id: e.id + p.id, at: e.at, actor: e.by, text: <>{LTXT[e.kind]} <span className="text-ink-3">· {p.id}</span></>, detail: e.note, icon: L_ICON[e.kind].icon, tone: L_ICON[e.kind].tone }))} /> : <EmptyState compact icon="clock" title="No listing activity" />}</Panel>
      </div>
    </div>
  );
}

/* ======================= 15 · Listing list ======================= */
type LK = 'title' | 'id' | 'status' | 'submitted' | 'published';
export function ListingList() {
  const { products, go, route, toast, dataMode } = useMk();
  const loading = useLoading('mk-ll');
  const f = route.filter ?? {};
  const [q, setQ] = useState('');
  const [fl, setFl] = useState({ status: f.status ?? '', category: '', product: '', submitted: '', outcome: '' });
  const [sort, setSort] = useState<Sort<LK>>({ k: 'submitted', d: -1 });
  const [page, setPage] = useState(1);
  const outcome = (p: Product) => (p.listing.status === 'Approved' || p.listing.status === 'Published' || (p.listing.status === 'Unpublished' && p.listing.published) ? 'approved' : p.listing.status === 'Rejected' ? 'rejected' : p.listing.status === 'Changes Requested' ? 'changes' : pending(p.listing.status) ? 'pending' : 'none');
  const rows = useMemo(() => products.filter((p) => (!q || `${p.id} ${p.listing.title}`.toLowerCase().includes(q.toLowerCase())) && (!fl.status || (fl.status === 'Draft' ? ['Draft', 'Changes Requested'].includes(p.listing.status) : fl.status === 'Under Review' ? pending(p.listing.status) : p.listing.status === fl.status))
    && (!fl.category || p.listing.category === fl.category) && (!fl.product || p.id === fl.product) && (!fl.outcome || outcome(p) === fl.outcome) && (!fl.submitted || (p.listing.submitted ?? '') >= ({ '7': '2026-12-11', '30': '2026-11-18', '90': '2026-09-19' } as Record<string, string>)[fl.submitted]))
    .sort(cmp<Product>((p) => ({ title: p.listing.title, id: p.id, status: p.listing.status, submitted: p.listing.submitted ?? '', published: p.listing.published ?? '' }[sort.k]), sort.d)), [products, q, fl, sort]);
  const shown = rows.slice((page - 1) * 10, page * 10);
  const any = q || Object.values(fl).some(Boolean);
  if (dataMode === 'error') return <><PageHead title="All listings" /><VLoadError what="listings" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  return (
    <div>
      <PageHead back={{ label: 'Listings dashboard', onClick: () => go({ page: 'mk', view: 'listings' }) }} title="All listings" description="Public listing content and VCS review status for every product." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search listing title or product ID" className="w-full sm:w-72" />
        <FSel label="Listing status" value={fl.status} onChange={(v) => setFl({ ...fl, status: v })} all="All statuses" options={LSTATUSES.map((s) => ({ value: s, label: s === 'Draft' ? 'Draft (incl. changes requested)' : s === 'Under Review' ? 'Pending review' : s }))} />
        <FSel label="Category" value={fl.category} onChange={(v) => setFl({ ...fl, category: v })} all="All categories" options={[...new Set(products.map((p) => p.listing.category))].map((c) => ({ value: c, label: taxName(c) }))} />
        <FSel label="Product" value={fl.product} onChange={(v) => setFl({ ...fl, product: v })} all="All products" options={products.map((p) => ({ value: p.id, label: p.id }))} />
        <FSel label="Submission date" value={fl.submitted} onChange={(v) => setFl({ ...fl, submitted: v })} all="Any submission date" options={[{ value: '7', label: 'Submitted in last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]} />
        <FSel label="Review outcome" value={fl.outcome} onChange={(v) => setFl({ ...fl, outcome: v })} all="Any review outcome" options={[{ value: 'approved', label: 'Approved' }, { value: 'changes', label: 'Changes requested' }, { value: 'rejected', label: 'Rejected' }, { value: 'pending', label: 'Awaiting review' }, { value: 'none', label: 'Not reviewed yet' }]} />
        {any && <Button variant="ghost" onClick={() => { setQ(''); setFl({ status: '', category: '', product: '', submitted: '', outcome: '' }); }}>Clear filters</Button>}
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={8} cols={8} /> : !rows.length ? (products.length ? <NoResults q={q} filtered={!!any} onClear={() => { setQ(''); setFl({ status: '', category: '', product: '', submitted: '', outcome: '' }); }} /> : <EmptyState icon="store" title="No listings yet" />) : (
          <div className="overflow-x-auto"><table className="w-full min-w-[1080px] text-[14px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-3 py-2.5 text-start font-semibold">Product</th><SortTh k="title" label="Listing title" sort={sort} setSort={setSort} /><SortTh k="id" label="Product ID" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Marketplace category</th><SortTh k="status" label="Listing status" sort={sort} setSort={setSort} /><SortTh k="submitted" label="Submitted" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Review status</th><SortTh k="published" label="Published" sort={sort} setSort={setSort} /><th className="px-3 py-2.5"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{shown.map((p) => <tr key={p.id} className="border-b border-line last:border-0">
              <td className="px-3 py-2.5"><Cover id={p.listing.images[0] ?? p.image} className="h-10 w-10" compact /></td>
              <td className="px-3 py-2.5"><button onClick={() => go({ page: 'mk', view: 'listing-review', id: p.id })} className={cx('max-w-[300px] text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.listing.title}</button></td>
              <td className="px-3 py-2.5 font-mono text-[12px] text-ink-3">{p.id}</td><td className="px-3 py-2.5 text-ink-2">{taxName(p.listing.category)}</td>
              <td className="px-3 py-2.5"><LBadge s={p.listing.status} /></td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(p.listing.submitted)}</td>
              <td className="px-3 py-2.5 text-[13px] text-ink-2">{{ approved: 'Approved', rejected: 'Rejected', changes: 'Changes requested', pending: p.listing.status === 'Under Review' ? `In review · ${p.listing.reviewer?.split('· ')[1] ?? 'VCS'}` : 'Waiting for a reviewer', none: 'Not submitted' }[outcome(p)]}</td>
              <td className="whitespace-nowrap px-3 py-2.5">{fmtD(p.listing.published)}</td>
              <td className="px-3 py-2.5 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => go({ page: 'mk', view: 'listing-review', id: p.id })}>Review status</Button>{['Draft', 'Changes Requested', 'Rejected'].includes(p.listing.status) && <Button size="sm" variant="outline" onClick={() => go({ page: 'mk', view: 'listing-edit', id: p.id })}>Edit</Button>}{p.listing.status === 'Approved' && <Button size="sm" onClick={() => go({ page: 'mk', view: 'listing-publish', id: p.id })}>Publish</Button>}</div></td>
            </tr>)}</tbody></table></div>)}
        {!loading && rows.length > 10 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.ceil(rows.length / 10)} onPage={setPage} total={rows.length} pageSize={10} /></div>}
      </div>
      <p className="mt-3 text-[12px] text-ink-3">Only published listings are visible to candidates.</p>
    </div>
  );
}

/* ======================= 16 · Listing editor ======================= */
export function ListingEditor({ id }: { id?: string }) {
  const { productById, update, go, why, org, allExams, toast, myName, logM } = useMk();
  const p = productById(id);
  const [view, setView] = useState<'card' | 'page'>('page');
  if (!p) return <><PageHead title="Listing not found" back={{ label: 'Listings', onClick: () => go({ page: 'mk', view: 'listings' }) }} /></>;
  const L = p.listing;
  const set = (f: Partial<typeof L>) => update(p.id, (x) => ({ ...x, listing: { ...x.listing, ...f } }));
  const editable = ['Draft', 'Changes Requested', 'Rejected', 'Not started'].includes(L.status) && !p.archived;
  const lock = why.edit ?? (p.archived ? 'Archived products are read-only.' : pending(L.status) ? 'Locked while VCS reviews the listing.' : L.status === 'Approved' ? 'Approved listings are locked so the reviewed content is what gets published. Publish it, or withdraw it to edit.' : !editable ? 'Live listing content is locked so every published listing stays traceable. Unpublish the listing to change it — it will be reviewed again.' : null);
  const ex = p.exams.map((r) => examInfo(allExams, r));
  const flagged = L.images.filter((i) => COVERS[i]?.flagged);
  const lenHint = (v: string, min: number, max: number) => `${v.length}/${max}${v.length && v.length < min ? ` · at least ${min}` : ''}`;
  return (
    <div>
      <PageHead back={{ label: p.id, onClick: () => go({ page: 'mk', view: 'product', id: p.id }) }} title="Marketplace listing editor" meta={<LBadge s={L.status} />} description={`${p.name} · listing version v${L.version}`}
        actions={<><Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'mk', view: 'listing-review', id: p.id })}>Review status</Button>{editable && <GuardBtn reason={why.edit} leftIcon="arrow-right" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'preview' } })}>Check & submit</GuardBtn>}</>} />
      {L.status === 'Changes Requested' && <div className="mb-4"><Alert tone="warning" title="Reviewer feedback">{L.feedback}</Alert></div>}
      {L.status === 'Rejected' && <div className="mb-4"><Alert tone="error" title="This listing was rejected">{L.feedback}</Alert></div>}
      {lock && <div className="mb-4"><Alert tone="info" title="View only">{lock}</Alert></div>}
      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <fieldset disabled={!!lock} className="min-w-0 space-y-4" onChange={() => undefined}>
          <Panel title="Listing content">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Listing title" htmlFor="le-title" required hint={lenHint(L.title, 10, 90)} error={!L.title.trim() ? 'A title is required.' : L.title.length > 90 ? 'Too long.' : ''} className="md:col-span-2"><TextInput id="le-title" value={L.title} onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label="Short description" htmlFor="le-short" required hint={lenHint(L.short, 30, 160)} className="md:col-span-2"><TextInput id="le-short" value={L.short} onChange={(e) => set({ short: e.target.value })} /></Field>
              <Field label="Detailed description" htmlFor="le-detail" hint={lenHint(L.detail, 80, 2000)} className="md:col-span-2"><Textarea id="le-detail" rows={5} value={L.detail} onChange={(e) => set({ detail: e.target.value })} /></Field>
              <Field label="Marketplace category" htmlFor="le-cat" required><Select id="le-cat" value={L.category || null} onChange={(v) => set({ category: v })} options={catOptions} /></Field>
              <Field label="Language" htmlFor="le-lang" hint={L.lang !== p.lang ? `Product language is ${p.lang}.` : 'Matches the product language.'}><Select id="le-lang" value={L.lang} onChange={(v) => set({ lang: v })} options={['English', 'French', 'Spanish', 'Arabic', 'Bengali'].map((l) => ({ value: l, label: l }))} /></Field>
            </div>
          </Panel>
          <Panel title="Product images">
            <ul className="mb-3 flex flex-wrap gap-2">{L.images.map((img, i) => <li key={img + i} className="relative"><Cover id={img} className="h-20 w-28" /><button type="button" aria-label={`Remove image ${i + 1}`} onClick={() => set({ images: L.images.filter((_, k) => k !== i) })} className={cx('absolute -end-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface shadow-card cursor-pointer', focusRing)}><Icon name="x" size={12} /></button>{i === 0 && <span className="absolute bottom-1 start-1 rounded bg-black/70 px-1 text-[11px] text-white">Cover</span>}</li>)}</ul>
            {flagged.length > 0 && <div className="mb-3"><Alert tone="error" title="Image can’t be used">{COVERS[flagged[0]].flagged}</Alert></div>}
            <p className="mb-2 text-[13px] text-ink-3">Add artwork (up to 4). Uploading your own image is simulated in this prototype.</p>
            <div className="flex flex-wrap gap-2">{Object.keys(COVERS).filter((k) => !COVERS[k].flagged && !L.images.includes(k)).map((k) => <button type="button" key={k} disabled={L.images.length >= 4} onClick={() => set({ images: [...L.images, k] })} aria-label={`Add ${COVERS[k].label}`} className={cx('rounded-control p-0.5 ring-1 ring-line hover:ring-brand disabled:opacity-40 cursor-pointer', focusRing)}><Cover id={k} className="h-10 w-14" compact /></button>)}</div>
          </Panel>
          <Panel title="Highlights, features & outcomes">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Highlights" htmlFor="le-hl" hint="Short selling points (2–6)."><ListInput id="le-hl" value={L.highlights} onChange={(v) => set({ highlights: v })} placeholder="Highlight" max={6} /></Field>
              <Field label="Features" htmlFor="le-ft" hint="What’s included."><ListInput id="le-ft" value={L.features} onChange={(v) => set({ features: v })} placeholder="Feature" max={6} /></Field>
              <Field label="Learning outcomes" htmlFor="le-out"><ListInput id="le-out" value={L.outcomes} onChange={(v) => set({ outcomes: v })} placeholder="Outcome" /></Field>
              <Field label="Target audience" htmlFor="le-aud"><Textarea id="le-aud" rows={3} value={L.audience} onChange={(e) => set({ audience: e.target.value })} /></Field>
            </div>
          </Panel>
          <Panel title="FAQ & search">
            <FaqEditor faq={L.faq} onChange={(v) => set({ faq: v })} />
            <Field label="Search keywords" htmlFor="le-kw" hint="Press Enter to add. Don’t use other organizations’ trademarks as keywords." className="mt-4"><ChipInput id="le-kw" value={L.keywords} onChange={(v) => set({ keywords: v })} placeholder="Add a keyword" /></Field>
          </Panel>
          <Panel title="Examination reference"><p className="mb-3 text-[13px] text-ink-2">The listing describes these examination versions. They can’t be changed from the listing editor.</p>
            <ul className="space-y-2">{ex.map((x) => <li key={x.ref.examId} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line px-3 py-2 text-[13px]"><span><b>{x.ref.examId} v{x.ref.v}</b> · {x.name} · {x.questions} questions</span><span className="flex items-center gap-2"><ExamStateBadge s={x.state} note={x.note} /><Icon name="lock" size={14} className="text-ink-3" /></span></li>)}</ul></Panel>
          {!lock && <div className="flex flex-wrap gap-2"><Button leftIcon="check" onClick={() => { update(p.id, (x) => ({ ...x, listing: { ...x.listing, events: [lev('edited', myName), ...x.listing.events] } })); logM({ kind: 'listing', text: `edited the ${p.id} listing`, ref: p.id }); toast({ tone: 'success', title: 'Listing saved (simulated)', body: `Draft only — not visible in the marketplace. ${PROTO_M}` }); }}>Save listing</Button></div>}
        </fieldset>
        <div className="min-w-0 2xl:sticky 2xl:top-4 2xl:self-start">
          <Panel title="Live marketplace preview" actions={<div role="tablist" aria-label="Preview" className="inline-flex rounded-control border border-line p-0.5">{(['page', 'card'] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cx('rounded-[6px] px-2.5 py-1 text-[12px] font-medium cursor-pointer', focusRing, view === v ? 'bg-brand-dark text-white' : 'text-ink-2')}>{v === 'page' ? 'Product page' : 'Card'}</button>)}</div>}>
            {view === 'card' ? <div className="max-w-sm"><MarketCard p={p} academyName={org.name} /></div> : <MarketDetail p={p} academyName={org.name} />}
          </Panel>
        </div>
      </div>
    </div>
  );
}
function FaqEditor({ faq, onChange }: { faq: Faq[]; onChange: (f: Faq[]) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-[14px] font-medium">FAQ</p>
      {faq.map((f, i) => <div key={i} className="grid gap-2 rounded-control border border-line p-3 md:grid-cols-[1fr_1.4fr_auto]"><TextInput aria-label={`Question ${i + 1}`} value={f.q} onChange={(e) => onChange(faq.map((x, k) => (k === i ? { ...x, q: e.target.value } : x)))} placeholder="Question" /><TextInput aria-label={`Answer ${i + 1}`} value={f.a} onChange={(e) => onChange(faq.map((x, k) => (k === i ? { ...x, a: e.target.value } : x)))} placeholder="Answer" /><Button type="button" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => onChange(faq.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></Button></div>)}
      {!faq.some((f) => /refund/i.test(f.q + f.a)) && <p className="text-[12px] text-warning-700">Tip: add a question about refunds — reviewers ask for it.</p>}
      {faq.length < 8 && <Button type="button" size="sm" variant="outline" leftIcon="plus" onClick={() => onChange([...faq, { q: '', a: '' }])}>Add question</Button>}
    </div>
  );
}

/* ======================= 17 · Listing review ======================= */
const FLOW: LStatus[] = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Published'];
export function ListingReview({ id }: { id?: string }) {
  const { productById, update, go, why, org, allExams, promos, toast, logM, myName } = useMk();
  const p = productById(id);
  const [sim, setSim] = useState<'' | 'approve' | 'changes' | 'reject'>('');
  const [note, setNote] = useState('');
  if (!p) return <><PageHead title="Listing not found" back={{ label: 'Listings', onClick: () => go({ page: 'mk', view: 'listings' }) }} /></>;
  const L = p.listing; const lp = listPrice(p, promos); const checks = productChecks(p, allExams); const bl = blockers(checks);
  const ex = p.exams.map((r) => examInfo(allExams, r));
  const stepIdx = L.status === 'Changes Requested' || L.status === 'Rejected' ? 2 : L.status === 'Unpublished' ? 4 : FLOW.indexOf(L.status);
  const reviewed = !!L.reviewed;
  const decide = (kind: 'approve' | 'changes' | 'reject') => {
    const status: LStatus = kind === 'approve' ? 'Approved' : kind === 'changes' ? 'Changes Requested' : 'Rejected';
    const failing = kind === 'approve' ? {} : Object.fromEntries(LCHECKS.map((c) => [c.id, !(c.id === 'claims' || c.id === 'images')]));
    update(p.id, (x) => ({ ...x, listing: { ...x.listing, status, reviewed: TODAY, reviewer: 'VCS Marketplace Review · Grace Liu (simulated)', feedback: kind === 'approve' ? undefined : note, checks: kind === 'approve' ? Object.fromEntries(LCHECKS.map((c) => [c.id, true])) : failing, events: [lev(kind === 'approve' ? 'approved' : kind === 'changes' ? 'changes' : 'rejected', 'Grace Liu (VCS · simulated)', note || undefined), ...x.listing.events] } }));
    logM({ kind: 'listing', text: `listing ${p.id} ${kind === 'approve' ? 'approved' : kind === 'changes' ? 'returned with changes requested' : 'rejected'} (simulated)`, ref: p.id, who: 'VCS Marketplace Review' });
    setSim(''); setNote(''); toast({ tone: kind === 'approve' ? 'success' : 'warning', title: `Simulated outcome: ${status}`, body: 'In the real platform the VCS marketplace team makes this decision.' });
  };
  return (
    <div>
      <PageHead back={{ label: 'All listings', onClick: () => go({ page: 'mk', view: 'listing-list' }) }} title="Marketplace listing review" meta={<LBadge s={L.status} />} description={`${p.id} · ${L.title}`}
        actions={<>{['Draft', 'Changes Requested', 'Rejected'].includes(L.status) && <GuardBtn reason={why.edit} variant="outline" leftIcon="edit" onClick={() => go({ page: 'mk', view: 'listing-edit', id: p.id })}>Edit listing</GuardBtn>}{['Draft', 'Changes Requested'].includes(L.status) && <GuardBtn reason={why.edit ?? (bl.length ? `${bl.length} blocking issue(s) — open the checklist.` : null)} leftIcon="eye" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'preview' } })}>Submit for review</GuardBtn>}{L.status === 'Approved' && <GuardBtn reason={why.publish} leftIcon="badge-check" onClick={() => go({ page: 'mk', view: 'listing-publish', id: p.id })}>Continue to publish</GuardBtn>}</>} />
      <ol aria-label="Listing status" className="mb-5 flex flex-wrap items-center gap-1 rounded-card border border-line bg-surface p-3 shadow-card">
        {FLOW.map((s, i) => { const done = i < stepIdx || (i === stepIdx && s === 'Published'); const cur = i === stepIdx; const bad = cur && (L.status === 'Changes Requested' || L.status === 'Rejected');
          return <li key={s} className="flex items-center gap-1"><span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium', bad ? (L.status === 'Rejected' ? 'bg-error-50 text-error-700' : 'bg-warning-50 text-warning-700') : cur ? 'bg-brand-dark text-white' : done ? 'bg-brand-50 text-brand-dark' : 'bg-surface-2 text-ink-3')}><Icon name={done && !cur ? 'check' : bad ? 'alert' : 'check-circle'} size={12} />{bad ? L.status : cur && L.status === 'Unpublished' ? 'Unpublished' : s}</span>{i < FLOW.length - 1 && <Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" />}</li>; })}
      </ol>
      {L.feedback && (L.status === 'Changes Requested' || L.status === 'Rejected') && <div className="mb-4"><Alert tone={L.status === 'Rejected' ? 'error' : 'warning'} title={`Reviewer feedback · ${L.reviewer ?? 'VCS'} · ${fmtD(L.reviewed)}`}>{L.feedback}</Alert></div>}
      {pending(L.status) && <div className="mb-4"><Alert tone="info" title={L.status === 'Submitted' ? 'Waiting for a VCS reviewer' : `In review with ${L.reviewer?.split('· ')[1] ?? 'VCS'}`} action={<Button size="sm" variant="outline" leftIcon="sliders" onClick={() => setSim('approve')}>Simulate outcome</Button>}>Submitted {fmtD(L.submitted)}. Reviews usually take 2–3 working days. The listing and product are locked meanwhile.</Alert></div>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Product details"><DL rows={[['Product', p.name], ['Product ID', p.id], ['Type', p.type], ['Status', <PBadge s={pstatus(p)} />], ['Academy', <span className="inline-flex items-center gap-2">{org.name}<VBadge s={org.vstatus} /></span>], ['Language', L.lang]]} /></Panel>
          <Panel title="Listing content"><p className="text-[15px] font-semibold">{L.title}</p><p className="mt-1 text-[14px] text-ink-2">{L.short}</p><p className="mt-3 whitespace-pre-line text-[13px] leading-6 text-ink-2">{L.detail}</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2 text-[13px]"><div><p className="font-medium">Highlights</p><ul className="mt-1 list-disc ps-5 text-ink-2">{L.highlights.map((h) => <li key={h}>{h}</li>)}</ul></div><div><p className="font-medium">Keywords</p><p className="mt-1 text-ink-2">{L.keywords.join(', ') || '—'}</p><p className="mt-2 font-medium">FAQ</p><p className="text-ink-2">{L.faq.length} question(s)</p></div></div></Panel>
          <Panel title="Image preview"><ul className="flex flex-wrap gap-3">{L.images.map((i) => <li key={i}><Cover id={i} className="h-24 w-36" />{COVERS[i]?.flagged && <p className="mt-1 max-w-[144px] text-[11px] text-error-700">{COVERS[i].flagged}</p>}</li>)}</ul></Panel>
          <Panel title="Review history"><Timeline items={levItems(p)} /></Panel>
        </div>
        <aside className="space-y-4">
          <Panel title="Price summary"><DL cols={1} rows={[['Price candidates see', pricingErrors(p.pricing).length ? <Badge tone="error" dot>Invalid pricing</Badge> : fmtM(lp.now, p.pricing.currency)], ['Base price', p.pricing.free ? 'Free' : money(p.pricing.base, p.pricing.currency)], ['Discount', lp.reason || 'None']]} /></Panel>
          <Panel title="Examination reference">{ex.map((x) => <div key={x.ref.examId} className="mb-2 last:mb-0"><p className="text-[13px] font-medium">{x.ref.examId} v{x.ref.v} · {x.name}</p><ExamStateBadge s={x.state} note={x.note} /></div>)}</Panel>
          <Panel title={reviewed ? 'Compliance checklist · reviewer result' : 'Compliance checklist · your self-check'}>
            <ul className="space-y-2">{LCHECKS.map((c) => { const ok = reviewed ? !!L.checks[c.id] : !checks.some((k) => k.level === 'error' && ({ images: 'images', claims: 'claims', price: 'price', exam: 'exam', accurate: 'claims', affiliation: 'claims', faq: 'faq', lang: 'listing' } as Record<string, string>)[c.id] === k.id);
              return <li key={c.id} className="flex gap-2 text-[13px]"><Icon name={ok ? 'check-circle' : 'x-circle'} size={16} className={cx('mt-0.5 shrink-0', ok ? 'text-success' : 'text-error')} /><span><span className="font-medium">{c.label}</span><span className="block text-[12px] text-ink-3">{c.hint}</span></span></li>; })}</ul>
            {!reviewed && <p className="mt-3 text-[12px] text-ink-3">The VCS reviewer completes this checklist. Until then it shows your automated self-check.</p>}
          </Panel>
          {warns(checks).length > 0 && <Panel title="Warnings"><CheckList items={warns(checks)} /></Panel>}
        </aside>
      </div>
      <Modal open={!!sim} onClose={() => setSim('')} title="Simulate the VCS review outcome" icon="sliders" tone="warning" description="Prototype control only. In the platform, VCS marketplace reviewers decide — Academies can’t approve their own listings."
        footer={<><Button variant="outline" onClick={() => setSim('')}>Cancel</Button><Button disabled={sim !== 'approve' && note.trim().length < 10} onClick={() => decide(sim as 'approve')}>Apply simulated outcome</Button></>}>
        <div className="space-y-3"><div role="radiogroup" aria-label="Outcome" className="grid gap-2 sm:grid-cols-3">{([['approve', 'Approve', 'check-circle'], ['changes', 'Request changes', 'refresh'], ['reject', 'Reject', 'x-circle']] as const).map(([v, l, i]) => <button key={v} role="radio" aria-checked={sim === v} onClick={() => setSim(v)} className={cx('flex items-center gap-2 rounded-control border px-3 py-2 text-[14px] font-medium cursor-pointer', focusRing, sim === v ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line')}><Icon name={i} size={16} />{l}</button>)}</div>
          {sim !== 'approve' && <Field label="Reviewer feedback" htmlFor="sim-note" required hint="At least 10 characters." error={note && note.trim().length < 10 ? 'Too short.' : ''}><Textarea id="sim-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Replace the cover image — it shows a certification body’s logo." /></Field>}
          <SimNote>Nothing is sent to VCS. {myName ? '' : ''}This only moves the prototype listing to the chosen status.</SimNote></div>
      </Modal>
    </div>
  );
}

/* ======================= 18 · Listing publication confirmation ======================= */
export function ListingPublish({ id }: { id?: string }) {
  const { productById, update, go, why, org, allExams, promos, toast, logM, myName, route } = useMk();
  const p = productById(id);
  const [open, setOpen] = useState(route.dialog === 'publish');
  const [ack, setAck] = useState(false);
  if (!p) return <><PageHead title="Listing not found" back={{ label: 'Listings', onClick: () => go({ page: 'mk', view: 'listings' }) }} /></>;
  const L = p.listing; const lp = listPrice(p, promos); const checks = productChecks(p, allExams);
  const items: { label: string; ok: boolean; msg: string }[] = [
    { label: 'Listing approved by VCS review', ok: L.status === 'Approved', msg: L.status === 'Approved' ? `Approved ${fmtD(L.reviewed)} by ${L.reviewer}` : `Listing is ${L.status.toLowerCase()} — it must be approved first.` },
    { label: 'Examination versions are published', ok: !p.exams.map((r) => examInfo(allExams, r)).some((x) => ['not-published', 'withdrawn', 'missing'].includes(x.state)), msg: p.exams.map((r) => `${r.examId} v${r.v}`).join(', ') },
    { label: 'Price is valid', ok: !pricingErrors(p.pricing).length, msg: pricingErrors(p.pricing).join(' ') || fmtM(lp.now, p.pricing.currency) },
    { label: 'No blocking validation issues', ok: !blockers(checks).length, msg: blockers(checks).map((c) => c.msg).join(' ') || 'All checks pass' },
    { label: 'Organization is verified', ok: org.vstatus === 'Approved', msg: org.vstatus === 'Approved' ? 'Verified Academy' : 'Only verified Academies can publish listings.' },
    { label: 'You can publish products', ok: !why.publish, msg: why.publish ?? 'Your role includes “Publish products”.' },
  ];
  const ready = items.every((i) => i.ok);
  const publish = () => {
    update(p.id, (x) => ({ ...x, listing: { ...x.listing, status: 'Published', published: TODAY, events: [lev('published', myName), ...x.listing.events] }, events: [{ id: `PE-${Date.now() % 100000}`, at: `${TODAY}T11:40`, kind: 'published', by: myName, text: 'published the marketplace listing (simulated)' }, ...x.events] }));
    logM({ kind: 'published', text: `published ${p.id} (simulated)`, ref: p.id });
    setOpen(false); toast({ tone: 'success', title: `${p.id} marked as published (simulated)`, body: p.pricing.currency === 'USD' ? 'Listed in this demo’s public marketplace, where candidates can buy it with simulated checkout. Nothing was published to a real marketplace.' : `Only USD listings appear in this demo’s public marketplace (no exchange rate is invented), so this ${p.pricing.currency} listing stays in the Academy workspace. Nothing was published to a real marketplace.` });
    go({ page: 'mk', view: 'product', id: p.id });
  };
  return (
    <div>
      <PageHead back={{ label: p.id, onClick: () => go({ page: 'mk', view: 'product', id: p.id }) }} title="Publish listing" meta={<LBadge s={L.status} />} description="Check the details candidates will see, then publish. Publishing is simulated in this prototype." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Product information"><div className="flex flex-col gap-4 sm:flex-row"><Cover id={L.images[0] ?? p.image} className="h-24 w-full shrink-0 sm:w-36" /><DL rows={[['Product', p.name], ['Product ID', p.id], ['Type', p.type === 'bundle' ? `Bundle · ${p.exams.length} examinations` : p.type === 'practice' ? 'Practice package' : 'Single mock examination'], ['Examination', p.exams.map((r) => `${r.examId} v${r.v}`).join(', ')]]} /></div></Panel>
          <Panel title="Listing details"><DL rows={[['Listing title', L.title], ['Marketplace category', taxName(L.category)], ['Language', L.lang], ['Images', `${L.images.length}`], ['Keywords', L.keywords.join(', ')], ['Listing version', `v${L.version}`]]} /></Panel>
          <Panel title="Academy identity"><DL rows={[['Academy', org.name], ['Verification', <VBadge s={org.vstatus} />], ['Public profile', 'Milestone 7 organization profile'], ['Support email', org.supportEmail || '—']]} /></Panel>
        </div>
        <aside className="space-y-4">
          <Panel title="Current price"><p className="text-display font-semibold tabular">{fmtM(lp.now, p.pricing.currency)}</p>{lp.was != null && <p className="text-[13px] text-ink-3 line-through">{money(lp.was, p.pricing.currency)}</p>}<p className="mt-1 text-[12px] text-ink-3">{p.pricing.currency} · {p.pricing.tax === 'inclusive' ? 'tax included' : 'plus tax at checkout'}</p></Panel>
          <Panel title="Before you publish"><ul className="space-y-2">{items.map((i) => <li key={i.label} className="flex gap-2 text-[13px]"><Icon name={i.ok ? 'check-circle' : 'x-circle'} size={16} className={cx('mt-0.5 shrink-0', i.ok ? 'text-success' : 'text-error')} /><span><span className="font-medium">{i.label}</span><span className="block text-[12px] text-ink-3">{i.msg}</span></span></li>)}</ul>
            <div className="mt-4"><GuardBtn reason={ready ? null : 'Complete every item above before publishing.'} leftIcon="badge-check" onClick={() => setOpen(true)} className="w-full">Publish listing</GuardBtn></div></Panel>
        </aside>
      </div>
      <Modal open={open && ready} onClose={() => setOpen(false)} title={`Publish ${p.id}?`} icon="badge-check" tone="brand"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!ack} onClick={publish}>Publish</Button></>}>
        <ul className="list-disc space-y-1 ps-5 text-[14px] text-ink-2"><li>“{L.title}” will be listed at {fmtM(lp.now, p.pricing.currency)} in {taxName(L.category)}.</li><li>Candidates buy {p.exams.map((r) => `${r.examId} v${r.v}`).join(' + ')} — later examination versions don’t replace it.</li><li>The published listing version (v{L.version}) is kept in history.</li></ul>
        <div className="mt-4"><Checkbox checked={ack} onChange={setAck} label="I confirm the listing is accurate and makes no guaranteed-pass or official-content claims." /></div>
        <p className="mt-3 text-[12px] text-ink-3">Simulated — nothing is published and checkout isn’t enabled.</p>
      </Modal>
    </div>
  );
}
