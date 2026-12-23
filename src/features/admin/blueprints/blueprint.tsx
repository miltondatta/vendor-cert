/* Certification Management — examination template version: the template editor and its review workspace.
   Basic information, parameters, domains, sections, question formats, rules, sources, verification, comparison and
   history. VersionTabs is also used by the Research Workspace, for results that are not in a template yet. */
import { useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Select, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, IdText, Panel, TabStrip } from '@/features/admin/core/kit';
import { Timeline, type TimelineItem } from '@/features/admin/operations/kit';
import type { BlueprintStatus, BlueprintVersion, CertificationBlueprint, ChangeKind, SourceEvidence } from '@/types/certifications';
import {
  ADDED_RULES, OPTIONAL_FIELDS, RULE_LABELS, VERIFICATION_LABEL, addOptionalField, addReviewNote, citedEvidenceIds, compareVersions, displayField, fieldRefs, findQuestionContent, recordChange,
  reviewProgress, reviewable, sourceReferencesOf, versionIssues, type FieldRef,
} from '@/services/blueprints';
import { fieldVerificationOf } from '@/services/examTemplates';
import { FIELD_STATUSES, FieldStatus, IllustrativeBadge, IllustrativeCtx, IllustrativeNote, ProtoNote, STATUS_ICON, STATUS_LABEL, StatusBadge, WORKFLOW, fieldStatusLabel, findVersion, useBp, useBpNav, useIllustrative } from './kit';
import { ReviewBar } from './catalogue';
import { EvidenceCard, FieldTable, useCertId } from './fields';
import { BlockerList, LifecycleDialogs, TemplateInfoDialog, VersionInfoDialog, stepsFor, useBlockers, type Step } from './lifecycle';
import { SourceDialog, useAuthorityOf } from './sources';
import { DomainsTab, SectionsTab } from './structure';

const EDITABLE: BlueprintStatus[] = ['Draft', 'AI Research Completed', 'Needs Review'];

/* ================= workflow stepper ================= */
function WorkflowSteps({ status }: { status: BlueprintStatus }) {
  const idx = WORKFLOW.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-[12px]" aria-label="Lifecycle">
      {WORKFLOW.map((s, i) => {
        const done = idx > i || status === 'Superseded', cur = idx === i;
        return (
          <li key={s} className="flex items-center gap-1.5">
            <span aria-current={cur ? 'step' : undefined} className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium', cur ? 'border-brand-dark bg-brand-dark text-white' : done ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-line bg-surface text-ink-3')}>
              <Icon name={done ? 'check' : STATUS_ICON[s]} size={12} />{STATUS_LABEL[s]}
            </span>
            {i < WORKFLOW.length - 1 && <Icon name="chevron-right" size={13} className="text-ink-3 rtl:-scale-x-100" />}
          </li>
        );
      })}
      {idx < 0 && <li className="ms-2"><StatusBadge s={status} /></li>}
    </ol>
  );
}

