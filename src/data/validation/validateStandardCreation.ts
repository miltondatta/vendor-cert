/* Academy initiative · Milestone 5 · Academy Standard Certification creation: choices, saving, snapshot and version
   changes. Runs inside `npm run validate:workflows`. */
import { archiveTemplate, createVersion, restoreTemplate } from '@/services/blueprints';
import { demo } from '@/services/demoStore';
import {
  ExamCreationError, authorityChoices, certificationChoices, checkSelection, contentKey, createStandardExam, defaultMockSettings, domainIssues, eligibleVersion, findSelectableVersion, keepTemplateSnapshot,
  questionSelectionPending, readBlueprintStore, reviewWasSimulated, selectionOf, simulatePlatformPublication, templateLocks, type StandardDraftRequest,
} from '@/services/examCreation';
import { authorityRepository, examinationReferenceOf, templateRepository } from '@/services/examTemplates';
import { QUESTIONS0 } from '@/data/domain/vendorQuestions';
import { newConfig } from '@/data/domain/vendorExaminations';
import type { Config } from '@/types/vendorExaminations';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AT = '2026-12-23T21:00', AREA = 'M5 Creation', WHO = { actor: 'QA admin (validation script)', at: AT };
const text = (x: unknown) => JSON.stringify(x);

export async function runStandardCreationAcceptance(attempt: Attempter, fail: (m: string) => never) {
  const clear = () => demo.deleteMany(demo.keys('adm:bp:')); clear();
  const refused = (what: string, f: () => unknown, why?: RegExp) => { try { f(); } catch (e) { if (!(e instanceof ExamCreationError)) fail(`${what}: ${String(e)}`); if (why && !why.test((e as Error).message)) fail(`${what}: ${(e as Error).message}`); return; } fail(`${what} was accepted`); };
  const pmp = () => certificationChoices('PRV-PMI').find((e) => e.certification.id === 'CERT-PMP')!;
  const request = (x: Partial<StandardDraftRequest> = {}): StandardDraftRequest => {
    const selection = selectionOf(pmp(), eligibleVersion(pmp())?.id ?? 'BPV-PMP-2026'), { snapshot } = checkSelection(selection, AT);
    return { selection, reviewedKey: contentKey(snapshot!), mock: defaultMockSettings(snapshot!, 'full'), at: AT, takenCodes: [], base: newConfig('timed'),
      info: { name: 'PMP Mock 1', internal: 'For the spring cohort', desc: 'Our practice set.', instructions: '', availability: { ...newConfig('timed').availability, conditions: ['Profile complete'] }, eligibility: 'invite' }, ...x };
  };
  const info = (x: object) => ({ info: { ...request().info, ...x } });
  let first: Config, original = '';

  await attempt(AREA, 'choices: active authorities, only their own certifications, nothing selectable before publication', () => {
    const a = authorityChoices();
    if (a.length !== 9 || a.some((x) => x.authority.illustrative || x.withTemplate)) fail(text(a.map((x) => [x.authority.id, x.withTemplate])));
    for (const x of a) if (certificationChoices(x.authority.id).some((e) => e.certification.providerId !== x.authority.id)) fail(`${x.authority.id} lists another authority's certification`);
    if (eligibleVersion(pmp())) fail('an unpublished template is offered');
    refused('a version under review', () => createStandardExam(request()), /not the published version/);
  });

  await attempt(AREA, 'the prototype control publishes PMP without deciding a source conflict', () => {
    simulatePlatformPublication('BPV-PMP-2026', AT);
    const v = eligibleVersion(pmp()) ?? fail('PMP is not selectable'), b = v.parameters.breakPolicy;
    if (b.state !== 'unknown' || b.value !== null || !reviewWasSimulated(v)) fail(text(b));
  });

  await attempt(AREA, 'a draft keeps its references, a full snapshot and the Academy’s details, with no questions', () => {
    const r = request(); first = createStandardExam(r); original = text(first);
    const ref = examinationReferenceOf({ orgId: 'ORG-2001', versions: [{ cfg: first }] as never }); if (ref.examinationType !== 'standard') return fail('not standard');
    const v = eligibleVersion(pmp())!, s = ref.templateSnapshot;
    if (ref.academyId !== 'ORG-2001' || ref.authorityId !== 'PRV-PMI' || ref.certificationId !== 'CERT-PMP' || ref.templateId !== 'BP-PMP' || ref.templateVersionId !== v.id || s.versionNumber !== v.versionNumber || !s.templateTitle) fail('references');
    if (s.domains.map((d) => `${d.name}:${d.weight.value}`).join() !== v.domains.map((d) => `${d.name}:${d.weight.value}`).join() || Object.keys(v.rules).some((k) => !s.rules[k]) || Object.keys(v.parameters).some((k) => !s.parameters[k])) fail('snapshot is incomplete');
    if (s.parameters.breakPolicy.value !== null) fail('an unconfirmed value has a value');
    const b = first.basic; if (b.name !== 'PMP Mock 1' || !b.desc.startsWith('Our practice set.') || !/not the official examination/.test(b.desc) || !/not the official examination/.test(b.instructions)) fail('texts');
    if (first.certification!.internalDescription !== 'For the spring cohort' || first.eligibility.mode !== 'invite' || first.availability.conditions.join() !== 'Profile complete') fail('Academy details');
    if (first.items.length || !questionSelectionPending(first) || !domainIssues(first, QUESTIONS0, 'ORG-2001').count.length) fail('question selection is not pending');
    const second = createStandardExam(request({ ...info({ name: 'PMP Mock 2' }), takenCodes: [b.code] })); if (second.basic.code === b.code) fail('two mocks share a code');
  });

  await attempt(AREA, 'invalid selections, missing details and changed content are refused', async () => {
    const r = request();
    refused('another authority', () => createStandardExam({ ...r, selection: { ...r.selection, authorityId: 'PRV-AWS' } }), /does not belong to the selected authority/);
    refused('another certification', () => createStandardExam({ ...r, selection: { ...r.selection, certificationId: 'CERT-CAPM' } }), /does not belong to the selected certification/);
    refused('no name', () => createStandardExam(request(info({ name: '  ' }))), /name/);
    refused('no start date', () => createStandardExam(request(info({ availability: { ...r.info.availability, mode: 'scheduled' } }))), /start date/);
    refused('an end before the start', () => createStandardExam(request(info({ availability: { ...r.info.availability, mode: 'scheduled', start: '2027-02-01T10:00', end: '2027-01-01T10:00' } }))), /after the start/);
    refused('a full mock with another duration', () => createStandardExam({ ...r, mock: { ...r.mock, durationMinutes: 100 } }), /official/);
    refused('changed content', () => createStandardExam({ ...r, reviewedKey: 'old' }), /changed after you selected/);
    await authorityRepository.update('PRV-PMI', { status: 'Inactive' }); refused('an inactive authority', () => createStandardExam(r), /not active/); await authorityRepository.update('PRV-PMI', { status: 'Active' });
    const t = readBlueprintStore().blueprints.find((x) => x.id === 'BP-PMP')!;
    await templateRepository.update(t.id, archiveTemplate(t, WHO)); refused('an archived template', () => createStandardExam(r), /archived/); await templateRepository.update(t.id, restoreTemplate(readBlueprintStore().blueprints.find((x) => x.id === t.id)!, WHO));
  });

  await attempt(AREA, 'a newer version never replaces the selected or saved one', async () => {
    const r = request(), t = readBlueprintStore().blueprints.find((x) => x.id === 'BP-PMP')!;
    const { bp, version } = createVersion(t, r.selection.templateVersionId, 'QA next edition', '9.0', WHO);
    await templateRepository.update(t.id, bp); simulatePlatformPublication(version.id, AT);
    refused('the replaced version', () => createStandardExam(r), /not the published version/);
    if (text(first) !== original || findSelectableVersion(r.selection.templateVersionId)) fail('the saved draft changed or the old version is still offered');
    const m = createStandardExam(request()).certification!; if (m.blueprintVersion !== version.id || m.officialBlueprintSnapshot!.versionNumber !== '9.0') fail('the new version is not used for new examinations');
    if (first.certification!.blueprintVersion !== 'BPV-PMP-2026') fail('the reference moved');
  });

  await attempt(AREA, 'later edits can’t alter the snapshot; Custom Certification is not affected', () => {
    const broken: Config = { ...first, basic: { ...first.basic, name: 'Renamed' }, certification: { ...first.certification!, blueprintVersion: 'X', officialBlueprintSnapshot: null, internalDescription: 'New note' } };
    const kept = keepTemplateSnapshot(first, broken);
    if (kept.basic.name !== 'Renamed' || kept.certification!.internalDescription !== 'New note') fail('an Academy edit was lost');
    if (kept.certification!.blueprintVersion !== 'BPV-PMP-2026' || text(kept.certification!.officialBlueprintSnapshot) !== text(first.certification!.officialBlueprintSnapshot)) fail('the snapshot changed');
    if (!templateLocks(first).structure || !templateLocks(first).duration) fail('official values are editable');
    const custom = newConfig('section'), edited = { ...custom, multi: false }; if (keepTemplateSnapshot(custom, edited) !== edited || templateLocks(custom).structure || templateLocks(custom).duration) fail('a custom examination is restricted');
    clear();
  });
}
