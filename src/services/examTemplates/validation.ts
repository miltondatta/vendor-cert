/* Checks for choosing a Standard Examination Template (Academy initiative · Milestone 3). Pure functions, no screens. */
import { fieldRefs, reviewable } from '@/services/blueprints/model';
import { publishBlockers, publishedVersionOf, sourceReferencesOf, verifyBlockers, versionIssues, type Issue } from '@/services/blueprints/validation';
import type { BlueprintVersion, Certification, CertificationAuthority, CertificationBlueprint, SourceEvidence } from '@/types/certifications';

export type Catalogue = { providers: CertificationAuthority[]; certifications: Certification[]; blueprints: CertificationBlueprint[]; evidence: SourceEvidence[] };
export type TemplateSelection = { authorityId: string; certificationId: string; templateId: string; templateVersionId: string };

export type SelectionIssueCode =
  | 'authority-missing' | 'authority-inactive' | 'authority-illustrative' | 'certification-missing' | 'certification-authority-mismatch' | 'certification-inactive'
  | 'template-missing' | 'template-certification-mismatch' | 'template-archived' | 'version-missing' | 'version-not-published' | 'version-expired'
  | 'not-verified' | 'disclosure-missing' | 'source-not-official' | 'structure' | 'not-recorded';
export type SelectionIssue = Issue & { code: SelectionIssueCode };

/** True when the page belongs to the authority itself. Practice-question sites and other third parties never qualify. */
export function isOfficialSource(url: string, authority: Pick<CertificationAuthority, 'officialDomains'>): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && authority.officialDomains.some((d) => hostname === d || hostname.endsWith(`.${d}`));
  } catch { return false; }
}

const STATES = ['known', 'unknown', 'not-disclosed', 'not-applicable', 'needs-verification'];
/** Rules an older published version may not have recorded. Reported so nobody reads the gap as "no restriction". */
const LATER_FIELDS = [['rules', 'reviewRules'], ['rules', 'sectionProgression'], ['rules', 'negativeMarking'], ['rules', 'randomizationRestrictions'], ['rules', 'formatRestrictions'], ['rules', 'otherConditions']] as const;

/** Content of one version: structure, disclosure states, verification and official sources. */
export function templateVersionIssues(v: BlueprintVersion, authority: CertificationAuthority, evidence: SourceEvidence[]): SelectionIssue[] {
  const out: SelectionIssue[] = versionIssues(v, evidence).map((i) => ({ ...i, code: 'structure' }));
  const add = (code: SelectionIssueCode, path: string, message: string, severity: Issue['severity'] = 'error') => out.push({ code, path, severity, message });
  if (!v.domains.length) add('structure', 'domains', 'The version has no domains.');
  const sources = sourceReferencesOf(v, evidence);
  for (const r of fieldRefs(v)) {
    if (!STATES.includes(r.field.state)) { add('disclosure-missing', r.path, `${r.label} has no disclosure status.`); continue; }
    if (!reviewable(r)) continue;
    if (r.field.verification !== 'human-verified') add('not-verified', r.path, `${r.label} has not been verified.`);
    if (r.field.state === 'known') {
      const cited = sources.filter((e) => r.field.evidenceIds.includes(e.id) && e.verification !== 'rejected');
      if (cited.length && !cited.some((e) => isOfficialSource(e.url, authority))) add('source-not-official', r.path, `${r.label} is not supported by a source from ${authority.name}.`);
    }
  }
  const gaps = LATER_FIELDS.filter(([g, k]) => !v[g][k]);
  if (gaps.length) add('not-recorded', 'rules', `${gaps.length} rules were not recorded when this version was made; treat them as requiring verification.`, 'warning');
  return out;
}

/** Why a version can't be approved or published yet: the workflow's own conditions plus official sources. */
export function lifecycleBlockers(step: 'approve' | 'publish', t: CertificationBlueprint, v: BlueprintVersion, authority: CertificationAuthority | undefined, evidence: SourceEvidence[]): string[] {
  const own = step === 'approve' ? verifyBlockers(v, evidence) : publishBlockers(v, evidence);
  const sources = authority ? templateVersionIssues(v, authority, evidence).filter((i) => i.code === 'source-not-official').map((i) => i.message) : ['The certification authority does not exist.'];
  return [...new Set([...(t.archivedAt ? ['The template is archived. Restore it first.'] : []), ...own, ...(step === 'approve' && !v.domains.length ? ['The version has no domains.'] : []), ...sources])];
}

