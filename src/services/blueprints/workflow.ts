/* Blueprint verification workflow (Blueprint Milestone 1).

     Draft → AI Research Completed → Needs Review → Verified → Published
     (Rejected from any review stage; a newer Published version marks the previous one Superseded.)

   Pure functions over blueprint versions: each returns a new object and appends to the version's change history.
   The admin UI keeps the result in the browser's saved demo state; the JSON seed files are never written. */
import { demo } from '@/services/demoStore';
import type {
  BlueprintChange, BlueprintField, BlueprintStatus, BlueprintVersion, CertificationBlueprint, ChangeKind, FieldState, VerificationDecision,
} from '@/types/certifications';
import { isLocked } from './immutability';
import { completeDraft, displayField, fieldRefs, getField, isNumericPath, reviewable, setField } from './model';
import { publishBlockers, sourceReferencesOf, verifyBlockers } from './validation';
import type { SourceEvidence } from '@/types/certifications';

/* ---------------- ids ---------------- */
const SEQ = 'bp:seq';
export function nextId(prefix: string): string {
  const seq = (demo.get(SEQ) as Record<string, number> | undefined) ?? {};
  const n = (seq[prefix] ?? 0) + 1;
  demo.set(SEQ, { ...seq, [prefix]: n });
  return `${prefix}-${String(n).padStart(4, '0')}`;
}

export type Who = { actor: string; at: string };

const log = (v: BlueprintVersion, who: Who, kind: ChangeKind, extra: Partial<BlueprintChange> = {}): BlueprintVersion => ({
  ...v, updatedAt: who.at, history: [{ id: nextId('CH-ADM'), at: who.at, actor: who.actor, kind, ...extra }, ...v.history],
});
/** Appends a change-history entry without changing anything else (e.g. after a source review). */
export const recordChange = (v: BlueprintVersion, who: Who, kind: ChangeKind, extra: Partial<BlueprintChange> = {}) => log(v, who, kind, extra);
const show = (f?: BlueprintField<unknown>) => (f ? [displayField(f).text, displayField(f).proposed].filter(Boolean).join(' → proposed ') : '');

/* ---------------- field-level actions ---------------- */
export class WorkflowError extends Error {}
export const assertEditable = (v: BlueprintVersion) => { if (isLocked(v)) throw new WorkflowError(`${v.label} is ${v.status.toLowerCase()} and cannot be changed. Create a new version instead.`); };

export function verifyField(v: BlueprintVersion, path: string, who: Who, note?: string): BlueprintVersion {
  assertEditable(v);
  const f = getField(v, path);
  if (!f) throw new WorkflowError(`Unknown field ${path}`);
  if (f.origin === 'derived') throw new WorkflowError('Platform-derived values are recalculated, not verified.');
  if (f.verification === 'conflict') throw new WorkflowError('Resolve the source conflict first.');
  if (f.state === 'needs-verification') throw new WorkflowError('Record a final state with “Correct” before verifying.');
  if (f.state === 'known' && f.evidenceIds.length === 0) throw new WorkflowError('Attach official source evidence before verifying a known value.');
  const next = setField(v, path, (o) => ({ ...o, verification: 'human-verified', verifiedBy: who.actor, verifiedAt: who.at }));
  return log(next, who, 'field-verified', { field: path, to: show(f), note });
}

export function rejectField(v: BlueprintVersion, path: string, who: Who, reason: string): BlueprintVersion {
  assertEditable(v);
  const f = getField(v, path);
  if (!f) throw new WorkflowError(`Unknown field ${path}`);
  const next = setField(v, path, (o) => ({ ...o, verification: 'rejected', verifiedBy: who.actor, verifiedAt: who.at }));
  return log(next, who, 'field-rejected', { field: path, from: show(f), note: reason });
}

/** Takes back a verification or rejection, so the value has to be reviewed again. */
export function reopenField(v: BlueprintVersion, path: string, who: Who): BlueprintVersion {
  assertEditable(v);
  const f = getField(v, path);
  if (!f) throw new WorkflowError(`Unknown field ${path}`);
  if (f.verification !== 'human-verified' && f.verification !== 'rejected') throw new WorkflowError('This value has not been reviewed yet.');
  const next = setField(v, path, (o) => ({ ...o, verification: o.evidenceIds.length ? 'source-matched' : 'unverified', verifiedBy: undefined, verifiedAt: undefined }));
  return log(next, who, 'field-reopened', { field: path, from: show(f) });
}

