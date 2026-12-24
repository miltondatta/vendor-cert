/* Certification Management — lifecycle of a template version: Draft → Under review → Approved → Published, plus
   archiving. One place decides which steps are offered; the template list, template page and version page all use it.
   The rules themselves live in services/blueprints/workflow.ts and services/examTemplates/validation.ts. */
import { useState } from 'react';
import type { IconName } from '@/components/icons';
import { Alert, Button, Field, Modal, Select, TextInput, Textarea } from '@/components/ui';
import { ConfirmDialog } from '@/features/admin/core/kit';
import type { BlueprintStatus, BlueprintVersion, CertificationBlueprint } from '@/types/certifications';
import { archiveTemplate, createVersion, draftFromResearch, forceVerifyAll, newDraft, newTemplate, publish, restoreTemplate, transition, updateVersionInfo } from '@/services/blueprints';
import { lifecycleBlockers } from '@/services/examTemplates';
import { useAuthorityOf } from './sources';
import { useBp, useBpNav } from './kit';

export type Step = 'submit' | 'approve' | 'publish' | 'reject' | 'draft' | 'reopen' | 'new' | 'convert' | 'archive' | 'restore';
export type StepItem = { step: Step; label: string; icon: IconName; main?: boolean };
export type LifecycleTarget = { bp: CertificationBlueprint; v: BlueprintVersion | undefined; step: Step };

const BY_STATUS: Record<BlueprintStatus, StepItem[]> = {
  Draft: [{ step: 'submit', label: 'Submit for review', icon: 'eye', main: true }],
  'AI Research Completed': [{ step: 'reject', label: 'Reject result', icon: 'x-circle' }, { step: 'convert', label: 'Create template draft', icon: 'edit', main: true }],
  'Needs Review': [{ step: 'draft', label: 'Return to draft', icon: 'edit' }, { step: 'reject', label: 'Reject', icon: 'x-circle' }, { step: 'approve', label: 'Approve', icon: 'badge-check', main: true }],
  Verified: [{ step: 'reopen', label: 'Reopen review', icon: 'eye' }, { step: 'reject', label: 'Reject', icon: 'x-circle' }, { step: 'publish', label: 'Publish', icon: 'globe', main: true }],
  Published: [], Superseded: [],
  Rejected: [{ step: 'draft', label: 'Return to draft', icon: 'edit' }],
};
/** Steps offered for a version. An archived template offers none until it is restored. */
export function stepsFor(bp: CertificationBlueprint, v: BlueprintVersion | undefined): StepItem[] {
  if (bp.archivedAt || !v) return [];
  return [...BY_STATUS[v.status], ...(v.status === 'AI Research Completed' ? [] : [{ step: 'new' as const, label: 'New version', icon: 'copy' as const }])];
}
export const templateSteps = (bp: CertificationBlueprint): StepItem[] => [bp.archivedAt ? { step: 'restore', label: 'Restore template', icon: 'refresh' } : { step: 'archive', label: 'Archive template', icon: 'folder' }];

export function useBlockers(bp: CertificationBlueprint | undefined, v: BlueprintVersion | undefined): string[] {
  const { evidence } = useBp();
  const authority = useAuthorityOf(bp?.certificationId ?? '');
  if (!bp || !v || (v.status !== 'Needs Review' && v.status !== 'Verified')) return [];
  return lifecycleBlockers(v.status === 'Verified' ? 'publish' : 'approve', bp, v, authority, evidence);
}
export const BlockerList = ({ title, items }: { title: string; items: string[] }) => (
  <div className="rounded-control border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
    <p className="font-semibold">{title}</p>
    <ul className="mt-1 list-disc space-y-0.5 ps-5">{items.slice(0, 6).map((b) => <li key={b}>{b}</li>)}{items.length > 6 && <li>{items.length - 6} more</li>}</ul>
  </div>
);

