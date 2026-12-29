import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { MemoryPrisma } from '../support/memory-prisma';

/**
 * Task 2.13 — unit/static tests only, no integration run against the
 * shared development database (brief §4/§2.4). `MemoryPrisma` has no
 * triggers or RLS, so the database-level backstops
 * (`template_reviews_separation_of_duty_chk`, the RLS policies, the
 * immutability triggers) are not exercised here — only the service-level
 * checks that mirror them are. That gap is recorded in
 * `PHASE_2_COMPLETION_REPORT.md`, not hidden.
 */
function buildDb(): MemoryPrisma {
  return new MemoryPrisma({
    certificationTemplate: {},
    certificationTemplateVersion: {},
    templateDomain: {},
    templateTopic: {},
    templateSection: {},
    templateFieldRecord: {},
    templateFieldEvidence: {},
    templateVersionContributor: {},
    templateReview: {},
    blueprintSourceDocument: {},
    certificationExam: {},
    certificationAuthority: {},
    auditLog: {},
  });
}

let db: MemoryPrisma;
let audit: AuditService;
let shared: TemplateSharedQueries;
let validation: TemplateValidationService;
let templates: OfficialTemplatesService;
let workflow: TemplateWorkflowService;
let evidence: TemplateSourceEvidenceService;
let storage: { buildKey: (id: string, name: string) => string; put: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };

const table = (name: string) => db.tables[name]!;
const actions = () => table('auditLog').map((a) => a.action);

beforeEach(() => {
  db = buildDb();
  table('certificationAuthority').push({ id: 'auth-1', status: 'active' });
  table('certificationExam').push({
    id: 'exam-1',
    status: 'active',
    authorityId: 'auth-1',
    certificationId: 'cert-1',
  });
  audit = new AuditService(db as never);
  shared = new TemplateSharedQueries(db as never);
  validation = new TemplateValidationService();
  templates = new OfficialTemplatesService(db as never, audit, shared);
  workflow = new TemplateWorkflowService(db as never, audit, shared, validation);
  storage = {
    buildKey: (id: string, name: string) => `source-documents/${id}/${name}`,
    put: vi.fn(),
    get: vi.fn(),
  };
  evidence = new TemplateSourceEvidenceService(db as never, storage as never, audit, shared);
});

describe('TemplateValidationService.structuralBlockers', () => {
  const version = (overrides: Partial<Record<string, number | null>> = {}) => ({
    durationMinutes: null,
    totalQuestions: null,
    scoredQuestions: null,
    unscoredQuestions: null,
    ...overrides,
  });

  it('blocks when there are no domains', () => {
    expect(validation.structuralBlockers(version(), [], [])).toContain('No domains are defined.');
  });

  it('blocks when exact weights do not total 100%', () => {
    const blockers = validation.structuralBlockers(
      version(),
      [{ weightPct: 40, weightMinPct: null, weightMaxPct: null }, { weightPct: 40, weightMinPct: null, weightMaxPct: null }],
      [],
    );
    expect(blockers.some((b) => b.includes('not 100%'))).toBe(true);
  });

  it('accepts exact weights that total 100%', () => {
    const blockers = validation.structuralBlockers(
      version(),
      [{ weightPct: 60, weightMinPct: null, weightMaxPct: null }, { weightPct: 40, weightMinPct: null, weightMaxPct: null }],
      [],
    );
    expect(blockers).toEqual([]);
  });

  it('blocks when weight ranges cannot reach 100% between them', () => {
    const blockers = validation.structuralBlockers(
      version(),
      [{ weightPct: null, weightMinPct: 10, weightMaxPct: 20 }, { weightPct: null, weightMinPct: 10, weightMaxPct: 20 }],
      [],
    );
    expect(blockers.some((b) => b.includes('weight ranges'))).toBe(true);
  });

  it('blocks when scored + unscored does not equal total', () => {
    const blockers = validation.structuralBlockers(
      version({ totalQuestions: 100, scoredQuestions: 80, unscoredQuestions: 10 }),
      [{ weightPct: 100, weightMinPct: null, weightMaxPct: null }],
      [],
    );
    expect(blockers.some((b) => b.includes('add up to the total'))).toBe(true);
  });

  it('blocks when section durations exceed the exam duration', () => {
    const blockers = validation.structuralBlockers(
      version({ durationMinutes: 60 }),
      [{ weightPct: 100, weightMinPct: null, weightMaxPct: null }],
      [{ durationMinutes: 40 }, { durationMinutes: 40 }],
    );
    expect(blockers.some((b) => b.includes('exam duration'))).toBe(true);
  });
});