export type Correction = { state: FieldState; value: unknown; evidenceIds: string[]; note?: string };

/** Admin correction: records a final state and value. Counts as a human decision on the field. */
export function correctField(v: BlueprintVersion, path: string, c: Correction, who: Who): BlueprintVersion {
  assertEditable(v);
  const f = getField(v, path);
  if (!f) throw new WorkflowError(`Unknown field ${path}`);
  if (c.state === 'known' && (c.value === null || c.value === '' || (Array.isArray(c.value) && !c.value.length))) throw new WorkflowError('A known value cannot be empty.');
  if (c.state === 'known' && !c.evidenceIds.length) throw new WorkflowError('A known value needs official source evidence. Unsupported values are not accepted.');
  if (isNumericPath(path) && c.state === 'known' && typeof c.value !== 'number') throw new WorkflowError('Enter a number.');
  const final = c.state !== 'needs-verification';
  let next = setField(v, path, (o) => ({
    ...o, state: c.state, value: c.state === 'known' || c.state === 'needs-verification' ? c.value : null, evidenceIds: c.evidenceIds,
    origin: 'admin-entry', note: c.note ?? (final && o.state === 'needs-verification' ? undefined : o.note), verification: final ? 'human-verified' : 'unverified',
    verifiedBy: final ? who.actor : undefined, verifiedAt: final ? who.at : undefined,
    conflict: o.conflict ? { ...o.conflict, resolvedAt: who.at, resolvedBy: who.actor } : undefined,
  }));
  if (path.endsWith('.weight') || path === 'parameters.totalQuestions') next = recomputeMockCounts(next);
  return log(next, who, 'field-corrected', { field: path, from: show(f), to: show(getField(next, path)), note: c.note });
}

export function resolveConflict(v: BlueprintVersion, path: string, candidate: number, who: Who, note: string): BlueprintVersion {
  assertEditable(v);
  const f = getField(v, path);
  const cand = f?.conflict?.candidates[candidate];
  if (!f || !cand) throw new WorkflowError('Conflict candidate not found.');
  const next = setField(v, path, (o) => ({
    ...o, state: cand.state, value: cand.value, evidenceIds: [...new Set([cand.evidenceId, ...o.evidenceIds])],
    verification: 'human-verified', verifiedBy: who.actor, verifiedAt: who.at, origin: 'admin-entry', note,
    conflict: o.conflict ? { ...o.conflict, resolvedAt: who.at, resolvedBy: who.actor } : undefined,
  }));
  return log(next, who, 'conflict-resolved', { field: path, to: show(getField(next, path)), note });
}

export function attachEvidence(v: BlueprintVersion, path: string, evidenceId: string, who: Who): BlueprintVersion {
  assertEditable(v);
  const f = getField(v, path);
  if (!f) throw new WorkflowError(`Unknown field ${path}`);
  if (f.evidenceIds.includes(evidenceId)) return v;
  const next = setField(v, path, (o) => ({ ...o, evidenceIds: [...o.evidenceIds, evidenceId] }));
  return log(next, who, 'evidence-attached', { field: path, to: evidenceId });
}

/** Recalculates the platform recommendation (weight × official total, or × 100 when the provider gives no total). */
export function recomputeMockCounts(v: BlueprintVersion): BlueprintVersion {
  const tq = v.parameters.totalQuestions;
  const total = tq.state === 'known' && typeof tq.value === 'number' ? tq.value : 100;
  const weights = v.domains.map((d) => (d.weight.state === 'known' ? Number(d.weight.value) : 0));
  const raw = weights.map((w) => (w / 100) * total);
  const counts = raw.map(Math.floor);
  let rest = Math.round(raw.reduce((a, b) => a + b, 0)) - counts.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest-- > 0) counts[i]++; });
  return {
    ...v, domains: v.domains.map((d, i) => ({
      ...d, recommendedMockQuestionCount: {
        ...d.recommendedMockQuestionCount, state: d.weight.state === 'known' ? 'known' : 'unknown', value: d.weight.state === 'known' ? counts[i] : null,
        note: `Platform recommendation: domain weight × ${total}${tq.state === 'known' ? ' official questions' : '-question mock (no official total)'}. Not an official figure.`,
      },
    })),
  };
}

