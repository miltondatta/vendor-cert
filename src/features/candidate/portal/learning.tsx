/* VCS · M12 · My Learning, Study Planner (dashboard, calendar month/week/day, session create/edit/details) and study goals. Local state only. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Modal, MultiSelect, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, SERIES } from '@/features/admin/core/charts';
import { Timeline } from '@/features/admin/operations/kit';
import { TODAY, addDays, daysBetween, fmtD, fmtDT, mins, productOf, r1, sectionsOf, statusOf, type Session } from '@/data/domain/candidate';
import { Bar, BandBadge, DList, Kpi, LoadError, PageHead, Panel, SampleTag, entTitle, useCp, useLoading } from '@/features/candidate/portal/kit';
import { avg, scoredRows, submittedRows } from '@/features/candidate/portal/home';

const hours = (m: number) => `${r1(m / 60)} h`;
const weekStart = (iso: string) => { const d = new Date(`${iso}T00:00Z`); const wd = (d.getUTCDay() + 6) % 7; return addDays(iso, -wd); };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/* ======================= 16 · My Learning ======================= */
export function MyLearning() {
  const { ents, sessions, goal, go, dataMode } = useCp();
  const loading = useLoading('learn');
  if (dataMode === 'error') return <><PageHead title="My Learning" /><LoadError what="your learning progress" /></>;
  const rows = scoredRows(ents); const all = submittedRows(ents);
  const done = sessions.filter((s) => s.done);
  const studyMin = done.reduce((a, s) => a + (s.actual ?? s.minutes), 0); const examMin = all.reduce((a, r) => a + r.a.minutes, 0);
  const latestByEnt = Object.values(rows.reduce<Record<string, (typeof rows)[number]>>((m, r) => ({ ...m, [r.e.id]: r }), {}));
  const weak = latestByEnt.flatMap((r) => r.s.domains.map((d) => ({ ...d, exam: r.p.title.split(' – ')[0], eid: r.e.id }))).filter((d) => d.pct < 75).sort((a, b) => a.pct - b.pct);
  if (!ents.length && !sessions.length) return <><PageHead title="My Learning" description="Your goals, preparation progress and study activity." /><EmptyState icon="book" title="Nothing to show yet" body="Your learning progress appears once you own an exam or plan a study session." action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => go({ page: 'explore' })}>Explore Exams</Button><Button variant="outline" onClick={() => go({ page: 'goals' })}>Set a study goal</Button></div>} /></>;
  const timeline = [...all.map((r) => ({ id: r.a.id, at: r.a.submitted!, actor: 'You', text: <>Submitted attempt {r.a.n} of <b>{r.p.title}</b> — {r.s.pct}%</>, icon: 'check-circle' as const, tone: 'success' as const })),
    ...done.map((s) => ({ id: s.id, at: `${s.date}T${s.start}`, actor: 'You', text: <>Completed study session “{s.title}” · {mins(s.actual ?? s.minutes)}</>, icon: 'book' as const, tone: 'brand' as const })),
    ...ents.filter((e) => e.history.some((a) => a.status === 'In progress')).map((e) => { const a = e.history.find((x) => x.status === 'In progress')!; return { id: a.id, at: a.started, actor: 'You', text: <>Started attempt {a.n} of <b>{entTitle(e)}</b></>, icon: 'clock' as const, tone: 'info' as const }; })]
    .sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 8).map((t) => ({ ...t, at: fmtDT(t.at) }));
  return (
    <div>
      <PageHead title="My Learning" meta={<SampleTag />} description="Your goals, preparation progress and study activity. Study materials stay with each vendor’s exam." actions={<Button variant="outline" leftIcon="calendar" onClick={() => go({ page: 'planner' })}>Study Planner</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Study hours (all time)" value={hours(studyMin + examMin)} icon="clock" hint={`${hours(studyMin)} sessions · ${hours(examMin)} in exams`} loading={loading} />
        <Kpi label="Completed activities" value={done.length + all.length} icon="check-circle" tone="success" hint={`${done.length} sessions · ${all.length} attempts`} loading={loading} />
        <Kpi label="Average score" value={rows.length ? `${avg(rows.map((r) => r.s.pct))}%` : '—'} icon="chart" tone="info" hint="Scored attempts" loading={loading} />
        <Kpi label="Weak domains" value={weak.filter((w) => w.pct < 60).length} icon="target" tone="error" hint="Below 60% on latest attempt" loading={loading} />
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Learning goal" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'goals' })}>{goal ? 'Edit goal' : 'Set goal'}</Button>}>
          {goal ? <GoalProgress /> : <EmptyState compact icon="target" title="No study goal" body="Set a target exam, date and weekly hours to track progress." action={<Button size="sm" onClick={() => go({ page: 'goals' })}>Set a goal</Button>} />}
        </Panel>
        <Panel title="Preparation progress by exam">
          <ul className="space-y-3">{ents.filter((e) => statusOf(e) !== 'Expired').map((e) => { const p = productOf(e.productId); const last = rows.filter((r) => r.e.id === e.id).slice(-1)[0]; const open = e.history.find((a) => a.status === 'In progress'); return <li key={e.id}><div className="flex flex-wrap items-center justify-between gap-2 text-[13px]"><button onClick={() => go({ page: 'exam', id: e.id })} className={cx('truncate text-start font-medium hover:underline cursor-pointer', focusRing)}>{p.title}</button><span className="text-ink-2">{open ? `Attempt ${open.n} · ${open.answered}/${p.questions}` : last ? `Latest ${last.s.pct}%` : p.type === 'Question set' && e.history.length ? 'Practice set done' : 'Not started'}</span></div><div className="mt-1"><Bar value={(e.history.filter((a) => a.status === 'Submitted').length / e.attempts) * 100} label={`${p.title} attempts used`} /></div><p className="mt-0.5 text-[12px] text-ink-3">{e.history.filter((a) => a.status === 'Submitted').length} of {e.attempts} attempts submitted</p></li>; })}</ul>
        </Panel>
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Weak domains & suggested revision" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'performance', tab: 'domains' })}>Domain performance</Button>}>
          {weak.length ? <ul className="space-y-3">{weak.slice(0, 5).map((w) => <li key={w.exam + w.name} className="rounded-control border border-line p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[14px] font-medium">{w.name}</p><span className="flex items-center gap-2 text-[13px]"><b className="tabular">{w.pct}%</b><BandBadge pct={w.pct} /></span></div><p className="text-[12px] text-ink-3">{w.exam} · {w.weight}% of the exam</p><p className="mt-1 text-[13px] text-ink-2">Suggested: review the vendor’s explanations for this section, then plan a {w.pct < 60 ? '90' : '60'}-minute focused session.</p><Button size="sm" variant="ghost" className="mt-1" onClick={() => go({ page: 'session-new', q: w.name })}>Plan a session</Button></li>)}</ul> : <EmptyState compact icon="check-circle" title="No weak domains" body="Domains below 75% on your latest attempt appear here." />}
        </Panel>
        <Panel title="Recent activity">{timeline.length ? <Timeline items={timeline} /> : <EmptyState compact icon="clock" title="No activity yet" />}</Panel>
      </div>
    </div>
  );
}
export function GoalProgress() {
  const { goal, ents, sessions } = useCp();
  if (!goal) return null;
  const p = productOf(goal.examId); const e = ents.find((x) => x.productId === goal.examId);
  const last = e ? scoredRows([e]).slice(-1)[0] : undefined;
  const ws = weekStart(TODAY); const wk = sessions.filter((s) => s.done && s.date >= ws && s.date <= addDays(ws, 6)).reduce((a, s) => a + (s.actual ?? s.minutes), 0);
  const left = daysBetween(TODAY, goal.date);
  return (
    <div className="space-y-3 text-[14px]">
      <p><b>{p.title}</b> · target {goal.target}% by {fmtD(goal.date)} <span className="text-ink-3">({left >= 0 ? `${left} days left` : 'date passed'})</span></p>
      <div><div className="flex justify-between text-[13px]"><span>Score toward target</span><span className="tabular">{last ? `${last.s.pct}% of ${goal.target}%` : 'No attempt yet'}</span></div><div className="mt-1"><Bar value={last ? (last.s.pct / goal.target) * 100 : 0} tone={last && last.s.pct >= goal.target ? 'success' : 'brand'} label="Score toward target" /></div></div>
      <div><div className="flex justify-between text-[13px]"><span>Study hours this week</span><span className="tabular">{hours(wk)} of {goal.hours} h</span></div><div className="mt-1"><Bar value={(wk / 60 / goal.hours) * 100} tone={wk / 60 >= goal.hours ? 'success' : 'warning'} label="Weekly study hours" /></div></div>
      {goal.domains.length > 0 && <p className="text-[13px] text-ink-2">Focus domains: {goal.domains.join(' · ')}</p>}
      <p className="text-[12px] text-ink-3">Progress toward a practice target. It doesn’t predict an official exam result.</p>
    </div>
  );
}

