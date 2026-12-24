/* VCS · M5 · Module C — Platform Content Moderation.
   Oversight of public marketplace content (Academy profiles, product listings, public descriptions). Not an exam manager:
   moderators never edit an Academy's questions — they approve, request changes, hide, reject or escalate, with a recorded reason.
   A report is an allegation, not a finding: every case shows the evidence and context before a decision. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, Drawer, EmptyState, Field, Menu, Modal, Pagination, SearchField, Select, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, IdText, LoadError, NoResults, OrgLogo, Panel, TableSkeleton, orgById, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { ADMIN, fmtD } from '@/data/domain/admin';
import { CASE_TONE, CaseBadge, KpiTile, ModuleTabs, OUTCOME_TONE, PROTO_NOTE, PriorityTag, REPORT_TONE, SortTh, Timeline, cmp, useOps, useOpsNav, type Sort } from '@/features/admin/operations/kit';
import { MOD_SERIES, REPORT_CATS, REVIEWERS, adminRole, adminWithRole, type CaseStatus, type ContentType, type ModCase, type ModEvent, type Priority, type Report } from '@/data/domain/adminOperations';

type View = 'home' | 'queue' | 'reports' | 'history';
const TYPES: ContentType[] = ['Academy Profile', 'Product Listing', 'Public Description'];
const TYPE_ICON: Record<ContentType, IconName> = { 'Academy Profile': 'store', 'Product Listing': 'tags', 'Public Description': 'file' };
const STATUSES: CaseStatus[] = ['Pending', 'Under review', 'Resolved'];
const OPEN = (c: ModCase) => c.status !== 'Resolved';
const now = () => { const d = new Date(); return `2026-12-18T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const ACTION_ICON: Record<ModEvent['action'], [IconName, 'success' | 'error' | 'warning' | 'brand' | 'info' | 'neutral']> = { Approved: ['check-circle', 'success'], Rejected: ['x-circle', 'error'], 'Hidden temporarily': ['eye', 'warning'], 'Changes requested': ['edit', 'brand'], 'Report resolved': ['check', 'info'], Escalated: ['arrow-up', 'error'], Assigned: ['user', 'neutral'], Restored: ['refresh', 'success'] };

function ModTabs({ value }: { value: View }) {
  const { goOps } = useOpsNav();
  const { cases, reports } = useOps();
  return <ModuleTabs label="Content moderation" value={value} onChange={(v) => goOps('moderation', v)} tabs={[{ value: 'home', label: 'Overview', icon: 'dashboard' }, { value: 'queue', label: 'Moderation queue', icon: 'inbox', count: cases.filter(OPEN).length }, { value: 'reports', label: 'Reported content', icon: 'alert', count: reports.filter((r) => r.status === 'Open' || r.status === 'Under review').length }, { value: 'history', label: 'Moderation history', icon: 'clock' }]} />;
}
const Header = ({ actions }: { actions?: ReactNode }) => <AdminHeader title="Content Moderation" meta={<Badge tone="warning">Demonstration data</Badge>} description="Review public marketplace content — Academy profiles, product listings and public descriptions. Decisions are recorded with a reason. Exam questions are never edited here." actions={actions} />;

/* ================= Screen 19 — dashboard ================= */
export function ModerationHome() {
  const { cases, reports, modHistory } = useOps();
  const { dataMode } = useAdmin();
  const { goOps } = useOpsNav();
  const loading = useLoading('mod-home');
  if (dataMode === 'error') return <><Header /><ModTabs value="home" /><LoadError what="moderation cases" onRetry={() => goOps('moderation', 'home')} /></>;
  const list = dataMode === 'empty' ? [] : cases;
  const open = list.filter(OPEN);
  const S = MOD_SERIES;
  const byType = TYPES.map((t) => ({ k: t, v: list.filter((c) => c.type === t).length, icon: <Icon name={TYPE_ICON[t]} size={13} /> }));
  const byStatus = [...STATUSES.map((s) => ({ k: s, v: list.filter((c) => c.status === s).length, color: s === 'Pending' ? '#D97706' : s === 'Under review' ? '#257DE0' : '#16A34A' })), { k: 'Escalated (open)', v: open.filter((c) => c.escalated).length, color: '#DC2626' }];
  return (
    <>
      <Header actions={<Button leftIcon="inbox" onClick={() => goOps('moderation', 'queue', { filter: { status: 'open' } })}>Open queue</Button>} />
      <ModTabs value="home" />
      {dataMode === 'empty' && <div className="mb-4"><Alert tone="info" title="Nothing to moderate">New Academy profiles, product listings and user reports appear here.</Alert></div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile loading={loading} label="Total awaiting review" value={open.length} icon="inbox" tone="warning" onClick={() => goOps('moderation', 'queue', { filter: { status: 'open' } })} />
        <KpiTile loading={loading} label="Pending Academy profiles" value={open.filter((c) => c.type === 'Academy Profile').length} icon="store" tone="brand" onClick={() => goOps('moderation', 'queue', { filter: { status: 'open', type: 'Academy Profile' } })} />
        <KpiTile loading={loading} label="Pending product listings" value={open.filter((c) => c.type === 'Product Listing').length} icon="tags" tone="info" onClick={() => goOps('moderation', 'queue', { filter: { status: 'open', type: 'Product Listing' } })} />
        <KpiTile loading={loading} label="Reported content" value={dataMode === 'empty' ? 0 : reports.filter((r) => r.status === 'Open' || r.status === 'Under review').length} icon="alert" tone="error" hint="Open reports" onClick={() => goOps('moderation', 'reports', { filter: { status: 'active' } })} />
        <KpiTile loading={loading} label="Flagged content" value={open.filter((c) => c.source === 'Automated flag').length} icon="sparkle" tone="warning" hint="Automated wording checks" onClick={() => goOps('moderation', 'queue', { filter: { status: 'open', source: 'Automated flag' } })} />
        <KpiTile loading={loading} label="Resolved cases" value={list.filter((c) => c.status === 'Resolved').length} icon="check-circle" tone="success" onClick={() => goOps('moderation', 'queue', { filter: { status: 'Resolved' } })} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ChartCard title="Moderation cases over time" subtitle="Cases opened and resolved per month" legend={[{ name: 'Opened', color: SERIES[0] }, { name: 'Resolved', color: SERIES[1] }]} table={{ head: ['Month', 'Opened', 'Resolved'], rows: S.labels.map((l, i) => [l, S.opened[i], S.resolved[i]]) }}>
          <GroupedBars labels={S.labels} series={[{ name: 'Opened', color: SERIES[0], values: S.opened }, { name: 'Resolved', color: SERIES[1], values: S.resolved }]} height={170} />
        </ChartCard>
        <ChartCard title="Resolution time" subtitle="Median hours from case opened to decision" table={{ head: ['Month', 'Median hours'], rows: S.labels.map((l, i) => [l, S.hours[i]]) }}>
          <div className="mb-2 flex items-baseline gap-2"><span className="text-[28px] font-semibold tabular">{S.hours[S.hours.length - 1]} h</span><span className="text-[13px] text-ink-3">this month · target 48 h</span></div>
          <LineMultiples labels={S.labels} panels={[{ name: 'Median resolution hours', color: SERIES[0], values: S.hours }]} height={110} />
        </ChartCard>
        <ChartCard title="Cases by content type" subtitle={`${list.length} cases in the sample`} table={{ head: ['Content type', 'Cases'], rows: byType.map((x) => [x.k, x.v]) }}><HBarList items={byType} /></ChartCard>
        <ChartCard title="Cases by moderation status" subtitle="Escalated cases are counted inside their status too" table={{ head: ['Status', 'Cases'], rows: byStatus.map((x) => [x.k, x.v]) }}><HBarList items={byStatus} /></ChartCard>
      </div>
      <div className="mt-5"><Panel title="Recent moderation activity" actions={<Button size="sm" variant="ghost" onClick={() => goOps('moderation', 'history')}>Full history</Button>}>
        {modHistory.length && dataMode !== 'empty' ? <Timeline items={modHistory.slice(0, 6).map((h) => ({ id: h.id, at: h.at, actor: h.moderator, icon: ACTION_ICON[h.action][0], tone: ACTION_ICON[h.action][1], text: <>{h.action.toLowerCase()} · <button onClick={() => goOps('moderation', 'case', { id: h.caseId })} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{h.title}</button></>, detail: h.reason }))} />
          : <EmptyState compact icon="clock" title="No moderation activity yet" />}
      </Panel></div>
    </>
  );
}

/* ================= assign moderator ================= */
function AssignModerator({ targets, onClose, onDone }: { targets: ModCase[]; onClose: () => void; onDone?: () => void }) {
  const { setCases, logMod, cases } = useOps();
  const { toast } = useAdmin();
  const [m, setM] = useState<string | null>(targets.length === 1 ? targets[0].moderator : null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!m) { setErr(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 600)); setBusy(false);
    const ids = targets.map((t) => t.id);
    setCases((cs) => cs.map((c) => (ids.includes(c.id) ? { ...c, moderator: m } : c)));
    targets.forEach((t) => logMod({ action: 'Assigned', caseId: t.id, title: t.title, reason: `Assigned to ${m}${note ? ` — ${note}` : ''}` }));
    toast({ tone: 'success', title: targets.length > 1 ? `${targets.length} cases assigned to ${m}` : `${m} assigned`, body: PROTO_NOTE });
    onDone?.(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={targets.length > 1 ? `Assign ${targets.length} cases` : 'Assign moderator'} icon="user" tone="brand" description={targets.map((t) => t.id).join(', ')}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={save}>Assign</Button></>}>
      <div className="space-y-4">
        <Field label="Moderator" htmlFor="am-m" required error={err ? 'Choose a moderator' : undefined}><Select id="am-m" value={m} onChange={(v) => { setM(v); setErr(false); }} invalid={err} placeholder="Choose a moderator" options={REVIEWERS.map((r) => ({ value: r, label: adminWithRole(r), hint: `${cases.filter((c) => OPEN(c) && c.moderator === r).length} open` }))} /></Field>
        <Field label="Note" htmlFor="am-n" optional><Textarea id="am-n" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

/* ================= Screen 20 — moderation queue ================= */
type F = { q: string; type: string; status: string; priority: string; submitted: string; academy: string; moderator: string; source: string };
const EMPTY_F: F = { q: '', type: '', status: '', priority: '', submitted: 'any', academy: '', moderator: '', source: '' };
type SK = 'id' | 'submitted' | 'reports' | 'priority' | 'status';
export function QueuePage() {
  const { cases, reports } = useOps();
  const { orgs, dataMode, go } = useAdmin();
  const { goOps, rfilter } = useOpsNav();
  const [f, setF] = useState<F>({ ...EMPTY_F, ...rfilter });
  const [showF, setShowF] = useState(!!rfilter);
  const [sort, setSort] = useState<Sort<SK>>({ k: 'priority', d: 1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>([]);
  const [assign, setAssign] = useState<ModCase[] | null>(null);
  const [retry, setRetry] = useState(0);
  const loading = useLoading(`queue-${retry}`);
  useEffect(() => setPage(1), [f, size]);
  const all = dataMode === 'empty' ? [] : cases;
  const rc = (c: ModCase) => reports.filter((r) => r.caseId === c.id).length;
  const pr: Record<Priority, number> = { Urgent: 0, High: 1, Normal: 2 };
  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return all.filter((c) => (!q || `${c.id} ${c.title} ${orgById(orgs, c.orgId)?.name}`.toLowerCase().includes(q)) && (!f.type || c.type === f.type)
      && (!f.status || (f.status === 'open' ? OPEN(c) : f.status === 'escalated' ? OPEN(c) && !!c.escalated : c.status === f.status)) && (!f.priority || c.priority === f.priority)
      && (f.submitted === 'any' || (Date.parse('2026-12-18') - Date.parse(c.submitted)) / 864e5 <= Number(f.submitted)) && (!f.academy || c.orgId === f.academy)
      && (!f.moderator || (f.moderator === 'none' ? !c.moderator : c.moderator === f.moderator)) && (!f.source || c.source === f.source))
      .sort(cmp((c) => (sort.k === 'id' ? c.id : sort.k === 'reports' ? rc(c) : sort.k === 'priority' ? pr[c.priority] * 10 + STATUSES.indexOf(c.status) : sort.k === 'status' ? STATUSES.indexOf(c.status) : c.submitted), sort.d));
  }, [all, f, sort, reports, orgs]);
  const visible = rows.slice((page - 1) * size, page * size);
  const fc = (['type', 'status', 'priority', 'academy', 'moderator', 'source'] as const).filter((k) => f[k]).length + (f.submitted !== 'any' ? 1 : 0);
  const allOn = visible.length > 0 && visible.every((c) => sel.includes(c.id));
  const academies = [...new Set(cases.map((c) => c.orgId))].map((id) => orgById(orgs, id)!).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Header /><ModTabs value="queue" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search case ID, content title or Academy" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <Button size="sm" variant={f.status === 'escalated' ? 'secondary' : 'outline'} leftIcon="arrow-up" onClick={() => setF({ ...f, status: f.status === 'escalated' ? '' : 'escalated' })}>Escalated</Button>
            <Button variant={showF ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowF(!showF)} aria-expanded={showF}>Filters{fc > 0 && <Badge tone="brand" className="ms-1">{fc}</Badge>}</Button>
          </div>
        </div>
        {showF && (
          <div className="grid grid-cols-1 gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Content type" htmlFor="mq-t"><Select id="mq-t" value={f.type} onChange={(type) => setF({ ...f, type })} options={[{ value: '', label: 'All types' }, ...TYPES.map((t) => ({ value: t, label: t }))]} /></Field>
            <Field label="Status" htmlFor="mq-s"><Select id="mq-s" value={f.status} onChange={(status) => setF({ ...f, status })} options={[{ value: '', label: 'All statuses' }, { value: 'open', label: 'All open cases' }, { value: 'escalated', label: 'Escalated (open)' }, ...STATUSES.map((s) => ({ value: s, label: s }))]} /></Field>
            <Field label="Priority" htmlFor="mq-p"><Select id="mq-p" value={f.priority} onChange={(priority) => setF({ ...f, priority })} options={[{ value: '', label: 'Any priority' }, ...['Urgent', 'High', 'Normal'].map((p) => ({ value: p, label: p }))]} /></Field>
            <Field label="Submission date" htmlFor="mq-d"><Select id="mq-d" value={f.submitted} onChange={(submitted) => setF({ ...f, submitted })} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }]} /></Field>
            <Field label="Academy" htmlFor="mq-v"><Select id="mq-v" value={f.academy} onChange={(academy) => setF({ ...f, academy })} options={[{ value: '', label: 'All Academies' }, ...academies.map((o) => ({ value: o.id, label: o.name }))]} /></Field>
            <Field label="Assigned moderator" htmlFor="mq-m"><Select id="mq-m" value={f.moderator} onChange={(moderator) => setF({ ...f, moderator })} options={[{ value: '', label: 'Anyone' }, { value: 'none', label: 'Unassigned' }, ...REVIEWERS.map((r) => ({ value: r, label: adminWithRole(r) }))]} /></Field>
            <Field label="Source" htmlFor="mq-src"><Select id="mq-src" value={f.source} onChange={(source) => setF({ ...f, source })} options={[{ value: '', label: 'Any source' }, ...['New submission', 'User reports', 'Automated flag'].map((s) => ({ value: s, label: s }))]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!fc} onClick={() => setF({ ...EMPTY_F, q: f.q })}>Clear filters</Button></div>
          </div>
        )}
        {sel.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2" role="region" aria-label="Bulk actions"><p className="me-2 text-[13px] font-semibold text-brand-dark">{sel.length} selected</p><Button size="sm" leftIcon="user" onClick={() => setAssign(cases.filter((c) => sel.includes(c.id)))}>Assign moderator</Button><span className="text-[12px] text-brand-dark/80">Decisions are made one case at a time, with a reason.</span><Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}>Clear selection</Button></div>}
        {dataMode === 'error' ? <LoadError what="the moderation queue" onRetry={() => setRetry(retry + 1)} />
          : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="inbox" title="The queue is empty" body="New submissions, automated flags and user reports create cases here." />
          : !rows.length ? <NoResults q={f.q} filtered={fc > 0} onClear={() => setF(fc ? { ...EMPTY_F, q: f.q } : { ...f, q: '' })} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1180px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <th className="w-10 px-3 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && visible.some((c) => sel.includes(c.id))} onChange={() => setSel(allOn ? [] : visible.map((c) => c.id))} label={<span className="sr-only">Select all on this page</span>} /></th>
                  <SortTh k="id" label="Case ID" sort={sort} setSort={setSort} /><SortTh label="Content type" sort={sort} setSort={setSort} /><SortTh label="Content title" sort={sort} setSort={setSort} /><SortTh label="Academy" sort={sort} setSort={setSort} />
                  <SortTh k="submitted" label="Submitted" sort={sort} setSort={setSort} /><SortTh k="reports" label="Reports" sort={sort} setSort={setSort} className="text-end" /><SortTh k="priority" label="Priority" sort={sort} setSort={setSort} /><SortTh k="status" label="Status" sort={sort} setSort={setSort} /><SortTh label="Moderator" sort={sort} setSort={setSort} /><th className="w-28"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">{visible.map((c) => { const o = orgById(orgs, c.orgId); const on = sel.includes(c.id); return (
                  <tr key={c.id} className={cx(on ? 'bg-brand-50/60' : c.escalated && OPEN(c) ? 'bg-error-50/40 hover:bg-error-50/70' : 'hover:bg-surface-2')}>
                    <td className="px-3 py-2.5"><Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== c.id) : [...sel, c.id])} label={<span className="sr-only">Select {c.id}</span>} /></td>
                    <td className="px-3"><button onClick={() => goOps('moderation', 'case', { id: c.id })} className={cx('whitespace-nowrap font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.id}</button></td>
                    <td className="whitespace-nowrap px-3 text-[13px] text-ink-2"><Icon name={TYPE_ICON[c.type]} size={14} className="me-1.5 inline text-ink-3" />{c.type}</td>
                    <td className="max-w-[260px] px-3 py-2.5"><button onClick={() => goOps('moderation', 'case', { id: c.id })} className={cx('line-clamp-2 text-start text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.title}</button><span className="text-[11px] text-ink-3">{c.source}</span></td>
                    <td className="px-3 text-[13px]">{o ? <button onClick={() => go({ name: 'org', id: o.id })} className={cx('whitespace-nowrap text-ink-2 hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{o.name}</button> : '—'}</td>
                    <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{fmtD(c.submitted)}</td>
                    <td className="px-3 text-end text-[13px] tabular">{rc(c) ? <span className="font-semibold text-error-700">{rc(c)}</span> : <span className="text-ink-3">0</span>}</td>
                    <td className="px-3"><PriorityTag p={c.priority} /></td><td className="px-3"><CaseBadge c={c} /></td>
                    <td className="whitespace-nowrap px-3 text-[13px]">{c.moderator ? <>{c.moderator}<span className="block text-[12px] text-ink-3">{adminRole(c.moderator)}</span></> : <span className="text-warning-700">Unassigned</span>}</td>
                    <td className="px-2"><div className="flex items-center justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => goOps('moderation', 'case', { id: c.id })}>{OPEN(c) ? 'Review' : 'View'}</Button>
                      <Menu items={[{ label: 'Review case', icon: 'eye', onSelect: () => goOps('moderation', 'case', { id: c.id }) }, { label: c.moderator ? 'Reassign' : 'Assign moderator', icon: 'user', disabled: !OPEN(c), onSelect: () => setAssign([c]) }, { label: '', divider: true }, { label: 'Open Academy', icon: 'building', onSelect: () => go({ name: 'org', id: c.orgId }) }]}
                        trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${c.id}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></div></td>
                  </tr>); })}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{visible.map((c) => (
              <li key={c.id} className={cx('p-3', c.escalated && OPEN(c) && 'bg-error-50/40')}><button onClick={() => goOps('moderation', 'case', { id: c.id })} className={cx('w-full text-start cursor-pointer', focusRing)}>
                <span className="flex items-center gap-2 text-[12px] text-ink-3"><Icon name={TYPE_ICON[c.type]} size={13} />{c.type} · {c.id}</span>
                <span className="mt-0.5 block text-[14px] font-semibold">{c.title}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-2"><CaseBadge c={c} /><PriorityTag p={c.priority} />{rc(c) > 0 && <span className="text-[12px] font-medium text-error-700">{rc(c)} reports</span>}</span></button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / size))} onPage={setPage} total={rows.length} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      {assign && <AssignModerator targets={assign} onClose={() => setAssign(null)} onDone={() => setSel([])} />}
    </>
  );
}

/* ================= moderation decision dialog ================= */
type Act = 'approve' | 'changes' | 'hide' | 'reject' | 'escalate' | 'restore';
const ACT: Record<Act, { title: string; icon: IconName; tone: 'success' | 'brand' | 'warning' | 'error' | 'info'; cta: string; destructive?: boolean; body: string; effects: string[] }> = {
  approve: { title: 'Approve content', icon: 'check-circle', tone: 'success', cta: 'Approve content', body: 'The content stays (or becomes) visible in the marketplace.', effects: ['Open reports on this case are closed as “No violation found”.', 'The Academy is notified that the review is complete.'] },
  changes: { title: 'Request changes', icon: 'edit', tone: 'brand', cta: 'Request changes', body: 'The Academy edits their own content and resubmits. Moderators never edit Academy content or exam questions.', effects: ['The current version stays visible unless you also hide it.', 'Reports are marked “Upheld”.'] },
  hide: { title: 'Hide content temporarily', icon: 'eye', tone: 'warning', cta: 'Hide content', body: 'The content is removed from public view until it is restored or a final decision is made.', effects: ['Candidates who already bought a product keep access.', 'The Academy sees the reason in their workspace.'] },
  reject: { title: 'Reject content', icon: 'x-circle', tone: 'error', cta: 'Reject content', destructive: true, body: 'The content will not be published. It is kept for audit, not deleted.', effects: ['Reports are marked “Upheld”.', 'The Academy can submit a corrected version as a new case.', 'Existing purchases are not affected.'] },
  escalate: { title: 'Escalate case', icon: 'arrow-up', tone: 'error', cta: 'Escalate case', body: 'Send the case to a senior reviewer. The case stays open and keeps its current visibility.', effects: ['The escalation owner is notified.', 'The case is marked Escalated in the queue.'] },
  restore: { title: 'Restore visibility', icon: 'refresh', tone: 'success', cta: 'Restore content', body: 'The content becomes visible again. The case stays open for a decision.', effects: ['Recorded in moderation history.'] },
};
const REJECT_CATS = ['Misleading information', 'Copyright concern', 'False certification or accreditation claim', 'Misrepresentation of vendor affiliation', 'Inappropriate content', 'Other policy breach'];
function ModActionDialog({ act, c, onClose }: { act: Act; c: ModCase; onClose: () => void }) {
  const { setCases, setReports, reports, logMod } = useOps();
  const { toast } = useAdmin();
  const A = ACT[act];
  const [reason, setReason] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [dur, setDur] = useState('until');
  const [msg, setMsg] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const openReports = reports.filter((r) => r.caseId === c.id && (r.status === 'Open' || r.status === 'Under review'));
  const needReason = act !== 'approve';
  const e = { reason: needReason && reason.trim().length < 10 ? 'Enter a reason of at least 10 characters' : '', cat: act === 'reject' && !cat ? 'Choose a reason category' : '', to: act === 'escalate' && !to ? 'Choose who to escalate to' : '', msg: act === 'changes' && msg.trim().length < 15 ? 'Tell the Academy what to change' : '' };
  const confirm = async () => {
    if (Object.values(e).some(Boolean)) { setTouched(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 750)); setBusy(false);
    const full = act === 'reject' ? `${cat} — ${reason}` : act === 'escalate' ? `To ${to} — ${reason}` : act === 'hide' ? `${reason} (${dur === 'until' ? 'until resolved' : `${dur} days`})` : reason || 'No issues found.';
    const label = act === 'approve' ? 'Approved' : act === 'changes' ? 'Changes requested' : act === 'hide' ? 'Hidden temporarily' : act === 'reject' ? 'Rejected' : act === 'escalate' ? 'Escalated' : 'Restored';
    setCases((cs) => cs.map((x) => (x.id !== c.id ? x : {
      ...x, moderator: x.moderator ?? ADMIN.name,
      status: act === 'approve' || act === 'reject' || act === 'changes' ? 'Resolved' : 'Under review',
      outcome: act === 'approve' ? 'Approved' : act === 'reject' ? 'Rejected' : act === 'changes' ? 'Changes requested' : act === 'hide' ? 'Hidden temporarily' : x.outcome,
      hidden: act === 'hide' ? true : act === 'restore' || act === 'approve' ? false : x.hidden,
      escalated: act === 'escalate' ? { to: to!, at: now(), why: reason } : act === 'approve' || act === 'reject' || act === 'changes' ? undefined : x.escalated,
      decisions: [{ at: now(), by: ADMIN.name, action: label, reason: full }, ...x.decisions],
    })));
    if (act === 'approve' || act === 'reject' || act === 'changes') {
      const st = act === 'approve' ? 'No violation found' : 'Upheld';
      setReports((rs) => rs.map((r) => (r.caseId === c.id && (r.status === 'Open' || r.status === 'Under review') ? { ...r, status: st } : r)));
      if (openReports.length) logMod({ action: 'Report resolved', caseId: c.id, title: c.title, reason: `${openReports.length} report${openReports.length === 1 ? '' : 's'} closed as “${st}”.` });
    }
    logMod({ action: label as ModEvent['action'], caseId: c.id, title: c.title, reason: full });
    toast({ tone: 'success', title: `${label}: ${c.id}`, body: `No content changed and nobody was notified. ${PROTO_NOTE}` });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={A.title} icon={A.icon} tone={A.tone} size="md" description={`${c.id} · ${c.title}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={A.destructive ? 'destructive' : 'primary'} loading={busy} onClick={confirm}>{A.cta}</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">
        <p>{A.body}</p>
        <ul className="space-y-1.5 rounded-control border border-line bg-surface-2 p-3">{A.effects.map((x) => <li key={x} className="flex gap-2 text-[13px]"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-ink-3" />{x}</li>)}
          {openReports.length > 0 && (act === 'approve' || act === 'reject' || act === 'changes') && <li className="flex gap-2 text-[13px]"><Icon name="alert" size={15} className="mt-0.5 shrink-0 text-warning" />{openReports.length} open report{openReports.length === 1 ? '' : 's'} will be closed.</li>}</ul>
        {act === 'reject' && <Field label="Reason category" htmlFor="ma-cat" required error={touched && e.cat ? e.cat : undefined}><Select id="ma-cat" value={cat} onChange={setCat} invalid={touched && !!e.cat} placeholder="Choose a category" options={REJECT_CATS.map((x) => ({ value: x, label: x }))} /></Field>}
        {act === 'escalate' && <Field label="Escalate to" htmlFor="ma-to" required error={touched && e.to ? e.to : undefined}><Select id="ma-to" value={to} onChange={setTo} invalid={touched && !!e.to} placeholder="Choose an owner" options={['Trust & Safety lead', 'Legal review', 'Head of Platform Operations'].map((x) => ({ value: x, label: x }))} /></Field>}
        {act === 'hide' && <Field label="Hide for" htmlFor="ma-dur"><Select id="ma-dur" value={dur} onChange={setDur} options={[{ value: 'until', label: 'Until the case is resolved' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }]} /></Field>}
        {act === 'changes' && <Field label="Changes required (sent to Academy)" htmlFor="ma-msg" required error={touched && e.msg ? e.msg : undefined}><Textarea id="ma-msg" rows={3} value={msg} invalid={touched && !!e.msg} onChange={(x) => setMsg(x.target.value)} placeholder={c.content.flagged?.length ? `e.g. Remove “${c.content.flagged[0]}” — VCS has no record of this affiliation.` : 'Describe exactly what the Academy should change.'} /></Field>}
        <Field label={act === 'approve' ? 'Decision note' : 'Decision reason'} htmlFor="ma-r" required={needReason} optional={!needReason} hint="Saved to moderation history. Visible to VCS administrators." error={touched && e.reason ? e.reason : undefined}><Textarea id="ma-r" rows={3} maxLength={600} value={reason} invalid={touched && !!e.reason} onChange={(x) => setReason(x.target.value)} /></Field>
      </div>
    </Modal>
  );
}

/* ================= Screen 21 — case details ================= */
const highlight = (text: string, words: string[] = []) => {
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((p, i) => (words.some((w) => w.toLowerCase() === p.toLowerCase()) ? <mark key={i} className="rounded bg-warning-50 px-0.5 font-semibold text-warning-700 ring-1 ring-warning/40">{p}</mark> : p));
};
export function CasePage() {
  const { cases, reports } = useOps();
  const { orgs, go, toast } = useAdmin();
  const { goOps, rid, rdialog } = useOpsNav();
  const c = cases.find((x) => x.id === rid);
  const [act, setAct] = useState<Act | null>((rdialog as Act) ?? null);
  const [assign, setAssign] = useState(false);
  const loading = useLoading(`case-${rid}`);
  if (!c) return <EmptyState icon="inbox" title="Case not found" action={<Button onClick={() => goOps('moderation', 'queue')}>Back to queue</Button>} />;
  const o = orgById(orgs, c.orgId);
  const rs = reports.filter((r) => r.caseId === c.id);
  const open = OPEN(c);
  return (
    <>
      <AdminHeader back={{ label: 'Moderation queue', onClick: () => goOps('moderation', 'queue') }} title={c.title} meta={<><CaseBadge c={c} /><PriorityTag p={c.priority} /></>}
        description={<span className="flex flex-wrap items-center gap-x-3"><IdText>{c.id}</IdText><span><Icon name={TYPE_ICON[c.type]} size={13} className="me-1 inline" />{c.type}</span><span>Submitted {fmtD(c.submitted)}</span><span>Source: {c.source}</span></span>}
        actions={<>{o && <Button variant="outline" leftIcon="building" onClick={() => go({ name: 'org', id: o.id })}>Academy</Button>}<Button variant="outline" leftIcon="external" onClick={() => toast({ tone: 'info', title: 'Open content item', body: 'Opens the item in the public marketplace in a new tab.' })}>Open content item</Button></>} />
      {c.escalated && open && <div className="mb-4"><Alert tone="error" title={`Escalated to ${c.escalated.to}`}>{c.escalated.why} · {fmtD(c.escalated.at)}. Decisions on this case should wait for the escalation owner.</Alert></div>}
      {c.hidden && <div className="mb-4"><Alert tone="warning" title="Hidden from the public marketplace" action={open ? <Button size="sm" variant="outline" onClick={() => setAct('restore')}>Restore visibility</Button> : undefined}>Candidates who already purchased keep access. Hidden content is never deleted.</Alert></div>}
      {!open && <div className="mb-4"><Alert tone="success" title={`Resolved · ${c.outcome}`}>{c.decisions[0]?.reason}</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {loading ? <TableSkeleton rows={4} /> : <>
            <Panel title="Content preview" actions={<Badge tone="neutral">As submitted by the Academy</Badge>}>
              <article className="rounded-card border border-line bg-surface-2 p-5">
                <div className="flex items-center gap-3">{o && <OrgLogo o={o} size={40} />}<div><p className="text-[12px] text-ink-3">{c.type} · {o?.name}</p><h3 className="text-[18px] font-semibold text-ink">{c.content.heading}</h3></div></div>
                <div className={cx('mt-3 space-y-2 text-[14px] text-ink-2', c.hidden && 'opacity-60')}>{c.content.body.map((p, i) => <p key={i}>{highlight(p, c.content.flagged)}</p>)}</div>
                {c.content.claims.length > 0 && <div className="mt-4"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Claims made in this content</p><ul className="mt-1.5 flex flex-wrap gap-1.5">{c.content.claims.map((x) => <li key={x} className="min-w-0 max-w-full"><Badge tone="neutral" className="max-w-full whitespace-normal! text-start">{x}</Badge></li>)}</ul></div>}
              </article>
              {c.content.flagged?.length ? <p className="mt-3 flex items-start gap-1.5 text-[12px] text-ink-3"><Icon name="info" size={13} className="mt-0.5" />Highlighted wording matched a review rule (affiliation, guarantee or certification claims). A highlight is a prompt to check, not a finding.</p> : null}
              <p className="mt-2 flex items-start gap-1.5 text-[12px] text-ink-3"><Icon name="lock" size={13} className="mt-0.5" />Moderators can’t edit Academy content or exam questions. Use “Request changes” so the Academy makes the edit.</p>
            </Panel>
            <Panel title={`Reports and complaints (${rs.length})`}>
              {rs.length ? <ul className="divide-y divide-line">{rs.map((r) => (
                <li key={r.id} className="py-3 first:pt-0 last:pb-0"><div className="flex flex-wrap items-center gap-2"><Avatar name={r.reporter.name} size={26} /><span className="text-[14px] font-medium">{r.reporter.name}</span><span className="text-[12px] text-ink-3">{r.reporter.role}</span><Badge tone={REPORT_TONE[r.status]} className="ms-auto">{r.status}</Badge></div>
                  <p className="mt-1.5 text-[13px]"><b className="font-semibold">{r.category}</b> · <span className="text-ink-3">{fmtD(r.at)} {r.at.slice(11, 16)} · {r.id}</span></p><p className="mt-1 text-[14px] text-ink-2">“{r.description}”</p></li>))}</ul>
                : <EmptyState compact icon="check-circle" title="No user reports" body="This case came from a new submission or an automated check." />}
              {rs.length > 0 && <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-3">Reports are allegations. Check them against the content and the Academy’s evidence before deciding.</p>}
            </Panel>
            <Panel title="Case details"><DL rows={[['Case ID', <span className="font-mono text-[13px]">{c.id}</span>], ['Content type', c.type], ['Academy', o ? <button onClick={() => go({ name: 'org', id: o.id })} className={cx('text-brand-dark hover:underline cursor-pointer', focusRing)}>{o.name}</button> : '—'], ['Submission date', fmtD(c.submitted)], ['Moderation reason', c.reason], ['Assigned moderator', c.moderator ?? 'Unassigned'], ['Report count', String(rs.length)], ['Current status', <CaseBadge c={c} />]]} /></Panel>
            <Panel title="Previous decisions">{c.decisions.length ? <Timeline items={c.decisions.map((d, i) => ({ id: `${c.id}-d${i}`, at: d.at, actor: d.by, text: d.action.toLowerCase(), detail: d.reason, icon: ACTION_ICON[(d.action as ModEvent['action'])]?.[0] ?? 'check', tone: ACTION_ICON[(d.action as ModEvent['action'])]?.[1] ?? 'neutral' }))} /> : <EmptyState compact icon="clock" title="No previous decisions" body="This is the first review of this content." />}</Panel>
          </>}
        </div>
        <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
          <Panel title="Moderator">
            <div className="flex items-center gap-3">{c.moderator ? <><Avatar name={c.moderator} size={34} /><span className="min-w-0"><span className="block text-[14px] font-medium">{c.moderator}</span><span className="block text-[12px] text-ink-3">{adminRole(c.moderator)}</span></span></> : <span className="text-[14px] text-warning-700">Unassigned</span>}<Button size="sm" variant="outline" className="ms-auto" disabled={!open} onClick={() => setAssign(true)}>{c.moderator ? 'Reassign' : 'Assign'}</Button></div>
          </Panel>
          <Panel title="Moderation actions">
            <div className="space-y-2">
              {([['approve', 'Approve content', 'check-circle', 'primary'], ['changes', 'Request changes', 'edit', 'outline'], ['hide', 'Hide content temporarily', 'eye', 'outline'], ['reject', 'Reject content', 'x-circle', 'destructive'], ['escalate', 'Escalate case', 'arrow-up', 'outline']] as [Act, string, IconName, 'primary' | 'outline' | 'destructive'][]).map(([k, l, ic, v]) => (
                <Button key={k} className="w-full justify-start" variant={v} leftIcon={ic} disabled={!open || (k === 'hide' && c.hidden) || (k === 'escalate' && !!c.escalated)} onClick={() => setAct(k)}>{l}</Button>))}
            </div>
            <p className="mt-3 text-[12px] text-ink-3">{open ? 'Every action needs a reason or confirmation and is recorded in moderation history.' : 'This case is resolved. New reports open a new case.'}</p>
          </Panel>
          <Panel title="Context"><ul className="space-y-2 text-[13px] text-ink-2">
            <li className="flex gap-2"><Icon name="building" size={15} className="mt-0.5 text-ink-3" />{o?.name}: {o?.status} organization · {o?.verification.status === 'Verified' ? 'verified Academy' : `verification ${o?.verification.status.toLowerCase()}`}</li>
            <li className="flex gap-2"><Icon name="clock" size={15} className="mt-0.5 text-ink-3" />{cases.filter((x) => x.orgId === c.orgId && x.id !== c.id).length} other case(s) for this Academy</li>
            <li className="flex gap-2"><Icon name="shield" size={15} className="mt-0.5 text-ink-3" />Approving content does not mean VCS certifies or accredits the Academy.</li>
          </ul></Panel>
        </aside>
      </div>
      {act && <ModActionDialog act={act} c={c} onClose={() => setAct(null)} />}
      {assign && <AssignModerator targets={[c]} onClose={() => setAssign(false)} />}
    </>
  );
}

/* ================= Screen 22 — reported content ================= */
export function ReportsPage() {
  const { reports, cases, setReports, logMod } = useOps();
  const { dataMode, go, toast } = useAdmin();
  const { goOps, rfilter } = useOpsNav();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState(rfilter?.status ?? '');
  const [open, setOpen] = useState<Report | null>(null);
  const [resolve, setResolve] = useState<'Upheld' | 'No violation found' | null>(null);
  const [why, setWhy] = useState('');
  const [err, setErr] = useState(false);
  const [page, setPage] = useState(1);
  const loading = useLoading('reports');
  const all = dataMode === 'empty' ? [] : reports;
  const caseOf = (r: Report) => cases.find((c) => c.id === r.caseId)!;
  const rows = all.filter((r) => (!q.trim() || `${r.id} ${r.reporter.name} ${r.description} ${caseOf(r)?.title}`.toLowerCase().includes(q.trim().toLowerCase())) && (!cat || r.category === cat) && (!status || (status === 'active' ? r.status === 'Open' || r.status === 'Under review' : r.status === status))).sort(cmp((r) => r.at, -1));
  useEffect(() => setPage(1), [q, cat, status]);
  const doResolve = () => {
    if (why.trim().length < 10) { setErr(true); return; }
    setReports((rs) => rs.map((r) => (r.id === open!.id ? { ...r, status: resolve! } : r)));
    logMod({ action: 'Report resolved', caseId: open!.caseId, title: caseOf(open!).title, reason: `${open!.id} — ${resolve}: ${why.trim()}` });
    toast({ tone: 'success', title: `${open!.id} resolved as “${resolve}”`, body: `The reporter would be thanked; no email sent. ${PROTO_NOTE}` });
    setResolve(null); setWhy(''); setOpen(null);
  };
  return (
    <>
      <Header /><ModTabs value="reports" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:items-end">
          <SearchField value={q} onChange={setQ} placeholder="Search reports, reporters or content" className="lg:max-w-sm lg:flex-1" />
          <Field label="Report category" htmlFor="rp-c" className="lg:w-72"><Select id="rp-c" value={cat} onChange={setCat} options={[{ value: '', label: 'All categories' }, ...REPORT_CATS.map((c) => ({ value: c, label: c }))]} /></Field>
          <Field label="Status" htmlFor="rp-s" className="lg:w-56"><Select id="rp-s" value={status} onChange={setStatus} options={[{ value: '', label: 'All statuses' }, { value: 'active', label: 'Open or under review' }, ...(['Open', 'Under review', 'Upheld', 'No violation found'] as const).map((s) => ({ value: s, label: s }))]} /></Field>
        </div>
        {dataMode === 'error' ? <LoadError what="reports" onRetry={() => goOps('moderation', 'reports')} /> : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="alert" title="No reports" body="When candidates, organizations or rights holders report marketplace content, the reports appear here." />
          : !rows.length ? <NoResults q={q} filtered={!!(cat || status)} onClear={() => { setQ(''); setCat(''); setStatus(''); }} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1080px]">
                <thead className="border-b border-line bg-surface-2"><tr>{['Report', 'Reporter', 'Category', 'Description', 'Reported', 'Related content', 'Status', 'Moderator'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{rows.slice((page - 1) * 10, page * 10).map((r) => { const c = caseOf(r); return (
                  <tr key={r.id} className="align-middle hover:bg-surface-2">
                    <td className="px-3 py-2.5"><button onClick={() => setOpen(r)} className={cx('font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{r.id}</button></td>
                    <td className="px-3 py-2.5 text-[13px]"><span className="block font-medium">{r.reporter.name}</span><span className="text-[12px] text-ink-3">{r.reporter.role}</span></td>
                    <td className="max-w-[180px] px-3 py-2.5 text-[13px]">{r.category}</td>
                    <td className="max-w-[260px] px-3 py-2.5 text-[13px] text-ink-2"><span className="line-clamp-2">{r.description}</span></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px] tabular text-ink-3">{fmtD(r.at)}</td>
                    <td className="max-w-[220px] px-3 py-2.5"><button onClick={() => goOps('moderation', 'case', { id: c.id })} className={cx('text-start text-[13px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.title}</button><span className="block text-[11px] text-ink-3">{c.id}</span></td>
                    <td className="px-3 py-2.5"><Badge tone={REPORT_TONE[r.status]}>{r.status}</Badge></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px]">{c.moderator ? <>{c.moderator}<span className="block text-[12px] text-ink-3">{adminRole(c.moderator)}</span></> : <span className="text-warning-700">Unassigned</span>}</td>
                  </tr>); })}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{rows.slice((page - 1) * 10, page * 10).map((r) => (
              <li key={r.id}><button onClick={() => setOpen(r)} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}><span className="flex items-center justify-between gap-2"><span className="text-[13px] font-semibold">{r.category}</span><Badge tone={REPORT_TONE[r.status]}>{r.status}</Badge></span><span className="mt-1 block text-[13px] text-ink-2">{r.description}</span><span className="mt-1 block text-[12px] text-ink-3">{r.reporter.name} · {fmtD(r.at)} · {caseOf(r).title}</span></button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 10))} onPage={setPage} total={rows.length} pageSize={10} /></div>
          </>}
      </section>
      <Drawer open={!!open} onClose={() => { setOpen(null); setResolve(null); }} title={open ? `Report ${open.id}` : ''} description={open?.category}
        footer={open && (open.status === 'Open' || open.status === 'Under review') ? (resolve ? <><Button variant="outline" onClick={() => setResolve(null)}>Back</Button><Button onClick={doResolve}>Confirm “{resolve}”</Button></> : <><Button variant="outline" onClick={() => setResolve('No violation found')}>No violation found</Button><Button onClick={() => setResolve('Upheld')}>Uphold report</Button></>) : undefined}>
        {open && <div className="space-y-4 text-[14px]">
          <DL cols={1} rows={[['Reporter', <span>{open.reporter.userId ? <button onClick={() => go({ name: 'user', id: open.reporter.userId! })} className={cx('text-brand-dark hover:underline cursor-pointer', focusRing)}>{open.reporter.name}</button> : open.reporter.name} · {open.reporter.role}</span>], ['Report category', open.category], ['Reported', `${fmtD(open.at)} ${open.at.slice(11, 16)}`], ['Description', `“${open.description}”`], ['Related content', <button onClick={() => goOps('moderation', 'case', { id: open.caseId })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{caseOf(open).title} ({open.caseId})</button>], ['Current status', <Badge tone={REPORT_TONE[open.status]}>{open.status}</Badge>], ['Assigned moderator', caseOf(open).moderator ?? 'Unassigned']]} />
          <Alert tone="info" title="Check before deciding">A report doesn’t mean the content breaks the rules. Compare it with the content preview in the case.</Alert>
          {resolve && <Field label={`Reason for “${resolve}”`} htmlFor="rp-why" required error={err ? 'Enter a reason of at least 10 characters' : undefined}><Textarea id="rp-why" rows={3} value={why} invalid={err} onChange={(e) => { setWhy(e.target.value); setErr(false); }} /></Field>}
          <Button variant="outline" leftIcon="inbox" onClick={() => goOps('moderation', 'case', { id: open.caseId })}>Open moderation case</Button>
        </div>}
      </Drawer>
    </>
  );
}

/* ================= Screen 23 — moderation history ================= */
export function ModHistoryPage() {
  const { modHistory, cases } = useOps();
  const { dataMode } = useAdmin();
  const { goOps } = useOpsNav();
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [mod, setMod] = useState('');
  const [range, setRange] = useState('any');
  const [page, setPage] = useState(1);
  const loading = useLoading('mod-history');
  const all = dataMode === 'empty' ? [] : modHistory;
  const rows = all.filter((h) => (!q.trim() || `${h.caseId} ${h.title} ${h.reason}`.toLowerCase().includes(q.trim().toLowerCase())) && (!action || h.action === action) && (!mod || h.moderator === mod) && (range === 'any' || (Date.parse('2026-12-18') - Date.parse(h.at.slice(0, 10))) / 864e5 <= Number(range)));
  useEffect(() => setPage(1), [q, action, mod, range]);
  const fc = [action, mod].filter(Boolean).length + (range !== 'any' ? 1 : 0);
  return (
    <>
      <Header /><ModTabs value="history" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:flex-wrap lg:items-end">
          <SearchField value={q} onChange={setQ} placeholder="Search case, content or reason" className="lg:max-w-xs lg:flex-1" />
          <Field label="Decision" htmlFor="mh-a" className="lg:w-52"><Select id="mh-a" value={action} onChange={setAction} options={[{ value: '', label: 'All decisions' }, ...(['Approved', 'Rejected', 'Hidden temporarily', 'Changes requested', 'Report resolved', 'Escalated', 'Assigned', 'Restored'] as const).map((a) => ({ value: a, label: a }))]} /></Field>
          <Field label="Moderator" htmlFor="mh-m" className="lg:w-48"><Select id="mh-m" value={mod} onChange={setMod} options={[{ value: '', label: 'Anyone' }, ...REVIEWERS.map((r) => ({ value: r, label: adminWithRole(r) }))]} /></Field>
          <Field label="Date" htmlFor="mh-d" className="lg:w-44"><Select id="mh-d" value={range} onChange={setRange} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]} /></Field>
        </div>
        {dataMode === 'error' ? <LoadError what="moderation history" onRetry={() => goOps('moderation', 'history')} /> : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="clock" title="No moderation decisions yet" body="Every decision is recorded here with the moderator, time and reason." />
          : !rows.length ? <NoResults q={q} filtered={fc > 0} onClear={() => { setQ(''); setAction(''); setMod(''); setRange('any'); }} />
          : <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[860px]">
                <thead className="border-b border-line bg-surface-2"><tr>{['When', 'Moderator', 'Decision', 'Case', 'Content', 'Reason'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{rows.slice((page - 1) * 10, page * 10).map((h) => { const known = cases.some((c) => c.id === h.caseId); return (
                  <tr key={h.id} className="align-middle hover:bg-surface-2">
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px] tabular text-ink-2">{fmtD(h.at)}<br /><span className="text-ink-3">{h.at.slice(11, 16)}</span></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px]">{h.moderator}</td>
                    <td className="px-3 py-2.5"><Badge tone={h.action in OUTCOME_TONE ? OUTCOME_TONE[h.action as keyof typeof OUTCOME_TONE] : h.action === 'Escalated' ? 'error' : 'neutral'}>{h.action}</Badge></td>
                    <td className="px-3 py-2.5">{known ? <button onClick={() => goOps('moderation', 'case', { id: h.caseId })} className={cx('font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{h.caseId}</button> : <span className="font-mono text-[12px] text-ink-3" title="Archived case">{h.caseId}</span>}</td>
                    <td className="max-w-[240px] px-3 py-2.5 text-[13px]">{h.title}</td>
                    <td className="max-w-[320px] px-3 py-2.5 text-[13px] text-ink-2">{h.reason}</td>
                  </tr>); })}</tbody>
              </table>
            </div>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 10))} onPage={setPage} total={rows.length} pageSize={10} /></div>
          </>}
        <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3"><Icon name="lock" size={12} className="me-1 inline" />Moderation history is append-only. Archived cases (older than 30 days) keep their decisions here.</p>
      </section>
    </>
  );
}
export { CASE_TONE };