/* ---------------- version-level transitions ---------------- */
const ALLOWED: Record<BlueprintStatus, BlueprintStatus[]> = {
  Draft: ['AI Research Completed', 'Needs Review'],
  'AI Research Completed': ['Needs Review', 'Rejected'],
  'Needs Review': ['Verified', 'Rejected', 'Draft'],
  Verified: ['Published', 'Rejected', 'Needs Review'],
  Published: ['Superseded'],
  Rejected: ['Draft'],
  Superseded: [],
};
export const canTransition = (from: BlueprintStatus, to: BlueprintStatus) => ALLOWED[from].includes(to);

const ACTION: Partial<Record<BlueprintStatus, VerificationDecision['action']>> = {
  'Needs Review': 'submitted-for-review', Verified: 'verified', Published: 'published', Rejected: 'rejected', Draft: 'returned-to-draft',
};

/** Demo-only "Force Approve?" override: marks every reviewable field human-verified (and any open conflict resolved)
 *  without changing its disclosure state or value. Approving with `transition(..., force: true)` alone only skips the
 *  blocker check here — Academy exam creation runs its own, separate "not verified" check on individual fields
 *  (services/examTemplates/validation.ts), so without this a force-approved, published version would still show as
 *  "no published template" to Academies. Real structural problems (missing domains, bad numbers, unofficial
 *  sources) are untouched and still block publishing normally. */
export function forceVerifyAll(v: BlueprintVersion, who: Who): BlueprintVersion {
  let next = v;
  for (const r of fieldRefs(v).filter(reviewable)) {
    if (r.field.verification === 'human-verified') continue;
    next = setField(next, r.path, (o) => ({
      ...o, verification: 'human-verified', verifiedBy: who.actor, verifiedAt: who.at,
      conflict: o.conflict ? { ...o.conflict, resolvedAt: who.at, resolvedBy: who.actor } : o.conflict,
    }));
  }
  return log(next, who, 'review-note', { note: 'Forced verification — demo override, fields were not individually reviewed' });
}

/** `force` skips the verify/publish blocker checks (demo-only "Force Approve?" override — temporary). */
export function transition(v: BlueprintVersion, to: BlueprintStatus, who: Who, evidence: SourceEvidence[], note?: string, force?: boolean): BlueprintVersion {
  if (!canTransition(v.status, to)) throw new WorkflowError(`A ${v.status} version cannot move to ${to}.`);
  if (!force && to === 'Verified') { const b = verifyBlockers(v, evidence); if (b.length) throw new WorkflowError(b[0]); }
  if (!force && to === 'Published') { const b = publishBlockers(v, evidence); if (b.length) throw new WorkflowError(b[0]); }
  if (to === 'Rejected' && !note?.trim()) throw new WorkflowError('Give a reason for the rejection.');
  const action = ACTION[to];
  const verification = {
    ...v.verification,
    reviewer: to === 'Verified' ? who.actor : v.verification.reviewer,
    verifiedAt: to === 'Verified' ? who.at : v.verification.verifiedAt,
    publishedAt: to === 'Published' ? who.at : v.verification.publishedAt,
    ...(to === 'Published' ? { publishedBy: who.actor } : {}),
    rejectedReason: to === 'Rejected' ? note ?? null : to === 'Draft' ? null : v.verification.rejectedReason,
    decisions: action ? [{ id: nextId('DEC'), at: who.at, by: who.actor, action, note }, ...v.verification.decisions] : v.verification.decisions,
  };
  // Publishing freezes the cited evidence with the version, so later edits to the evidence records can't change it.
  const frozen = to === 'Published' ? { sourceReferences: structuredClone(sourceReferencesOf(v, evidence)) } : {};
  return log({ ...v, ...frozen, status: to, verification }, who, 'status-changed', { from: v.status, to, note });
}

/** Publishes a verified version; the previously published version of the same blueprint becomes Superseded. */
export function publish(bp: CertificationBlueprint, versionId: string, who: Who, evidence: SourceEvidence[]): CertificationBlueprint {
  const target = bp.versions.find((x) => x.id === versionId);
  if (!target) throw new WorkflowError('Version not found.');
  const published = transition(target, 'Published', who, evidence);
  return {
    ...bp, publishedVersionId: versionId, updatedAt: who.at, updatedBy: who.actor,
    versions: bp.versions.map((x) => (x.id === versionId ? published : x.status === 'Published' ? transition(x, 'Superseded', who, evidence, `Superseded by ${target.label}`) : x)),
  };
}

