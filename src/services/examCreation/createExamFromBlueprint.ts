/* Blueprint initiative · Milestone 2 · createExamFromBlueprint()
   Converts a published certification blueprint version plus the Academy's mock settings into the existing examination
   Config (basic, sections, rules, items, pool, evaluation, scoring, availability, attempts, access, eligibility).
   It does not create a new examination model and never supplies questions: `items` stays empty and the question pool
   keeps no banks. Questions are chosen later from the Academy's own Question Management records (Milestone 3).
   Official values are used only when the blueprint states them (state "known"); everything else is an Academy setting. */
import type {
  CertificationMeta, Config, MockConfigurationOverrides, MockFormat, OfficialBlueprintSnapshot, Section, SettingSource, SnapshotField,
} from '@/types/vendorExaminations';
import type { BlueprintField, BlueprintVersion, Certification, CertificationBlueprint, CertificationProvider, NumberRange, SourceEvidence } from '@/types/certifications';
import { findQuestionContent, publishedVersionOf, sourceReferencesOf, versionIssues } from '@/services/blueprints/validation';
import { formatValue } from '@/services/blueprints/model';

export class ExamCreationError extends Error {}

export const MOCK_FORMATS: { id: MockFormat; label: string; desc: string }[] = [
  { id: 'full', label: 'Full-length mock', desc: 'Uses the official question count and duration where the authority publishes them.' },
  { id: 'short', label: 'Short practice examination', desc: 'You set a shorter question count and duration. Domain weights still follow the template.' },
  { id: 'domain', label: 'Domain-based practice', desc: 'Practise selected domains only. Each selected domain becomes a section.' },
];
/** "Name (CODE)", without repeating a code the name already contains. */
export const nameWithCode = (name: string, code: string) => (code && !name.includes(code) ? `${name} (${code})` : name);
export const mockFormatLabel = (f: MockFormat) => MOCK_FORMATS.find((x) => x.id === f)!.label;

/** What the Academy chooses. `null` means "not set yet". */
export type MockSettings = { format: MockFormat; questionCount: number | null; durationMinutes: number | null; domainIds: string[] };
export type BlueprintSelection = { certification: Certification; provider?: CertificationProvider; blueprint: CertificationBlueprint; version: BlueprintVersion; evidence: SourceEvidence[] };

const LIMITS = { questions: 500, minutes: 600 };

/* ---------------- snapshot ---------------- */
const snapField = (f: BlueprintField<unknown>): SnapshotField => ({ state: f.state, value: f.state === 'known' ? structuredClone(f.value) ?? null : null, evidenceIds: [...f.evidenceIds] });
const snapGroup = (g: Record<string, BlueprintField<unknown>>) => Object.fromEntries(Object.entries(g).map(([k, f]) => [k, snapField(f)]));

/** Read-only copy of the published version. Only "known" values keep a value; other states keep their state only. */
export function snapshotBlueprint(sel: BlueprintSelection, at: string): OfficialBlueprintSnapshot {
  const { certification, provider, version } = sel;
  return {
    capturedAt: at, authorityId: certification.providerId, certificationId: certification.id,
    certificationName: certification.name, certificationCode: certification.code, provider: provider?.name ?? certification.providerId, templateTitle: sel.blueprint.title,
    blueprintId: version.blueprintId, versionId: version.id, versionLabel: version.label, versionNumber: version.versionNumber,
    publishedAt: version.verification.publishedAt,
    identity: snapGroup(version.identity as unknown as Record<string, BlueprintField<unknown>>),
    parameters: snapGroup(version.parameters as unknown as Record<string, BlueprintField<unknown>>),
    rules: snapGroup(version.rules as unknown as Record<string, BlueprintField<unknown>>),
    domains: version.domains.map((d) => ({
      id: d.id, code: d.code, name: d.name, weight: snapField(d.weight) as SnapshotField<number>,
      topics: d.topics.map((t) => `${t.code} ${t.title}`.trim()), recommendedMockQuestionCount: snapField(d.recommendedMockQuestionCount) as SnapshotField<number>,
      description: snapField(d.description) as SnapshotField<string>,
      ...(d.weightRange && { weightRange: snapField(d.weightRange) as SnapshotField<NumberRange> }),
      ...(d.questionAllocation && { questionAllocation: snapField(d.questionAllocation) as SnapshotField<number> }),
    })),
    ...(version.sections?.length && { sections: version.sections.map((x) => ({ id: x.id, name: x.name, order: x.order, durationMinutes: snapField(x.durationMinutes) as SnapshotField<number>, domainIds: [...x.domainIds] })) }),
    sources: sourceReferencesOf(version, sel.evidence).filter((e) => e.verification !== 'rejected')
      .map((e) => ({ id: e.id, title: e.title, url: e.url, organization: e.organization, reference: e.reference, accessedAt: e.extractedAt, ...(e.documentRevision && { documentRevision: e.documentRevision }) })),
  };
}

