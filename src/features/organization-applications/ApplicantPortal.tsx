/* VCS · /apply/organization — where someone applies for an Academy or Corporate organization, follows the review and
   answers questions. It stands outside the workspaces because the person may not have one yet. Nothing here grants
   access: a Super Admin decides, and the backend opens the workspace afterwards.
   Loaded before the workspaces' sample data, so import nothing here that reads it (features/admin, MembersModule). */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Card, EmptyState, Field, Modal, RadioGroup, Select, Skeleton, TextInput, Textarea } from '@/components/ui';
import { errorText, useSend } from '@/features/organization-members/api';
import {
  CATEGORIES, KIND, MY_APPLICATIONS, STATUS, categoryLabel, detailRows, eventLabel, fieldsOf, fileSize, useFiles,
  type Category, type Details, type Kind, type MyApplication, type MyApplicationDetail,
} from '@/features/organization-applications/api';
import { BrandMark } from '@/layouts/AppShell';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';

const CLOSED = ['approved', 'rejected', 'withdrawn'];

export function ApplicantPortal({ onLeave, leaveLabel }: { onLeave: () => void; leaveLabel: string }) {
  const { me } = useRealAuth();
  const mine = useApi<MyApplication[]>(MY_APPLICATIONS);
  const [selected, setSelected] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const list = mine.data ?? [];
  // One open application of each kind at a time; the backend refuses a second one.
  const kinds = (['academy', 'corporate'] as const).filter((k) => !list.some((a) => a.kind === k && !CLOSED.includes(a.status)));
  const current = list.find((a) => a.id === selected) ?? list[0];
  const showNew = mine.data && (starting || !current);

  return (
    <div className="min-h-dvh bg-app px-4 py-10 text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <main className="mx-auto max-w-3xl space-y-4">
        <BrandMark sub="Certification Preparation Marketplace" onDark={false} />
        <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-end sm:justify-between">
          <div><h1 className="text-h1 font-semibold tracking-tight">Register an organization</h1><p className="mt-1 text-[14px] text-ink-2">Signed in as <b className="font-semibold text-ink">{me?.email}</b>. A VCS Super Admin reviews every application before a workspace opens.</p></div>
          {current && !starting && kinds.length > 0 && <Button variant="outline" leftIcon="plus" onClick={() => setStarting(true)}>New application</Button>}
        </div>
        {mine.error && <Alert tone="error" title="We couldn’t load your applications" action={<Button size="sm" variant="outline" onClick={() => void mine.reload()}>Try again</Button>}>{mine.error.message}</Alert>}
        {!mine.data && !mine.error && <Card><div aria-busy="true" aria-label="Loading"><Skeleton className="h-5 w-56" /><Skeleton className="mt-3 h-4 w-80" /></div></Card>}
        {showNew && <NewApplication kinds={kinds} onCancel={current ? () => setStarting(false) : undefined} onCreated={async (id) => { await mine.reload(); setSelected(id); setStarting(false); }} />}
        {!showNew && current && <>
          {list.length > 1 && <Field label="Application" htmlFor="which"><Select id="which" value={current.id} onChange={setSelected} options={list.map((a) => ({ value: a.id, label: `${a.organizationName} · ${a.reference}`, hint: STATUS[a.status].label }))} /></Field>}
          <Application key={current.id} id={current.id} onChanged={() => void mine.reload()} />
        </>}
        <Button variant="ghost" leftIcon="arrow-left" onClick={onLeave}>{leaveLabel}</Button>
      </main>
    </div>
  );
}

