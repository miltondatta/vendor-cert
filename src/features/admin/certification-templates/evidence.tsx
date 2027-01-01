/* Source documents, where each value comes from, and the reviewer's decision on it. */
import { useState } from 'react';
import { Alert, Badge, Button, EmptyState, Field, IconButton, Modal, MultiSelect, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { Panel, useAdmin } from '@/features/admin/core/kit';
import { SOURCE_TYPE_LABEL, type SourceType } from '@/features/admin/blueprints/workflow';
import { apiDelete, apiDownload, apiPost, apiPostForm, apiPut } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import {
  FIELD_LABEL, FIELD_STATES, FIELD_STATE_LABEL, FieldVerificationBadge, ORIGIN_LABEL, fieldLabel,
  type FieldRecord, type SourceDocument, type TemplateVersionDetail, type TplFieldState,
} from './kit';

const message = (e: unknown) => (e instanceof Error ? e.message : 'The request failed.');
const sizeText = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const sourceLabel = (t: string) => SOURCE_TYPE_LABEL[t as SourceType] ?? t;

function UploadDialog({ path, token, onClose, onSaved }: { path: string; token: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ sourceType: '', title: '', publisher: '', webAddress: '', revisionLabel: '', publishedOn: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!file || !f.sourceType) { setError('Choose a file and say what kind of document it is.'); return; }
    const form = new FormData();
    Object.entries(f).forEach(([k, v]) => { if (v.trim()) form.append(k, v.trim()); });
    form.append('file', file);
    setBusy(true); setError(null);
    try { await apiPostForm(path, token, form); onSaved(); } catch (e) { setError(message(e)); setBusy(false); }
  };
  const input = (k: 'title' | 'publisher' | 'webAddress' | 'revisionLabel' | 'publishedOn', label: string, type = 'text') => (
    <Field label={label} htmlFor={`sd-${k}`} optional><TextInput id={`sd-${k}`} type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <Modal open onClose={onClose} size="lg" icon="file" title="Add a source document" description="Only upload documents we are allowed to keep. The file is stored for reviewers and is not sent to any AI service."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Upload</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not uploaded">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="File" htmlFor="sd-file" required hint="PDF, DOCX or TXT."><input id="sd-file" type="file" accept=".pdf,.docx,.txt" className="text-[13px]" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Kind of document" htmlFor="sd-type" required><Select id="sd-type" value={f.sourceType} onChange={(sourceType) => setF({ ...f, sourceType })} placeholder="Choose…" options={Object.entries(SOURCE_TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
        {input('title', 'Title')}{input('publisher', 'Publisher')}{input('webAddress', 'Web address', 'url')}{input('revisionLabel', 'Revision')}{input('publishedOn', 'Published on', 'date')}
      </div>
    </Modal>
  );
}

type Declaration = { state: TplFieldState; origin: string; sourceDocumentId: string; pageOrSection: string; quotation: string; note: string };

function DeclareDialog({ initial, declared, sources, onClose, onSave }: { initial: FieldRecord | null; declared: string[]; sources: SourceDocument[]; onClose: () => void; onSave: (paths: string[], d: Declaration) => Promise<void> }) {
  const [paths, setPaths] = useState<string[]>(initial ? [initial.fieldPath] : []);
  const [d, setD] = useState<Declaration>({ state: initial?.state ?? 'known', origin: initial?.origin === 'platform_recommendation' ? 'platform_recommendation' : 'official_source', sourceDocumentId: '', pageOrSection: '', quotation: '', note: initial?.note ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const official = d.origin === 'official_source';
  const usable = official ? sources.filter((s) => s.sourceType === 'official') : sources;
  const save = async () => {
    if (!paths.length) { setError('Choose at least one field.'); return; }
    if (d.state === 'known' && official && !d.sourceDocumentId && !initial?.evidence.length) { setError('An official value needs an official source document.'); return; }
    setBusy(true); setError(null);
    try { await onSave(paths, d); } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="clipboard" title={initial ? fieldLabel(initial.fieldPath) : 'Declare fields'} description="Say where a value comes from, or why it is missing."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error" title="Not saved">{error}</Alert>}
        {!initial && <Field label="Fields" htmlFor="df-paths" required hint="Choose several when the same answer applies to all."><MultiSelect id="df-paths" value={paths} onChange={setPaths} options={Object.entries(FIELD_LABEL).filter(([p]) => !declared.includes(p)).map(([value, label]) => ({ value, label }))} /></Field>}
        <Field label="State" htmlFor="df-state" required><Select id="df-state" value={d.state} onChange={(v) => setD({ ...d, state: v as TplFieldState })} options={FIELD_STATES.map((s) => ({ value: s, label: FIELD_STATE_LABEL[s] }))} /></Field>
        {d.state === 'known' && <>
          <Field label="Origin" htmlFor="df-origin" required><Select id="df-origin" value={d.origin} onChange={(origin) => setD({ ...d, origin, sourceDocumentId: '' })} options={['official_source', 'platform_recommendation'].map((o) => ({ value: o, label: ORIGIN_LABEL[o]! }))} /></Field>
          <Field label="Source document" htmlFor="df-doc" required={official && !initial?.evidence.length} hint={official && !usable.length ? 'Upload an official document of the authority first.' : undefined}><Select id="df-doc" value={d.sourceDocumentId} onChange={(sourceDocumentId) => setD({ ...d, sourceDocumentId })} placeholder="Choose…" options={usable.map((s) => ({ value: s.id, label: s.title ?? s.fileName }))} /></Field>
          {d.sourceDocumentId && <>
            <Field label="Page or section" htmlFor="df-page" optional><TextInput id="df-page" maxLength={100} value={d.pageOrSection} onChange={(e) => setD({ ...d, pageOrSection: e.target.value })} /></Field>
            <Field label="Short quotation" htmlFor="df-quote" optional hint="Only platform staff see it."><Textarea id="df-quote" rows={2} maxLength={1000} value={d.quotation} onChange={(e) => setD({ ...d, quotation: e.target.value })} /></Field>
          </>}
        </>}
        <Field label="Note" htmlFor="df-note" optional><Textarea id="df-note" rows={2} maxLength={2000} value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function EvidencePanel({ version, base, token, canEdit, canDecide, onChanged }: { version: TemplateVersionDetail; base: string; token: string; canEdit: boolean; canDecide: boolean; onChanged: () => void }) {
  const { toast } = useAdmin();
  const path = `${base}/versions/${version.id}`;
  const sources = useApi<SourceDocument[]>(`${path}/source-documents`);
  const [uploading, setUploading] = useState(false);
  const [declaring, setDeclaring] = useState<FieldRecord | 'new' | null>(null);
  const [refusing, setRefusing] = useState<{ field: FieldRecord; as: 'rejected' | 'conflict' } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (call: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await call(); toast({ tone: 'success', title: done }); onChanged(); } catch (e) { toast({ tone: 'error', title: 'Not changed', body: message(e) }); } finally { setBusy(false); }
  };
  const download = async (s: SourceDocument) => {
    try {
      const url = URL.createObjectURL(await apiDownload(`${path}/source-documents/${s.id}/content`, token));
      const a = document.createElement('a'); a.href = url; a.download = s.fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { toast({ tone: 'error', title: 'Not downloaded', body: message(e) }); }
  };
  const decide = (field: FieldRecord, verification: string, note?: string) => apiPost(`${path}/field-decisions`, token, { fieldPath: field.fieldPath, verification, note });
  const pending = version.fieldRecords.filter((f) => f.verification === 'unverified');
  const confirmAll = async () => {
    setBusy(true);
    let failed = 0;
    // Keep going past one failure (e.g. a rate limit) so every field that can be
    // confirmed is, and refresh no matter what: some of these may have saved.
    for (const f of pending) {
      try { await decide(f, 'verified'); } catch { failed += 1; }
    }
    onChanged();
    setBusy(false);
    const ok = pending.length - failed;
    if (failed) toast({ tone: 'error', title: `${ok} of ${pending.length} confirmed`, body: `${failed} could not be confirmed. Wait a moment and try again.` });
    else toast({ tone: 'success', title: ok === 1 ? 'Field confirmed' : `${ok} fields confirmed` });
  };

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Where each value comes from" pad={false} actions={<div className="flex items-center gap-2">
        {canDecide && !!pending.length && <Button size="sm" variant="outline" leftIcon="badge-check" disabled={busy} onClick={() => void confirmAll()}>Confirm all ({pending.length})</Button>}
        {canEdit && <Button size="sm" leftIcon="plus" onClick={() => setDeclaring('new')}>Declare fields</Button>}
      </div>}>
        {version.fieldRecords.length === 0 ? <EmptyState icon="clipboard" title="Nothing declared yet" body="Say for each value whether it is official, and which document supports it." /> : (
          <ul className="divide-y divide-line">{version.fieldRecords.map((f) => {
            const decided = f.verification !== 'unverified';
            return (
            <li key={f.id} className="px-5 py-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 font-semibold text-ink">{fieldLabel(f.fieldPath)}</span>
                <Badge tone={f.state !== 'known' ? 'neutral' : f.origin === 'official_source' ? 'brand' : 'info'}>{f.state === 'known' ? ORIGIN_LABEL[f.origin] ?? f.origin : FIELD_STATE_LABEL[f.state]}</Badge>
                <FieldVerificationBadge v={f.verification} />
                {canEdit && <Button size="sm" variant="ghost" onClick={() => setDeclaring(f)}>Change</Button>}
                {canDecide && <>
                  <Button size="sm" variant="ghost" disabled={busy || decided} onClick={() => setRefusing({ field: f, as: 'conflict' })}>Sources conflict</Button>
                  <Button size="sm" variant="outline" disabled={busy || decided} onClick={() => setRefusing({ field: f, as: 'rejected' })}>Reject</Button>
                  <Button size="sm" disabled={busy || decided} onClick={() => run(() => decide(f, 'verified'), 'Field confirmed')}>{decided ? 'Confirmed' : 'Confirm'}</Button>
                </>}
              </div>
              {f.note && <p className="mt-1 text-ink-2">{f.note}</p>}
              {!!f.citations?.length && (
                <details className="mt-2"><summary className={cx('cursor-pointer text-[12px] text-ink-3', focusRing)}>{f.citations.length} {f.citations.length === 1 ? 'citation' : 'citations'} from the import. No copy of the source is held, so this isn’t evidence.</summary>
                  <ul className="mt-1 space-y-2">{f.citations.map((c) => (
                    <li key={c.ref} className="rounded-control border border-line px-3 py-2"><a href={/^https?:\/\//i.test(c.webAddress) ? c.webAddress : undefined} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-dark hover:underline">{c.title}</a><p className="text-[12px] text-ink-3">{[c.publisher, c.revision, c.reference, `recorded ${c.recordedOn.slice(0, 10)}`].filter(Boolean).join(' · ')}</p><p className="mt-1 text-ink-2">{c.statement}</p></li>
                  ))}</ul>
                </details>
              )}
              {f.evidence.map((e) => (
                <div key={e.id} className="mt-2 flex items-start gap-2 rounded-control border border-line bg-surface-2 px-3 py-2">
                  <div className="min-w-0 flex-1"><p className="font-medium text-ink">{e.document?.title ?? e.document?.fileName ?? 'Document not available'}{e.pageOrSection && ` · ${e.pageOrSection}`}</p>{e.document && <p className="text-[12px] text-ink-3">{sourceLabel(e.document.sourceType)}</p>}{e.quotation && <blockquote className="mt-1 text-ink-2">“{e.quotation}”</blockquote>}</div>
                  {canEdit && <IconButton icon="trash" size="sm" label="Remove evidence" disabled={busy} onClick={() => run(() => apiDelete(`${path}/evidence/${e.id}`, token), 'Evidence removed')} />}
                </div>
              ))}
            </li>
            );
          })}</ul>
        )}
      </Panel>
      <Panel title="Source documents" pad={false} actions={canEdit && <Button size="sm" variant="outline" leftIcon="plus" onClick={() => setUploading(true)}>Add document</Button>}>
        {sources.error ? <div className="p-5"><Alert tone="error" title="The documents could not be loaded" action={<Button size="sm" variant="outline" onClick={() => void sources.reload()}>Try again</Button>}>{sources.error.message}</Alert></div>
          : !sources.data?.length ? <p className="px-5 py-4 text-[13px] text-ink-3">{sources.data ? 'No source documents for this exam yet.' : 'Loading…'}</p> : (
            <ul className="divide-y divide-line">{sources.data.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{s.title ?? s.fileName}</span><span className="text-[12px] text-ink-3">{[sourceLabel(s.sourceType), s.publisher, s.revisionLabel, s.publishedOn?.slice(0, 10), sizeText(s.sizeBytes)].filter(Boolean).join(' · ')}</span></span>
                <Button size="sm" variant="ghost" onClick={() => void download(s)}>Download</Button>
              </li>
            ))}</ul>
          )}
      </Panel>
      {uploading && <UploadDialog path={`${path}/source-documents`} token={token} onClose={() => setUploading(false)} onSaved={() => { setUploading(false); toast({ tone: 'success', title: 'Source document added' }); void sources.reload(); onChanged(); }} />}
      {declaring && <DeclareDialog initial={declaring === 'new' ? null : declaring} declared={version.fieldRecords.map((f) => f.fieldPath)} sources={sources.data ?? []} onClose={() => setDeclaring(null)}
        onSave={async (paths, d) => {
          const known = d.state === 'known';
          try {
            for (const p of paths) await apiPut(`${path}/fields/${encodeURIComponent(p)}/evidence`, token, {
              state: d.state, origin: known ? d.origin : undefined, note: d.note.trim() || undefined, sourceDocumentId: (known && d.sourceDocumentId) || undefined,
              pageOrSection: (known && d.pageOrSection.trim()) || undefined, quotation: (known && d.quotation.trim()) || undefined,
            });
          } finally { onChanged(); }
          toast({ tone: 'success', title: 'Declaration saved' }); setDeclaring(null);
        }} />}
      {refusing && <RefuseDialog {...refusing} onClose={() => setRefusing(null)} onSave={async (note) => { await decide(refusing.field, refusing.as, note); toast({ tone: 'success', title: 'Decision recorded' }); setRefusing(null); onChanged(); }} />}
    </div>
  );
}

function RefuseDialog({ field, as, onClose, onSave }: { field: FieldRecord; as: 'rejected' | 'conflict'; onClose: () => void; onSave: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => { setBusy(true); setError(null); try { await onSave(note.trim()); } catch (e) { setError(message(e)); setBusy(false); } };
  return (
    <Modal open onClose={onClose} icon="alert" title={as === 'rejected' ? `Reject: ${fieldLabel(field.fieldPath)}` : `Sources conflict: ${fieldLabel(field.fieldPath)}`} description="The version can’t be verified like this. Request changes so that its author can correct it."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy} disabled={!note.trim()}>Record decision</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not recorded">{error}</Alert></div>}
      <Field label="What is wrong" htmlFor="rf-note" required><Textarea id="rf-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}
