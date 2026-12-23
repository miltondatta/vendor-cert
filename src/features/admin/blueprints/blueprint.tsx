/* Certification Blueprints — blueprint version review workspace.
   Parameters, domains, rules, evidence review, version comparison and change history, with field-level verification,
   admin correction, conflict resolution, source review and the Draft → … → Published workflow. */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, RadioGroup, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, IdText, Panel, TabStrip } from '@/features/admin/core/kit';
import { Timeline, type TimelineItem } from '@/features/admin/operations/kit';
import { providerById } from '@/data/domain/certifications';
import type { BlueprintField, BlueprintStatus, BlueprintVersion, CertificationBlueprint, ChangeKind, FieldState, SourceEvidence } from '@/types/certifications';
import {
  LIST_PATHS, NUMERIC_PATHS, STATE_LABEL, VERIFICATION_LABEL, citedEvidenceIds, compareVersions, correctField,
  createVersion, fieldRefs, findQuestionContent, nextId, publish, recordChange, rejectField, resolveConflict, reviewProgress, transition, verifyBlockers,
  verifyField, versionIssues, formatValue, attachEvidence, type FieldRef,
} from '@/services/blueprints';
import { EV_LABEL, EV_TONE, FieldValue, ProtoNote, ProvenanceChips, ProvenanceLegend, STATUS_ICON, StatusBadge, WORKFLOW, findVersion, useBp, useBpNav } from './kit';
import { ReviewBar } from './catalogue';

type Tab = 'parameters' | 'domains' | 'rules' | 'evidence' | 'compare' | 'history';
const EDITABLE: BlueprintStatus[] = ['Draft', 'AI Research Completed', 'Needs Review'];

/* ================= workflow stepper ================= */
function WorkflowSteps({ status }: { status: BlueprintStatus }) {
  const idx = WORKFLOW.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-[12px]" aria-label="Verification workflow">
      {WORKFLOW.map((s, i) => {
        const done = idx > i || status === 'Superseded', cur = idx === i;
        return (
          <li key={s} className="flex items-center gap-1.5">
            <span aria-current={cur ? 'step' : undefined} className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium', cur ? 'border-brand-dark bg-brand-dark text-white' : done ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-line bg-surface text-ink-3')}>
              <Icon name={done ? 'check' : STATUS_ICON[s]} size={12} />{s}
            </span>
            {i < WORKFLOW.length - 1 && <Icon name="chevron-right" size={13} className="text-ink-3 rtl:-scale-x-100" />}
          </li>
        );
      })}
      {(status === 'Rejected' || status === 'Superseded') && <li className="ms-2"><StatusBadge s={status} /></li>}
    </ol>
  );
}

