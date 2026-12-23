/* VCS · M12 · Dashboard, Explore Exams (discovery + search), product details & reviews, wishlist, candidate checkout. */
import { useMemo, useState } from 'react';
import { purchaseForCandidate } from '@/services/workflows';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, Drawer, EmptyState, Field, Modal, SearchField, Select, Skeleton, TextInput, cx, focusRing } from '@/components/ui';
import { ChartCard, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { quoteFor, type Coupon } from '@/features/marketplace/market/components';
import { CERTS, PRODUCTS, listedProducts, RECENT, REVIEWS, TAXONOMY, ACADEMIES, addDays, categoryOf, certOf, daysBetween, fmtD, industryOf, isGenericSections, leftOf, mins, productOf, productOfEnt, r1, readinessOf, reviewOf, scoreOf, sectionsOf, statusOf, subcategoryOf, usd, usd0, academyOf, versionOf, EVAL, type Attempt, type Entitlement, type Product } from '@/data/domain/candidate';
import { inviteToken } from '@/services/examAccess';
import { Bar, BandBadge, Disclaimer, ExamCard, Kpi, LoadError, MockLabel, PageHead, Panel, ProductIcon, SampleTag, accessText, attemptsText, entTitle, useCp, useLoading } from '@/features/candidate/portal/kit';

/* ---------------- shared stats ---------------- */
export type Row = { e: Entitlement; p: Product; a: Attempt; s: NonNullable<ReturnType<typeof scoreOf>> };
export const submittedRows = (ents: Entitlement[]): Row[] => ents.flatMap((e) => { const p = productOfEnt(e); return e.history.filter((a) => a.status === 'Submitted' && !a.review).map((a) => ({ e, p, a, s: scoreOf(p, a)! })); }).sort((x, y) => (x.a.submitted! < y.a.submitted! ? -1 : 1));
export const scoredRows = (ents: Entitlement[]) => submittedRows(ents).filter((r) => r.p.type !== 'Question set');
export const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

/* ======================= 1–3 · Dashboard ======================= */
export function Dashboard() {
  const { cand, profile, ents, sessions, goal, go, dataMode, orders } = useCp();
  const loading = useLoading('dash');
  if (dataMode === 'error') return <><PageHead title="Dashboard" /><LoadError what="your dashboard" /></>;
  const name = `${profile.first} ${profile.last}`;
  const rows = scoredRows(ents); const all = submittedRows(ents);
  const isNew = !ents.length && !orders.length;
  const inProg = ents.filter((e) => statusOf(e) === 'In progress');
  const goalEnt = goal ? ents.find((e) => e.productId === goal.examId) : null;
  const ready = goalEnt ? readinessOf(productOfEnt(goalEnt), goalEnt) : null;
  const last30 = sessions.filter((s) => s.done && daysBetween(s.date, '2026-12-18') <= 30).reduce((a, s) => a + (s.actual ?? s.minutes), 0) + all.filter((r) => daysBetween(r.a.submitted!, '2026-12-18') <= 30).reduce((a, r) => a + r.a.minutes, 0);
  const prev30 = sessions.filter((s) => s.done && daysBetween(s.date, '2026-12-18') > 30 && daysBetween(s.date, '2026-12-18') <= 60).reduce((a, s) => a + (s.actual ?? s.minutes), 0) + all.filter((r) => { const d = daysBetween(r.a.submitted!, '2026-12-18'); return d > 30 && d <= 60; }).reduce((a, r) => a + r.a.minutes, 0);
  const recent = [...ents].filter((e) => statusOf(e) !== 'Expired').sort((a, b) => (a.lastAccess < b.lastAccess ? 1 : -1)).slice(0, 3);
  const upcoming = [...sessions.filter((s) => !s.done && s.date >= '2026-12-18').map((s) => ({ id: s.id, date: s.date, time: s.start, kind: 'Study session', text: s.title, icon: 'book' as const, go: () => go({ page: 'session', id: s.id }) })),
    ...ents.filter((e) => e.scheduled).map((e) => ({ id: e.id, date: e.scheduled!.date, time: e.scheduled!.from, kind: 'Scheduled mock exam', text: entTitle(e), icon: 'clipboard' as const, go: () => go({ page: 'instructions', id: e.id }) })),
    ...ents.filter((e) => statusOf(e) !== 'Expired' && daysBetween('2026-12-18', e.expires) <= 21).map((e) => ({ id: `x-${e.id}`, date: e.expires, time: '23:59', kind: 'Reminder · access ends', text: entTitle(e), icon: 'alert' as const, go: () => go({ page: 'exam', id: e.id }) })),
    ...(goal ? [{ id: 'goal', date: goal.date, time: '', kind: 'Preparation milestone', text: `Target ${goal.target}% on ${productOf(goal.examId).title}`, icon: 'target' as const, go: () => go({ page: 'goals' }) }] : [])]
    .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1)).slice(0, 6);
  const weakest = rows.length ? [...rows[rows.length - 1].s.domains].sort((a, b) => a.pct - b.pct)[0] : null;
  const ownedIds = new Set(ents.map((e) => e.productId));
  const recos = listedProducts().filter((p) => !ownedIds.has(p.id) && p.availability === 'Available' && (isNew ? p.featured : ['v-harbor', 'v-lumen'].includes(p.academyId) || p.featured)).slice(0, 3);
  const trend = rows.map((r) => r.s.pct);
  return (
    <div>
      <section className="mb-5 overflow-hidden rounded-card border border-brand-100 bg-gradient-to-br from-brand-50 via-surface to-surface p-5 shadow-card md:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={name} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[24px] font-semibold leading-8">{isNew ? `Welcome to VCS, ${cand.display || profile.first}` : `Welcome back, ${profile.display || profile.first}`}</h1>
            <p className="mt-1 text-[14px] text-ink-2">{isNew ? 'Find a mock exam that matches your certification goal, then track your preparation here.' : inProg.length ? `You have ${inProg.length} exam in progress. Pick up where you left off.` : 'Keep your preparation going.'}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1"><Icon name="target" size={14} className="text-brand-dark" />{goal ? `Goal: ${goal.target}% on ${productOf(goal.examId).title.split(' – ')[0]} by ${fmtD(goal.date)}` : 'No learning goal yet'}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1"><Icon name="sparkle" size={14} className="text-warning-700" />{cand.streak ? `${cand.streak}-day study streak` : 'Start a study streak today'}</span>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button leftIcon="search" onClick={() => go({ page: 'explore' })}>Explore Exams</Button>
          <Button variant="outline" leftIcon="clipboard" disabled={!recent.length} onClick={() => recent[0] && go({ page: 'exam', id: (inProg[0] ?? recent[0]).id })}>Continue Preparation</Button>
          <Button variant="outline" leftIcon="file" onClick={() => go({ page: 'results' })}>View My Results</Button>
          <Button variant="outline" leftIcon="calendar" onClick={() => go({ page: 'planner' })}>Open Study Planner</Button>
        </div>
      </section>
      {isNew ? <NewCandidate /> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
          <Kpi label="Purchased exams" value={ents.length} icon="cart" hint={`${ents.filter((e) => e.source === 'Purchase').length} bought · ${ents.filter((e) => e.source !== 'Purchase').length} included`} onClick={() => go({ page: 'my-exams' })} loading={loading} />
          <Kpi label="Exams completed" value={ents.filter((e) => statusOf(e) === 'Completed').length} icon="check-circle" tone="success" hint={`${all.length} attempts submitted`} onClick={() => go({ page: 'my-exams', tab: 'Completed' })} loading={loading} />
          <Kpi label="Exams in progress" value={inProg.length} icon="clock" tone="info" hint="Open attempts" onClick={() => go({ page: 'my-exams', tab: 'In progress' })} loading={loading} />
          <Kpi label="Average score" value={rows.length ? `${avg(rows.map((r) => r.s.pct))}%` : '—'} icon="chart" delta={rows.length > 1 ? { v: r1(rows[rows.length - 1].s.pct - rows[rows.length - 2].s.pct), unit: ' pts last attempt' } : null} hint="Scored mock & readiness attempts" onClick={() => go({ page: 'performance' })} loading={loading} />
          <Kpi label="Readiness estimate" value={ready ? `${ready.value}%` : '—'} icon="target" tone="warning" hint={ready ? `${ready.label} · indicative only` : 'Set a goal exam'} onClick={() => go({ page: 'readiness' })} loading={loading} />
          <Kpi label="Study hours" value={`${r1(last30 / 60)} h`} icon="book" tone="neutral" delta={{ v: r1((last30 - prev30) / 60), unit: ' h vs previous 30 days' }} hint="Last 30 days" onClick={() => go({ page: 'learning' })} loading={loading} />
        </div>
        <div className="mt-5 grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel title="Continue learning" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'my-exams' })}>My Exams</Button>}>
            {loading ? <Skeleton className="h-28 w-full" /> : <div className="grid gap-3 md:grid-cols-3">{recent.map((e) => { const p = productOfEnt(e); const s = statusOf(e); const open = e.history.find((a) => a.status === 'In progress'); const prog = open ? (open.answered / p.questions) * 100 : (e.history.length / e.attempts) * 100; return (
              <div key={e.id} className="flex min-w-0 flex-col rounded-control border border-line p-3">
                <p className="line-clamp-2 text-[14px] font-semibold leading-5">{p.title}</p><p className="mt-0.5 truncate text-[12px] text-ink-3">{academyOf(p.academyId).name} · {categoryOf(p)}</p>
                <div className="mt-2"><Bar value={prog} label={`Progress for ${p.title}`} /><p className="mt-1 text-[12px] text-ink-2">{open ? `Attempt ${open.n}: ${open.answered}/${p.questions} answered` : `${e.history.length}/${e.attempts} attempts used`}</p></div>
                <p className="mt-1 text-[12px] text-ink-3">Last accessed {fmtD(e.lastAccess)} · {leftOf(e)} attempt{leftOf(e) === 1 ? '' : 's'} left</p>
                <Button size="sm" className="mt-auto" variant={s === 'In progress' ? 'primary' : 'outline'} onClick={() => go({ page: s === 'In progress' || s === 'Not started' ? 'instructions' : 'exam', id: e.id })}>{s === 'In progress' ? 'Continue' : s === 'Not started' ? 'Start' : 'Open'}</Button>
              </div>); })}</div>}
          </Panel>
          <Panel title="Upcoming activities" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'calendar' })}>Calendar</Button>}>
            {upcoming.length ? <ul className="space-y-2">{upcoming.map((u) => <li key={u.id}><button onClick={u.go} className={cx('flex w-full items-start gap-3 rounded-control px-2 py-1.5 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={u.icon} size={15} /></span><span className="min-w-0"><span className="block truncate text-[13px] font-medium">{u.text}</span><span className="block text-[12px] text-ink-3">{u.kind} · {fmtD(u.date)}{u.time ? ` · ${u.time}` : ''}</span></span></button></li>)}</ul> : <EmptyState compact icon="calendar" title="Nothing scheduled" action={<Button size="sm" onClick={() => go({ page: 'session-new' })}>Plan a session</Button>} />}
          </Panel>
        </div>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
          <ChartCard title="Performance summary" subtitle="Scored attempts, % (mock & readiness)" table={{ head: ['Attempt', 'Exam', 'Score'], rows: rows.map((r) => [fmtD(r.a.submitted), r.p.title, `${r.s.pct}%`]) }}>
            {trend.length > 1 ? <LineMultiples labels={rows.map((r) => fmtD(r.a.submitted).slice(0, 6))} format={(n) => `${n}%`} panels={[{ name: 'Score', color: SERIES[0], values: trend }]} /> : <EmptyState compact icon="chart" title="More attempts needed for a trend" />}
            <ul className="mt-3 space-y-1.5 text-[13px]">{rows.slice(-3).reverse().map((r) => <li key={r.a.id} className="flex items-center justify-between gap-2"><span className="truncate">{r.p.title.split(' – ')[0]} · attempt {r.a.n}</span><span className="font-semibold tabular">{r.s.pct}%</span></li>)}</ul>
          </ChartCard>
          <Panel title="Domain performance · latest attempt" actions={rows.length ? <Button size="sm" variant="ghost" onClick={() => go({ page: 'performance', tab: 'domains' })}>All domains</Button> : undefined}>
            {rows.length ? <><p className="mb-2 text-[12px] text-ink-3">{rows[rows.length - 1].p.title} · attempt {rows[rows.length - 1].a.n}</p><ul className="space-y-3">{rows[rows.length - 1].s.domains.map((d) => { const prev = rows.filter((r) => r.e.id === rows[rows.length - 1].e.id).slice(-2, -1)[0]?.s.domains.find((x) => x.name === d.name); return <li key={d.name}><div className="flex flex-wrap items-center justify-between gap-2 text-[13px]"><span>{d.name} <span className="text-ink-3">· {d.weight}%</span></span><span className="flex items-center gap-2"><b className="tabular">{d.pct}%</b>{prev && <span className={cx('text-[12px]', d.pct >= prev.pct ? 'text-success-700' : 'text-error-700')}>{d.pct >= prev.pct ? '+' : ''}{r1(d.pct - prev.pct)}</span>}<BandBadge pct={d.pct} /></span></div><div className="mt-1"><Bar value={d.pct} tone={d.pct >= 75 ? 'success' : d.pct >= 60 ? 'warning' : 'error'} label={d.name} /></div></li>; })}</ul></> : <EmptyState compact icon="chart" title="No performance data yet" body="Results appear after your first submitted attempt." />}
          </Panel>
        </div>
        <div className="mt-4"><Panel title="Recommended for you" actions={<SampleTag label="Based on sample activity" />}>
          <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <ul className="space-y-2.5 text-[13px]">
              {weakest && <li className="flex gap-2"><Icon name="target" size={15} className="mt-0.5 text-error-700" /><span><b>Weak domain:</b> {weakest.name} ({weakest.pct}%). Plan two focused sessions before your next attempt.</span></li>}
              {goalEnt && <li className="flex gap-2"><Icon name="clipboard" size={15} className="mt-0.5 text-brand-dark" /><span><b>Next activity:</b> {leftOf(goalEnt)} attempt{leftOf(goalEnt) === 1 ? '' : 's'} left on {entTitle(goalEnt).split(' – ')[0]} — access {accessText(goalEnt).toLowerCase()}.</span></li>}
              <li className="flex gap-2"><Icon name="book" size={15} className="mt-0.5 text-info-700" /><span><b>Revision topics:</b> {weakest ? `${weakest.name.split(' & ')[0]}, flexible budgeting, variance analysis` : 'Start with an exam to get topic suggestions'}.</span></li>
              <li className="flex gap-2"><Icon name="calendar" size={15} className="mt-0.5 text-warning-700" /><span><b>Preparation:</b> keep {goal?.hours ?? 4} study hours a week to stay on track.</span></li>
            </ul>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,190px),1fr))] gap-3">{recos.map((p) => <ExamCard key={p.id} p={p} compact />)}</div>
          </div>
          <p className="mt-3 text-[12px] text-ink-3">Suggestions are based on your practice activity. They don’t guarantee success in any official certification.</p>
        </Panel></div>
      </>}
    </div>
  );
}
function NewCandidate() {
  const { go } = useCp();
  const steps: [string, string, string, () => void][] = [['user', 'Complete your profile', 'Add your goals so we can suggest relevant mock exams.', () => go({ page: 'cert-goals' })], ['search', 'Find a mock exam', 'Browse practice exams from verified Academies.', () => go({ page: 'explore' })], ['calendar', 'Plan your study time', 'Create a study goal and schedule sessions.', () => go({ page: 'goals' })], ['chart', 'Track your readiness', 'Results and domain reports appear after each attempt.', () => go({ page: 'performance' })]];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{steps.map(([icon, t, b, f], i) => <button key={t} onClick={f} className={cx('rounded-card border border-line bg-surface p-4 text-start shadow-card hover:border-brand-200 cursor-pointer', focusRing)}><span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-dark"><Icon name={icon as 'user'} size={17} /></span><p className="mt-2 text-[12px] font-semibold text-ink-3">Step {i + 1}</p><p className="text-[15px] font-semibold">{t}</p><p className="mt-1 text-[13px] text-ink-2">{b}</p></button>)}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">{['Purchased exams', 'Exams completed', 'Exams in progress', 'Average score', 'Readiness estimate', 'Study hours'].map((l) => <Kpi key={l} label={l} value="—" icon="minus" tone="neutral" hint="No activity yet" />)}</div>
      <Panel title="Popular mock exams to start with"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{listedProducts().filter((p) => p.featured).slice(0, 3).map((p) => <ExamCard key={p.id} p={p} />)}</div><Disclaimer className="mt-3" /></Panel>
    </div>
  );
}

/* ======================= 4–5 · Explore Exams & search results ======================= */
const SORTS = [{ value: 'relevance', label: 'Relevance' }, { value: 'popular', label: 'Popularity' }, { value: 'rating', label: 'Highest rated' }, { value: 'price-asc', label: 'Price: low to high' }, { value: 'price-desc', label: 'Price: high to low' }, { value: 'newest', label: 'Recently added' }];
type F = { industry: string; category: string; sub: string; difficulty: string; lang: string; price: string; duration: string; type: string; rating: string };
const blank: F = { industry: '', category: '', sub: '', difficulty: '', lang: '', price: '', duration: '', type: '', rating: '' };
const opt = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));
export function Explore() {
  const { route, go, dataMode, ents } = useCp();
  const loading = useLoading(`ex-${route.q ?? ''}`);
  const [q, setQ] = useState(route.q ?? '');
  const [f, setF] = useState<F>({ ...blank, ...(route.filter as Partial<F>) });
  const [sort, setSort] = useState('relevance');
  const [drawer, setDrawer] = useState(false);
  const searching = route.page === 'search' || !!q || Object.values(f).some(Boolean);
  const list = useMemo(() => listedProducts().filter((p) => {
    const c = certOf(p.certId); const v = academyOf(p.academyId); const hay = `${p.title} ${c.name} ${c.code} ${v.name}`.toLowerCase();
    return (!q || q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) && (!f.industry || industryOf(p) === f.industry) && (!f.category || categoryOf(p) === f.category) && (!f.sub || subcategoryOf(p) === f.sub) && (!f.difficulty || p.difficulty === f.difficulty) && (!f.lang || p.languages.includes(f.lang)) && (!f.type || p.type === f.type)
      && (!f.price || (f.price === 'free' ? p.price === 0 : f.price === 'u30' ? p.price > 0 && p.price < 30 : f.price === '30-40' ? p.price >= 30 && p.price <= 40 : p.price > 40))
      && (!f.duration || (f.duration === 'untimed' ? p.duration === 0 : f.duration === 'short' ? p.duration > 0 && p.duration <= 90 : f.duration === 'mid' ? p.duration > 90 && p.duration <= 180 : p.duration > 180)) && (!f.rating || (p.rating?.avg ?? 0) >= +f.rating);
  }).sort((a, b) => sort === 'popular' ? b.popularity - a.popularity : sort === 'rating' ? (b.rating?.avg ?? 0) - (a.rating?.avg ?? 0) : sort === 'price-asc' ? a.price - b.price : sort === 'price-desc' ? b.price - a.price : sort === 'newest' ? (a.added < b.added ? 1 : -1) : b.popularity - a.popularity + (q && a.title.toLowerCase().includes(q.toLowerCase()) ? -1000 : 0)), [q, f, sort]);
  const reset = () => { setQ(''); setF(blank); };
  if (dataMode === 'error') return <><PageHead title="Explore Exams" /><LoadError what="the exam catalogue" /></>;
  const filters = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
      {([['industry', 'Industry', opt([...new Set(listedProducts().map(industryOf))])], ['category', 'Category', opt([...new Set(listedProducts().map(categoryOf))])], ['sub', 'Subcategory', opt([...new Set(listedProducts().map(subcategoryOf))].filter((x) => x !== '—'))], ['difficulty', 'Difficulty', opt(['Beginner', 'Intermediate', 'Advanced'])], ['lang', 'Language', opt(['English', 'Bengali', 'Arabic', 'French', 'Spanish'])],
        ['price', 'Price', [{ value: 'free', label: 'Free' }, { value: 'u30', label: 'Under $30' }, { value: '30-40', label: '$30 – $40' }, { value: 'o40', label: 'Over $40' }]], ['duration', 'Exam duration', [{ value: 'untimed', label: 'Untimed' }, { value: 'short', label: 'Up to 90 min' }, { value: 'mid', label: '91 – 180 min' }, { value: 'long', label: 'Over 3 hours' }]],
        ['type', 'Exam type', opt(['Mock examination', 'Practice bundle', 'Readiness assessment', 'Question set'])], ['rating', 'Rating', [{ value: '4.5', label: '4.5 and above' }, { value: '4', label: '4.0 and above' }]]] as [keyof F, string, { value: string; label: string }[]][]).map(([k, l, o]) => (
        <Field key={k} label={l} htmlFor={`f-${k}`}><Select id={`f-${k}`} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} options={[{ value: '', label: 'Any' }, ...o]} /></Field>))}
      <Button variant="ghost" onClick={reset}>Reset filters</Button>
    </div>
  );
  const owned = new Set(ents.map((e) => e.productId));
  return (
    <div>
      <PageHead title={searching ? 'Search results' : 'Explore Exams'} meta={<SampleTag />} description="Mock and practice exams from verified Academies on the VCS marketplace." actions={<Button variant="outline" leftIcon="heart" onClick={() => go({ page: 'wishlist' })}>Wishlist</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="flex w-full gap-2 sm:w-auto sm:flex-1" onSubmit={(e) => { e.preventDefault(); }}><SearchField value={q} onChange={setQ} placeholder="Search by exam, certification or Academy" className="w-full" /></form>
        <div className="w-full sm:w-52"><label htmlFor="ex-sort" className="sr-only">Sort by</label><Select id="ex-sort" value={sort} onChange={setSort} options={SORTS} /></div>
        <Button variant="outline" leftIcon="filter" className="lg:hidden" onClick={() => setDrawer(true)}>Filters{Object.values(f).filter(Boolean).length ? ` (${Object.values(f).filter(Boolean).length})` : ''}</Button>
      </div>
      <Disclaimer className="mb-4" />
      {!searching ? <Discovery owned={owned} /> : (
        <div className="grid gap-5 [&>*]:min-w-0 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="hidden lg:block"><div className="rounded-card border border-line bg-surface p-4 shadow-card"><h2 className="mb-3 text-[14px] font-semibold">Filters</h2>{filters}</div></aside>
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-2"><span><b className="text-ink">{list.length}</b> exam{list.length === 1 ? '' : 's'}{q ? <> for “{q}”</> : ''}</span>{Object.entries(f).filter(([, v]) => v).map(([k, v]) => <button key={k} onClick={() => setF({ ...f, [k]: '' })} className={cx('inline-flex min-h-6 items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-[12px] text-brand-dark hover:bg-brand-100 cursor-pointer', focusRing)}>{v}<Icon name="x" size={11} /><span className="sr-only">Remove filter</span></button>)}</div>
            {loading ? <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-56 w-full" />)}</div> : list.length ? <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{list.map((p) => <ExamCard key={p.id} p={p} />)}</div>
              : <EmptyState icon="search" title="No exams match your search" body="Try fewer words, another Academy, or clear some filters." action={<Button variant="outline" onClick={reset}>Clear search and filters</Button>} />}
          </div>
        </div>
      )}
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filters" footer={<Button onClick={() => setDrawer(false)}>Show {list.length} results</Button>}>{filters}</Drawer>
    </div>
  );
}
function Discovery({ owned }: { owned: Set<string> }) {
  const { go } = useCp();
  const avail = listedProducts().filter((p) => p.availability === 'Available');
  const Row = ({ title, items, action }: { title: string; items: Product[]; action?: () => void }) => <section className="mb-6"><div className="mb-2 flex items-center justify-between"><h2 className="text-[17px] font-semibold">{title}</h2>{action && <Button size="sm" variant="ghost" onClick={action}>See all</Button>}</div><div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">{items.map((p) => <ExamCard key={p.id} p={p} />)}</div></section>;
  const cats = [...new Set(listedProducts().map(categoryOf))].map((c) => ({ c, n: listedProducts().filter((p) => categoryOf(p) === c).length, pop: listedProducts().filter((p) => categoryOf(p) === c).reduce((a, p) => a + p.popularity, 0) })).sort((a, b) => b.pop - a.pop).slice(0, 6);
  return <>
    <Row title="Featured mock exams" items={avail.filter((p) => p.featured).slice(0, 4)} action={() => go({ page: 'search', filter: {} })} />
    <Row title="Recommended for you" items={avail.filter((p) => !owned.has(p.id) && ['v-harbor', 'v-lumen', 'v-northwind'].includes(p.academyId)).slice(0, 4)} />
    <Row title="Popular exams" items={[...avail].sort((a, b) => b.popularity - a.popularity).slice(0, 4)} />
    <Row title="Recently added" items={RECENT.map(productOf).slice(0, 4)} />
    <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-2">
      <Panel title="Trending certification categories"><div className="flex flex-wrap gap-2">{cats.map(({ c, n }) => <button key={c} onClick={() => go({ page: 'search', filter: { category: c } })} className={cx('rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[13px] hover:border-brand-200 cursor-pointer', focusRing)}>{c} <span className="text-ink-3">· {n}</span></button>)}</div></Panel>
      <Panel title="Featured Academies"><ul className="grid gap-2 sm:grid-cols-2">{ACADEMIES.slice(0, 6).map((v) => <li key={v.id}><button onClick={() => go({ page: 'search', q: v.name.split(' ')[0] })} className={cx('flex w-full items-center gap-2 rounded-control border border-line px-3 py-2 text-start hover:border-brand-200 cursor-pointer', focusRing)}><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-[12px] font-semibold text-white">{v.initials}</span><span className="min-w-0"><span className="block truncate text-[13px] font-medium">{v.name}</span><span className="block text-[11px] text-ink-3">{listedProducts().filter((p) => p.academyId === v.id).length} exams{v.verified ? ' · Verified' : ''}</span></span></button></li>)}</ul></Panel>
    </div>
  </>;
}

/* ======================= 6–7 · Product details & reviews ======================= */
export function ProductDetails({ id }: { id?: string }) {
  const { go, route, wish, setWish, toast, owned, entOf, dataMode } = useCp();
  const p = PRODUCTS.find((x) => x.id === id);
  const [tab, setTab] = useState(route.tab ?? 'overview');
  const [buy, setBuy] = useState(route.dialog === 'buy');
  const [cmp, setCmp] = useState(false);
  if (dataMode === 'error') return <><PageHead title="Exam details" /><LoadError what="this exam" /></>;
  // invitation-based exams are unlisted: open only with the Academy's invitation link, or once the candidate has access
  const invited = !!p?.examId && !!route.invite && route.invite === inviteToken(p.examId);
  if (!p || (p.unlisted && !invited && !owned(p.id) && !entOf(p.id))) return <><PageHead title="Exam not found" back={{ label: 'Explore Exams', onClick: () => go({ page: 'explore' }) }} /><EmptyState icon="search" title="This exam isn’t available" body={p?.unlisted ? 'This examination is available by invitation only. Open the invitation link you received from the Academy.' : undefined} /></>;
  const v = academyOf(p.academyId); const c = certOf(p.certId); const ent = owned(p.id); const past = entOf(p.id); const inWish = wish.some((w) => w.productId === p.id);
  const sec = sectionsOf(p); const rv = REVIEWS[p.id]; const open = ent?.history.find((a) => a.status === 'In progress'); const st = ent ? statusOf(ent) : null;
  const tabs = [['overview', 'Overview'], ['specs', 'Specifications'], ['coverage', 'Coverage'], ['reviews', `Reviews${p.rating ? ` (${p.rating.count})` : ''}`]];
  const actions = ent ? (
    <div className="space-y-2">
      {open && <Button className="w-full" onClick={() => go({ page: 'instructions', id: ent.id })}>Continue exam</Button>}
      {!open && leftOf(ent) > 0 && <Button className="w-full" onClick={() => go({ page: 'instructions', id: ent.id })}>{ent.history.length ? 'Retake exam' : 'Start exam'}</Button>}
      {ent.history.some((a) => a.status === 'Submitted') && <Button className="w-full" variant="outline" onClick={() => go({ page: 'results', filter: { product: p.id } })}>View results</Button>}
      <Button className="w-full" variant="ghost" onClick={() => go({ page: 'exam', id: ent.id })}>Open in My Exams</Button>
      <p className="text-[12px] text-ink-3">{attemptsText(ent)} · {accessText(ent)}</p>
    </div>
  ) : (
    <div className="space-y-2">
      {past && <Alert tone="warning" title="Your access has ended">Access to this product ended on {fmtD(past.expires)}. Buy again to start new attempts; past results stay in your history.</Alert>}
      <Button className="w-full" disabled={p.availability !== 'Available'} onClick={() => setBuy(true)}>{p.availability !== 'Available' ? 'Coming soon' : p.price === 0 ? 'Get free access' : past ? 'Buy again' : 'Purchase'}</Button>
      <Button className="w-full" variant="outline" leftIcon="heart" onClick={() => { setWish((w) => (inWish ? w.filter((x) => x.productId !== p.id) : [...w, { productId: p.id, added: '2026-12-18' }])); toast({ tone: 'success', title: inWish ? 'Removed from wishlist' : 'Added to wishlist' }); }}>{inWish ? 'In wishlist' : 'Add to wishlist'}</Button>
    </div>
  );
  return (
    <div>
      <PageHead back={{ label: 'Explore Exams', onClick: () => go({ page: 'explore' }) }} title={p.title} meta={<><MockLabel />{st && <Badge tone="success">Owned · {st}</Badge>}</>} description={<>{v.name}{v.verified && <Badge tone="brand" className="ms-2">Verified Academy</Badge>} · {c.name} ({c.code})</>}
        actions={<><Button variant="ghost" leftIcon="link" onClick={() => { try { void navigator.clipboard?.writeText(`https://vcs.example/exams/${p.id}`); } catch { /* ignore */ } toast({ tone: 'success', title: 'Link copied', body: 'Share link to the public product page.' }); }}>Share</Button><Button variant="ghost" leftIcon="layers" onClick={() => setCmp(true)}>Compare</Button></>} />
      <div className="grid gap-5 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <div role="tablist" aria-label="Exam details" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('whitespace-nowrap border-b-2 px-3 py-2 text-[14px] font-medium cursor-pointer', focusRing, tab === k ? 'border-brand text-brand-dark' : 'border-transparent text-ink-2 hover:text-ink')}>{l}</button>)}</div>
          {tab === 'overview' && <div className="space-y-4">
            <Panel title="Overview"><p className="text-[14px] text-ink-2">A {p.type.toLowerCase()} for candidates preparing for the {c.name} ({c.body}) examination. Questions follow the published section structure so you can practise timing and identify weak areas.</p>
              <dl className="mt-4 grid gap-3 text-[13px] sm:grid-cols-2">{[['Certification category', `${industryOf(p)} › ${categoryOf(p)}`], ['Product type', p.type], ['Difficulty', p.difficulty], ['Languages', p.languages.join(', ')], ['Certification level', c.level], ['Examination version', `${versionOf(p.id).id} v${versionOf(p.id).v} · published ${fmtD(versionOf(p.id).published)}`]].map(([k, val]) => <div key={k}><dt className="text-ink-3">{k}</dt><dd className="font-medium">{val}</dd></div>)}</dl></Panel>
            <Panel title="Learning objectives"><ul className="list-disc space-y-1 ps-5 text-[14px] text-ink-2">{sec.map((s) => <li key={s.name}>Practise {s.name.replace(/^[\d.]+\s+/, '').toLowerCase()} questions at exam difficulty</li>)}<li>Build pacing for a {mins(p.duration).toLowerCase()} sitting</li></ul></Panel>
            <Panel title="Who it’s for"><p className="text-[14px] text-ink-2">Candidates who have studied the {c.name} syllabus and want to check readiness before booking the official exam. Not a substitute for official study materials.</p></Panel>
          </div>}
          {tab === 'specs' && <Panel title="Exam specifications"><dl className="grid gap-3 text-[14px] sm:grid-cols-2">{[['Duration', mins(p.duration)], ['Number of questions', `${p.questions}`], ['Question types', p.questionTypes.join(', ')], ['Passing threshold', p.passMark != null && p.type !== 'Question set' ? `${p.passMark}% (set by the Academy)` : 'No pass mark'], ['Evaluation method', EVAL[p.type]], ['Attempts', `${p.attempts}`], ['Access validity', `${p.accessDays} days from purchase`], ['Retake policy', 'Retake any time while attempts and access remain'], ['Answer review', reviewOf(p.id).label]].map(([k, val]) => <div key={k}><dt className="text-[13px] text-ink-3">{k}</dt><dd className="font-medium">{val}</dd></div>)}</dl></Panel>}
          {tab === 'coverage' && <Panel title="Exam coverage"><table className="w-full text-[14px]"><thead><tr className="border-b border-line text-start text-[12px] text-ink-3"><th scope="col" className="py-2 text-start font-semibold">Section / knowledge domain</th><th scope="col" className="py-2 text-end font-semibold">Weight</th></tr></thead><tbody>{sec.map((s) => <tr key={s.name} className="border-b border-line/70 last:border-0"><td className="py-2.5"><p className="font-medium">{s.name}</p><div className="mt-1 max-w-xs"><Bar value={s.weight} label={`${s.name} weight`} /></div></td><td className="py-2.5 text-end tabular">{s.weight}%</td></tr>)}</tbody></table>{isGenericSections(p) && <p className="mt-2 text-[12px] text-ink-3">Section names supplied by the Academy’s examination blueprint.</p>}</Panel>}
          {tab === 'reviews' && <Reviews p={p} />}
        </div>
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Panel><div className="flex items-center gap-3"><ProductIcon p={p} /><div><p className="text-[24px] font-semibold tabular">{usd(p.price)}</p><p className="text-[12px] text-ink-3">{p.price ? 'USD · tax calculated at checkout' : 'No payment needed'}</p></div></div>
            {p.couponEligible && p.price > 0 && <p className="mt-2 text-[12px] text-success-700">Eligible for marketplace coupons</p>}
            <div className="mt-4">{actions}</div>
            <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-[12px]"><div className="flex justify-between gap-2"><dt className="text-ink-3">Access</dt><dd>{p.accessDays} days · {p.attempts} attempts</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Refunds</dt><dd className="text-end">Within 14 days if no attempt started</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Subscription</dt><dd className="text-end">{p.type === 'Question set' ? 'Included in Plus/Pro allowance' : 'Not required'}</dd></div></dl>
          </Panel>
          <Panel title="Academy"><p className="text-[14px] font-semibold">{v.name}</p><p className="mt-1 text-[13px] text-ink-2">{v.tagline}</p><p className="mt-2 text-[12px] text-ink-3">On VCS since {v.since} · {listedProducts().filter((x) => x.academyId === v.id).length} exams</p></Panel>
          <Disclaimer />
        </aside>
      </div>
      <Checkout p={p} open={buy} onClose={() => setBuy(false)} />
      <Modal open={cmp} onClose={() => setCmp(false)} size="lg" title="Compare with similar exams" icon="layers" footer={<Button onClick={() => setCmp(false)}>Close</Button>}>
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-[13px]"><thead><tr className="border-b border-line text-[12px] text-ink-3"><th className="py-2 text-start">Exam</th><th className="py-2 text-end">Price</th><th className="py-2 text-end">Questions</th><th className="py-2 text-end">Duration</th><th className="py-2 text-end">Attempts</th><th className="py-2 text-end">Rating</th></tr></thead>
          <tbody>{[p, ...listedProducts().filter((x) => x.id !== p.id && (categoryOf(x) === categoryOf(p) || x.academyId === p.academyId)).slice(0, 2)].map((x) => <tr key={x.id} className={cx('border-b border-line/70', x.id === p.id && 'bg-brand-50/50 font-medium')}><td className="py-2 pe-2">{x.title}</td><td className="py-2 text-end tabular">{usd(x.price)}</td><td className="py-2 text-end tabular">{x.questions}</td><td className="py-2 text-end">{mins(x.duration)}</td><td className="py-2 text-end">{x.attempts}</td><td className="py-2 text-end">{x.rating ? x.rating.avg : '—'}</td></tr>)}</tbody></table></div>
      </Modal>
    </div>
  );
}
function Reviews({ p }: { p: Product }) {
  const rv = REVIEWS[p.id]; const [stars, setStars] = useState(0);
  if (!p.rating || !rv) return <Panel title="Reviews"><EmptyState compact icon="star" title="No reviews yet" body="Reviews appear once verified purchasers have completed an attempt." /></Panel>;
  const tot = rv.dist.reduce((a, b) => a + b, 0);
  return (
    <Panel title="Ratings and reviews" actions={<SampleTag />}>
      <div className="grid gap-5 [&>*]:min-w-0 md:grid-cols-[200px_minmax(0,1fr)]">
        <div><p className="text-[40px] font-semibold leading-none tabular">{p.rating.avg}</p><p className="mt-1 flex text-warning">{[1, 2, 3, 4, 5].map((i) => <Icon key={i} name="star" size={16} />)}</p><p className="mt-1 text-[12px] text-ink-3">{p.rating.count} verified purchaser ratings</p>
          <ul className="mt-3 space-y-1">{rv.dist.map((n, i) => <li key={i}><button onClick={() => setStars(stars === 5 - i ? 0 : 5 - i)} className={cx('flex w-full items-center gap-2 text-[12px] cursor-pointer', focusRing, stars === 5 - i && 'font-semibold')}><span className="w-8">{5 - i} ★</span><span className="flex-1"><Bar value={(n / tot) * 100} label={`${5 - i} star share`} /></span><span className="w-8 text-end tabular">{n}</span></button></li>)}</ul></div>
        <ul className="space-y-3">{rv.items.filter((r) => !stars || r.stars === stars).map((r) => <li key={r.by + r.at} className="rounded-control border border-line p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2 text-[13px] font-medium"><Avatar name={r.by} size={24} />{r.by}<Badge tone="success">Verified purchaser</Badge></span><span className="text-[12px] text-ink-3">{fmtD(r.at)} · {r.attempts} attempt{r.attempts > 1 ? 's' : ''}</span></div><p className="mt-1 text-warning">{'★'.repeat(r.stars)}<span className="text-line">{'★'.repeat(5 - r.stars)}</span></p><p className="mt-1 text-[14px] text-ink-2">{r.text}</p></li>)}{!rv.items.some((r) => !stars || r.stars === stars) && <li><EmptyState compact icon="star" title={`No written reviews with ${stars} stars`} /></li>}</ul>
      </div>
      <p className="mt-3 text-[12px] text-ink-3">Reviewer names are shortened to protect privacy. The full rating summary is on the public product page.</p>
    </Panel>
  );
}

/* ---------------- candidate checkout (simulated; reuses the Milestone 2 quote rules) ---------------- */
export function Checkout({ p, open, onClose }: { p: Product; open: boolean; onClose: () => void }) {
  const { setEnts, setOrders, setWish, toast, go, cand, cid } = useCp();
  const [step, setStep] = useState<'review' | 'paying' | 'done' | 'failed'>('review');
  const [code, setCode] = useState(''); const [coupon, setCoupon] = useState<Coupon>(null); const [err, setErr] = useState(''); const [terms, setTerms] = useState(false);
  const [entId, setEntId] = useState('');
  const country = cand.user.country === 'Nigeria' ? 'ng' : cand.user.country === 'Bangladesh' ? 'bd' : null;
  const q = quoteFor([{ productId: p.id, qty: 1 }], coupon, country);
  const close = () => { onClose(); setTimeout(() => { setStep('review'); setCoupon(null); setCode(''); setTerms(false); setErr(''); }, 200); };
  const finish = (ok: boolean) => {
    setStep('paying');
    setTimeout(() => {
      if (!ok) { setStep('failed'); return; }
      // Shared purchase workflow: same order/entitlement/transaction records as the marketplace checkout, stable ids,
      // and no second purchase of a product the candidate already has active access to.
      purchaseForCandidate(cid, [{ productId: p.id, qty: 1 }], { origin: 'candidate', quote: q, discountNote: coupon ? `${coupon.code} coupon` : undefined }).then((res) => {
        if (!res.order) { close(); toast({ tone: 'info', title: 'Already in My Exams', body: 'You already have active access to this product, so it was not purchased again.' }); return; }
        const order = res.order;
        setOrders((o) => [order, ...o.filter((x) => x.id !== order.id)]);
        setEnts((e) => [...res.ents, ...e.filter((x) => !res.ents.some((n) => n.id === x.id))]);
        setWish((w) => w.filter((x) => x.productId !== p.id));
        setEntId(res.ents[0].id); setStep('done'); toast({ tone: 'success', title: p.price === 0 ? 'Access added' : 'Purchase confirmed (simulated)', body: 'The exam is now in My Exams.' });
      }).catch(() => setStep('failed'));
    }, 900);
  };
  return (
    <Modal open={open} onClose={close} title={step === 'done' ? 'You’re all set' : step === 'failed' ? 'Payment didn’t go through' : p.price === 0 ? 'Get free access' : 'Checkout'} icon={step === 'done' ? 'check-circle' : step === 'failed' ? 'x-circle' : 'cart'}
      footer={step === 'review' ? <><Button variant="outline" onClick={close}>Cancel</Button><Button disabled={!terms} onClick={() => finish(true)}>{p.price === 0 ? 'Confirm' : `Pay ${usd0(q.total)} (simulated)`}</Button></> : step === 'done' ? <><Button variant="outline" onClick={close}>Keep browsing</Button><Button onClick={() => { close(); go({ page: 'exam', id: entId }); }}>Go to My Exams</Button></> : step === 'failed' ? <><Button variant="outline" onClick={close}>Close</Button><Button onClick={() => setStep('review')}>Try again</Button></> : undefined}>
      {step === 'review' && <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-control border border-line p-3"><ProductIcon p={p} size={36} /><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">{p.title}</p><p className="text-[12px] text-ink-3">{academyOf(p.academyId).name} · {p.attempts} attempts · {p.accessDays}-day access · {versionOf(p.id).id} v{versionOf(p.id).v}</p></div><p className="font-semibold tabular">{usd(p.price)}</p></div>
        {p.price > 0 && <div><Field label="Coupon code" htmlFor="co-code" error={err || undefined} hint={p.couponEligible ? 'Try SAMPLE10 in this prototype.' : 'This product isn’t eligible for coupons.'}><div className="flex gap-2"><TextInput id="co-code" value={code} disabled={!p.couponEligible} onChange={(e) => setCode(e.target.value.toUpperCase())} invalid={!!err} /><Button variant="outline" disabled={!p.couponEligible || !code} onClick={() => { if (code === 'SAMPLE10') { setCoupon({ code, pct: 10 }); setErr(''); } else { setCoupon(null); setErr('This code isn’t valid.'); } }}>Apply</Button></div></Field></div>}
        <dl className="space-y-1 rounded-control bg-surface-2 p-3 text-[14px]"><div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular">{usd0(q.subtotal)}</dd></div>{q.discount > 0 && <div className="flex justify-between text-success-700"><dt>Discount ({coupon?.code})</dt><dd className="tabular">−{usd0(q.discount)}</dd></div>}<div className="flex justify-between"><dt>Tax <span className="text-[12px] text-ink-3">({q.taxNote})</span></dt><dd className="tabular">{usd0(q.tax)}</dd></div><div className="flex justify-between border-t border-line pt-1 font-semibold"><dt>Total (USD)</dt><dd className="tabular">{usd0(q.total)}</dd></div></dl>
        <Checkbox checked={terms} onChange={setTerms} label="I agree to the marketplace terms and the Academy’s refund policy" description="Refunds are reviewed by VCS within 14 days if no attempt has started." />
        {p.price > 0 && <p className="text-[12px] text-ink-3">Payment happens on the payment provider’s secure page. {PROTO_NOTE}</p>}
      </div>}
      {step === 'paying' && <div className="py-6 text-center text-[14px] text-ink-2"><span className="mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden="true" />Confirming with the payment provider…</div>}
      {step === 'done' && <div className="space-y-2 text-[14px]"><p><b>{p.title}</b> is in My Exams with {p.attempts} attempts until {fmtD(addDays('2026-12-18', p.accessDays))}.</p><p className="text-ink-2">Your entitlement is locked to examination version {versionOf(p.id).id} v{versionOf(p.id).v}.</p><Alert tone="info" title="Prototype">No money was charged.</Alert></div>}
      {step === 'failed' && <p className="text-[14px] text-ink-2">The provider declined the payment. Nothing was charged and no access was added.</p>}
      {step === 'review' && p.price > 0 && <button onClick={() => finish(false)} className={cx('mt-2 text-[12px] text-ink-3 underline cursor-pointer', focusRing)}>Prototype: simulate a declined payment</button>}
    </Modal>
  );
}
const PROTO_NOTE = 'Prototype — no card details are collected and nothing is charged.';

/* ======================= 8 · Wishlist ======================= */
export function Wishlist() {
  const { wish, setWish, go, toast, owned } = useCp();
  const [buy, setBuy] = useState<Product | null>(null);
  return (
    <div>
      <PageHead back={{ label: 'Explore Exams', onClick: () => go({ page: 'explore' }) }} title="Wishlist" meta={<SampleTag />} description="Exams you’ve saved for later. Prices can change." />
      {!wish.length ? <EmptyState icon="heart" title="Your wishlist is empty" body="Save exams from Explore to compare them later." action={<Button onClick={() => go({ page: 'explore' })}>Explore Exams</Button>} /> : (
        <div className="space-y-3">{wish.map((w) => { const p = productOf(w.productId); const own = owned(p.id); return (
          <div key={w.productId} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
            <ProductIcon p={p} />
            <div className="min-w-0 flex-1"><button onClick={() => go({ page: 'product', id: p.id })} className={cx('text-start text-[15px] font-semibold hover:underline cursor-pointer', focusRing)}>{p.title}</button><p className="text-[13px] text-ink-2">{academyOf(p.academyId).name}</p><p className="mt-0.5 text-[12px] text-ink-3">Added {fmtD(w.added)}</p></div>
            <div className="text-end"><p className="text-[16px] font-semibold tabular">{usd(p.price)}</p><p className="text-[12px]">{p.couponEligible && p.price > 0 ? <span className="text-success-700">Coupon eligible</span> : <span className="text-ink-3">No discount</span>}</p><p className="text-[12px]">{p.availability === 'Available' ? <Badge tone="success">Available</Badge> : <Badge tone="warning">Coming soon</Badge>}</p></div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto"><Button size="sm" variant="ghost" onClick={() => go({ page: 'product', id: p.id })}>View details</Button><Button size="sm" variant="outline" onClick={() => { setWish((x) => x.filter((y) => y.productId !== p.id)); toast({ tone: 'success', title: 'Removed from wishlist' }); }}>Remove</Button>{own ? <Badge tone="success">Owned</Badge> : <Button size="sm" disabled={p.availability !== 'Available'} onClick={() => setBuy(p)}>{p.price === 0 ? 'Get free access' : 'Purchase'}</Button>}</div>
          </div>); })}</div>
      )}
      {buy && <Checkout p={buy} open onClose={() => setBuy(null)} />}
    </div>
  );
}
export { CERTS, TAXONOMY };