export function LifecycleDialogs({ target, onClose }: { target: LifecycleTarget | null; onClose: () => void }) {
  const { applyVersion, applyBlueprint, evidence, who, certs, jobs, setJobs } = useBp();
  const { goBp } = useBpNav();
  const blockers = useBlockers(target?.bp, target?.v);
  if (!target) return null;
  const { bp, v, step } = target;
  const cert = certs.find((c) => c.id === bp.certificationId)?.name ?? 'this certification';
  const move = (to: BlueprintStatus, ok: string) => (note: string) => { if (v && applyVersion(v.id, (x) => transition(x, to, who(), evidence, note || undefined), ok)) onClose(); };
  const common = { open: true, onClose };
  if (step === 'new' && v) return <NewVersionDialog bp={bp} from={v} onClose={onClose} />;
  if (step === 'convert' && v) return <ConvertDialog version={v} certificationId={bp.certificationId} onClose={onClose} />;
  if ((step === 'approve' || step === 'publish') && blockers.length) return (
    <Modal open onClose={onClose} title={step === 'approve' ? 'This version can’t be approved yet' : 'This version can’t be published yet'} icon="alert" tone="warning"
      footer={<>
        <Button variant="outline" onClick={onClose}>Close</Button>
        {v && <Button onClick={() => { onClose(); goBp('bp-templates', 'version', { id: v.id, tab: 'review' }); }}>Open verification</Button>}
        {step === 'approve' && v && <Button variant="destructive" onClick={() => { if (applyVersion(v.id, (x) => transition(forceVerifyAll(x, who()), 'Verified', who(), evidence, 'Forced approval — demo override, verification skipped', true), 'Version approved (forced)')) onClose(); }}>Force Approve?</Button>}
      </>}>
      <BlockerList title="Still to do" items={blockers} />
    </Modal>
  );
  switch (step) {
    case 'submit': return <ConfirmDialog {...common} onConfirm={move('Needs Review', 'Submitted for review')} title="Submit for review" icon="eye" tone="brand" confirmLabel="Submit for review" reason="optional" reasonLabel="Note to the reviewer" body={`“${v?.label}” moves to Under review.`} consequences={['Values can still be corrected during the review.', 'Submitting does not verify anything.']} />;
    case 'approve': return <ConfirmDialog {...common} onConfirm={move('Verified', 'Version approved')} title="Approve version" icon="badge-check" tone="success" confirmLabel="Approve" reason="optional" reasonLabel="Note" body={`Every value of “${v?.label}” has been verified by a person, conflicts are resolved and its sources are reviewed.`} consequences={['The version can then be published.', 'Its values are locked unless the review is reopened.']} />;
    case 'publish': return <ConfirmDialog {...common} onConfirm={() => { if (v && applyBlueprint(bp.id, (b) => publish(b, v.id, who(), evidence), 'Version published')) onClose(); }} title="Publish version" icon="globe" tone="success" confirmLabel="Publish" body={`“${v?.label}” becomes the standard for ${cert}.`}
      consequences={['It can never be edited again. Later changes need a new version.', bp.publishedVersionId ? 'The version published now stays available as a historical version.' : 'This is the first published version of the template.', 'Existing Academy examinations keep the version they were created with.']} />;
    case 'reject': return <ConfirmDialog {...common} onConfirm={(r) => { if (!v || !applyVersion(v.id, (x) => transition(x, 'Rejected', who(), evidence, r), 'Rejected')) return; if (jobs.some((j) => j.resultVersionId === v.id && j.status === 'AI Research Completed')) setJobs((js) => js.map((j) => (j.resultVersionId === v.id ? { ...j, status: 'Rejected', reviewNote: r } : j))); onClose(); }} title="Reject" icon="x-circle" tone="error" destructive confirmLabel="Reject" reason="required" body={`“${v?.label}” is rejected and kept in history.`} consequences={['It can be returned to draft later.']} />;
    case 'draft': return <ConfirmDialog {...common} onConfirm={move('Draft', 'Returned to draft')} title="Return to draft" icon="edit" tone="warning" confirmLabel="Return to draft" reason="optional" body="The version leaves the review." consequences={['Verifications already recorded are kept.']} />;
    case 'reopen': return <ConfirmDialog {...common} onConfirm={move('Needs Review', 'Review reopened')} title="Reopen review" icon="eye" tone="warning" confirmLabel="Reopen" reason="required" body="The approved version goes back to Under review." consequences={['It must be approved again before publishing.']} />;
    case 'archive': return <ConfirmDialog {...common} onConfirm={() => { if (applyBlueprint(bp.id, (b) => archiveTemplate(b, who()), 'Template archived')) onClose(); }} title="Archive template" icon="folder" tone="warning" confirmLabel="Archive" body={`“${bp.title}” is no longer offered for new examinations.`} consequences={['Every version is kept.', 'Existing Academy examinations are not affected.', 'Drafts can’t be edited until the template is restored.']} />;
    case 'restore': return <ConfirmDialog {...common} onConfirm={() => { if (applyBlueprint(bp.id, (b) => restoreTemplate(b, who()), 'Template restored')) onClose(); }} title="Restore template" icon="refresh" tone="brand" confirmLabel="Restore" body={`“${bp.title}” becomes active again.`} consequences={[bp.publishedVersionId ? 'Its published version is offered to Academies again.' : 'It has no published version yet.']} />;
    default: return null;
  }
}