/* ================= page ================= */
export function VersionPage() {
  const { blueprints, certs, authorities, evidence } = useBp();
  const { goBp, rid, rtab } = useBpNav();
  const found = findVersion(blueprints, rid);
  const [step, setStep] = useState<Step | null>(null);
  const sample = useIllustrative(found?.bp.certificationId);
  const blockers = useBlockers(found?.bp, found?.v);
  if (!found) return <><AdminHeader title="Template version not found" back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }} /><EmptyState icon="layers" title="This template version does not exist" /></>;
  const { bp, v } = found;
  const cert = certs.find((c) => c.id === bp.certificationId);
  const editable = EDITABLE.includes(v.status) && !bp.archivedAt;
  const p = reviewProgress(v);
  const errors = versionIssues(v, evidence).filter((i) => i.severity === 'error');
  const qc = findQuestionContent(v);
  return (
    <IllustrativeCtx.Provider value={sample}>
      <AdminHeader title={v.label} back={{ label: bp.title, onClick: () => goBp('bp-templates', 'template', { id: bp.id }) }}
        meta={<><StatusBadge s={v.status} />{sample && <IllustrativeBadge />}<IdText>{v.id}</IdText></>}
        description={<>{cert?.name} · {authorities.find((a) => a.id === cert?.providerId)?.name}</>}
        actions={stepsFor(bp, v).map((s) => <Button key={s.step} variant={s.main ? 'primary' : 'outline'} leftIcon={s.icon} onClick={() => setStep(s.step)}>{s.label}</Button>)} />
      {sample && <IllustrativeNote />}
      <Panel className="mb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><WorkflowSteps status={v.status} />{!sample && <ReviewBar v={v} />}</div>
        {bp.archivedAt && <div className="mt-3"><Alert tone="warning" title="This template is archived">Restore the template before changing its versions.</Alert></div>}
        {v.status === 'Published' && <div className="mt-3"><Alert tone="info" title="Published versions can’t be edited">To change something, create a new version. This one stays as it is.</Alert></div>}
        {v.status === 'Superseded' && <div className="mt-3"><Alert tone="info" title="Historical version">A newer version has been published. This one is kept unchanged.</Alert></div>}
        {v.status === 'Rejected' && v.verification.rejectedReason && <div className="mt-3"><Alert tone="error" title="Rejected">{v.verification.rejectedReason}</Alert></div>}
        {v.status === 'AI Research Completed' && <div className="mt-3"><Alert tone="info" title="Simulated research result, not an authority">Check it against the official documentation, then create a template draft from it.</Alert></div>}
        {blockers.length > 0 && <div className="mt-3"><BlockerList title={v.status === 'Verified' ? 'Before this version can be published' : 'Before this version can be approved'} items={blockers} /></div>}
        {qc.length > 0 && <div className="mt-3"><Alert tone="error" title="Question content found">This version contains question-like content ({qc.join(', ')}). Templates must never hold exam questions.</Alert></div>}
      </Panel>
      <VersionTabs v={v} bp={bp} editable={editable} initial={rtab} />
      {errors.length > 0 && !blockers.length && <div className="mt-5"><Alert tone="error" title="Values that don’t fit together">{errors.map((i) => i.message).join(' ')}</Alert></div>}
      {!sample && <p className="mt-3 text-[12px] text-ink-3">{p.total} values to review · {p.humanVerified} verified by a person · {p.needsVerification} require verification · {p.conflicts} conflicts.</p>}
      <ProtoNote />
      <LifecycleDialogs target={step && { bp, v, step }} onClose={() => setStep(null)} />
    </IllustrativeCtx.Provider>
  );
}

/* ================= editor tabs ================= */
type Tab = 'basic' | 'parameters' | 'domains' | 'sections' | 'formats' | 'rules' | 'evidence' | 'review' | 'compare' | 'history';
const FORMAT_PATHS = ['rules.questionFormats', 'rules.formatRestrictions', 'rules.formatRules', 'rules.approachMix'];
/** The tab where a value is edited. */
const tabOf = (r: FieldRef): Tab => (r.group === 'identity' ? 'basic' : r.group === 'domains' ? 'domains' : r.group === 'sections' || r.path === 'parameters.sectionCount' ? 'sections' : FORMAT_PATHS.includes(r.path) ? 'formats' : r.group === 'parameters' || r.path === 'rules.passingScore' ? 'parameters' : 'rules');

