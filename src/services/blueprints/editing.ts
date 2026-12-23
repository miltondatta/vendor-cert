/* Editing the structure of a draft template version (Academy initiative · Milestone 4): version details, domains,
   sections, optional fields and reviewer notes. Pure functions; like the rest of the workflow they refuse locked
   versions and record every change in the version's history. Official VALUES are changed with correctField(). */
import type { BlueprintDomain, BlueprintField, BlueprintVersion, CertificationBlueprint, TemplateSection } from '@/types/certifications';
import { completeDraft, fieldRefs } from './model';
import { emptyDraft } from './researchAdapter';
import { WorkflowError, assertEditable, nextId, recomputeMockCounts, recordChange, type Who } from './workflow';

const TO_CHECK = 'Not recorded yet. Check the authority’s official documentation.';
const open = <T,>(origin: BlueprintField<T>['origin'] = 'admin-entry', note = TO_CHECK): BlueprintField<T> => ({ state: 'needs-verification', value: null, evidenceIds: [], origin, verification: 'unverified', note });
const need = (s: string, what: string) => { const t = s.trim(); if (!t) throw new WorkflowError(`Enter ${what}.`); return t; };
/** Approved versions are finished; reopen the review to change their structure. */
const editable = (v: BlueprintVersion) => { assertEditable(v); if (v.status === 'Verified') throw new WorkflowError(`${v.label} is approved. Reopen the review before changing it.`); };

/* ---------------- versions ---------------- */
/** A draft in which every official value still needs verification. */
export function newDraft(blueprintId: string, label: string, versionNumber: string, who: Who): BlueprintVersion {
  const id = nextId(`BPV-${blueprintId.replace(/^BP-/, '')}`);
  const v = emptyDraft(blueprintId, id, need(label, 'a version label'), who.at, TO_CHECK);
  const own = <O extends object>(o: O): O => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, { ...(f as object), origin: 'admin-entry' }])) as O;
  return recordChange({ ...v, versionNumber: need(versionNumber, 'a version number'), status: 'Draft', identity: own(v.identity), parameters: own(v.parameters), rules: own(v.rules) }, who, 'created');
}

export type VersionInfo = { label: string; versionNumber: string; changeSummary: string };
export function updateVersionInfo(v: BlueprintVersion, info: VersionInfo, who: Who): BlueprintVersion {
  editable(v);
  const next = { label: need(info.label, 'a version label'), versionNumber: need(info.versionNumber, 'a version number'), changeSummary: info.changeSummary.trim() || undefined };
  return recordChange({ ...v, ...next }, who, 'info-changed', { from: `${v.label} (${v.versionNumber})`, to: `${next.label} (${next.versionNumber})`, note: next.changeSummary });
}

/** Turns a reviewed research result into a Draft. Reviews already recorded stay; everything else stays open. */
export function draftFromResearch(findings: BlueprintVersion, bp: CertificationBlueprint, info: VersionInfo, who: Who): BlueprintVersion {
  if (findings.status !== 'AI Research Completed') throw new WorkflowError(`A ${findings.status} research result cannot become a draft.`);
  if (bp.archivedAt) throw new WorkflowError(`${bp.title} is archived. Restore it first.`);
  const known = findings.supersedesVersionId && bp.versions.some((x) => x.id === findings.supersedesVersionId);
  const v = completeDraft({
    ...structuredClone(findings), blueprintId: bp.id, label: need(info.label, 'a version label'), versionNumber: need(info.versionNumber, 'a version number'), changeSummary: info.changeSummary.trim() || undefined,
    status: 'Draft', supersedesVersionId: known ? findings.supersedesVersionId : bp.publishedVersionId,
  });
  return recordChange(v, who, 'status-changed', { from: 'Research result', to: 'Draft', note: 'Draft created from simulated research. Nothing was verified automatically.' });
}

/* ---------------- domains ---------------- */
export type DomainInfo = { code: string; name: string };
const checkDomain = (v: BlueprintVersion, d: DomainInfo, self?: string): DomainInfo => {
  const code = need(d.code, 'a domain code'), name = need(d.name, 'a domain name');
  if (v.domains.some((x) => x.id !== self && x.code.toLowerCase() === code.toLowerCase())) throw new WorkflowError(`Domain code ${code} is already used.`);
  return { code, name };
};