function NewApplication({ kinds, onCreated, onCancel }: { kinds: Kind[]; onCreated: (id: string) => Promise<void>; onCancel?: () => void }) {
  const send = useSend();
  const [kind, setKind] = useState<Kind>(kinds[0] ?? 'academy');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async () => {
    setBusy(true); setError('');
    try { await onCreated((await send<MyApplication>('post', MY_APPLICATIONS, { kind, organizationName: name.trim() })).id); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Card title="Start an application">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(); }}>
        {error && <Alert tone="error" title="That didn’t work">{error}</Alert>}
        <Field label="What do you want to register?" htmlFor="kind"><RadioGroup name="kind" value={kind} onChange={(v) => setKind(v as Kind)} options={[
          { value: 'academy', label: 'Academy', hint: 'You offer certification training and exams.', disabled: !kinds.includes('academy') },
          { value: 'corporate', label: 'Corporate', hint: 'You train and certify your own employees.', disabled: !kinds.includes('corporate') },
        ]} /></Field>
        <Field label="Legal name of the organization" htmlFor="name" required><TextInput id="name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} /></Field>
        <p className="text-[13px] text-ink-3">This starts a draft that only you can see. You need your business registration number and a copy of the registration document to submit it.</p>
        <div className="flex flex-wrap gap-2"><Button type="submit" loading={busy} disabled={!name.trim()}>Start</Button>{onCancel && <Button variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>}</div>
      </form>
    </Card>
  );
}

