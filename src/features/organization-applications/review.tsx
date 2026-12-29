/* VCS · Organization Applications — the review queue and one application. Super Admins decide; a Platform Admin can read
   along. `canDecide` comes from the backend, which checks it again for every action. */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Menu, Pagination, SearchField, Select, TextInput, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, NoResults, Panel, StatStrip, TabStrip, useAdmin } from '@/features/admin/core/kit';
import { errorText, useDebounced, useSend, type Paginated } from '@/features/organization-members/api';
import { loadState } from '@/features/organization-members/MembersModule';
import {
  ACTIVATION_ERROR, KIND, REVIEW, STATUS, categoryLabel, detailRows, eventLabel, fieldsOf, fileSize, useFiles,
  type AppStatus, type QueueItem, type QueueSummary, type ReviewDetail, type ReviewDocument, type ReviewHistory,
} from '@/features/organization-applications/api';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';

const StatusBadge = ({ s }: { s: AppStatus }) => <Badge tone={STATUS[s].tone} dot>{STATUS[s].label}</Badge>;
const NotOpen = () => <Badge tone="warning">Workspace not open yet</Badge>;

/* ================= queue ================= */
type Filters = { search: string; kind: string; status: string; from: string; to: string };
const NONE: Filters = { search: '', kind: '', status: '', from: '', to: '' };
type Sort = 'submittedAt' | 'updatedAt' | 'organizationName' | 'status';
const COLUMNS: { label: string; sort?: Sort }[] = [{ label: 'Organization', sort: 'organizationName' }, { label: 'Applicant' }, { label: 'Submitted', sort: 'submittedAt' }, { label: 'Status', sort: 'status' }, { label: 'Reviewer' }, { label: 'Last updated', sort: 'updatedAt' }];
const TILES: { status: AppStatus; label?: string; icon: IconName; tone: string }[] = [
  { status: 'pending_review', icon: 'inbox', tone: 'bg-info-50 text-info-700' }, { status: 'resubmitted', icon: 'refresh', tone: 'bg-info-50 text-info-700' }, { status: 'under_review', icon: 'eye', tone: 'bg-brand-50 text-brand-dark' },
  { status: 'more_info_required', label: 'Info requested', icon: 'mail', tone: 'bg-warning-50 text-warning-700' }, { status: 'approved', icon: 'check-circle', tone: 'bg-success-50 text-success-700' }, { status: 'rejected', icon: 'x-circle', tone: 'bg-surface-2 text-ink-3' },
];

