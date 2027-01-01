/* Official Certification Template Library — one template: structure, evidence, versions, and the review and
   publication workflow. Real backend only. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { IconName } from '@/components/icons';
import { Alert, Badge, Button, DatePicker, EmptyState, Field, Modal, RadioGroup, Tabs, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { ApiError, apiGet, apiPost, apiPut } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { useApi } from '@/services/auth/useApi';
import { AssignmentPanel } from './assignment';
import { EvidencePanel } from './evidence';
import { TPL_LABEL, TplStatusBadge, fieldLabel, useTplNav, when, type Readiness, type TemplateDetail, type TemplateVersionDetail } from './kit';
import { actionsFor, isEditable, type TplAction } from './rules';
import { StructureEditor, StructureView } from './structure';

type Spec = { label: string; icon?: IconName; done: string; primary?: boolean; reason?: boolean; destructive?: boolean; question: string; consequences: string[] };
const ACTIONS: Record<TplAction, Spec> = {
  submit: { label: 'Submit for review', icon: 'send', done: 'Submitted for review', primary: true, question: 'Submit this version for review?', consequences: ['It can’t be edited while it is in review.', 'A reviewer who didn’t work on it checks every field against its sources.'] },
  verify: { label: 'Verify', icon: 'badge-check', done: 'Version verified', primary: true, question: 'Verify this version?', consequences: ['You confirm that you compared it with its sources.', 'A third person publishes it. You can’t publish it yourself.'] },
  'request-changes': { label: 'Request changes', done: 'Changes requested', reason: true, question: 'Send this version back to its author?', consequences: ['The author can edit it and submit it again.', 'Every field is then reviewed again.'] },
  reject: { label: 'Reject', done: 'Version rejected', reason: true, destructive: true, question: 'Reject this version?', consequences: ['A rejected version can’t be changed any more.', 'A new version can be started from it.'] },
  publish: { label: 'Publish', icon: 'award', done: 'Version published', primary: true, question: 'Publish this version?', consequences: ['Academies see it at once.', 'It can’t be edited any more; later changes need a new version.', 'It replaces the version that is published now, if there is one.'] },
  return: { label: 'Return for changes', done: 'Returned for changes', reason: true, question: 'Return this verified version?', consequences: ['Its verification no longer counts.', 'The author can edit it and submit it again.'] },
  suspend: { label: 'Unpublish (suspend)', done: 'Version suspended', reason: true, destructive: true, question: 'Suspend this version?', consequences: ['Academies no longer see it.', 'Another publisher can reinstate it.'] },
  reinstate: { label: 'Reinstate', icon: 'refresh', done: 'Version reinstated', primary: true, question: 'Reinstate this version?', consequences: ['Academies see it again.', 'Whoever suspended it can’t reinstate it.'] },
  retire: { label: 'Retire', icon: 'archive', done: 'Version retired', reason: true, destructive: true, question: 'Retire this version?', consequences: ['Academies no longer see it.', 'This can’t be undone. The version stays in the history.'] },
  'new-version': { label: 'New version', icon: 'plus', done: 'New draft created', question: 'Start a new version from this one?', consequences: ['Its content and evidence are copied into a draft.', 'This version stays as it is.'] },
  archive: { label: 'Archive template', icon: 'archive', done: 'Template archived', reason: true, question: 'Archive this template?', consequences: ['No new versions can be made until it is restored.', 'All versions and their history are kept.'] },
  restore: { label: 'Restore template', icon: 'refresh', done: 'Template restored', primary: true, question: 'Restore this template?', consequences: ['It can be edited and published again.'] },
};
const DECISION: Record<string, string> = { verify: 'Verified', request_changes: 'Changes requested', reject: 'Rejected', publish: 'Published', suspend: 'Suspended', reinstate: 'Reinstated', retire: 'Retired' };

export function TemplateDetailPage() {
  const { rid, goTpl } = useTplNav();
  return rid ? <TemplatePage key={rid} id={rid} /> : <EmptyState icon="layers" title="No template chosen" action={<Button variant="outline" onClick={() => goTpl('tpl-library')}>Exam Templates</Button>} />;
}

function TemplatePage({ id }: { id: string }) {
  const { toast } = useAdmin();
  const { user, me, contexts } = useRealAuth();
  const token = user?.access_token ?? '';
  const viewer = { userId: me?.id, permissions: contexts?.platformPermissions ?? [] };
  const { goTpl, rfilter } = useTplNav();
  const base = `/platform-admin/certification-templates/${id}`;
  const template = useApi<TemplateDetail>(base);
  const [chosen, setChosen] = useState<string | null>(rfilter?.version ?? null);
  const [loaded, setLoaded] = useState<{ version: TemplateVersionDetail; readiness: Readiness | null } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tab, setTab] = useState('structure');
  const [asking, setAsking] = useState<TplAction | null>(null);
  const [reviewAction, setReviewAction] = useState<'set-date' | 'complete' | null>(null);
  const [retireImpact, setRetireImpact] = useState<RetirementImpact | null>(null);

  const versions = template.data?.versions ?? [];
  const versionId = versions.some((v) => v.id === chosen) ? chosen : versions[0]?.id ?? null;
  const latest = useRef(0);
  const loadVersion = async () => {
    const mine = (latest.current += 1);
    if (!versionId || !token) return;
    setFailed(null);
    try {
      const [version, readiness] = await Promise.all([
        apiGet<TemplateVersionDetail>(`${base}/versions/${versionId}`, token),
        apiGet<Readiness>(`${base}/versions/${versionId}/blockers`, token),
      ]);
      if (mine === latest.current) setLoaded({ version, readiness });
    } catch (e) { if (mine === latest.current) setFailed(e instanceof Error ? e.message : 'The request failed.'); }
  };
  useEffect(() => { void loadVersion(); }, [versionId]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { void template.reload(); void loadVersion(); };
  useEffect(() => {
    setRetireImpact(null);
    if (asking !== 'retire' || !versionId || !token) return;
    void apiGet<RetirementImpact>(`${base}/versions/${versionId}/retirement-impact`, token).then(setRetireImpact).catch(() => undefined);
  }, [asking, versionId, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = { label: 'Exam Templates', onClick: () => goTpl('tpl-library') };
  const t = template.data;
  if (!t) {
    if (!template.error) return <><AdminHeader title="Official template" back={back} /><TableSkeleton cols={4} /></>;
    const missing = template.error instanceof ApiError && template.error.status === 404;
    return <><AdminHeader title="Official template" back={back} />{missing ? <EmptyState icon="layers" title="This template does not exist" /> : <LoadError what="the template" onRetry={() => void template.reload()} />}</>;
  }
  // Never offer actions on one version while the details shown are another's.
  const current = loaded?.version.id === versionId ? loaded : null;
  const version = current?.version;
  const readiness = current?.readiness ?? null;
  const offered = version ? actionsFor(t, version.status, readiness, viewer) : [];
  const editable = !!version && isEditable(t.status, version.status, viewer);
  const canDecide = version?.status === 'in_review' && viewer.permissions.includes('certification.template.verify') && !!readiness?.governance.youMayReview;
  const name = (userId: string | null) => (userId ? version?.people[userId] ?? 'Unknown account' : '—');
  const spec = asking ? ACTIONS[asking] : null;

  const perform = async (reason: string) => {
    if (!asking) return;
    const whole = asking === 'archive' || asking === 'restore';
    const made = asking === 'new-version'
      ? await apiPost<{ id: string }>(`${base}/versions`, token, { fromVersionId: versionId })
      : await apiPost(whole ? `${base}/${asking}` : `${base}/versions/${versionId}/${asking}`, token, reason ? { reason } : {});
    toast({ tone: 'success', title: ACTIONS[asking].done });
    if (asking === 'new-version') setChosen((made as { id: string }).id);
    setAsking(null);
    refresh();
  };

  const notes = [...new Set(offered.map((a) => a.blocked).filter((b): b is string => !!b && !b.startsWith('Resolve') && !b.startsWith('Checking')))];
  return (
    <>
      <AdminHeader title={t.title} back={back}
        meta={<>{version && <TplStatusBadge s={version.status} />}{t.status === 'archived' && <Badge tone="neutral">Archived</Badge>}</>}
        description={[t.code, t.authorityName, t.certificationName, t.examName && `${t.examName}${t.examCode ? ` (${t.examCode})` : ''}`].filter(Boolean).join(' · ')}
        actions={offered.map(({ action, blocked }) => {
          const s = ACTIONS[action];
          return <Button key={action} variant={s.primary ? 'primary' : 'outline'} leftIcon={s.icon} disabled={!!blocked} title={blocked} onClick={() => setAsking(action)}>{s.label}</Button>;
        })} />

      <div className="mb-4 flex flex-col gap-3">
        {!!readiness?.governance.messages.length && (
          <Alert tone="warning" title="Three separate people are needed">
            <ul className="list-disc space-y-1 ps-4">{readiness.governance.messages.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="mt-1">The author, the verifier and the publisher must be different people. Nobody can bypass this, including a Super Admin.</p>
          </Alert>
        )}
        {notes.map((n) => <Alert key={n} tone="info" title={n} />)}
        {!!readiness?.blockers.length && (
          <Alert tone="warning" title={version?.status === 'verified' ? 'This version can’t be published yet' : version?.status === 'in_review' ? 'This version can’t be verified yet' : 'This version can’t be submitted yet'}>
            <ul className="list-disc space-y-1 ps-4">{readiness.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
          </Alert>
        )}
        {failed && <Alert tone="error" title="This version could not be loaded" action={<Button size="sm" variant="outline" onClick={() => void loadVersion()}>Try again</Button>}>{failed}</Alert>}
      </div>

      {viewer.permissions.includes('certification.template.assign') && (
        <div className="mb-5"><AssignmentPanel base={base} token={token} /></div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Tabs value={tab} onChange={setTab} tabs={[
            { value: 'structure', label: 'Structure', icon: 'layers' },
            { value: 'evidence', label: canDecide ? 'Evidence and review' : 'Evidence', icon: 'clipboard' },
            { value: 'history', label: 'History', icon: 'clock' },
          ]} />
          {!version ? !failed && <TableSkeleton cols={3} /> : (
            <>
              {/* Stays mounted, so that unsaved changes survive a look at another tab. */}
              <div className={cx(tab !== 'structure' && 'hidden')}>
                {editable
                  ? <StructureEditor key={`${version.id}:${version.revisionCounter}`} version={version} base={base} token={token} onSaved={() => { toast({ tone: 'success', title: 'Structure saved' }); refresh(); }} />
                  : <StructureView version={version} domains={version.domains} sections={version.sections} fields={Object.fromEntries(version.fieldRecords.map((f) => [f.fieldPath, f]))} />}
              </div>
              {tab === 'evidence' && <EvidencePanel key={version.id} version={version} base={base} token={token} canEdit={editable} canDecide={!!canDecide} onChanged={refresh} />}
              {tab === 'history' && <HistoryPanels key={`${version.id}:${version.status}`} base={base} version={version} previous={versions.find((v) => v.id === version.copiedFromVersionId)} name={name} />}
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Versions" pad={false}>
            <ul className="divide-y divide-line">{versions.map((v) => (
              <li key={v.id}>
                <button onClick={() => setChosen(v.id)} aria-current={v.id === versionId || undefined} className={cx('flex w-full items-center gap-3 px-5 py-3 text-start cursor-pointer', v.id === versionId && 'bg-surface-2', focusRing)}>
                  <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink">Version {v.versionNumber}{v.label && <span className="block truncate text-[12px] font-normal text-ink-3">{v.label}</span>}</span><TplStatusBadge s={v.status} />
                </button>
              </li>
            ))}</ul>
          </Panel>
          {version && (
            <Panel title={`Version ${version.versionNumber}`}>
              <DL cols={1} rows={([
                ['Status', TPL_LABEL[version.status]],
                ['Worked on by', version.contributors.map((c) => name(c.userId)).join(', ')],
                ['Submitted', when(version.submittedAt)],
                ['Verified', version.verifiedAt ? `${when(version.verifiedAt)} by ${name(version.verifiedByUserId)}` : '—'],
                ['Published', version.publishedAt ? `${when(version.publishedAt)} by ${name(version.publishedByUserId)}` : '—'],
                ['In effect', version.effectiveFrom ? `${version.effectiveFrom.slice(0, 10)} to ${version.effectiveTo?.slice(0, 10) ?? 'now'}` : '—'],
                ['What changed', version.changeSummary ?? '—'],
              ] as [string, ReactNode][])} />
            </Panel>
          )}
          {version && (version.status === 'published' || version.status === 'suspended') && viewer.permissions.includes('certification.template.verify') && (
            <Panel title="Review">
              <DL cols={1} rows={[
                ['Next review', version.nextReviewOn ? when(version.nextReviewOn) : 'Not set'],
                ['Last verified', version.lastVerifiedOn ? when(version.lastVerifiedOn) : '—'],
              ]} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setReviewAction('set-date')}>Set review date</Button>
                <Button size="sm" onClick={() => setReviewAction('complete')}>Record review</Button>
              </div>
            </Panel>
          )}
        </div>
      </div>

      {spec && asking && (
        <ConfirmDialog open onClose={() => setAsking(null)} title={spec.label} icon={spec.icon ?? 'alert'} tone={spec.destructive ? 'error' : spec.reason ? 'warning' : 'info'} confirmLabel={spec.label}
          destructive={spec.destructive} reason={spec.reason ? 'required' : undefined} body={spec.question}
          consequences={asking === 'retire' ? [...spec.consequences, retireImpact ? impactLine(retireImpact) : 'Checking what this affects…'] : spec.consequences}
          onConfirm={perform} />
      )}
      {reviewAction && version && (
        <ReviewDialog base={base} token={token} versionId={version.id} kind={reviewAction} onClose={() => setReviewAction(null)}
          onSaved={() => { toast({ tone: 'success', title: reviewAction === 'set-date' ? 'Review date set' : 'Review recorded' }); setReviewAction(null); refresh(); }} />
      )}
    </>
  );
}

