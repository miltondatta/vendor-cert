/* VCS · M9 · Examination dashboard (1), all examinations (2), examination details (3), exam templates and the evaluation settings library. */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Menu, Modal, Pagination, SearchField, Skeleton, Tooltip, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, SERIES } from '@/features/admin/core/charts';
import { KpiTile, SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { OrgSwitcherV, PageHead, Panel, SampleTag, VLoadError, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { taxName } from '@/data/domain/vendorIdentity';
import { qtype } from '@/data/domain/vendorQuestions';
import { TODAY, EVAL_METHODS, EXAM_TYPES, ecur, elive, evalMethod, examType, newConfig, pname, certificationOf, type Config, type EStatus, type Exam, type ExamType } from '@/data/domain/vendorExaminations';
import { EBadge, EVer, ETypeTag, EmTabs, EM_TABS, Disclaimer, GuardBtn, PROTO_E, blocking, fmtD, fmtMin, taxLine, totals, useEm, validate, verOf, vtext } from '@/features/vendor/examinations/kit';
import { CertCell, CertificationSummary, mockFormatOf } from '@/features/vendor/examinations/certMeta';
import { examProductId, invitePath, inviteUrl } from '@/services/examAccess';
import { sectionTotals } from '@/services/examCreation';

export const fsel = cx('h-10 max-w-full min-w-0 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing);
export function FSel({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all: string }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={fsel}><option value="">{all}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}
const uniq = <T,>(xs: T[]) => [...new Set(xs)];
export const ACT_ICON: Record<string, { icon: IconName; tone: 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral' }> = { created: { icon: 'plus', tone: 'brand' }, questions: { icon: 'list', tone: 'info' }, evaluation: { icon: 'sliders', tone: 'neutral' }, submitted: { icon: 'eye', tone: 'info' }, approved: { icon: 'check-circle', tone: 'success' }, published: { icon: 'badge-check', tone: 'brand' }, version: { icon: 'layers', tone: 'neutral' }, changes: { icon: 'refresh', tone: 'warning' }, rejected: { icon: 'x-circle', tone: 'error' }, archived: { icon: 'inbox', tone: 'neutral' } };

/** Adds a new draft examination with the given Config and opens it in the wizard (custom wizard start, templates, standard certification). */
export function useInsertExam() {
  const { setExams, allExams, meId, org, go, toast, logE } = useEm();
  return (c: Config, opts: { step?: string; summary?: string; note?: string; /** Replaces the whole message. */ message?: string } = {}) => {
    const prefix = org.id === 'ORG-2003' ? 'EX-AT-' : 'EX-NW-';
    const n = Math.max(...allExams.filter((x) => x.id.startsWith(prefix)).map((x) => Number(x.id.slice(-2)) || 0), 0) + 1;
    const id = `${prefix}${String(n).padStart(2, '0')}`;
    const e: Exam = { id, orgId: org.id, status: 'Draft', authorId: meId, created: TODAY, updated: TODAY, versions: [{ v: 1, status: 'Draft', authorId: meId, created: TODAY, summary: opts.summary ?? 'Initial version', cfg: c }], review: [], products: [] };
    setExams((xs) => [e, ...xs]);
    logE({ kind: 'created', text: `created ${id} ${c.basic.name || 'Untitled examination'}`, ref: id });
    toast({ tone: 'success', title: `Draft ${id} created`, body: opts.message ? opts.message : opts.note ? `${opts.note} ${PROTO_E}` : PROTO_E });
    go({ page: 'em', view: 'edit', id, filter: { step: opts.step ?? 'basic' } });
    return id;
  };
}
/** New Custom Certification draft (manual wizard start, templates). */
export function useCreateExam() {
  const { org } = useEm();
  const insert = useInsertExam();
  return (type: ExamType, name = '', extra: Partial<ReturnType<typeof newConfig>['basic']> = {}) => {
    insert(newConfig(type, { name, industry: org.industry ?? 'it', category: org.category ?? '', ...extra }));
  };
}

/* ======================= 1 · Examination dashboard ======================= */
const TREND = {
  daily: { labels: ['12 Dec', '13 Dec', '14 Dec', '15 Dec', '16 Dec', '17 Dec', '18 Dec'], created: [0, 1, 0, 1, 1, 1, 0], published: [0, 0, 0, 0, 0, 0, 0] },
  weekly: { labels: ['W45', 'W46', 'W47', 'W48', 'W49', 'W50', 'W51'], created: [1, 2, 2, 1, 2, 3, 1], published: [0, 1, 0, 1, 1, 0, 0] },
  monthly: { labels: ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], created: [1, 0, 1, 1, 1, 4, 5], published: [0, 0, 0, 1, 1, 1, 0] },
};
export function ExamDashboard() {
  const { exams, eact, can, go, org, dataMode, toast } = useEm();
  const create = useCreateExam();
  const loading = useLoading('em-home');
  const [range, setRange] = useState('90');
  const [trend, setTrend] = useState<keyof typeof TREND>('monthly');
  const [dist, setDist] = useState<'industry' | 'category' | 'domain' | 'difficulty'>('category');
  const cnt = (s: EStatus[]) => exams.filter((x) => s.includes(x.status)).length;
  const qUsed = new Set(exams.filter((x) => x.status !== 'Archived').flatMap((x) => ecur(x).cfg.items.map((i) => i.qid))).size;
  const products = exams.reduce((a, x) => a + (x.status !== 'Archived' ? x.products.length : 0), 0);
  const empty = dataMode === 'empty' || !exams.length;
  if (dataMode === 'error') return <><PageHead title="Examination Management" /><VLoadError what="examinations" onRetry={() => toast({ tone: 'info', title: 'Retrying…', body: 'Switch Data back to Sample data to recover.' })} /></>;
  const distKey = (x: Exam) => { const b = ecur(x).cfg.basic; return dist === 'industry' ? taxName(b.industry || null) : dist === 'category' ? taxName(b.category || null) : dist === 'domain' ? (b.domain ? taxName(b.domain) : 'No domain') : b.difficulty; };
  const distItems = uniq(exams.map(distKey)).map((k) => ({ k, v: exams.filter((x) => distKey(x) === k).length })).sort((a, b) => b.v - a.v);
  const statusItems: EStatus[] = ['Draft', 'In Review', 'Approved', 'Published', 'Scheduled', 'Archived'];
  const T = TREND[trend];
  return (
    <div>
      <PageHead title="Examination Management" description={<>Design, configure, validate and publish mock certification examinations for <b>{org.name.replace(/\.$/, '')}</b>. Today is {fmtD(TODAY)}.</>}
        meta={<SampleTag />}
        actions={<><select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value)} className={fsel}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select>
          <GuardBtn reason={can.create ? null : 'Your role doesn’t include “Create exams”.'} leftIcon="plus" onClick={() => go({ page: 'em', view: 'new' })}>Create examination</GuardBtn></>} />
      <div className="mb-4 lg:hidden"><OrgSwitcherV compact /></div>
      <EmTabs tabs={EM_TABS} value="home" />
      {empty && !loading ? (
        <Panel><EmptyState icon="clipboard" title="No examinations yet" body={`${org.name} hasn’t created any examinations. Build one from approved questions in your question banks.`} action={can.create ? <div className="flex flex-wrap justify-center gap-2"><Button leftIcon="plus" onClick={() => go({ page: 'em', view: 'new' })}>Create examination</Button><Button variant="outline" onClick={() => go({ page: 'em', view: 'templates' })}>Start from a template</Button></div> : undefined} /></Panel>
      ) : (<>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile loading={loading} label="Total examinations" value={exams.length} icon="clipboard" onClick={() => go({ page: 'em', view: 'list' })} />
          <KpiTile loading={loading} label="Published" value={cnt(['Published'])} icon="badge-check" tone="success" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Published' } })} />
          <KpiTile loading={loading} label="Drafts" value={cnt(['Draft', 'Changes Requested'])} icon="edit" tone="neutral" hint="Includes changes requested" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Draft' } })} />
          <KpiTile loading={loading} label="Pending review" value={cnt(['In Review'])} icon="eye" tone="info" onClick={() => go({ page: 'em', view: 'review-queue' })} />
          <KpiTile loading={loading} label="Scheduled" value={cnt(['Scheduled'])} icon="calendar" tone="info" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Scheduled' } })} />
          <KpiTile loading={loading} label="Archived" value={cnt(['Archived'])} icon="inbox" tone="neutral" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Archived' } })} />
          <KpiTile loading={loading} label="Total questions used" value={qUsed} icon="book" hint="Distinct questions across live and draft exams" />
          <KpiTile loading={loading} label="Active exam products" value={products} icon="store" tone="warning" hint="Sample · products are configured in Milestone 10" />
        </div>
        <div className="mt-5 grid gap-4 xl:grid-cols-2">
          <ChartCard title="Examination creation trend" subtitle="Examinations created and first published · illustrative sample series"
            controls={<div role="group" aria-label="Trend period" className="flex rounded-control border border-line p-0.5">{(['daily', 'weekly', 'monthly'] as const).map((p) => <button key={p} aria-pressed={trend === p} onClick={() => setTrend(p)} className={cx('rounded px-2.5 py-1 text-[12px] font-medium capitalize cursor-pointer', focusRing, trend === p ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{p}</button>)}</div>}
            legend={[{ name: 'Created', color: SERIES[0] }, { name: 'Published', color: SERIES[1] }]} table={{ head: ['Period', 'Created', 'Published'], rows: T.labels.map((l, i) => [l, T.created[i], T.published[i]]) }}>
            {loading ? <Skeleton className="h-40 w-full" /> : <GroupedBars labels={T.labels} series={[{ name: 'Created', color: SERIES[0], values: T.created }, { name: 'Published', color: SERIES[1], values: T.published }]} />}
          </ChartCard>
          <ChartCard title="Examination distribution" subtitle={`By ${dist === 'domain' ? 'certification domain' : dist}`}
            controls={<select aria-label="Distribution by" value={dist} onChange={(e) => setDist(e.target.value as typeof dist)} className={cx(fsel, 'h-8 text-[13px]')}><option value="industry">Industry</option><option value="category">Category</option><option value="domain">Certification domain</option><option value="difficulty">Difficulty</option></select>}
            table={{ head: ['Group', 'Examinations'], rows: distItems.map((d) => [d.k, d.v]) }}>
            {loading ? <Skeleton className="h-40 w-full" /> : <HBarList items={distItems} />}
          </ChartCard>
          <ChartCard title="Examination status" table={{ head: ['Status', 'Examinations'], rows: statusItems.map((s) => [s, cnt([s])]) }}>
            {loading ? <Skeleton className="h-40 w-full" /> : <HBarList items={statusItems.map((s) => ({ k: s, v: cnt([s]), icon: <EBadge s={s} /> })).map((x) => ({ ...x, k: x.k }))} color={SERIES[1]} />}
          </ChartCard>
          <ChartCard title="Examination type" table={{ head: ['Type', 'Examinations'], rows: EXAM_TYPES.map((t) => [t.label, exams.filter((x) => ecur(x).cfg.basic.type === t.id).length]) }}>
            {loading ? <Skeleton className="h-40 w-full" /> : <HBarList items={EXAM_TYPES.map((t) => ({ k: t.label, v: exams.filter((x) => ecur(x).cfg.basic.type === t.id).length }))} color={SERIES[3]} />}
          </ChartCard>
        </div>
        <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Panel title="Recent activity" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'em', view: 'review-history' })}>Review history</Button>}>
            {loading ? <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              : <Timeline items={eact.filter((a) => a.orgId === org.id).slice(0, 7).map((a) => ({ id: a.id, at: a.at, actor: a.who, text: a.ref ? <button className={cx('text-start hover:underline cursor-pointer', focusRing)} onClick={() => go({ page: 'em', view: 'exam', id: a.ref })}>{a.text}</button> : a.text, icon: ACT_ICON[a.kind].icon, tone: ACT_ICON[a.kind].tone }))} />}
          </Panel>
          <Panel title="Quick actions">
            <div className="grid gap-2">
              {([['plus', 'Create examination', 'Seven-step wizard', () => go({ page: 'em', view: 'new' }), !can.create], ['list', 'Browse examinations', `${exams.length} in ${org.name}`, () => go({ page: 'em', view: 'list' }), false], ['inbox', 'Open review queue', `${cnt(['In Review'])} waiting`, () => go({ page: 'em', view: 'review-queue' }), false], ['layers', 'Manage exam templates', 'Five starting points', () => go({ page: 'em', view: 'templates' }), false], ['sliders', 'Evaluation settings', 'Eight scoring methods', () => go({ page: 'em', view: 'eval-settings' }), false]] as [IconName, string, string, () => void, boolean][]).map(([icon, l, h, f, dis]) => (
                <button key={l} disabled={dis} onClick={f} className={cx('flex items-center gap-3 rounded-control border border-line px-3 py-2.5 text-start hover:border-brand-200 hover:bg-brand-50/40 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer', focusRing)}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={icon} size={17} /></span><span className="min-w-0"><span className="block text-[14px] font-medium">{l}</span><span className="block text-[12px] text-ink-3">{dis ? 'Needs “Create exams”' : h}</span></span></button>))}
            </div>
          </Panel>
        </div>
      </>)}
    </div>
  );
}