/** An official number, only when the blueprint states it. */
export const officialNumber = (f: SnapshotField | undefined): number | null => (f && f.state === 'known' && typeof f.value === 'number' ? f.value : null);
export const officialText = (f: SnapshotField | undefined): string | null => (f && f.state === 'known' && f.value != null ? formatValue(f.value) : null);

/* ---------------- settings ---------------- */
const officialTotals = (s: OfficialBlueprintSnapshot) => ({ questions: officialNumber(s.parameters.totalQuestions), minutes: officialNumber(s.parameters.durationMinutes) });
const pro = (minutes: number | null, total: number | null, count: number) => (minutes && total ? Math.max(5, Math.round((minutes * count) / total)) : null);

/** Suggested starting settings for a format. Short and domain-based values are platform suggestions the Academy can change. */
export function defaultMockSettings(s: OfficialBlueprintSnapshot, format: MockFormat): MockSettings {
  const o = officialTotals(s); const all = s.domains.map((d) => d.id);
  if (format === 'full') return { format, questionCount: o.questions, durationMinutes: o.minutes, domainIds: all };
  if (format === 'short') { const n = o.questions ? Math.max(10, Math.round(o.questions / 4)) : 30; return { format, questionCount: n, durationMinutes: pro(o.minutes, o.questions, n) ?? 45, domainIds: all }; }
  const first = s.domains[0]; const n = officialNumber(first?.recommendedMockQuestionCount) ?? 20;
  return { format, questionCount: n, durationMinutes: pro(o.minutes, o.questions, n) ?? 30, domainIds: first ? [first.id] : [] };
}

/** Problems that stop the settings from being applied. */
export function mockSettingIssues(s: OfficialBlueprintSnapshot, m: MockSettings): string[] {
  const o = officialTotals(s); const out: string[] = [];
  const int = (n: number | null, max: number) => n !== null && Number.isInteger(n) && n >= 1 && n <= max;
  if (!int(m.questionCount, LIMITS.questions)) out.push(`Enter a question count between 1 and ${LIMITS.questions}.`);
  if (!int(m.durationMinutes, LIMITS.minutes)) out.push(`Enter a duration between 1 and ${LIMITS.minutes} minutes.`);
  if (m.format === 'full') {
    if (o.questions !== null && m.questionCount !== o.questions) out.push(`A full-length mock uses the official ${o.questions} questions.`);
    if (o.minutes !== null && m.durationMinutes !== o.minutes) out.push(`A full-length mock uses the official ${o.minutes} minutes.`);
  }
  if (m.format === 'short') {
    if (o.questions !== null && m.questionCount !== null && m.questionCount >= o.questions) out.push(`A short practice examination needs fewer than the official ${o.questions} questions.`);
    if (o.minutes !== null && m.durationMinutes !== null && m.durationMinutes >= o.minutes) out.push(`A short practice examination needs less than the official ${o.minutes} minutes.`);
  }
  if (m.format === 'domain' && !m.domainIds.length) out.push('Select at least one domain.');
  if (m.domainIds.some((id) => !s.domains.some((d) => d.id === id))) out.push('A selected domain is not in this blueprint version.');
  const known = s.domains.filter((d) => m.domainIds.includes(d.id) && officialNumber(d.weight) !== null);
  if (m.domainIds.length && !known.length) out.push('None of the selected domains has an official weight, so questions cannot be planned per domain.');
  if (m.questionCount !== null && known.length && m.questionCount < known.length) out.push(`Plan at least one question per selected domain (${known.length}).`);
  return out;
}

