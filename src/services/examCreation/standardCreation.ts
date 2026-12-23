/* Academy initiative · Milestone 5 · Rules of the Academy's Standard Certification creation workflow:
   authority → certification → published template version → mock details → draft.
   Eligibility is decided by validateTemplateSelection() (Milestone 3) and the draft is built by
   createExamFromBlueprint(); this module only connects them and re-checks everything when the draft is saved. */
import { DEMO_REVIEWER } from './demoPublication';
import { readBlueprintCatalogue, readBlueprintStore, type CatalogueEntry } from './catalogue';
import { ExamCreationError, createExamFromBlueprint, mockSettingIssues, officialNumber, snapshotBlueprint, type BlueprintSelection, type MockSettings } from './createExamFromBlueprint';
import { isSelectable, validateTemplateSelection, type TemplateSelection } from '@/services/examTemplates/validation';
import type { BlueprintVersion, CertificationAuthority } from '@/types/certifications';
import type { Availability, Config, Eligibility, OfficialBlueprintSnapshot } from '@/types/vendorExaminations';

/* ---------------- choices ---------------- */
export type AuthorityChoice = { authority: CertificationAuthority; active: boolean; certifications: number; withTemplate: number };
const active = (status: string) => status === 'Active';

/** Authorities for step 1. Fictional samples are left out; inactive ones are listed but cannot be selected. */
export function authorityChoices(): AuthorityChoice[] {
  const { entries } = readBlueprintCatalogue();
  return readBlueprintStore().providers.filter((a) => !a.illustrative && a.status !== 'Retired').map((authority) => {
    const own = entries.filter((e) => e.certification.providerId === authority.id);
    return { authority, active: active(authority.status), certifications: own.length, withTemplate: own.filter(eligibleVersion).length };
  });
}
/** Certifications of one authority for step 2, never those of another. */
export const certificationChoices = (authorityId: string): CatalogueEntry[] => readBlueprintCatalogue().entries.filter((e) => e.certification.providerId === authorityId);

export const selectionOf = (e: CatalogueEntry, versionId: string): TemplateSelection => ({ authorityId: e.certification.providerId, certificationId: e.certification.id, templateId: e.blueprint?.id ?? '', templateVersionId: versionId });
/** The version of a certification's template that may be used for a new examination, or null. */
export function eligibleVersion(e: CatalogueEntry): BlueprintVersion | null {
  return e.published && isSelectable(validateTemplateSelection(selectionOf(e, e.published.id), readBlueprintStore())) ? e.published : null;
}
/** True when the prototype control, not a person, reviewed the version. */
export const reviewWasSimulated = (v: BlueprintVersion) => v.verification.publishedBy === DEMO_REVIEWER || v.verification.decisions.some((d) => d.by === DEMO_REVIEWER);

