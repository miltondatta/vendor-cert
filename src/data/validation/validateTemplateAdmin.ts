/* Academy initiative · Milestone 4 · Platform Admin template management: editing, research and lifecycle rules behind
   the screens. Runs inside `npm run validate:workflows`. The "official" values used here exist only in these tests. */
import { BLUEPRINTS0, DISCOVERY_JOBS0, EVIDENCE0 } from '@/data/domain/certifications';
import { upgradeCatalogue } from '@/data/migrations/examTemplates';
import {
  SimulatedBlueprintResearchAdapter, addDomain, addOptionalField, addReviewNote, archiveTemplate, correctField, createVersion, draftFromResearch, fieldRefs, moveDomain, moveSection, newDraft, newTemplate, publish,
  removeDomain, removeSection, reopenField, resolveConflict, reviewable, saveSection, structureIssues, transition, updateDomain, updateVersionInfo, verifyField,
} from '@/services/blueprints';
import { demo } from '@/services/demoStore';
import { readBlueprintCatalogue, readBlueprintStore } from '@/services/examCreation';
import { authorityRepository, checkTemplates, lifecycleBlockers, templateStatusOf, validateTemplateSelection } from '@/services/examTemplates';
import type { BlueprintDiscoveryJob, BlueprintVersion, CertificationAuthority, SourceEvidence } from '@/types/certifications';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AT = '2026-12-23T20:00', AREA = 'M4 Admin', WHO = { actor: 'QA admin (validation script)', at: AT };
const AUTH: CertificationAuthority = { id: 'PRV-QA', code: 'QA', name: 'QA Authority', shortName: 'QA', type: 'Certification body', officialWebsite: 'https://qa.example.org', officialDomains: ['qa.example.org'], logo: null, description: '', status: 'Active', createdAt: AT, updatedAt: AT };
const source = (id: string, url = 'https://qa.example.org/guide'): SourceEvidence => ({ id, sourceId: 'S-QA', certificationId: 'CERT-QA', title: 'Guide', url, organization: 'QA', sourceType: 'Exam topics', reference: 'Page 1', statement: 'Test', extractedAt: '2026-12-23', verification: 'human-verified', retrievedBy: 'admin' });
const text = (x: unknown) => JSON.stringify(x);