/** Whether an Academy may use this exact selection for a new examination. Errors block it; warnings inform. */
export function validateTemplateSelection(s: TemplateSelection, cat: Catalogue, today = new Date().toISOString().slice(0, 10)): SelectionIssue[] {
  const out: SelectionIssue[] = [];
  const add = (code: SelectionIssueCode, message: string) => out.push({ code, path: code.split('-')[0], severity: 'error', message });
  const authority = cat.providers.find((a) => a.id === s.authorityId);
  const cert = cat.certifications.find((c) => c.id === s.certificationId);
  const template = cat.blueprints.find((t) => t.id === s.templateId);
  const version = template?.versions.find((v) => v.id === s.templateVersionId);
  if (!authority) add('authority-missing', 'The certification authority does not exist.');
  else if (authority.status === 'Inactive' || authority.status === 'Retired') add('authority-inactive', `${authority.name} is not active.`);
  if (authority?.illustrative) add('authority-illustrative', `${authority.name} is a fictional sample and cannot be used for an examination.`);
  if (!cert) add('certification-missing', 'The certification does not exist.');
  else {
    if (cert.providerId !== s.authorityId) add('certification-authority-mismatch', `${cert.name} does not belong to the selected authority.`);
    if (cert.status === 'Inactive' || cert.status === 'Retired') add('certification-inactive', `${cert.name} is not active.`);
  }
  if (!template) { add('template-missing', 'The examination template does not exist.'); return out; }
  if (template.certificationId !== s.certificationId) add('template-certification-mismatch', `${template.title} does not belong to the selected certification.`);
  if (template.archivedAt) add('template-archived', `${template.title} is archived.`);
  if (!version) { add('version-missing', 'The template version does not exist in this template.'); return out; }
  if (publishedVersionOf(template)?.id !== version.id) add('version-not-published', `${version.label} is not the published version.`);
  // Only a full date can be compared; text such as "July 2026" is shown to people instead.
  const end = version.identity.effectiveTo;
  if (end.state === 'known' && /^\d{4}-\d{2}-\d{2}$/.test(String(end.value)) && String(end.value) < today) add('version-expired', `${version.label} ended on ${end.value}.`);
  return authority ? [...out, ...templateVersionIssues(version, authority, cat.evidence)] : out;
}
export const isSelectable = (issues: SelectionIssue[]) => !issues.some((i) => i.severity === 'error');

/** Broken links and duplicates in the whole catalogue. Empty when it is sound. */
export function catalogueIssues(cat: Catalogue): string[] {
  const out: string[] = [];
  const dup = (what: string, xs: string[]) => xs.forEach((x, i) => { if (x && xs.indexOf(x) !== i) out.push(`${what} ${x} is used twice`); });
  const versions = cat.blueprints.flatMap((t) => t.versions);
  dup('authority id', cat.providers.map((a) => a.id)); dup('authority code', cat.providers.map((a) => a.code.toUpperCase()));
  dup('certification id', cat.certifications.map((c) => c.id)); dup('template id', cat.blueprints.map((t) => t.id));
  dup('template code', cat.blueprints.map((t) => t.templateCode.toUpperCase())); dup('template of certification', cat.blueprints.map((t) => t.certificationId));
  dup('version id', versions.map((v) => v.id));
  for (const c of cat.certifications) {
    if (!cat.providers.some((a) => a.id === c.providerId)) out.push(`${c.id}: authority ${c.providerId} does not exist`);
    if (c.blueprintId && cat.blueprints.find((t) => t.id === c.blueprintId)?.certificationId !== c.id) out.push(`${c.id}: template ${c.blueprintId} is missing or belongs to another certification`);
  }
  for (const t of cat.blueprints) {
    if (!cat.certifications.some((c) => c.id === t.certificationId)) out.push(`${t.id}: certification ${t.certificationId} does not exist`);
    if (t.publishedVersionId && !publishedVersionOf({ ...t, archivedAt: null })) out.push(`${t.id}: published version ${t.publishedVersionId} is missing or not published`);
    if (t.versions.filter((v) => v.status === 'Published').length > 1) out.push(`${t.id}: more than one published version`);
    dup(`${t.id} version number`, t.versions.filter((v) => v.status === 'Published' || v.status === 'Superseded').map((v) => v.versionNumber));
    for (const v of t.versions) {
      if (v.blueprintId !== t.id) out.push(`${v.id}: belongs to ${v.blueprintId}, not ${t.id}`);
      if (v.supersedesVersionId && !t.versions.some((x) => x.id === v.supersedesVersionId)) out.push(`${v.id}: previous version ${v.supersedesVersionId} does not exist`);
    }
  }
  for (const e of cat.evidence) if (!cat.certifications.some((c) => c.id === e.certificationId)) out.push(`${e.id}: certification ${e.certificationId} does not exist`);
  return out;
}