/* ======================= 17 · Planner dashboard ======================= */
export function PlannerDashboard() {
  const { sessions, ents, go, goal, dataMode, setSessions, toast } = useCp();
  const loading = useLoading('plan');
  if (dataMode === 'error') return <><PageHead title="Study Planner" /><LoadError what="your study plan" /></>;
  const ws = weekStart(TODAY); const week = sessions.filter((s) => s.date >= ws && s.date <= addDays(ws, 6));
  const today = sessions.filter((s) => s.date === TODAY).sort((a, b) => (a.start < b.start ? -1 : 1));
  const upcoming = sessions.filter((s) => !s.done && s.date > TODAY).sort((a, b) => (a.date + a.start < b.date + b.start ? -1 : 1));
  const completed = sessions.filter((s) => s.done).sort((a, b) => (a.date < b.date ? 1 : -1));
  const missed = sessions.filter((s) => !s.done && s.date < TODAY);
  const weeks = [-3, -2, -1, 0].map((k) => { const s0 = addDays(ws, k * 7); const xs = sessions.filter((s) => s.date >= s0 && s.date <= addDays(s0, 6)); return { label: fmtD(s0).slice(0, 6), plan: r1(xs.reduce((a, s) => a + s.minutes, 0) / 60), act: r1(xs.filter((s) => s.done).reduce((a, s) => a + (s.actual ?? s.minutes), 0) / 60) }; });
  const actions = <><Button variant="outline" leftIcon="calendar" onClick={() => go({ page: 'calendar' })}>Calendar</Button><Button variant="outline" leftIcon="target" onClick={() => go({ page: 'goals' })}>Study goals</Button><Button leftIcon="plus" onClick={() => go({ page: 'session-new' })}>New session</Button></>;
  if (!sessions.length) return <><PageHead title="Study Planner" description="Plan study sessions around your exams." actions={actions} /><EmptyState icon="calendar" title="No study plan yet" body="Create your first session or set a study goal. Plans stay in this prototype only." action={<Button onClick={() => go({ page: 'session-new' })}>Create a session</Button>} /></>;
  const SessionRow = ({ s }: { s: Session }) => <li><button onClick={() => go({ page: 'session', id: s.id })} className={cx('flex w-full items-center gap-3 rounded-control px-2 py-2 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><span className={cx('flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-control text-[11px] font-semibold leading-none', s.done ? 'bg-success-50 text-success-700' : 'bg-brand-50 text-brand-dark')}><span>{fmtD(s.date).slice(0, 2)}</span><span className="text-[11px] font-medium uppercase">{fmtD(s.date).slice(3, 6)}</span></span><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{s.title}</span><span className="block truncate text-[12px] text-ink-3">{s.start} · {mins(s.minutes)}{s.productId ? ` · ${productOf(s.productId).title.split(' – ')[0]}` : ''}</span></span>{s.done ? <Badge tone="success">Done</Badge> : s.date < TODAY ? <Badge tone="warning">Missed</Badge> : null}</button></li>;
  return (
    <div>
      <PageHead title="Study Planner" meta={<SampleTag label="Saved in this prototype only" />} description="Plan study sessions around your exams. Sessions and goals aren’t synced or sent anywhere." actions={actions} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="This week · planned" value={hours(week.reduce((a, s) => a + s.minutes, 0))} icon="calendar" hint={`${week.length} sessions`} loading={loading} />
        <Kpi label="This week · actual" value={hours(week.filter((s) => s.done).reduce((a, s) => a + (s.actual ?? s.minutes), 0))} icon="clock" tone="success" hint={goal ? `Goal ${goal.hours} h a week` : 'No weekly goal'} loading={loading} />
        <Kpi label="Upcoming sessions" value={upcoming.length} icon="arrow-right" tone="info" loading={loading} />
        <Kpi label="Missed sessions" value={missed.length} icon="alert" tone="warning" hint="Not marked done" loading={loading} />
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title={`Today · ${fmtD(TODAY)}`}>{today.length ? <ul className="space-y-2">{today.map((s) => <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-3"><div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{s.title}</p><p className="text-[12px] text-ink-3">{s.start} · {mins(s.minutes)} · {s.domain}</p></div>{s.done ? <Badge tone="success">Done</Badge> : <Button size="sm" variant="outline" onClick={() => { setSessions((xs) => xs.map((x) => (x.id === s.id ? { ...x, done: true, actual: x.minutes } : x))); toast({ tone: 'success', title: 'Session marked as done' }); }}>Mark done</Button>}<Button size="sm" variant="ghost" onClick={() => go({ page: 'session', id: s.id })}>Details</Button></li>)}</ul> : <EmptyState compact icon="calendar" title="Nothing planned today" action={<Button size="sm" onClick={() => go({ page: 'session-new' })}>Add a session</Button>} />}</Panel>
        <ChartCard title="Planned vs actual hours" subtitle="Last 4 weeks" legend={[{ name: 'Planned', color: SERIES[1] }, { name: 'Actual', color: SERIES[0] }]} table={{ head: ['Week of', 'Planned (h)', 'Actual (h)'], rows: weeks.map((w) => [w.label, w.plan, w.act]) }}>
          <GroupedBars labels={weeks.map((w) => w.label)} format={(n) => `${n} h`} series={[{ name: 'Planned', color: SERIES[1], values: weeks.map((w) => w.plan) }, { name: 'Actual', color: SERIES[0], values: weeks.map((w) => w.act) }]} />
        </ChartCard>
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <Panel title="Weekly progress"><ul className="grid grid-cols-7 gap-1 text-center">{DOW.map((d, i) => { const day = addDays(ws, i); const xs = sessions.filter((s) => s.date === day); const doneN = xs.filter((s) => s.done).length; return <li key={d} className={cx('rounded-control border p-1.5', day === TODAY ? 'border-brand bg-brand-50' : 'border-line')}><p className="text-[11px] text-ink-3">{d}</p><p className="text-[13px] font-semibold">{day.slice(8)}</p><p className="mt-1 text-[11px]">{xs.length ? `${doneN}/${xs.length}` : '–'}</p></li>; })}</ul><p className="mt-2 text-[12px] text-ink-3">Done / planned sessions per day.</p></Panel>
        <Panel title="Upcoming sessions">{upcoming.length ? <ul>{upcoming.slice(0, 5).map((s) => <SessionRow key={s.id} s={s} />)}</ul> : <EmptyState compact icon="calendar" title="No upcoming sessions" />}</Panel>
        <Panel title="Completed sessions">{completed.length ? <ul>{completed.slice(0, 5).map((s) => <SessionRow key={s.id} s={s} />)}</ul> : <EmptyState compact icon="check-circle" title="No completed sessions" />}</Panel>
      </div>
      {ents.some((e) => e.scheduled) && <p className="mt-3 text-[12px] text-ink-3">Scheduled exams also appear on the calendar.</p>}
    </div>
  );
}

/* ======================= 18–19 · Calendar (month / week / day) ======================= */
export function Calendar() {
  const { sessions, ents, route, go } = useCp();
  const [view, setView] = useState<'month' | 'week' | 'day'>((route.tab as 'month') ?? 'month');
  const [anchor, setAnchor] = useState(TODAY);
  const exams = ents.flatMap((e) => [...(e.scheduled ? [{ date: e.scheduled.date, time: e.scheduled.from, label: `Scheduled mock: ${entTitle(e).split(' – ')[0]}`, kind: 'exam' as const, go: () => go({ page: 'instructions', id: e.id }) }] : []), ...(statusOf(e) !== 'Expired' ? [{ date: e.expires, time: '23:59', label: `Access ends: ${entTitle(e).split(' – ')[0]}`, kind: 'deadline' as const, go: () => go({ page: 'exam', id: e.id }) }] : [])]);
  const evOn = (d: string) => [...sessions.filter((s) => s.date === d).map((s) => ({ date: d, time: s.start, label: s.title, kind: (s.done ? 'done' : 'session') as 'done' | 'session', minutes: s.minutes, go: () => go({ page: 'session', id: s.id }) })), ...exams.filter((x) => x.date === d).map((x) => ({ ...x, minutes: 0 }))].sort((a, b) => (a.time < b.time ? -1 : 1));
  const KIND = { session: 'bg-brand-50 text-brand-dark border-brand-200', done: 'bg-success-50 text-success-700 border-success/30', exam: 'bg-info-50 text-info-700 border-info/30', deadline: 'bg-warning-50 text-warning-700 border-warning/30' };
  const step = (n: number) => { if (view === 'day') setAnchor(addDays(anchor, n)); else if (view === 'week') setAnchor(addDays(anchor, 7 * n)); else { const d = new Date(`${anchor}T00:00Z`); d.setUTCMonth(d.getUTCMonth() + n, 1); setAnchor(d.toISOString().slice(0, 10)); } };
  const monthStart = `${anchor.slice(0, 7)}-01`; const gridStart = weekStart(monthStart);
  const title = view === 'month' ? new Date(`${monthStart}T00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : view === 'week' ? `Week of ${fmtD(weekStart(anchor))}` : new Date(`${anchor}T00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const Chip = ({ e }: { e: ReturnType<typeof evOn>[number] }) => <button onClick={e.go} className={cx('block w-full truncate rounded border px-1.5 py-0.5 text-start text-[11px] cursor-pointer', KIND[e.kind], focusRing)} title={e.label}>{e.time} {e.label}</button>;
  return (
    <div>
      <PageHead back={{ label: 'Study Planner', onClick: () => go({ page: 'planner' }) }} title="Calendar" meta={<SampleTag label="Saved in this prototype only" />} actions={<Button leftIcon="plus" onClick={() => go({ page: 'session-new', q: anchor })}>New session</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-control border border-line bg-surface p-0.5" role="group" aria-label="Calendar view">{(['month', 'week', 'day'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={cx('rounded-[6px] px-3 py-1.5 text-[13px] font-medium capitalize cursor-pointer', focusRing, view === v ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{v}</button>)}</div>
        <div className="flex items-center gap-1"><Button size="sm" variant="ghost" leftIcon="chevron-left" onClick={() => step(-1)} aria-label="Previous">Prev</Button><Button size="sm" variant="outline" onClick={() => setAnchor(TODAY)}>Today</Button><Button size="sm" variant="ghost" rightIcon="chevron-right" onClick={() => step(1)} aria-label="Next">Next</Button></div>
        <h2 className="text-[16px] font-semibold">{title}</h2>
        <ul className="ms-auto flex flex-wrap gap-2 text-[12px]">{([['session', 'Study session'], ['done', 'Completed'], ['exam', 'Scheduled exam'], ['deadline', 'Access ends']] as const).map(([k, l]) => <li key={k} className="inline-flex items-center gap-1"><span className={cx('h-3 w-3 rounded border', KIND[k])} />{l}</li>)}</ul>
      </div>
      {view === 'month' && <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><div className="grid min-w-[700px] grid-cols-7">{DOW.map((d) => <div key={d} className="border-b border-line bg-surface-2 px-2 py-1.5 text-[12px] font-semibold text-ink-3">{d}</div>)}
        {Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).filter((d, i) => i < 35 || d.slice(0, 7) === anchor.slice(0, 7)).map((d) => { const ev = evOn(d); const out = d.slice(0, 7) !== anchor.slice(0, 7); return <div key={d} className={cx('min-h-[96px] border-b border-e border-line p-1.5', out && 'bg-surface-2/60')}><button onClick={() => { setAnchor(d); setView('day'); }} className={cx('mb-1 flex h-6 w-6 items-center justify-center rounded-full text-[12px] cursor-pointer', focusRing, d === TODAY ? 'bg-brand-dark font-semibold text-white' : out ? 'text-ink-3' : 'text-ink hover:bg-surface-2')} aria-label={`Open ${fmtD(d)}`}>{+d.slice(8)}</button><div className="space-y-0.5">{ev.slice(0, 3).map((e, j) => <Chip key={j} e={e} />)}{ev.length > 3 && <button onClick={() => { setAnchor(d); setView('day'); }} className="text-[11px] text-ink-3 hover:underline cursor-pointer">+{ev.length - 3} more</button>}</div></div>; })}</div></div>}
      {view === 'week' && <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><div className="grid min-w-[760px] grid-cols-7">{DOW.map((d, i) => { const day = addDays(weekStart(anchor), i); const ev = evOn(day); return <div key={d} className="border-e border-line last:border-e-0"><button onClick={() => { setAnchor(day); setView('day'); }} className={cx('block w-full border-b border-line px-2 py-2 text-start cursor-pointer', focusRing, day === TODAY ? 'bg-brand-50' : 'bg-surface-2')}><span className="block text-[12px] text-ink-3">{d}</span><span className="text-[15px] font-semibold">{fmtD(day).slice(0, 6)}</span></button><div className="min-h-[260px] space-y-1 p-1.5">{ev.map((e, j) => <button key={j} onClick={e.go} className={cx('block w-full rounded border px-2 py-1.5 text-start text-[12px] cursor-pointer', KIND[e.kind], focusRing)}><span className="block font-semibold">{e.time}{e.minutes ? ` · ${mins(e.minutes)}` : ''}</span><span className="line-clamp-2">{e.label}</span></button>)}{!ev.length && <p className="px-1 pt-2 text-[12px] text-ink-3">Free</p>}</div></div>; })}</div></div>}
      {view === 'day' && <Panel title={title} actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => go({ page: 'session-new', q: anchor })}>Add on this day</Button>}>{evOn(anchor).length ? <ul className="space-y-2">{evOn(anchor).map((e, j) => <li key={j}><button onClick={e.go} className={cx('flex w-full items-center gap-3 rounded-control border px-3 py-2.5 text-start cursor-pointer', KIND[e.kind], focusRing)}><span className="w-14 shrink-0 text-[13px] font-semibold tabular">{e.time}</span><span className="min-w-0 flex-1 text-[14px]">{e.label}</span>{e.minutes ? <span className="text-[12px]">{mins(e.minutes)}</span> : null}</button></li>)}</ul> : <EmptyState compact icon="calendar" title="Nothing on this day" />}</Panel>}
    </div>
  );
}

/* ======================= 20 · Create / edit session ======================= */
export function SessionForm({ id }: { id?: string }) {
  const { sessions, setSessions, ents, go, toast, route } = useCp();
  const editing = id ? sessions.find((s) => s.id === id) : undefined;
  const preDate = route.q && /^\d{4}-\d{2}-\d{2}$/.test(route.q) ? route.q : '';
  const preDomain = route.q && !preDate ? route.q : '';
  const [f, setF] = useState<Session>(editing ?? { id: '', title: preDomain ? `Revise: ${preDomain}` : '', productId: '', domain: preDomain, date: preDate || addDays(TODAY, 1), start: '19:00', minutes: 60, notes: '', reminder: '30 min before', done: false });
  const [touched, setTouched] = useState(false);
  const owned = ents.filter((e) => statusOf(e) !== 'Expired');
  const domains = f.productId ? sectionsOf(productOf(f.productId)).map((s) => s.name) : [];
  const errs = { title: !f.title.trim() ? 'Enter a title.' : f.title.length > 80 ? 'Keep the title under 80 characters.' : '', date: !/^\d{4}-\d{2}-\d{2}$/.test(f.date) ? 'Enter a date.' : !editing && f.date < TODAY ? 'Choose today or a later date.' : '', start: !/^\d{2}:\d{2}$/.test(f.start) ? 'Enter a start time.' : '', minutes: f.minutes < 15 || f.minutes > 480 ? 'Duration must be 15–480 minutes.' : '' };
  const clash = sessions.find((s) => s.id !== f.id && s.date === f.date && s.start === f.start);
  const save = () => { setTouched(true); if (Object.values(errs).some(Boolean)) return; const nid = editing ? editing.id : `SS-${600 + sessions.length}`; setSessions((xs) => (editing ? xs.map((x) => (x.id === editing.id ? f : x)) : [...xs, { ...f, id: nid }])); toast({ tone: 'success', title: editing ? 'Session updated' : 'Session created', body: 'Saved in this prototype only.' }); go({ page: 'session', id: nid }); };
  const e = (k: keyof typeof errs) => (touched ? errs[k] || undefined : undefined);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead back={{ label: editing ? 'Session details' : 'Study Planner', onClick: () => go(editing ? { page: 'session', id: editing.id } : { page: 'planner' }) }} title={editing ? 'Edit study session' : 'Create study session'} description="Plan time for a topic or exam. Reminders are simulated in this prototype." />
      <Panel>
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="sm:col-span-2"><Field label="Session title" htmlFor="ss-title" required error={e('title')}><TextInput id="ss-title" value={f.title} invalid={!!e('title')} onChange={(x) => setF({ ...f, title: x.target.value })} placeholder="e.g. Variance analysis drill" /></Field></div>
          <Field label="Related exam" htmlFor="ss-exam" hint="Optional"><Select id="ss-exam" value={f.productId} onChange={(v) => setF({ ...f, productId: v, domain: '' })} options={[{ value: '', label: 'None' }, ...owned.map((x) => ({ value: x.productId, label: entTitle(x) }))]} /></Field>
          <Field label="Domain or topic" htmlFor="ss-domain" hint={f.productId ? 'Sections of the selected exam' : 'Type a topic'}>{f.productId ? <Select id="ss-domain" value={f.domain} onChange={(v) => setF({ ...f, domain: v })} options={[{ value: '', label: 'Choose a section' }, { value: 'All sections', label: 'All sections' }, ...domains.map((d) => ({ value: d, label: d }))]} /> : <TextInput id="ss-domain" value={f.domain} onChange={(x) => setF({ ...f, domain: x.target.value })} />}</Field>
          <Field label="Date" htmlFor="ss-date" required error={e('date')}><TextInput id="ss-date" type="date" value={f.date} invalid={!!e('date')} onChange={(x) => setF({ ...f, date: x.target.value })} /></Field>
          <Field label="Start time" htmlFor="ss-start" required error={e('start')} hint="Africa/Lagos time"><TextInput id="ss-start" type="time" value={f.start} invalid={!!e('start')} onChange={(x) => setF({ ...f, start: x.target.value })} /></Field>
          <Field label="Duration (minutes)" htmlFor="ss-min" required error={e('minutes')}><TextInput id="ss-min" type="number" min={15} max={480} step={15} value={String(f.minutes)} invalid={!!e('minutes')} onChange={(x) => setF({ ...f, minutes: +x.target.value })} /></Field>
          <Field label="Reminder" htmlFor="ss-rem"><Select id="ss-rem" value={f.reminder} onChange={(v) => setF({ ...f, reminder: v })} options={['None', '15 min before', '30 min before', '1 hour before', '1 day before'].map((x) => ({ value: x, label: x }))} /></Field>
          <div className="sm:col-span-2"><Field label="Notes" htmlFor="ss-notes" hint={`${f.notes.length}/500`}><Textarea id="ss-notes" rows={3} value={f.notes} maxLength={500} onChange={(x) => setF({ ...f, notes: x.target.value })} /></Field></div>
        </div>
        {clash && <div className="mt-3"><Alert tone="warning" title="Overlaps another session">“{clash.title}” also starts at {clash.start} on {fmtD(clash.date)}. You can still save.</Alert></div>}
        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => go(editing ? { page: 'session', id: editing.id } : { page: 'planner' })}>Cancel</Button><Button onClick={save}>{editing ? 'Save changes' : 'Create session'}</Button></div>
      </Panel>
    </div>
  );
}

/* ======================= 21 · Session details ======================= */
export function SessionDetails({ id }: { id?: string }) {
  const { sessions, setSessions, go, toast } = useCp();
  const s = sessions.find((x) => x.id === id);
  const [del, setDel] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false); const [actual, setActual] = useState('');
  if (!s) return <><PageHead title="Session not found" back={{ label: 'Study Planner', onClick: () => go({ page: 'planner' }) }} /><EmptyState icon="calendar" title="This session no longer exists" body="It may have been deleted." action={<Button onClick={() => go({ page: 'planner' })}>Back to planner</Button>} /></>;
  const p = s.productId ? productOf(s.productId) : null;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead back={{ label: 'Study Planner', onClick: () => go({ page: 'planner' }) }} title={s.title} meta={s.done ? <Badge tone="success">Completed</Badge> : s.date < TODAY ? <Badge tone="warning">Missed</Badge> : <Badge tone="brand">Planned</Badge>}
        actions={<><Button variant="outline" leftIcon="edit" onClick={() => go({ page: 'session-edit', id: s.id })}>Edit</Button><Button variant="destructive" leftIcon="trash" onClick={() => setDel(true)}>Delete</Button></>} />
      <Panel><DList rows={[['Date', fmtD(s.date)], ['Start time', `${s.start} (Africa/Lagos)`], ['Planned duration', mins(s.minutes)], ['Actual time', s.done ? mins(s.actual ?? s.minutes) : '—'], ['Related exam', p ? <button className="text-brand-dark hover:underline cursor-pointer" onClick={() => go({ page: 'product', id: p.id })}>{p.title}</button> : 'None'], ['Domain or topic', s.domain || '—'], ['Reminder', s.reminder === 'None' ? 'None' : `${s.reminder} (simulated)`], ['Session ID', s.id]]} />
        <div className="mt-4 border-t border-line pt-3"><p className="text-[12px] text-ink-3">Notes</p><p className="mt-1 whitespace-pre-wrap text-[14px]">{s.notes || 'No notes.'}</p></div>
        {!s.done && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4"><Button leftIcon="check" onClick={() => { setActual(String(s.minutes)); setDoneOpen(true); }}>Mark as done</Button></div>}
        {s.done && <div className="mt-4 border-t border-line pt-4"><Button variant="outline" onClick={() => { setSessions((xs) => xs.map((x) => (x.id === s.id ? { ...x, done: false, actual: undefined } : x))); toast({ tone: 'info', title: 'Marked as not done' }); }}>Mark as not done</Button></div>}
      </Panel>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete this session?" icon="trash" tone="error" destructive confirmLabel="Delete session" body={<>“{s.title}” on {fmtD(s.date)} will be removed from your plan.</>} consequences={['Its notes and reminder are removed.', s.done ? 'Its time no longer counts toward study hours.' : 'This can’t be undone in the prototype.']}
        onConfirm={() => { setSessions((xs) => xs.filter((x) => x.id !== s.id)); setDel(false); toast({ tone: 'success', title: 'Session deleted' }); go({ page: 'planner' }); }} />
      <Modal open={doneOpen} onClose={() => setDoneOpen(false)} size="sm" title="Mark session as done" icon="check-circle" footer={<><Button variant="outline" onClick={() => setDoneOpen(false)}>Cancel</Button><Button disabled={!(+actual >= 5 && +actual <= 600)} onClick={() => { setSessions((xs) => xs.map((x) => (x.id === s.id ? { ...x, done: true, actual: +actual } : x))); setDoneOpen(false); toast({ tone: 'success', title: 'Session completed', body: `${actual} minutes added to your study hours.` }); }}>Save</Button></>}>
        <Field label="Actual minutes studied" htmlFor="ss-actual" hint="5–600 minutes" error={actual && !(+actual >= 5 && +actual <= 600) ? 'Enter 5–600 minutes.' : undefined}><TextInput id="ss-actual" type="number" value={actual} onChange={(x) => setActual(x.target.value)} /></Field>
      </Modal>
    </div>
  );
}

/* ======================= 22 · Study goals ======================= */
export function StudyGoals() {
  const { goal, setGoal, ents, go, toast } = useCp();
  const owned = ents.filter((e) => statusOf(e) !== 'Expired' && productOf(e.productId).type !== 'Question set');
  const [f, setF] = useState(goal ?? { examId: owned[0]?.productId ?? '', date: addDays(TODAY, 42), hours: 5, target: 75, domains: [] as string[] });
  const [touched, setTouched] = useState(false);
  const [remove, setRemove] = useState(false);
  const p = f.examId ? productOf(f.examId) : null;
  const errs = { examId: !f.examId ? 'Choose a target exam.' : '', date: f.date <= TODAY ? 'Choose a future date.' : '', hours: f.hours < 1 || f.hours > 40 ? 'Enter 1–40 hours a week.' : '', target: f.target < 40 || f.target > 100 ? 'Enter a target between 40% and 100%.' : '' };
  const e = (k: keyof typeof errs) => (touched ? errs[k] || undefined : undefined);
  const ent = ents.find((x) => x.productId === f.examId);
  const expiresFirst = ent && ent.expires < f.date;
  return (
    <div>
      <PageHead back={{ label: 'Study Planner', onClick: () => go({ page: 'planner' }) }} title="Study goals" meta={<SampleTag label="Saved in this prototype only" />} description="Set a practice target and track progress. Targets are for practice exams on VCS only." />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title={goal ? 'Edit goal' : 'Set a goal'}>
          {!owned.length ? <EmptyState compact icon="target" title="You need an exam first" body="Study goals are linked to an exam you own." action={<Button size="sm" onClick={() => go({ page: 'explore' })}>Explore Exams</Button>} /> : <>
            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <div className="sm:col-span-2"><Field label="Target exam" htmlFor="g-exam" required error={e('examId')}><Select id="g-exam" value={f.examId} onChange={(v) => setF({ ...f, examId: v, domains: [] })} options={owned.map((x) => ({ value: x.productId, label: entTitle(x) }))} /></Field></div>
              <Field label="Target date" htmlFor="g-date" required error={e('date')}><TextInput id="g-date" type="date" value={f.date} invalid={!!e('date')} onChange={(x) => setF({ ...f, date: x.target.value })} /></Field>
              <Field label="Weekly study hours" htmlFor="g-hours" required error={e('hours')}><TextInput id="g-hours" type="number" value={String(f.hours)} invalid={!!e('hours')} onChange={(x) => setF({ ...f, hours: +x.target.value })} /></Field>
              <Field label="Target practice score (%)" htmlFor="g-target" required error={e('target')} hint={p?.passMark ? `Vendor pass mark: ${p.passMark}%` : undefined}><TextInput id="g-target" type="number" value={String(f.target)} invalid={!!e('target')} onChange={(x) => setF({ ...f, target: +x.target.value })} /></Field>
              <Field label="Domains to improve" htmlFor="g-dom"><MultiSelect id="g-dom" value={f.domains} onChange={(v) => setF({ ...f, domains: v })} options={p ? sectionsOf(p).map((s) => ({ value: s.name, label: s.name })) : []} placeholder="Choose sections" /></Field>
            </div>
            {expiresFirst && <div className="mt-3"><Alert tone="warning" title="Access ends before your target date">Your access ends on {fmtD(ent!.expires)}. Plan your remaining attempts before then.</Alert></div>}
            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">{goal && <Button variant="ghost" onClick={() => setRemove(true)}>Remove goal</Button>}<Button onClick={() => { setTouched(true); if (Object.values(errs).some(Boolean)) return; setGoal(f); toast({ tone: 'success', title: 'Goal saved', body: 'Saved in this prototype only.' }); }}>Save goal</Button></div>
          </>}
        </Panel>
        <Panel title="Progress">{goal ? <><GoalProgress /><GoalDomains /></> : <EmptyState compact icon="target" title="No goal yet" body="Save a goal to see progress indicators here." />}</Panel>
      </div>
      <ConfirmDialog open={remove} onClose={() => setRemove(false)} title="Remove your study goal?" icon="target" tone="warning" confirmLabel="Remove goal" body="Your goal and its progress indicators will be cleared." consequences={['Sessions and results are kept.']} onConfirm={() => { setGoal(null); setRemove(false); toast({ tone: 'success', title: 'Goal removed' }); }} />
    </div>
  );
}
function GoalDomains() {
  const { goal, ents } = useCp();
  if (!goal?.domains.length) return null;
  const e = ents.find((x) => x.productId === goal.examId); const last = e ? scoredRows([e]).slice(-1)[0] : undefined;
  return <div className="mt-4 border-t border-line pt-3"><p className="mb-2 text-[13px] font-semibold">Focus domains</p><ul className="space-y-2.5">{goal.domains.map((d) => { const dd = last?.s.domains.find((x) => x.name === d); return <li key={d}><div className="flex justify-between gap-2 text-[13px]"><span>{d}</span><span className="tabular">{dd ? `${dd.pct}% → ${goal.target}%` : 'No data'}</span></div><div className="mt-1"><Bar value={dd ? (dd.pct / goal.target) * 100 : 0} tone={dd && dd.pct >= goal.target ? 'success' : dd && dd.pct < 60 ? 'error' : 'warning'} label={d} /></div></li>; })}</ul></div>;
}
export { DOW };