export async function runTemplateAdminAcceptance(attempt: Attempter, fail: (m: string) => never) {
  demo.deleteMany(demo.keys('adm:bp:'));
  const refused = (what: string, f: () => unknown) => { try { f(); } catch (e) { return e instanceof Error ? e.message : String(e); } return fail(`${what} was accepted`); };
  const known = (v: BlueprintVersion, path: string, value: unknown) => correctField(v, path, { state: 'known', value, evidenceIds: ['EV-QA'] }, WHO);
  const T = newTemplate('BP-QA', 'CERT-QA', 'QA template', WHO);
  let draft = newDraft('BP-QA', 'First draft', '1.0', WHO);

  await attempt(AREA, 'a new draft claims nothing; parameters need a source and keep undisclosed values empty', () => {
    if (fieldRefs(draft).filter(reviewable).some((r) => r.field.value !== null || r.field.state !== 'needs-verification') || draft.domains.length || draft.status !== 'Draft') fail('the draft holds values');
    refused('a value without a source', () => correctField(draft, 'parameters.totalQuestions', { state: 'known', value: 60, evidenceIds: [] }, WHO));
    refused('text in a number field', () => correctField(draft, 'parameters.durationMinutes', { state: 'known', value: '90', evidenceIds: ['EV-QA'] }, WHO));
    draft = known(known(draft, 'parameters.totalQuestions', 60), 'parameters.durationMinutes', 90);
    draft = correctField(draft, 'rules.passingScore', { state: 'not-disclosed', value: 700, evidenceIds: [] }, WHO);
    if (draft.rules.passingScore.value !== null) fail('an undisclosed passing score kept a value');
    if (draft.parameters.totalQuestions.note) fail('a settled value kept its “not recorded” note');
    draft = updateVersionInfo(draft, { label: 'Edition 1', versionNumber: '1.0', changeSummary: 'First' }, WHO);
    if (draft.label !== 'Edition 1' || draft.changeSummary !== 'First') fail('version details');
  });

  await attempt(AREA, 'domains and sections can be added, edited, reordered and removed', () => {
    let v = addDomain(addDomain(addDomain(draft, { code: '1', name: 'Alpha' }, WHO), { code: '2', name: 'Beta' }, WHO), { code: '3', name: 'Gamma' }, WHO);
    refused('a duplicate domain code', () => addDomain(v, { code: '2', name: 'Other' }, WHO));
    const [a, b, c] = v.domains.map((d) => d.id);
    v = saveSection(saveSection(v, null, { name: 'Part 1', domainIds: [a, c] }, WHO), null, { name: 'Part 2', domainIds: [b] }, WHO);
    refused('a duplicate section', () => saveSection(v, null, { name: 'part 1', domainIds: [] }, WHO));
    v = moveSection(moveDomain(removeDomain(updateDomain(v, a, { code: '1', name: 'Alpha 2' }, WHO), c, WHO), b, -1, WHO), v.sections![1].id, -1, WHO);
    if (v.domains.map((d) => d.name).join() !== 'Beta,Alpha 2') fail(v.domains.map((d) => d.name).join());
    if (v.sections!.map((s) => `${s.name}:${s.order}`).join() !== 'Part 2:1,Part 1:2' || v.sections![1].domainIds.includes(c)) fail('sections');
    v = known(known(v, `domains.${b}.weight`, 60), `domains.${a}.weight`, 40);
    v = addOptionalField(addOptionalField(v, `domains.${a}.weightRange`, WHO), 'rules.formatRules', WHO);
    v = correctField(v, `domains.${a}.weightRange`, { state: 'known', value: { min: 35, max: 45 }, evidenceIds: ['EV-QA'] }, WHO);
    if (structureIssues(v).length) fail(structureIssues(v)[0].message);
    if (removeSection(v, v.sections![0].id, WHO).sections![0].order !== 1) fail('section order after removal');
    draft = v;
  });

  await attempt(AREA, 'review: notes, taking back a verification, and approval blocked until everything is settled', () => {
    draft = addReviewNote(draft, 'Check the guide again', WHO, 'parameters.totalQuestions');
    if (draft.history[0].kind !== 'review-note') fail('note lost');
    const re = reopenField(draft, 'parameters.totalQuestions', WHO); if (re.parameters.totalQuestions.verification === 'human-verified' || re.parameters.totalQuestions.verifiedBy) fail('verification kept');
    draft = transition(verifyField(re, 'parameters.totalQuestions', WHO), 'Needs Review', WHO, []);
    const tpl = { ...T, versions: [draft] }, ev = [source('EV-QA')];
    if (!lifecycleBlockers('approve', tpl, draft, AUTH, ev).length) fail('approval was offered too early');
    refused('early approval', () => transition(draft, 'Verified', WHO, ev));
    refused('publishing from review', () => publish(tpl, draft.id, WHO, ev));
    let v = draft; for (const r of fieldRefs(v).filter((x) => reviewable(x) && x.field.state === 'needs-verification')) v = correctField(v, r.path, { state: 'not-disclosed', value: null, evidenceIds: [] }, WHO);
    v = correctField(v, 'parameters.sectionCount', { state: 'known', value: 2, evidenceIds: ['EV-QA'] }, WHO);
    const left = lifecycleBlockers('approve', { ...T, versions: [v] }, v, AUTH, ev); if (left.length) fail(left.join(' | '));
    if (!lifecycleBlockers('approve', { ...T, versions: [v] }, v, AUTH, [source('EV-QA', 'https://exam-dumps.example.com/x')]).some((m) => m.includes('not supported by a source'))) fail('a third-party source was accepted');
    draft = v;
  });

  await attempt(AREA, 'approve → publish locks the version; a new version leaves it unchanged; archived templates stop', () => {
    const ev = [source('EV-QA')]; const approved = transition(draft, 'Verified', WHO, ev);
    refused('changing an approved version', () => addDomain(approved, { code: '9', name: 'Late' }, WHO));
    let t = publish({ ...T, versions: [approved] }, approved.id, WHO, ev); const first = text(t.versions[0]);
    if (templateStatusOf(t) !== 'published' || !t.versions[0].sourceReferences?.length) fail('not published');
    for (const f of [() => addDomain(t.versions[0], { code: '9', name: 'x' }, WHO), () => updateVersionInfo(t.versions[0], { label: 'x', versionNumber: '9', changeSummary: '' }, WHO), () => saveSection(t.versions[0], null, { name: 'x', domainIds: [] }, WHO), () => reopenField(t.versions[0], 'parameters.totalQuestions', WHO), () => addReviewNote(t.versions[0], 'x', WHO)]) refused('changing a published version', f);
    const links = { certifications: [{ ...readBlueprintStore().certifications[0], id: 'CERT-QA' }] };
    refused('saving a changed published version', () => checkTemplates([t], [{ ...t, versions: [{ ...t.versions[0], label: 'x' }] }], links));
    t = createVersion(t, t.publishedVersionId!, 'Edition 2', '2.0', WHO, 'Next').bp;
    if (text(t.versions[1]) !== first || t.versions[0].sections!.some((s) => s.domainIds.some((d) => !t.versions[0].domains.some((x) => x.id === d)))) fail('the published version changed, or the copy is broken');
    const a = archiveTemplate(t, WHO); if (!lifecycleBlockers('publish', a, a.versions[0], AUTH, ev)[0].includes('archived') || templateStatusOf(a) !== 'archived') fail('archive');
  });

  const adapter = new SimulatedBlueprintResearchAdapter({ jobs: DISCOVERY_JOBS0, blueprints: BLUEPRINTS0, evidence: EVIDENCE0 }, 1);
  const research = async (certificationId: string) => { const log: BlueprintDiscoveryJob[] = []; const c = readBlueprintStore().certifications.find((x) => x.id === certificationId)!; const r = await adapter.run(`JOB-${certificationId}`, { providerId: c.providerId, certificationId, certificationName: c.name, certificationCode: c.code, officialWebsite: c.officialWebsite, instructions: '', requestedBy: 'QA' }, (j) => log.push(j)); return { ...r, log, f: r.job.findings ?? fail('no findings') }; };

  await attempt(AREA, 'simulated research returns findings on the job only; unknown values stay open and nothing is verified', async () => {
    const before = text(readBlueprintStore().blueprints);
    for (const id of ['CERT-PMP', 'CERT-CCNA', 'CERT-AWS-SAA', 'CERT-SAMPLE-OPS']) {
      const { f, job } = await research(id);
      if (job.status !== 'AI Research Completed' || f.status !== 'AI Research Completed') fail(`${id}: ${job.status}`);
      if (fieldRefs(f).some((r) => r.field.verification === 'human-verified')) fail(`${id}: a value came back verified`);
      if (id === 'CERT-AWS-SAA' && (f.domains.length || fieldRefs(f).some((r) => r.field.value !== null))) fail('AWS: a value was invented');
      if (['CERT-PMP', 'CERT-SAMPLE-OPS'].includes(id) && !fieldRefs(f).some((r) => r.field.verification === 'conflict')) fail(`${id}: conflict hidden`);
    }
    if (text(readBlueprintStore().blueprints) !== before) fail('research changed the templates');
  });

  await attempt(AREA, 'reviewed findings become a Draft; open values and conflicts stay open', async () => {
    let { f } = await research('CERT-SAMPLE-OPS'); const t = newTemplate('BP-SAMPLE-OPS', 'CERT-SAMPLE-OPS', 'x', WHO), info = { label: 'From research', versionNumber: '1.0', changeSummary: '' };
    refused('verifying a conflict', () => verifyField(f, 'parameters.totalQuestions', WHO));
    f = resolveConflict(f, 'parameters.totalQuestions', 0, WHO, 'Newer document');
    const d = draftFromResearch(f, t, info, WHO); const tpl = { ...t, versions: [d] };
    if (d.status !== 'Draft' || d.blueprintId !== t.id || d.parameters.totalQuestions.value !== 80 || d.identity.examCode.state !== 'needs-verification' || tpl.publishedVersionId) fail('conversion');
    checkTemplates([], [tpl], readBlueprintStore());
    refused('converting twice', () => draftFromResearch(d, t, info, WHO)); refused('converting into an archived template', () => draftFromResearch(f, archiveTemplate(t, WHO), info, WHO));
  });

  await attempt(AREA, 'fictional samples are never offered to Academies; inactive records are not selectable', async () => {
    const c = readBlueprintStore(), s = c.providers.find((p) => p.illustrative) ?? fail('no sample authority');
    if (readBlueprintCatalogue().entries.some((e) => e.certification.providerId === s.id)) fail('a sample is visible to Academies');
    if (!validateTemplateSelection({ authorityId: s.id, certificationId: 'CERT-SAMPLE-SVC', templateId: 'BP-SAMPLE-SVC', templateVersionId: 'BPV-SAMPLE-SVC-2' }, c).some((i) => i.code === 'authority-illustrative')) fail('a sample can be selected');
    if (c.evidence.some((e) => e.certificationId.startsWith('CERT-SAMPLE') && !/made-up/i.test(e.statement))) fail('a sample source is not labelled');
    await authorityRepository.update('PRV-CISCO', { status: 'Inactive' });
    const e = readBlueprintCatalogue().entries.find((x) => x.certification.id === 'CERT-CCNA')!; if (e.published || !e.reason?.includes('inactive')) fail('an inactive authority is selectable');
    demo.deleteMany(demo.keys('adm:bp:'));
  });

  await attempt(AREA, 'catalogues saved by the previous version gain the samples and keep their own records', () => {
    const own = [{ ...EVIDENCE0[0], notes: 'My note' }], up = upgradeCatalogue('certifications/blueprint-sources', own, EVIDENCE0);
    if (up.length !== EVIDENCE0.length || up[0].notes !== 'My note') fail('sources');
    if (upgradeCatalogue('certifications/blueprint-discovery-jobs', DISCOVERY_JOBS0.slice(0, 2), DISCOVERY_JOBS0).length !== DISCOVERY_JOBS0.length) fail('research');
  });
}