/* ================= page ================= */
export function VersionPage() {
  const { blueprints, certs, evidence, applyVersion, applyBlueprint, who } = useBp();
  const { goBp, rid, rtab } = useBpNav();
  const found = findVersion(blueprints, rid);
  const [tab, setTab] = useState<Tab>((rtab as Tab) ?? 'parameters');
  const [dialog, setDialog] = useState<null | 'approve' | 'verify' | 'publish' | 'reject' | 'draft' | 'reopen' | 'new'>(null);
  if (!found) return <><AdminHeader title="Blueprint version not found" back={{ label: 'Catalogue', onClick: () => goBp('bp-catalog') }} /><EmptyState icon="layers" title="This blueprint version does not exist" /></>;
  const { bp, v } = found;
  const cert = certs.find((c) => c.id === bp.certificationId);
  const editable = EDITABLE.includes(v.status);
  const blockers = verifyBlockers(v, evidence);
  const p = reviewProgress(v);
  const issues = versionIssues(v, evidence);
  const qc = findQuestionContent(v);
  const move = (to: BlueprintStatus, note?: string, ok?: string) => applyVersion(v.id, (x) => transition(x, to, who(), evidence, note), ok);

  const actions: ReactNode[] = [];
  if (v.status === 'Draft') actions.push(<Button key="s" leftIcon="eye" onClick={() => move('Needs Review', undefined, 'Sent for review')}>Submit for review</Button>);
  if (v.status === 'AI Research Completed') actions.push(<Button key="r" variant="outline" leftIcon="x-circle" onClick={() => setDialog('reject')}>Reject</Button>, <Button key="a" leftIcon="eye" onClick={() => setDialog('approve')}>Approve for review</Button>);
  if (v.status === 'Needs Review') actions.push(<Button key="d" variant="ghost" onClick={() => setDialog('draft')}>Return to draft</Button>, <Button key="r" variant="outline" leftIcon="x-circle" onClick={() => setDialog('reject')}>Reject</Button>, <Button key="v" leftIcon="badge-check" disabled={blockers.length > 0} title={blockers[0]} onClick={() => setDialog('verify')}>Mark verified</Button>);
  if (v.status === 'Verified') actions.push(<Button key="o" variant="ghost" onClick={() => setDialog('reopen')}>Reopen review</Button>, <Button key="r" variant="outline" leftIcon="x-circle" onClick={() => setDialog('reject')}>Reject</Button>, <Button key="p" leftIcon="globe" onClick={() => setDialog('publish')}>Publish to Academies</Button>);
  if (v.status === 'Rejected') actions.push(<Button key="d" variant="outline" onClick={() => move('Draft', undefined, 'Returned to draft')}>Return to draft</Button>);
  actions.push(<Button key="n" variant="outline" leftIcon="copy" onClick={() => setDialog('new')}>New version</Button>);

  return (
    <>
      <AdminHeader title={v.label} back={{ label: cert?.name ?? 'Certification', onClick: () => goBp('bp-catalog', 'cert', { id: bp.certificationId }) }}
        meta={<><StatusBadge s={v.status} /><IdText>{v.id}</IdText></>}
        description={<>{cert?.name} · {providerById(cert?.providerId ?? '')?.name} · official examination structure, parameters, domains and rules. <b>No exam questions are stored in a blueprint.</b></>}
        actions={actions} />
      <Panel className="mb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <WorkflowSteps status={v.status} />
          <div className="flex items-center gap-4"><ReviewBar v={v} />{v.status === 'Published' ? <Badge tone="success" dot>Selectable by Academies</Badge> : <Badge tone="neutral" dot>Not selectable by Academies</Badge>}</div>
        </div>
        {v.status === 'Rejected' && v.verification.rejectedReason && <div className="mt-3"><Alert tone="error" title="Rejected">{v.verification.rejectedReason}</Alert></div>}
        {v.status === 'Superseded' && <div className="mt-3"><Alert tone="info" title="Historical version">Kept for comparison. It cannot be edited or selected by Academies; create a new version to change it.</Alert></div>}
        {v.status === 'Needs Review' && blockers.length > 0 && (
          <div className="mt-3 rounded-control border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            <p className="font-semibold">Before this version can be marked verified</p>
            <ul className="mt-1 list-disc space-y-0.5 ps-5">{blockers.slice(0, 6).map((b) => <li key={b}>{b}</li>)}</ul>
          </div>
        )}
        {qc.length > 0 && <div className="mt-3"><Alert tone="error" title="Question content found">This version contains question-like content ({qc.join(', ')}). Blueprints must never hold exam questions.</Alert></div>}
      </Panel>
      <div className="mb-4"><ProvenanceLegend /></div>
      <TabStrip label="Blueprint sections" value={tab} onChange={setTab} tabs={[
        { value: 'parameters', label: 'Identity & parameters', icon: 'sliders' },
        { value: 'domains', label: 'Domains', icon: 'layers', count: v.domains.length },
        { value: 'rules', label: 'Exam rules', icon: 'scale' },
        { value: 'evidence', label: 'Evidence review', icon: 'file', count: citedEvidenceIds(v).length },
        { value: 'compare', label: 'Version comparison', icon: 'copy' },
        { value: 'history', label: 'Change history', icon: 'clock', count: v.history.length },
      ]} />
      <div className="mt-4">
        {tab === 'parameters' && <>
          <FieldTable v={v} editable={editable} title="Examination identity" refs={fieldRefs(v).filter((r) => r.group === 'identity')} />
          <FieldTable v={v} editable={editable} title="Examination parameters" refs={fieldRefs(v).filter((r) => r.group === 'parameters')} className="mt-5" />
        </>}
        {tab === 'domains' && <DomainsTab v={v} editable={editable} />}
        {tab === 'rules' && <FieldTable v={v} editable={editable} title="Examination rules" refs={fieldRefs(v).filter((r) => r.group === 'rules')} />}
        {tab === 'evidence' && <EvidenceTab v={v} />}
        {tab === 'compare' && <CompareTab bp={bp} v={v} />}
        {tab === 'history' && <HistoryTab v={v} />}
      </div>
      {issues.some((i) => i.severity === 'error') && <div className="mt-5"><Alert tone="error" title="Validation errors">{issues.filter((i) => i.severity === 'error').map((i) => i.message).join(' ')}</Alert></div>}
      <p className="mt-3 text-[12px] text-ink-3">{p.total} reviewable fields · {p.humanVerified} human-verified · {p.needsVerification} need verification · {p.conflicts} conflicts. Platform-derived values are recalculated and not counted.</p>
      <ProtoNote />

      <ConfirmDialog open={dialog === 'approve'} onClose={() => setDialog(null)} onConfirm={(r) => { if (move('Needs Review', r || undefined, 'Approved for human review')) setDialog(null); }} title="Approve research draft for review" icon="eye" tone="brand" confirmLabel="Approve for review" reason="optional"
        body="The AI research draft moves to Needs Review. Approval does not verify any value." consequences={['Every field stays unverified until an admin verifies it.', 'The version is still not selectable by Academies.']} />
      <ConfirmDialog open={dialog === 'verify'} onClose={() => setDialog(null)} onConfirm={(r) => { if (move('Verified', r || undefined, 'Blueprint verified')) setDialog(null); }} title="Mark blueprint verified" icon="badge-check" tone="success" confirmLabel="Mark verified" reason="optional"
        body={`All ${p.total} reviewable fields are human-verified, conflicts are resolved and the cited sources are reviewed.`} consequences={['The version can now be published.', 'Field values are locked; later changes need a new version.']} />
      <ConfirmDialog open={dialog === 'publish'} onClose={() => setDialog(null)} onConfirm={() => { if (applyBlueprint(bp.id, (b) => publish(b, v.id, who(), evidence), 'Blueprint published')) setDialog(null); }} title="Publish to Academies" icon="globe" tone="success" confirmLabel="Publish"
        body={`${v.label} becomes the blueprint Academies can select for ${cert?.name}.`} consequences={[bp.publishedVersionId ? 'The currently published version becomes Superseded and stays available for comparison.' : 'This is the first published version of this blueprint.', 'Academies still write and own all questions; the blueprint only describes the official exam structure.']} />
      <ConfirmDialog open={dialog === 'reject'} onClose={() => setDialog(null)} onConfirm={(r) => { if (move('Rejected', r, 'Blueprint rejected')) setDialog(null); }} title="Reject blueprint version" icon="x-circle" tone="error" destructive confirmLabel="Reject" reason="required"
        body="The version is rejected and kept in history. It can be returned to draft later." consequences={['It cannot be published while rejected.']} />
      <ConfirmDialog open={dialog === 'draft'} onClose={() => setDialog(null)} onConfirm={(r) => { if (move('Draft', r || undefined, 'Returned to draft')) setDialog(null); }} title="Return to draft" icon="edit" tone="warning" confirmLabel="Return to draft" reason="optional"
        body="The version leaves the review queue." consequences={['Field verifications already recorded are kept.']} />
      <ConfirmDialog open={dialog === 'reopen'} onClose={() => setDialog(null)} onConfirm={(r) => { if (move('Needs Review', r || undefined, 'Review reopened')) setDialog(null); }} title="Reopen review" icon="eye" tone="warning" confirmLabel="Reopen" reason="required"
        body="The verified version goes back to Needs Review." consequences={['It must be verified again before publishing.']} />
      <NewVersionDialog open={dialog === 'new'} onClose={() => setDialog(null)} bp={bp} from={v} onCreated={(id) => { setDialog(null); goBp('bp-catalog', 'version', { id }); }} />
    </>
  );
}

