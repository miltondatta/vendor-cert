/* VCS · M14 · Corporate analytics (overview, department performance, certification coverage, trends, readiness) and reports
   (centre, configuration, preview, simulated export). Aggregated; assigned exams are always kept apart from completed attempts. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, RadioGroup, Select, TextInput, cx, focusRing } from '@/components/ui';
import { TabStrip } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { MONTHS, NOW, REPORTS, TODAY, fmtD, monthLabel, nameOf, productOf, usd0, academyOf, type ReportId } from '@/data/domain/corporate';
import { assignStats, deptRows, domainPerf, inventory, memberStats, monthly, pct, readiness, spend } from '@/features/corporate/portal/calc';
import { AssignBadge, Can, Field2, Kpi, NoAccess, Panel, PageHead, PrivacyNote, TableWrap, Td, Th, useCo, usePerm } from '@/features/corporate/portal/kit';
import { useScoped } from '@/features/corporate/portal/home';

export const ORG_READINESS_NOTE = 'These readiness estimates are based on employees’ performance in VCS mock examinations. They are indicative practice assessments and do not guarantee passing an official certification examination.';
const short = (pid: string) => productOf(pid).title.split(' – ')[0];

/* ======================= 39–41 · Analytics ======================= */
type ATab = 'overview' | 'departments' | 'coverage' | 'trends' | 'readiness';
export function Analytics({ initial }: { initial?: ATab }) {
  const c = useCo(); const { can, scope } = usePerm(); const { members, assignments } = useScoped();
  const [tab, setTab] = useState<ATab>(initial ?? (c.route.tab as ATab) ?? 'overview'); const [range, setRange] = useState('6m');
  if (!can('analytics')) return <NoAccess what="Corporate analytics" need="View analytics" />;
  const ms = memberStats(members); const s = assignStats(assignments); const r = readiness(assignments);
  const participants = new Set(assignments.filter((a) => a.started || a.completed).map((a) => a.memberId)).size;
  const series = monthly(assignments, members).slice(range === '3m' ? 3 : 0); const dr = deptRows(c.depts.filter((d) => !scope || scope.includes(d.id)), c.members, assignments); const dom = domainPerf(assignments);
  const products = [...new Set(assignments.map((a) => a.productId))];
  const noData = s.completed === 0;
  return (
    <div>
      <PageHead title="Corporate analytics" description={`Aggregated results of exams ${c.org.name} assigned${scope ? ' — limited to the departments you manage' : ''}. Assignments and completed attempts are counted separately.`}
        actions={<Select id="an-r" value={range} onChange={setRange} options={[{ value: '6m', label: 'Last 6 months' }, { value: '3m', label: 'Last 3 months' }]} />} />
      <TabStrip label="Analytics sections" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'dashboard' }, { value: 'departments', label: 'Department performance', icon: 'building' }, { value: 'coverage', label: 'Certification coverage', icon: 'badge-check' }, { value: 'trends', label: 'Trends', icon: 'trending-up' }, { value: 'readiness', label: 'Readiness', icon: 'target' }]} />
      <div className="mt-4 space-y-4">
        {tab === 'overview' && <>
          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4"><Kpi label="Total employees" value={ms.total} icon="users" hint={`${ms.active} active · ${ms.invited} invited`} /><Kpi label="Active participants" value={participants} icon="activity" hint="Started or completed an assigned exam" /><Kpi label="Assigned exams" value={s.total} icon="clipboard" hint="Active assignments, not attempts" /><Kpi label="Completed exams" value={s.completed} icon="badge-check" tone="success" hint="Submitted and evaluated" /><Kpi label="Completion rate" value={`${s.completionRate}%`} icon="check-circle" hint={`${s.completed} of ${s.total} assignments`} /><Kpi label="Average score" value={s.avgScore != null ? `${s.avgScore}%` : '—'} icon="target" hint="Completed attempts only" /><Kpi label="Pass rate" value={s.passRate != null ? `${s.passRate}%` : '—'} icon="award" hint={`${s.passBase} completed with a pass mark`} /><Kpi label="Needing improvement" value={r.needing} icon="alert" tone="warning" hint="Latest score below 60%" /></div>
          {noData ? <EmptyState icon="chart" title="No performance data yet" body="Results appear after employees complete assigned exams. Assignments alone don’t count as results." /> : <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-2">
            <ChartCard title="Assigned vs completed by month" subtitle="An assignment isn’t a completed exam until it’s submitted" legend={[{ name: 'Assigned', color: SERIES[0] }, { name: 'Completed', color: SERIES[1] }]} table={{ head: ['Month', 'Assigned', 'Completed'], rows: series.map((x) => [monthLabel(x.ym), x.assigned, x.completed]) }}><GroupedBars labels={series.map((x) => monthLabel(x.ym))} series={[{ name: 'Assigned', color: SERIES[0], values: series.map((x) => x.assigned) }, { name: 'Completed', color: SERIES[1], values: series.map((x) => x.completed) }]} /></ChartCard>
            <ChartCard title="Weakest domains" subtitle="Average section score in completed attempts" table={{ head: ['Exam', 'Domain', 'Average', 'Attempts'], rows: dom.map((d) => [short(d.productId), d.domain, `${d.avg}%`, d.n]) }}><HBarList items={[...dom].sort((a, b) => a.avg - b.avg).slice(0, 6).map((d) => ({ k: `${d.domain} · ${short(d.productId).split(' ').slice(0, 2).join(' ')}`, v: d.avg }))} format={(v) => `${v}%`} /></ChartCard>
          </div>}
          <PrivacyNote />
        </>}
        {tab === 'departments' && <>
          <ChartCard title="Department comparison" subtitle="Completion rate and average score of completed attempts" legend={[{ name: 'Completion rate', color: SERIES[0] }, { name: 'Average score', color: SERIES[1] }]} table={{ head: ['Department', 'Employees', 'Assigned', 'Completed', 'Completion rate', 'Average score'], rows: dr.map((x) => [x.d.name, x.employees, x.assigned, x.completed, `${x.completionRate}%`, x.avgScore != null ? `${x.avgScore}%` : '—']) }}>
            <GroupedBars labels={dr.map((x) => x.d.code)} format={(v) => `${v}%`} series={[{ name: 'Completion rate', color: SERIES[0], values: dr.map((x) => x.completionRate) }, { name: 'Average score', color: SERIES[1], values: dr.map((x) => x.avgScore ?? 0) }]} />
          </ChartCard>
          <Panel title="Department performance" pad={false}><TableWrap label="Department performance"><thead><tr><Th>Department</Th><Th className="text-end">Employees</Th><Th className="text-end">Assigned</Th><Th className="text-end">Completed</Th><Th className="text-end">Completion</Th><Th className="text-end">Average score</Th><Th><span className="sr-only">Open</span></Th></tr></thead><tbody>{dr.map((x) => <tr key={x.d.id}><Td>{x.d.name}</Td><Td className="text-end tabular">{x.employees}</Td><Td className="text-end tabular">{x.assigned}</Td><Td className="text-end tabular">{x.completed}</Td><Td className="text-end tabular">{x.completionRate}%</Td><Td className="text-end tabular">{x.avgScore != null ? `${x.avgScore}%` : <span className="text-ink-3">No results</span>}</Td><Td className="text-end"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'department', id: x.d.id })}>Open</Button></Td></tr>)}</tbody></TableWrap></Panel>
          <p className="text-[12px] text-ink-3">Departments without completed attempts show “No results” instead of 0%. Averages use completed attempts only.</p>
        </>}
        {tab === 'coverage' && <Panel title="Certification coverage" pad={false}>
          {!products.length ? <div className="p-5"><EmptyState compact icon="badge-check" title="No exams assigned yet" /></div> : <TableWrap label="Certification coverage"><thead><tr><Th>Exam / certification</Th><Th>Academy</Th><Th className="text-end">Employees assigned</Th><Th className="text-end">Completed</Th><Th className="text-end">Coverage of workforce</Th><Th className="text-end">Average</Th><Th className="text-end">Pass rate</Th></tr></thead><tbody>{products.map((pid) => { const x = assignStats(assignments.filter((a) => a.productId === pid)); const p = productOf(pid); return <tr key={pid}><Td>{p.title}</Td><Td>{academyOf(p.academyId).name}</Td><Td className="text-end tabular">{x.total}</Td><Td className="text-end tabular">{x.completed}</Td><Td className="text-end tabular">{pct(x.completed, ms.total)}%</Td><Td className="text-end tabular">{x.avgScore != null ? `${x.avgScore}%` : '—'}</Td><Td className="text-end tabular">{x.passRate != null ? `${x.passRate}%` : '—'}</Td></tr>; })}</tbody></TableWrap>}
          <p className="px-5 py-3 text-[12px] text-ink-3">Coverage = employees with a completed mock exam ÷ active and invited employees ({ms.total}). It measures practice coverage, not official certification held.</p>
        </Panel>}
        {tab === 'trends' && <ChartCard title="Monthly trends" subtitle="Each panel has its own scale" table={{ head: ['Month', 'Assigned', 'Completed', 'Participants', 'Average score'], rows: series.map((x) => [monthLabel(x.ym), x.assigned, x.completed, x.participants, x.avgScore != null ? `${x.avgScore}%` : '—']) }}>
          <LineMultiples labels={series.map((x) => monthLabel(x.ym))} panels={[{ name: 'Assigned exams', color: SERIES[0], values: series.map((x) => x.assigned) }, { name: 'Completed exams', color: SERIES[1], values: series.map((x) => x.completed) }, { name: 'Active participants', color: SERIES[2], values: series.map((x) => x.participants) }, { name: 'Average score (%)', color: SERIES[3], values: series.map((x) => x.avgScore ?? 0) }]} />
        </ChartCard>}
        {tab === 'readiness' && <>
          <Alert tone="info" title="Indicative only">{ORG_READINESS_NOTE}</Alert>
          {r.n === 0 ? <EmptyState icon="target" title="No readiness data yet" body="Readiness is estimated from completed assigned mock exams." /> : <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-2">
            <ChartCard title="Readiness distribution" subtitle={`${r.n} completed attempts · bands by score`} table={{ head: ['Band', 'Attempts'], rows: Object.entries(r.bands).map(([k, v]) => [k, v]) }}><HBarList items={[{ k: 'Strong (75%+)', v: r.bands.Strong, color: SERIES[0] }, { k: 'Moderate (60–74%)', v: r.bands.Moderate, color: SERIES[2] }, { k: 'Needs improvement (<60%)', v: r.bands['Needs improvement'], color: '#DC2626' }]} /></ChartCard>
            <Panel title="Strong and weak areas"><p className="mb-1 text-[12px] font-semibold uppercase text-ink-3">Strong areas</p><ul className="mb-4 space-y-1 text-[14px]">{[...dom].sort((a, b) => b.avg - a.avg).slice(0, 3).map((d) => <li key={d.productId + d.domain} className="flex justify-between gap-2"><span className="truncate">{d.domain}</span><b className="tabular">{d.avg}%</b></li>)}</ul><p className="mb-1 text-[12px] font-semibold uppercase text-ink-3">Weak areas</p><ul className="space-y-1 text-[14px]">{[...dom].sort((a, b) => a.avg - b.avg).slice(0, 3).map((d) => <li key={d.productId + d.domain} className="flex justify-between gap-2"><span className="truncate">{d.domain}</span><b className="tabular text-warning-700">{d.avg}%</b></li>)}</ul></Panel>
            <Panel title="Recommended training priorities" className="lg:col-span-2"><ol className="list-decimal space-y-2 ps-5 text-[14px] text-ink-2">{[...dom].sort((a, b) => a.avg - b.avg).slice(0, 3).map((d) => <li key={d.productId + d.domain}>Strengthen <b>{d.domain}</b> ({short(d.productId)}) — average {d.avg}% across {d.n} attempt{d.n === 1 ? '' : 's'}.</li>)}<li>Follow up with the {r.needing} employee{r.needing === 1 ? '' : 's'} whose latest score is below 60% through their managers.</li></ol></Panel>
          </div>}
        </>}
      </div>
    </div>
  );
}