type RetirementImpact = { versionStatus: string; affectedAcademies: number; existingExaminations: number; adaptedTemplates: number };
const impactLine = (i: RetirementImpact) => i.affectedAcademies === 0
  ? 'No Academy currently uses this version.'
  : `${i.affectedAcademies} ${i.affectedAcademies === 1 ? 'Academy uses' : 'Academies use'} this version: ${i.existingExaminations} existing examination${i.existingExaminations === 1 ? '' : 's'} and ${i.adaptedTemplates} adapted template${i.adaptedTemplates === 1 ? '' : 's'}. Their content is frozen and stays exactly as it is.`;

function ReviewDialog({ base, token, versionId, kind, onClose, onSaved }: { base: string; token: string; versionId: string; kind: 'set-date' | 'complete'; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState<Date | null>(null);
  const [changeRequired, setChangeRequired] = useState('no');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!date) { setError('Choose a next review date.'); return; }
    setBusy(true); setError(null);
    const nextReviewOn = date.toISOString();
    try {
      if (kind === 'set-date') await apiPut(`${base}/versions/${versionId}/review-date`, token, { nextReviewOn });
      else await apiPost(`${base}/versions/${versionId}/review`, token, { changeRequired: changeRequired === 'yes', nextReviewOn, notes: notes.trim() || undefined });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'The request failed.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} icon="clock" title={kind === 'set-date' ? 'Set the review date' : 'Record a review'}
      description={kind === 'set-date' ? 'When this version is next due for a check against the authority’s current requirements.' : 'The published version is never changed by recording a review. If something changed, start a new draft from the Versions panel afterward.'}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error" title="Not saved">{error}</Alert>}
        {kind === 'complete' && (
          <Field label="Does anything need to change?" htmlFor="rv-change" required>
            <RadioGroup name="rv-change" value={changeRequired} onChange={setChangeRequired} inline
              options={[{ value: 'no', label: 'No — it still matches the authority' }, { value: 'yes', label: 'Yes — a new draft is needed' }]} />
          </Field>
        )}
        <Field label="Next review date" htmlFor="rv-date" required><DatePicker id="rv-date" value={date} onChange={setDate} /></Field>
        {kind === 'complete' && <Field label="Notes" htmlFor="rv-notes" optional><Textarea id="rv-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
}

type Comparison = { changedFields: { field: string; from: unknown; to: unknown }[]; domainsAdded: string[]; domainsRemoved: string[]; domainsChanged: string[]; sectionsChanged: boolean };
type Entry = { id: string; action: string; actorName: string | null; createdAt: string; metadata: { reason?: string } | null };
const shown = (v: unknown) => (v == null || (Array.isArray(v) && !v.length) ? 'no value' : Array.isArray(v) ? v.join(', ') : String(v));
/** certification_template_version.request_changes.refused → "Request changes — refused" */
export const actionText = (action: string) => {
  const parts = action.split('.').slice(1);
  const refused = parts[parts.length - 1] === 'refused';
  const words = parts[0]?.replace(/_/g, ' ') ?? action;
  const subject = action.startsWith('certification_template_field') ? 'Field: ' : action.startsWith('certification_template_source') ? 'Source document: ' : action.startsWith('certification_template.') ? 'Template: ' : '';
  return `${subject}${subject ? words : words.charAt(0).toUpperCase() + words.slice(1)}${refused ? ' — refused' : ''}`;
};

function HistoryPanels({ base, version, previous, name }: { base: string; version: TemplateVersionDetail; previous?: { id: string; versionNumber: number }; name: (id: string | null) => string }) {
  const history = useApi<Entry[]>(`${base}/versions/${version.id}/history`);
  const diff = useApi<Comparison>(previous ? `${base}/compare?from=${previous.id}&to=${version.id}` : null);
  const changes = diff.data && [
    ...diff.data.changedFields.map((c) => `${fieldLabel(c.field)}: ${shown(c.from)} → ${shown(c.to)}`),
    ...diff.data.domainsAdded.map((d) => `Domain added: ${d}`), ...diff.data.domainsRemoved.map((d) => `Domain removed: ${d}`), ...diff.data.domainsChanged.map((d) => `Domain changed: ${d}`),
    ...(diff.data.sectionsChanged ? ['Sections changed'] : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <Panel title="Decisions" pad={false}>
        {version.reviews.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No decisions yet.</p> : (
          <ul className="divide-y divide-line">{version.reviews.map((r) => (
            <li key={r.id} className="px-5 py-3 text-[13px]"><span className="font-medium text-ink">{DECISION[r.decision] ?? r.decision}</span><span className="ms-2 text-ink-3">{name(r.actorUserId)} · {when(r.createdAt)}</span>{r.reason && <p className="mt-0.5 text-ink-2">{r.reason}</p>}</li>
          ))}</ul>
        )}
      </Panel>
      {previous && (
        <Panel title={`Changes from version ${previous.versionNumber}`}>
          {diff.error ? <p className="text-[13px] text-error">{diff.error.message}</p> : !changes ? <p className="text-[13px] text-ink-3">Loading…</p> : changes.length === 0 ? <p className="text-[13px] text-ink-3">No differences.</p> : <ul className="list-disc space-y-1 ps-4 text-[13px] text-ink-2">{changes.map((c) => <li key={c}>{c}</li>)}</ul>}
        </Panel>
      )}
      <Panel title="Audit log" pad={false}>
        {history.error ? <p className="px-5 py-4 text-[13px] text-error">{history.error.message}</p> : !history.data ? <p className="px-5 py-4 text-[13px] text-ink-3">Loading…</p> : (
          <ul className="divide-y divide-line">{history.data.map((h) => (
            <li key={h.id} className="flex flex-wrap gap-x-3 px-5 py-2.5 text-[13px]"><span className="min-w-0 flex-1 text-ink">{actionText(h.action)}</span><span className="text-ink-3">{h.actorName ?? 'Unknown account'} · {when(h.createdAt)}</span></li>
          ))}</ul>
        )}
      </Panel>
    </div>
  );
}
