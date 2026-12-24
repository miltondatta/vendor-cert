/* VCS · M12 · Performance (KPIs, charts, domains, attempt analysis), Results & Reports (list, details, domain results, question review) and the readiness report. */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Modal, RadioGroup, SearchField, Select, cx } from '@/components/ui';
import { FormattedText } from '@/components/ui/formattedText';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { TabStrip } from '@/features/admin/core/kit';
import { AnswerReviewCard, useReviewItems } from '@/features/examination/answerReview';
import { MockIdentityPanel, isBlueprintMock, mockResultText } from '@/features/examination/mock';
import { QUESTIONS, READINESS_DISCLAIMER, TODAY, band, daysBetween, fmtD, fmtDT, leftOf, mins, productOf, productOfEnt, r1, readinessOf, reviewOf, scoreOf, statusOf, academyOf, type Attempt, type Entitlement } from '@/data/domain/candidate';
import { BandBadge, DList, Kpi, LoadError, PageHead, Panel, ReadinessDisclaimer, ResultBadge, SampleTag, entTitle, useCp, useLoading } from '@/features/candidate/portal/kit';
import { avg, scoredRows, submittedRows, type Row } from '@/features/candidate/portal/home';

/** Time taken: an attempt of under a minute rounds to 0, which `mins` would print as "Untimed". */
const taken = (m: number) => (m === 0 ? 'Under 1 min' : mins(m));

const RANGES = [{ value: 'all', label: 'All time' }, { value: '90', label: 'Last 90 days' }, { value: '30', label: 'Last 30 days' }];
const inRange = (iso: string, r: string) => r === 'all' || daysBetween(iso, TODAY) <= +r;
const short = (t: string) => t.split(' – ')[0];
const QS_NOTE = 'Question sets are untimed practice with no pass mark, so they’re reported separately and left out of averages, pass rate and readiness.';