/* ---------------- version details ---------------- */
type Info = { label: string; versionNumber: string; changeSummary: string };
const infoOk = (d: Info) => d.label.trim().length > 0 && d.versionNumber.trim().length > 0;
function InfoFields({ d, set, idp }: { d: Info; set: (d: Info) => void; idp: string }) {
  return <>
    <Field label="Version label" htmlFor={`${idp}-l`} required hint="For example: 2027 examination update"><TextInput id={`${idp}-l`} value={d.label} onChange={(e) => set({ ...d, label: e.target.value })} /></Field>
    <Field label="Version number" htmlFor={`${idp}-n`} required><TextInput id={`${idp}-n`} value={d.versionNumber} onChange={(e) => set({ ...d, versionNumber: e.target.value })} /></Field>
    <Field label="Change summary" htmlFor={`${idp}-s`} optional><Textarea id={`${idp}-s`} rows={2} value={d.changeSummary} onChange={(e) => set({ ...d, changeSummary: e.target.value })} /></Field>
  </>;
}

export function VersionInfoDialog({ v, onClose }: { v: BlueprintVersion; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const [d, set] = useState<Info>({ label: v.label, versionNumber: v.versionNumber, changeSummary: v.changeSummary ?? '' });
  return (
    <Modal open onClose={onClose} title="Edit version details" icon="edit" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!infoOk(d)} onClick={() => { if (applyVersion(v.id, (x) => updateVersionInfo(x, d, who()), 'Version details saved')) onClose(); }}>Save</Button></>}>
      <div className="space-y-3"><InfoFields d={d} set={set} idp="vi" /></div>
    </Modal>
  );
}