export function addDomain(v: BlueprintVersion, info: DomainInfo, who: Who): BlueprintVersion {
  editable(v);
  const d: BlueprintDomain = {
    id: nextId('DOM-ADM'), ...checkDomain(v, info), description: open(), weight: open(), questionAllocation: open(), topics: [], topicsEvidenceIds: [],
    recommendedMockQuestionCount: { ...open<number>('derived'), state: 'unknown' },
  };
  return recordChange(recomputeMockCounts({ ...v, domains: [...v.domains, d] }), who, 'structure-changed', { to: `Added domain ${d.code} ${d.name}` });
}
export function updateDomain(v: BlueprintVersion, id: string, info: DomainInfo, who: Who): BlueprintVersion {
  editable(v);
  const old = v.domains.find((d) => d.id === id);
  if (!old) throw new WorkflowError('Domain not found.');
  const next = checkDomain(v, info, id);
  return recordChange({ ...v, domains: v.domains.map((d) => (d.id === id ? { ...d, ...next } : d)) }, who, 'structure-changed', { from: `Domain ${old.code} ${old.name}`, to: `${next.code} ${next.name}` });
}
export function removeDomain(v: BlueprintVersion, id: string, who: Who): BlueprintVersion {
  editable(v);
  const old = v.domains.find((d) => d.id === id);
  if (!old) throw new WorkflowError('Domain not found.');
  const sections = v.sections?.map((s) => ({ ...s, domainIds: s.domainIds.filter((d) => d !== id) }));
  return recordChange(recomputeMockCounts({ ...v, domains: v.domains.filter((d) => d.id !== id), ...(sections && { sections }) }), who, 'structure-changed', { from: `Removed domain ${old.code} ${old.name}` });
}
const moved = <T extends { id: string }>(xs: T[], id: string, by: -1 | 1): T[] => {
  const i = xs.findIndex((x) => x.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= xs.length) return xs;
  const out = [...xs]; [out[i], out[j]] = [out[j], out[i]];
  return out;
};
export function moveDomain(v: BlueprintVersion, id: string, by: -1 | 1, who: Who): BlueprintVersion {
  editable(v);
  const domains = moved(v.domains, id, by);
  return domains === v.domains ? v : recordChange({ ...v, domains }, who, 'structure-changed', { to: `Moved domain ${v.domains.find((d) => d.id === id)?.code}` });
}

/* ---------------- sections ---------------- */
export type SectionInfo = { name: string; domainIds: string[] };
const inOrder = (xs: TemplateSection[]) => [...xs].sort((a, b) => a.order - b.order);
const renumber = (xs: TemplateSection[]) => xs.map((s, i) => ({ ...s, order: i + 1 }));

export function saveSection(v: BlueprintVersion, id: string | null, info: SectionInfo, who: Who): BlueprintVersion {
  editable(v);
  const name = need(info.name, 'a section name'), all = inOrder(v.sections ?? []);
  if (all.some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase())) throw new WorkflowError(`A section named ${name} already exists.`);
  const next = id ? all.map((s) => (s.id === id ? { ...s, name, domainIds: info.domainIds } : s)) : [...all, { id: nextId('SEC-ADM'), name, order: 0, durationMinutes: open<number>(), domainIds: info.domainIds, evidenceIds: [] }];
  return recordChange({ ...v, sections: renumber(next) }, who, 'structure-changed', { to: `${id ? 'Changed' : 'Added'} section ${name}` });
}
export function removeSection(v: BlueprintVersion, id: string, who: Who): BlueprintVersion {
  editable(v);
  return recordChange({ ...v, sections: renumber(inOrder(v.sections ?? []).filter((s) => s.id !== id)) }, who, 'structure-changed', { from: `Removed section ${v.sections?.find((s) => s.id === id)?.name ?? id}` });
}
export function moveSection(v: BlueprintVersion, id: string, by: -1 | 1, who: Who): BlueprintVersion {
  editable(v);
  const all = inOrder(v.sections ?? []), next = moved(all, id, by);
  return next === all ? v : recordChange({ ...v, sections: renumber(next) }, who, 'structure-changed', { to: `Moved section ${all.find((s) => s.id === id)?.name}` });
}

/* ---------------- optional fields ---------------- */
/** Fields a version lists only when the authority publishes them that way. */
export const OPTIONAL_FIELDS = { totalQuestionsRange: 'parameters.totalQuestionsRange', formatRules: 'rules.formatRules' } as const;
export function addOptionalField(v: BlueprintVersion, path: string, who: Who): BlueprintVersion {
  editable(v);
  if (fieldRefs(v).some((r) => r.path === path)) return v;
  const [group, a, b] = path.split('.');
  let next = v;
  if (path === OPTIONAL_FIELDS.totalQuestionsRange) next = { ...v, parameters: { ...v.parameters, totalQuestionsRange: open() } };
  else if (path === OPTIONAL_FIELDS.formatRules) next = { ...v, rules: { ...v.rules, formatRules: open() } };
  else if (group === 'domains' && (b === 'weightRange' || b === 'questionAllocation')) next = { ...v, domains: v.domains.map((d) => (d.id === a ? { ...d, [b]: open() } : d)) };
  else throw new WorkflowError(`Unknown field ${path}`);
  return recordChange(next, who, 'structure-changed', { to: `Added field ${fieldRefs(next).find((r) => r.path === path)?.label}` });
}

/* ---------------- notes ---------------- */
export function addReviewNote(v: BlueprintVersion, note: string, who: Who, field?: string): BlueprintVersion {
  editable(v);
  return recordChange(v, who, 'review-note', { note: need(note, 'a note'), field });
}