/* ======================= 42 · Reports centre ======================= */
export function Reports() {
  const c = useCo(); const { can } = usePerm();
  const allowed = REPORTS.filter((r) => r.perm.some((p) => can(p)));
  if (!allowed.length) return <NoAccess what="Reports" need="Generate reports" />;
  return (
    <div>
      <PageHead title="Reports" description="Generate reports from your organization’s data. Exports are simulated in the prototype." />
      <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2 xl:grid-cols-3">{REPORTS.map((r) => { const ok = r.perm.some((p) => can(p)); return (
        <article key={r.id} className={cx('flex flex-col rounded-card border border-line bg-surface p-4 shadow-card', !ok && 'opacity-60')}>
          <div className="flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={r.icon} size={18} /></span><div className="min-w-0"><h2 className="font-semibold">{r.name}</h2><p className="text-[13px] text-ink-2">{r.desc}</p></div></div>
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">{r.personal ? <Badge tone="neutral">Contains employee names</Badge> : <Badge tone="info">Aggregated</Badge>}{ok ? <Button size="sm" onClick={() => c.go({ page: 'report-config', id: r.id })}>Configure</Button> : <span className="text-[12px] text-ink-3">Not available for your role</span>}</div>
        </article>); })}</div>
      <p className="mt-4 text-[12px] text-ink-3">Reports respect your role: Department Managers see only their departments, and nobody sees employees’ personal candidate activity outside your organization’s assignments.</p>
    </div>
  );
}