/** Starts a new Draft version from an existing one. Values and evidence are kept; every human verification is reset. */
export function createVersion(bp: CertificationBlueprint, fromId: string, label: string, versionNumber: string, who: Who, changeSummary?: string): { bp: CertificationBlueprint; version: BlueprintVersion } {
  const from = bp.versions.find((x) => x.id === fromId);
  if (!from) throw new WorkflowError('Version not found.');
  const id = nextId(`BPV-${bp.id.replace(/^BP-/, '')}`);
  const reset = <T,>(f: BlueprintField<T>): BlueprintField<T> => ({
    ...f, verification: f.origin === 'derived' ? f.verification : f.evidenceIds.length ? 'source-matched' : 'unverified', verifiedBy: undefined, verifiedAt: undefined,
  });
  const mapGroup = <O extends object>(o: O): O => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, reset(f as BlueprintField<unknown>)])) as O;
  const version: BlueprintVersion = completeDraft({
    ...structuredClone(from), sourceReferences: undefined, changeSummary, id, label, versionNumber, status: 'Draft', supersedesVersionId: from.id, discoveryJobId: null, createdAt: who.at, updatedAt: who.at,
    identity: mapGroup(from.identity), parameters: mapGroup(from.parameters), rules: mapGroup(from.rules),
    domains: from.domains.map((d) => ({ ...d, id: `${d.id}-${id}`, weight: reset(d.weight), description: reset(d.description), ...(d.weightRange && { weightRange: reset(d.weightRange) }), ...(d.questionAllocation && { questionAllocation: reset(d.questionAllocation) }) })),
    ...(from.sections && { sections: from.sections.map((s) => ({ ...s, durationMinutes: reset(s.durationMinutes), domainIds: s.domainIds.map((d) => `${d}-${id}`) })) }),
    verification: { reviewer: null, verifiedAt: null, publishedAt: null, rejectedReason: null, decisions: [] },
    history: [{ id: nextId('CH-ADM'), at: who.at, actor: who.actor, kind: 'version-created', from: from.label, to: label, note: 'Values and evidence copied; all human verifications reset.' }],
  });
  return { bp: { ...bp, updatedAt: who.at, updatedBy: who.actor, versions: [version, ...bp.versions] }, version };
}

/* ---------------- template records ---------------- */
/** A new template for a certification, without versions. */
export const newTemplate = (id: string, certificationId: string, title: string, who: Who): CertificationBlueprint => ({
  id, certificationId, templateCode: id.replace(/^BP-/, 'TPL-'), title, description: '', createdAt: who.at, updatedAt: who.at, createdBy: who.actor, updatedBy: who.actor, publishedVersionId: null, versions: [],
});
/** Archived templates keep every version but can't be used for new examinations. Existing examinations are unaffected. */
export const archiveTemplate = (bp: CertificationBlueprint, who: Who): CertificationBlueprint => ({ ...bp, archivedAt: who.at, updatedAt: who.at, updatedBy: who.actor });
export const restoreTemplate = (bp: CertificationBlueprint, who: Who): CertificationBlueprint => ({ ...bp, archivedAt: null, updatedAt: who.at, updatedBy: who.actor });

/* ---------------- comparison ---------------- */
export type CompareRow = { area: 'Identity' | 'Parameters' | 'Rules' | 'Domains'; label: string; a: string; b: string; changed: boolean };

export function compareVersions(a: BlueprintVersion, b: BlueprintVersion): CompareRow[] {
  const text = (f?: BlueprintField<unknown>) => (f ? show(f) : '—');
  const ra = fieldRefs(a), rb = fieldRefs(b).filter((r) => !ra.some((x) => x.path === r.path));
  const rows: CompareRow[] = [...ra, ...rb].filter((r) => r.group !== 'domains').map((r) => {
    const fa = getField(a, r.path), fb = getField(b, r.path);
    const area = r.group === 'identity' ? 'Identity' : r.group === 'rules' ? 'Rules' : 'Parameters';
    return { area, label: r.label, a: text(fa), b: text(fb), changed: text(fa) !== text(fb) };
  });
  const codes = [...new Set([...a.domains.map((d) => d.code), ...b.domains.map((d) => d.code)])];
  for (const code of codes) {
    const da = a.domains.find((d) => d.code === code), db = b.domains.find((d) => d.code === code);
    const fmt = (d?: BlueprintVersion['domains'][number]) => (d ? `${d.name} · ${text(d.weight)}${d.weight.state === 'known' ? '%' : ''} · ${d.topics.length} topics` : '—');
    rows.push({ area: 'Domains', label: `Domain ${code}`, a: fmt(da), b: fmt(db), changed: fmt(da) !== fmt(db) });
  }
  return rows;
}