/* ================= field table ================= */
function FieldTable({ v, refs, title, editable, className }: { v: BlueprintVersion; refs: FieldRef[]; title: string; editable: boolean; className?: string }) {
  return (
    <Panel title={title} pad={false} className={className}>
      <ul className="divide-y divide-line">{refs.map((r) => <FieldRow key={r.path} v={v} r={r} editable={editable} />)}</ul>
    </Panel>
  );
}

const unitOf = (path: string) => (path.endsWith('.weight') ? '%' : path === 'parameters.durationMinutes' ? ' min' : '');

function FieldRow({ v, r, editable, compact }: { v: BlueprintVersion; r: FieldRef; editable: boolean; compact?: boolean }) {
  const { applyVersion, who, evidence } = useBp();
  const [dlg, setDlg] = useState<null | 'correct' | 'reject' | 'conflict' | 'evidence' | 'sources'>(null);
  const f = r.field;
  const derived = f.origin === 'derived';
  const canVerify = editable && !derived && f.verification !== 'human-verified' && f.verification !== 'conflict' && f.state !== 'needs-verification';
  const cites = evidence.filter((e) => f.evidenceIds.includes(e.id));
  return (
    <li className={cx('grid grid-cols-1 gap-2 px-5 py-3 md:grid-cols-[220px_minmax(0,1fr)_auto] md:items-start', compact && 'px-0 md:grid-cols-[180px_minmax(0,1fr)_auto]')}>
      <div className="text-[13px] font-medium text-ink-2">{r.label}{NUMERIC_PATHS.has(r.path) && <span className="block text-[11px] font-normal text-ink-3">Number · may be empty</span>}</div>
      <div className="min-w-0">
        <FieldValue field={f} unit={unitOf(r.path)} />
        {f.note && <p className="mt-1 text-[12px] text-ink-3">{f.note}</p>}
        {f.conflict && !f.conflict.resolvedAt && <p className="mt-1 flex items-start gap-1 text-[12px] text-red-800"><Icon name="flag" size={12} className="mt-0.5 shrink-0" />{f.conflict.note}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <ProvenanceChips field={f} />
          {cites.length > 0 && <button onClick={() => setDlg('sources')} className={cx('text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{cites.length} source statement{cites.length > 1 ? 's' : ''}</button>}
          {f.verification === 'human-verified' && f.verifiedBy && <span className="text-[11px] text-ink-3">by {f.verifiedBy} · {f.verifiedAt?.slice(0, 10)}</span>}
        </div>
      </div>
      <div className="flex items-center gap-1.5 md:justify-end">
        {editable && !derived && f.verification === 'conflict' && <Button size="sm" variant="secondary" leftIcon="flag" onClick={() => setDlg('conflict')}>Resolve conflict</Button>}
        {canVerify && <Button size="sm" variant="outline" leftIcon="badge-check" onClick={() => applyVersion(v.id, (x) => verifyField(x, r.path, who()), `${r.label} verified`)}>Verify</Button>}
        {editable && !derived && (
          <Menu items={[
            { label: 'Correct value or state…', icon: 'edit', onSelect: () => setDlg('correct') },
            { label: 'Attach evidence…', icon: 'link', onSelect: () => setDlg('evidence') },
            ...(f.conflict && !f.conflict.resolvedAt ? [{ label: 'Resolve conflict…', icon: 'flag' as IconName, onSelect: () => setDlg('conflict') }] : []),
            { label: 'Reject value…', icon: 'x-circle', danger: true, onSelect: () => setDlg('reject') },
          ]} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`More actions for ${r.label}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more-v" size={16} /></button>} />
        )}
      </div>
      {dlg === 'correct' && <CorrectDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'evidence' && <AttachEvidenceDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'conflict' && <ConflictDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'sources' && <SourcesDialog title={r.label} items={cites} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={dlg === 'reject'} onClose={() => setDlg(null)} onConfirm={(reason) => { if (applyVersion(v.id, (x) => rejectField(x, r.path, who(), reason), `${r.label} rejected`)) setDlg(null); }}
        title={`Reject “${r.label}”`} icon="x-circle" tone="error" destructive confirmLabel="Reject value" reason="required" body="The value stays visible but is marked rejected. Correct it with evidence to continue."
        consequences={['The blueprint cannot be verified while a field is rejected.']} />
    </li>
  );
}

/* ================= dialogs ================= */
function SourcesDialog({ title, items, onClose }: { title: string; items: SourceEvidence[]; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={`Evidence · ${title}`} icon="file" size="lg" footer={<Button onClick={onClose}>Close</Button>}>
      <ul className="space-y-3">{items.map((e) => <EvidenceCard key={e.id} e={e} />)}</ul>
    </Modal>
  );
}

function EvidenceCard({ e, actions }: { e: SourceEvidence; actions?: ReactNode }) {
  return (
    <li className="rounded-control border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-dark hover:underline">{e.title}<Icon name="external" size={12} /></a>
          <p className="text-[12px] text-ink-3">{e.organization} · {e.sourceType} · <b className="font-medium text-ink-2">{e.reference}</b>{e.documentRevision ? ` · ${e.documentRevision}` : ''}</p>
        </div>
        <span className="flex items-center gap-1.5"><Badge tone={EV_TONE[e.verification]}>{EV_LABEL[e.verification]}</Badge><IdText>{e.id}</IdText></span>
      </div>
      <blockquote className="mt-2 border-s-2 border-sky-300 bg-sky-50/60 px-3 py-2 text-[13px] text-ink-2">{e.statement}</blockquote>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-3">
        <span>Extracted {e.extractedAt} · {e.retrievedBy === 'admin' ? 'Added by admin' : 'AI Blueprint Discovery'}{e.reviewedBy ? ` · reviewed by ${e.reviewedBy}` : ''}</span>
        {actions}
      </div>
    </li>
  );
}

const STATES: FieldState[] = ['known', 'unknown', 'not-disclosed', 'not-applicable', 'needs-verification'];
const STATE_HINT: Record<FieldState, string> = {
  known: 'Stated by an official source. Evidence required.', unknown: 'Not found in any reviewed official source.', 'not-disclosed': 'The provider states it does not publish this.',
  'not-applicable': 'Does not apply to this exam.', 'needs-verification': 'Still open; keeps the blueprint from being verified.',
};

function CorrectDialog({ v, r, onClose }: { v: BlueprintVersion; r: FieldRef; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const certId = useCertId(v);
  const f = r.field;
  const [state, setState] = useState<FieldState>(f.state);
  const [val, setVal] = useState(formatValue(f.value));
  const [ev, setEv] = useState<string[]>(f.evidenceIds);
  const [note, setNote] = useState(f.note ?? '');
  const numeric = NUMERIC_PATHS.has(r.path) || r.path.endsWith('.weight');
  const list = LIST_PATHS.has(r.path);
  const parsed = (): unknown => (val.trim() === '' ? null : numeric ? Number(val) : list ? val.split(',').map((s) => s.trim()).filter(Boolean) : val.trim());
  const numBad = numeric && val.trim() !== '' && !Number.isFinite(Number(val));
  const save = () => {
    if (numBad) return;
    if (applyVersion(v.id, (x) => correctField(x, r.path, { state, value: state === 'known' || state === 'needs-verification' ? parsed() : null, evidenceIds: ev, note: note.trim() || undefined }, who()), `${r.label} corrected`)) onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Correct “${r.label}”`} icon="edit" size="lg" description="Record the official value, or a distinct state when the provider does not state it. Unsupported values are not accepted: a known value needs evidence."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={numBad || (state === 'known' && ev.length === 0)}>Save correction</Button></>}>
      <div className="space-y-4">
        <Field label="State" required>
          <RadioGroup name="state" value={state} onChange={(s) => setState(s as FieldState)} options={STATES.map((s) => ({ value: s, label: STATE_LABEL[s], hint: STATE_HINT[s] }))} />
        </Field>
        {(state === 'known' || state === 'needs-verification') && (
          <Field label={state === 'known' ? 'Official value' : 'Proposed value (optional)'} htmlFor="cv" hint={list ? 'Separate items with commas.' : numeric ? 'Number. Leave empty if not stated.' : undefined} error={numBad ? 'Enter a number.' : undefined} required={state === 'known'}>
            {numeric || list || String(val).length < 60 ? <TextInput id="cv" value={val} onChange={(e) => setVal(e.target.value)} inputMode={numeric ? 'decimal' : undefined} invalid={numBad} /> : <Textarea id="cv" rows={3} value={val} onChange={(e) => setVal(e.target.value)} />}
          </Field>
        )}
        <EvidencePicker certificationId={certId} value={ev} onChange={setEv} required={state === 'known'} />
        <Field label="Note" htmlFor="cn" optional hint="Saved to the change history."><Textarea id="cn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
/** Certification of a version (evidence is scoped per certification). */
function useCertId(v: BlueprintVersion) {
  const { blueprints } = useBp();
  return blueprints.find((b) => b.id === v.blueprintId)?.certificationId ?? '';
}

function EvidencePicker({ certificationId, value, onChange, required }: { certificationId: string; value: string[]; onChange: (ids: string[]) => void; required?: boolean }) {
  const { evidence, setEvidence, who } = useBp();
  const pool = evidence.filter((e) => e.certificationId === certificationId && e.verification !== 'rejected');
  const [adding, setAdding] = useState(false);
  const [d, setD] = useState({ title: '', url: '', organization: '', reference: '', statement: '' });
  const urlOk = /^https:\/\/[^\s]+\.[^\s]+/.test(d.url);
  const ok = d.title.trim() && urlOk && d.organization.trim() && d.reference.trim() && d.statement.trim();
  const add = () => {
    if (!ok) return;
    const w = who();
    const e: SourceEvidence = { id: nextId('EV-ADM'), sourceId: nextId('SRC-ADM'), certificationId, title: d.title.trim(), url: d.url.trim(), organization: d.organization.trim(), sourceType: 'Official web page', reference: d.reference.trim(), statement: d.statement.trim(), extractedAt: w.at.slice(0, 10), verification: 'human-verified', retrievedBy: 'admin', reviewedBy: w.actor, reviewedAt: w.at };
    setEvidence((xs) => [...xs, e]);
    onChange([...value, e.id]);
    setAdding(false);
    setD({ title: '', url: '', organization: '', reference: '', statement: '' });
  };
  return (
    <Field label="Supporting evidence" required={required} hint="Statements from official provider sources.">
      <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-control border border-line p-2">
        {pool.length === 0 && <p className="px-1 py-2 text-[13px] text-ink-3">No evidence recorded for this certification yet.</p>}
        {pool.map((e) => (
          <Checkbox key={e.id} checked={value.includes(e.id)} onChange={(c) => onChange(c ? [...value, e.id] : value.filter((x) => x !== e.id))}
            label={<span className="text-[13px]"><b className="font-medium">{e.reference}</b> · {e.title}</span>} description={e.statement} />
        ))}
      </div>
      {!adding ? <Button className="mt-2" size="sm" variant="ghost" leftIcon="plus" onClick={() => setAdding(true)}>Add official source statement</Button> : (
        <div className="mt-2 grid grid-cols-1 gap-2 rounded-control border border-line bg-surface-2 p-3 sm:grid-cols-2">
          <TextInput aria-label="Source title" placeholder="Source title" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
          <TextInput aria-label="Official source URL" placeholder="https://… official URL" value={d.url} invalid={!!d.url && !urlOk} onChange={(e) => setD({ ...d, url: e.target.value })} />
          <TextInput aria-label="Source organization" placeholder="Organization" value={d.organization} onChange={(e) => setD({ ...d, organization: e.target.value })} />
          <TextInput aria-label="Page or section reference" placeholder="Page or section" value={d.reference} onChange={(e) => setD({ ...d, reference: e.target.value })} />
          <Textarea aria-label="Extracted statement" placeholder="Statement from the source" rows={2} className="sm:col-span-2" value={d.statement} onChange={(e) => setD({ ...d, statement: e.target.value })} />
          <div className="flex gap-2 sm:col-span-2"><Button size="sm" onClick={add} disabled={!ok}>Add evidence</Button><Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
        </div>
      )}
    </Field>
  );
}

function AttachEvidenceDialog({ v, r, onClose }: { v: BlueprintVersion; r: FieldRef; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const certId = useCertId(v);
  const [ids, setIds] = useState<string[]>(r.field.evidenceIds);
  const added = ids.filter((x) => !r.field.evidenceIds.includes(x));
  return (
    <Modal open onClose={onClose} title={`Attach evidence · ${r.label}`} icon="link" size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!added.length} onClick={() => { if (applyVersion(v.id, (x) => added.reduce((acc, id) => attachEvidence(acc, r.path, id, who()), x), 'Evidence attached')) onClose(); }}>Attach {added.length || ''}</Button></>}>
      <EvidencePicker certificationId={certId} value={ids} onChange={setIds} />
    </Modal>
  );
}

function ConflictDialog({ v, r, onClose }: { v: BlueprintVersion; r: FieldRef; onClose: () => void }) {
  const { applyVersion, who, evidence } = useBp();
  const c = r.field.conflict;
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  if (!c) return null;
  const ok = pick !== '' && note.trim().length >= 10;
  return (
    <Modal open onClose={onClose} title={`Resolve conflict · ${r.label}`} icon="flag" tone="error" size="lg" description={c.note}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => { if (applyVersion(v.id, (x) => resolveConflict(x, r.path, Number(pick), who(), note.trim()), 'Conflict resolved')) onClose(); }}>Use selected value</Button></>}>
      <div className="space-y-3">
        {c.candidates.map((cand, i) => {
          const e = evidence.find((x) => x.id === cand.evidenceId);
          return (
            <label key={i} className={cx('block cursor-pointer rounded-control border p-3', pick === String(i) ? 'border-brand-dark ring-2 ring-brand-accent/30' : 'border-line')}>
              <span className="flex items-start gap-2"><input type="radio" name="cand" className="mt-1" checked={pick === String(i)} onChange={() => setPick(String(i))} />
                <span className="min-w-0"><span className="block text-[14px] font-medium">{cand.state === 'known' ? formatValue(cand.value) : STATE_LABEL[cand.state]}</span>
                  {e && <span className="mt-1 block text-[12px] text-ink-3">{e.title} · {e.reference}{e.documentRevision ? ` · ${e.documentRevision}` : ''}<span className="mt-1 block italic text-ink-2">{e.statement}</span></span>}</span></span>
            </label>
          );
        })}
        <Field label="Reason for the decision" htmlFor="cfn" required hint="At least 10 characters. Saved to the change history."><Textarea id="cfn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-[12px] text-ink-3">If neither source is right, use “Correct value or state…” instead and attach the correct evidence.</p>
      </div>
    </Modal>
  );
}

function NewVersionDialog({ open, onClose, bp, from, onCreated }: { open: boolean; onClose: () => void; bp: CertificationBlueprint; from: BlueprintVersion; onCreated: (id: string) => void }) {
  const { applyBlueprint, who } = useBp();
  const [label, setLabel] = useState('');
  const [num, setNum] = useState('');
  const ok = label.trim().length >= 3 && num.trim().length >= 1;
  return (
    <Modal open={open} onClose={onClose} title="Create new blueprint version" icon="copy" description={`Starts a Draft from “${from.label}”. Values and evidence are copied; every human verification is reset.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => { let id = ''; if (applyBlueprint(bp.id, (b) => { const res = createVersion(b, from.id, label.trim(), num.trim(), who()); id = res.version.id; return res.bp; }, 'Draft version created')) onCreated(id); }}>Create draft</Button></>}>
      <div className="space-y-3">
        <Field label="Version label" htmlFor="nvl" required hint="For example: 2027 · exam update"><TextInput id="nvl" value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
        <Field label="Version number" htmlFor="nvn" required><TextInput id="nvn" value={num} onChange={(e) => setNum(e.target.value)} placeholder="e.g. 2027.1" /></Field>
      </div>
    </Modal>
  );
}

/* ================= domains ================= */
function DomainsTab({ v, editable }: { v: BlueprintVersion; editable: boolean }) {
  const [open, setOpen] = useState<string | null>(v.domains[0]?.id ?? null);
  const refs = fieldRefs(v);
  const known = v.domains.filter((d) => d.weight.state === 'known');
  const total = known.reduce((n, d) => n + Number(d.weight.value ?? 0), 0);
  if (!v.domains.length) return <Panel><EmptyState icon="layers" title="No domains extracted" body="No official source has been reviewed for this version. Domains are added only with source evidence." /></Panel>;
  return (
    <div className="space-y-4">
      <Panel title="Domain weights" actions={<Badge tone={known.length === v.domains.length && Math.abs(total - 100) < 0.01 ? 'success' : 'warning'}>Total {total}%{known.length < v.domains.length ? ` · ${v.domains.length - known.length} unknown` : ''}</Badge>}>
        <div className="flex h-7 w-full overflow-hidden rounded-control border border-line" role="img" aria-label={`Domain weights: ${v.domains.map((d) => `${d.name} ${d.weight.value ?? 'unknown'}%`).join(', ')}`}>
          {v.domains.map((d, i) => <span key={d.id} title={`${d.name} ${d.weight.value ?? '?'}%`} className={cx('flex items-center justify-center overflow-hidden text-[11px] font-semibold text-white', ['bg-brand-dark', 'bg-sky-600', 'bg-emerald-600', 'bg-violet-600', 'bg-amber-600', 'bg-slate-600'][i % 6])} style={{ width: `${Number(d.weight.value ?? 0)}%` }}>{d.weight.value ?? ''}%</span>)}
        </div>
        <p className="mt-2 text-[12px] text-ink-3">Recommended mock question counts are a platform calculation from the official weights, not provider figures. Topics come from the official outline; no questions are stored.</p>
      </Panel>
      {v.domains.map((d) => (
        <Panel key={d.id} pad={false}>
          <button onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
            <span className="flex h-9 w-12 items-center justify-center rounded-control bg-brand-50 font-mono text-[12px] font-semibold text-brand-dark">{d.code}</span>
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{d.name}</span><span className="block text-[12px] text-ink-3">{d.topics.length} official topics · recommended mock {d.recommendedMockQuestionCount.value ?? '—'} questions</span></span>
            <FieldValue field={d.weight as BlueprintField<unknown>} unit="%" /><ProvenanceChips field={d.weight as BlueprintField<unknown>} compact />
            <Icon name={open === d.id ? 'chevron-up' : 'chevron-down'} size={16} className="text-ink-3" />
          </button>
          {open === d.id && (
            <div className="border-t border-line px-5 pb-4">
              <ul className="divide-y divide-line">{refs.filter((r) => r.domainId === d.id).map((r) => <FieldRow key={r.path} v={v} r={{ ...r, label: r.label.split(' · ')[1] ?? r.label }} editable={editable} compact />)}</ul>
              <h3 className="mt-3 text-[13px] font-semibold">Official topics / tasks</h3>
              <ol className="mt-2 grid grid-cols-1 gap-1.5 md:grid-cols-2">{d.topics.map((t) => <li key={t.id} className="flex gap-2 rounded-control bg-surface-2 px-3 py-2 text-[13px]"><span className="font-mono text-[12px] text-ink-3">{t.code}</span><span>{t.title}</span></li>)}</ol>
              <p className="mt-2 text-[12px] text-ink-3">Topic list evidence: {d.topicsEvidenceIds.join(', ') || 'none'}</p>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}

/* ================= evidence review ================= */
function EvidenceTab({ v }: { v: BlueprintVersion }) {
  const { evidence, setEvidence, applyVersion, who } = useBp();
  const ids = citedEvidenceIds(v);
  const items = evidence.filter((e) => ids.includes(e.id));
  const groups = [...new Set(items.map((e) => e.sourceId))].map((sid) => items.filter((e) => e.sourceId === sid));
  const citing = (id: string) => fieldRefs(v).filter((r) => r.field.evidenceIds.includes(id)).map((r) => r.label);
  const review = (list: SourceEvidence[], status: 'human-verified' | 'rejected') => {
    const w = who();
    const set = new Set(list.map((e) => e.id));
    setEvidence((xs) => xs.map((e) => (set.has(e.id) ? { ...e, verification: status, reviewedBy: w.actor, reviewedAt: w.at } : e)));
    applyVersion(v.id, (x) => recordChange(x, w, 'source-reviewed', { to: status === 'human-verified' ? 'Reviewed' : 'Rejected', note: `${list.length} statement${list.length > 1 ? 's' : ''}: ${list.map((e) => e.id).join(', ')}` }), status === 'human-verified' ? `${list.length} statement${list.length > 1 ? 's' : ''} confirmed` : 'Statement rejected');
  };
  if (!items.length) return <Panel><EmptyState icon="file" title="No evidence cited" body="This version has no source evidence. Known values cannot be accepted without it." /></Panel>;
  return (
    <div className="space-y-4">
      <Alert tone="info" title="Source review">Open each official source and confirm that the extracted statement matches it. A rejected statement no longer supports any field.</Alert>
      {groups.map((g) => {
        const e0 = g[0];
        const pending = g.filter((e) => e.verification !== 'human-verified' && e.verification !== 'rejected');
        return (
          <Panel key={e0.sourceId} pad={false} title={<span className="flex flex-wrap items-center gap-2"><Icon name="file" size={16} />{e0.title}</span>}
            actions={pending.length > 0 && <Button size="sm" variant="outline" leftIcon="badge-check" onClick={() => review(pending, 'human-verified')}>Confirm all {pending.length}</Button>}>
            <div className="border-b border-line px-5 py-2 text-[12px] text-ink-3"><a href={e0.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-dark hover:underline">{e0.url}<Icon name="external" size={12} /></a> · {e0.organization} · {e0.sourceType}{e0.documentRevision ? ` · ${e0.documentRevision}` : ''}</div>
            <ul className="space-y-3 p-4">{g.map((e) => (
              <EvidenceCard key={e.id} e={e} actions={<span className="flex flex-wrap items-center gap-2">
                <span className="text-ink-3">Supports: {citing(e.id).join('; ') || 'domain topics / structure'}</span>
                {e.verification !== 'human-verified' && <Button size="sm" variant="outline" leftIcon="check" onClick={() => review([e], 'human-verified')}>Confirm</Button>}
                {e.verification !== 'rejected' && <Button size="sm" variant="ghost" leftIcon="x" onClick={() => review([e], 'rejected')}>Reject</Button>}
              </span>} />
            ))}</ul>
          </Panel>
        );
      })}
    </div>
  );
}

/* ================= version comparison ================= */
function CompareTab({ bp, v }: { bp: CertificationBlueprint; v: BlueprintVersion }) {
  const others = bp.versions.filter((x) => x.id !== v.id);
  const [other, setOther] = useState(v.supersedesVersionId && others.some((o) => o.id === v.supersedesVersionId) ? v.supersedesVersionId : others[0]?.id ?? '');
  const [onlyChanges, setOnlyChanges] = useState(true);
  const b = bp.versions.find((x) => x.id === other);
  const rows = useMemo(() => (b ? compareVersions(b, v) : []), [b, v]);
  if (!others.length) return <Panel><EmptyState icon="copy" title="Only one version" body="Create a new version to compare blueprint changes over time." /></Panel>;
  const shown = onlyChanges ? rows.filter((r) => r.changed) : rows;
  return (
    <Panel pad={false} title="Historical version comparison" actions={<div className="flex flex-wrap items-center gap-3"><div className="w-72"><Select options={others.map((o) => ({ value: o.id, label: `${o.label} (${o.status})` }))} value={other} onChange={setOther} /></div><Checkbox checked={onlyChanges} onChange={setOnlyChanges} label="Only changes" /></div>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-4 py-2.5 text-start font-medium">Area</th><th className="px-4 py-2.5 text-start font-medium">Field</th><th className="px-4 py-2.5 text-start font-medium">{b?.label}</th><th className="px-4 py-2.5 text-start font-medium">{v.label}</th></tr></thead>
          <tbody className="divide-y divide-line">{shown.map((r) => (
            <tr key={r.area + r.label} className={r.changed ? 'bg-amber-50/50' : ''}>
              <td className="px-4 py-2.5 text-ink-3">{r.area}</td><td className="px-4 py-2.5 font-medium">{r.label}</td>
              <td className="px-4 py-2.5 text-ink-2">{r.a}</td><td className="px-4 py-2.5">{r.changed && <Icon name="arrow-right" size={12} className="me-1 inline text-amber-700" />}{r.b}</td>
            </tr>
          ))}</tbody>
        </table>
        {shown.length === 0 && <p className="px-5 py-4 text-[13px] text-ink-3">No differences.</p>}
      </div>
    </Panel>
  );
}

/* ================= history ================= */
const KIND: Record<ChangeKind, [IconName, TimelineItem['tone'], string]> = {
  created: ['plus', 'brand', 'created the version'], 'ai-research': ['sparkle', 'brand', 'completed AI research'], 'field-verified': ['badge-check', 'success', 'verified'],
  'field-corrected': ['edit', 'info', 'corrected'], 'field-rejected': ['x-circle', 'error', 'rejected'], 'conflict-resolved': ['flag', 'success', 'resolved a conflict on'],
  'evidence-attached': ['link', 'neutral', 'attached evidence to'], 'source-reviewed': ['file', 'info', 'reviewed sources'], 'status-changed': ['refresh', 'warning', 'changed the status'],
  'version-created': ['copy', 'brand', 'created a new version'],
};
function HistoryTab({ v }: { v: BlueprintVersion }) {
  const label = (path?: string) => (path ? fieldRefs(v).find((r) => r.path === path)?.label ?? path : '');
  const items: TimelineItem[] = v.history.map((h) => ({
    id: h.id, at: h.at, actor: h.actor, icon: KIND[h.kind][0], tone: KIND[h.kind][1],
    text: <>{KIND[h.kind][2]} {h.field && <b className="font-medium text-ink">{label(h.field)}</b>}{h.from || h.to ? <> {h.from && <span className="text-ink-3">“{h.from}”</span>}{h.from && h.to && ' → '}{h.to && <span>“{h.to}”</span>}</> : null}</>,
    detail: h.note,
  }));
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title="Change history">{items.length ? <Timeline items={items} /> : <EmptyState compact icon="clock" title="No changes yet" />}</Panel>
      <Panel title="Verification decisions">
        {v.verification.decisions.length === 0 ? <p className="text-[13px] text-ink-3">No review decisions recorded yet.</p> : (
          <ul className="space-y-2">{v.verification.decisions.map((d) => <li key={d.id} className="rounded-control border border-line px-3 py-2 text-[13px]"><b className="font-medium">{d.action.replace(/-/g, ' ')}</b> · {d.by}<span className="block text-[11px] text-ink-3">{d.at.replace('T', ' ')}</span>{d.note && <span className="mt-1 block text-ink-2">{d.note}</span>}</li>)}</ul>
        )}
        <dl className="mt-4 space-y-1 text-[12px] text-ink-3">
          <div>Reviewer: {v.verification.reviewer ?? '—'}</div><div>Verified: {v.verification.verifiedAt?.replace('T', ' ') ?? '—'}</div><div>Published: {v.verification.publishedAt?.replace('T', ' ') ?? '—'}</div>
          <div>Field states: {Object.entries(fieldRefs(v).reduce<Record<string, number>>((m, r) => ({ ...m, [VERIFICATION_LABEL[r.field.verification]]: (m[VERIFICATION_LABEL[r.field.verification]] ?? 0) + 1 }), {})).map(([k, n]) => `${k} ${n}`).join(' · ')}</div>
        </dl>
      </Panel>
    </div>
  );
}