/* ======================= 43 · Report configuration ======================= */
export type RConf = { id: ReportId; from: string; to: string; dept: string; member: string; exam: string; academy: string; campaign: string; status: string; group: string };
export function ReportConfig({ id }: { id?: string }) {
  const c = useCo(); const { can, scope } = usePerm(); const r = REPORTS.find((x) => x.id === id);
  const [v, setV] = useState<RConf>({ id: (id ?? 'assign') as ReportId, from: '2026-07-01', to: TODAY, dept: scope?.[0] ?? '', member: '', exam: '', academy: '', campaign: '', status: '', group: 'none' });
  if (!r) return <EmptyState icon="file" title="Report type not found" action={<Button onClick={() => c.go({ page: 'reports' })}>Reports</Button>} />;
  if (!r.perm.some((p) => can(p))) return <NoAccess what={r.name} />;
  const set = (k: keyof RConf) => (x: string) => setV({ ...v, [k]: x });
  const exams = [...new Set(c.assignments.map((a) => a.productId))];
  const err = v.to < v.from ? 'The end date must be after the start date.' : '';
  return (
    <div>
      <PageHead back={{ label: 'Reports', onClick: () => c.go({ page: 'reports' }) }} title={`Configure: ${r.name}`} description={r.desc} />
      <Panel><div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        <Field2 label="Report type" htmlFor="r-t"><Select id="r-t" value={v.id} onChange={(x) => c.go({ page: 'report-config', id: x })} options={REPORTS.filter((x) => x.perm.some((p) => can(p))).map((x) => ({ value: x.id, label: x.name }))} /></Field2>
        <Field2 label="Grouping" htmlFor="r-g"><Select id="r-g" value={v.group} onChange={set('group')} options={[{ value: 'none', label: 'No grouping' }, { value: 'dept', label: 'By department' }, { value: 'exam', label: 'By exam' }, { value: 'status', label: 'By status' }]} /></Field2>
        <Field2 label="From" htmlFor="r-f" error={err}><TextInput id="r-f" type="date" value={v.from} onChange={(e) => set('from')(e.target.value)} /></Field2>
        <Field2 label="To" htmlFor="r-to"><TextInput id="r-to" type="date" value={v.to} onChange={(e) => set('to')(e.target.value)} /></Field2>
        <Field2 label="Department" htmlFor="r-d"><Select id="r-d" value={v.dept} onChange={set('dept')} options={[...(scope ? [] : [{ value: '', label: 'All departments' }]), ...c.depts.filter((d) => d.status === 'Active' && (!scope || scope.includes(d.id))).map((d) => ({ value: d.id, label: d.name }))]} /></Field2>
        {r.personal && <Field2 label="Employee" htmlFor="r-m"><Select id="r-m" value={v.member} onChange={set('member')} options={[{ value: '', label: 'All employees' }, ...c.members.filter((m) => !scope || scope.includes(m.deptId)).map((m) => ({ value: m.id, label: nameOf(m) }))]} /></Field2>}
        <Field2 label="Exam" htmlFor="r-e"><Select id="r-e" value={v.exam} onChange={set('exam')} options={[{ value: '', label: 'All exams' }, ...exams.map((p) => ({ value: p, label: short(p) }))]} /></Field2>
        <Field2 label="Academy" htmlFor="r-v"><Select id="r-v" value={v.academy} onChange={set('academy')} options={[{ value: '', label: 'All Academies' }, ...[...new Set(exams.map((p) => productOf(p).academyId))].map((x) => ({ value: x, label: academyOf(x).name }))]} /></Field2>
        <Field2 label="Campaign" htmlFor="r-c"><Select id="r-c" value={v.campaign} onChange={set('campaign')} options={[{ value: '', label: 'All campaigns' }, ...c.campaigns.map((x) => ({ value: x.id, label: x.name }))]} /></Field2>
        <Field2 label="Status" htmlFor="r-s"><Select id="r-s" value={v.status} onChange={set('status')} options={[{ value: '', label: 'Any status' }, ...['Not started', 'In progress', 'Completed', 'Expired'].map((x) => ({ value: x, label: x }))]} /></Field2>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => setV({ ...v, dept: scope?.[0] ?? '', member: '', exam: '', academy: '', campaign: '', status: '', group: 'none' })}>Reset filters</Button><Button disabled={!!err} onClick={() => c.go({ page: 'report', id: v.id, filter: { from: v.from, to: v.to, dept: v.dept, member: v.member, exam: v.exam, academy: v.academy, campaign: v.campaign, status: v.status, group: v.group } })}>Generate preview</Button></div></Panel>
    </div>
  );
}

