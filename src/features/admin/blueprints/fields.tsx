/* Certification Management — review and correction of single official values: field rows and their dialogs.
   Used for template versions and for research results. */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, Checkbox, Field, Menu, Modal, RadioGroup, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, IdText, Panel } from '@/features/admin/core/kit';
import type { BlueprintVersion, FieldState, FormatRule, NumberRange, SourceEvidence } from '@/types/certifications';
import {
  LIST_PATHS, STATE_LABEL, addReviewNote, attachEvidence, correctField, formatValue, isNumericPath, isRangePath, rejectField, reopenField, resolveConflict, sourceReferencesOf, verifyField, type FieldRef,
} from '@/services/blueprints';
import { EV_LABEL, EV_TONE, FieldStatus, FieldValue, ProvenanceChips, useBp } from './kit';
import { SourceForm } from './sources';

/* ================= field table ================= */
export function FieldTable({ v, refs, title, editable, className }: { v: BlueprintVersion; refs: FieldRef[]; title: string; editable: boolean; className?: string }) {
  return (
    <Panel title={title} pad={false} className={className}>
      {refs.length === 0 && <p className="px-5 py-4 text-[13px] text-ink-3">Nothing recorded.</p>}
      <ul className="divide-y divide-line">{refs.map((r) => <FieldRow key={r.path} v={v} r={r} editable={editable} />)}</ul>
    </Panel>
  );
}

const unitOf = (path: string) => (/\.(weight|weightRange)$/.test(path) ? '%' : path.endsWith('durationMinutes') ? ' min' : '');

