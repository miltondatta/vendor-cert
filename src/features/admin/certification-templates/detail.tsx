/* Official Certification Template Library — template detail: structure,
   exam configuration, source evidence, version history and the
   verify/publish workflow. Real backend only. */
import { useEffect, useState } from 'react';
import { Alert, Badge, Button, EmptyState, Field, Modal, Select, Tabs, TextInput, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { ApiError, apiGet, apiPatch, apiPost, apiPostForm, apiPut } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import {
  FIELD_STATES, FIELD_STATE_LABEL, FieldVerificationBadge, TplStatusBadge, TplTabs, useTplNav,
  type SourceDocument, type TemplateDomain, type TemplateSection, type TemplateSummary, type TemplateVersion,
  type TemplateVersionDetail, type TplFieldState, type TplVersionStatus,
} from './kit';

type TemplateDetail = TemplateSummary & { versions: TemplateVersion[] };

function fmtBytes(n: number) { return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`; }
function errorText(e: unknown) { return e instanceof Error ? e.message : String(e); }

/* ---------------- structure editor: domains/objectives + exam configuration + sections ---------------- */
type DraftDomain = { domainKey: string; name: string; order: number; weightPct: string };
type DraftSection = { name: string; order: number; durationMinutes: string };

function StructureEditor({ version, detail, base, token, onSaved }: { version: TemplateVersion; detail: TemplateVersionDetail; base: string; token: string; onSaved: () => void }) {
  const [domains, setDomains] = useState<DraftDomain[]>(detail.domains.map((d) => ({ domainKey: d.domainKey, name: d.name, order: d.order, weightPct: d.weightPct ?? '' })));
  const [sections, setSections] = useState<DraftSection[]>(detail.sections.map((s) => ({ name: s.name, order: s.order, durationMinutes: s.durationMinutes != null ? String(s.durationMinutes) : '' })));
  const [cfg, setCfg] = useState({
    totalQuestions: version.totalQuestions != null ? String(version.totalQuestions) : '',
    scoredQuestions: version.scoredQuestions != null ? String(version.scoredQuestions) : '',
    unscoredQuestions: version.unscoredQuestions != null ? String(version.unscoredQuestions) : '',
    durationMinutes: version.durationMinutes != null ? String(version.durationMinutes) : '',
    passingScore: version.passingScore ?? '',
    passingScoreUnit: version.passingScoreUnit ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s));

  const save = async () => {
    setSaving(true); setError(null);
    try {
      await apiPatch(`${base}/versions/${version.id}`, token, {
        revision: version.revisionCounter,
        totalQuestions: num(cfg.totalQuestions), scoredQuestions: num(cfg.scoredQuestions), unscoredQuestions: num(cfg.unscoredQuestions),
        durationMinutes: num(cfg.durationMinutes), passingScore: num(cfg.passingScore), passingScoreUnit: cfg.passingScoreUnit.trim() || undefined,
        domains: domains.map((d) => ({ domainKey: d.domainKey.trim(), name: d.name.trim(), order: d.order, weightPct: num(d.weightPct) })),
        sections: sections.map((s) => ({ name: s.name.trim(), order: s.order, durationMinutes: num(s.durationMinutes) })),
      });
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {error && <Alert tone="error" title="Not saved">{error}</Alert>}
      <Panel title="Domains / objectives" pad={false} actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => setDomains((d) => [...d, { domainKey: `domain-${d.length + 1}`, name: '', order: d.length, weightPct: '' }])}>Add domain</Button>}>
        {domains.length === 0 ? <EmptyState icon="target" title="No domains yet" body="A published template needs at least one domain." /> : (
          <ul className="divide-y divide-line">{domains.map((d, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 px-5 py-3">
              <TextInput className="w-40" value={d.name} placeholder="Domain name" onChange={(e) => setDomains((arr) => arr.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
              <TextInput className="w-28" type="number" value={d.weightPct} placeholder="Weight %" onChange={(e) => setDomains((arr) => arr.map((x, k) => (k === i ? { ...x, weightPct: e.target.value } : x)))} />
              <Button size="sm" variant="ghost" leftIcon="trash" onClick={() => setDomains((arr) => arr.filter((_, k) => k !== i))}>Remove</Button>
            </li>
          ))}</ul>
        )}
      </Panel>
      <Panel title="Sections" pad={false} actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => setSections((s) => [...s, { name: '', order: s.length, durationMinutes: '' }])}>Add section</Button>}>
        {sections.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No sections recorded yet.</p> : (
          <ul className="divide-y divide-line">{sections.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 px-5 py-3">
              <TextInput className="w-48" value={s.name} placeholder="Section name" onChange={(e) => setSections((arr) => arr.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
              <TextInput className="w-32" type="number" value={s.durationMinutes} placeholder="Minutes" onChange={(e) => setSections((arr) => arr.map((x, k) => (k === i ? { ...x, durationMinutes: e.target.value } : x)))} />
              <Button size="sm" variant="ghost" leftIcon="trash" onClick={() => setSections((arr) => arr.filter((_, k) => k !== i))}>Remove</Button>
            </li>
          ))}</ul>
        )}
      </Panel>
      <Panel title="Exam configuration">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Total questions" htmlFor="ec-tq"><TextInput id="ec-tq" type="number" value={cfg.totalQuestions} onChange={(e) => setCfg({ ...cfg, totalQuestions: e.target.value })} /></Field>
          <Field label="Scored" htmlFor="ec-sq"><TextInput id="ec-sq" type="number" value={cfg.scoredQuestions} onChange={(e) => setCfg({ ...cfg, scoredQuestions: e.target.value })} /></Field>
          <Field label="Unscored" htmlFor="ec-uq"><TextInput id="ec-uq" type="number" value={cfg.unscoredQuestions} onChange={(e) => setCfg({ ...cfg, unscoredQuestions: e.target.value })} /></Field>
          <Field label="Duration (minutes)" htmlFor="ec-d"><TextInput id="ec-d" type="number" value={cfg.durationMinutes} onChange={(e) => setCfg({ ...cfg, durationMinutes: e.target.value })} /></Field>
          <Field label="Passing score" htmlFor="ec-p"><TextInput id="ec-p" type="number" value={cfg.passingScore} onChange={(e) => setCfg({ ...cfg, passingScore: e.target.value })} /></Field>
          <Field label="Passing score unit" htmlFor="ec-pu" hint="e.g. percent, scaled."><TextInput id="ec-pu" value={cfg.passingScoreUnit} onChange={(e) => setCfg({ ...cfg, passingScoreUnit: e.target.value })} /></Field>
        </div>
      </Panel>
      <div><Button onClick={save} loading={saving}>Save structure</Button></div>
    </div>
  );
}

/* ---------------- source evidence: upload documents + declare field values ---------------- */
const SOURCE_TYPE_LABEL: Record<string, string> = { official: 'Official (issued by the authority)', customer_provided: 'Provided by a customer', platform_reference: 'Platform reference', unverified: 'Unverified' };

function SetFieldDialog({ sources, onClose, onSave }: { sources: SourceDocument[]; onClose: () => void; onSave: (p: { fieldPath: string; state: TplFieldState; sourceDocumentId?: string; quotation?: string }) => Promise<void> }) {
  const [fieldPath, setFieldPath] = useState('');
  const [state, setState] = useState<TplFieldState>('known');
  const [sourceDocumentId, setSourceDocumentId] = useState('');
  const [quotation, setQuotation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!fieldPath.trim()) { setError('Enter a field path, e.g. passingScore.'); return; }
    if (state === 'known' && !sourceDocumentId) { setError('A known value needs a source document.'); return; }
    setBusy(true); setError(null);
    try {
      await onSave({ fieldPath: fieldPath.trim(), state, sourceDocumentId: sourceDocumentId || undefined, quotation: quotation.trim() || undefined });
    } catch (e) {
      setError(errorText(e)); setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} size="md" icon="file" title="Set a field's value" footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error" title="Not saved">{error}</Alert>}
        <Field label="Field path" htmlFor="fv-p" required hint="e.g. passingScore, examDurationMinutes, retakePolicy."><TextInput id="fv-p" value={fieldPath} onChange={(e) => setFieldPath(e.target.value)} /></Field>
        <Field label="State" htmlFor="fv-s" required><Select id="fv-s" value={state} onChange={(v) => setState(v as TplFieldState)} options={FIELD_STATES.map((s) => ({ value: s, label: FIELD_STATE_LABEL[s] }))} /></Field>
        {state === 'known' && (
          <>
            <Field label="Source document" htmlFor="fv-d" required><Select id="fv-d" value={sourceDocumentId} onChange={setSourceDocumentId} placeholder="Choose…" options={sources.map((s) => ({ value: s.id, label: s.title ?? s.fileName }))} /></Field>
            <Field label="Quotation" htmlFor="fv-q" optional><TextInput id="fv-q" value={quotation} onChange={(e) => setQuotation(e.target.value)} /></Field>
          </>
        )}
      </div>
    </Modal>
  );
}

function EvidencePanel({ templateId, versionId, base, token, fieldRecords, canEdit, onChanged }: {
  templateId: string; versionId: string; base: string; token: string;
  fieldRecords: TemplateVersionDetail['fieldRecords']; canEdit: boolean; onChanged: () => void;
}) {
  const { toast } = useAdmin();
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  const [settingField, setSettingField] = useState(false);
  const [uploadType, setUploadType] = useState<string>('');

  const loadSources = () => apiGet<SourceDocument[]>(`${base}/versions/${versionId}/source-documents`, token).then(setSources).catch(() => {});
  useEffect(() => { if (token) loadSources(); }, [token, templateId]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = (file: File) => {
    const form = new FormData();
    form.append('sourceType', uploadType);
    form.append('file', file);
    setUploading(true);
    apiPostForm(`${base}/versions/${versionId}/source-documents`, token, form)
      .then(() => { toast({ tone: 'success', title: 'Source document uploaded' }); setUploadType(''); loadSources(); })
      .catch((e) => toast({ tone: 'error', title: 'Upload failed', body: errorText(e) }))
      .finally(() => setUploading(false));
  };

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Source documents" pad={false}>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
            <div className="w-64"><Select value={uploadType} onChange={setUploadType} placeholder="Type of document…" options={Object.entries(SOURCE_TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></div>
            <label className={cx('cursor-pointer', !uploadType && 'pointer-events-none opacity-50')}>
              <span className={cx('inline-flex items-center rounded-control border border-line-strong px-3 py-1.5 text-[13px] font-medium hover:bg-surface-2', focusRing)}>{uploading ? 'Uploading…' : 'Choose a file and upload'}</span>
              <input type="file" accept=".pdf,.docx,.txt" className="hidden" disabled={!uploadType || uploading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
            </label>
          </div>
        )}
        {sources.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No source documents uploaded yet.</p> : (
          <ul className="divide-y divide-line">{sources.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{s.title ?? s.fileName}</span><span className="text-[12px] text-ink-3">{fmtBytes(s.sizeBytes)} · {SOURCE_TYPE_LABEL[s.sourceType] ?? s.sourceType}</span></span>
            </li>
          ))}</ul>
        )}
      </Panel>
      <Panel title="Declared field values" pad={false} actions={canEdit && <Button size="sm" leftIcon="plus" onClick={() => setSettingField(true)}>Set a field</Button>}>
        {fieldRecords.length === 0 ? <EmptyState icon="file" title="No fields declared yet" body="Declare what is known about the exam, with the evidence behind it." /> : (
          <ul className="divide-y divide-line">{fieldRecords.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
              <span className="min-w-0 flex-1 font-mono text-[12px] text-ink">{f.fieldPath}</span>
              <Badge tone="neutral">{FIELD_STATE_LABEL[f.state]}</Badge>
              <FieldVerificationBadge v={f.verification} />
              <span className="text-[12px] text-ink-3">{f.evidence.length} evidence item{f.evidence.length === 1 ? '' : 's'}</span>
            </li>
          ))}</ul>
        )}
      </Panel>
      {settingField && (
        <SetFieldDialog sources={sources} onClose={() => setSettingField(false)}
          onSave={async (p) => {
            await apiPut(`${base}/versions/${versionId}/fields/${encodeURIComponent(p.fieldPath)}/evidence`, token, {
              state: p.state, sourceDocumentId: p.sourceDocumentId, quotation: p.quotation,
            });
            toast({ tone: 'success', title: 'Field value saved' });
            setSettingField(false);
            onChanged();
          }} />
      )}
    </div>
  );
}

/* ---------------- field decisions (reviewer, while in_review) ---------------- */
function ReviewPanel({ base, versionId, token, fieldRecords, onChanged }: { base: string; versionId: string; token: string; fieldRecords: TemplateVersionDetail['fieldRecords']; onChanged: () => void }) {
  const { toast } = useAdmin();
  const [busy, setBusy] = useState<string | null>(null);
  const decide = (fieldPath: string, verification: 'verified' | 'rejected') => {
    setBusy(fieldPath);
    apiPost(`${base}/versions/${versionId}/field-decisions`, token, { fieldPath, verification, origin: verification === 'verified' ? 'official_source' : undefined })
      .then(() => { toast({ tone: 'success', title: 'Decision recorded' }); onChanged(); })
      .catch((e) => toast({ tone: 'error', title: 'Not recorded', body: errorText(e) }))
      .finally(() => setBusy(null));
  };
  return (
    <Panel title="Field-by-field review" pad={false}>
      {fieldRecords.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">The author has not declared any fields yet.</p> : (
        <ul className="divide-y divide-line">{fieldRecords.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
            <span className="min-w-0 flex-1 font-mono text-[12px] text-ink">{f.fieldPath}</span>
            <Badge tone="neutral">{FIELD_STATE_LABEL[f.state]}</Badge>
            <FieldVerificationBadge v={f.verification} />
            <Button size="sm" variant="outline" disabled={busy !== null} loading={busy === f.fieldPath} onClick={() => decide(f.fieldPath, 'rejected')}>Reject</Button>
            <Button size="sm" disabled={busy !== null} loading={busy === f.fieldPath} onClick={() => decide(f.fieldPath, 'verified')}>Confirm</Button>
          </li>
        ))}</ul>
      )}
    </Panel>
  );
}

/* ---------------- main page ---------------- */
export function TemplateDetailPage() {
  const { toast } = useAdmin();
  const { user, me } = useRealAuth();
  const token = user?.access_token ?? '';
  const myId = me?.id ?? '';
  const { goTpl, rid } = useTplNav();
  const [tpl, setTpl] = useState<TemplateDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TemplateVersionDetail | null>(null);
  const [blockers, setBlockers] = useState<string[]>([]);
  const [tab, setTab] = useState('overview');
  const [busy, setBusy] = useState<string | null>(null);
  const [dlg, setDlg] = useState<null | 'reject' | 'return' | 'suspend' | 'retire' | 'publish'>(null);

  const base = `/platform-admin/certification-templates/${rid}`;

  const load = () => {
    if (!rid) return;
    setState('loading');
    apiGet<TemplateDetail>(base, token)
      .then((t) => { setTpl(t); setSelectedVersionId((prev) => prev ?? t.versions[0]?.id ?? null); setState('ready'); })
      .catch((e) => setState(e instanceof ApiError && e.status === 404 ? 'missing' : 'error'));
  };
  useEffect(() => { if (token) load(); }, [token, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadVersion = () => {
    if (!selectedVersionId) return;
    Promise.all([
      apiGet<TemplateVersionDetail>(`${base}/versions/${selectedVersionId}`, token),
      apiGet<{ blockers: string[] }>(`${base}/versions/${selectedVersionId}/blockers`, token).catch(() => ({ blockers: [] })),
    ]).then(([d, b]) => { setDetail(d); setBlockers(b.blockers); });
  };
  useEffect(() => { if (selectedVersionId && token) loadVersion(); }, [selectedVersionId, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = { label: 'Template Library', onClick: () => goTpl('tpl-library') };
  if (state === 'loading') return <><AdminHeader title="Loading…" back={back} /><TableSkeleton cols={4} /></>;
  if (state === 'error') return <><AdminHeader title="Official template" back={back} /><LoadError what="the template" onRetry={load} /></>;
  if (state === 'missing' || !tpl) return <><AdminHeader title="Template not found" back={back} /><EmptyState icon="layers" title="This template does not exist" /></>;

  const versions = [...tpl.versions].sort((a, b) => b.versionNumber - a.versionNumber);
  const version = detail ?? versions.find((v) => v.id === selectedVersionId) as TemplateVersionDetail | undefined;
  const refresh = () => { loadVersion(); load(); };

  const act = (what: string, call: Promise<unknown>, done: string) => {
    setBusy(what);
    call.then(() => { toast({ tone: 'success', title: done }); refresh(); })
      .catch((e) => toast({ tone: 'error', title: 'Not changed', body: errorText(e) }))
      .finally(() => setBusy(null));
  };

  const amContributor = !!version && 'contributors' in version && version.contributors.some((c) => c.userId === myId);
  const status: TplVersionStatus | undefined = version?.status;
  const newVersion = () => act('new-version', apiPost(`${base}/versions`, token, { fromVersionId: selectedVersionId }), 'New draft version created');

  return (
    <>
      <AdminHeader title={tpl.title} back={back}
        meta={version && <><TplStatusBadge s={version.status} /><IdText>{tpl.id}</IdText></>}
        description="Official certification template"
        actions={<>
          {status === 'draft' && <Button leftIcon="send" disabled={busy !== null} loading={busy === 'submit'} onClick={() => act('submit', apiPost(`${base}/versions/${selectedVersionId}/submit`, token), 'Submitted for review')}>Submit for review</Button>}
          {status === 'in_review' && !amContributor && <Button leftIcon="badge-check" disabled={busy !== null} loading={busy === 'verify'} onClick={() => act('verify', apiPost(`${base}/versions/${selectedVersionId}/verify`, token), 'Version verified')}>Verify</Button>}
          {status === 'in_review' && <Button variant="outline" onClick={() => setDlg('reject')}>Reject</Button>}
          {status === 'verified' && <Button leftIcon="award" onClick={() => setDlg('publish')}>Publish</Button>}
          {status === 'verified' && <Button variant="outline" onClick={() => setDlg('return')}>Return for changes</Button>}
          {status === 'published' && <Button variant="outline" onClick={() => setDlg('suspend')}>Suspend</Button>}
          {status === 'suspended' && <Button leftIcon="refresh" disabled={busy !== null} loading={busy === 'reinstate'} onClick={() => act('reinstate', apiPost(`${base}/versions/${selectedVersionId}/reinstate`, token), 'Version reinstated')}>Reinstate</Button>}
          {(status === 'published' || status === 'suspended' || status === 'superseded') && <Button variant="outline" leftIcon="archive" onClick={() => setDlg('retire')}>Retire</Button>}
          {status && status !== 'draft' && status !== 'in_review' && <Button variant="outline" leftIcon="plus" disabled={busy !== null} loading={busy === 'new-version'} onClick={newVersion}>New version</Button>}
        </>} />

      {blockers.length > 0 && (
        <div className="mb-4"><Alert tone="warning" title="Not ready to move forward">
          <ul className="list-disc space-y-1 pl-4">{blockers.map((b, i) => <li key={i}>{b}</li>)}</ul>
        </Alert></div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Tabs value={tab} onChange={setTab} tabs={[
            { value: 'overview', label: 'Overview', icon: 'file' },
            { value: 'structure', label: 'Structure', icon: 'layers' },
            { value: 'evidence', label: 'Evidence', icon: 'clipboard' },
            ...(status === 'in_review' ? [{ value: 'review', label: 'Field review', icon: 'eye' as const }] : []),
            { value: 'history', label: 'History', icon: 'clock' },
          ]} />
          {!version ? <TableSkeleton cols={3} /> : (
            <>
              {tab === 'overview' && (
                <Panel title={`Version ${version.versionNumber}`}>
                  <DL cols={1} rows={[
                    ['Status', <TplStatusBadge key="s" s={version.status} />],
                    ['Submitted', version.submittedAt?.replace('T', ' ').slice(0, 16) ?? '—'],
                    ['Verified', version.verifiedAt ? `${version.verifiedAt.replace('T', ' ').slice(0, 16)} by ${version.verifiedByUserId}` : '—'],
                    ['Published', version.publishedAt ? `${version.publishedAt.replace('T', ' ').slice(0, 16)} by ${version.publishedByUserId}` : '—'],
                    ['Effective from', version.effectiveFrom?.slice(0, 10) ?? '—'],
                    ['Effective to', version.effectiveTo?.slice(0, 10) ?? '—'],
                  ]} />
                </Panel>
              )}
              {tab === 'structure' && (status === 'draft'
                ? <StructureEditor version={version} detail={version} base={base} token={token} onSaved={() => { toast({ tone: 'success', title: 'Structure saved' }); refresh(); }} />
                : (
                  <Panel title="Domains / objectives" pad={false}>
                    {version.domains.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No domains recorded.</p> : (
                      <ul className="divide-y divide-line">{version.domains.map((d: TemplateDomain) => (
                        <li key={d.id} className="flex items-center gap-3 px-5 py-3 text-[13px]"><span className="min-w-0 flex-1 font-medium text-ink">{d.name}</span><span className="tabular text-ink-3">{d.weightPct ? `${d.weightPct}%` : '—'}</span></li>
                      ))}</ul>
                    )}
                  </Panel>
                ))}
              {tab === 'evidence' && (
                <EvidencePanel templateId={tpl.id} versionId={version.id} base={base} token={token} fieldRecords={version.fieldRecords} canEdit={status === 'draft'} onChanged={refresh} />
              )}
              {tab === 'review' && <ReviewPanel base={base} versionId={version.id} token={token} fieldRecords={version.fieldRecords} onChanged={refresh} />}
              {tab === 'history' && (
                <Panel title="Review history" pad={false}>
                  {version.reviews.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No decisions recorded yet.</p> : (
                    <ul className="divide-y divide-line">{version.reviews.map((r) => (
                      <li key={r.id} className="px-5 py-3 text-[13px]"><span className="font-medium text-ink">{r.decision}</span><span className="ml-2 text-ink-3">by {r.actorUserId} · {r.createdAt.replace('T', ' ').slice(0, 16)}</span>{r.reason && <p className="text-[12px] text-ink-3">{r.reason}</p>}</li>
                    ))}</ul>
                  )}
                </Panel>
              )}
            </>
          )}
        </div>
        <div className="flex flex-col gap-5">
          <Panel title="Versions" pad={false}>
            <ul className="divide-y divide-line">{versions.map((v) => (
              <li key={v.id}>
                <button onClick={() => setSelectedVersionId(v.id)} className={cx('flex w-full items-center gap-3 px-5 py-3 text-start cursor-pointer', v.id === selectedVersionId && 'bg-surface-2', focusRing)}>
                  <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink">Version {v.versionNumber}</span>
                  <TplStatusBadge s={v.status} />
                </button>
              </li>
            ))}</ul>
          </Panel>
          {version && 'contributors' in version && (
            <Panel title="Contributors">
              <ul className="space-y-1.5 text-[13px]">{version.contributors.map((c) => <li key={c.id} className="flex items-center justify-between"><span>{c.userId}</span><span className="text-ink-3">{c.role ?? 'contributor'}</span></li>)}</ul>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog open={dlg === 'reject'} onClose={() => setDlg(null)} title="Reject version" icon="x-circle" tone="error" confirmLabel="Reject" destructive reason="required"
        body={`Reject version ${version?.versionNumber}`} consequences={['Terminal — a rejected version cannot be changed again.', 'A new draft version can be started from scratch.']}
        onConfirm={async (reason) => { await apiPost(`${base}/versions/${selectedVersionId}/reject`, token, { reason }); toast({ tone: 'success', title: 'Version rejected' }); setDlg(null); refresh(); }} />
      <ConfirmDialog open={dlg === 'return'} onClose={() => setDlg(null)} title="Return for changes" icon="alert" tone="warning" confirmLabel="Return for changes" reason="required"
        body={`Return version ${version?.versionNumber} for changes`} consequences={['Its verification is cleared.', 'The author can revise it and resubmit.']}
        onConfirm={async (reason) => { await apiPost(`${base}/versions/${selectedVersionId}/return`, token, { reason }); toast({ tone: 'success', title: 'Returned for changes' }); setDlg(null); refresh(); }} />
      <ConfirmDialog open={dlg === 'suspend'} onClose={() => setDlg(null)} title="Suspend version" icon="alert" tone="error" confirmLabel="Suspend" destructive reason="required"
        body={`Suspend version ${version?.versionNumber}`} consequences={['Academies no longer see it as the published version.', 'It can be reinstated later.']}
        onConfirm={async (reason) => { await apiPost(`${base}/versions/${selectedVersionId}/suspend`, token, { reason }); toast({ tone: 'success', title: 'Version suspended' }); setDlg(null); refresh(); }} />
      <ConfirmDialog open={dlg === 'retire'} onClose={() => setDlg(null)} title="Retire version" icon="archive" tone="warning" confirmLabel="Retire" destructive reason="optional"
        body={`Retire version ${version?.versionNumber}`} consequences={['Terminal — a retired version cannot be changed again.']}
        onConfirm={async (reason) => { await apiPost(`${base}/versions/${selectedVersionId}/retire`, token, { reason: reason || undefined }); toast({ tone: 'success', title: 'Version retired' }); setDlg(null); refresh(); }} />
      <ConfirmDialog open={dlg === 'publish'} onClose={() => setDlg(null)} title="Publish version" icon="award" tone="success" confirmLabel="Publish"
        body={`Publish version ${version?.versionNumber}`}
        consequences={[
          'Requires a distinct author, verifier and publisher — enforced by the backend.',
          'Any currently published version is superseded.',
          'Academies will see it immediately once published.',
        ]}
        onConfirm={async () => { await apiPost(`${base}/versions/${selectedVersionId}/publish`, token); toast({ tone: 'success', title: 'Version published' }); setDlg(null); refresh(); }} />
    </>
  );
}