/* ======================= 44 · Report preview ======================= */
export function ReportPreview({ id }: { id?: string }) {
  const c = useCo(); const { can, scope } = usePerm(); const r = REPORTS.find((x) => x.id === id); const f = c.route.filter ?? {}; const [fmt, setFmt] = useState('csv');
  if (!r) return <EmptyState icon="file" title="Report not found" action={<Button onClick={() => c.go({ page: 'reports' })}>Reports</Button>} />;
  if (!r.perm.some((p) => can(p))) return <NoAccess what={r.name} />;
  const from = f.from ?? '2026-07-01'; const to = f.to ?? TODAY;
  const inS = (deptId: string) => (!scope || scope.includes(deptId)) && (!f.dept || f.dept === deptId);
  const ms = c.members.filter((m) => inS(m.deptId) && (!f.member || f.member === m.id));
  const as = c.assignments.filter((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return inS(m.deptId) && (!f.member || f.member === m.id) && (!f.exam || a.productId === f.exam) && (!f.academy || productOf(a.productId).academyId === f.academy) && (!f.campaign || a.campaignId === f.campaign) && (!f.status || a.status === f.status) && a.assigned >= from && a.assigned <= to && a.status !== 'Revoked'; });
  const s = assignStats(as);
  let head: string[] = []; let rows: (string | number)[][] = []; let totals: (string | number)[] | null = null; let metrics: [string, string][] = [];
  const dn = (id: string) => c.depts.find((d) => d.id === id)?.name ?? '—';
  if (r.id === 'directory') { head = ['Employee ID', 'Name', 'Email', 'Department', 'Job title', 'Role', 'Membership']; rows = ms.map((m) => [m.empId, nameOf(m), m.email, dn(m.deptId), m.title, m.roleId, m.status]); metrics = [['Employees', String(ms.length)], ['Active', String(ms.filter((m) => m.status === 'Active').length)], ['Invited', String(ms.filter((m) => m.status === 'Invited').length)]]; }
  else if (r.id === 'dept' || r.id === 'analytics') { const dr = deptRows(c.depts.filter((d) => inS(d.id)), c.members, as); head = ['Department', 'Employees', 'Assigned', 'Completed', 'Completion rate', 'Average score']; rows = dr.map((x) => [x.d.name, x.employees, x.assigned, x.completed, `${x.completionRate}%`, x.avgScore != null ? `${x.avgScore}%` : '—']); totals = ['Total', dr.reduce((a, x) => a + x.employees, 0), s.total, s.completed, `${s.completionRate}%`, s.avgScore != null ? `${s.avgScore}%` : '—']; metrics = [['Assigned exams', String(s.total)], ['Completed attempts', String(s.completed)], ['Completion rate', `${s.completionRate}%`], ['Average score', s.avgScore != null ? `${s.avgScore}%` : '—']]; }
  else if (r.id === 'assign' || r.id === 'complete' || r.id === 'perf') { const xs = r.id === 'assign' ? as : as.filter((a) => a.status === 'Completed'); head = r.id === 'assign' ? ['Assignment', 'Employee', 'Department', 'Exam', 'Assigned', 'Deadline', 'Status'] : ['Employee', 'Department', 'Exam', 'Completed', 'Score', 'Attempt']; rows = xs.map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return r.id === 'assign' ? [a.id, nameOf(m), dn(m.deptId), short(a.productId), fmtD(a.assigned), fmtD(a.deadline), a.status] : [nameOf(m), dn(m.deptId), short(a.productId), fmtD(a.completed), `${a.score}%`, a.attemptId ?? '—']; }); metrics = r.id === 'assign' ? [['Assignments', String(s.total)], ['Not started', String(s.notStarted + s.awaiting)], ['In progress', String(s.inProgress)], ['Completed', String(s.completed)]] : [['Completed attempts', String(s.completed)], ['Average score', s.avgScore != null ? `${s.avgScore}%` : '—'], ['Pass rate', s.passRate != null ? `${s.passRate}%` : '—']]; }
  else if (r.id === 'ready') { const ps = [...new Set(as.map((a) => a.productId))]; head = ['Exam', 'Completed attempts', 'Strong', 'Moderate', 'Needs improvement']; rows = ps.map((p) => { const x = readiness(as.filter((a) => a.productId === p)); return [short(p), x.n, x.bands.Strong, x.bands.Moderate, x.bands['Needs improvement']]; }); metrics = [['Completed attempts', String(s.completed)], ['Needing improvement', String(readiness(as).needing)]]; }
  else if (r.id === 'campaign') { head = ['Campaign', 'Status', 'Participants', 'Assigned', 'Completed', 'Completion rate']; rows = c.campaigns.filter((x) => !f.campaign || x.id === f.campaign).map((x) => { const y = assignStats(c.assignments.filter((a) => a.campaignId === x.id && a.status !== 'Revoked' && inS(c.members.find((m) => m.id === a.memberId)!.deptId))); return [x.name, x.status, x.participants.length, y.total, y.completed, `${y.completionRate}%`]; }); metrics = [['Campaigns', String(rows.length)]]; }
  else if (r.id === 'purchase') { const os = c.orders.filter((o) => o.at.slice(0, 10) >= from && o.at.slice(0, 10) <= to && (!f.academy || productOf(o.productId).academyId === f.academy)); const sp = spend(os); head = ['Order', 'Date', 'Product', 'Qty', 'Net (USD)', 'VAT (USD)', 'Total (USD)', 'Status']; rows = os.map((o) => [o.id, fmtD(o.at), short(o.productId), o.qty, usd0(o.subtotal), usd0(o.tax), usd0(o.total), o.status]); totals = ['Total', '', '', os.reduce((a, o) => a + o.qty, 0), usd0(os.reduce((a, o) => a + o.subtotal, 0)), usd0(os.reduce((a, o) => a + o.tax, 0)), usd0(sp.all), `${usd0(sp.paidTotal)} paid`]; metrics = [['Orders', String(os.length)], ['Paid', usd0(sp.paidTotal)], ['Pending', usd0(sp.pendingTotal)], ['Currency', 'USD only']]; }
  else if (r.id === 'util') { const ps = [...new Set(c.units.map((u) => u.productId))].filter((p) => !f.exam || p === f.exam); head = ['Product', 'Purchased', 'Assigned', 'Used', 'Available', 'Expired', 'Awaiting payment']; rows = ps.map((p) => { const i = inventory(c.units, p); return [short(p), i.purchased, i.assigned, i.used, i.available, i.expired, i.awaiting]; }); const t = inventory(c.units.filter((u) => ps.includes(u.productId))); totals = ['Total', t.purchased, t.assigned, t.used, t.available, t.expired, t.awaiting]; metrics = [['Purchased', String(t.purchased)], ['Assigned', String(t.assigned)], ['Available', String(t.available)]]; }
  const filters = [`${fmtD(from)} – ${fmtD(to)}`, scope ? `Departments: ${c.depts.filter((d) => scope.includes(d.id)).map((d) => d.name).join(', ')} (your scope)` : f.dept ? `Department: ${dn(f.dept)}` : 'All departments', f.exam && `Exam: ${short(f.exam)}`, f.academy && `Academy: ${academyOf(f.academy).name}`, f.campaign && `Campaign: ${c.campaigns.find((x) => x.id === f.campaign)?.name}`, f.status && `Status: ${f.status}`, f.member && `Employee: ${nameOf(c.members.find((m) => m.id === f.member)!)}`].filter(Boolean) as string[];
  const exportIt = () => { c.log({ text: `generated the ${r.name} (${fmt.toUpperCase()})`, icon: 'file', tone: 'neutral', kind: 'report' }, { action: 'Exported report', target: `${r.name} · ${fmt.toUpperCase()}` }); c.toast({ tone: 'info', title: `${r.name}.${fmt} export simulated`, body: 'Prototype — no file was created.' }); };
  return (
    <div>
      <PageHead back={{ label: 'Configure report', onClick: () => c.go({ page: 'report-config', id: r.id }) }} title="Report preview" actions={<><RadioGroup name="fmt" inline value={fmt} onChange={setFmt} options={[{ value: 'csv', label: 'CSV' }, { value: 'xlsx', label: 'XLSX' }, { value: 'pdf', label: 'PDF' }]} /><Button leftIcon="download" disabled={!rows.length} onClick={exportIt}>Export</Button></>} />
      <article className="rounded-card border border-line bg-surface p-5 shadow-card md:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4"><div><h2 className="text-[20px] font-semibold">{r.name}</h2><p className="text-[13px] text-ink-2">{c.org.name} · generated {fmtD(TODAY)} {NOW.slice(11)} by {c.me ? nameOf(c.me) : '—'}</p></div>{r.personal ? <Badge tone="warning" className="max-w-full whitespace-normal!">Contains personal data — handle per your organization’s policy</Badge> : <Badge tone="info">Aggregated</Badge>}</header>
        <div className="mt-3 flex flex-wrap gap-1.5">{filters.map((x) => <Badge key={x} tone="neutral">{x}</Badge>)}</div>
        {metrics.length > 0 && <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{metrics.map(([k, v]) => <div key={k} className="rounded-control bg-surface-2 p-3"><p className="text-[12px] text-ink-3">{k}</p><p className="text-[18px] font-semibold tabular">{v}</p></div>)}</div>}
        <div className="mt-4">{!rows.length ? <EmptyState compact icon="file" title="No data for these filters" body="Widen the date range or remove filters." action={<Button variant="outline" onClick={() => c.go({ page: 'report-config', id: r.id })}>Change filters</Button>} /> :
          <TableWrap label={r.name}><thead><tr>{head.map((h, j) => <Th key={h} className={rows.some((row) => typeof row[j] === 'number') ? 'text-end' : ''}>{h}</Th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <Td key={j} className={rows.some((x) => typeof x[j] === 'number') ? 'text-end tabular' : ''}>{head[j] === 'Status' && typeof cell === 'string' && ['Not started', 'In progress', 'Completed', 'Expired', 'Awaiting acceptance'].includes(cell) ? <AssignBadge s={cell as 'Completed'} /> : cell}</Td>)}</tr>)}</tbody>{totals && <tfoot><tr>{totals.map((t, j) => <Td key={j} className={cx('font-semibold', (typeof t === 'number' || rows.some((x) => typeof x[j] === 'number')) && 'text-end tabular')}>{t}</Td>)}</tr></tfoot>}</TableWrap>}</div>
        {(r.id === 'ready' || r.id === 'perf') && <p className="mt-4 text-[12px] text-ink-3">{ORG_READINESS_NOTE}</p>}
        <p className="mt-3 text-[11px] text-ink-3">Prototype report from sample data. {MONTHS.length}-month history available. Employees’ personal candidate activity outside your organization’s assignments is never included.</p>
      </article>
    </div>
  );
}
void Can; void focusRing;