/* ======================= 2 · All examinations ======================= */
type K = 'id' | 'name' | 'type' | 'q' | 'dur' | 'status' | 'updated';
const COLS = [['cert', 'Certification'], ['format', 'Mock format'], ['industry', 'Industry'], ['category', 'Category'], ['domain', 'Certification domain'], ['type', 'Exam type'], ['questions', 'Questions'], ['duration', 'Duration'], ['version', 'Version'], ['updated', 'Updated']] as const;
export function ExamList() {
  const { exams, route, go, can, dataMode, toast, setStatus, questions, logE, org, setExams, allExams, meId } = useEm();
  const f = route.filter ?? {};
  const dup = (e: Exam) => {
    const prefix = e.id.slice(0, 6); const id = `${prefix}${String(Math.max(...allExams.filter((x) => x.id.startsWith(prefix)).map((x) => Number(x.id.slice(-2)) || 0)) + 1).padStart(2, '0')}`;
    const src = ecur(e).cfg; const c = { ...src, basic: { ...src.basic, name: `${src.basic.name} (copy)`, code: src.basic.code ? `${src.basic.code}-COPY` : '' }, previewed: false };
    setExams((xs) => [{ id, orgId: e.orgId, status: 'Draft', authorId: meId, created: TODAY, updated: TODAY, versions: [{ v: 1, status: 'Draft', authorId: meId, created: TODAY, summary: `Duplicated from ${e.id} v${ecur(e).v}`, cfg: c }], review: [], products: [] }, ...xs]);
    logE({ kind: 'created', text: `duplicated ${e.id} as ${id}`, ref: id });
    toast({ tone: 'success', title: `Duplicated as ${id}`, body: `The new draft copies the configuration and pinned question versions. ${e.id} is unchanged. ${PROTO_E}` });
  };
  const loading = useLoading('em-list');
  const [q, setQ] = useState(f.q ?? '');
  const [fl, setFl] = useState({ industry: f.industry ?? '', category: f.category ?? '', domain: f.domain ?? '', type: f.type ?? '', difficulty: f.difficulty ?? '', status: f.status ?? '', published: f.published ?? '', creation: f.creation ?? '' });
  const [sort, setSort] = useState<Sort<K>>({ k: 'updated', d: -1 });
  const [page, setPage] = useState(1); const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>(route.select ?? []);
  const [hidden, setHidden] = useState<string[]>([]);
  const [dialog, setDialog] = useState(route.dialog ?? '');
  const C = (e: Exam) => ecur(e).cfg;
  const rows = useMemo(() => exams.filter((e) => { const b = C(e).basic; const st = fl.status === 'Draft' ? ['Draft', 'Changes Requested'].includes(e.status) : !fl.status || e.status === fl.status;
    const pub = elive(e)?.published; const pubOk = !fl.published || (fl.published === 'none' ? !pub : !!pub && (fl.published === '90' ? pub >= '2026-09-19' : pub >= '2026-01-01'));
    const cm = certificationOf(C(e)); return (!q || `${e.id} ${b.name} ${b.code} ${cm.officialBlueprintSnapshot?.certificationName ?? ''}`.toLowerCase().includes(q.toLowerCase())) && (!fl.creation || cm.creationMode === fl.creation) && (!fl.industry || b.industry === fl.industry) && (!fl.category || b.category === fl.category) && (!fl.domain || b.domain === fl.domain) && (!fl.type || b.type === fl.type) && (!fl.difficulty || b.difficulty === fl.difficulty) && st && pubOk; })
    .sort(cmp<Exam>((e) => ({ id: e.id, name: C(e).basic.name, type: C(e).basic.type, q: totals(C(e)).questions, dur: C(e).rules.duration, status: e.status, updated: e.updated }[sort.k]), sort.d)), [exams, q, fl, sort]);
  const shown = rows.slice((page - 1) * size, page * size);
  const selected = exams.filter((e) => sel.includes(e.id));
  const opt = (xs: string[]) => uniq(xs.filter(Boolean)).map((v) => ({ value: v, label: taxName(v) }));
  const setF = (k: keyof typeof fl, v: string) => { setFl((x) => ({ ...x, [k]: v })); setPage(1); };
  const anyF = q || Object.values(fl).some(Boolean);
  const vis = (c: string) => !hidden.includes(c);
  const submittable = selected.filter((e) => ['Draft', 'Changes Requested'].includes(e.status) && !blocking(validate(C(e), questions, e.orgId)).length);
  const archivable = selected.filter((e) => e.status !== 'Archived' && e.status !== 'In Review');
  if (dataMode === 'error') return <><PageHead title="All examinations" /><VLoadError what="examinations" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  return (
    <div>
      <PageHead title="All examinations" description={`Every examination in ${org.name}, with its current version and status.`}
        actions={<><Button variant="outline" leftIcon="download" onClick={() => setDialog('export')}>Export list</Button><GuardBtn reason={can.create ? null : 'Your role doesn’t include “Create exams”.'} leftIcon="plus" onClick={() => go({ page: 'em', view: 'new' })}>Create examination</GuardBtn></>} />
      <EmTabs tabs={EM_TABS.map((t) => (t.value === 'list' ? { ...t, count: exams.length } : t))} value="list" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by exam name, code or ID" className="w-full sm:w-72" />
        <FSel label="Creation" value={fl.creation} onChange={(v) => setF('creation', v)} all="Standard & Custom" options={[{ value: 'standard', label: 'Standard Certification' }, { value: 'custom', label: 'Custom Certification' }]} />
        <FSel label="Industry" value={fl.industry} onChange={(v) => { setF('industry', v); setF('category', ''); }} all="All industries" options={opt(exams.map((e) => C(e).basic.industry))} />
        <FSel label="Category" value={fl.category} onChange={(v) => setF('category', v)} all="All categories" options={opt(exams.filter((e) => !fl.industry || C(e).basic.industry === fl.industry).map((e) => C(e).basic.category))} />
        <FSel label="Certification domain" value={fl.domain} onChange={(v) => setF('domain', v)} all="All domains" options={opt(exams.map((e) => C(e).basic.domain))} />
        <FSel label="Exam type" value={fl.type} onChange={(v) => setF('type', v)} all="All types" options={EXAM_TYPES.map((t) => ({ value: t.id, label: t.label }))} />
        <FSel label="Difficulty" value={fl.difficulty} onChange={(v) => setF('difficulty', v)} all="Any difficulty" options={['Easy', 'Medium', 'Hard', 'Mixed'].map((d) => ({ value: d, label: d }))} />
        <FSel label="Status" value={fl.status} onChange={(v) => setF('status', v)} all="All statuses" options={(['Draft', 'In Review', 'Changes Requested', 'Approved', 'Published', 'Scheduled', 'Rejected', 'Archived'] as EStatus[]).map((s) => ({ value: s, label: s === 'Draft' ? 'Draft (incl. changes requested)' : s }))} />
        <FSel label="Published date" value={fl.published} onChange={(v) => setF('published', v)} all="Any published date" options={[{ value: '90', label: 'Published in last 90 days' }, { value: 'year', label: 'Published in 2026' }, { value: 'none', label: 'Never published' }]} />
        <Menu width="w-56" trigger={({ toggle, open }) => <Button variant="outline" leftIcon="sliders" onClick={toggle} aria-expanded={open}>Columns</Button>}
          items={COLS.map(([c, l]) => ({ label: l, checked: vis(c), onSelect: () => setHidden((h) => (h.includes(c) ? h.filter((x) => x !== c) : [...h, c])) }))} />
        {anyF && <Button variant="ghost" onClick={() => { setQ(''); setFl({ industry: '', category: '', domain: '', type: '', difficulty: '', status: '', published: '', creation: '' }); }}>Clear filters</Button>}
      </div>
      {sel.length > 0 && (
        <div role="region" aria-label="Bulk actions" className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-brand-200 bg-brand-50 px-3 py-2 text-[14px]">
          <b>{sel.length} selected</b>
          <Button size="sm" variant="outline" leftIcon="eye" disabled={!can.edit} onClick={() => setDialog('submit')}>Submit drafts for review</Button>
          <Button size="sm" variant="outline" leftIcon="download" onClick={() => setDialog('export')}>Export summaries</Button>
          <Button size="sm" variant="outline" leftIcon="inbox" disabled={!can.archive} onClick={() => setDialog('archive')}>Archive</Button>
          <Button size="sm" variant="ghost" onClick={() => setSel([])}>Clear</Button>
          <span className="w-full text-[12px] text-ink-2 md:ms-auto md:w-auto">Bulk actions never change the content of a published version.</span>
        </div>)}
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={8} cols={7} /> : !rows.length ? (exams.length ? <NoResults q={q} filtered={!!anyF} onClear={() => { setQ(''); setFl({ industry: '', category: '', domain: '', type: '', difficulty: '', status: '', published: '', creation: '' }); }} /> : <EmptyState icon="clipboard" title="No examinations yet" body="Create your first examination from approved questions." action={can.create ? <Button leftIcon="plus" onClick={() => go({ page: 'em', view: 'new' })}>Create examination</Button> : undefined} />) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1320px] text-start text-[14px]">
              <thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr>
                <th className="w-10 px-3 py-2.5"><Checkbox checked={shown.length > 0 && shown.every((e) => sel.includes(e.id))} indeterminate={shown.some((e) => sel.includes(e.id)) && !shown.every((e) => sel.includes(e.id))} onChange={(v) => setSel(v ? uniq([...sel, ...shown.map((e) => e.id)]) : sel.filter((x) => !shown.some((e) => e.id === x)))} label={<span className="sr-only">Select all on page</span>} /></th>
                <SortTh k="id" label="Exam ID" sort={sort} setSort={setSort} /><SortTh k="name" label="Examination name" sort={sort} setSort={setSort} />
                {vis('cert') && <SortTh label="Certification" sort={sort} setSort={setSort} />}{vis('format') && <SortTh label="Mock format" sort={sort} setSort={setSort} />}
                {vis('industry') && <SortTh label="Industry" sort={sort} setSort={setSort} />}{vis('category') && <SortTh label="Category" sort={sort} setSort={setSort} />}{vis('domain') && <SortTh label="Domain" sort={sort} setSort={setSort} />}
                {vis('type') && <SortTh k="type" label="Type" sort={sort} setSort={setSort} />}{vis('questions') && <SortTh k="q" label="Questions" sort={sort} setSort={setSort} className="text-end" />}{vis('duration') && <SortTh k="dur" label="Duration" sort={sort} setSort={setSort} />}
                {vis('version') && <SortTh label="Version" sort={sort} setSort={setSort} />}<SortTh k="status" label="Status" sort={sort} setSort={setSort} />{vis('updated') && <SortTh k="updated" label="Updated" sort={sort} setSort={setSort} />}
                <th className="sticky end-0 bg-surface-2 px-3 py-2.5 text-end">Actions</th></tr></thead>
              <tbody>{shown.map((e) => { const c = C(e); const t = totals(c); return (
                <tr key={e.id} className={cx('border-t border-line hover:bg-surface-2/60', sel.includes(e.id) && 'bg-brand-50/50')}>
                  <td className="px-3 py-3"><Checkbox checked={sel.includes(e.id)} onChange={(v) => setSel((s) => (v ? [...s, e.id] : s.filter((x) => x !== e.id)))} label={<span className="sr-only">Select {c.basic.name}</span>} /></td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[12px] text-ink-3">{e.id}</td>
                  <td className="max-w-[300px] px-3 py-3"><button onClick={() => go({ page: 'em', view: 'exam', id: e.id })} className={cx('text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.basic.name || 'Untitled examination'}</button><span className="block font-mono text-[11px] text-ink-3">{c.basic.code || 'No code'}</span></td>
                  {vis('cert') && <td className="px-3 py-3"><CertCell c={c} /></td>}
                  {vis('format') && <td className="px-3 py-3 text-[13px] text-ink-2">{mockFormatOf(c) ?? <span className="text-ink-3">—</span>}</td>}
                  {vis('industry') && <td className="px-3 py-3 text-[13px] text-ink-2">{taxName(c.basic.industry || null)}</td>}
                  {vis('category') && <td className="px-3 py-3 text-[13px] text-ink-2">{taxName(c.basic.category || null)}</td>}
                  {vis('domain') && <td className="px-3 py-3 text-[13px] text-ink-2">{c.basic.domain ? taxName(c.basic.domain) : <span className="text-ink-3">—</span>}</td>}
                  {vis('type') && <td className="px-3 py-3"><ETypeTag t={c.basic.type} /></td>}
                  {vis('questions') && <td className="px-3 py-3 text-end tabular">{t.questions}{t.random && <span className="block text-[11px] text-ink-3">drawn</span>}</td>}
                  {vis('duration') && <td className="whitespace-nowrap px-3 py-3 tabular">{c.rules.duration ? fmtMin(c.rules.duration) : '—'}</td>}
                  {vis('version') && <td className="px-3 py-3"><EVer e={e} /></td>}
                  <td className="px-3 py-3"><EBadge s={e.status} /></td>
                  {vis('updated') && <td className="whitespace-nowrap px-3 py-3 text-[13px] text-ink-2">{fmtD(e.updated)}</td>}
                  <td className="sticky end-0 bg-surface px-3 py-3 text-end"><div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => go({ page: 'em', view: 'exam', id: e.id })}>View</Button>
                    <Menu trigger={({ toggle }) => <button aria-label={`More actions for ${e.id}`} onClick={toggle} className={cx('rounded p-1.5 text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={16} /></button>}
                      items={[{ label: ['Published', 'Scheduled', 'Approved', 'Rejected'].includes(e.status) ? 'Create new version' : 'Edit', icon: 'edit', disabled: !can.edit || e.status === 'Archived' || e.status === 'In Review', onSelect: () => go(['Published', 'Scheduled', 'Approved', 'Rejected'].includes(e.status) ? { page: 'em', view: 'new-version', id: e.id } : { page: 'em', view: 'edit', id: e.id, filter: { step: 'basic' } }) },
                        { label: 'Duplicate as new draft', icon: 'copy', disabled: !can.create, onSelect: () => dup(e) },
                        { label: 'Preview', icon: 'eye', onSelect: () => go({ page: 'em', view: 'preview', id: e.id }) },
                        { label: 'Version history', icon: 'clock', onSelect: () => go({ page: 'em', view: 'versions', id: e.id }) }]} />
                  </div></td>
                </tr>); })}</tbody>
            </table>
          </div>)}
        {!loading && rows.length > 0 && <div className="border-t border-line px-4 py-3"><Pagination page={page} pageCount={Math.ceil(rows.length / size)} onPage={setPage} total={rows.length} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>}
      </div>
      <Modal open={dialog === 'export'} onClose={() => setDialog('')} title="Export examination summaries" icon="download" description="A visual-only export: no file is generated in this prototype."
        footer={<><Button variant="outline" onClick={() => setDialog('')}>Cancel</Button><Button onClick={() => { setDialog(''); toast({ tone: 'info', title: 'Export prepared (simulated)', body: `${sel.length || rows.length} examination summaries. No file was generated.` }); }}>Export CSV</Button></>}>
        <DL cols={1} rows={[['Examinations', `${sel.length ? `${sel.length} selected` : `${rows.length} in the current view`}`], ['Includes', 'ID, name, taxonomy, type, question count, duration, version, status, dates'], ['Excludes', 'Question content and answers — export those from Question Management']]} />
      </Modal>
      <ConfirmDialog open={dialog === 'submit'} onClose={() => setDialog('')} title={`Submit ${submittable.length} of ${sel.length} for review`} icon="eye" tone="info" body={null} confirmLabel="Submit for review"
        consequences={[`${submittable.length} draft${submittable.length === 1 ? '' : 's'} with no blocking validation errors will move to In Review.`, ...selected.filter((e) => !submittable.includes(e)).map((e) => `${e.id} skipped — ${['Draft', 'Changes Requested'].includes(e.status) ? `${blocking(validate(C(e), questions, e.orgId)).length} blocking validation errors` : `status is ${e.status}`}.`)]}
        onConfirm={() => { submittable.forEach((e) => setStatus(e.id, 'In Review', { kind: e.status === 'Changes Requested' ? 'Resubmitted' : 'Submitted' })); setDialog(''); setSel([]); toast({ tone: 'success', title: `${submittable.length} submitted for review (simulated)`, body: PROTO_E }); }} />
      <ConfirmDialog open={dialog === 'archive'} onClose={() => setDialog('')} title={`Archive ${archivable.length} examination${archivable.length === 1 ? '' : 's'}`} icon="inbox" tone="warning" body={null} confirmLabel="Archive" destructive reason="required" reasonLabel="Reason for archiving"
        consequences={[`Archived examinations stop being available for new enrollments. Their versions and question snapshots are kept unchanged.`, ...selected.filter((e) => ['Published', 'Scheduled'].includes(e.status)).map((e) => `${e.id} is ${e.status.toLowerCase()} and linked to ${e.products.length} product${e.products.length === 1 ? '' : 's'} — candidates who already have access keep their records.`), ...selected.filter((e) => !archivable.includes(e)).map((e) => `${e.id} skipped — ${e.status}.`)]}
        onConfirm={(why) => { archivable.forEach((e) => setStatus(e.id, 'Archived', { kind: 'Note', note: `Archived: ${why}` })); setDialog(''); setSel([]); toast({ tone: 'success', title: `${archivable.length} archived (simulated)`, body: PROTO_E }); }} />
    </div>
  );
}

/* How candidates reach a published examination: the invitation link (invitation-based access), Explore Exams (all eligible
   candidates) or a marketplace product (purchase required). */
function CandidateAccess({ examId, mode }: { examId: string; mode: 'all' | 'restricted' | 'purchase' | 'invite' }) {
  const { toast, go } = useEm();
  const copy = (text: string) => { try { void navigator.clipboard?.writeText(text); } catch { /* ignore */ } toast({ tone: 'success', title: 'Invitation link copied', body: 'Share it with the candidates you want to invite.' }); };
  if (mode === 'invite') { const url = inviteUrl(examId); return (
    <Alert tone="success" title="Invitation link">
      <span className="block">Share this link with candidates; it opens the examination in the Candidate workspace, where they get free access. The exam is also listed in Explore Exams.</span>
      <span className="mt-2 flex flex-wrap items-center gap-2"><input readOnly aria-label="Invitation link" value={url} onFocus={(x) => x.currentTarget.select()} className={cx('h-9 min-w-0 flex-1 rounded-control border border-line bg-surface px-2 font-mono text-[12px] text-ink', focusRing)} />
        <Button size="sm" leftIcon="link" onClick={() => copy(url)}>Copy link</Button><Button size="sm" variant="outline" onClick={() => window.open(invitePath(examId), '_blank', 'noopener')}>Open as candidate</Button></span>
    </Alert>); }
  if (mode === 'all') return <Alert tone="success" title="Available to candidates">Listed for free in the Candidate workspace under Explore Exams. <button type="button" className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)} onClick={() => window.open(`/candidate/explore/${examProductId(examId)}`, '_blank', 'noopener')}>Open the candidate page</button></Alert>;
  if (mode === 'purchase') return <Alert tone="info" title="Purchase required" action={<Button size="sm" variant="outline" onClick={() => go({ page: 'mk', view: 'list' })}>Products & Marketplace</Button>}>Candidates get access by buying a marketplace product that includes this examination. Create a product in Products & Marketplace and publish its listing; it appears to candidates once Platform Admin approves it.</Alert>;
  return <Alert tone="info" title="Restricted access">Only candidates on the allow list can take this examination. Allow lists aren’t managed in this prototype.</Alert>;
}