/* ---------------- the selected version, re-read every time ---------------- */
/** Short fingerprint of the official content, used to notice a change between review and saving. */
export function contentKey(s: OfficialBlueprintSnapshot): string {
  const text = JSON.stringify({ ...s, capturedAt: '' }); let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${h.toString(36)}`;
}
export type CheckedSelection = { problems: string[]; sel: BlueprintSelection | null; snapshot: OfficialBlueprintSnapshot | null };

/** Reads the catalogue again and says whether the selection may still be used. It never picks another version. */
export function checkSelection(s: TemplateSelection, at: string, reviewedKey?: string): CheckedSelection {
  const cat = readBlueprintStore();
  const problems = validateTemplateSelection(s, cat).filter((i) => i.severity === 'error').map((i) => i.message);
  const certification = cat.certifications.find((c) => c.id === s.certificationId), blueprint = cat.blueprints.find((t) => t.id === s.templateId), version = blueprint?.versions.find((v) => v.id === s.templateVersionId);
  if (!certification || !blueprint || !version) return { problems, sel: null, snapshot: null };
  const sel: BlueprintSelection = { certification, provider: cat.providers.find((p) => p.id === s.authorityId), blueprint, version, evidence: cat.evidence };
  const snapshot = snapshotBlueprint(sel, at);
  if (reviewedKey !== undefined && contentKey(snapshot) !== reviewedKey) problems.push('The examination template changed after you selected it. Select it again and review the current values.');
  return { problems, sel, snapshot };
}

/* ---------------- Academy information ---------------- */
export type MockExamInfo = {
  name: string;
  /** Only the Academy sees it. */
  internal: string;
  /** Empty = the standard text. */
  desc: string; instructions: string;
  availability: Availability; eligibility: Eligibility['mode'];
};
export type InfoIssues = Partial<Record<'name' | 'desc' | 'start' | 'end', string>>;
export function mockInfoIssues(i: MockExamInfo): InfoIssues {
  const a = i.availability, out: InfoIssues = {};
  if (!i.name.trim()) out.name = 'Enter a name for the mock examination.';
  else if (i.name.trim().length > 120) out.name = 'Keep the name under 120 characters.';
  if (a.mode === 'scheduled' && !a.start) out.start = 'Choose a start date and time.';
  if (a.mode === 'scheduled' && a.start && a.end && a.end <= a.start) out.end = 'The end must be after the start.';
  return out;
}

/* ---------------- draft ---------------- */
export type StandardDraftRequest = { selection: TemplateSelection; reviewedKey: string; mock: MockSettings; info: MockExamInfo; base: Config; at: string; takenCodes: string[] };

/** Builds the configuration of the draft, or explains why it can't. The review step shows this same configuration. */
export function createStandardExam(r: StandardDraftRequest): Config {
  const { problems, sel, snapshot } = checkSelection(r.selection, r.at, r.reviewedKey);
  if (problems.length || !sel || !snapshot) throw new ExamCreationError(problems.join(' ') || 'The examination template is not available.');
  const issues = [...Object.values(mockInfoIssues(r.info)), ...mockSettingIssues(snapshot, r.mock)];
  if (issues.length) throw new ExamCreationError(issues.join(' '));
  const own = r.info.instructions.trim();
  const base = own ? { ...r.base, basic: { ...r.base.basic, instructions: own } } : r.base;
  const cfg = createExamFromBlueprint(sel, r.mock, base, { at: r.at, takenCodes: r.takenCodes });
  const desc = r.info.desc.trim(), provider = snapshot.provider.replace(/\.$/, '');
  const out: Config = {
    ...cfg,
    basic: { ...cfg.basic, name: r.info.name.trim(), desc: desc ? `${desc}\n\nThis is an independent practice examination: it is not the official examination and is not endorsed by ${provider}.` : cfg.basic.desc },
    availability: structuredClone(r.info.availability),
    eligibility: { ...cfg.eligibility, mode: r.info.eligibility },
    certification: { ...cfg.certification!, ...(r.info.internal.trim() && { internalDescription: r.info.internal.trim() }) },
  };
  const m = out.certification!, s = m.officialBlueprintSnapshot;
  if (!s || contentKey(s) !== r.reviewedKey || m.authorityId !== r.selection.authorityId || m.certificationId !== r.selection.certificationId || m.blueprintId !== r.selection.templateId || m.blueprintVersion !== r.selection.templateVersionId)
    throw new ExamCreationError('The template snapshot could not be created correctly. No draft was saved.');
  return out;
}

/* ---------------- after creation ---------------- */
/** Keeps the template reference and snapshot of a Standard Certification examination through any later edit. */
export function keepTemplateSnapshot(before: Config, after: Config): Config {
  const m = before.certification;
  if (m?.creationMode !== 'standard' || !m.officialBlueprintSnapshot) return after;
  const { creationMode, certificationId, authorityId, blueprintId, blueprintVersion, officialBlueprintSnapshot } = m;
  return { ...after, certification: { ...(after.certification ?? m), creationMode, certificationId, authorityId, blueprintId, blueprintVersion, officialBlueprintSnapshot } };
}

/** Settings the template decides, so the examination editor shows them read-only. All false for Custom Certification. */
export function templateLocks(c: Config): { structure: boolean; duration: boolean } {
  const m = c.certification, s = m?.officialBlueprintSnapshot;
  if (m?.creationMode !== 'standard' || !s) return { structure: false, duration: false };
  return { structure: true, duration: m.mockConfigurationOverrides?.format === 'full' && officialNumber(s.parameters.durationMinutes) !== null };
}

/** Question selection starts as pending: a template never supplies questions. */
export const questionSelectionPending = (c: Config) => !c.items.length && !Object.values(c.certification?.domainPlan?.methods ?? {}).includes('random');
