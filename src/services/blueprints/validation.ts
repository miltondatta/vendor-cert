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
   7. Only Published versions can be selected by Academies. */
import type { BlueprintVersion, CertificationBlueprint, SourceEvidence } from '@/types/certifications';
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

export function versionIssues(v: BlueprintVersion, evidence: SourceEvidence[]): Issue[] {
  const issues: Issue[] = [];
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
  return [...new Set([...fieldRefs(v).flatMap((r) => r.field.evidenceIds), ...v.domainsEvidenceIds, ...v.domains.flatMap((d) => d.topicsEvidenceIds)])];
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
  out.push(...versionIssues(v, evidence).filter((i) => i.severity === 'error').map((e) => e.message));
  return out;
}

/** Versions an Academy may select when configuring an examination: Published only. */
export function academySelectableVersions(blueprints: CertificationBlueprint[]): BlueprintVersion[] {
  return blueprints.flatMap((b) => b.versions.filter((v) => v.status === 'Published'));
}