export function FieldRow({ v, r, editable, compact }: { v: BlueprintVersion; r: FieldRef; editable: boolean; compact?: boolean }) {
  const { applyVersion, who, evidence } = useBp();
  const [dlg, setDlg] = useState<null | 'correct' | 'reject' | 'conflict' | 'evidence' | 'sources' | 'note'>(null);
  const f = r.field;
  const derived = f.origin === 'derived';
  const canVerify = editable && !derived && f.verification !== 'human-verified' && f.verification !== 'conflict' && f.state !== 'needs-verification';
  const cites = sourceReferencesOf(v, evidence).filter((e) => f.evidenceIds.includes(e.id));
  return (
    <li className={cx('px-5 py-3', compact && 'px-0')}>
      <div className={cx('grid grid-cols-1 gap-2 md:grid-cols-[220px_minmax(0,1fr)_auto] md:items-center', compact && 'md:grid-cols-[180px_minmax(0,1fr)_auto]')}>
        <div className="text-[13px] font-medium text-ink-2">{r.label}</div>
        <div className="min-w-0"><FieldValue field={f} unit={unitOf(r.path)} /></div>
        <div className="flex items-center gap-1.5 md:justify-end">
          {editable && !derived && f.verification === 'conflict' && <Button size="sm" variant="secondary" leftIcon="flag" onClick={() => setDlg('conflict')}>Resolve conflict</Button>}
          {canVerify && <Button size="sm" variant="outline" leftIcon="badge-check" onClick={() => applyVersion(v.id, (x) => verifyField(x, r.path, who()), `${r.label} verified`)}>Verify</Button>}
          {editable && !derived && (
            <Menu items={[
              { label: 'Correct value or state…', icon: 'edit', onSelect: () => setDlg('correct') },
              { label: 'Attach evidence…', icon: 'link', onSelect: () => setDlg('evidence') },
              ...(f.conflict && !f.conflict.resolvedAt ? [{ label: 'Resolve conflict…', icon: 'flag' as IconName, onSelect: () => setDlg('conflict') }] : []),
              { label: 'Add reviewer note…', icon: 'message', onSelect: () => setDlg('note') },
              ...(f.verification === 'human-verified' || f.verification === 'rejected' ? [{ label: 'Mark as not verified', icon: 'refresh' as IconName, onSelect: () => { applyVersion(v.id, (x) => reopenField(x, r.path, who()), `${r.label} needs review again`); } }] : []),
              { label: 'Reject value…', icon: 'x-circle', danger: true, onSelect: () => setDlg('reject') },
            ]} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`More actions for ${r.label}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more-v" size={16} /></button>} />
          )}
        </div>
      </div>
      <div className={cx('md:ms-[220px]', compact && 'md:ms-[180px]')}>
        {f.note && <p className="mt-1 text-[12px] text-ink-3">{f.note}</p>}
        {f.conflict && !f.conflict.resolvedAt && <p className="mt-1 flex items-start gap-1 text-[12px] text-red-800"><Icon name="flag" size={12} className="mt-0.5 shrink-0" />{f.conflict.note}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <FieldStatus field={f} /><ProvenanceChips field={f} origin />
          {cites.length > 0 && <button onClick={() => setDlg('sources')} className={cx('text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{cites.length} source statement{cites.length > 1 ? 's' : ''}</button>}
          {f.verification === 'human-verified' && f.verifiedBy && <span className="text-[11px] text-ink-3">by {f.verifiedBy} · {f.verifiedAt?.slice(0, 10)}</span>}
        </div>
      </div>
      {dlg === 'correct' && <CorrectDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'note' && <NoteDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'evidence' && <AttachEvidenceDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'conflict' && <ConflictDialog v={v} r={r} onClose={() => setDlg(null)} />}
      {dlg === 'sources' && <SourcesDialog title={r.label} items={cites} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={dlg === 'reject'} onClose={() => setDlg(null)} onConfirm={(reason) => { if (applyVersion(v.id, (x) => rejectField(x, r.path, who(), reason), `${r.label} rejected`)) setDlg(null); }}
        title={`Reject “${r.label}”`} icon="x-circle" tone="error" destructive confirmLabel="Reject value" reason="required" body="The value stays visible but is marked rejected. Correct it with evidence to continue."
        consequences={['The version can’t be approved while a value is rejected.']} />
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

export function EvidenceCard({ e, actions }: { e: SourceEvidence; actions?: ReactNode }) {
  return (
    <li className="rounded-control border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-dark hover:underline">{e.title}<Icon name="external" size={12} /></a>
          <p className="text-[12px] text-ink-3">{e.organization} · {e.sourceType} · <b className="font-medium text-ink-2">{e.reference}</b>{e.documentRevision ? ` · ${e.documentRevision}` : ''}{e.publicationDate ? ` · published ${e.publicationDate}` : ''}</p>
        </div>
        <span className="flex items-center gap-1.5"><Badge tone={EV_TONE[e.verification]}>{EV_LABEL[e.verification]}</Badge><IdText>{e.id}</IdText></span>
      </div>
      <blockquote className="mt-2 border-s-2 border-sky-300 bg-sky-50/60 px-3 py-2 text-[13px] text-ink-2">{e.statement}</blockquote>
      {e.notes && <p className="mt-1.5 text-[12px] text-ink-3">Note: {e.notes}</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-3">
        <span>Accessed {e.extractedAt} · {e.retrievedBy === 'admin' ? 'Added by admin' : 'AI Blueprint Discovery'}{e.reviewedBy ? ` · reviewed by ${e.reviewedBy}` : ''}</span>
        {actions}
      </div>
    </li>
  );
}

const STATES: FieldState[] = ['known', 'not-disclosed', 'not-applicable', 'needs-verification', 'unknown'];
const DISCLOSURE: Record<FieldState, string> = { known: 'Officially disclosed', 'not-disclosed': 'Not disclosed', 'not-applicable': 'Not applicable', 'needs-verification': 'Requires verification', unknown: 'Not found in official sources' };
const STATE_HINT: Record<FieldState, string> = {
  known: 'An official source states it. A source is required.', 'not-disclosed': 'The authority does not publish this. Never guess a value.', 'not-applicable': 'Does not apply to this examination.',
  'needs-verification': 'Still open. The version can’t be approved until this is settled.', unknown: 'You checked the official documentation and it doesn’t say.',
};

function NoteDialog({ v, r, onClose }: { v: BlueprintVersion; r: FieldRef; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const [note, setNote] = useState('');
  return (
    <Modal open onClose={onClose} title={`Reviewer note · ${r.label}`} icon="message" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!note.trim()} onClick={() => { if (applyVersion(v.id, (x) => addReviewNote(x, note, who(), r.path), 'Note added')) onClose(); }}>Add note</Button></>}>
      <Field label="Note" htmlFor="rn-n" required hint="Listed under Verification & review and in the change history."><Textarea id="rn-n" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

function CorrectDialog({ v, r, onClose }: { v: BlueprintVersion; r: FieldRef; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const certId = useCertId(v);
  const f = r.field;
  const [state, setState] = useState<FieldState>(f.state);
  const formats = r.path === 'rules.formatRules', isRange = isRangePath(r.path);
  const [val, setVal] = useState(formats ? ((f.value as FormatRule[] | null) ?? []).map((x) => `${x.format}: ${x.rule}`).join('\n') : formatValue(f.value));
  const r0 = isRange ? (f.value as NumberRange | null) : null;
  const [min, setMin] = useState(r0?.min?.toString() ?? ''), [max, setMax] = useState(r0?.max?.toString() ?? '');
  const [ev, setEv] = useState<string[]>(f.evidenceIds);
  const [note, setNote] = useState(f.state === 'needs-verification' ? '' : f.note ?? ''); // an open value’s note only says why it is open
  const numeric = isNumericPath(r.path);
  const list = LIST_PATHS.has(r.path);
  const n = (x: string) => (x.trim() === '' ? null : Number(x));
  const lines = val.split('\n').map((l) => l.trim()).filter(Boolean);
  const parsed = (): unknown => {
    if (isRange) return n(min) === null && n(max) === null ? null : { min: n(min), max: n(max) };
    if (val.trim() === '') return null;
    if (formats) return lines.map((l) => ({ format: l.slice(0, l.indexOf(':')).trim(), rule: l.slice(l.indexOf(':') + 1).trim() }));
    return numeric ? Number(val) : list ? val.split(',').map((x) => x.trim()).filter(Boolean) : val.trim();
  };
  const numBad = (numeric && val.trim() !== '' && !Number.isFinite(Number(val))) || (isRange && [min, max].some((x) => x.trim() !== '' && !Number.isFinite(Number(x)))) || (formats && lines.some((l) => !/^[^:]+:\s*\S/.test(l)));
  const save = () => {
    if (numBad) return;
    if (applyVersion(v.id, (x) => correctField(x, r.path, { state, value: state === 'known' || state === 'needs-verification' ? parsed() : null, evidenceIds: ev, note: note.trim() || undefined }, who()), `${r.label} corrected`)) onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Correct “${r.label}”`} icon="edit" size="lg" description="Record what the authority publishes. If it doesn’t publish this, say so instead of entering a value."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={numBad || (state === 'known' && ev.length === 0)}>Save correction</Button></>}>
      <div className="space-y-4">
        <Field label="Disclosure status" required>
          <RadioGroup name="state" value={state} onChange={(s) => setState(s as FieldState)} options={STATES.map((s) => ({ value: s, label: DISCLOSURE[s], hint: STATE_HINT[s] }))} />
        </Field>
        {(state === 'known' || state === 'needs-verification') && (
          <Field label={state === 'known' ? 'Official value' : 'Proposed value (optional)'} htmlFor="cv" hint={formats ? 'One rule per line, as “Format: rule”.' : isRange ? 'Fill in one or both. Leave “to” empty for “at least”.' : list ? 'Separate items with commas.' : undefined} error={numBad ? (formats ? 'Write each line as “Format: rule”.' : 'Enter a number.') : undefined} required={state === 'known'}>
            {isRange ? <span className="flex items-center gap-2 text-[13px] text-ink-2"><TextInput id="cv" aria-label="From" className="w-28" value={min} inputMode="decimal" onChange={(e) => setMin(e.target.value)} />to<TextInput aria-label="To" className="w-28" value={max} inputMode="decimal" onChange={(e) => setMax(e.target.value)} /></span>
              : formats ? <Textarea id="cv" rows={4} value={val} onChange={(e) => setVal(e.target.value)} />
              : numeric || list || String(val).length < 60 ? <TextInput id="cv" value={val} onChange={(e) => setVal(e.target.value)} inputMode={numeric ? 'decimal' : undefined} invalid={numBad} /> : <Textarea id="cv" rows={3} value={val} onChange={(e) => setVal(e.target.value)} />}
          </Field>
        )}
        <EvidencePicker certificationId={certId} value={ev} onChange={setEv} required={state === 'known'} />
        <Field label="Note" htmlFor="cn" optional hint="Saved to the change history."><Textarea id="cn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
/** Certification of a version or research result (sources are kept per certification). */
export function useCertId(v: BlueprintVersion | undefined) {
  const { blueprints, jobs } = useBp();
  return (blueprints.find((b) => b.versions.some((x) => x.id === v?.id))?.certificationId ?? jobs.find((j) => j.findings && j.findings.id === v?.id)?.certificationId) ?? '';
}

function EvidencePicker({ certificationId, value, onChange, required }: { certificationId: string; value: string[]; onChange: (ids: string[]) => void; required?: boolean }) {
  const { evidence } = useBp();
  const pool = evidence.filter((e) => e.certificationId === certificationId && e.verification !== 'rejected');
  const [adding, setAdding] = useState(false);
  return (
    <Field label="Supporting sources" required={required} hint="Statements from the authority’s own documentation.">
      <div>
        <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-control border border-line p-2">
          {pool.length === 0 && <p className="px-1 py-2 text-[13px] text-ink-3">No source recorded for this certification yet.</p>}
          {pool.map((e) => (
            <Checkbox key={e.id} checked={value.includes(e.id)} onChange={(c) => onChange(c ? [...value, e.id] : value.filter((x) => x !== e.id))}
              label={<span className="text-[13px]"><b className="font-medium">{e.reference}</b> · {e.title}</span>} description={e.statement} />
          ))}
        </div>
        {!adding ? <Button className="mt-2" size="sm" variant="ghost" leftIcon="plus" onClick={() => setAdding(true)}>Add official source</Button>
          : <div className="mt-2 rounded-control border border-line bg-surface-2 p-3"><SourceForm certificationId={certificationId} onCancel={() => setAdding(false)} onSaved={(e) => { onChange([...value, e.id]); setAdding(false); }} /></div>}
      </div>
    </Field>
  );
}

function AttachEvidenceDialog({ v, r, onClose }: { v: BlueprintVersion; r: FieldRef; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const certId = useCertId(v);
  const [ids, setIds] = useState<string[]>(r.field.evidenceIds);
  const added = ids.filter((x) => !r.field.evidenceIds.includes(x));
  return (
    <Modal open onClose={onClose} title={`Attach sources · ${r.label}`} icon="link" size="lg"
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
        <p className="text-[12px] text-ink-3">If neither source is right, use “Correct value or state…” instead and attach the correct source.</p>
      </div>
    </Modal>
  );
}