describe('TemplateValidationService.reviewBlockers', () => {
  it('blocks unverified and conflicted fields', () => {
    const blockers = validation.reviewBlockers([
      { fieldPath: 'a', state: 'known', verification: 'unverified', hasAcceptedEvidence: true },
      { fieldPath: 'b', state: 'known', verification: 'conflict', hasAcceptedEvidence: true },
    ]);
    expect(blockers).toHaveLength(2);
  });

  it('blocks a known field with no accepted evidence', () => {
    const blockers = validation.reviewBlockers([
      { fieldPath: 'a', state: 'known', verification: 'verified', hasAcceptedEvidence: false },
    ]);
    expect(blockers.some((b) => b.includes('no accepted evidence'))).toBe(true);
  });

  it('does not block a verified field with evidence, or a not_disclosed field', () => {
    const blockers = validation.reviewBlockers([
      { fieldPath: 'a', state: 'known', verification: 'verified', hasAcceptedEvidence: true },
      { fieldPath: 'b', state: 'not_disclosed', verification: 'verified', hasAcceptedEvidence: false },
    ]);
    expect(blockers).toEqual([]);
  });
});

describe('OfficialTemplatesService.create', () => {
  it('creates a template and its first draft version, with the author recorded as a contributor', async () => {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    expect(result.kind).toBe('official');
    expect(result.certificationId).toBe('cert-1');
    expect(result.authorityId).toBe('auth-1');
    expect(result.versions[0]!.versionNumber).toBe(1);
    expect(result.versions[0]!.status).toBe('draft');
    expect(table('templateVersionContributor')).toMatchObject([
      { templateVersionId: result.versions[0]!.id, userId: 'author-1' },
    ]);
    expect(actions()).toContain('certification_template.create');
  });

  it('rejects an exam that does not exist', async () => {
    await expect(templates.create('author-1', { title: 'X', certificationExamId: 'missing' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects a second official template for the same exam', async () => {
    await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    await expect(templates.create('author-2', { title: 'PMP v2', certificationExamId: 'exam-1' })).rejects.toThrow(
      ConflictException,
    );
  });
});

describe('OfficialTemplatesService.updateVersion', () => {
  async function createDraft() {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    return { templateId: result.id, versionId: result.versions[0]!.id };
  }

  it('edits a draft, replacing domains and sections, and bumps the revision counter', async () => {
    const { templateId, versionId } = await createDraft();
    const updated = await templates.updateVersion('author-1', templateId, versionId, {
      revision: 0,
      durationMinutes: 180,
      domains: [{ domainKey: 'd1', name: 'Domain 1', order: 0, weightPct: 100, topics: [{ title: 'T1', order: 0 }] }],
      sections: [{ name: 'Section 1', order: 0, durationMinutes: 180 }],
    });
    expect(updated.revisionCounter).toBe(1);
    expect(table('templateDomain')).toHaveLength(1);
    expect(table('templateTopic')).toHaveLength(1);
    expect(table('templateSection')).toHaveLength(1);
  });

  it('rejects a stale revision (optimistic concurrency)', async () => {
    const { templateId, versionId } = await createDraft();
    await expect(
      templates.updateVersion('author-1', templateId, versionId, { revision: 99 }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects editing a version that is no longer a draft', async () => {
    const { templateId, versionId } = await createDraft();
    table('certificationTemplateVersion').find((v) => v.id === versionId)!.status = 'in_review';
    await expect(
      templates.updateVersion('author-1', templateId, versionId, { revision: 0 }),
    ).rejects.toThrow(ConflictException);
  });
});

describe('TemplateSourceEvidenceService', () => {
  async function createDraft() {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    return { templateId: result.id, versionId: result.versions[0]!.id };
  }

  it('uploads a standalone source document with no discovery request, storing the human-asserted source type as-is', async () => {
    const { templateId, versionId } = await createDraft();
    const file = { originalname: 'handbook.pdf', mimetype: 'application/pdf', size: 1024, buffer: Buffer.from('x') };
    const doc = await evidence.uploadSourceDocument('author-1', templateId, versionId, file, {
      sourceType: 'official',
      title: 'Exam Content Outline',
    });
    expect(doc.discoveryRequestId).toBeUndefined();
    expect(doc.sourceType).toBe('official');
    expect(storage.put).toHaveBeenCalledOnce();
    expect(actions()).toContain('certification_template_source_document.create');
  });

  it('rejects an unsupported file extension', async () => {
    const { templateId, versionId } = await createDraft();
    const file = { originalname: 'virus.exe', mimetype: 'application/octet-stream', size: 10, buffer: Buffer.from('x') };
    await expect(
      evidence.uploadSourceDocument('author-1', templateId, versionId, file, { sourceType: 'unverified' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires a source document when a field is declared known', async () => {
    const { templateId, versionId } = await createDraft();
    await expect(
      evidence.setFieldValue('author-1', templateId, versionId, 'passingScore', { state: 'known' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts a not_disclosed field with no evidence', async () => {
    const { templateId, versionId } = await createDraft();
    const field = await evidence.setFieldValue('author-1', templateId, versionId, 'passingScore', {
      state: 'not_disclosed',
    });
    expect(field.state).toBe('not_disclosed');
    expect(table('templateFieldEvidence')).toHaveLength(0);
  });

  it('sets a known field value together with its evidence', async () => {
    const { templateId, versionId } = await createDraft();
    const file = { originalname: 'handbook.pdf', mimetype: 'application/pdf', size: 1024, buffer: Buffer.from('x') };
    const doc = await evidence.uploadSourceDocument('author-1', templateId, versionId, file, {
      sourceType: 'official',
    });
    const field = await evidence.setFieldValue('author-1', templateId, versionId, 'passingScore', {
      state: 'known',
      sourceDocumentId: doc.id,
      quotation: 'Passing score is 61%.',
      quotationFound: true,
    });
    expect(table('templateFieldEvidence')).toMatchObject([{ fieldRecordId: field.id, sourceDocumentId: doc.id }]);
  });
});

describe('TemplateWorkflowService — lifecycle and separation of duties', () => {
  async function readyDraft() {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    const templateId = result.id;
    const versionId = result.versions[0]!.id;
    await templates.updateVersion('author-1', templateId, versionId, {
      revision: 0,
      domains: [{ domainKey: 'd1', name: 'Domain 1', order: 0, weightPct: 100 }],
    });
    return { templateId, versionId };
  }

  it('blocks submission when structural blockers remain', async () => {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    await expect(workflow.submit('author-1', result.id, result.versions[0]!.id)).rejects.toThrow(ConflictException);
  });

  it('submits a structurally complete draft', async () => {
    const { templateId, versionId } = await readyDraft();
    const updated = await workflow.submit('author-1', templateId, versionId);
    expect(updated.status).toBe('in_review');
    expect(actions()).toContain('certification_template_version.submit');
  });

  it('forbids the author from verifying their own submission', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await expect(workflow.verify('author-1', templateId, versionId)).rejects.toThrow(ForbiddenException);
  });

  it('blocks verification while a field is unverified or lacks accepted evidence', async () => {
    const { templateId, versionId } = await readyDraft();
    await evidence.setFieldValue('author-1', templateId, versionId, 'passingScore', {
      state: 'known',
      sourceDocumentId: (
        await evidence.uploadSourceDocument('author-1', templateId, versionId, {
          originalname: 'h.pdf',
          mimetype: 'application/pdf',
          size: 1,
          buffer: Buffer.from('x'),
        }, { sourceType: 'official' })
      ).id,
    });
    await workflow.submit('author-1', templateId, versionId);
    await expect(workflow.verify('reviewer-1', templateId, versionId)).rejects.toThrow(ConflictException);
  });

  it('a different reviewer can verify once every field is decided', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    const updated = await workflow.verify('reviewer-1', templateId, versionId);
    expect(updated.status).toBe('verified');
    expect(updated.verifiedByUserId).toBe('reviewer-1');
    expect(table('templateReview')).toMatchObject([{ decision: 'verify', actorUserId: 'reviewer-1' }]);
  });

  it('forbids the author from publishing their own version', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    await expect(workflow.publish('author-1', templateId, versionId)).rejects.toThrow(ForbiddenException);
  });

  it('forbids the verifier from publishing what they verified', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    await expect(workflow.publish('reviewer-1', templateId, versionId)).rejects.toThrow(ForbiddenException);
  });

  it('a distinct third person may publish', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    const published = await workflow.publish('publisher-1', templateId, versionId);
    expect(published.status).toBe('published');
    expect(published.publishedByUserId).toBe('publisher-1');
    expect(actions()).toContain('certification_template_version.publish');
  });

  it('rejects publishing twice (concurrency-safe status condition)', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    await workflow.publish('publisher-1', templateId, versionId);
    await expect(workflow.publish('publisher-1', templateId, versionId)).rejects.toThrow(ConflictException);
  });

  it('supersedes the previously published version when a new one is published', async () => {
    const first = await readyDraft();
    await workflow.submit('author-1', first.templateId, first.versionId);
    await workflow.verify('reviewer-1', first.templateId, first.versionId);
    await workflow.publish('publisher-1', first.templateId, first.versionId);

    const secondVersion = await templates.createVersion('author-1', first.templateId, first.versionId);
    await workflow.submit('author-1', first.templateId, secondVersion.id);
    await workflow.verify('reviewer-1', first.templateId, secondVersion.id);
    await workflow.publish('publisher-1', first.templateId, secondVersion.id);

    const firstRow = table('certificationTemplateVersion').find((v) => v.id === first.versionId)!;
    expect(firstRow.status).toBe('superseded');
    const secondRow = table('certificationTemplateVersion').find((v) => v.id === secondVersion.id)!;
    expect(secondRow.supersedesVersionId).toBe(first.versionId);
  });

  it('requires a reason to reject or request changes', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await expect(workflow.reject('reviewer-1', templateId, versionId)).rejects.toThrow(BadRequestException);
    await expect(workflow.requestChanges('reviewer-1', templateId, versionId)).rejects.toThrow(BadRequestException);
  });

  it('a publisher can return a verified version for changes, clearing its verification', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    const returned = await workflow.requestChanges('publisher-1', templateId, versionId, 'Found a problem.');
    expect(returned.status).toBe('changes_requested');
    expect(returned.verifiedByUserId).toBeNull();
  });

  it('suspends and reinstates a published version', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    await workflow.publish('publisher-1', templateId, versionId);
    const suspended = await workflow.suspend('publisher-1', templateId, versionId, 'Safety concern.');
    expect(suspended.status).toBe('suspended');
    const reinstated = await workflow.reinstate('publisher-1', templateId, versionId);
    expect(reinstated.status).toBe('published');
  });

  it('retires a published version (terminal)', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    await workflow.publish('publisher-1', templateId, versionId);
    const retired = await workflow.retire('publisher-1', templateId, versionId, 'End of life.');
    expect(retired.status).toBe('retired');
    await expect(workflow.retire('publisher-1', templateId, versionId)).rejects.toThrow(ConflictException);
  });

  it('blocks publication when the certification exam is no longer active', async () => {
    const { templateId, versionId } = await readyDraft();
    await workflow.submit('author-1', templateId, versionId);
    await workflow.verify('reviewer-1', templateId, versionId);
    table('certificationExam').find((e) => e.id === 'exam-1')!.status = 'retired';
    await expect(workflow.publish('publisher-1', templateId, versionId)).rejects.toThrow(ConflictException);
  });
});

describe('TemplateCatalogueService', () => {
  it('reports no published version for a template that only has a draft', async () => {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    const catalogue = new TemplateCatalogueService(db as never);
    const found = await catalogue.getPublished(result.id);
    expect(found.version).toBeNull();
  });

  it('returns the published version and its structure once published', async () => {
    const result = await templates.create('author-1', { title: 'PMP', certificationExamId: 'exam-1' });
    await templates.updateVersion('author-1', result.id, result.versions[0]!.id, {
      revision: 0,
      domains: [{ domainKey: 'd1', name: 'Domain 1', order: 0, weightPct: 100 }],
    });
    await workflow.submit('author-1', result.id, result.versions[0]!.id);
    await workflow.verify('reviewer-1', result.id, result.versions[0]!.id);
    await workflow.publish('publisher-1', result.id, result.versions[0]!.id);

    const catalogue = new TemplateCatalogueService(db as never);
    const found = await catalogue.getPublished(result.id);
    expect(found.version?.status).toBe('published');
    expect(found.domains).toHaveLength(1);
  });
});
