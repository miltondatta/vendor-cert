/* Blueprint initiative · Milestone 2 · Prototype control only.
   The seed has no published blueprint, because nobody has reviewed the researched fields yet (Milestone 1 policy).
   To demonstrate Standard Certification creation, a reviewer can simulate Platform Admin's review of one version.
   This runs the real Milestone 1 workflow (field verification, source review, Verified, Published) and records the
   actor as a simulated reviewer, so the change history shows it was not a real human review. Fields still marked
   "Needs verification", and values on which official sources disagree, are recorded as "Unknown" (no official value),
   never given an invented value.
   It writes only the browser demo store; the JSON seed files are never changed. */
import { BLUEPRINTS0, EVIDENCE0 } from '@/data/domain/certifications';
import { citedEvidenceIds, correctField, fieldRefs, publish, reviewable, transition, verifyField, WorkflowError } from '@/services/blueprints';
import { readKeep, writeKeep } from '@/services/workflows/keepRepository';
import type { CertificationBlueprint, SourceEvidence } from '@/types/certifications';
import { BP_STORE } from './catalogue';

export const DEMO_REVIEWER = 'Simulated platform reviewer (prototype control)';
/** Versions the prototype control can publish. */
export const DEMO_PUBLISHABLE: readonly string[] = ['BPV-CCNA-20', 'BPV-PMP-2026'];

export function simulatePlatformPublication(versionId: string, at: string): CertificationBlueprint {
  const blueprints = readKeep<CertificationBlueprint[]>(BP_STORE.blueprints, () => BLUEPRINTS0);
  let evidence = readKeep<SourceEvidence[]>(BP_STORE.evidence, () => EVIDENCE0);
  const bp = blueprints.find((b) => b.versions.some((v) => v.id === versionId));
  if (!bp) throw new WorkflowError('Version not found.');
  let v = bp.versions.find((x) => x.id === versionId)!;
  if (v.status === 'Published') return bp;
  const who = { actor: DEMO_REVIEWER, at };
  if (v.status === 'Draft' || v.status === 'AI Research Completed') v = transition(v, 'Needs Review', who, evidence, 'Simulated review (prototype control)');
  for (const r of fieldRefs(v).filter(reviewable)) {
    const f = r.field;
    if (f.verification === 'human-verified') continue;
    // The control never decides which source is right: a disputed value is left without an official value.
    if (f.verification === 'conflict') v = correctField(v, r.path, { state: 'unknown', value: null, evidenceIds: f.evidenceIds, note: 'Simulated review: the official sources disagree; recorded as Unknown.' }, who);
    else if (f.state === 'needs-verification') v = correctField(v, r.path, { state: 'unknown', value: null, evidenceIds: f.evidenceIds, note: 'Simulated review: no official value confirmed; recorded as Unknown.' }, who);
    else v = verifyField(v, r.path, who, 'Simulated review (prototype control)');
  }
  const cited = new Set(citedEvidenceIds(v));
  evidence = evidence.map((e) => (cited.has(e.id) && e.verification !== 'rejected' && e.verification !== 'human-verified' ? { ...e, verification: 'human-verified', reviewedBy: DEMO_REVIEWER, reviewedAt: at } : e));
  v = transition(v, 'Verified', who, evidence, 'Simulated review (prototype control)');
  const next = publish({ ...bp, versions: bp.versions.map((x) => (x.id === v.id ? v : x)) }, v.id, who, evidence);
  writeKeep(BP_STORE.evidence, evidence);
  writeKeep(BP_STORE.blueprints, blueprints.map((b) => (b.id === next.id ? next : b)));
  return next;
}
