/* Blueprint validation rules (Blueprint Milestone 1). Pure functions used by the admin UI, the workflow and the
   demo-data validation suite.

   Rules:
   1. A blueprint never contains exam questions, answer options or answer keys.
   2. A value in the "known" state must cite at least one piece of source evidence that is not rejected
      (platform-derived values are exempt; they are recalculated, never presented as official).
   3. Every cited evidence id must exist.
   4. Numeric fields hold a number or null.
   5. When every domain weight is known, the weights total 100.
   6. Verification requires every reviewable field to be human-verified, no open conflict, no "needs verification"
      state left, and every cited source statement to be reviewed.
   7. Only Published versions can be selected by Academies.
   8. The official numbers agree with each other (structureIssues). Undisclosed numbers are never checked or assumed. */
import type { BlueprintField, BlueprintVersion, CertificationBlueprint, NumberRange, SourceEvidence } from '@/types/certifications';
import { NUMERIC_PATHS, fieldRefs, reviewable } from './model';

const FORBIDDEN_KEYS = ['question', 'questions', 'questionText', 'stem', 'options', 'choices', 'answer', 'answers', 'correctAnswer', 'answerKey', 'distractors', 'explanation', 'rationale'];

/** Paths of any key that would hold exam question content. Empty when the object is clean. */
export function findQuestionContent(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((x, i) => findQuestionContent(x, `${path}[${i}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => [
      ...(FORBIDDEN_KEYS.includes(k) ? [`${path ? `${path}.` : ''}${k}`] : []),
      ...findQuestionContent(v, path ? `${path}.${k}` : k),
    ]);
  }
  return [];
}

export type Issue = { path: string; severity: 'error' | 'warning'; message: string };

/** The evidence a version relies on: its frozen copy once published, the live records before that. */
export const sourceReferencesOf = (v: BlueprintVersion, evidence: SourceEvidence[]): SourceEvidence[] => {
  if (v.sourceReferences) return v.sourceReferences;
  const cited = new Set(citedEvidenceIds(v));
  return evidence.filter((e) => cited.has(e.id));
};

const num = (f?: BlueprintField<number>) => (f?.state === 'known' && typeof f.value === 'number' ? f.value : null);
const range = (f?: BlueprintField<NumberRange>) => (f?.state === 'known' ? f.value : null);

/** Consistency of the numbers the authority states. A number that isn't disclosed is skipped, never treated as zero. */
export function structureIssues(v: BlueprintVersion): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, message: string) => out.push({ path, severity: 'error', message });
  const p = v.parameters;
  for (const k of ['durationMinutes', 'totalQuestions', 'sectionCount'] as const) { const n = num(p[k]); if (n !== null && (!Number.isInteger(n) || n < 1)) err(`parameters.${k}`, `${k} must be a whole number above 0 (now ${n}).`); }
  for (const k of ['scoredQuestions', 'unscoredQuestions'] as const) { const n = num(p[k]); if (n !== null && (!Number.isInteger(n) || n < 0)) err(`parameters.${k}`, `${k} must be a whole number (now ${n}).`); }
  const total = num(p.totalQuestions), scored = num(p.scoredQuestions), unscored = num(p.unscoredQuestions);
  if (total !== null && scored !== null && unscored !== null && scored + unscored !== total) err('parameters.totalQuestions', `Scored (${scored}) and unscored (${unscored}) questions don’t add up to ${total}.`);
  else if (total !== null && Math.max(scored ?? 0, unscored ?? 0) > total) err('parameters.totalQuestions', `Scored or unscored questions exceed the total of ${total}.`);
  const badRange = (r: NumberRange) => (r.min === null && r.max === null) || (r.min !== null && r.min < 0) || (r.min !== null && r.max !== null && r.min > r.max);
  const tr = range(p.totalQuestionsRange);
  if (tr && badRange(tr)) err('parameters.totalQuestionsRange', 'The question count range is not valid.');
  else if (tr && total !== null && ((tr.min !== null && total < tr.min) || (tr.max !== null && total > tr.max))) err('parameters.totalQuestions', `The total of ${total} is outside the official range.`);

  const ds = v.domains;
  const dup = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
  for (const id of dup(ds.map((d) => d.id))) err('domains', `Domain ${id} is listed twice.`);
  const weights = ds.map((d) => num(d.weight));
  ds.forEach((d, i) => {
    const w = weights[i], r = range(d.weightRange), a = num(d.questionAllocation);
    if (w !== null && (w <= 0 || w > 100)) err(`domains.${d.id}.weight`, `${d.code} ${d.name}: a weight must be above 0 and at most 100 (now ${w}).`);
    if (r && (badRange(r) || (r.max ?? 0) > 100)) err(`domains.${d.id}.weightRange`, `${d.code} ${d.name}: the weight range is not valid.`);
    if (a !== null && (!Number.isInteger(a) || a < 0)) err(`domains.${d.id}.questionAllocation`, `${d.code} ${d.name}: the question allocation must be a whole number.`);
  });
  const stated = weights.reduce<number>((n, w) => n + (w ?? 0), 0);
  if (weights.includes(null) && stated > 100.01) err('domains', `The stated domain weights already total ${stated}%.`);
  const ranges = ds.map((d) => range(d.weightRange));
  if (ds.length && ranges.every((r) => r && r.min !== null && r.max !== null)) {
    const lo = ranges.reduce((n, r) => n + r!.min!, 0), hi = ranges.reduce((n, r) => n + r!.max!, 0);
    if (lo > 100 || hi < 100) err('domains', `The domain weight ranges (${lo}–${hi}%) can’t total 100%.`);
  }
  const alloc = ds.map((d) => num(d.questionAllocation));
  const sum = alloc.reduce<number>((n, a) => n + (a ?? 0), 0);
  if (total !== null && alloc.some((a) => a !== null) && (alloc.includes(null) ? sum > total : sum !== total)) err('domains', `Domain question allocations total ${sum}, but the examination has ${total} questions.`);

  const ss = v.sections ?? [];
  for (const x of dup(ss.map((s) => s.id))) err('sections', `Section ${x} is listed twice.`);
  for (const x of dup(ss.map((s) => String(s.order)))) err('sections', `Two sections have position ${x}.`);
  for (const s of ss) for (const d of s.domainIds) if (!ds.some((x) => x.id === d)) err(`sections.${s.id}`, `${s.name} refers to domain ${d}, which is not in this version.`);
  const count = num(p.sectionCount);
  if (ss.length && count !== null && count !== ss.length) err('sections', `${ss.length} sections are described, but the official number is ${count}.`);
  const minutes = ss.reduce((n, s) => n + (num(s.durationMinutes) ?? 0), 0), duration = num(p.durationMinutes);
  if (duration !== null && minutes > duration) err('sections', `Section durations total ${minutes} minutes, more than the examination’s ${duration}.`);
  return out;
}

export function versionIssues(v: BlueprintVersion, live: SourceEvidence[]): Issue[] {
  // A published version is judged by the evidence it was published with.
  const evidence = v.sourceReferences ?? live;
  const issues: Issue[] = structureIssues(v);
  const byId = new Map(evidence.map((e) => [e.id, e]));
  for (const p of findQuestionContent(v)) issues.push({ path: p, severity: 'error', message: 'Blueprints must not contain exam question content.' });
  for (const r of fieldRefs(v)) {
    const f = r.field;
    for (const id of f.evidenceIds) if (!byId.has(id)) issues.push({ path: r.path, severity: 'error', message: `Evidence ${id} does not exist.` });
    const live = f.evidenceIds.filter((id) => byId.get(id) && byId.get(id)!.verification !== 'rejected');
    if (f.state === 'known' && f.origin !== 'derived' && live.length === 0) issues.push({ path: r.path, severity: 'error', message: `${r.label}: a known value needs official source evidence.` });
    if (f.state !== 'known' && f.state !== 'needs-verification' && f.value !== null) issues.push({ path: r.path, severity: 'warning', message: `${r.label}: “${f.state}” fields should not hold a value.` });
    if (NUMERIC_PATHS.has(r.path) && f.value !== null && typeof f.value !== 'number') issues.push({ path: r.path, severity: 'error', message: `${r.label} must be a number or empty.` });
    if (f.verification === 'conflict') issues.push({ path: r.path, severity: 'warning', message: `${r.label}: sources conflict.` });
  }
  if (v.domains.length && v.domains.every((d) => d.weight.state === 'known')) {
    const total = v.domains.reduce((n, d) => n + Number(d.weight.value ?? 0), 0);
    if (Math.abs(total - 100) > 0.01) issues.push({ path: 'domains', severity: 'error', message: `Domain weights total ${total}%, not 100%.` });
  }
  return issues;
}

/** Evidence cited anywhere in the version. */
export function citedEvidenceIds(v: BlueprintVersion): string[] {
  return [...new Set([...fieldRefs(v).flatMap((r) => r.field.evidenceIds), ...v.domainsEvidenceIds, ...(v.sections ?? []).flatMap((s) => s.evidenceIds), ...v.domains.flatMap((d) => d.topicsEvidenceIds)])];
}

export function verifyBlockers(v: BlueprintVersion, evidence: SourceEvidence[]): string[] {
  const out: string[] = [];
  if (v.status !== 'Needs Review') out.push(`Status must be “Needs Review” (now “${v.status}”).`);
  const refs = fieldRefs(v).filter(reviewable);
  const notVerified = refs.filter((r) => r.field.verification !== 'human-verified');
  if (notVerified.length) out.push(`${notVerified.length} field${notVerified.length > 1 ? 's are' : ' is'} not human-verified.`);
  const nv = refs.filter((r) => r.field.state === 'needs-verification');
  if (nv.length) out.push(`${nv.length} field${nv.length > 1 ? 's are' : ' is'} still “Needs verification” — record a final state (known, unknown, not disclosed or not applicable).`);
  const conflicts = refs.filter((r) => r.field.verification === 'conflict');
  if (conflicts.length) out.push(`${conflicts.length} source conflict${conflicts.length > 1 ? 's' : ''} unresolved.`);
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const unreviewed = citedEvidenceIds(v).filter((id) => byId.get(id)?.verification !== 'human-verified' && byId.get(id)?.verification !== 'rejected');
  if (unreviewed.length) out.push(`${unreviewed.length} cited source statement${unreviewed.length > 1 ? 's have' : ' has'} not been reviewed.`);
  const errors = versionIssues(v, evidence).filter((i) => i.severity === 'error');
  if (errors.length) out.push(...errors.map((e) => e.message));
  return out;
}

export function publishBlockers(v: BlueprintVersion, evidence: SourceEvidence[]): string[] {
  const out: string[] = [];
  if (v.status !== 'Verified') out.push(`Only Verified versions can be published (now “${v.status}”).`);
  if (!v.domains.length) out.push('The version has no domains.');
  out.push(...versionIssues(v, evidence).filter((i) => i.severity === 'error').map((e) => e.message));
  return out;
}

/** The version Academies can use: the template's published version, unless the template is archived. */
export function publishedVersionOf(bp: CertificationBlueprint | null | undefined): BlueprintVersion | null {
  if (!bp || bp.archivedAt) return null;
  const v = bp.versions.find((x) => x.id === bp.publishedVersionId);
  return v && v.status === 'Published' ? v : null;
}

/** Versions an Academy may select when configuring an examination: Published only. */
export function academySelectableVersions(blueprints: CertificationBlueprint[]): BlueprintVersion[] {
  return blueprints.flatMap((b) => b.versions.filter((v) => v.status === 'Published'));
}
