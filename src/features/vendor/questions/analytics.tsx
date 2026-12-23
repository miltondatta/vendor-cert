/* VCS · M8 · Question analytics (37), quality overview (38) and usage overview (39). Quality figures are indicators for a human to check, not judgments. */
import { useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Skeleton, cx, focusRing } from '@/components/ui';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { KpiTile } from '@/features/admin/operations/kit';
import { PageHead, Panel, VLoadError, fmtD, useLoading } from '@/features/vendor/organization/kit';
import { useQuestionUses } from '@/features/vendor/questions/usage';
import { ecur } from '@/data/domain/vendorExaminations';
import { DUPLICATES, QTYPES, TODAY, addDays, cur, personName, type Question } from '@/data/domain/vendorQuestions';
import { AN_TABS, QBadge, QmTabs, TypeTag, excerpt, useQm } from '@/features/vendor/questions/kit';

const sel = cx('h-9 rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing);
function useFiltered() {
  const { questions, banks } = useQm();
  const [bank, setBank] = useState('');
  const [type, setType] = useState('');
  const [range, setRange] = useState('');
  const rows = questions.filter((q) => (!bank || q.bankId === bank) && (!type || q.type === type) && (!range || q.created >= addDays(TODAY, -Number(range))));
  const bar = (
    <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Analytics filters">
      <select aria-label="Bank" value={bank} onChange={(e) => setBank(e.target.value)} className={sel}><option value="">All banks</option>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} className={sel}><option value="">All types</option>{QTYPES.map((t) => <option key={t.id} value={t.id}>{t.short}</option>)}</select>
      <select aria-label="Created" value={range} onChange={(e) => setRange(e.target.value)} className={sel}><option value="">All time</option><option value="30">Created in last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select>
      {(bank || type || range) && <Button size="sm" variant="ghost" onClick={() => { setBank(''); setType(''); setRange(''); }}>Clear filters</Button>}
      <span className="ms-auto text-[13px] text-ink-3" aria-live="polite">{rows.length} questions</span>
    </div>
  );
  return { rows, bar };
}
const count = <T,>(xs: T[], k: (x: T) => string) => Object.entries(xs.reduce<Record<string, number>>((a, x) => ((a[k(x)] = (a[k(x)] ?? 0) + 1), a), {})).map(([k2, v]) => ({ k: k2, v })).sort((a, b) => b.v - a.v);