export function VersionTabs({ v, bp, editable, initial }: { v: BlueprintVersion; bp?: CertificationBlueprint; editable: boolean; initial?: string }) {
  const { applyVersion, who } = useBp();
  const all: { value: Tab; label: string; icon: IconName; count?: number }[] = [
    { value: 'basic', label: 'Basic information', icon: 'info' }, { value: 'parameters', label: 'Parameters', icon: 'sliders' }, { value: 'domains', label: 'Domains', icon: 'layers', count: v.domains.length },
    { value: 'sections', label: 'Sections', icon: 'list', count: v.sections?.length ?? 0 }, { value: 'formats', label: 'Question formats', icon: 'clipboard' }, { value: 'rules', label: 'Rules', icon: 'scale' },
    { value: 'evidence', label: 'Sources', icon: 'file', count: citedEvidenceIds(v).length }, { value: 'review', label: 'Verification & review', icon: 'badge-check' },
    ...(bp ? [{ value: 'compare' as const, label: 'Compare versions', icon: 'copy' as const }] : []), { value: 'history', label: 'History', icon: 'clock', count: v.history.length },
  ];
  const [tab, setTab] = useState<Tab>(all.some((t) => t.value === initial) ? (initial as Tab) : 'basic');
  const refs = fieldRefs(v);
  const of = (t: Tab) => refs.filter((r) => tabOf(r) === t);
  const table = (title: string, t: Tab) => <FieldTable v={v} editable={editable} title={title} refs={of(t)} />;
  const optional = (path: string, label: string) => editable && !refs.some((r) => r.path === path) && <Button className="mt-3" size="sm" variant="outline" leftIcon="plus" onClick={() => applyVersion(v.id, (x) => addOptionalField(x, path, who()), 'Field added')}>{label}</Button>;
  return (
    <>
      <TabStrip label="Template sections" value={tab} onChange={setTab} tabs={all} />
      <div className="mt-4">
        {tab === 'basic' && <>{bp && <BasicInfo bp={bp} v={v} editable={editable} />}{table('Examination identity', 'basic')}</>}
        {tab === 'parameters' && <>{table('Examination parameters', 'parameters')}{optional(OPTIONAL_FIELDS.totalQuestionsRange, 'The authority publishes a question range')}</>}
        {tab === 'domains' && <DomainsTab v={v} editable={editable} />}
        {tab === 'sections' && <SectionsTab v={v} editable={editable} />}
        {tab === 'formats' && <>{table('Question formats', 'formats')}{optional(OPTIONAL_FIELDS.formatRules, 'Add format-specific rules')}</>}
        {tab === 'rules' && <>{table('Examination rules', 'rules')}<p className="mt-2 text-[12px] text-ink-3">The time limit is the duration under Parameters; section time limits are under Sections.</p></>}
        {tab === 'evidence' && <SourcesTab v={v} editable={editable} />}
        {tab === 'review' && <ReviewTab v={v} editable={editable} open={setTab} />}
        {tab === 'compare' && bp && <CompareTab bp={bp} v={v} />}
        {tab === 'history' && <HistoryTab v={v} />}
      </div>
    </>
  );
}

function BasicInfo({ bp, v, editable }: { bp: CertificationBlueprint; v: BlueprintVersion; editable: boolean }) {
  const { certs, authorities } = useBp();
  const [dlg, setDlg] = useState<null | 'template' | 'version'>(null);
  const cert = certs.find((c) => c.id === bp.certificationId);
  return (
    <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Panel title="Template" actions={!bp.archivedAt && <Button size="sm" variant="outline" leftIcon="edit" onClick={() => setDlg('template')}>Edit template</Button>}>
        <DL cols={1} rows={[['Certification authority', authorities.find((a) => a.id === cert?.providerId)?.name ?? '—'], ['Certification', cert?.name ?? '—'], ['Template name', bp.title], ['Template code', bp.templateCode], ['Description', bp.description || '—']]} />
      </Panel>
      <Panel title="Version" actions={editable && <Button size="sm" variant="outline" leftIcon="edit" onClick={() => setDlg('version')}>Edit version</Button>}>
        <DL cols={1} rows={[['Version label', v.label], ['Version number', v.versionNumber], ['Change summary', v.changeSummary || '—'], ['Based on', bp.versions.find((x) => x.id === v.supersedesVersionId)?.label ?? '—'], ['Created', v.createdAt.replace('T', ' ')], ['Last updated', v.updatedAt.replace('T', ' ')]]} />
      </Panel>
      {dlg === 'template' && <TemplateInfoDialog bp={bp} onClose={() => setDlg(null)} />}
      {dlg === 'version' && <VersionInfoDialog v={v} onClose={() => setDlg(null)} />}
    </div>
  );
}