function Application({ id, onChanged }: { id: string; onChanged: () => void }) {
  const send = useSend();
  const path = `${MY_APPLICATIONS}/${id}`;
  const loaded = useApi<MyApplicationDetail>(path);
  /** What the last change returned; newer than what was loaded. */
  const [latest, setLatest] = useState<MyApplicationDetail | null>(null);
  const [edits, setEdits] = useState<Details>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const status = (latest ?? loaded.data)?.status;
  const [shown, setShown] = useState(status);
  // The buttons are far below the message and the status: bring what changed into view.
  useEffect(() => {
    if (error || (shown && status !== shown)) top.current?.scrollIntoView({ block: 'start' });
    setShown(status);
  }, [error, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = latest ?? loaded.data;
  if (!a) return loaded.error ? <Alert tone="error" title="We couldn’t load this application" action={<Button size="sm" variant="outline" onClick={() => void loaded.reload()}>Try again</Button>}>{loaded.error.message}</Alert> : <Card><Skeleton className="h-5 w-56" /></Card>;

  const stored = (key: string) => (a[key] as string | null) ?? '';
  const changed = Object.fromEntries(Object.entries(edits).filter(([k, v]) => v !== stored(k)));
  const dirty = Object.keys(changed).length > 0;
  const run = async (what: string, action: () => Promise<MyApplicationDetail>): Promise<boolean> => {
    setBusy(what); setError(''); setSaved(false);
    try { setLatest(await action()); onChanged(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(''); }
  };
  const save = async () => { const next = await send<MyApplicationDetail>('patch', path, changed); setEdits({}); return next; };
  const submit = () => run('submit', async () => { if (dirty) setLatest(await save()); const next = await send<MyApplicationDetail>('post', `${path}/submit`, message.trim() ? { message: message.trim() } : {}); setMessage(''); return next; });
  const request = a.status === 'more_info_required' ? [...a.history].reverse().find((e) => e.kind === 'information_requested')?.text : null;

  return (
    <div ref={top} className="scroll-mt-4 space-y-4">
      {error && <Alert tone="error" title="That didn’t work" onClose={() => setError('')}>{error}</Alert>}
      <Card>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h2 className="text-h2 font-semibold">{a.organizationName}</h2><Badge tone={STATUS[a.status].tone} dot>{STATUS[a.status].label}</Badge></div>
        <p className="mt-1 text-[13px] text-ink-3">{KIND[a.kind]} · Reference <span className="font-mono">{a.reference}</span>{a.submittedAt && ` · First submitted ${dateTime(a.submittedAt)}`}</p>
        <div className="mt-4"><StatusMessage a={a} request={request ?? null} /></div>
      </Card>

      <Card title="Organization details">
        {!a.editable ? (
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{detailRows(a.kind, a as unknown as Details).map(([label, value]) => (
            <div key={label} className="min-w-0"><dt className="text-[12px] text-ink-3">{label}</dt><dd className="mt-0.5 whitespace-pre-line break-words text-[14px]">{value || '—'}</dd></div>))}</dl>) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {fieldsOf(a.kind).map((f) => { const value = edits[f.key] ?? stored(f.key); const set = (v: string) => { setSaved(false); setEdits({ ...edits, [f.key]: v }); }; return (
              <Field key={f.key} label={f.label} htmlFor={`f-${f.key}`} required={f.required} hint={f.hint} className={f.long ? 'sm:col-span-2' : undefined}>
                {f.long ? <Textarea id={`f-${f.key}`} rows={3} maxLength={2000} value={value} onChange={(e) => set(e.target.value)} />
                  : <TextInput id={`f-${f.key}`} type={f.type ?? 'text'} value={value} onChange={(e) => set(e.target.value)} />}
              </Field>); })}
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><Button variant="outline" disabled={!dirty || !!busy} loading={busy === 'save'} onClick={() => void run('save', save).then(setSaved)}>Save</Button>
              <span role="status" className="text-[13px] text-ink-3">{dirty ? 'You have changes that are not saved yet.' : saved ? 'Saved.' : ''}</span></div>
          </div>
        )}
      </Card>

      <Documents a={a} path={path} busy={busy} run={run} />

      {a.editable && (
        <Card title={a.status === 'draft' ? 'Submit' : 'Send it back'}>
          <div className="space-y-4">
            {a.missing.length > 0 && <div><p className="text-[14px] font-medium">Still needed{dirty ? ' (your unsaved changes are saved when you submit)' : ''}</p><ul className="mt-1.5 space-y-1">{a.missing.map((m) => <li key={m} className="flex gap-2 text-[13px] text-ink-2"><Icon name="info" size={15} className="mt-0.5 shrink-0 text-warning-700" />{m}</li>)}</ul></div>}
            {a.status !== 'draft' && <Field label="Message to the reviewer" htmlFor="message" optional><Textarea id="message" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>}
            <Button loading={busy === 'submit'} disabled={!!busy || (a.missing.length > 0 && !dirty)} onClick={() => void submit()}>{a.status === 'draft' ? 'Submit application' : 'Submit again'}</Button>
          </div>
        </Card>
      )}

      {a.submissions.length > 0 && (
        <Card title="History" bodyClass="!p-0"><ol className="divide-y divide-line">{[...a.history].reverse().map((e) => (
          <li key={e.id} className="px-5 py-3"><div className="flex flex-wrap justify-between gap-x-4"><span className="text-[14px] font-medium">{eventLabel(e.kind)}</span><span className="text-[12px] text-ink-3">{dateTime(e.at)}</span></div>{e.text && <p className="mt-1 whitespace-pre-line break-words text-[13px] text-ink-2">{e.text}</p>}</li>))}</ol></Card>
      )}
      {['draft', 'pending_review'].includes(a.status) && <Button variant="outline" disabled={!!busy} onClick={() => setWithdrawing(true)}>Withdraw application</Button>}
      {withdrawing && <Modal open onClose={() => setWithdrawing(false)} title="Withdraw this application?" size="sm" footer={<><Button variant="outline" disabled={!!busy} onClick={() => setWithdrawing(false)}>Cancel</Button><Button variant="destructive" loading={busy === 'withdraw'} onClick={() => void run('withdraw', () => send<MyApplicationDetail>('post', `${path}/withdraw`, {})).then(() => setWithdrawing(false))}>Withdraw</Button></>}>
        <p className="text-[14px] text-ink-2">It will not be reviewed, and it can’t be reopened. You can start a new application at any time.</p>
      </Modal>}
    </div>
  );
}

function StatusMessage({ a, request }: { a: MyApplicationDetail; request: string | null }): ReactNode {
  switch (a.status) {
    case 'draft': return <Alert tone="info" title="Not submitted yet">Fill in the details, add your documents and submit. Only you can see a draft.</Alert>;
    case 'pending_review': return <Alert tone="info" title="Waiting for a reviewer">We’ll email you when the review starts. You can still withdraw the application until then.</Alert>;
    case 'under_review': return <Alert tone="info" title="A reviewer is looking at your application">You don’t need to do anything now. We’ll email you if something is missing.</Alert>;
    case 'more_info_required': return <Alert tone="warning" title="We need something more from you"><span className="whitespace-pre-line">{request}</span></Alert>;
    case 'resubmitted': return <Alert tone="info" title="Your update is back in the review queue">We’ll email you when there is news.</Alert>;
    case 'rejected': return <Alert tone="error" title="Your application was not approved"><span className="whitespace-pre-line">{a.decisionReason}</span><span className="mt-2 block">Your personal account is not affected, and you can start a new application.</span></Alert>;
    case 'withdrawn': return <Alert tone="info" title="You withdrew this application">You can start a new one at any time.</Alert>;
    case 'approved': return a.activationPending
      ? <Alert tone="success" title="Approved — we’re setting up your workspace">This usually takes a minute. We’ll email you as soon as you can open it.</Alert>
      : <Alert tone="success" title="Your workspace is open" action={<Button size="sm" onClick={() => window.location.assign('/')}>Open my workspace</Button>}>You are its Owner. If you don’t see it, sign out and in again.</Alert>;
  }
}

function Documents({ a, path, busy, run }: { a: MyApplicationDetail; path: string; busy: string; run: (what: string, action: () => Promise<MyApplicationDetail>) => Promise<boolean> }) {
  const send = useSend();
  const { upload, download } = useFiles();
  const picker = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<Category>('registration');
  const [replacing, setReplacing] = useState<MyApplicationDetail['documents'][number] | null>(null);
  const [problem, setProblem] = useState('');
  const pick = (d: typeof replacing) => { setReplacing(d); setProblem(''); picker.current?.click(); };
  const picked = (file: File | undefined) => {
    if (picker.current) picker.current.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setProblem('This file is larger than 10 MB.'); return; }
    const fields: Record<string, string> = replacing ? { category: replacing.category ?? 'other', replacesDocumentId: replacing.id } : { category };
    void run('upload', () => upload<MyApplicationDetail>(`${path}/documents`, fields, file));
  };
  return (
    <Card title="Documents">
      <div className="space-y-4">
        {problem && <Alert tone="error" title="That didn’t work" onClose={() => setProblem('')}>{problem}</Alert>}
        {!a.documents.length ? <EmptyState compact icon="file" title="No documents" body={a.editable ? 'A copy of your business registration is required.' : undefined} /> : (
          <ul className="divide-y divide-line rounded-control border border-line">{a.documents.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 p-3">
              <Icon name="file" size={18} className="shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1 basis-48"><p className="truncate text-[14px] font-medium" title={d.name}>{d.name}</p><p className="text-[12px] text-ink-3">{categoryLabel(d.category)} · {fileSize(d.sizeBytes)} · {dateTime(d.uploadedAt)}</p>
                {d.needsReplacement && <p className="mt-1 text-[13px] text-warning-700">Please replace this document: {d.note}</p>}</div>
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="ghost" leftIcon="download" aria-label={`Download ${d.name}`} onClick={() => download(`${path}/documents/${d.id}/content`, d.name).catch((e) => setProblem(errorText(e)))}>Download</Button>
                {a.editable && <><Button size="sm" variant={d.needsReplacement ? 'outline' : 'ghost'} disabled={!!busy} aria-label={`Replace ${d.name}`} onClick={() => pick(d)}>Replace</Button>
                  <Button size="sm" variant="ghost" disabled={!!busy} aria-label={`Remove ${d.name}`} onClick={() => void run('remove', () => send<MyApplicationDetail>('delete', `${path}/documents/${d.id}`))}>Remove</Button></>}
              </div>
            </li>))}</ul>)}
        {a.editable && <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Kind of document" htmlFor="category" className="sm:w-64"><Select id="category" value={category} onChange={(v) => setCategory(v as Category)} options={Object.entries(CATEGORIES).map(([value, label]) => ({ value, label }))} /></Field>
          <Button variant="outline" leftIcon="upload" loading={busy === 'upload'} disabled={!!busy} onClick={() => pick(null)}>Add a document</Button>
          <p className="text-[12px] text-ink-3 sm:pb-2.5">PDF, PNG or JPEG, up to 10 MB.</p>
        </div>}
        <input ref={picker} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg" aria-label="Choose a document" onChange={(e) => picked(e.target.files?.[0])} />
      </div>
    </Card>
  );
}