/** Splits `total` across weights with the largest-remainder method, so the parts add up exactly. */
export function allocate(weights: { id: string; w: number }[], total: number): Record<string, number> {
  const sum = weights.reduce((a, x) => a + x.w, 0);
  if (!sum || total <= 0) return Object.fromEntries(weights.map((x) => [x.id, 0]));
  const raw = weights.map((x) => ({ id: x.id, exact: (x.w / sum) * total }));
  const out = Object.fromEntries(raw.map((x) => [x.id, Math.floor(x.exact)]));
  let left = total - Object.values(out).reduce((a, b) => a + b, 0);
  [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach((x) => { if (left > 0) { out[x.id] += 1; left -= 1; } });
  return out;
}

/** Weights of the included domains, scaled to total 100 (largest remainder). */
export function includedWeights(s: OfficialBlueprintSnapshot, ids: string[]): Record<string, number> {
  return allocate(s.domains.filter((d) => ids.includes(d.id)).map((d) => ({ id: d.id, w: officialNumber(d.weight) ?? 0 })), 100);
}

export function resolveOverrides(s: OfficialBlueprintSnapshot, m: MockSettings, at: string): MockConfigurationOverrides {
  const issues = mockSettingIssues(s, m);
  if (issues.length) throw new ExamCreationError(issues.join(' '));
  const o = officialTotals(s);
  const src = (value: number, official: number | null): SettingSource => (m.format === 'full' && official !== null && value === official ? 'official' : 'academy');
  const ids = m.format === 'domain' ? s.domains.filter((d) => m.domainIds.includes(d.id)).map((d) => d.id) : s.domains.map((d) => d.id);
  const weighted = s.domains.filter((d) => ids.includes(d.id)).map((d) => ({ id: d.id, w: officialNumber(d.weight) ?? 0 }));
  return {
    format: m.format,
    questionCount: { value: m.questionCount!, source: src(m.questionCount!, o.questions) },
    durationMinutes: { value: m.durationMinutes!, source: src(m.durationMinutes!, o.minutes) },
    domainIds: ids, domainAllocation: allocate(weighted, m.questionCount!), appliedAt: at,
  };
}

/* ---------------- Config generation ---------------- */
const blankSection = (i: number, name: string, x: Partial<Section>): Section => ({ id: `s${i}`, name, desc: '', count: 0, marks: 0, duration: null, mandatory: true, nav: 'free', diff: { Easy: 0, Medium: 0, Hard: 0 }, types: {}, source: [], instructions: '', ...x });
const planLine = (s: OfficialBlueprintSnapshot, ov: MockConfigurationOverrides) => s.domains.filter((d) => ov.domainIds.includes(d.id)).map((d) => `${d.code} ${d.name}: ${ov.domainAllocation[d.id] ?? 0}`).join(' · ');

/** Applies mock settings to a Config that already carries an official blueprint snapshot. Keeps every other Academy setting. */
export function applyMockSettings(cfg: Config, m: MockSettings, at: string): Config {
  const meta = cfg.certification;
  const s = meta?.officialBlueprintSnapshot;
  if (!meta || meta.creationMode !== 'standard' || !s) throw new ExamCreationError('This examination was not created from a certification blueprint.');
  const ov = resolveOverrides(s, m, at);
  const included = s.domains.filter((d) => ov.domainIds.includes(d.id));
  const weights = includedWeights(s, ov.domainIds);
  const breakPolicy = officialText(s.parameters.breakPolicy);
  const sections: Section[] = m.format === 'domain'
    ? included.map((d, i) => blankSection(i + 1, `${d.code} ${d.name}`.trim(), { count: ov.domainAllocation[d.id] ?? 0, marks: ov.domainAllocation[d.id] ?? 0, desc: `Blueprint domain ${d.code} (official weight ${officialNumber(d.weight) ?? '—'}%).`, source: [] }))
    : [blankSection(1, m.format === 'full' ? 'Full-length mock' : 'Practice questions', {
        count: ov.questionCount.value, marks: ov.questionCount.value,
        desc: `Planned questions per blueprint domain — ${planLine(s, ov)}.`,
        instructions: m.format === 'full' && breakPolicy ? `Official break policy: ${breakPolicy}` : '',
      })];
  const multi = sections.length > 1;
  const keep = new Set(sections.map((x) => x.id));
  // Which section holds which domain. Full-length and short practice have one section that covers every domain.
  const sectionDomains: Record<string, string> = m.format === 'domain' ? Object.fromEntries(included.map((d, i) => [sections[i].id, d.id])) : {};
  const sectionOfDomain = (d: string) => (m.format === 'domain' ? Object.keys(sectionDomains).find((k) => sectionDomains[k] === d) ?? null : sections[0].id);
  // Attached questions follow their blueprint domain into the new structure; a question whose domain is no longer
  // included is removed. Questions without a domain stay only if their section still exists.
  const oldSecDom = meta.mockConfigurationOverrides?.sectionDomains ?? {};
  const items = cfg.items.flatMap((i) => {
    const d = i.domainId ?? oldSecDom[i.sectionId];
    if (!d) return keep.has(i.sectionId) ? [i] : [];
    const sid = ov.domainIds.includes(d) ? sectionOfDomain(d) : null;
    return sid ? [{ ...i, sectionId: sid, domainId: d }] : [];
  });
  const prevDomains = new Map(cfg.evaluation.domains.map((d) => [d.id, d]));
  return {
    ...cfg,
    basic: {
      ...cfg.basic, type: m.format === 'full' ? 'timed' : multi ? 'section' : 'fixed',
      // A name the Academy hasn't changed follows the format; a name they edited is kept.
      name: meta.mockConfigurationOverrides && cfg.basic.name === `${s.certificationName} – ${mockFormatLabel(meta.mockConfigurationOverrides.format)}` ? `${s.certificationName} – ${mockFormatLabel(m.format)}` : cfg.basic.name,
    },
    multi, sections,
    rules: { ...cfg.rules, duration: ov.durationMinutes.value, timer: true, autoSubmit: true, navigation: cfg.rules.navigation === 'section' && !multi ? 'free' : cfg.rules.navigation },
    // Questions are never generated from a blueprint. Anything the Academy attached later stays if its section still exists.
    items,
    evaluation: {
      ...cfg.evaluation, method: 'domain', weightBasis: 'domain',
      domains: included.map((d) => ({ id: d.id, name: `${d.code} ${d.name}`.trim(), weight: weights[d.id] ?? 0, threshold: prevDomains.get(d.id)?.threshold ?? 0, subjects: prevDomains.get(d.id)?.subjects ?? [] })),
      domainWeights: weights,
      sectionPass: Object.fromEntries(Object.entries(cfg.evaluation.sectionPass).filter(([k]) => keep.has(k))),
      sectionWeights: Object.fromEntries(Object.entries(cfg.evaluation.sectionWeights).filter(([k]) => keep.has(k))),
    },
    certification: { ...meta, mockConfigurationOverrides: { ...ov, sectionDomains } },
  };
}

/** Unique exam code in the Academy's format (capital letters, numbers, hyphens). */
export function mockExamCode(certCode: string, format: MockFormat, taken: string[]): string {
  const base = `${certCode.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'CERT'}-${{ full: 'MOCK', short: 'PRACTICE', domain: 'DOMAIN' }[format]}`;
  const used = new Set(taken.map((c) => c.toUpperCase()));
  if (!used.has(base)) return base;
  let n = 2; while (used.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/**
 * Creates the Config of a Standard Certification examination draft.
 * @param sel   the certification, its published blueprint version and the evidence store
 * @param m     the Academy's mock settings
 * @param base  a new Config from the existing defaults (`newConfig`), carrying the Academy's taxonomy and default policies
 */
export function createExamFromBlueprint(sel: BlueprintSelection, m: MockSettings, base: Config, opts: { at: string; takenCodes: string[] }): Config {
  const { certification, blueprint, version } = sel;
  if (blueprint.certificationId !== certification.id) throw new ExamCreationError('The blueprint belongs to another certification.');
  if (sel.provider && sel.provider.id !== certification.providerId) throw new ExamCreationError('The certification belongs to another authority.');
  if (version.status !== 'Published' || publishedVersionOf(blueprint)?.id !== version.id) throw new ExamCreationError('Only the published version of a verified blueprint can be used.');
  if (findQuestionContent(version).length) throw new ExamCreationError('The blueprint contains question content and cannot be used.');
  const errors = versionIssues(version, sel.evidence).filter((i) => i.severity === 'error');
  if (errors.length) throw new ExamCreationError(`The blueprint has data problems: ${errors.map((e) => e.message).join(' ')}`);
  const snapshot = snapshotBlueprint(sel, opts.at);
  const meta: CertificationMeta = {
    creationMode: 'standard', certificationId: certification.id, authorityId: certification.providerId, blueprintId: blueprint.id, blueprintVersion: version.id,
    officialBlueprintSnapshot: snapshot, mockConfigurationOverrides: null,
  };
  const label = mockFormatLabel(m.format);
  const provider = snapshot.provider.replace(/\.$/, '');
  const examCode = officialText(snapshot.identity.examCode) ?? certification.code;
  const named: Config = {
    ...base,
    basic: {
      ...base.basic,
      name: `${certification.name} – ${label}`,
      code: mockExamCode(examCode, m.format, opts.takenCodes),
      short: `${label} modelled on the published ${certification.name} blueprint (${version.label}).`.slice(0, 160),
      desc: `${label} built from the ${provider} examination blueprint ${version.label}. This is an independent practice examination: it is not the official examination and is not endorsed by ${provider}.`,
      tags: [...new Set([...base.basic.tags, certification.code.toLowerCase().replace(/\s+/g, '-'), 'certification-blueprint'])],
      instructions: `${base.basic.instructions} This practice examination follows the published blueprint for ${certification.name} (${version.label}); it is not the official examination.`.trim(),
    },
    items: [],
    pool: { ...base.pool, banks: [], subjects: [], tags: [], types: [], draw: 0 },
    certification: meta,
  };
  return applyMockSettings(named, m, opts.at);
}

/* ---------------- deviation check (editor and validation) ---------------- */
/** Differences between a full-length mock's current settings and the official values in its snapshot. */
export function officialDeviations(c: Config): string[] {
  const meta = c.certification; const s = meta?.officialBlueprintSnapshot; const ov = meta?.mockConfigurationOverrides;
  if (!meta || meta.creationMode !== 'standard' || !s || !ov) return [];
  const o = officialTotals(s); const out: string[] = [];
  const planned = c.sections.reduce((a, x) => a + x.count, 0);
  if (ov.format === 'full' && o.minutes !== null && c.rules.duration !== o.minutes) out.push(`Duration is ${c.rules.duration} min; the official examination is ${o.minutes} min.`);
  if (ov.format === 'full' && o.questions !== null && planned !== o.questions) out.push(`Planned questions are ${planned}; the official examination has ${o.questions}.`);
  if (ov.format !== 'full' && c.rules.duration !== ov.durationMinutes.value) out.push(`Duration was changed to ${c.rules.duration} min after the mock settings were applied (${ov.durationMinutes.value} min).`);
  if (ov.format !== 'full' && planned !== ov.questionCount.value) out.push(`Planned questions were changed to ${planned} after the mock settings were applied (${ov.questionCount.value}).`);
  return out;
}