function NewVersionDialog({ bp, from, onClose }: { bp: CertificationBlueprint; from: BlueprintVersion; onClose: () => void }) {
  const { applyBlueprint, who } = useBp();
  const { goBp } = useBpNav();
  const [d, set] = useState<Info>({ label: '', versionNumber: '', changeSummary: '' });
  const taken = bp.versions.some((x) => x.versionNumber.trim() === d.versionNumber.trim());
  const create = () => {
    let id = '';
    if (applyBlueprint(bp.id, (b) => { const r = createVersion(b, from.id, d.label.trim(), d.versionNumber.trim(), who(), d.changeSummary.trim() || undefined); id = r.version.id; return r.bp; }, 'Draft version created')) { onClose(); goBp('bp-templates', 'version', { id }); }
  };
  return (
    <Modal open onClose={onClose} title="Create new version" icon="copy" description={`Starts a draft from “${from.label}”. Values and sources are copied and must be verified again; the original does not change.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!infoOk(d) || taken} onClick={create}>Create draft</Button></>}>
      <div className="space-y-3"><InfoFields d={d} set={set} idp="nv" />{taken && d.versionNumber.trim() && <Alert tone="error" title="This version number is already used" />}</div>
    </Modal>
  );
}

/* ---------------- new template ---------------- */
const codeOf = (certificationId: string) => certificationId.replace(/^CERT-/, '');
export function NewTemplateDialog({ certificationId, onClose }: { certificationId?: string; onClose: () => void }) {
  const { certs, blueprints, authorities, saveTemplate, who } = useBp();
  const { goBp } = useBpNav();
  const free = certs.filter((c) => !blueprints.some((b) => b.certificationId === c.id));
  const start = free.find((c) => c.id === certificationId);
  const [auth, setAuth] = useState(start?.providerId ?? '');
  const [cid, setCid] = useState(start?.id ?? '');
  const [t, setT] = useState({ title: start ? `${start.name} examination template` : '', code: start ? `TPL-${codeOf(start.id)}` : '', description: '' });
  const [d, set] = useState<Info>({ label: 'First draft', versionNumber: '1.0', changeSummary: '' });
  const pick = (id: string) => { const c = free.find((x) => x.id === id); setCid(id); if (c) setT({ ...t, title: `${c.name} examination template`, code: `TPL-${codeOf(c.id)}` }); };
  const ok = cid && t.title.trim() && t.code.trim() && infoOk(d);
  const create = () => {
    const id = `BP-${codeOf(cid)}`, w = who();
    const v = newDraft(id, d.label, d.versionNumber, w);
    if (saveTemplate({ ...newTemplate(id, cid, t.title.trim(), w), templateCode: t.code.trim(), description: t.description.trim(), versions: [{ ...v, changeSummary: d.changeSummary.trim() || undefined }] }, 'Template draft created')) { onClose(); goBp('bp-templates', 'version', { id: v.id }); }
  };
  return (
    <Modal open onClose={onClose} title="Create examination template" icon="layers" size="lg" description="Starts an empty draft. Every official value begins as “Requires verification”."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={create}>Create draft</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Certification authority" htmlFor="nt-a" required><Select id="nt-a" options={authorities.filter((a) => free.some((c) => c.providerId === a.id)).map((a) => ({ value: a.id, label: a.name }))} value={auth} onChange={(a) => { setAuth(a); setCid(''); }} /></Field>
        <Field label="Certification" htmlFor="nt-c" required hint="Certifications that have no template yet."><Select id="nt-c" disabled={!auth} options={free.filter((c) => c.providerId === auth).map((c) => ({ value: c.id, label: c.name }))} value={cid} onChange={pick} /></Field>
        <Field label="Template name" htmlFor="nt-t" required><TextInput id="nt-t" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} /></Field>
        <Field label="Template code" htmlFor="nt-k" required><TextInput id="nt-k" value={t.code} onChange={(e) => setT({ ...t, code: e.target.value })} /></Field>
        <Field label="Description" htmlFor="nt-d" optional className="sm:col-span-2"><Textarea id="nt-d" rows={2} value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} /></Field>
        <InfoFields d={d} set={set} idp="nt" />
      </div>
    </Modal>
  );
}

export function TemplateInfoDialog({ bp, onClose }: { bp: CertificationBlueprint; onClose: () => void }) {
  const { applyBlueprint, who } = useBp();
  const [t, setT] = useState({ title: bp.title, code: bp.templateCode, description: bp.description });
  const save = () => { const w = who(); if (applyBlueprint(bp.id, (b) => ({ ...b, title: t.title.trim(), templateCode: t.code.trim(), description: t.description.trim(), updatedAt: w.at, updatedBy: w.actor }), 'Template details saved')) onClose(); };
  return (
    <Modal open onClose={onClose} title="Edit template details" icon="edit" description="These details describe the template. The official content of its versions is not affected." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!t.title.trim() || !t.code.trim()} onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <Field label="Template name" htmlFor="ti-t" required><TextInput id="ti-t" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} /></Field>
        <Field label="Template code" htmlFor="ti-k" required><TextInput id="ti-k" value={t.code} onChange={(e) => setT({ ...t, code: e.target.value })} /></Field>
        <Field label="Description" htmlFor="ti-d" optional><Textarea id="ti-d" rows={3} value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/* ---------------- research result → draft ---------------- */
export function ConvertDialog({ version, certificationId, onClose }: { version: BlueprintVersion; certificationId: string; onClose: () => void }) {
  const { blueprints, certs, jobs, setJobs, saveTemplate, who } = useBp();
  const { goBp } = useBpNav();
  const cert = certs.find((c) => c.id === certificationId);
  const bp = blueprints.find((b) => b.certificationId === certificationId);
  const inTemplate = !!bp?.versions.some((x) => x.id === version.id);
  const [d, set] = useState<Info>({ label: version.label, versionNumber: bp?.versions.some((x) => x.id !== version.id && x.versionNumber === version.versionNumber) ? '' : version.versionNumber, changeSummary: version.changeSummary ?? '' });
  const [error, setError] = useState('');
  const taken = bp?.versions.some((x) => x.id !== version.id && x.versionNumber.trim() === d.versionNumber.trim());
  const create = () => {
    const w = who();
    const t = bp ?? newTemplate(`BP-${codeOf(certificationId)}`, certificationId, `${cert?.name ?? certificationId} examination template`, w);
    try {
      const draft = draftFromResearch(version, t, d, w);
      const versions = inTemplate ? t.versions.map((x) => (x.id === version.id ? draft : x)) : [draft, ...t.versions];
      if (!saveTemplate({ ...t, updatedAt: w.at, updatedBy: w.actor, versions }, 'Template draft created')) return;
      if (jobs.some((j) => j.resultVersionId === version.id)) setJobs((js) => js.map((j) => (j.resultVersionId === version.id ? { ...j, status: 'Draft created', findings: undefined } : j)));
      onClose(); goBp('bp-templates', 'version', { id: draft.id });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Modal open onClose={onClose} title="Create template draft" icon="edit" description={bp ? `Adds a draft version to “${bp.title}”.` : 'Creates a new template with this draft.'}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!infoOk(d) || !!taken} onClick={create}>Create draft</Button></>}>
      <div className="space-y-3">
        <Alert tone="info" title="Nothing is approved or published">Values you verified stay verified; everything else still has to be checked by a person.</Alert>
        <InfoFields d={d} set={set} idp="cv" />
        {taken && <Alert tone="error" title="This version number is already used" />}
        {error && <Alert tone="error" title={error} />}
      </div>
    </Modal>
  );
}