/* ======================= 3 · Examination details ======================= */
const DTABS = [['overview', 'Overview', 'dashboard'], ['structure', 'Exam structure', 'layers'], ['pool', 'Question pool', 'book'], ['evaluation', 'Evaluation', 'sliders'], ['availability', 'Availability', 'calendar'], ['review', 'Review history', 'eye'], ['versions', 'Version history', 'clock'], ['usage', 'Usage & performance', 'chart']] as const;
export function ExamDetails({ id }: { id?: string }) {
  const { examById, go, route, can, questions, org, editBlock, reviewBlock } = useEm();
  const e = examById(id);
  const [tab, setTab] = useState(route.filter?.tab ?? 'overview');
  const loading = useLoading(`ex-${id}`);
  if (!e || e.orgId !== org.id) return <><PageHead title="Examination not found" back={{ label: 'All examinations', onClick: () => go({ page: 'em', view: 'list' }) }} /><Panel><EmptyState icon="clipboard" title="This examination isn’t in this organization" body="It may belong to another organization you’re a member of, or the link is out of date." /></Panel></>;
  const v = ecur(e); const c = v.cfg; const t = totals(c); const live = elive(e);
  const ch = validate(c, questions, e.orgId);
  const editable = !editBlock(e);
  const outdated = c.items.filter((i) => { const q = questions.find((x) => x.id === i.qid); const lv = q && [...q.versions].reverse().find((x) => x.status === 'Published' || x.status === 'Approved'); return lv && lv.v > i.v; });
  return (
    <div>
      <PageHead back={{ label: 'All examinations', onClick: () => go({ page: 'em', view: 'list' }) }} title={c.basic.name || 'Untitled examination'}
        meta={<><EBadge s={e.status} /><span className="font-mono text-[12px] text-ink-3">{e.id} · v{v.v}</span></>}
        description={c.basic.short || 'No short description yet.'}
        actions={<>
          <Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'em', view: 'preview', id: e.id })}>Preview</Button>
          {editable ? <Button leftIcon="edit" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'basic' } })}>Continue editing</Button>
            : ['Published', 'Scheduled', 'Approved', 'Rejected'].includes(e.status) && can.create ? <Button variant="outline" leftIcon="layers" onClick={() => go({ page: 'em', view: 'new-version', id: e.id })}>Create new version</Button> : null}
          {e.status === 'In Review' && <GuardBtn reason={reviewBlock(e)} leftIcon="eye" onClick={() => go({ page: 'em', view: 'review-ws', id: e.id })}>Review</GuardBtn>}
          {e.status === 'Approved' && <GuardBtn reason={can.publish ? null : 'Your role doesn’t include “Publish exams”.'} leftIcon="badge-check" onClick={() => go({ page: 'em', view: 'publish', id: e.id })}>Publish…</GuardBtn>}
        </>} />
      <div className="mb-4 space-y-3">
        {live && live.v !== v.v && <Alert tone="info" title={`Version ${live.v} is live; version ${v.v} is ${v.status === 'Draft' ? 'an unpublished draft' : v.status === 'Approved' ? 'approved, not yet published' : v.status.toLowerCase()}`} action={<Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'compare', id: e.id, filter: { a: String(live.v), b: String(v.v) } })}>Compare</Button>}>Candidates keep taking v{live.v} — with its pinned question versions — until v{v.v} is reviewed and published.</Alert>}
        {e.status === 'Changes Requested' && <Alert tone="warning" title="Changes requested">{e.review.find((r) => r.kind === 'Changes requested')?.note}</Alert>}
        {e.status === 'Rejected' && <Alert tone="error" title="Rejected">{e.review.find((r) => r.kind === 'Rejected')?.note}</Alert>}
        {e.status === 'In Review' && e.assignment && <Alert tone="info" title={`Assigned to ${pname(e.assignment.reviewerId)} · ${e.assignment.priority} priority · due ${fmtD(e.assignment.due)}`}>{e.assignment.note ?? 'Locked while in review.'}</Alert>}
        {e.status === 'In Review' && !e.assignment && <Alert tone="warning" title="Assignment pending" action={can.publish ? <Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'review-queue', id: e.id, dialog: 'assign' })}>Assign reviewer</Button> : undefined}>No reviewer has been assigned yet.</Alert>}
        {e.status === 'Scheduled' && <Alert tone="info" title={`Scheduled — becomes available ${fmtDT(c.availability.start)}`}>{`Window ends ${c.availability.end ? fmtDT(c.availability.end) : 'never'} (${c.availability.tz}).`}</Alert>}
        {outdated.length > 0 && <Alert tone="warning" title={`Newer approved versions exist for ${outdated.length} question${outdated.length === 1 ? '' : 's'}`} action={<Button size="sm" variant="outline" onClick={() => go(editable ? { page: 'em', view: 'edit', id: e.id, filter: { step: 'snapshot' } } : { page: 'em', view: 'exam', id: e.id, filter: { tab: 'pool' } })}>Review versions</Button>}>This version keeps its pinned question versions. {editable ? 'Decide for each question whether this draft should use the newer version.' : 'Updating them needs a new examination version.'}</Alert>}
        {e.status === 'Archived' && <Alert tone="info" title="Archived">This examination is read-only. Its versions are kept for records.</Alert>}
        {(e.status === 'Published' || e.status === 'Scheduled') && live && <CandidateAccess examId={e.id} mode={live.cfg.eligibility.mode} />}
      </div>
      <div className="mb-4 overflow-x-auto"><div role="tablist" aria-label="Examination details" className="flex min-w-max gap-1 border-b border-line">{DTABS.map(([k, l, i]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-[14px] font-medium cursor-pointer', focusRing, tab === k ? 'border-brand text-brand-dark' : 'border-transparent text-ink-2 hover:text-ink')}><Icon name={i} size={15} />{l}</button>)}</div></div>
      {loading ? <Skeleton className="h-64 w-full" /> : <>
        {tab === 'overview' && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Panel title="Examination">
            <DL rows={[['Exam ID', <span className="font-mono">{e.id}</span>], ['Exam code', c.basic.code || '—'], ['Organization', org.name], ['Industry & category', taxLine(c)], ['Certification domain', c.basic.domain ? taxName(c.basic.domain) : '—'], ['Exam type', examType(c.basic.type).label], ['Language', c.basic.lang], ['Difficulty', c.basic.difficulty], ['Total questions', `${t.questions}${t.random ? ' (drawn per attempt)' : ''}`], ['Total marks', t.marks], ['Duration', c.rules.duration ? fmtMin(c.rules.duration) : 'Not set'], ['Passing score', `${c.evaluation.method === 'scaled' ? `${c.evaluation.scalePass} on ${c.evaluation.scaleMin}–${c.evaluation.scaleMax}` : `${c.evaluation.passPct}%`} · ${evalMethod(c.evaluation.method).label}`], ['Current version', `v${v.v} · ${v.status}`], ['Status', <EBadge s={e.status} />], ['Created by', pname(e.authorId)], ['Reviewer', pname(e.assignment?.reviewerId ?? v.reviewerId)], ['Created', fmtD(e.created)], ['Last updated', fmtD(e.updated)]]} />
            <h3 className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-ink-3">Description</h3><p className="mt-1 whitespace-pre-line text-[14px] text-ink-2">{c.basic.desc || 'No detailed description yet.'}</p>
            {c.basic.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{c.basic.tags.map((x) => <Badge key={x}>#{x}</Badge>)}</div>}
            <h3 className="mb-2 mt-5 text-[13px] font-semibold uppercase tracking-wide text-ink-3">Certification</h3><CertificationSummary c={c} />
          </Panel>
          <Panel title="Validation">
            <p className="mb-3 text-[13px] text-ink-2">{blocking(ch).length ? `${blocking(ch).length} blocking issue${blocking(ch).length === 1 ? '' : 's'}` : 'No blocking issues'} · {ch.filter((x) => x.level === 'warning').length} warnings</p>
            <ul className="space-y-1.5 text-[13px]">{ch.map((k) => <li key={k.id} className="flex items-start gap-2"><Icon name={k.level === 'error' ? 'x-circle' : k.level === 'warning' ? 'alert' : 'check-circle'} size={15} className={cx('mt-0.5 shrink-0', k.level === 'error' ? 'text-error' : k.level === 'warning' ? 'text-warning-700' : 'text-success')} />{k.label}</li>)}</ul>
            {editable && <Button className="mt-4 w-full" variant="outline" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'validate' } })}>Open validation checklist</Button>}
          </Panel>
        </div>}
        {tab === 'structure' && <Panel title={`${c.sections.length} section${c.sections.length === 1 ? '' : 's'} · ${fmtMin(c.rules.duration)}`}><StructureTable e={e} /></Panel>}
        {tab === 'pool' && <Panel title={t.random ? 'Randomized pool' : `Selected questions (${c.items.length})`} pad={false}><SnapshotTable e={e} /></Panel>}
        {tab === 'evaluation' && <Panel title={evalMethod(c.evaluation.method).label}><EvalSummary e={e} /></Panel>}
        {tab === 'availability' && <Panel title="Availability, attempts and access"><DL rows={[['Availability', c.availability.mode === 'immediate' ? 'Immediately after publishing' : `Scheduled · ${fmtDT(c.availability.start)} → ${c.availability.end ? fmtDT(c.availability.end) : 'no end'}`], ['Timezone', c.availability.tz], ['Enrollment window', c.availability.enrollStart ? `${fmtDT(c.availability.enrollStart)} → ${fmtDT(c.availability.enrollEnd)}` : 'Same as availability'], ['Access conditions', c.availability.conditions.join(', ') || 'None'], ['Attempts', c.attempts.unlimited ? 'Unlimited' : `${c.attempts.max} maximum`], ['Retakes', c.attempts.retake ? `Allowed after ${c.attempts.wait} day${c.attempts.wait === 1 ? '' : 's'}` : 'Not allowed'], ['Score kept', c.attempts.policy === 'best' ? 'Best score' : 'Latest score'], ['Results released', { immediate: 'Immediately', 'after-review': 'After manual evaluation', date: `On ${fmtD(c.attempts.releaseDate)}` }[c.attempts.release]], ['Candidate eligibility', { all: 'All eligible candidates', restricted: 'Restricted', purchase: 'Purchase required (pricing in Milestone 10)', invite: 'Invitation only' }[c.eligibility.mode]], ['Access code', c.access.accessCode ? 'Required' : 'Not required'], ['Session timeout', `${c.access.timeout} min idle`]]} /></Panel>}
        {tab === 'review' && <Panel title="Review history"><ReviewTrail e={e} /></Panel>}
        {tab === 'versions' && <Panel title="Versions" pad={false}><VersionList e={e} /></Panel>}
        {tab === 'usage' && <Panel title="Usage and performance" actions={<SampleTag label="Sample data · not real candidate results" />}>
          {e.perf ? <><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{([['Attempts', e.perf.attempts.toLocaleString()], ['Candidates', e.perf.candidates.toLocaleString()], ['Average score', `${e.perf.avg}%`], ['Pass rate', `${e.perf.passRate}%`]] as [string, string][]).map(([l, val]) => <div key={l} className="rounded-control border border-line p-3"><p className="text-[12px] text-ink-3">{l}</p><p className="text-[22px] font-semibold tabular">{val}</p></div>)}</div>
            <h3 className="mb-2 mt-5 text-[14px] font-semibold">Average score by section</h3><HBarList items={e.perf.sections.map((s) => ({ k: s.name, v: s.avg }))} format={(n) => `${n}%`} />
            <h3 className="mb-2 mt-5 text-[14px] font-semibold">Linked products</h3><ul className="list-disc ps-5 text-[14px] text-ink-2">{e.products.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="mt-3 text-[12px] text-ink-3">Illustrative figures for layout review. Real candidate results arrive with the examination environment and analytics milestones.</p></>
            : <EmptyState compact icon="chart" title="No usage yet" body="Usage appears after the examination is published and linked to a marketplace product (Milestone 10)." />}
        </Panel>}
      </>}
    </div>
  );
}

/* ---------------- shared detail parts (also used by review and versions) ---------------- */
export function StructureTable({ e, cfg }: { e: Exam; cfg?: ReturnType<typeof ecur>['cfg'] }) {
  const c = cfg ?? ecur(e).cfg;
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead className="text-[12px] uppercase tracking-wide text-ink-3"><tr className="border-b border-line"><th className="py-2 text-start">#</th><th className="py-2 text-start">Section</th><th className="py-2 text-end">Questions</th><th className="py-2 text-end">Marks</th><th className="py-2 text-end">Duration</th><th className="py-2 text-start ps-4">Required</th><th className="py-2 text-start">Navigation</th></tr></thead>
      <tbody>{c.sections.map((s, i) => { const st = sectionTotals(c, s.id); const n = c.basic.type === 'random' ? s.count : st.questions; const m = c.basic.type === 'random' ? s.marks : st.marks; return <tr key={s.id} className="border-b border-line last:border-0"><td className="py-2.5 text-ink-3">{i + 1}</td><td className="py-2.5"><b className="font-medium">{s.name}</b>{s.desc && <span className="block text-[12px] text-ink-3">{s.desc}</span>}</td><td className="py-2.5 text-end tabular">{n}</td><td className="py-2.5 text-end tabular">{m}</td><td className="py-2.5 text-end tabular">{s.duration ? fmtMin(s.duration) : '—'}</td><td className="py-2.5 ps-4">{s.mandatory ? 'Mandatory' : 'Optional'}</td><td className="py-2.5">{s.nav === 'linear' ? 'Forward only' : 'Free'}</td></tr>; })}
        <tr className="font-semibold"><td /><td className="py-2.5">Total</td><td className="py-2.5 text-end tabular">{totals(c).questions}</td><td className="py-2.5 text-end tabular">{totals(c).marks}</td><td className="py-2.5 text-end tabular">{fmtMin(c.rules.duration)}</td><td colSpan={2} /></tr></tbody></table></div>
  );
}
export function SnapshotTable({ e, cfg }: { e: Exam; cfg?: ReturnType<typeof ecur>['cfg'] }) {
  const { questions } = useEm();
  const c = cfg ?? ecur(e).cfg;
  if (c.basic.type === 'random') return <div className="p-5"><DL rows={[['Source banks', c.pool.banks.join(', ') || '—'], ['Questions drawn', c.pool.draw], ['Difficulty', `${c.pool.diff.Easy} easy · ${c.pool.diff.Medium} medium · ${c.pool.diff.Hard} hard`], ['Method', c.pool.method === 'per-attempt' ? 'New draw for every attempt' : c.pool.method === 'per-candidate' ? 'One draw per candidate' : 'Fixed form generated at publishing']]} /><p className="mt-3 text-[13px] text-ink-3">When a randomized exam is published, the pool is frozen to the approved question versions available at that moment.</p></div>;
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-[14px]"><thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr><th className="px-4 py-2 text-start">Question</th><th className="px-3 py-2 text-start">Section</th><th className="px-3 py-2 text-start">Type</th><th className="px-3 py-2 text-end">Marks</th><th className="px-3 py-2 text-start">Pinned version</th><th className="px-3 py-2 text-start">Latest version</th></tr></thead>
      <tbody>{c.items.map((i) => { const q = questions.find((x) => x.id === i.qid); const pv = verOf(q, i.v); const lv = q && [...q.versions].reverse().find((x) => x.status === 'Published' || x.status === 'Approved');
        return <tr key={i.qid} className="border-t border-line"><td className="px-4 py-2.5"><span className="font-mono text-[12px] text-ink-3">{i.qid}</span><span className="block max-w-[340px] truncate text-[13px]">{vtext(q, i.v)}</span></td><td className="px-3 py-2.5 text-[13px] text-ink-2">{c.sections.find((s) => s.id === i.sectionId)?.name}</td><td className="px-3 py-2.5 text-[13px]">{q ? qtype(q.type).label : '—'}</td><td className="px-3 py-2.5 text-end tabular">{i.marks}</td>
          <td className="px-3 py-2.5"><span className="font-mono text-[12px]">v{i.v}</span> <span className="text-[12px] text-ink-3">{pv?.status}</span></td><td className="px-3 py-2.5 text-[12px]">{lv && lv.v > i.v ? <Badge tone="warning">v{lv.v} available</Badge> : <span className="text-ink-3">Up to date</span>}</td></tr>; })}</tbody></table></div>
  );
}
export function EvalSummary({ e, cfg }: { e: Exam; cfg?: ReturnType<typeof ecur>['cfg'] }) {
  const c = cfg ?? ecur(e).cfg; const ev = c.evaluation; const s = c.scoring;
  const rows: [string, ReactNode][] = [['Method', evalMethod(ev.method).label]];
  if (['passfail', 'percent', 'weighted'].includes(ev.method)) rows.push(['Pass threshold', `${ev.passPct}%`]);
  if (ev.method === 'percent') rows.push(['Grades', ev.grades.map((g) => `${g.label} ≥ ${g.min}%`).join(' · ')]);
  if (ev.method === 'weighted') rows.push(['Weights', c.sections.map((x) => `${x.name} ${ev.sectionWeights[x.id] ?? 0}%`).join(' · ')]);
  if (ev.method === 'domain') rows.push(['Domains', ev.domains.map((d) => `${d.name} ${d.weight}% (≥${d.threshold}%)`).join(' · ')]);
  if (ev.method === 'scaled') rows.push(['Scale', `${ev.scaleMin}–${ev.scaleMax}, pass ${ev.scalePass} (${ev.scaleMethod})`]);
  if (ev.method === 'rubric') rows.push(['Rubric', ev.rubric.map((r) => `${r.criterion} ${r.weight}%`).join(' · ')]);
  if (ev.method === 'readiness') rows.push(['Levels', ev.levels.map((l) => `${l.label} ≥ ${l.min}%`).join(' · ')]);
  if (ev.method === 'hybrid') rows.push(['Components', `Objective ${ev.hybrid.objective}% · Domain ${ev.hybrid.domain}% · Manual ${ev.hybrid.manual}%${ev.hybrid.readiness ? ' · readiness indicator' : ''}`]);
  rows.push(['Negative marking', s.negative ? `−${s.penalty} per incorrect answer` : 'Off'], ['Partial credit', s.partial ? `On (${s.msq.replace(/-/g, ' ')})` : 'Off'], ['Unanswered', s.unanswered === 'zero' ? 'Scored 0' : 'Penalised']);
  return <>{(ev.method === 'readiness' || (ev.method === 'hybrid' && ev.hybrid.readiness)) && <div className="mb-3"><Disclaimer /></div>}<DL rows={rows} /></>;
}
export function ReviewTrail({ e }: { e: Exam }) {
  const I: Record<string, [IconName, 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral']> = { Submitted: ['eye', 'info'], Assigned: ['user', 'neutral'], 'Review started': ['eye', 'info'], 'Changes requested': ['refresh', 'warning'], Resubmitted: ['eye', 'info'], Approved: ['check-circle', 'success'], Rejected: ['x-circle', 'error'], Published: ['badge-check', 'brand'], Note: ['message', 'neutral'], 'New version': ['layers', 'neutral'] };
  if (!e.review.length) return <EmptyState compact icon="eye" title="Not reviewed yet" body="Review events appear here once the examination is submitted." />;
  return <Timeline items={e.review.map((r) => ({ id: r.id, at: r.at, actor: pname(r.by), text: <>{r.kind.toLowerCase()} <span className="font-mono text-[12px] text-ink-3">v{r.v}</span></>, detail: r.note, icon: I[r.kind][0], tone: I[r.kind][1] }))} />;
}
export function VersionList({ e }: { e: Exam }) {
  const { go } = useEm();
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-[14px]"><thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr><th className="px-4 py-2 text-start">Version</th><th className="px-3 py-2 text-start">Status</th><th className="px-3 py-2 text-start">Author</th><th className="px-3 py-2 text-start">Reviewer</th><th className="px-3 py-2 text-start">Created</th><th className="px-3 py-2 text-start">Published</th><th className="px-3 py-2 text-start">Change summary</th><th className="px-3 py-2 text-end">Actions</th></tr></thead>
      <tbody>{[...e.versions].reverse().map((v) => <tr key={v.v} className="border-t border-line"><td className="px-4 py-3 font-mono">v{v.v}{(v.status === 'Published' || v.status === 'Scheduled' || v.status === 'Superseded' || v.status === 'Archived') && v.published && <Tooltip label="Published versions are immutable"><Icon name="lock" size={13} className="ms-1 inline text-ink-3" /></Tooltip>}</td><td className="px-3 py-3"><EBadge s={v.status} /></td><td className="px-3 py-3 text-[13px]">{pname(v.authorId)}</td><td className="px-3 py-3 text-[13px]">{pname(v.reviewerId)}</td><td className="whitespace-nowrap px-3 py-3 text-[13px]">{fmtD(v.created)}</td><td className="whitespace-nowrap px-3 py-3 text-[13px]">{v.published ? fmtD(v.published) : '—'}</td><td className="max-w-[260px] px-3 py-3 text-[13px] text-ink-2">{v.summary}</td>
        <td className="px-3 py-3 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => go({ page: 'em', view: 'versions', id: e.id, filter: { view: String(v.v) } })}>View</Button>{e.versions.length > 1 && <Button size="sm" variant="ghost" onClick={() => go({ page: 'em', view: 'compare', id: e.id, filter: { a: String(v.v === 1 ? 1 : v.v - 1), b: String(v.v === 1 ? 2 : v.v) } })}>Compare</Button>}</div></td></tr>)}</tbody></table></div>
  );
}

/* ======================= Exam templates ======================= */
const TPL: { type: ExamType; name: string; q: string; dur: string; eval: string; bullets: string[] }[] = [
  { type: 'fixed', name: 'Fixed question exam', q: '40 questions', dur: '60 min', eval: 'Pass/Fail at 70%', bullets: ['One section', 'Free navigation', 'Answer options shuffled'] },
  { type: 'random', name: 'Randomized readiness check', q: 'Draw 30 from a pool', dur: '45 min', eval: 'Readiness estimate', bullets: ['10 easy · 15 medium · 5 hard', 'New draw each attempt', 'Readiness feedback'] },
  { type: 'section', name: 'Section-based certification mock', q: '3 sections · 65 questions', dur: '130 min', eval: 'Domain-based scoring', bullets: ['Timed sections', 'Section instructions', 'Domain thresholds'] },
  { type: 'practice', name: 'Practice set', q: '15 questions', dur: 'Untimed', eval: 'Percentage with grades', bullets: ['Explanations after each answer', 'Unlimited attempts', 'Latest score kept'] },
  { type: 'timed', name: 'Timed full mock', q: '65 questions', dur: '90 min', eval: 'Scaled 100–1000', bullets: ['Forward-only navigation', 'Auto-submit on timeout', 'Three attempts'] },
];
export function TemplatesPage() {
  const { can } = useEm();
  const create = useCreateExam();
  return (
    <div>
      <PageHead title="Exam templates" description="Start a new draft with sensible defaults for each examination type. You can change everything in the wizard." />
      <EmTabs tabs={EM_TABS} value="templates" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{TPL.map((t) => <section key={t.type} className="flex flex-col rounded-card border border-line bg-surface p-5 shadow-card">
        <span className="flex h-10 w-10 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={examType(t.type).icon as IconName} size={20} /></span>
        <h2 className="mt-3 text-h3 font-semibold">{t.name}</h2><p className="mt-1 text-[13px] text-ink-2">{examType(t.type).desc}</p>
        <DL cols={1} rows={[['Questions', t.q], ['Duration', t.dur], ['Evaluation', t.eval]]} />
        <ul className="mt-3 space-y-1 text-[13px] text-ink-2">{t.bullets.map((b) => <li key={b} className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 text-brand" />{b}</li>)}</ul>
        <div className="mt-auto pt-4"><GuardBtn reason={can.create ? null : 'Your role doesn’t include “Create exams”.'} className="w-full" variant="outline" onClick={() => create(t.type, '', {})}>Use template</GuardBtn></div>
      </section>)}</div>
    </div>
  );
}

/* ======================= Evaluation settings library (nav: Evaluation Settings) ======================= */
export function EvalSettingsPage() {
  const { exams, go } = useEm();
  return (
    <div>
      <PageHead title="Evaluation settings" description="Eight evaluation methods are available. Each examination chooses one in step 4 of the wizard; this page shows which examinations use which method." />
      <div className="mb-4"><Disclaimer /></div>
      <div className="grid gap-4 md:grid-cols-2">{EVAL_METHODS.map((m) => { const using = exams.filter((x) => ecur(x).cfg.evaluation.method === m.id); return (
        <section key={m.id} className="min-w-0 rounded-card border border-line bg-surface p-5 shadow-card">
          <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={m.icon as IconName} size={20} /></span><div className="min-w-0"><h2 className="text-h3 font-semibold">{m.label}</h2><p className="text-[13px] text-ink-2">{m.desc}</p><p className="mt-1 text-[12px] text-ink-3">Best for: {m.best}</p></div></div>
          <p className="mt-3 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Used by {using.length}</p>
          {using.length ? <ul className="mt-1 space-y-1">{using.map((x) => <li key={x.id} className="flex items-center justify-between gap-2 text-[13px]"><button className={cx('truncate text-start hover:underline cursor-pointer', focusRing)} onClick={() => go({ page: 'em', view: 'exam', id: x.id, filter: { tab: 'evaluation' } })}>{ecur(x).cfg.basic.name || x.id}</button><EBadge s={x.status} /></li>)}</ul> : <p className="mt-1 text-[13px] text-ink-3">No examinations use this method yet.</p>}
        </section>); })}</div>
    </div>
  );
}