/* ================= sources ================= */
function SourcesTab({ v, editable }: { v: BlueprintVersion; editable: boolean }) {
  const { evidence, setEvidence, applyVersion, who } = useBp();
  const certId = useCertId(v);
  const authority = useAuthorityOf(certId);
  const [dlg, setDlg] = useState<null | 'new' | SourceEvidence>(null);
  const cited = new Set(citedEvidenceIds(v));
  // Locked versions show the sources they were published with; drafts also list sources nothing cites yet.
  const items = editable ? evidence.filter((e) => e.certificationId === certId) : sourceReferencesOf(v, evidence);
  const groups = [...new Set(items.map((e) => e.sourceId))].map((sid) => items.filter((e) => e.sourceId === sid));
  const citing = (id: string) => fieldRefs(v).filter((r) => r.field.evidenceIds.includes(id)).map((r) => r.label);
  const review = (list: SourceEvidence[], status: 'human-verified' | 'rejected') => {
    const w = who(), set = new Set(list.map((e) => e.id));
    if (!applyVersion(v.id, (x) => recordChange(x, w, 'source-reviewed', { to: status === 'human-verified' ? 'Reviewed' : 'Rejected', note: `${list.length} statement${list.length > 1 ? 's' : ''}: ${[...set].join(', ')}` }), status === 'human-verified' ? 'Sources confirmed' : 'Source rejected')) return;
    setEvidence((xs) => xs.map((e) => (set.has(e.id) ? { ...e, verification: status, reviewedBy: w.actor, reviewedAt: w.at } : e)));
  };
  const add = editable && certId && <Button size="sm" leftIcon="plus" onClick={() => setDlg('new')}>Add source</Button>;
  return (
    <div className="space-y-4">
      {items.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-3xl text-[13px] text-ink-2">{editable ? `Open each source and confirm that it says what is recorded here. Only pages of ${authority?.name ?? 'the authority'} are official; a rejected source no longer supports any value.` : 'The sources this version relies on.'}</p>{add}</div>}
      {!items.length && <Panel><EmptyState icon="file" title="Official documentation is missing" body="No source is recorded. Add the authority’s own exam guide or web page before entering official values." action={add || undefined} /></Panel>}
      {groups.map((g) => {
        const e0 = g[0], pending = g.filter((e) => e.verification !== 'human-verified' && e.verification !== 'rejected');
        return (
          <Panel key={e0.sourceId} pad={false} title={<span className="flex flex-wrap items-center gap-2"><Icon name="file" size={16} />{e0.title}</span>}
            actions={editable && pending.length > 1 && <Button size="sm" variant="outline" leftIcon="badge-check" onClick={() => review(pending, 'human-verified')}>Confirm all {pending.length}</Button>}>
            <div className="border-b border-line px-5 py-2 text-[12px] text-ink-3"><a href={e0.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-dark hover:underline">{e0.url}<Icon name="external" size={12} /></a></div>
            <ul className="space-y-3 p-4">{g.map((e) => (
              <EvidenceCard key={e.id} e={e} actions={<span className="flex flex-wrap items-center gap-2">
                <span className="text-ink-3">{cited.has(e.id) ? `Supports: ${citing(e.id).join('; ') || 'domain topics or structure'}` : 'Not used in this version'}</span>
                {editable && <Button size="sm" variant="ghost" leftIcon="edit" onClick={() => setDlg(e)}>Edit</Button>}
                {editable && e.verification !== 'human-verified' && <Button size="sm" variant="outline" leftIcon="check" onClick={() => review([e], 'human-verified')}>Confirm</Button>}
                {editable && e.verification !== 'rejected' && <Button size="sm" variant="ghost" leftIcon="x" onClick={() => review([e], 'rejected')}>Reject</Button>}
              </span>} />
            ))}</ul>
          </Panel>
        );
      })}
      {dlg && <SourceDialog certificationId={certId} source={dlg === 'new' ? undefined : dlg} onClose={() => setDlg(null)} onSaved={(e) => { applyVersion(v.id, (x) => recordChange(x, who(), 'info-changed', { to: `Source ${e.id}`, note: `${dlg === 'new' ? 'Added' : 'Edited'}: ${e.title}` }), dlg === 'new' ? 'Source added' : 'Source saved'); }} />}
    </div>
  );
}

/* ================= verification & review ================= */
function ReviewTab({ v, editable, open }: { v: BlueprintVersion; editable: boolean; open: (t: Tab) => void }) {
  const { applyVersion, who } = useBp();
  const [note, setNote] = useState('');
  const refs = fieldRefs(v).filter(reviewable);
  const missing = refs.filter((r) => r.field.state === 'needs-verification' && r.field.verification !== 'conflict');
  const conflicts = refs.filter((r) => fieldVerificationOf(r.field) === 'conflicting_sources');
  const rejected = refs.filter((r) => r.field.verification === 'rejected');
  // A version made before a rule existed doesn't list it; the gap is shown, never read as "no restriction".
  const absent = ADDED_RULES.filter((k) => !v.rules[k]).map((k) => RULE_LABELS[k]);
  const notes = v.history.filter((h) => h.kind === 'review-note');
  const list = (title: string, empty: string, rows: FieldRef[]) => (
    <Panel title={title} pad={false} actions={<span className="text-[12px] text-ink-3">{rows.length}</span>}>
      {!rows.length ? <p className="px-5 py-4 text-[13px] text-ink-3">{empty}</p> : <ul className="max-h-80 divide-y divide-line overflow-y-auto">{rows.map((r) => (
        <li key={r.path}><button onClick={() => open(tabOf(r))} className={cx('flex w-full flex-wrap items-center gap-2 px-5 py-2.5 text-start text-[13px] hover:bg-surface-2 cursor-pointer', focusRing)}>
          <span className="min-w-0 flex-1"><span className="block font-medium">{r.label}</span><span className="block text-[12px] text-ink-3">{r.field.conflict && !r.field.conflict.resolvedAt ? r.field.conflict.note : displayField(r.field).proposed ? `Proposed: ${displayField(r.field).proposed}` : r.field.note}</span></span><FieldStatus field={r.field} /><Icon name="chevron-right" size={14} className="text-ink-3" />
        </button></li>))}</ul>}
    </Panel>
  );
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Panel title="Verification status" className="xl:col-span-2">
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-5">{FIELD_STATUSES.map((s) => <li key={s} className="rounded-control border border-line px-3 py-2"><span className="block text-[20px] font-semibold tabular">{refs.filter((r) => fieldVerificationOf(r.field) === s).length}</span><span className="text-[12px] text-ink-3">{fieldStatusLabel(s)}</span></li>)}</ul>
        {absent.length > 0 && <p className="mt-3 text-[12px] text-ink-3">Not recorded when this version was made, so they require verification: {absent.join(', ')}.</p>}
      </Panel>
      {list('Missing information', 'Nothing is missing.', missing)}
      <div className="space-y-5">{list('Conflicting information', 'No source conflicts.', conflicts)}{rejected.length > 0 && list('Rejected values', '', rejected)}</div>
      <Panel title="Reviewer notes">
        {notes.length === 0 ? <p className="text-[13px] text-ink-3">No notes yet.</p> : <ul className="space-y-2">{notes.map((h) => <li key={h.id} className="rounded-control border border-line px-3 py-2 text-[13px]">{h.field && <b className="font-medium">{refs.find((r) => r.path === h.field)?.label ?? h.field}: </b>}{h.note}<span className="block text-[11px] text-ink-3">{h.actor} · {h.at.replace('T', ' ')}</span></li>)}</ul>}
        {editable && <div className="mt-3 space-y-2"><Field label="Add a note" htmlFor="rv-n"><Textarea id="rv-n" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field><Button size="sm" disabled={!note.trim()} onClick={() => { if (applyVersion(v.id, (x) => addReviewNote(x, note, who()), 'Note added')) setNote(''); }}>Add note</Button></div>}
      </Panel>
      <Panel title="Change summary"><p className="text-[13px] text-ink-2">{v.changeSummary || 'No change summary recorded. Add one under Basic information.'}</p></Panel>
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
  if (!others.length) return <Panel><EmptyState icon="copy" title="Only one version" body="Create a new version to compare changes over time." /></Panel>;
  const shown = onlyChanges ? rows.filter((r) => r.changed) : rows;
  return (
    <Panel pad={false} title="Historical version comparison" actions={<div className="flex flex-wrap items-center gap-3"><div className="w-72"><Select options={others.map((o) => ({ value: o.id, label: `${o.label} (${STATUS_LABEL[o.status]})` }))} value={other} onChange={setOther} /></div><Checkbox checked={onlyChanges} onChange={setOnlyChanges} label="Only changes" /></div>}>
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
  'version-created': ['copy', 'brand', 'created a new version'], 'field-reopened': ['refresh', 'warning', 'marked as not verified'], 'structure-changed': ['layers', 'info', 'changed the structure'],
  'info-changed': ['edit', 'neutral', 'changed the version details'], 'review-note': ['message', 'neutral', 'added a note'],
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