/* ======================= 23–25 · Performance ======================= */
export function Performance() {
  const { ents, route, go, dataMode } = useCp();
  const loading = useLoading('perf');
  const [range, setRange] = useState('all');
  const [tab, setTab] = useState<'overview' | 'domains' | 'attempts'>((route.tab as 'overview') ?? 'overview');
  if (dataMode === 'error') return <><PageHead title="Performance" /><LoadError what="your performance data" /></>;
  const allRows = submittedRows(ents).filter((r) => inRange(r.a.submitted!, range));
  const rows = allRows.filter((r) => r.p.type !== 'Question set'); const qs = allRows.filter((r) => r.p.type === 'Question set');
  const inProg = ents.flatMap((e) => e.history.filter((a) => a.status === 'In progress'));
  if (!submittedRows(ents).length) return <><PageHead title="Performance" description="How your practice scores are developing." /><EmptyState icon="chart" title="No performance data yet" body={inProg.length ? 'You have an attempt in progress. Results appear here after you submit it.' : 'Results appear after your first submitted attempt.'} action={<Button onClick={() => go({ page: ents.length ? 'my-exams' : 'explore' })}>{ents.length ? 'Go to My Exams' : 'Explore Exams'}</Button>} /></>;
  const graded = rows.filter((r) => r.s.pass != null); const byEnt = groupBy(rows);
  const improvements = Object.values(byEnt).filter((xs) => xs.length > 1).map((xs) => xs[xs.length - 1].s.pct - xs[0].s.pct);
  const allotted = rows.filter((r) => r.p.duration).map((r) => (r.a.minutes / r.p.duration) * 100);
  return (
    <div>
      <PageHead title="Performance" meta={<SampleTag />} description="How your practice scores are developing across exams and domains."
        actions={<div className="w-44"><label htmlFor="perf-range" className="sr-only">Date range</label><Select id="perf-range" value={range} onChange={setRange} options={RANGES} /></div>} />
      <div className="mb-4"><TabStrip label="Performance views" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'chart' }, { value: 'domains', label: 'Domain performance', icon: 'target' }, { value: 'attempts', label: 'Attempt analysis', icon: 'layers' }]} /></div>
      {!rows.length && <div className="mb-4"><Alert tone="info" title="No scored attempts in this range">Choose a longer date range to see scores.</Alert></div>}
      {tab === 'overview' && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-7">
          <Kpi label="Total attempts" value={allRows.length} icon="clipboard" hint={`${inProg.length} more in progress`} loading={loading} />
          <Kpi label="Completed exams" value={new Set(allRows.map((r) => r.e.id)).size} icon="check-circle" tone="success" hint="With a submitted attempt" loading={loading} />
          <Kpi label="Average score" value={rows.length ? `${avg(rows.map((r) => r.s.pct))}%` : '—'} icon="chart" hint="Scored attempts" loading={loading} />
          <Kpi label="Highest score" value={rows.length ? `${Math.max(...rows.map((r) => r.s.pct))}%` : '—'} icon="award" tone="info" hint={rows.length ? short([...rows].sort((a, b) => b.s.pct - a.s.pct)[0].p.title) : undefined} loading={loading} />
          <Kpi label="Pass rate" value={graded.length ? `${Math.round((graded.filter((r) => r.s.pass).length / graded.length) * 100)}%` : '—'} icon="badge-check" tone="warning" hint={`${graded.filter((r) => r.s.pass).length} of ${graded.length} at or above pass mark`} loading={loading} />
          <Kpi label="Improvement trend" value={improvements.length ? `${improvements[0] >= 0 ? '+' : ''}${r1(avg(improvements))} pts` : '—'} icon="trending-up" tone="success" hint="First → latest, exams with 2+ attempts" loading={loading} />
          <Kpi label="Avg completion time" value={allotted.length ? `${Math.round(avg(allotted))}%` : '—'} icon="clock" tone="neutral" hint="Of the time allowed (timed exams)" loading={loading} />
        </div>
        <p className="mt-2 text-[12px] text-ink-3">All scored exams use the same percentage method (section % × published weight), so averages compare like with like. {QS_NOTE}</p>
        <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
          <ChartCard title="Score over time" subtitle="Each submitted scored attempt, %" table={{ head: ['Date', 'Exam', 'Attempt', 'Score'], rows: rows.map((r) => [fmtD(r.a.submitted), r.p.title, r.a.n, `${r.s.pct}%`]) }}>
            {rows.length > 1 ? <LineMultiples labels={rows.map((r) => fmtD(r.a.submitted).slice(0, 6))} format={(n) => `${n}%`} panels={[{ name: 'Score', color: SERIES[0], values: rows.map((r) => r.s.pct) }]} /> : <EmptyState compact icon="chart" title="Not enough attempts in this range" />}
          </ChartCard>
          <ChartCard title="Score by exam" subtitle="Best submitted attempt, %" table={{ head: ['Exam', 'Best', 'Attempts'], rows: Object.values(byEnt).map((xs) => [xs[0].p.title, `${Math.max(...xs.map((x) => x.s.pct))}%`, xs.length]) }}>
            <HBarList items={Object.values(byEnt).map((xs) => ({ k: short(xs[0].p.title), v: Math.max(...xs.map((x) => x.s.pct)) }))} format={(n) => `${n}%`} />
          </ChartCard>
        </div>
        <div className="mt-4"><ImprovementChart rows={rows} /></div>
        {qs.length > 0 && <div className="mt-4"><Panel title="Practice question sets (reported separately)"><ul className="space-y-1.5 text-[14px]">{qs.map((r) => <li key={r.a.id} className="flex flex-wrap justify-between gap-2"><span>{r.p.title} · {fmtD(r.a.submitted)}</span><span className="tabular">{r.s.correct}/{r.p.questions} correct ({r.s.pct}% weighted)</span></li>)}</ul><p className="mt-2 text-[12px] text-ink-3">{QS_NOTE}</p></Panel></div>}
      </>}
      {tab === 'domains' && <DomainPerformance rows={rows} />}
      {tab === 'attempts' && <AttemptAnalysis rows={rows} />}
    </div>
  );
}
const groupBy = (rows: Row[]) => rows.reduce<Record<string, Row[]>>((m, r) => ({ ...m, [r.e.id]: [...(m[r.e.id] ?? []), r] }), {});
function ImprovementChart({ rows }: { rows: Row[] }) {
  const g = Object.values(groupBy(rows)).slice(0, 4); const max = Math.max(1, ...g.map((xs) => xs.length));
  const labels = Array.from({ length: max }, (_, i) => `Attempt ${i + 1}`);
  return <ChartCard title="Improvement over attempts" subtitle="Score by attempt number, per exam" legend={g.map((xs, i) => ({ name: short(xs[0].p.title), color: SERIES[i] }))} table={{ head: ['Exam', ...labels], rows: g.map((xs) => [xs[0].p.title, ...labels.map((_, i) => (xs[i] ? `${xs[i].s.pct}%` : '—'))]) }}>
    <GroupedBars labels={labels} format={(n) => `${n}%`} series={g.map((xs, i) => ({ name: short(xs[0].p.title), color: SERIES[i], values: labels.map((_, j) => xs[j]?.s.pct ?? 0) }))} />
  </ChartCard>;
}
function DomainPerformance({ rows }: { rows: Row[] }) {
  const g = groupBy(rows);
  if (!rows.length) return <EmptyState icon="target" title="No domain data in this range" />;
  return <div className="space-y-4">{Object.values(g).map((xs) => { const first = xs[0], last = xs[xs.length - 1]; return (
    <Panel key={last.e.id} title={last.p.title} actions={<Badge tone="neutral">{xs.length} attempt{xs.length > 1 ? 's' : ''}</Badge>} pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-4 py-2 text-start font-semibold">Domain</th><th scope="col" className="px-4 py-2 text-end font-semibold">Weight</th><th scope="col" className="px-4 py-2 text-end font-semibold">Average score</th><th scope="col" className="px-4 py-2 text-end font-semibold">Latest</th><th scope="col" className="px-4 py-2 text-start font-semibold">Strength</th><th scope="col" className="px-4 py-2 text-end font-semibold">Improvement</th></tr></thead>
        <tbody>{last.s.domains.map((d, i) => { const av = avg(xs.map((x) => x.s.domains[i].pct)); const imp = r1(d.pct - first.s.domains[i].pct); return <tr key={d.name} className="border-b border-line/70 last:border-0"><td className="px-4 py-2.5 font-medium">{d.name}</td><td className="px-4 py-2.5 text-end tabular">{d.weight}%</td><td className="px-4 py-2.5 text-end tabular">{av}%</td><td className="px-4 py-2.5 text-end tabular">{d.pct}%</td><td className="px-4 py-2.5"><BandBadge pct={d.pct} /></td><td className={cx('px-4 py-2.5 text-end tabular', xs.length < 2 ? 'text-ink-3' : imp >= 0 ? 'text-success-700' : 'text-error-700')}>{xs.length < 2 ? '—' : `${imp >= 0 ? '+' : ''}${imp} pts`}</td></tr>; })}</tbody></table></div>
      <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">Strength uses your latest attempt: Strong ≥ 75%, Moderate 60–74%, Needs improvement &lt; 60%. Weighted domain scores add up to the overall score ({last.s.pct}%).</p>
    </Panel>); })}</div>;
}
function AttemptAnalysis({ rows }: { rows: Row[] }) {
  const g = groupBy(rows);
  if (!rows.length) return <EmptyState icon="layers" title="No attempts in this range" />;
  return <div className="space-y-4">{Object.values(g).map((xs) => { const p = xs[0].p; return (
    <Panel key={xs[0].e.id} title={p.title} pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-4 py-2 text-start font-semibold">Attempt</th><th scope="col" className="px-4 py-2 text-start font-semibold">Date</th><th scope="col" className="px-4 py-2 text-end font-semibold">Score</th><th scope="col" className="px-4 py-2 text-end font-semibold">Change</th><th scope="col" className="px-4 py-2 text-end font-semibold">Time used</th><th scope="col" className="px-4 py-2 text-end font-semibold">Accuracy</th><th scope="col" className="px-4 py-2 text-end font-semibold">Unanswered</th></tr></thead>
        <tbody>{xs.map((x, i) => { const ch = i ? r1(x.s.pct - xs[i - 1].s.pct) : null; return <tr key={x.a.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2.5 font-medium">#{x.a.n}</td><td className="px-4 py-2.5">{fmtD(x.a.submitted)}</td><td className="px-4 py-2.5 text-end tabular font-semibold">{x.s.pct}%</td><td className={cx('px-4 py-2.5 text-end tabular', ch == null ? 'text-ink-3' : ch >= 0 ? 'text-success-700' : 'text-error-700')}>{ch == null ? '—' : `${ch >= 0 ? '+' : ''}${ch}`}</td><td className="px-4 py-2.5 text-end">{x.a.minutes} of {p.duration} min</td><td className="px-4 py-2.5 text-end tabular">{Math.round((x.s.correct / x.a.answered) * 100)}%</td><td className="px-4 py-2.5 text-end tabular">{x.s.unanswered}</td></tr>; })}</tbody></table></div>
      <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">Accuracy = correct ÷ answered. The score also counts unanswered questions as zero, so it can be lower than accuracy. {leftOf(xs[0].e)} attempt{leftOf(xs[0].e) === 1 ? '' : 's'} left.</p>
    </Panel>); })}</div>;
}

/* ======================= 26 · Results list ======================= */
export function ResultsList() {
  const { ents, route, go, dataMode } = useCp();
  const loading = useLoading('res');
  const [q, setQ] = useState(''); const [exam, setExam] = useState(route.filter?.product ?? ''); const [res, setRes] = useState('');
  if (dataMode === 'error') return <><PageHead title="Results & Reports" /><LoadError what="your results" /></>;
  const all = [...submittedRows(ents)].reverse();
  const list = all.filter((r) => (!exam || r.p.id === exam) && (!q || `${r.p.title} ${academyOf(r.p.academyId).name} ${r.a.id}`.toLowerCase().includes(q.toLowerCase())) && (!res || (res === 'pass' ? r.s.pass === true : res === 'fail' ? r.s.pass === false : r.s.pass == null)));
  return (
    <div>
      <PageHead title="Results & Reports" meta={<SampleTag />} description="Every submitted attempt, with domain results and your readiness report." actions={<Button leftIcon="target" variant="outline" disabled={!scoredRows(ents).length} onClick={() => go({ page: 'readiness' })}>Readiness report</Button>} />
      {!all.length ? <EmptyState icon="file" title="No results yet" body="Results appear here after you submit an attempt." action={<Button onClick={() => go({ page: ents.length ? 'my-exams' : 'explore' })}>{ents.length ? 'Go to My Exams' : 'Explore Exams'}</Button>} /> : <>
        <div className="mb-3 flex flex-wrap gap-2"><SearchField value={q} onChange={setQ} placeholder="Search exam, Academy or attempt ID" className="w-full sm:w-72" /><div className="w-full sm:w-64"><label htmlFor="rs-exam" className="sr-only">Exam</label><Select id="rs-exam" value={exam} onChange={setExam} options={[{ value: '', label: 'All exams' }, ...[...new Set(all.map((r) => r.p.id))].map((id) => ({ value: id, label: productOf(id).title }))]} /></div><div className="w-full sm:w-48"><label htmlFor="rs-res" className="sr-only">Result</label><Select id="rs-res" value={res} onChange={setRes} options={[{ value: '', label: 'All results' }, { value: 'pass', label: 'Pass' }, { value: 'fail', label: 'Below pass mark' }, { value: 'practice', label: 'Practice (no pass mark)' }]} /></div></div>
        <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><table className="w-full min-w-[860px] text-[14px]"><caption className="sr-only">Submitted attempts</caption><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Exam', 'Academy', 'Attempt', 'Date', 'Score', 'Result', 'Duration'].map((h) => <th key={h} scope="col" className={cx('px-4 py-2.5 font-semibold', h === 'Score' ? 'text-end' : 'text-start')}>{h}</th>)}<th scope="col" className="px-4 py-2.5 text-end font-semibold">Action</th></tr></thead>
          <tbody>{loading ? <tr><td colSpan={8} className="px-4 py-6 text-center text-ink-3">Loading results…</td></tr> : list.length ? list.map((r) => <tr key={r.a.id} className="border-b border-line/70 last:border-0 hover:bg-surface-2/60"><td className="px-4 py-2.5 font-medium">{r.p.title}</td><td className="px-4 py-2.5 text-ink-2">{academyOf(r.p.academyId).name}</td><td className="px-4 py-2.5">#{r.a.n} of {r.e.attempts}</td><td className="px-4 py-2.5">{fmtD(r.a.submitted)}</td><td className="px-4 py-2.5 text-end tabular font-semibold">{r.s.pct}%</td><td className="px-4 py-2.5"><ResultBadge pass={r.s.pass} /></td><td className="px-4 py-2.5">{taken(r.a.minutes)}</td><td className="px-4 py-2.5 text-end"><span className="flex justify-end gap-1">{reviewAccess(r.e).ok && <Button size="sm" variant="ghost" onClick={() => go({ page: 'result', id: r.a.id, tab: 'review', filter: { ent: r.e.id } })}>Review answers</Button>}<Button size="sm" variant="ghost" onClick={() => go({ page: 'result', id: r.a.id, filter: { ent: r.e.id } })}>View</Button></span></td></tr>)
            : <tr><td colSpan={8}><EmptyState compact icon="search" title="No results match" action={<Button size="sm" variant="outline" onClick={() => { setQ(''); setExam(''); setRes(''); }}>Clear filters</Button>} /></td></tr>}</tbody></table></div>
        <p className="mt-2 text-[12px] text-ink-3">Attempts in progress appear here once submitted. Results stay in your history after access ends.</p>
      </>}
    </div>
  );
}

/* ======================= 27–29 · Result details, domain results, question review ======================= */
export function findAttempt(ents: Entitlement[], aid?: string, entId?: string) { for (const e of entId ? ents.filter((x) => x.id === entId) : ents) { const a = e.history.find((x) => x.id === aid); if (a) return { e, a, p: productOfEnt(e) }; } return null; }
export function reviewAccess(e: Entitlement) {
  const pol = reviewOf(e.productId);
  if (pol.mode === 'none') return { ok: false, why: 'The Academy doesn’t show answers for this exam.' };
  if (pol.duringAccessOnly && statusOf(e) === 'Expired') return { ok: false, why: `Answer review was available while your access was valid (until ${fmtD(e.expires)}). Your scores and domain results stay available.` };
  if (pol.mode === 'after-final' && leftOf(e) > 0) return { ok: false, why: `The Academy opens answer review after your final attempt. You have ${leftOf(e)} attempt${leftOf(e) === 1 ? '' : 's'} left (including any in progress).` };
  return { ok: true, why: '' };
}
export function ResultDetails({ id }: { id?: string }) {
  const { ents, route, go } = useCp();
  const [tab, setTab] = useState<'summary' | 'domains' | 'review'>((route.tab as 'summary') ?? 'summary');
  const f = findAttempt(ents, id, route.filter?.ent);
  const s = f ? scoreOf(f.p, f.a) : null;
  if (!f || !s) return <><PageHead title="Result not found" back={{ label: 'Results & Reports', onClick: () => go({ page: 'results' }) }} /><EmptyState icon="file" title={f ? (f.a.status === 'Submitted' ? 'This attempt is still being evaluated' : 'This attempt hasn’t been submitted yet') : 'This result isn’t in your account'} body={f ? (f.a.status === 'Submitted' ? 'Results appear once evaluation, including any manual review, is complete.' : 'Results appear once the attempt is submitted.') : 'You can only see results for your own attempts.'} action={<Button onClick={() => go({ page: 'results' })}>Back to results</Button>} /></>;
  const { e, a, p } = f; const access = reviewAccess(e); const isQs = p.type === 'Question set';
  const mock = isBlueprintMock(p.id, e.version.v);
  return (
    <div>
      <PageHead back={{ label: 'Results & Reports', onClick: () => go({ page: 'results' }) }} title={`${p.title}`} meta={<>{mock && <Badge tone="info">Mock result</Badge>}<ResultBadge pass={s.pass} /></>} description={`${academyOf(p.academyId).name} · Attempt ${a.n} of ${e.attempts} · ${fmtDT(a.submitted)}`}
        actions={<>{access.ok && tab !== 'review' && <Button leftIcon="eye" onClick={() => setTab('review')}>Review answers</Button>}{!isQs && <Button variant="outline" leftIcon="target" onClick={() => go({ page: 'readiness', id: e.id })}>Readiness report</Button>}<Button variant="ghost" onClick={() => go({ page: 'exam', id: e.id })}>Exam details</Button></>} />
      <div className="mb-4"><TabStrip label="Result views" value={tab} onChange={setTab} tabs={[{ value: 'summary', label: 'Summary', icon: 'file' }, { value: 'domains', label: 'Domain results', icon: 'target' }, { value: 'review', label: 'Question review', icon: access.ok ? 'eye' : 'lock' }]} /></div>
      {mock && <MockIdentityPanel productId={p.id} v={e.version.v} stage="result" className="mb-4" />}
      {tab === 'summary' && <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Score summary">
          <div className="flex flex-wrap items-center gap-6"><div className="relative flex h-32 w-32 items-center justify-center"><svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true"><circle cx="18" cy="18" r="15.9" fill="none" stroke="#E2E8F0" strokeWidth="3" /><circle cx="18" cy="18" r="15.9" fill="none" stroke={s.pass === false ? '#D97706' : '#0D9488'} strokeWidth="3" strokeDasharray={`${s.pct} 100`} strokeLinecap="round" /></svg><div className="text-center"><p className="text-[26px] font-semibold tabular">{s.pct}%</p><p className="text-[11px] text-ink-3">{isQs ? 'weighted' : 'total score'}</p></div></div>
            <div className="min-w-0 flex-1"><DList rows={[['Total score', `${s.pct}% (weighted)`], ['Result', s.pass == null ? 'Practice — no pass mark' : mock ? mockResultText(s.pass, p.passMark!) : s.pass ? `Pass (pass mark ${p.passMark}%)` : `Below the ${p.passMark}% pass mark by ${r1(p.passMark! - s.pct)} pts`], ['Time taken', `${taken(a.minutes)}${p.duration ? ` of ${mins(p.duration)}` : ''}`], ['Exam version', `${e.version.id} v${e.version.v}`]]} /></div></div>
          <div className="mt-5 grid grid-cols-3 gap-3 text-center">{[['Correct', s.correct, 'text-success-700'], ['Incorrect', s.incorrect, 'text-error-700'], ['Unanswered', s.unanswered, 'text-ink-2']].map(([l, v, c]) => <div key={l as string} className="rounded-control border border-line p-3"><p className={cx('text-[22px] font-semibold tabular', c as string)}>{v}</p><p className="text-[12px] text-ink-3">{l} of {p.questions}</p></div>)}</div>
        </Panel>
        <div className="space-y-4">
          <Panel title="How this was scored"><p className="text-[13px] text-ink-2">{mock ? 'Each certification domain’s percentage correct is multiplied by its domain weight and added up. Every question counts equally within its domain. Unanswered questions score zero.' : 'Each section’s percentage correct is multiplied by its published weight and added up. Unanswered questions score zero.'}</p></Panel>
          {!isQs && <ReadinessDisclaimer />}
        </div>
      </div>}
      {tab === 'domains' && <Panel title="Domain-level results" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-4 py-2 text-start font-semibold">Domain</th><th scope="col" className="px-4 py-2 text-end font-semibold">Weight</th><th scope="col" className="px-4 py-2 text-end font-semibold">Score</th><th scope="col" className="px-4 py-2 text-end font-semibold">Contribution</th><th scope="col" className="px-4 py-2 text-start font-semibold">Status</th><th scope="col" className="px-4 py-2 text-start font-semibold">Recommendation</th></tr></thead>
          <tbody>{s.domains.map((d) => <tr key={d.name} className="border-b border-line/70"><td className="px-4 py-2.5 font-medium">{d.name}</td><td className="px-4 py-2.5 text-end tabular">{d.weight}%</td><td className="px-4 py-2.5 text-end tabular">{d.correct}/{d.total} · {d.pct}%</td><td className="px-4 py-2.5 text-end tabular">{r1((d.pct * d.weight) / 100)} pts</td><td className="px-4 py-2.5"><BandBadge pct={d.pct} /></td><td className="px-4 py-2.5 text-[13px] text-ink-2">{band(d.pct) === 'Strong' ? 'Maintain with light review.' : band(d.pct) === 'Moderate' ? 'Revise weaker topics and practise timed questions.' : 'Prioritise this domain before your next attempt.'}</td></tr>)}
            <tr className="bg-surface-2 font-semibold"><td className="px-4 py-2.5">Total</td><td className="px-4 py-2.5 text-end tabular">100%</td><td className="px-4 py-2.5 text-end tabular">{s.correct}/{p.questions}</td><td className="px-4 py-2.5 text-end tabular">{s.pct} pts</td><td colSpan={2} className="px-4 py-2.5 text-[12px] font-normal text-ink-3">Contributions add up to the total score (rounded to 0.1).</td></tr></tbody></table></div>
      </Panel>}
      {tab === 'review' && <QuestionReview e={e} a={a} ok={access.ok} why={access.why} />}
    </div>
  );
}
function QuestionReview({ e, a, ok, why }: { e: Entitlement; a: Attempt; ok: boolean; why: string }) {
  const { go } = useCp();
  const p = productOfEnt(e); const pol = reviewOf(e.productId); const items = QUESTIONS[p.id] ?? [];
  const [only, setOnly] = useState<'all' | 'wrong'>('all'); const own = useReviewItems(e, a);
  if (!ok) return <Panel title="Question review"><EmptyState icon="lock" title="Question review isn’t available" body={why} action={<Button variant="outline" onClick={() => go({ page: 'result', id: a.id, tab: 'domains', filter: { ent: e.id } })}>See domain results</Button>} /><p className="mt-2 text-center text-[12px] text-ink-3">Academy setting: {pol.label}</p></Panel>;
  if (own) {
    const n = (...st: string[]) => own.filter((x) => st.includes(x.state)).length;
    const list = own.filter((x) => only === 'all' || !['correct', 'earlier'].includes(x.state));
    return (
      <Panel title="Question review" actions={<div className="w-52"><label htmlFor="qr-f" className="sr-only">Show</label><Select id="qr-f" value={only} onChange={(v) => setOnly(v as 'all')} options={[{ value: 'all', label: `All questions (${own.length})` }, { value: 'wrong', label: 'Incorrect & unanswered' }]} /></div>}>
        <div className="flex flex-wrap items-center gap-2"><Badge tone="success" dot>{n('correct')} correct</Badge>{n('partial') > 0 && <Badge tone="warning" dot>{n('partial')} partly correct</Badge>}<Badge tone="error" dot>{n('incorrect')} incorrect</Badge><Badge tone="neutral" dot>{n('unanswered')} unanswered</Badge><span className="text-[13px] text-ink-3">{pol.label}</span></div>
        {list.length ? <ol className="mt-4 space-y-4">{list.map((x) => { const sample = items.find((y) => y.n === x.q.n); return <AnswerReviewCard key={x.q.n} item={x} restricted={sample?.restricted} justification={sample && sample.text === x.q.text ? sample.explanation : undefined} />; })}</ol> : <EmptyState compact icon="check-circle" title="Nothing to correct" body="You answered every question correctly." />}
      </Panel>
    );
  }
  if (!items.length) return <Panel title="Question review"><EmptyState icon="file" title="No answers recorded for this attempt" body="The prototype keeps answers for attempts taken in the exam room. Take the exam again to review your answers." /></Panel>;
  const shown = items.filter((q) => only === 'all' || q.restricted || q.response !== q.answer);
  return (
    <Panel title="Question review" actions={<div className="w-44"><label htmlFor="qr-f" className="sr-only">Show</label><Select id="qr-f" value={only} onChange={(v) => setOnly(v as 'all')} options={[{ value: 'all', label: 'All sample items' }, { value: 'wrong', label: 'Incorrect & unanswered' }]} /></div>}>
      <Alert tone="info" title="Review follows the Academy’s settings">{pol.label} This prototype shows {items.length} sample items of {p.questions}.</Alert>
      <ol className="mt-4 space-y-3">{shown.map((q) => q.restricted ? (
        <li key={q.n} className="rounded-control border border-dashed border-line bg-surface-2 p-4"><p className="flex items-center gap-2 text-[14px] font-medium"><Icon name="lock" size={15} className="text-ink-3" />Question {q.n} · restricted by the Academy</p><p className="mt-1 text-[13px] text-ink-3">This secure item counts toward your score, but its content, your answer and the correct answer aren’t shown.</p></li>
      ) : (
        <li key={q.n} className="rounded-control border border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[12px] font-semibold text-ink-3">Question {q.n}</p>{q.response == null ? <Badge tone="neutral">Unanswered · 0 marks</Badge> : q.response === q.answer ? <Badge tone="success" dot>Correct · 1 mark</Badge> : <Badge tone="error" dot>Incorrect · 0 marks</Badge>}</div>
          <p className="mt-1 text-[15px] font-medium">{q.text}</p>
          <ul className="mt-2 space-y-1">{q.options.map((o, i) => <li key={o} className={cx('flex items-center gap-2 rounded-control border px-3 py-1.5 text-[14px]', i === q.answer ? 'border-success/40 bg-success-50' : i === q.response ? 'border-error/40 bg-error-50' : 'border-line')}><span className="w-5 font-semibold text-ink-3">{String.fromCharCode(65 + i)}</span><span className="flex-1">{o}</span>{i === q.answer && <span className="text-[12px] font-medium text-success-700">Correct answer</span>}{i === q.response && i !== q.answer && <span className="text-[12px] font-medium text-error-700">Your answer</span>}{i === q.response && i === q.answer && <span className="text-[12px] font-medium text-success-700">· Your answer</span>}</li>)}</ul>
          <div className="mt-2 rounded-control bg-surface-2 px-3 py-2 text-[13px] text-ink-2"><b>Explanation</b><FormattedText text={q.explanation} className="mt-1" /></div>
        </li>))}</ol>
    </Panel>
  );
}

/* ======================= 30 · Readiness report ======================= */
export function ReadinessReport({ id }: { id?: string }) {
  const { ents, go, toast, profile, goal } = useCp();
  const options = ents.filter((e) => productOfEnt(e).type !== 'Question set' && e.history.some((a) => a.status === 'Submitted'));
  const [eid, setEid] = useState(id && options.some((o) => o.id === id) ? id : (options.find((o) => o.productId === goal?.examId) ?? options[0])?.id ?? '');
  const [print, setPrint] = useState(false); const [share, setShare] = useState(false);
  const e = options.find((o) => o.id === eid);
  const data = useMemo(() => { if (!e) return null; const p = productOfEnt(e); const rs = scoredRows([e]); const last = rs[rs.length - 1]; return { p, rs, last, ready: readinessOf(p, e)! }; }, [e]);
  if (!e || !data) return <><PageHead title="Readiness report" back={{ label: 'Results & Reports', onClick: () => go({ page: 'results' }) }} /><EmptyState icon="target" title="No readiness report yet" body="A readiness estimate needs at least one submitted mock or readiness attempt." action={<Button onClick={() => go({ page: 'my-exams' })}>Go to My Exams</Button>} /><div className="mt-4"><ReadinessDisclaimer /></div></>;
  const { p, rs, last, ready } = data;
  const strengths = last.s.domains.filter((d) => d.pct >= 75); const weak = [...last.s.domains].filter((d) => d.pct < 75).sort((a, b) => a.pct - b.pct);
  const trend = rs.length > 1 ? r1(last.s.pct - rs[0].s.pct) : null;
  const steps = [weak[0] && `Plan two focused sessions on ${weak[0].name} (${weak[0].pct}%).`, leftOf(e) > 0 ? `Use your remaining ${leftOf(e)} attempt${leftOf(e) === 1 ? '' : 's'} before access ends on ${fmtD(e.expires)}.` : 'All attempts are used — review your domain results before buying more practice.', weak[1] && `Revise ${weak[1].name} with timed practice questions.`, 'Compare your next result with this report to track progress.'].filter(Boolean) as string[];
  const body = (printing: boolean) => <div className={cx('space-y-4', printing && 'text-[13px]')}>
    {printing && <div className="flex items-center justify-between border-b border-line pb-3"><div><p className="text-[16px] font-semibold">VCS readiness report</p><p className="text-[12px] text-ink-3">{profile.first} {profile.last} · generated {fmtD(TODAY)}</p></div><SampleTag /></div>}
    <div className="grid gap-4 [&>*]:min-w-0 md:grid-cols-3">
      <div className="rounded-card border border-line bg-surface p-4"><p className="text-[13px] text-ink-2">Overall readiness estimate</p><p className="mt-1 text-[32px] font-semibold tabular leading-none">{ready.value}%</p><p className="mt-1"><Badge tone={ready.value >= 70 ? 'success' : ready.value >= 60 ? 'warning' : 'error'}>{ready.label}</Badge></p><p className="mt-2 text-[12px] text-ink-3">60% latest score + 40% average of earlier attempts.</p></div>
      <div className="rounded-card border border-line bg-surface p-4"><p className="text-[13px] text-ink-2">Trend</p><p className={cx('mt-1 text-[28px] font-semibold tabular leading-none', trend == null ? 'text-ink-3' : trend >= 0 ? 'text-success-700' : 'text-error-700')}>{trend == null ? '—' : `${trend >= 0 ? '+' : ''}${trend} pts`}</p><p className="mt-2 text-[12px] text-ink-3">{trend == null ? 'One attempt so far.' : `From ${rs[0].s.pct}% (attempt 1) to ${last.s.pct}% (attempt ${last.a.n}).`}</p></div>
      <div className="rounded-card border border-line bg-surface p-4"><p className="text-[13px] text-ink-2">Academy pass mark</p><p className="mt-1 text-[28px] font-semibold tabular leading-none">{p.passMark}%</p><p className="mt-2 text-[12px] text-ink-3">Latest score {last.s.pct}% — {last.s.pass ? 'at or above' : `${r1(p.passMark! - last.s.pct)} pts below`} the practice pass mark.</p></div>
    </div>
    <div className="grid gap-4 [&>*]:min-w-0 md:grid-cols-2">
      <Panel title="Strengths">{strengths.length ? <ul className="space-y-2 text-[14px]">{strengths.map((d) => <li key={d.name} className="flex justify-between gap-2"><span>{d.name}</span><b className="tabular">{d.pct}%</b></li>)}</ul> : <p className="text-[14px] text-ink-3">No domain at 75% or above yet.</p>}</Panel>
      <Panel title="Weak areas & priorities"><ol className="list-decimal space-y-2 ps-5 text-[14px]">{weak.map((d) => <li key={d.name}><span className="flex flex-wrap justify-between gap-2"><span>{d.name} <span className="text-ink-3">· {d.weight}% weight</span></span><span className="flex items-center gap-2"><b className="tabular">{d.pct}%</b><BandBadge pct={d.pct} /></span></span></li>)}</ol>{!weak.length && <p className="text-[14px] text-ink-3">No weak areas on your latest attempt.</p>}</Panel>
    </div>
    <Panel title="Attempt history" pad={false}><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-4 py-2 text-start font-semibold">Attempt</th><th scope="col" className="px-4 py-2 text-start font-semibold">Date</th><th scope="col" className="px-4 py-2 text-end font-semibold">Score</th>{last.s.domains.map((d) => <th key={d.name} scope="col" className="px-4 py-2 text-end font-semibold">{d.name.split(' ')[0]}…</th>)}</tr></thead><tbody>{rs.map((r) => <tr key={r.a.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2">#{r.a.n}</td><td className="px-4 py-2">{fmtD(r.a.submitted)}</td><td className="px-4 py-2 text-end font-semibold tabular">{r.s.pct}%</td>{r.s.domains.map((d) => <td key={d.name} className="px-4 py-2 text-end tabular">{d.pct}%</td>)}</tr>)}</tbody></table></div></Panel>
    <Panel title="Recommended next steps"><ul className="space-y-2 text-[14px]">{steps.map((s) => <li key={s} className="flex gap-2"><Icon name="arrow-right" size={15} className="mt-0.5 shrink-0 text-brand-dark" />{s}</li>)}</ul></Panel>
    <div role="note" className="flex items-start gap-2 rounded-control border border-warning/30 bg-warning-50 px-3 py-2.5 text-[13px] text-warning-700"><Icon name="alert" size={15} className="mt-0.5 shrink-0" /><p>{READINESS_DISCLAIMER}</p></div>
  </div>;
  return (
    <div>
      <PageHead back={{ label: 'Results & Reports', onClick: () => go({ page: 'results' }) }} title="Readiness report" meta={<SampleTag />} description={`${p.title} · ${academyOf(p.academyId).name} · based on ${rs.length} attempt${rs.length > 1 ? 's' : ''}`}
        actions={<><Button variant="outline" leftIcon="file" onClick={() => setPrint(true)}>Print preview</Button><Button variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Download simulated', body: `readiness-${p.id}-${TODAY}.pdf — no file was created in this prototype.` })}>Download</Button><Button variant="outline" leftIcon="link" onClick={() => setShare(true)}>Share</Button></>} />
      {options.length > 1 && <div className="mb-4 max-w-md"><label htmlFor="rd-exam" className="mb-1 block text-[13px] font-medium">Exam</label><Select id="rd-exam" value={eid} onChange={setEid} options={options.map((o) => ({ value: o.id, label: entTitle(o) }))} /></div>}
      {body(false)}
      <Modal open={print} onClose={() => setPrint(false)} size="lg" title="Print preview" icon="file" footer={<><Button variant="outline" onClick={() => setPrint(false)}>Close</Button><Button leftIcon="file" onClick={() => { setPrint(false); toast({ tone: 'info', title: 'Print simulated', body: 'Your browser’s print dialog would open here.' }); }}>Print</Button></>}><div className="rounded-control border border-line bg-white p-5">{body(true)}</div></Modal>
      <ShareReport open={share} onClose={() => setShare(false)} />
    </div>
  );
}
function ShareReport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useCp();
  const [who, setWho] = useState('link'); const [incl, setIncl] = useState({ domains: true, history: true, name: false });
  const [made, setMade] = useState(false);
  const close = () => { onClose(); setTimeout(() => setMade(false), 200); };
  return (
    <Modal open={open} onClose={close} title="Share readiness report" icon="link" footer={made ? <Button onClick={close}>Done</Button> : <><Button variant="outline" onClick={close}>Cancel</Button><Button onClick={() => { setMade(true); toast({ tone: 'success', title: 'Share link created (simulated)', body: 'Nothing was sent.' }); }}>Create link</Button></>}>
      {!made ? <div className="space-y-4">
        <RadioGroup name="share-who" value={who} onChange={setWho} options={[{ value: 'link', label: 'View-only link (expires in 7 days)' }, { value: 'mentor', label: 'Link for a mentor or employer (expires in 30 days)' }]} />
        <fieldset><legend className="mb-2 text-[13px] font-medium">Include</legend><div className="space-y-2"><Checkbox checked={incl.domains} onChange={(v) => setIncl({ ...incl, domains: v })} label="Domain results" /><Checkbox checked={incl.history} onChange={(v) => setIncl({ ...incl, history: v })} label="Attempt history" /><Checkbox checked={incl.name} onChange={(v) => setIncl({ ...incl, name: v })} label="My full name" description="Off by default. Your email and contact details are never included." /></div></fieldset>
        <Alert tone="info" title="Privacy">Shared reports never include questions, answers or payment details. You can revoke a link at any time.</Alert>
      </div> : <div className="space-y-3 text-[14px]"><p>Anyone with this link can view the report until it expires:</p><p className="break-all rounded-control border border-line bg-surface-2 px-3 py-2 font-mono text-[13px]">https://vcs.example/r/•••••••• (simulated)</p><p className="text-ink-2">Includes: {[incl.domains && 'domain results', incl.history && 'attempt history', incl.name ? 'your name' : 'no name'].filter(Boolean).join(', ')}.</p></div>}
    </Modal>
  );
}