/* ---------------- 37 · analytics ---------------- */
export function AnalyticsPage() {
  const { go, dataMode } = useQm();
  const busy = useLoading('qm-an');
  const { rows, bar } = useFiltered();
  if (dataMode === 'error') return <><PageHead title="Question analytics" /><VLoadError what="question analytics" onRetry={() => go({ page: 'qm', view: 'analytics' })} /></>;
  const approvedish = rows.filter((q) => q.status === 'Approved' || q.status === 'Published');
  const times = rows.flatMap((q) => { const s = [...q.review].reverse(); const out: number[] = []; let start: string | null = null; s.forEach((r) => { if (r.kind === 'Submitted' || r.kind === 'Resubmitted') start = r.at; if ((r.kind === 'Approved' || r.kind === 'Rejected' || r.kind === 'Changes requested') && start) { out.push((Date.parse(r.at) - Date.parse(start)) / 864e5); start = null; } }); return out; });
  const avg = times.length ? (times.reduce((a, b) => a + b, 0) / times.length).toFixed(1) : '—';
  const DIFFS = ['Easy', 'Medium', 'Hard'];
  const byDiff = DIFFS.map((d) => rows.filter((q) => cur(q).meta.difficulty === d));
  const byType = QTYPES.map((t) => ({ k: t.short, v: rows.filter((q) => q.type === t.id).length, icon: <Icon name={t.icon as IconName} size={13} className="text-ink-3" /> })).filter((x) => x.v);
  const authors = count(rows, (q) => q.authorId).map(({ k }) => { const mine = rows.filter((q) => q.authorId === k); const ap = mine.filter((q) => q.status === 'Approved' || q.status === 'Published').length; const rj = mine.filter((q) => q.status === 'Rejected').length; return { id: k, total: mine.length, ap, rj, rate: mine.length ? Math.round((ap / mine.length) * 100) : 0 }; });
  return (
    <>
      <PageHead title="Question analytics" description="Volume, approval and review speed across your question banks." />
      <QmTabs tabs={AN_TABS} value="analytics" />
      {bar}
      {!rows.length && !busy ? <EmptyState icon="chart" title="No questions match these filters" /> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile loading={busy} label="Questions" value={rows.length} icon="book" />
          <KpiTile loading={busy} label="Approved or published" value={approvedish.length} icon="check-circle" tone="success" hint={rows.length ? `${Math.round((approvedish.length / rows.length) * 100)}% of questions` : undefined} />
          <KpiTile loading={busy} label="Rejected" value={rows.filter((q) => q.status === 'Rejected').length} icon="x-circle" tone="error" />
          <KpiTile loading={busy} label="Average review time" value={avg === '—' ? avg : `${avg} days`} icon="clock" tone="info" hint={`From submission to decision · ${times.length} reviews`} />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <ChartCard title="By difficulty" subtitle="Questions and approvals" legend={[{ name: 'All questions', color: SERIES[0] }, { name: 'Approved or published', color: SERIES[1] }]} table={{ head: ['Difficulty', 'Questions', 'Approved or published'], rows: DIFFS.map((d, i) => [d, byDiff[i].length, byDiff[i].filter((q) => q.status === 'Approved' || q.status === 'Published').length]) }}>
            {busy ? <Skeleton className="h-48 w-full" /> : <GroupedBars labels={DIFFS} series={[{ name: 'All questions', color: SERIES[0], values: byDiff.map((x) => x.length) }, { name: 'Approved or published', color: SERIES[1], values: byDiff.map((x) => x.filter((q) => q.status === 'Approved' || q.status === 'Published').length) }]} />}
          </ChartCard>
          <ChartCard title="By question type" table={{ head: ['Type', 'Questions'], rows: byType.map((t) => [t.k, t.v]) }}>{busy ? <Skeleton className="h-48 w-full" /> : <HBarList items={byType} />}</ChartCard>
          <ChartCard title="By subject" table={{ head: ['Subject', 'Questions'], rows: count(rows, (q) => cur(q).meta.subject).map((s) => [s.k, s.v]) }}>{busy ? <Skeleton className="h-48 w-full" /> : <HBarList items={count(rows, (q) => cur(q).meta.subject).slice(0, 8)} />}</ChartCard>
          <Panel title="By author" pad={false}>{busy ? <div className="p-5"><Skeleton className="h-40 w-full" /></div> :
            <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-4 py-2 text-start font-semibold">Author</th><th className="px-4 py-2 text-end font-semibold">Questions</th><th className="px-4 py-2 text-end font-semibold">Approved</th><th className="px-4 py-2 text-end font-semibold">Rejected</th><th className="px-4 py-2 text-end font-semibold">Approval share</th></tr></thead>
              <tbody>{authors.map((a) => <tr key={a.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2"><button onClick={() => go({ page: 'qm', view: 'questions', filter: { author: a.id } })} className={cx('hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{personName(a.id)}</button></td><td className="px-4 py-2 text-end tabular">{a.total}</td><td className="px-4 py-2 text-end tabular">{a.ap}</td><td className="px-4 py-2 text-end tabular">{a.rj}</td><td className="px-4 py-2 text-end tabular">{a.rate}%</td></tr>)}</tbody></table></div>}</Panel>
        </div>
      </>}
    </>
  );
}

/* ---------------- 38 · quality overview ---------------- */
type Ind = { id: string; label: string; icon: IconName; desc: string; rows: Question[]; note?: (q: Question) => string };
export function QualityPage() {
  const { questions, go } = useQm();
  const busy = useLoading('qm-qual');
  const live = questions.filter((q) => q.status !== 'Archived');
  const len = (q: Question) => (q.type === 'scenario' ? cur(q).content.scenario?.body.length ?? 0 : cur(q).content.text.length);
  const IND: Ind[] = [
    { id: 'dup', label: 'Possible duplicates', icon: 'copy', desc: 'Questions whose text closely matches another question.', rows: live.filter((q) => DUPLICATES[q.id]), note: (q) => `Similar to ${DUPLICATES[q.id]}` },
    { id: 'expl', label: 'Missing explanation', icon: 'book', desc: 'Candidates won’t see why the answer is correct.', rows: live.filter((q) => !cur(q).content.explanation.trim()) },
    { id: 'ref', label: 'Missing references', icon: 'link', desc: 'No source cited for the correct answer.', rows: live.filter((q) => !cur(q).content.references.length) },
    { id: 'short', label: 'Unusually short text', icon: 'type', desc: 'Under 45 characters — may lack context.', rows: live.filter((q) => len(q) < 45), note: (q) => `${len(q)} characters` },
    { id: 'long', label: 'Unusually long text', icon: 'file', desc: 'Over 220 characters for a non-scenario question — may be hard to read in time.', rows: live.filter((q) => q.type !== 'scenario' && q.type !== 'essay' && len(q) > 220), note: (q) => `${len(q)} characters` },
    { id: 'meta', label: 'Incomplete metadata', icon: 'tags', desc: 'No tags, or no topic recorded.', rows: live.filter((q) => !cur(q).meta.tags.length || !cur(q).meta.topic.trim()) },
  ];
  const [open, setOpen] = useState('dup');
  const cur0 = IND.find((i) => i.id === open)!;
  const months = Array.from({ length: 6 }, (_, i) => addDays(TODAY, -30 * (5 - i)).slice(0, 7));
  const rej = months.map((m) => questions.flatMap((q) => q.review).filter((r) => r.kind === 'Rejected' && r.at.startsWith(m)).length);
  const chg = months.map((m) => questions.flatMap((q) => q.review).filter((r) => r.kind === 'Changes requested' && r.at.startsWith(m)).length);
  const labels = months.map((m) => new Date(`${m}-15`).toLocaleDateString('en-GB', { month: 'short' }));
  return (
    <>
      <PageHead title="Quality overview" description="Indicators that may need a closer look. They’re automated hints for reviewers — not definitive judgments about a question." />
      <QmTabs tabs={AN_TABS} value="quality" />
      <div className="mb-4"><Alert tone="info" title="Indicators, not verdicts">Duplicate detection compares text only and isn’t AI-based in this prototype. A flagged question may be perfectly fine — a reviewer decides.</Alert></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{IND.map((i) => <button key={i.id} onClick={() => setOpen(i.id)} aria-pressed={open === i.id} className={cx('flex flex-col rounded-card border bg-surface p-3.5 text-start shadow-card cursor-pointer', focusRing, open === i.id ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-brand-200')}><span className="flex items-center gap-2 text-[12px] text-ink-3"><Icon name={i.icon} size={14} />{i.label}</span>{busy ? <Skeleton className="mt-1 h-7 w-10" /> : <span className="mt-1 text-[24px] font-semibold tabular">{i.rows.length}</span>}</button>)}</div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title={cur0.label} actions={<Badge tone="warning">Indicator</Badge>} pad={false}>
          <p className="border-b border-line px-5 py-2.5 text-[13px] text-ink-2">{cur0.desc}</p>
          {busy ? <div className="p-5"><Skeleton className="h-40 w-full" /></div> : cur0.rows.length ? <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">{cur0.rows.map((q) => <li key={q.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:gap-3"><button onClick={() => go({ page: 'qm', view: 'question', id: q.id })} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{q.id}</button><span className="min-w-0 flex-1 truncate text-[13px]">{excerpt(q, 90)}</span>{cur0.note && <span className="text-[12px] text-ink-3">{cur0.note(q)}</span>}<QBadge s={q.status} /></li>)}</ul>
            : <EmptyState compact icon="check-circle" title="Nothing flagged" />}
        </Panel>
        <ChartCard title="Rejection trend" subtitle="Review outcomes per month" legend={[{ name: 'Rejected', color: SERIES[0] }, { name: 'Changes requested', color: SERIES[1] }]} table={{ head: ['Month', 'Rejected', 'Changes requested'], rows: labels.map((l, i) => [l, rej[i], chg[i]]) }}>
          {busy ? <Skeleton className="h-48 w-full" /> : <LineMultiples labels={labels} panels={[{ name: 'Rejected', color: SERIES[0], values: rej }, { name: 'Changes requested', color: SERIES[1], values: chg }]} height={90} />}
        </ChartCard>
      </div>
    </>
  );
}

/* ---------------- 39 · usage overview ---------------- */
export function UsagePage() {
  const { questions, org, go } = useQm();
  const busy = useLoading('qm-usage');
  const { exams, usesOf, publishedUses } = useQuestionUses(); const usedIn = (q: Question) => new Set(usesOf(q.id).map((u) => u.examId)).size;
  const groups: { id: string; label: string; icon: IconName; rows: Question[]; desc: string }[] = [
    { id: 'used', label: 'Used in exams', icon: 'clipboard', rows: questions.filter((q) => usedIn(q)), desc: 'Referenced by at least one exam.' },
    { id: 'unused', label: 'Not used yet', icon: 'inbox', rows: questions.filter((q) => !usedIn(q) && (q.status === 'Approved' || q.status === 'Published')), desc: 'Approved or published, but no exam uses them.' },
    { id: 'multi', label: 'Used in several exams', icon: 'layers', rows: questions.filter((q) => usedIn(q) > 1), desc: 'Changes need extra care.' },
    { id: 'waiting', label: 'Awaiting review before use', icon: 'eye', rows: questions.filter((q) => q.status === 'In Review' || q.status === 'Changes Requested'), desc: 'Can’t be added to an exam until approved.' },
    { id: 'newer', label: 'Newer version than exam uses', icon: 'refresh', rows: questions.filter((q) => publishedUses(q.id).some((u) => u.v < cur(q).v)), desc: 'A published exam uses an older version; it isn’t updated automatically.' },
  ];
  const [open, setOpen] = useState('newer');
  const g = groups.find((x) => x.id === open)!;
  return (
    <>
      <PageHead title="Usage in exams" description="Which examinations use your questions, and in which version." />
      <QmTabs tabs={AN_TABS} value="usage" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{groups.map((x) => <KpiTile key={x.id} loading={busy} label={x.label} value={x.rows.length} icon={x.icon} tone={x.id === 'newer' ? 'warning' : x.id === 'waiting' ? 'info' : 'brand'} onClick={() => setOpen(x.id)} />)}</div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title={g.label} pad={false}><p className="border-b border-line px-5 py-2.5 text-[13px] text-ink-2">{g.desc}</p>
          {busy ? <div className="p-5"><Skeleton className="h-40 w-full" /></div> : g.rows.length ? <ul className="max-h-[440px] divide-y divide-line overflow-y-auto">{g.rows.map((q) => <li key={q.id} className="flex flex-col gap-1 px-5 py-3 md:flex-row md:items-center md:gap-3"><button onClick={() => go({ page: 'qm', view: 'question', id: q.id, filter: { tab: 'usage' } })} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{q.id}</button><span className="min-w-0 flex-1 truncate text-[13px]">{excerpt(q, 80)}</span><TypeTag t={q.type} /><span className="text-[12px] text-ink-3">{q.usage.length ? q.usage.map((u) => `${u.examId} v${u.v}`).join(', ') : '—'}</span>{g.id === 'newer' && <Badge tone="warning">latest v{cur(q).v}</Badge>}<QBadge s={q.status} /></li>)}</ul> : <EmptyState compact icon="check-circle" title="No questions in this group" />}
        </Panel>
        <Panel title="Examinations" pad={false}>{exams.length ? <ul className="divide-y divide-line">{exams.map((e) => { const n = questions.filter((q) => usesOf(q.id).some((u) => u.examId === e.id)).length; return <li key={e.id} className="px-5 py-3"><p className="text-[14px] font-medium">{ecur(e).cfg.basic.name || e.id}</p><p className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3"><span className="font-mono">{e.id}</span><Badge tone={e.status === 'Published' ? 'brand' : 'neutral'}>{e.status}</Badge><span>{!n && ecur(e).cfg.basic.type === 'random' ? 'Drawn from a pool' : `${n} question${n === 1 ? '' : 's'}`}</span></p></li>; })}</ul> : <EmptyState compact icon="clipboard" title="No exams yet" body="Create one in Examination Management." />}
          <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">Published exams pin the question version they were built with. New versions never change them automatically.</p></Panel>
      </div>
    </>
  );
}