export function ApplicationsPage({ filter }: { filter?: Record<string, string> }) {
  const { go } = useAdmin();
  const [f, setF] = useState<Filters>({ ...NONE, ...filter });
  const [sort, setSort] = useState<{ by: Sort; order: 'asc' | 'desc' }>({ by: 'submittedAt', order: 'desc' });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const search = useDebounced(f.search.trim());
  const query = new URLSearchParams({ page: String(page), pageSize: String(size), sort: sort.by, order: sort.order });
  Object.entries({ search, kind: f.kind, status: f.status, submittedFrom: f.from, submittedTo: f.to }).forEach(([k, v]) => { if (v) query.set(k, v); });
  const list = useApi<Paginated<QueueItem>>(`${REVIEW}?${query}`);
  const summary = useApi<QueueSummary>(`${REVIEW}/summary`);
  const change = (next: Partial<Filters>) => { setF({ ...f, ...next }); setPage(1); };
  const open = (id: string) => go({ name: 'ext', section: 'verify', view: 'application', id });
  const rows = list.data?.data ?? [];
  const filtered = !!(f.kind || f.status || f.from || f.to);
  const by = summary.data?.byStatus ?? {};

  return (
    <>
      <AdminHeader title="Organization Applications" description="Academies and Corporates that want to join VCS. A Super Admin decides; a workspace opens only after approval."
        actions={<Button variant="outline" leftIcon="refresh" loading={list.loading} onClick={() => { void list.reload(); void summary.reload(); }}>Refresh</Button>} />
      <StatStrip loading={!summary.data} items={TILES.map((t) => ({ label: t.label ?? STATUS[t.status].label, value: by[t.status] ?? 0, icon: t.icon, tone: t.tone, active: f.status === t.status, onClick: () => change({ status: f.status === t.status ? '' : t.status }) }))} />
      {!!summary.data?.waitingForActivation && <div className="mt-4"><Alert tone="warning" title={`${summary.data.waitingForActivation} approved ${summary.data.waitingForActivation === 1 ? 'organization is' : 'organizations are'} not open yet`} action={<Button size="sm" variant="outline" onClick={() => change({ ...NONE, status: 'approved' })}>Show approved</Button>}>VCS keeps trying every minute.</Alert></div>}
      <section className="mt-5 rounded-card border border-line bg-surface shadow-card">
        <div className="grid gap-3 border-b border-line p-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_160px_200px_150px_150px] xl:items-end">
          <SearchField value={f.search} onChange={(v) => change({ search: v })} placeholder="Organization, reference or applicant" className="sm:col-span-2 xl:col-span-1" />
          <Field label="Type" htmlFor="a-kind"><Select id="a-kind" value={f.kind} onChange={(kind) => change({ kind })} options={[{ value: '', label: 'All types' }, ...Object.entries(KIND).map(([value, label]) => ({ value, label }))]} /></Field>
          <Field label="Status" htmlFor="a-status"><Select id="a-status" value={f.status} onChange={(status) => change({ status })} options={[{ value: '', label: 'All statuses' }, ...Object.entries(STATUS).filter(([k]) => k !== 'draft').map(([value, { label }]) => ({ value, label }))]} /></Field>
          <Field label="Submitted from" htmlFor="a-from"><TextInput id="a-from" type="date" value={f.from} max={f.to || undefined} onChange={(e) => change({ from: e.target.value })} /></Field>
          <Field label="Submitted until" htmlFor="a-to"><TextInput id="a-to" type="date" value={f.to} min={f.from || undefined} onChange={(e) => change({ to: e.target.value })} /></Field>
        </div>
        {list.error && list.data && <div className="p-3"><Alert tone="warning" title="Couldn’t refresh">{list.error.message}</Alert></div>}
        {loadState('the applications', list) ?? (!rows.length
          ? search || filtered ? <NoResults q={search} filtered={filtered} onClear={() => change(NONE)} /> : <EmptyState icon="clipboard" title="No applications yet" body="They appear here as soon as someone submits one." />
          : <>
            <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[960px]">
              <thead className="border-b border-line bg-surface-2"><tr>{COLUMNS.map((c) => { const on = c.sort === sort.by; return (
                <th key={c.label} scope="col" aria-sort={on ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined} className="whitespace-nowrap px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">
                  {c.sort ? <button className={cx('inline-flex items-center gap-1 hover:text-ink cursor-pointer', focusRing)} onClick={() => { setSort({ by: c.sort!, order: on && sort.order === 'desc' ? 'asc' : 'desc' }); setPage(1); }}>{c.label}<Icon name={on ? (sort.order === 'asc' ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'} size={12} /></button> : c.label}
                </th>); })}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((a) => (
                <tr key={a.id} className="hover:bg-surface-2">
                  <td className="max-w-[280px] px-4 py-3"><button onClick={() => open(a.id)} className={cx('block max-w-full truncate text-start text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)} title={a.organizationName}>{a.organizationName}</button><span className="text-[12px] text-ink-3">{KIND[a.kind]} · <span className="font-mono">{a.reference}</span></span></td>
                  <td className="max-w-[220px] px-4 text-[13px]"><span className="block truncate">{a.applicant?.name ?? 'Not linked'}</span><span className="block truncate text-[12px] text-ink-3">{a.applicant?.email}</span></td>
                  <td className="whitespace-nowrap px-4 text-[13px] text-ink-2">{dateTime(a.submittedAt)}</td>
                  <td className="px-4"><span className="flex flex-wrap gap-1.5"><StatusBadge s={a.status} />{a.activationStatus === 'pending' && <NotOpen />}</span></td>
                  <td className="px-4 text-[13px] text-ink-2">{a.reviewer?.name ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 text-[13px] text-ink-3">{dateTime(a.updatedAt)}</td>
                </tr>))}</tbody>
            </table></div>
            <ul className="divide-y divide-line md:hidden">{rows.map((a) => (
              <li key={a.id}><button onClick={() => open(a.id)} className={cx('w-full p-4 text-start cursor-pointer', focusRing)}><span className="block break-words text-[14px] font-semibold">{a.organizationName}</span><span className="block text-[12px] text-ink-3">{KIND[a.kind]} · {a.reference} · {a.applicant?.name}</span><span className="mt-2 flex flex-wrap gap-1.5"><StatusBadge s={a.status} />{a.activationStatus === 'pending' && <NotOpen />}</span></button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={list.data!.pagination.totalPages} onPage={setPage} total={list.data!.pagination.total} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>
          </>)}
      </section>
    </>
  );
}

/* ================= one application ================= */
type Tab = 'details' | 'documents' | 'history';
type Ask = { kind: 'request' | 'approve' | 'reject' } | { kind: 'replace'; document: ReviewDocument };

export function ApplicationPage({ id }: { id: string }) {
  const { go, toast } = useAdmin();
  const send = useSend();
  const path = `${REVIEW}/${id}`;
  const loaded = useApi<ReviewDetail>(path);
  const history = useApi<ReviewHistory>(`${path}/history`);
  const [tab, setTab] = useState<Tab>('details');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState('');
  const a = loaded.data;
  const back = { label: 'All applications', onClick: () => go({ name: 'ext', section: 'verify' }) };
  if (!a) return <><AdminHeader back={back} title="Application" />{loadState('this application', loaded)}</>;

  const refresh = async () => { await Promise.all([loaded.reload(), history.reload()]); };
  /** Rejects when refused, so that a dialog stays open with the reason. */
  const act = async (sub: string, body: object, done: (r: ReviewDetail) => { tone?: 'success' | 'warning'; title: string; body?: string }, method: 'post' | 'patch' = 'post') => {
    try { const result = await send<ReviewDetail>(method, `${path}/${sub}`, body); toast({ tone: 'success', ...done(result) }); setAsk(null); } finally { await refresh(); }
  };
  const press = async (what: string, action: () => Promise<void>) => { setBusy(what); try { await action(); } catch (e) { toast({ tone: 'error', title: 'That didn’t work', body: errorText(e) }); } finally { setBusy(''); } };
  const applicantTold = 'The applicant was told by email.';
  const opened = (r: ReviewDetail) => r.activation.status === 'completed' ? { title: 'Workspace opened', body: `${r.organizationName} is active.` } : { tone: 'warning' as const, title: 'The workspace is not open yet', body: ACTIVATION_ERROR[r.activation.error ?? ''] ?? 'VCS keeps trying every minute.' };
  const reviewing = a.status === 'under_review';
  const documents = a.documents.filter((d) => !d.superseded);

  return (
    <>
      <AdminHeader back={back} title={a.organizationName} meta={<><StatusBadge s={a.status} />{a.activation.status === 'pending' && <NotOpen />}</>}
        description={<>{KIND[a.kind]} · Reference <span className="font-mono">{a.reference}</span> · Submission {a.version} · First submitted {dateTime(a.submittedAt)}</>}
        actions={a.organization && <Button variant="outline" leftIcon="building" onClick={() => go({ name: 'org', id: a.organization!.id, type: KIND[a.kind] as 'Academy' | 'Corporate' })}>Open organization</Button>} />
      {loaded.error && <div className="mb-4"><Alert tone="warning" title="Couldn’t refresh">{loaded.error.message}</Alert></div>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <TabStrip label="Application" value={tab} onChange={setTab} tabs={[{ value: 'details', label: 'Details', icon: 'building' }, { value: 'documents', label: 'Documents', icon: 'file', count: documents.length }, { value: 'history', label: 'History', icon: 'clock' }]} />
          <div className="mt-5 space-y-5">
            {tab === 'details' && <Details a={a} />}
            {tab === 'documents' && <DocumentsPanel a={a} path={path} busy={busy} onVerify={(d) => void press(d.id, () => act(`documents/${d.id}`, { status: 'verified' }, () => ({ title: 'Document verified' }), 'patch'))} onReplace={(d) => setAsk({ kind: 'replace', document: d })} />}
            {tab === 'history' && <HistoryPanel history={history} a={a} onNote={(text) => act('notes', { text }, () => ({ title: 'Note added' }))} />}
          </div>
        </div>
        <aside className="order-first space-y-5 xl:order-none">
          <Panel title="Review">
            <div className="space-y-4">
              <DL cols={1} rows={[['Reviewer', a.reviewer?.name ?? 'Nobody yet'], ...(a.reviewStartedAt ? [['Review started', dateTime(a.reviewStartedAt)] as [string, ReactNode]] : []), ...(a.decidedAt ? [['Decided', `${dateTime(a.decidedAt)}${a.decidedBy ? ` by ${a.decidedBy.name}` : ''}`] as [string, ReactNode]] : []), ...(a.decisionReason ? [['Reason given to the applicant', <span className="whitespace-pre-line">{a.decisionReason}</span>] as [string, ReactNode]] : [])]} />
              {a.conflictOfInterest && <Alert tone="warning" title="Someone else must review this">You are part of this organization or its application.</Alert>}
              {!a.canDecide && !a.conflictOfInterest && ['pending_review', 'resubmitted', 'under_review'].includes(a.status) && <Alert tone="info" title="Read only">Only a Super Admin can review and decide. If you were just made one, sign out and in again.</Alert>}
              {a.canDecide && ['pending_review', 'resubmitted'].includes(a.status) && <Button className="w-full" loading={busy === 'start'} onClick={() => void press('start', () => act('start-review', {}, () => ({ title: 'Review started', body: applicantTold })))}>Start review</Button>}
              {a.status === 'more_info_required' && <p className="text-[13px] text-ink-2">Waiting for the applicant to answer.</p>}
              {reviewing && a.approvalBlockers.length > 0 && <div><p className="text-[13px] font-semibold">Before it can be approved</p><ul className="mt-1.5 space-y-1.5">{a.approvalBlockers.map((b) => <li key={b} className="flex gap-2 text-[13px] text-ink-2"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-warning-700" /><span className="min-w-0 break-words">{b}</span></li>)}</ul></div>}
              {reviewing && a.canDecide && <div className="flex flex-col gap-2">
                <Button leftIcon="badge-check" disabled={a.approvalBlockers.length > 0} onClick={() => setAsk({ kind: 'approve' })}>Approve</Button>
                <Button variant="outline" leftIcon="mail" onClick={() => setAsk({ kind: 'request' })}>Request information</Button>
                <Button variant="outline" leftIcon="x-circle" onClick={() => setAsk({ kind: 'reject' })}>Reject</Button>
              </div>}
            </div>
          </Panel>
          {a.status === 'approved' && <Panel title="Workspace">
            {a.activation.status === 'completed' ? <p className="flex items-center gap-2 text-[14px]"><Icon name="check-circle" size={18} className="text-success-700" />Open since {dateTime(a.activation.activatedAt)}</p> : <div className="space-y-3 text-[13px] text-ink-2">
              <p>{ACTIVATION_ERROR[a.activation.error ?? ''] ?? 'The Owner’s access is being set up.'} The organization stays closed until then. VCS tries again every minute.</p>
              <p className="text-ink-3">Attempts so far: {a.activation.attempts}</p>
              {a.canDecide && <Button variant="outline" leftIcon="refresh" loading={busy === 'retry'} onClick={() => void press('retry', () => act('activation/retry', {}, opened))}>Try again now</Button>}
            </div>}
          </Panel>}
        </aside>
      </div>

      <ConfirmDialog open={ask?.kind === 'approve'} onClose={() => setAsk(null)} title="Approve this application?" icon="badge-check" tone="success" confirmLabel="Approve" body={<>You’re about to approve <b className="font-semibold text-ink">{a.organizationName}</b>.</>}
        consequences={[`${a.applicant?.name ?? 'The applicant'} becomes its Owner and gets no other role.`, 'The workspace opens once Keycloak confirms the Owner’s access.', 'This decision can’t be undone. An active organization can be suspended.']}
        onConfirm={() => act('approve', { version: a.version }, (r) => r.activation.status === 'completed' ? { title: 'Application approved', body: 'The workspace is open and the applicant was told by email.' } : { ...opened(r), title: 'Approved, but the workspace is not open yet' })} />
      <ConfirmDialog open={ask?.kind === 'reject'} onClose={() => setAsk(null)} title="Reject this application?" icon="x-circle" tone="error" destructive confirmLabel="Reject application" reason="required" reasonLabel="Reason for the applicant" reasonHint="The applicant reads this text. Use an internal note for anything else." body={<>You’re about to reject <b className="font-semibold text-ink">{a.organizationName}</b>.</>}
        consequences={['The organization does not open. All data is kept.', 'A rejected application can’t be reopened; the applicant can send a new one.', 'The applicant’s personal account is not affected.']}
        onConfirm={(reason) => act('reject', { version: a.version, reason }, () => ({ title: 'Application rejected', body: applicantTold }))} />
      <ConfirmDialog open={ask?.kind === 'request'} onClose={() => setAsk(null)} title="Request information" icon="mail" tone="warning" confirmLabel="Send request" reason="required" reasonLabel="What do you need from the applicant?" reasonHint="The applicant reads this text." body="The applicant can then change the details and documents and send the application back."
        consequences={['What was submitted so far is kept.', 'You can’t decide until the applicant has answered and the review is started again.']}
        onConfirm={(reason) => act('request-information', { version: a.version, reason }, () => ({ title: 'Information requested', body: applicantTold }))} />
      <ConfirmDialog open={ask?.kind === 'replace'} onClose={() => setAsk(null)} title="Ask for a better document?" icon="file" tone="warning" confirmLabel="Mark for replacement" reason="required" reasonLabel="What is wrong with it?" reasonHint="The applicant reads this text next to the document." body={ask?.kind === 'replace' && <b className="break-words font-semibold text-ink">{ask.document.name}</b>}
        consequences={['The applicant sees this once you request information.', 'They can’t send the application back without replacing or removing it.']}
        onConfirm={(note) => act(`documents/${ask?.kind === 'replace' ? ask.document.id : ''}`, { status: 'needs_replacement', note }, () => ({ title: 'Marked for replacement', body: 'Request information to send the application back.' }), 'patch')} />
    </>
  );
}

function Details({ a }: { a: ReviewDetail }) {
  const latest = a.submissions[0], previous = a.submissions[1];
  const changes = latest && previous ? fieldsOf(a.kind).filter((f) => (latest.data[f.key] ?? '') !== (previous.data[f.key] ?? '')) : [];
  // Once the applicant has it back, `details` may hold unfinished edits; what counts is what was submitted.
  return (
    <>
      {latest?.message && <Alert tone="info" title="Message from the applicant"><span className="whitespace-pre-line">{latest.message}</span></Alert>}
      {previous && <Panel title={`Changed since submission ${previous.version}`}>{!changes.length ? <p className="text-[14px] text-ink-2">No details were changed. Look at the documents and the message.</p> : <ul className="space-y-2">{changes.map((f) => <li key={f.key} className="text-[14px]"><b className="font-semibold">{f.label}:</b> <span className="break-words text-ink-3 line-through">{previous.data[f.key] || 'empty'}</span> <Icon name="arrow-right" size={13} className="inline" /> <span className="break-words">{latest!.data[f.key] || 'empty'}</span></li>)}</ul>}</Panel>}
      <Panel title="Organization and contact"><DL rows={detailRows(a.kind, latest?.data ?? a.details)} /></Panel>
      <Panel title="Applicant">{!a.applicant ? <p className="text-[14px] text-ink-2">No account is linked to this application.</p> : <DL rows={[['Name', a.applicant.name], ['Email', a.applicant.email], ['Email verified', a.applicant.emailVerified ? 'Yes' : 'No'], ['Account', a.applicant.status.replace(/^./, (c) => c.toUpperCase())], ['Registered', dateTime(a.applicant.registeredAt)]]} />}</Panel>
    </>
  );
}

const DOCUMENT_STATUS: Record<ReviewDocument['status'], { label: string; tone: Tone }> = { pending_check: { label: 'Not checked', tone: 'neutral' }, verified: { label: 'Verified', tone: 'success' }, needs_replacement: { label: 'Needs replacement', tone: 'warning' } };
function DocumentsPanel({ a, path, busy, onVerify, onReplace }: { a: ReviewDetail; path: string; busy: string; onVerify: (d: ReviewDocument) => void; onReplace: (d: ReviewDocument) => void }) {
  const { download } = useFiles();
  const { toast } = useAdmin();
  const row = (d: ReviewDocument) => (
    <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
      <Icon name="file" size={18} className="shrink-0 text-ink-3" />
      <div className="min-w-0 flex-1 basis-56"><p className="truncate text-[14px] font-medium" title={d.name}>{d.name}</p><p className="text-[12px] text-ink-3">{categoryLabel(d.category)} · {fileSize(d.sizeBytes)} · {d.submittedInVersion ? `Submission ${d.submittedInVersion}` : 'Not submitted yet'}</p>{d.reviewNote && <p className="mt-1 break-words text-[13px] text-ink-2">{d.reviewNote}</p>}</div>
      <Badge tone={DOCUMENT_STATUS[d.status].tone} dot>{DOCUMENT_STATUS[d.status].label}</Badge>
      {a.canDecide && d.submittedInVersion && <Button size="sm" variant="ghost" leftIcon="download" aria-label={`Download ${d.name}`} onClick={() => download(`${path}/documents/${d.id}/content`, d.name).catch((e) => toast({ tone: 'error', title: 'Download failed', body: errorText(e) }))}>Download</Button>}
      {a.canDecide && a.status === 'under_review' && !d.superseded && <>
        {d.status !== 'verified' && <Button size="sm" variant="outline" loading={busy === d.id} onClick={() => onVerify(d)}>Verify</Button>}
        <Menu items={[{ label: 'Needs replacement', icon: 'refresh', onSelect: () => onReplace(d) }]} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`More for ${d.name}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} />
      </>}
    </li>);
  const current = a.documents.filter((d) => !d.superseded), earlier = a.documents.filter((d) => d.superseded && d.submittedInVersion);
  return (
    <>
      <Panel title="Documents" pad={false}>{current.length ? <ul className="divide-y divide-line">{current.map(row)}</ul> : <EmptyState compact icon="file" title="No documents" body="Request information to ask for them." />}</Panel>
      {earlier.length > 0 && <Panel title="From earlier submissions" pad={false}><ul className="divide-y divide-line">{earlier.map(row)}</ul></Panel>}
    </>
  );
}

function HistoryPanel({ history, a, onNote }: { history: { data: ReviewHistory | null; error: Error | null; reload: () => Promise<void> }; a: ReviewDetail; onNote: (text: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = async () => { setBusy(true); setError(''); try { await onNote(text.trim()); setText(''); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } };
  if (!history.data) return <>{loadState('the history', history)}</>;
  const { events, audit } = history.data;
  const line = (id: string, title: ReactNode, by: string | undefined, at: string, body?: ReactNode, badge?: ReactNode) => (
    <li key={id} className="px-5 py-3"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[14px] font-medium">{title}</span>{badge}<span className="ms-auto text-[12px] text-ink-3">{by ?? 'VCS'} · {dateTime(at)}</span></div>{body && <p className="mt-1 whitespace-pre-line break-words text-[13px] text-ink-2">{body}</p>}</li>);
  return (
    <>
      {a.canDecide && <Panel title="Internal note"><div className="space-y-3">{error && <Alert tone="error" title="That didn’t work">{error}</Alert>}<Field label="For reviewers only — the applicant never sees this" htmlFor="note"><Textarea id="note" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Field><Button variant="outline" loading={busy} disabled={!text.trim()} onClick={() => void add()}>Add note</Button></div></Panel>}
      <Panel title="Timeline" pad={false}><ol className="divide-y divide-line">{events.map((e) => line(e.id, eventLabel(e.kind), e.actor?.name, e.at, e.kind === 'activation_delayed' ? ACTIVATION_ERROR[e.text ?? ''] : e.text, e.internal && <Badge tone="warning">Internal</Badge>))}</ol></Panel>
      {audit.length > 0 && <Panel title="Audit trail" pad={false}><ol className="divide-y divide-line">{audit.map((e) => line(e.id, <span className="font-mono text-[13px]">{e.action}</span>, e.actor?.name, e.at, e.metadata?.sourceIp ? `From ${String(e.metadata.sourceIp)}` : undefined))}</ol></Panel>}
    </>
  );
}
