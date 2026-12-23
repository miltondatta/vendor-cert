/* VCS · M5 · Module A — Academy Application & Verification Management.
   Dashboard, application list, review workspace (summary, business, profile, documents, checklist, notes, decision panel),
   assign / request-information / approve / reject dialogs and the review-history timeline.
   Approval enables the Academy workspace only — VCS never certifies or accredits an Academy. */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, DatePicker, EmptyState, Field, Menu, Modal, Pagination, RadioGroup, SearchField, Select, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, LoadError, NoResults, OrgBadge, OrgLogo, Panel, TableSkeleton, useAdmin, useLoading, userById, orgById } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { ADMIN, fmtD, fullName } from '@/data/domain/admin';
import { APP_ICON, APP_TONE, AppBadge, DOC_TONE, DueText, KpiTile, ModuleTabs, PROTO_NOTE, PriorityTag, SortTh, Timeline, cmp, daysUntil, updateApp, useOps, useOpsNav, type Sort, type TimelineItem } from '@/features/admin/operations/kit';
import { CHECKLIST, REVIEWERS, REVIEW_TARGET_DAYS, VERIFY_SERIES, type AppDoc, type AppEvent, type AppStatus, type Application, type Priority } from '@/data/domain/adminOperations';

const STATUSES: AppStatus[] = ['Pending review', 'Under review', 'More information required', 'Approved', 'Rejected'];
const OPEN = (a: Application) => a.status !== 'Approved' && a.status !== 'Rejected';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (s: string | null) => (s ? new Date(`${s}T12:00:00`) : null);
const now = () => { const d = new Date(); return `2026-12-18T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const EV_ICON: Record<AppEvent['kind'], [IconName, TimelineItem['tone']]> = { submitted: ['upload', 'brand'], assigned: ['user', 'info'], documents: ['file', 'neutral'], 'info-request': ['message', 'warning'], 'academy-response': ['mail', 'info'], status: ['eye', 'info'], decision: ['badge-check', 'success'], note: ['edit', 'neutral'] };
export const checklistPct = (a: Application) => Math.round((Object.values(a.checklist).filter(Boolean).length / CHECKLIST.length) * 100);

function VerifyTabs({ value }: { value: 'home' | 'list' }) {
  const { goOps } = useOpsNav();
  const { apps } = useOps();
  return <ModuleTabs label="Academy verification" value={value} onChange={(v) => goOps('verify', v)} tabs={[{ value: 'home', label: 'Overview', icon: 'dashboard' }, { value: 'list', label: 'Applications', icon: 'clipboard', count: apps.filter(OPEN).length }]} />;
}

/* ================= Screen 1 — dashboard ================= */
export function VerifyDashboard() {
  const { apps } = useOps();
  const { dataMode, orgs } = useAdmin();
  const { goOps } = useOpsNav();
  const loading = useLoading('verify-home');
  if (dataMode === 'error') return <><AdminHeader title="Academy Verification" /><VerifyTabs value="home" /><LoadError what="Academy applications" onRetry={() => goOps('verify', 'home')} /></>;
  const list = dataMode === 'empty' ? [] : apps;
  const n = (s?: AppStatus) => list.filter((a) => !s || a.status === s).length;
  const open = list.filter(OPEN);
  const unassigned = open.filter((a) => !a.reviewer);
  const nearDue = open.filter((a) => { const d = daysUntil(a.deadline); return d != null && d <= 2; });
  const byInd = Object.entries(list.reduce<Record<string, number>>((m, a) => ({ ...m, [a.industry]: (m[a.industry] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v }));
  const load = REVIEWERS.map((r) => ({ k: r, v: open.filter((a) => a.reviewer === r).length })).filter((x) => x.v > 0);
  const recent = list.flatMap((a) => a.history.map((h) => ({ ...h, app: a }))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 8);
  const S = VERIFY_SERIES;
  return (
    <>
      <AdminHeader title="Academy Verification" meta={<Badge tone="warning">Demonstration data</Badge>} description="Review Academy applications. Approval lets a verified organization open its Academy workspace — it is not a certification or accreditation."
        actions={<Button leftIcon="clipboard" onClick={() => goOps('verify', 'list', { filter: { status: 'open' } })}>Open review queue</Button>} />
      <VerifyTabs value="home" />
      {dataMode === 'empty' && <div className="mb-4"><Alert tone="info" title="No Academy applications yet">Applications appear here when an organization completes the Academy onboarding wizard (Milestone 3).</Alert></div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile loading={loading} label="Total applications" value={n()} icon="clipboard" tone="brand" hint="All time" onClick={() => goOps('verify', 'list')} />
        <KpiTile loading={loading} label="Pending review" value={n('Pending review')} icon="clock" tone="warning" hint={`${unassigned.length} unassigned`} onClick={() => goOps('verify', 'list', { filter: { status: 'Pending review' } })} />
        <KpiTile loading={loading} label="Under review" value={n('Under review')} icon="eye" tone="info" hint="Review in progress" onClick={() => goOps('verify', 'list', { filter: { status: 'Under review' } })} />
        <KpiTile loading={loading} label="Approved" value={n('Approved')} icon="check-circle" tone="success" hint="Academy workspace enabled" onClick={() => goOps('verify', 'list', { filter: { status: 'Approved' } })} />
        <KpiTile loading={loading} label="Rejected" value={n('Rejected')} icon="x-circle" tone="error" hint="Applicant may re-apply" onClick={() => goOps('verify', 'list', { filter: { status: 'Rejected' } })} />
        <KpiTile loading={loading} label="More information required" value={n('More information required')} icon="message" tone="brand" hint="Waiting on Academy" onClick={() => goOps('verify', 'list', { filter: { status: 'More information required' } })} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ChartCard title="Applications received" subtitle="New Academy applications per month" table={{ head: ['Month', 'Received'], rows: S.labels.map((l, i) => [l, S.received[i]]) }}>
          <LineMultiples labels={S.labels} panels={[{ name: 'Applications received', color: SERIES[0], values: S.received }]} height={150} />
        </ChartCard>
        <ChartCard title="Approval vs rejection" subtitle="Decisions recorded per month" legend={[{ name: 'Approved', color: SERIES[0] }, { name: 'Rejected', color: SERIES[1] }]} table={{ head: ['Month', 'Approved', 'Rejected'], rows: S.labels.map((l, i) => [l, S.approved[i], S.rejected[i]]) }}>
          <GroupedBars labels={S.labels} series={[{ name: 'Approved', color: SERIES[0], values: S.approved }, { name: 'Rejected', color: SERIES[1], values: S.rejected }]} height={170} />
        </ChartCard>
        <ChartCard title="Applications by industry" subtitle={`${list.length} applications in the sample`} table={{ head: ['Industry', 'Applications'], rows: byInd.map((x) => [x.k, x.v]) }}>
          {byInd.length ? <HBarList items={byInd} /> : <EmptyState compact icon="chart" title="No data yet" />}
        </ChartCard>
        <ChartCard title="Average review duration" subtitle={`Days from submission to decision · target ${REVIEW_TARGET_DAYS} days`} table={{ head: ['Month', 'Average days'], rows: S.labels.map((l, i) => [l, S.reviewDays[i]]) }}>
          <div className="mb-2 flex items-baseline gap-2"><span className="text-[28px] font-semibold tabular">{S.reviewDays[S.reviewDays.length - 1]} days</span><Badge tone="success">Within target</Badge></div>
          <LineMultiples labels={S.labels} panels={[{ name: 'Average review days', color: SERIES[0], values: S.reviewDays }]} height={110} />
        </ChartCard>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Review workload">
          <ul className="divide-y divide-line">
            {([['Awaiting assignment', unassigned.length, 'user', 'unassigned', 'No reviewer yet'], ['Assigned to reviewers', open.length - unassigned.length, 'users', 'assigned', 'Across ' + load.length + ' reviewers'], ['Additional information requested', n('More information required'), 'message', 'More information required', 'Paused until the Academy replies'], ['Approaching review deadline', nearDue.length, 'alert', 'due', 'Due within 2 days or overdue']] as [string, number, IconName, string, string][]).map(([l, v, ic, f, h]) => (
              <li key={l}><button onClick={() => goOps('verify', 'list', { filter: f === 'unassigned' || f === 'assigned' ? { reviewer: f } : f === 'due' ? { due: 'soon' } : { status: f } })} className={cx('flex w-full items-center gap-3 py-3 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
                <span className={cx('flex h-9 w-9 items-center justify-center rounded-control', f === 'due' && v ? 'bg-error-50 text-error-700' : 'bg-brand-50 text-brand-dark')}><Icon name={ic} size={17} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium">{l}</span><span className="block text-[12px] text-ink-3">{h}</span></span>
                <span className="text-[20px] font-semibold tabular">{v}</span><Icon name="chevron-right" size={16} className="text-ink-3 rtl:-scale-x-100" />
              </button></li>))}
          </ul>
          {load.length > 0 && <div className="mt-4 border-t border-line pt-4"><p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Open applications per reviewer</p><HBarList items={load} /></div>}
        </Panel>
        <Panel title="Recent verification activity">
          {recent.length ? <Timeline items={recent.map((e) => ({ id: e.id + e.app.id, at: e.at, actor: e.actor, icon: EV_ICON[e.kind][0], tone: EV_ICON[e.kind][1],
            text: <>{e.text} · <button onClick={() => goOps('verify', 'app', { id: e.app.id })} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{orgById(orgs, e.app.orgId)?.name ?? e.app.id}</button></> }))} />
            : <EmptyState compact icon="clock" title="No activity yet" />}
          <p className="mt-2 text-[12px] text-ink-3">Reviewer actions are recorded automatically and can’t be edited.</p>
        </Panel>
      </div>
    </>
  );
}

/* ================= Screen 2 — application list ================= */
type F = { q: string; status: string; industry: string; country: string; submitted: string; reviewer: string; priority: string; due: string };
const EMPTY_F: F = { q: '', status: '', industry: '', country: '', submitted: 'any', reviewer: '', priority: '', due: '' };
type SK = 'id' | 'org' | 'submitted' | 'priority' | 'status';
export function VerifyListPage() {
  const { apps } = useOps();
  const { orgs, users, dataMode, toast, go } = useAdmin();
  const { goOps, rfilter, rselect, rdialog } = useOpsNav();
  const [f, setF] = useState<F>({ ...EMPTY_F, ...rfilter });
  const [showF, setShowF] = useState(!!rfilter);
  const [sort, setSort] = useState<Sort<SK>>({ k: 'submitted', d: -1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>(rselect ?? []);
  const [assign, setAssign] = useState<Application[] | null>(rdialog === 'assign' ? apps.filter((a) => rselect?.includes(a.id)) : null);
  const [retry, setRetry] = useState(0);
  const loading = useLoading(`vlist-${retry}`);
  useEffect(() => setPage(1), [f, size]);
  const all = dataMode === 'empty' ? [] : apps;
  const org = (a: Application) => orgById(orgs, a.orgId);
  const pr: Record<Priority, number> = { Urgent: 0, High: 1, Normal: 2 };
  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return all.filter((a) => (!q || `${a.id} ${org(a)?.name} ${a.country}`.toLowerCase().includes(q))
      && (!f.status || (f.status === 'open' ? OPEN(a) : a.status === f.status)) && (!f.industry || a.industry === f.industry) && (!f.country || a.country === f.country)
      && (f.submitted === 'any' || (Date.parse('2026-12-18') - Date.parse(a.submitted)) / 864e5 <= Number(f.submitted))
      && (!f.reviewer || (f.reviewer === 'unassigned' ? !a.reviewer && OPEN(a) : f.reviewer === 'assigned' ? !!a.reviewer && OPEN(a) : a.reviewer === f.reviewer))
      && (!f.priority || a.priority === f.priority) && (!f.due || (OPEN(a) && (daysUntil(a.deadline) ?? 99) <= 2)))
      .sort(cmp((a) => (sort.k === 'id' ? a.id : sort.k === 'org' ? org(a)?.name ?? '' : sort.k === 'priority' ? pr[a.priority] : sort.k === 'status' ? STATUSES.indexOf(a.status) : a.submitted), sort.d));
  }, [all, f, sort, orgs]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const visible = rows.slice((page - 1) * size, page * size);
  const fc = (['status', 'industry', 'country', 'reviewer', 'priority', 'due'] as const).filter((k) => f[k]).length + (f.submitted !== 'any' ? 1 : 0);
  const allOn = visible.length > 0 && visible.every((a) => sel.includes(a.id));
  const opt = (xs: string[]) => [...new Set(xs)].sort().map((x) => ({ value: x, label: x }));
  const menu = (a: Application) => [
    { label: 'View application', icon: 'eye' as const, onSelect: () => goOps('verify', 'app', { id: a.id }) },
    { label: a.reviewer ? 'Reassign reviewer' : 'Assign reviewer', icon: 'user' as const, disabled: !OPEN(a), onSelect: () => setAssign([a]) },
    { label: 'Review', icon: 'clipboard' as const, disabled: !OPEN(a), onSelect: () => goOps('verify', 'app', { id: a.id }) },
    { label: '', divider: true }, { label: 'Open organization', icon: 'building' as const, onSelect: () => go({ name: 'org', id: a.orgId }) },
  ];
  return (
    <>
      <AdminHeader title="Academy Verification" description="Every Academy application, from submission to decision." actions={<><Button variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Export started', body: `${rows.length} applications · prototype, no file is created.` })}>Export</Button></>} />
      <VerifyTabs value="list" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search application ID, organization or country" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <Button variant={showF ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowF(!showF)} aria-expanded={showF}>Filters{fc > 0 && <Badge tone="brand" className="ms-1">{fc}</Badge>}</Button>
          </div>
        </div>
        {showF && (
          <div className="grid grid-cols-1 gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Verification status" htmlFor="vf-s"><Select id="vf-s" value={f.status} onChange={(status) => setF({ ...f, status })} options={[{ value: '', label: 'All statuses' }, { value: 'open', label: 'All open applications' }, ...STATUSES.map((s) => ({ value: s, label: s }))]} /></Field>
            <Field label="Industry" htmlFor="vf-i"><Select id="vf-i" value={f.industry} onChange={(industry) => setF({ ...f, industry })} options={[{ value: '', label: 'All industries' }, ...opt(apps.map((a) => a.industry))]} /></Field>
            <Field label="Country" htmlFor="vf-c"><Select id="vf-c" value={f.country} onChange={(country) => setF({ ...f, country })} options={[{ value: '', label: 'All countries' }, ...opt(apps.map((a) => a.country))]} /></Field>
            <Field label="Submission date" htmlFor="vf-d"><Select id="vf-d" value={f.submitted} onChange={(submitted) => setF({ ...f, submitted })} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]} /></Field>
            <Field label="Assigned reviewer" htmlFor="vf-r"><Select id="vf-r" value={f.reviewer} onChange={(reviewer) => setF({ ...f, reviewer })} options={[{ value: '', label: 'Anyone' }, { value: 'unassigned', label: 'Unassigned (open)' }, { value: 'assigned', label: 'Assigned (open)' }, ...REVIEWERS.map((r) => ({ value: r, label: r }))]} /></Field>
            <Field label="Priority" htmlFor="vf-p"><Select id="vf-p" value={f.priority} onChange={(priority) => setF({ ...f, priority })} options={[{ value: '', label: 'Any priority' }, ...(['Urgent', 'High', 'Normal'] as const).map((p) => ({ value: p, label: p }))]} /></Field>
            <Field label="Deadline" htmlFor="vf-due"><Select id="vf-due" value={f.due} onChange={(due) => setF({ ...f, due })} options={[{ value: '', label: 'Any deadline' }, { value: 'soon', label: 'Due within 2 days / overdue' }]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!fc} onClick={() => setF({ ...EMPTY_F, q: f.q })}>Clear filters</Button></div>
          </div>
        )}
        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2" role="region" aria-label="Bulk actions">
            <p className="me-2 text-[13px] font-semibold text-brand-dark">{sel.length} selected</p>
            <Button size="sm" leftIcon="user" onClick={() => setAssign(apps.filter((a) => sel.includes(a.id) && OPEN(a)))} disabled={!apps.some((a) => sel.includes(a.id) && OPEN(a))}>Assign reviewer</Button>
            <Button size="sm" variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: `Exporting ${sel.length} applications`, body: 'Prototype — no file is created.' })}>Export selected</Button>
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}>Clear selection</Button>
          </div>
        )}
        {dataMode === 'error' ? <LoadError what="Academy applications" onRetry={() => setRetry(retry + 1)} />
          : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="clipboard" title="No Academy applications" body="When an organization submits the Academy onboarding wizard, its application appears here for review." />
          : !rows.length ? <NoResults q={f.q} filtered={fc > 0} onClear={() => setF(fc ? { ...EMPTY_F, q: f.q } : { ...f, q: '' })} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1160px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <th className="w-10 px-3 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && visible.some((a) => sel.includes(a.id))} onChange={() => setSel(allOn ? sel.filter((x) => !visible.some((a) => a.id === x)) : [...new Set([...sel, ...visible.map((a) => a.id)])])} label={<span className="sr-only">Select all on this page</span>} /></th>
                  <SortTh k="id" label="Application ID" sort={sort} setSort={setSort} /><SortTh k="org" label="Organization" sort={sort} setSort={setSort} /><SortTh label="Industry" sort={sort} setSort={setSort} /><SortTh label="Country" sort={sort} setSort={setSort} /><SortTh label="Applicant" sort={sort} setSort={setSort} />
                  <SortTh k="submitted" label="Submitted" sort={sort} setSort={setSort} /><SortTh label="Assigned reviewer" sort={sort} setSort={setSort} /><SortTh k="status" label="Verification status" sort={sort} setSort={setSort} /><SortTh k="priority" label="Priority" sort={sort} setSort={setSort} /><th className="w-24"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {visible.map((a) => { const o = org(a); const ap = userById(users, a.applicantId); const on = sel.includes(a.id); return (
                    <tr key={a.id} className={cx(on ? 'bg-brand-50/60' : 'hover:bg-surface-2')}>
                      <td className="px-3 py-2.5"><Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== a.id) : [...sel, a.id])} label={<span className="sr-only">Select {a.id}</span>} /></td>
                      <td className="px-3"><button onClick={() => goOps('verify', 'app', { id: a.id })} className={cx('whitespace-nowrap font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{a.id}</button></td>
                      <td className="px-3 py-2.5"><button onClick={() => goOps('verify', 'app', { id: a.id })} className={cx('group flex items-center gap-2.5 text-start cursor-pointer', focusRing)}>{o && <OrgLogo o={o} size={30} />}<span className="max-w-[200px] truncate text-[14px] font-medium group-hover:text-brand-dark group-hover:underline">{o?.name}</span></button></td>
                      <td className="px-3 text-[13px] text-ink-2">{a.industry}</td><td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{a.country}</td>
                      <td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{ap ? fullName(ap) : '—'}</td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{fmtD(a.submitted)}</td>
                      <td className="whitespace-nowrap px-3 text-[13px]">{a.reviewer ?? <span className="text-warning-700">Unassigned</span>}</td>
                      <td className="px-3"><AppBadge s={a.status} /></td><td className="px-3"><PriorityTag p={a.priority} /></td>
                      <td className="px-2"><div className="flex items-center justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => goOps('verify', 'app', { id: a.id })}>{OPEN(a) ? 'Review' : 'View'}</Button>
                        <Menu items={menu(a)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${a.id}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></div></td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {visible.map((a) => { const o = org(a); return (
                <li key={a.id} className="flex gap-3 p-3">
                  <Checkbox checked={sel.includes(a.id)} onChange={() => setSel(sel.includes(a.id) ? sel.filter((x) => x !== a.id) : [...sel, a.id])} label={<span className="sr-only">Select {a.id}</span>} />
                  <button onClick={() => goOps('verify', 'app', { id: a.id })} className={cx('flex min-w-0 flex-1 gap-3 text-start cursor-pointer', focusRing)}>{o && <OrgLogo o={o} size={38} />}
                    <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{o?.name}</span><span className="block text-[12px] text-ink-3">{a.id} · {a.industry} · {fmtD(a.submitted)}</span><span className="mt-1.5 flex flex-wrap items-center gap-2"><AppBadge s={a.status} /><PriorityTag p={a.priority} /></span><span className="mt-1 block text-[12px] text-ink-3">Reviewer: {a.reviewer ?? 'Unassigned'}</span></span></button>
                </li>); })}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={pages} onPage={setPage} total={rows.length} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      {assign && <AssignDialog apps={assign} onClose={() => setAssign(null)} onDone={() => setSel([])} />}
      <p className="mt-3 text-[12px] text-ink-3">Demonstration data · actions update this prototype only.</p>
    </>
  );
}

/* ================= Screen 4 — assign reviewer ================= */
export function AssignDialog({ apps: targets, onClose, onDone }: { apps: Application[]; onClose: () => void; onDone?: () => void }) {
  const { setApps } = useOps();
  const { toast } = useAdmin();
  const one = targets.length === 1 ? targets[0] : null;
  const [rev, setRev] = useState<string | null>(one?.reviewer ?? null);
  const [prio, setPrio] = useState<string>(one?.priority ?? 'Normal');
  const [due, setDue] = useState<Date | null>(fromIso(one?.deadline ?? '2026-12-23'));
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const { apps } = useOps();
  const errs = { rev: !rev ? 'Choose a reviewer' : '', due: !due ? 'Choose a review deadline' : due < new Date('2026-12-18T00:00:00') ? 'Deadline can’t be in the past' : '' };
  const save = async () => {
    if (errs.rev || errs.due) { setTouched(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 700)); setBusy(false);
    const ids = targets.map((t) => t.id);
    setApps((as) => as.map((a) => (ids.includes(a.id) ? { ...a, reviewer: rev, priority: prio as Priority, deadline: iso(due!),
      history: [{ id: `as${Date.now()}${a.id}`, at: now(), actor: ADMIN.name, kind: 'assigned' as const, text: `${a.reviewer ? 'reassigned' : 'assigned'} ${rev} as reviewer`, detail: `Priority ${prio} · due ${fmtD(iso(due!))}${note ? ` · “${note}”` : ''}` }, ...a.history],
      notes: note ? [...a.notes, { id: `an${Date.now()}`, at: now(), author: ADMIN.name, text: `Assignment note: ${note}` }] : a.notes } : a)));
    toast({ tone: 'success', title: targets.length > 1 ? `${targets.length} applications assigned to ${rev}` : `${rev} assigned`, body: `${rev} would be notified. ${PROTO_NOTE}` });
    onDone?.(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={one ? 'Assign reviewer' : `Assign reviewer to ${targets.length} applications`} icon="user" tone="brand" size="md"
      description={one ? `${one.id}` : targets.map((t) => t.id).join(', ')}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={save}>Assign reviewer</Button></>}>
      <div className="space-y-4">
        <Field label="Reviewer" htmlFor="as-rev" required error={touched && errs.rev ? errs.rev : undefined}>
          <Select id="as-rev" value={rev} onChange={setRev} invalid={touched && !!errs.rev} placeholder="Choose a reviewer" options={REVIEWERS.map((r) => ({ value: r, label: r, hint: `${apps.filter((a) => OPEN(a) && a.reviewer === r).length} open` }))} />
        </Field>
        <fieldset><legend className="mb-1.5 text-[13px] font-medium">Assignment priority</legend><RadioGroup name="as-prio" inline value={prio} onChange={setPrio} options={[{ value: 'Normal', label: 'Normal' }, { value: 'High', label: 'High' }, { value: 'Urgent', label: 'Urgent' }]} /></fieldset>
        <Field label="Review deadline" htmlFor="as-due" required error={touched && errs.due ? errs.due : undefined} hint="Standard target: 5 working days from submission"><DatePicker id="as-due" value={due} onChange={setDue} invalid={touched && !!errs.due} minDate={new Date('2026-12-18T00:00:00')} /></Field>
        <Field label="Internal assignment note" htmlFor="as-note" optional hint="Visible to VCS administrators only."><Textarea id="as-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please check the registry entry first — the Academy changed its legal name in 2025." /></Field>
      </div>
    </Modal>
  );
}

/* ================= Screen 5 — request more information ================= */
const INFO_ITEMS = ['Clearer copy of a document', 'Proof of signatory authority', 'Details of subject-matter experts', 'Explanation of website claims', 'Corrected business address', 'Confirmation of operating countries'];
export function InfoDialog({ app, onClose, preselect }: { app: Application; onClose: () => void; preselect?: string }) {
  const { setApps } = useOps();
  const { orgs, users, toast } = useAdmin();
  const o = orgById(orgs, app.orgId)!; const ap = userById(users, app.applicantId);
  const [items, setItems] = useState<string[]>([]);
  const [docs, setDocs] = useState<string[]>(preselect ? [preselect] : app.docs.filter((d) => d.status === 'Missing' || d.status === 'Needs replacement').map((d) => d.id));
  const [msg, setMsg] = useState(`Thank you for applying to become a VCS Academy. To continue reviewing ${o.name}, we need a little more information. Please upload the items listed below from your application status page.`);
  const [due, setDue] = useState<Date | null>(new Date('2026-12-28T12:00:00'));
  const [step, setStep] = useState<'edit' | 'preview'>('edit');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const need = [...items, ...docs.map((id) => app.docs.find((d) => d.id === id)!.name)];
  const errs = { need: need.length ? '' : 'Select at least one item or document', msg: msg.trim().length < 20 ? 'Write a message of at least 20 characters' : '', due: !due ? 'Choose a response deadline' : '' };
  const next = () => { if (Object.values(errs).some(Boolean)) { setTouched(true); return; } setStep('preview'); };
  const send = async () => {
    setBusy(true); await new Promise((r) => setTimeout(r, 800)); setBusy(false);
    updateApp(setApps, app.id, (a) => ({ ...a, status: 'More information required', infoRequest: { items: need, due: iso(due!), message: msg },
      docs: a.docs.map((d) => (docs.includes(d.id) && d.status !== 'Missing' ? { ...d, status: 'Needs replacement' as const } : d)),
      history: [{ id: `ir${Date.now()}`, at: now(), actor: ADMIN.name, kind: 'info-request', text: 'requested more information', detail: `${need.join(' · ')} · response due ${fmtD(iso(due!))}` }, ...a.history] }));
    toast({ tone: 'success', title: 'Information request recorded', body: `Status is now “More information required”. No email was sent — ${PROTO_NOTE}` });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={step === 'edit' ? 'Request more information' : 'Preview message to Academy'} icon="message" tone="brand" size="lg" description={`${app.id} · ${o.name}`}
      footer={step === 'edit' ? <><Button variant="outline" onClick={onClose}>Cancel</Button><Button rightIcon="arrow-right" onClick={next}>Preview message</Button></>
        : <><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep('edit')} disabled={busy}>Back to edit</Button><Button loading={busy} leftIcon="mail" onClick={send}>Send request</Button></>}>
      {step === 'edit' ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <fieldset className="space-y-2"><legend className="mb-1 text-[13px] font-medium">Information required</legend>
            {INFO_ITEMS.map((x) => <Checkbox key={x} checked={items.includes(x)} onChange={() => setItems(items.includes(x) ? items.filter((y) => y !== x) : [...items, x])} label={x} />)}
          </fieldset>
          <fieldset className="space-y-2"><legend className="mb-1 text-[13px] font-medium">Missing or replacement documents</legend>
            {app.docs.map((d) => <Checkbox key={d.id} checked={docs.includes(d.id)} onChange={() => setDocs(docs.includes(d.id) ? docs.filter((y) => y !== d.id) : [...docs, d.id])} label={d.name} description={d.status === 'Missing' ? 'Not uploaded' : d.status} />)}
            {touched && errs.need && <p role="alert" className="text-[12px] text-error-700">{errs.need}</p>}
          </fieldset>
          <Field label="Message to Academy" htmlFor="ir-msg" required className="md:col-span-2" error={touched && errs.msg ? errs.msg : undefined}><Textarea id="ir-msg" rows={4} maxLength={1200} value={msg} invalid={touched && !!errs.msg} onChange={(e) => setMsg(e.target.value)} /></Field>
          <Field label="Response deadline" htmlFor="ir-due" required error={touched && errs.due ? errs.due : undefined} hint="The application stays paused until the Academy responds."><DatePicker id="ir-due" value={due} onChange={setDue} minDate={new Date('2026-12-19T00:00:00')} /></Field>
        </div>
      ) : (
        <div className="rounded-card border border-line bg-surface-2 p-4">
          <div className="rounded-control border border-line bg-surface p-5 text-[14px] text-ink-2 shadow-card">
            <p className="text-[12px] text-ink-3">To: {ap ? `${fullName(ap)} <${ap.email}>` : 'Applicant'} · From: VCS Academy Verification</p>
            <p className="mt-1 text-[15px] font-semibold text-ink">Action needed: more information for your Academy application {app.id}</p>
            <hr className="my-3 border-line" />
            <p>Hello {ap?.first ?? 'there'},</p><p className="mt-2 whitespace-pre-line">{msg}</p>
            <ul className="mt-3 list-disc space-y-1 ps-5">{need.map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="mt-3">Please respond by <b className="font-semibold text-ink">{fmtD(iso(due!))}</b>. Your application keeps its place in the queue while we wait.</p>
            <p className="mt-3">— VCS Academy Verification team</p>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[12px] text-ink-3"><Icon name="info" size={13} />Prototype preview — no email or notification is delivered.</p>
        </div>
      )}
    </Modal>
  );
}

/* ================= Screen 6 — approve ================= */
export function ApproveDialog({ app, onClose }: { app: Application; onClose: () => void }) {
  const { setApps } = useOps();
  const { orgs, setOrgs, setUsers, log, toast } = useAdmin();
  const o = orgById(orgs, app.orgId)!;
  const [note, setNote] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const pct = checklistPct(app);
  const missing = app.docs.filter((d) => d.status === 'Missing');
  const ready = pct === 100 && ok;
  const go = async () => {
    setBusy(true); await new Promise((r) => setTimeout(r, 900)); setBusy(false);
    updateApp(setApps, app.id, (a) => ({ ...a, status: 'Approved', decided: '2026-12-18', reviewer: a.reviewer ?? ADMIN.name, docs: a.docs.map((d) => (d.status === 'Pending check' ? { ...d, status: 'Verified' as const } : d)),
      history: [{ id: `ap${Date.now()}`, at: now(), actor: ADMIN.name, kind: 'decision', text: 'approved the application', detail: `Organization moved to Active · Academy workspace enabled${note ? ` · “${note}”` : ''}` }, ...a.history] }));
    setOrgs((os) => os.map((x) => (x.id === o.id ? { ...x, status: 'Active', verification: { ...x.verification, status: 'Verified' } } : x)));
    setUsers((us) => us.map((u) => ({ ...u, memberships: u.memberships.map((m) => (m.orgId === o.id && m.status === 'Pending approval' ? { ...m, status: 'Active' as const, role: m.role.replace(' (applicant)', '') } : m)) })));
    log({ kind: 'admin', text: `approved Academy application ${app.id} for ${o.name}`, status: 'Active', target: { kind: 'org', id: o.id } });
    toast({ tone: 'success', title: `${o.name} approved`, body: `The organization profile now shows Active. ${PROTO_NOTE}` });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Approve Academy application" icon="badge-check" tone="success" size="lg" description={`${app.id} · ${o.name}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} disabled={!ready} onClick={go}>Approve application</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">
        <div className="flex items-center gap-3 rounded-card border border-line p-3"><OrgLogo o={o} size={44} /><div className="min-w-0"><p className="font-semibold text-ink">{o.name}</p><p className="text-[13px] text-ink-3">{o.legal} · {o.regNo} · {o.country}</p><p className="text-[13px] text-ink-3">{app.industry} → {app.category}</p></div></div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div><h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Verification summary</h3>
            <ul className="mt-2 space-y-1.5">{app.docs.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 text-[13px]"><span>{d.name}</span><Badge tone={DOC_TONE[d.status]}>{d.status}</Badge></li>)}</ul>
            <p className="mt-2 text-[12px] text-ink-3">Reviewer: {app.reviewer ?? 'Not assigned'} · Submitted {fmtD(app.submitted)}</p></div>
          <div><h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Review checklist · {pct}%</h3>
            <ul className="mt-2 space-y-1.5">{CHECKLIST.map((c) => <li key={c.k} className={cx('flex items-center gap-2 text-[13px]', app.checklist[c.k] ? 'text-ink-2' : 'text-error-700')}><Icon name={app.checklist[c.k] ? 'check-circle' : 'x-circle'} size={15} className={app.checklist[c.k] ? 'text-success' : ''} />{c.label}</li>)}</ul></div>
        </div>
        {pct < 100 && <Alert tone="warning" title="Checklist incomplete">Complete every checklist item before approving. Close this dialog and tick the remaining items in the review panel.</Alert>}
        {missing.length > 0 && pct === 100 && <Alert tone="warning" title={`${missing.length} document marked missing`}>You confirmed the documents were reviewed. Make sure an alternative was accepted and record it in the note.</Alert>}
        <Alert tone="info" title="What approval means">Approval verifies the organization so it can proceed to the Academy workspace and prepare products. It does <b>not</b> award any certification or accreditation, and products still go through content moderation before they’re published.</Alert>
        <Field label="Approval note" htmlFor="ap-note" optional hint="Saved to the review history. Visible to VCS administrators only."><Textarea id="ap-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Registry entry confirmed; signatory is a listed director." /></Field>
        <Checkbox checked={ok} onChange={setOk} label="I confirm the organization’s identity and documents were reviewed against the checklist." description="Required to approve." />
      </div>
    </Modal>
  );
}

/* ================= Screen 7 — reject ================= */
const REJECT_REASONS = ['Identity could not be verified', 'Registration details do not match public records', 'Required documents missing or invalid', 'Unconfirmed affiliation or certification claims', 'Proposed content breaches content policy', 'Duplicate application', 'Other'];
export function RejectDialog({ app, onClose }: { app: Application; onClose: () => void }) {
  const { setApps } = useOps();
  const { orgs, setOrgs, log, toast } = useAdmin();
  const o = orgById(orgs, app.orgId)!;
  const [reason, setReason] = useState<string | null>(null);
  const [expl, setExpl] = useState('');
  const [internal, setInternal] = useState('');
  const [msg, setMsg] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (reason) setMsg(`Thank you for applying to become a VCS Academy. After reviewing ${o.name}, we are unable to approve the application at this time.\n\nReason: ${reason}.\n\nYour personal VCS account is not affected, and you are welcome to submit a new application once this has been addressed.`); }, [reason]);
  const errs = { expl: expl.trim().length < 20 ? 'Explain the decision in at least 20 characters' : '', msg: msg.trim().length < 20 ? 'Write a message to the applicant' : '' };
  const go = async () => {
    if (errs.expl || errs.msg) { setTouched(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 900)); setBusy(false);
    updateApp(setApps, app.id, (a) => ({ ...a, status: 'Rejected', decided: '2026-12-18', reviewer: a.reviewer ?? ADMIN.name,
      notes: internal ? [...a.notes, { id: `rn${Date.now()}`, at: now(), author: ADMIN.name, text: `Rejection (internal): ${internal}` }] : a.notes,
      history: [{ id: `rj${Date.now()}`, at: now(), actor: ADMIN.name, kind: 'decision', text: 'rejected the application', detail: `${reason} — ${expl}` }, ...a.history] }));
    setOrgs((os) => os.map((x) => (x.id === o.id ? { ...x, status: 'Rejected', verification: { ...x.verification, status: 'Rejected' } } : x)));
    log({ kind: 'admin', text: `rejected Academy application ${app.id} for ${o.name} — “${reason}”`, status: 'Rejected', target: { kind: 'org', id: o.id } });
    toast({ tone: 'success', title: 'Application rejected', body: `The organization profile now shows Rejected. No email was sent — ${PROTO_NOTE}` });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Reject Academy application" icon="x-circle" tone="error" size="lg" description={`${app.id} · ${o.name}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="destructive" loading={busy} disabled={!reason} onClick={go}>Reject application</Button></>}>
      <div className="space-y-4">
        <Field label="Rejection reason" htmlFor="rj-reason" required hint="Choose a reason to enable rejection."><Select id="rj-reason" value={reason} onChange={setReason} placeholder="Choose a reason" options={REJECT_REASONS.map((r) => ({ value: r, label: r }))} /></Field>
        <Field label="Detailed explanation" htmlFor="rj-expl" required error={touched && errs.expl ? errs.expl : undefined} hint="Recorded in the review history."><Textarea id="rj-expl" rows={3} maxLength={1000} value={expl} invalid={touched && !!errs.expl} onChange={(e) => setExpl(e.target.value)} placeholder="What you checked, what didn’t match, and the evidence." /></Field>
        <Field label="Internal notes" htmlFor="rj-int" optional hint="Visible to VCS administrators only."><Textarea id="rj-int" rows={2} maxLength={500} value={internal} onChange={(e) => setInternal(e.target.value)} /></Field>
        <Field label="Message to applicant" htmlFor="rj-msg" required error={touched && errs.msg ? errs.msg : undefined} hint={reason ? 'Pre-filled from the reason. Edit before sending.' : 'Choose a reason to draft the message.'}><Textarea id="rj-msg" rows={6} maxLength={1500} value={msg} invalid={touched && !!errs.msg} disabled={!reason} onChange={(e) => setMsg(e.target.value)} /></Field>
        <ul className="space-y-1.5 rounded-control border border-line bg-surface-2 p-3 text-[13px] text-ink-2">
          {['No Academy workspace or permissions are created.', 'The applicant’s personal VCS account stays active — they can still use VCS as a candidate.', 'All documents and the review history are kept for audit.'].map((x) => <li key={x} className="flex gap-2"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-ink-3" />{x}</li>)}
        </ul>
      </div>
    </Modal>
  );
}

/* ================= document preview (with zoom) ================= */
function DocPreview({ doc, app, onClose }: { doc: AppDoc; app: Application; onClose: () => void }) {
  const { orgs, toast } = useAdmin();
  const o = orgById(orgs, app.orgId)!;
  const [zoom, setZoom] = useState(100);
  const [pg, setPg] = useState(1);
  return (
    <Modal open onClose={onClose} title={doc.name} icon="file" size="lg" description={`${doc.category} · uploaded ${fmtD(doc.uploaded)} · ${doc.size}`}
      footer={<><Button variant="outline" leftIcon="download" onClick={() => toast({ tone: 'info', title: 'Download', body: 'Prototype — no file is downloaded.' })}>Download</Button><Button onClick={onClose}>Close</Button></>}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <Button size="sm" variant="outline" leftIcon="minus" aria-label="Zoom out" onClick={() => setZoom(Math.max(50, zoom - 25))} disabled={zoom <= 50}>Zoom out</Button>
        <span className="w-14 text-center text-[13px] tabular" aria-live="polite">{zoom}%</span>
        <Button size="sm" variant="outline" leftIcon="plus" aria-label="Zoom in" onClick={() => setZoom(Math.min(200, zoom + 25))} disabled={zoom >= 200}>Zoom in</Button>
        <Button size="sm" variant="ghost" onClick={() => setZoom(100)}>Fit</Button>
        <span className="ms-auto flex items-center gap-1 text-[13px]"><Button size="sm" variant="ghost" aria-label="Previous page" leftIcon="chevron-left" onClick={() => setPg(Math.max(1, pg - 1))} disabled={pg === 1} />Page {pg} of {doc.pages}<Button size="sm" variant="ghost" aria-label="Next page" leftIcon="chevron-right" onClick={() => setPg(Math.min(doc.pages, pg + 1))} disabled={pg === doc.pages} /></span>
      </div>
      <div className="mt-3 h-[52vh] overflow-auto rounded-control bg-surface-2 p-4">
        <div className="mx-auto origin-top rounded-sm border border-line bg-white p-8 shadow-card transition-transform" style={{ width: 480, transform: `scale(${zoom / 100})` }}>
          <div className="relative">
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[40px] font-bold uppercase tracking-widest text-ink/5 -rotate-12" aria-hidden="true">Sample</span>
            <p className="text-center text-[11px] uppercase tracking-[0.2em] text-ink-3">{doc.category}</p>
            <p className="mt-2 text-center text-[20px] font-semibold text-ink">{doc.name}</p>
            <hr className="my-4 border-line" />
            <DL cols={1} rows={[['Organization', o.legal], ['Registration number', o.regNo], ['Registered address', o.address], ['Issued', fmtD(doc.uploaded)], ['Page', `${pg} of ${doc.pages}`]]} />
            <p className="mt-6 text-[11px] text-ink-3">Demonstration document generated for the prototype. VCS stores the original upload securely; reviewers see it in this viewer only.</p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ================= Screens 3 & 8 — application review workspace + history ================= */
export function AppDetailPage() {
  const { apps, setApps } = useOps();
  const { orgs, users, go, toast } = useAdmin();
  const { goOps, rid, rtab, rdialog } = useOpsNav();
  const app = apps.find((a) => a.id === rid);
  const [dialog, setDialog] = useState<string | null>(rdialog ?? null);
  const [docOpen, setDocOpen] = useState<AppDoc | null>(null);
  const [infoDoc, setInfoDoc] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const [noteErr, setNoteErr] = useState(false);
  const loading = useLoading(`app-${rid}`);
  if (!app) return <EmptyState icon="clipboard" title="Application not found" action={<Button onClick={() => goOps('verify', 'list')}>Back to applications</Button>} />;
  const o = orgById(orgs, app.orgId)!; const ap = userById(users, app.applicantId);
  const tab = rtab === 'history' ? 'history' : 'application';
  const decided = !OPEN(app);
  const started = app.status !== 'Pending review';
  const pct = checklistPct(app);
  const toggle = (k: keyof Application['checklist']) => updateApp(setApps, app.id, (a) => ({ ...a, checklist: { ...a.checklist, [k]: !a.checklist[k] } }));
  const addNote = () => { if (note.trim().length < 3) { setNoteErr(true); return; } updateApp(setApps, app.id, (a) => ({ ...a, notes: [...a.notes, { id: `n${Date.now()}`, at: now(), author: ADMIN.name, text: note.trim() }] })); setNote(''); toast({ tone: 'success', title: 'Reviewer note saved', body: PROTO_NOTE }); };
  const markUnder = (r: string) => { updateApp(setApps, app.id, (a) => ({ ...a, status: 'Under review', reviewer: a.reviewer ?? ADMIN.name, history: [{ id: `ur${Date.now()}`, at: now(), actor: ADMIN.name, kind: 'status', text: 'marked the application as under review', detail: `Status changed: ${a.status} → Under review${a.reviewer ? '' : ` · ${ADMIN.name} assigned automatically`}${r ? ` · “${r}”` : ''}` }, ...a.history] })); toast({ tone: 'success', title: 'Review started', body: `The Academy’s status page shows “Under review”. ${PROTO_NOTE}` }); setDialog(null); };
  const actions: [string, string, IconName, boolean, string?][] = [
    ['assign', app.reviewer ? 'Reassign reviewer' : 'Assign reviewer', 'user', decided],
    ['under-review', 'Mark as under review', 'eye', decided || app.status === 'Under review', app.status === 'Under review' ? 'Already under review' : undefined],
    ['info', 'Request more information', 'message', decided],
    ['approve', 'Approve application', 'badge-check', decided],
    ['reject', 'Reject application', 'x-circle', decided],
  ];
  const timeline: TimelineItem[] = app.history.map((h) => ({ id: h.id, at: h.at, actor: h.actor, text: h.text, detail: h.detail, icon: EV_ICON[h.kind][0], tone: h.kind === 'decision' ? (h.text.includes('reject') ? 'error' : 'success') : EV_ICON[h.kind][1] }));
  return (
    <>
      <AdminHeader back={{ label: 'All applications', onClick: () => goOps('verify', 'list') }}
        title={<span className="flex items-center gap-3"><OrgLogo o={o} size={44} />{o.name}</span>} meta={<><AppBadge s={app.status} /><PriorityTag p={app.priority} /></>}
        description={<span className="flex flex-wrap items-center gap-x-3"><IdText>{app.id}</IdText><span>Academy application · submitted {fmtD(app.submitted)}</span></span>}
        actions={<><Button variant="outline" leftIcon="building" onClick={() => go({ name: 'org', id: o.id })}>View organization</Button><Button variant="outline" leftIcon="users" onClick={() => go({ name: 'org', id: o.id, tab: 'members' })}>Members</Button></>} />
      {app.status === 'Under review' && <div className="mb-4"><Alert tone="info" title={`Review in progress · ${app.reviewer}`}>Checklist {pct}% complete. <DueText iso={app.deadline} /> · the Academy sees “Under review”.</Alert></div>}
      {app.status === 'Pending review' && <div className="mb-4"><Alert tone="warning" title={app.reviewer ? `Assigned to ${app.reviewer} · not started` : 'Awaiting reviewer assignment'} action={<Button size="sm" variant="outline" onClick={() => setDialog(app.reviewer ? 'under-review' : 'assign')}>{app.reviewer ? 'Start review' : 'Assign reviewer'}</Button>}>Submitted {fmtD(app.submitted)} · target decision by {fmtD(app.deadline)}.</Alert></div>}
      {app.status === 'More information required' && app.infoRequest && <div className="mb-4"><Alert tone="warning" title="Waiting for the Academy’s response">Requested: {app.infoRequest.items.join(', ')} · response due {fmtD(app.infoRequest.due)}.</Alert></div>}
      {app.status === 'Approved' && <div className="mb-4"><Alert tone="success" title={`Approved on ${fmtD(app.decided ?? null)}`}>{o.name} is verified and can use its Academy workspace. This is not a certification or accreditation.</Alert></div>}
      {app.status === 'Rejected' && <div className="mb-4"><Alert tone="error" title={`Rejected on ${fmtD(app.decided ?? null)}`}>{app.history.find((h) => h.kind === 'decision')?.detail}</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="mb-4"><ModuleTabs label="Application" value={tab} onChange={(t) => goOps('verify', 'app', { id: app.id, tab: t })} tabs={[{ value: 'application', label: 'Application', icon: 'file' }, { value: 'history', label: 'Review history', icon: 'clock', count: app.history.length }]} /></div>
          {loading ? <TableSkeleton rows={5} /> : tab === 'history' ? (
            <Panel title="Application review history" actions={<Badge tone="neutral">Oldest at the bottom</Badge>}><Timeline items={timeline} /><p className="mt-2 border-t border-line pt-3 text-[12px] text-ink-3"><Icon name="lock" size={12} className="me-1 inline" />History is append-only and kept for audit after a decision.</p></Panel>
          ) : (
            <div className="space-y-5">
              <Panel title="A · Application summary"><DL rows={[['Application ID', <span className="font-mono text-[13px]">{app.id}</span>], ['Organization name', o.name], ['Organization type', 'Academy'], ['Industry and category', `${app.industry} → ${app.category}`], ['Country', app.country], ['Submission date', fmtD(app.submitted)], ['Current status', <AppBadge s={app.status} />], ['Assigned reviewer', app.reviewer ?? 'Unassigned'], ['Priority', <PriorityTag p={app.priority} />], ['Review deadline', <DueText iso={app.deadline} />]]} /></Panel>
              <Panel title="B · Business information"><DL rows={[['Legal business name', o.legal], ['Registration number', <span className="font-mono text-[13px]">{o.regNo}</span>], ['Website', <a href="#" onClick={(e) => e.preventDefault()} className="text-brand-dark hover:underline">{o.website}</a>], ['Business address', o.address], ['Business description', app.description], ['Operating countries', app.operating.join(', ')], ['Primary contact', ap ? <button onClick={() => go({ name: 'user', id: ap.id })} className={cx('text-brand-dark hover:underline cursor-pointer', focusRing)}>{fullName(ap)}</button> : '—'], ['Contact email · phone', ap ? `${ap.email} · ${ap.phone}` : '—'], ['Organization record', <span className="inline-flex items-center gap-2"><OrgBadge s={o.status} /><button onClick={() => go({ name: 'org', id: o.id })} className={cx('text-[13px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{o.id}</button></span>]]} /></Panel>
              <Panel title="C · Academy profile">
                <div className="flex gap-4"><OrgLogo o={o} size={56} /><p className="text-[14px] text-ink-2">{app.description}</p></div>
                <div className="mt-4"><DL rows={[['Training / certification-preparation services', <ul className="list-disc ps-5">{app.services.map((s) => <li key={s}>{s}</li>)}</ul>], ['Relevant experience', app.experience], ['Target industries', <span className="flex flex-wrap gap-1">{app.targets.map((t) => <Badge key={t} tone="neutral">{t}</Badge>)}</span>], ['Proposed certification-preparation products', <ul className="list-disc ps-5">{app.proposed.map((s) => <li key={s}>{s}</li>)}</ul>]]} /></div>
              </Panel>
              <Panel title="D · Verification documents" actions={<span className="text-[12px] text-ink-3">{app.docs.filter((d) => d.status === 'Verified').length} of {app.docs.length} verified</span>}>
                <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">{app.docs.map((d) => (
                  <li key={d.id} className={cx('flex flex-col rounded-card border p-4', d.status === 'Missing' ? 'border-dashed border-error/50 bg-error-50/40' : 'border-line')}>
                    <div className="flex items-start gap-3"><span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-control', d.status === 'Missing' ? 'bg-error-50 text-error-700' : 'bg-brand-50 text-brand-dark')}><Icon name={d.status === 'Missing' ? 'alert' : 'file'} size={19} /></span>
                      <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{d.name}</p><p className="text-[12px] text-ink-3">{d.category}</p><p className="text-[12px] text-ink-3">{d.uploaded ? `Uploaded ${fmtD(d.uploaded)} · ${d.size}` : 'Not uploaded by the Academy'}</p></div>
                      <Badge tone={DOC_TONE[d.status]}>{d.status}</Badge></div>
                    <div className="mt-3 flex flex-wrap gap-2">{d.status === 'Missing'
                      ? <Button size="sm" variant="outline" leftIcon="message" disabled={decided} onClick={() => { setInfoDoc(d.id); setDialog('info'); }}>Request this document</Button>
                      : <><Button size="sm" variant="outline" leftIcon="eye" onClick={() => setDocOpen(d)}>Preview</Button><Button size="sm" variant="ghost" leftIcon="download" onClick={() => toast({ tone: 'info', title: 'Download', body: 'Prototype — no file is downloaded.' })}>Download</Button>
                        {!decided && d.status !== 'Verified' && <Button size="sm" variant="ghost" leftIcon="check" onClick={() => updateApp(setApps, app.id, (a) => ({ ...a, docs: a.docs.map((x) => (x.id === d.id ? { ...x, status: 'Verified' } : x)), history: [{ id: `dv${Date.now()}`, at: now(), actor: ADMIN.name, kind: 'documents', text: `marked “${d.name}” as verified` }, ...a.history] }))}>Mark verified</Button>}</>}
                    </div>
                  </li>))}</ul>
              </Panel>
            </div>
          )}
        </div>
        <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
          <Panel title="G · Decision">
            <div className="space-y-2">{actions.map(([k, l, ic, dis, why]) => (
              <Button key={k} className="w-full justify-start" variant={k === 'approve' ? 'primary' : k === 'reject' ? 'destructive' : 'outline'} leftIcon={ic} disabled={dis} title={why} onClick={() => { setInfoDoc(undefined); setDialog(k); }}>{l}</Button>))}</div>
            {decided && <p className="mt-3 text-[12px] text-ink-3">A decision is recorded. Decisions are final in this prototype — the Academy can submit a new application.</p>}
          </Panel>
          <Panel title="E · Review checklist" actions={<span className={cx('text-[13px] font-semibold tabular', pct === 100 ? 'text-success-700' : 'text-ink-2')}>{pct}%</span>}>
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist completion"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
            {!started && !decided && <div className="mb-3 rounded-control bg-warning-50 p-3 text-[13px] text-warning-700">Start the review to use the checklist. <button onClick={() => setDialog(app.reviewer ? 'under-review' : 'assign')} className={cx('font-semibold underline cursor-pointer', focusRing)}>{app.reviewer ? 'Mark as under review' : 'Assign a reviewer'}</button></div>}
            <ul className="space-y-2.5">{CHECKLIST.map((c) => <li key={c.k}><Checkbox checked={app.checklist[c.k]} disabled={decided || !started} onChange={() => toggle(c.k)} label={c.label} description={c.hint} /></li>)}</ul>
          </Panel>
          <Panel title="F · Review notes" actions={<Badge tone="neutral">{app.notes.length}</Badge>}>
            {app.notes.length ? <ol className="space-y-3">{[...app.notes].reverse().map((n) => <li key={n.id} className="flex gap-2.5"><Avatar name={n.author} size={28} /><div className="min-w-0"><p className="text-[12px] text-ink-3"><b className="font-semibold text-ink">{n.author}</b> · {fmtD(n.at)} {n.at.slice(11, 16)}</p><p className="text-[13px] text-ink-2">{n.text}</p></div></li>)}</ol> : <p className="text-[13px] text-ink-3">No reviewer notes yet.</p>}
            <div className="mt-4 border-t border-line pt-4"><Field label="Add internal note" htmlFor="rv-note" error={noteErr ? 'Write a note before saving' : undefined}><Textarea id="rv-note" rows={3} maxLength={800} value={note} invalid={noteErr} onChange={(e) => { setNote(e.target.value); setNoteErr(false); }} /></Field><Button className="mt-2 w-full" size="sm" variant="outline" leftIcon="plus" onClick={addNote}>Save note</Button></div>
            <div className="mt-4 border-t border-line pt-3"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Decision history</p>
              {app.history.filter((h) => h.kind === 'decision' || h.kind === 'info-request' || h.kind === 'status').length ? <ul className="mt-2 space-y-1.5">{app.history.filter((h) => h.kind === 'decision' || h.kind === 'info-request' || h.kind === 'status').map((h) => <li key={h.id} className="text-[12px] text-ink-2"><Icon name={EV_ICON[h.kind][0]} size={12} className="me-1 inline text-ink-3" />{fmtD(h.at)} · {h.actor} {h.text}</li>)}</ul> : <p className="mt-1 text-[12px] text-ink-3">No decisions yet.</p>}
              <button onClick={() => goOps('verify', 'app', { id: app.id, tab: 'history' })} className={cx('mt-2 text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Full review history</button></div>
          </Panel>
        </aside>
      </div>
      {dialog === 'assign' && <AssignDialog apps={[app]} onClose={() => setDialog(null)} />}
      {dialog === 'under-review' && <ConfirmDialog open onClose={() => setDialog(null)} title="Mark as under review?" icon="eye" tone="info" confirmLabel="Start review" reason="optional" reasonLabel="Note"
        body={<>The Academy’s status page changes to <b className="font-semibold text-ink">Under review</b>.{!app.reviewer && <> You’ll be assigned as reviewer.</>}</>} consequences={['The review checklist becomes available.', 'The review deadline stays as set.', 'Recorded in the review history.']} onConfirm={markUnder} />}
      {dialog === 'info' && <InfoDialog app={app} preselect={infoDoc} onClose={() => setDialog(null)} />}
      {dialog === 'approve' && <ApproveDialog app={app} onClose={() => setDialog(null)} />}
      {dialog === 'reject' && <RejectDialog app={app} onClose={() => setDialog(null)} />}
      {docOpen && <DocPreview doc={docOpen} app={app} onClose={() => setDocOpen(null)} />}
    </>
  );
}
export { APP_ICON, APP_TONE };
