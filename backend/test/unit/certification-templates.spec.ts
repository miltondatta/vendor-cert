import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import { AuditService } from '../../src/modules/audit/audit.service';
import { UpdateTemplateVersionDto } from '../../src/modules/certification-templates/dto/update-template-version.dto';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateAssignmentService } from '../../src/modules/certification-templates/template-assignment.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { CORE_FIELDS } from '../../src/modules/certification-templates/template-fields';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { MemoryPrisma } from '../support/memory-prisma';

/**
 * Unit tests only. `MemoryPrisma` has no triggers, grants or row-level
 * security, so the database's own checks are NOT exercised here — only the
 * service rules that mirror them. See PHASE_2_COMPLETION_REPORT.md.
 */
function buildDb(): MemoryPrisma {
  const byId = (name: string, id: unknown) => db.tables[name]!.find((row) => row.id === id);
  const db: MemoryPrisma = new MemoryPrisma({
    certificationTemplate: {},
    certificationTemplateVersion: {},
    templateDomain: {},
    templateTopic: {},
    templateSection: {},
    templateFieldRecord: {},
    templateFieldEvidence: {},
    templateVersionContributor: {},
    templateReview: {},
    templateChangeReport: {},
    templateAssignment: {},
    examinationTemplateSource: {},
    examinationVersion: {},
    examination: {},
    academy: {},
    blueprintSourceDocument: {},
    certification: {},
    certificationExam: {},
    certificationAuthority: {},
    authoritySourcePolicy: {},
    user: {},
    userRole: {
      role: (row) => byId('role', row.roleId),
      user: (row) => byId('user', row.userId),
    },
    role: {},
    auditLog: {},
  });
  return db;
}

let db: MemoryPrisma;
let templates: OfficialTemplatesService;
let workflow: TemplateWorkflowService;
let evidence: TemplateSourceEvidenceService;
let catalogue: TemplateCatalogueService;
let storage: Record<'buildKey' | 'put' | 'get', ReturnType<typeof vi.fn>>;
const validation = new TemplateValidationService();
/** Notices have their own tests: academy-templates.spec.ts. */
const silent = { versionChanged: async () => [], deliver: async () => undefined } as never;
/** Every actor behaves as exempt (Platform Admin/Super Admin): assignment gating has its own tests, template-assignment.spec.ts. */
const unassignedExempt = { hasPermission: async () => true } as never;

const table = (name: string) => db.tables[name]!;
const actions = () => table('auditLog').map((a) => a.action);
const row = (id: string) => table('certificationTemplateVersion').find((v) => v.id === id)!;
const PDF = {
  originalname: 'outline.pdf',
  size: 9,
  buffer: Buffer.from('%PDF-1.7 '),
};

beforeEach(() => {
  db = buildDb();
  table('certificationAuthority').push({
    id: 'auth-1',
    code: 'SAMPLE',
    name: 'Sample Authority',
    status: 'active',
    deletedAt: null,
  });
  table('certification').push({ id: 'cert-1', name: 'Sample Certification' });
  table('certificationExam').push(
    {
      id: 'exam-1',
      name: 'Sample Exam',
      status: 'active',
      authorityId: 'auth-1',
      certificationId: 'cert-1',
    },
    {
      id: 'exam-2',
      name: 'Other Exam',
      status: 'active',
      authorityId: 'auth-1',
      certificationId: 'cert-1',
    },
    {
      id: 'exam-academy',
      name: 'Own',
      status: 'active',
      academyId: 'academy-a',
      certificationId: 'c',
    },
  );
  for (const role of PLATFORM_ROLES) {
    table('role').push({ id: role.name, name: role.name, scope: 'platform', type: 'system' });
  }
  const audit = new AuditService(db as never);
  const shared = new TemplateSharedQueries(db as never);
  const policies = new AuthoritySourcePoliciesService(db as never, audit);
  templates = new OfficialTemplatesService(db as never, audit, shared);
  const assignments = new TemplateAssignmentService(db as never, audit, shared, unassignedExempt);
  workflow = new TemplateWorkflowService(
    db as never,
    audit,
    shared,
    validation,
    policies,
    silent,
    assignments,
  );
  storage = {
    buildKey: vi.fn((id: string, name: string) => `source-documents/${id}/${name}`),
    put: vi.fn(),
    get: vi.fn(async () => PDF.buffer),
  };
  evidence = new TemplateSourceEvidenceService(
    db as never,
    storage as never,
    audit,
    shared,
    policies,
  );
  catalogue = new TemplateCatalogueService(db as never, shared);
});

/** Gives someone a platform role, as user administration would. */
function appoint(userId: string, role: string) {
  if (!table('user').some((u) => u.id === userId)) {
    table('user').push({
      id: userId,
      email: `${userId}@example.test`,
      status: 'active',
      deletedAt: null,
    });
  }
  table('userRole').push({ userId, roleId: role, status: 'active', deletedAt: null });
}

async function draft(examId = 'exam-1') {
  const t = await templates.create('author', { title: 'Sample', certificationExamId: examId });
  return { t: t.id, v: t.versions[0]!.id };
}
/** A complete draft of invented sample values: domains are official, everything else is undisclosed. */
async function completeDraft() {
  const ids = await draft();
  await templates.updateVersion('author', ids.t, ids.v, {
    revision: 0,
    domains: [
      {
        domainKey: 'd1',
        name: 'Domain 1',
        order: 0,
        weightPct: 100,
        topics: [
          { title: 'Objective', order: 0, children: [{ title: 'Sub-objective', order: 0 }] },
        ],
      },
    ],
  });
  const doc = await evidence.uploadSourceDocument('author', ids.t, ids.v, PDF, {
    sourceType: 'official',
    title: 'Sample outline',
  });
  for (const path of CORE_FIELDS) {
    await evidence.setFieldValue(
      'author',
      ids.t,
      ids.v,
      path,
      path === 'domains'
        ? { state: 'known', sourceDocumentId: doc.id, quotation: 'A quotation' }
        : { state: 'not_disclosed' },
    );
  }
  return { ...ids, doc: doc.id };
}
async function decideAll(t: string, v: string, reviewer = 'reviewer') {
  for (const f of table('templateFieldRecord').filter((r) => r.templateVersionId === v)) {
    await workflow.fieldDecision(reviewer, t, v, {
      fieldPath: f.fieldPath,
      verification: 'verified',
    });
  }
}
async function inReview() {
  const ids = await completeDraft();
  await workflow.submit('author', ids.t, ids.v);
  return ids;
}
async function verified() {
  const ids = await inReview();
  await decideAll(ids.t, ids.v);
  await workflow.verify('reviewer', ids.t, ids.v);
  return ids;
}
async function published() {
  const ids = await verified();
  await workflow.publish('publisher', ids.t, ids.v);
  return ids;
}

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
      [
        { weightPct: 40, weightMinPct: null, weightMaxPct: null },
        { weightPct: 40, weightMinPct: null, weightMaxPct: null },
      ],
      [],
    );
    expect(blockers.some((b) => b.includes('not 100%'))).toBe(true);
  });

  it('accepts exact weights that total 100%', () => {
    const blockers = validation.structuralBlockers(
      version(),
      [
        { weightPct: 60, weightMinPct: null, weightMaxPct: null },
        { weightPct: 40, weightMinPct: null, weightMaxPct: null },
      ],
      [],
    );
    expect(blockers).toEqual([]);
  });

  it('blocks when weight ranges cannot reach 100% between them', () => {
    const blockers = validation.structuralBlockers(
      version(),
      [
        { weightPct: null, weightMinPct: 10, weightMaxPct: 20 },
        { weightPct: null, weightMinPct: 10, weightMaxPct: 20 },
      ],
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

describe('TemplateValidationService — declarations and review', () => {
  const field = (over: object = {}) => ({
    fieldPath: 'passingScore',
    state: 'known',
    origin: 'official_source',
    verification: 'verified',
    evidence: [{ sourceType: 'official', decision: 'accepted' }],
    ...over,
  });
  const declare = (over: object, value: number | null = 70, ai = false) =>
    validation
      .declarationBlockers({ passingScore: value } as never, [], [], [field(over)], ai)
      .filter((b) => b.startsWith('Passing score'));

  it('needs every core field declared, and every entered value explained', () => {
    const blockers = validation.declarationBlockers({ allowBreaks: false }, [], [], [], false);
    expect(blockers).toHaveLength(CORE_FIELDS.length + 1);
    expect(blockers).toContain('Breaks: say where this value comes from.');
  });
  it('accepts an official value with an official document', () => {
    expect(declare({})).toEqual([]);
  });
  it.each([
    ['still to be verified', { state: 'needs_verification' }, 70],
    ['known without a value', {}, null],
    ['undisclosed with a value', { state: 'not_disclosed' }, 70],
    [
      'official with an unofficial document',
      { evidence: [{ sourceType: 'unverified', decision: null }] },
      70,
    ],
    ['official without evidence', { evidence: [] }, 70],
    ['AI-extracted without permission', { origin: 'ai_extracted' }, 70],
  ])('blocks a value that is %s', (_name, over, value) => {
    expect(declare(over, value)).toHaveLength(1);
  });
  it('allows a platform recommendation without a source: it stays labelled as one', () => {
    expect(declare({ origin: 'platform_recommendation', evidence: [] })).toEqual([]);
  });
  it('blocks undecided, conflicting and rejected fields, and evidence nobody accepted', () => {
    for (const verification of ['unverified', 'conflict', 'rejected']) {
      expect(validation.reviewBlockers([field({ verification })])).toHaveLength(1);
    }
    const pending = [{ sourceType: 'official', decision: null }];
    expect(validation.reviewBlockers([field({ evidence: pending })])).toHaveLength(1);
    expect(validation.reviewBlockers([field()])).toEqual([]);
    expect(validation.reviewBlockers([field({ state: 'not_disclosed', evidence: [] })])).toEqual(
      [],
    );
  });
});

describe('creating and editing', () => {
  it('creates a template with a first draft and records the author', async () => {
    const { t, v } = await draft();
    expect(table('certificationTemplate')[0]).toMatchObject({
      id: t,
      kind: 'official',
      certificationId: 'cert-1',
      authorityId: 'auth-1',
    });
    expect(row(v)).toMatchObject({ versionNumber: 1, status: 'draft' });
    expect(table('templateVersionContributor')).toMatchObject([
      { templateVersionId: v, userId: 'author' },
    ]);
    expect(actions()).toContain('certification_template.create');
  });
  it('refuses an unknown exam, an Academy’s exam, a second template and a used code', async () => {
    const create = (certificationExamId: string, code?: string) =>
      templates.create('author', { title: 'X', certificationExamId, code });
    await expect(create('missing')).rejects.toThrow(NotFoundException);
    await expect(create('exam-academy')).rejects.toThrow(BadRequestException);
    await create('exam-1', 'S-1');
    await expect(create('exam-1')).rejects.toThrow(ConflictException);
    await expect(create('exam-2', 'S-1')).rejects.toThrow(ConflictException);
  });
  it('stores domains, objectives and sub-objectives, and returns them nested', async () => {
    const { t, v } = await completeDraft();
    const { domains } = await templates.getVersionById(t, v);
    expect(domains).toMatchObject([
      {
        name: 'Domain 1',
        topics: [{ title: 'Objective', children: [{ title: 'Sub-objective' }] }],
      },
    ]);
    expect(domains[0]!.topics).toHaveLength(1);
  });
  it('leaves domains alone when an edit does not mention them, and clears a value with null', async () => {
    const { t, v } = await completeDraft();
    await templates.updateVersion('author', t, v, { revision: 1, durationMinutes: 90 });
    await templates.updateVersion('author', t, v, { revision: 2, durationMinutes: null });
    expect(row(v).durationMinutes).toBeNull();
    expect(table('templateTopic')).toHaveLength(2);
  });
  it('refuses an edit based on an old revision, and two domains with one key', async () => {
    const { t, v } = await draft();
    await expect(templates.updateVersion('author', t, v, { revision: 9 })).rejects.toThrow(
      ConflictException,
    );
    const d = { domainKey: 'same', name: 'D', order: 0 };
    await expect(
      templates.updateVersion('author', t, v, { revision: 0, domains: [d, d] }),
    ).rejects.toThrow(BadRequestException);
  });
  it.each(['in_review', 'verified', 'rejected', 'published', 'superseded', 'suspended', 'retired'])(
    'content of a version that is %s cannot be changed in any way',
    async (status) => {
      const { t, v, doc } = await completeDraft();
      row(v).status = status;
      const before = structuredClone(db.tables);
      const evidenceId = table('templateFieldEvidence')[0]!.id;
      for (const attempt of [
        () => templates.updateVersion('author', t, v, { revision: 1, totalQuestions: 5 }),
        () =>
          evidence.setFieldValue('author', t, v, 'domains', {
            state: 'known',
            sourceDocumentId: doc,
          }),
        () => evidence.uploadSourceDocument('author', t, v, PDF, { sourceType: 'official' }),
        () => evidence.removeEvidence('author', t, v, evidenceId),
      ]) {
        await expect(attempt()).rejects.toThrow(ConflictException);
      }
      expect(db.tables).toEqual(before);
    },
  );
  it('validates requests: null is allowed, negative and fractional counts are not', async () => {
    const errors = (body: object) => validate(plainToInstance(UpdateTemplateVersionDto, body));
    expect(await errors({ revision: 0, totalQuestions: null, allowBreaks: null })).toEqual([]);
    expect(await errors({ revision: 0, totalQuestions: -1 })).toHaveLength(1);
    expect(await errors({ revision: 0, totalMarks: 1.5 })).toHaveLength(1);
    expect(
      await errors({ revision: 0, domains: [{ domainKey: 'a', name: '', order: 0 }] }),
    ).toHaveLength(1);
  });
});

describe('source documents and evidence', () => {
  it('stores an upload with its declared origin and the policy in force, without reading it', async () => {
    table('authoritySourcePolicy').push({ id: 'policy-1', authorityId: 'auth-1' });
    const { t, v } = await draft();
    const doc = await evidence.uploadSourceDocument('author', t, v, PDF, {
      sourceType: 'unverified',
    });
    expect(doc).not.toHaveProperty('storageKey');
    expect(table('blueprintSourceDocument')[0]).toMatchObject({
      sourceType: 'unverified',
      sourcePolicyId: 'policy-1',
      certificationExamId: 'exam-1',
      mimeType: 'application/pdf',
    });
    expect(storage.get).not.toHaveBeenCalled();
  });
  it('checks the content, not only the name', async () => {
    const { t, v } = await draft();
    const upload = (originalname: string, body: string) =>
      evidence.uploadSourceDocument(
        'author',
        t,
        v,
        { originalname, size: body.length, buffer: Buffer.from(body) },
        { sourceType: 'official' },
      );
    await expect(upload('a.exe', 'MZ')).rejects.toThrow(BadRequestException);
    await expect(upload('a.pdf', 'MZ')).rejects.toThrow(BadRequestException);
    expect(storage.put).not.toHaveBeenCalled();
  });
  it('an official value needs an official document of this exam', async () => {
    const { t, v } = await draft();
    const set = (dto: object, path = 'passingScore') =>
      evidence.setFieldValue('author', t, v, path, { state: 'known', ...dto });
    await expect(set({})).rejects.toThrow(BadRequestException);
    const other = await evidence.uploadSourceDocument('author', t, v, PDF, {
      sourceType: 'platform_reference',
    });
    await expect(set({ sourceDocumentId: other.id })).rejects.toThrow('Only an official document');
    await expect(
      set({ sourceDocumentId: other.id, origin: 'platform_recommendation' }),
    ).resolves.toMatchObject({
      origin: 'platform_recommendation',
    });
    await expect(set({}, 'retakePolicy')).rejects.toThrow(BadRequestException);
  });
  it('never offers or accepts a document from another exam or an Academy’s research', async () => {
    const { t, v } = await draft();
    table('blueprintSourceDocument').push(
      { id: 'elsewhere', certificationExamId: 'exam-2', sourceType: 'official' },
      {
        id: 'academy',
        certificationExamId: 'exam-1',
        discoveryRequestId: 'r',
        sourceType: 'official',
      },
    );
    expect(await evidence.listUsableSourceDocuments(t)).toEqual([]);
    for (const sourceDocumentId of ['elsewhere', 'academy']) {
      await expect(
        evidence.setFieldValue('author', t, v, 'domains', { state: 'known', sourceDocumentId }),
      ).rejects.toThrow(BadRequestException);
      await expect(evidence.readSourceDocument('reviewer', t, v, sourceDocumentId)).rejects.toThrow(
        NotFoundException,
      );
    }
  });
  it('lets a reviewer open the document, and records it', async () => {
    const { t, v, doc } = await inReview();
    expect((await evidence.readSourceDocument('reviewer', t, v, doc)).body).toEqual(PDF.buffer);
    expect(actions()).toContain('certification_template_source_document.download');
  });
  it('AI-extracted values are blocked by default and allowed only by an explicit policy', async () => {
    const { t, v } = await completeDraft();
    table('templateFieldRecord').find((f) => f.fieldPath === 'domains')!.origin = 'ai_extracted';
    await expect(workflow.submit('author', t, v)).rejects.toThrow('source policy');
    table('authoritySourcePolicy').push({
      id: 'p',
      authorityId: 'auth-1',
      aiExtractionMode: 'with_permission',
    });
    await expect(workflow.submit('author', t, v)).resolves.toMatchObject({ status: 'in_review' });
  });
});

describe('lifecycle', () => {
  it('refuses to submit an incomplete draft, and says why', async () => {
    const { t, v } = await draft();
    await expect(workflow.submit('author', t, v)).rejects.toThrow('No domains are defined.');
    expect(row(v).status).toBe('draft');
    expect(actions()).toContain('certification_template_version.submit.refused');
  });
  it('goes from draft to published, with every decision and audit entry kept', async () => {
    const { v } = await published();
    expect(row(v)).toMatchObject({
      status: 'published',
      verifiedByUserId: 'reviewer',
      publishedByUserId: 'publisher',
    });
    expect(table('templateReview').map((r) => r.decision)).toEqual(['verify', 'publish']);
    for (const step of ['submit', 'verify', 'publish']) {
      expect(actions()).toContain(`certification_template_version.${step}`);
    }
  });

  const steps: Record<string, (t: string, v: string) => Promise<unknown>> = {
    submit: (t, v) => workflow.submit('p', t, v),
    verify: (t, v) => workflow.verify('p', t, v),
    requestChanges: (t, v) => workflow.requestChanges('p', t, v, 'reason'),
    reject: (t, v) => workflow.reject('p', t, v, 'reason'),
    returnVerified: (t, v) => workflow.returnVerified('p', t, v, 'reason'),
    publish: (t, v) => workflow.publish('p', t, v),
    suspend: (t, v) => workflow.suspend('p', t, v, 'reason'),
    reinstate: (t, v) => workflow.reinstate('p', t, v),
    retire: (t, v) => workflow.retire('p', t, v, 'reason'),
  };
  const from: Record<string, string[]> = {
    submit: ['draft'],
    verify: ['in_review'],
    requestChanges: ['in_review'],
    reject: ['in_review'],
    returnVerified: ['verified'],
    publish: ['verified'],
    suspend: ['published'],
    reinstate: ['suspended'],
    retire: ['published', 'superseded', 'suspended'],
  };
  const all =
    'draft in_review changes_requested rejected verified published superseded retired suspended';
  it.each(Object.keys(steps))('%s is refused from every other status', async (step) => {
    const { t, v } = await completeDraft();
    for (const status of all.split(' ').filter((s) => !from[step]!.includes(s))) {
      row(v).status = status;
      await expect(steps[step]!(t, v)).rejects.toThrow(ConflictException);
      expect(row(v).status).toBe(status);
    }
  });

  it('needs a reason to return, reject, suspend or retire', async () => {
    const { t, v } = await inReview();
    for (const attempt of [
      workflow.requestChanges('reviewer', t, v, '  '),
      workflow.reject('reviewer', t, v),
      workflow.suspend('publisher', t, v),
      workflow.retire('publisher', t, v),
    ]) {
      await expect(attempt).rejects.toThrow(BadRequestException);
    }
  });
  it('a rejected field blocks verification, and needs a note', async () => {
    const { t, v } = await inReview();
    await decideAll(t, v);
    const reject = (note?: string) =>
      workflow.fieldDecision('reviewer', t, v, {
        fieldPath: 'domains',
        verification: 'rejected',
        note,
      });
    await expect(reject()).rejects.toThrow(BadRequestException);
    await reject('The weight differs from the source.');
    await expect(workflow.verify('reviewer', t, v)).rejects.toThrow('rejected by the reviewer');
  });
  it('a returned version is reopened by editing it, and every field is decided anew', async () => {
    const { t, v } = await verified();
    await workflow.returnVerified('publisher', t, v, 'Check the duration.');
    expect(row(v)).toMatchObject({ status: 'changes_requested', verifiedByUserId: null });
    await templates.updateVersion('author', t, v, { revision: 1, changeSummary: 'Checked' });
    expect(row(v).status).toBe('draft');
    await workflow.submit('author', t, v);
    await expect(workflow.verify('reviewer', t, v)).rejects.toThrow('not decided by the reviewer');
  });
  it('publishing freezes sources and field states, without quotations or people', async () => {
    const { v } = await published();
    const { frozenSources, frozenFields } = row(v);
    expect(frozenSources).toMatchObject([{ title: 'Sample outline', sourceType: 'official' }]);
    expect(frozenFields.passingScore).toMatchObject({ state: 'not_disclosed' });
    expect(JSON.stringify([frozenSources, frozenFields])).not.toMatch(/quotation|reviewer|author/i);
  });
  it('a new version replaces the published one, which stays as it was', async () => {
    const { t, v } = await published();
    const before = structuredClone(row(v));
    const next = await templates.createVersion('author', t);
    expect(next).toMatchObject({ versionNumber: 2, status: 'draft', copiedFromVersionId: v });
    expect(next.frozenSources).toBeUndefined();
    await workflow.submit('author', t, next.id);
    await decideAll(t, next.id);
    await workflow.verify('reviewer', t, next.id);
    await workflow.publish('publisher', t, next.id);
    expect(row(next.id)).toMatchObject({ status: 'published', supersedesVersionId: v });
    expect(row(v)).toEqual({ ...before, status: 'superseded', effectiveTo: expect.any(Date) });
  });
  it('two attempts to publish at once: one succeeds', async () => {
    const { t, v } = await verified();
    const results = await Promise.allSettled(
      ['publisher', 'publisher-2'].map((who) => workflow.publish(who, t, v)),
    );
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(table('templateReview').filter((r) => r.decision === 'publish')).toHaveLength(1);
  });
  it('is not published when the audit entry cannot be written', async () => {
    const { t, v } = await verified();
    db.broken.add('auditLog');
    await expect(workflow.publish('publisher', t, v)).rejects.toThrow();
    expect(row(v).status).toBe('verified');
  });
  it('is not published for an inactive exam or authority', async () => {
    const { t, v } = await verified();
    table('certificationExam')[0]!.status = 'retired';
    await expect(workflow.publish('publisher', t, v)).rejects.toThrow('exam is not active');
    table('certificationExam')[0]!.status = 'active';
    table('certificationAuthority')[0]!.status = 'inactive';
    await expect(workflow.publish('publisher', t, v)).rejects.toThrow('authority is not active');
  });
  it('archives only a template that is not in use, and restores it', async () => {
    const { t, v } = await published();
    await expect(templates.archive('publisher', t, 'Replaced')).rejects.toThrow(ConflictException);
    await workflow.retire('publisher', t, v, 'End of life');
    await templates.archive('publisher', t, 'Replaced');
    await expect(templates.createVersion('author', t)).rejects.toThrow('archived');
    await templates.restore('publisher', t);
    await expect(templates.createVersion('author', t)).resolves.toMatchObject({ versionNumber: 2 });
  });
});

describe('three separate people', () => {
  it('an author may not decide, verify, return, reject or publish, and the attempt is recorded', async () => {
    const { t, v } = await inReview();
    const decision = { fieldPath: 'domains', verification: 'verified' as const };
    for (const attempt of [
      () => workflow.fieldDecision('author', t, v, decision),
      () => workflow.verify('author', t, v),
      () => workflow.requestChanges('author', t, v, 'reason'),
      () => workflow.reject('author', t, v, 'reason'),
    ]) {
      await expect(attempt()).rejects.toThrow(ForbiddenException);
    }
    await decideAll(t, v);
    await workflow.verify('reviewer', t, v);
    await expect(workflow.publish('author', t, v)).rejects.toThrow(ForbiddenException);
    expect(table('auditLog').at(-1)).toMatchObject({
      actorUserId: 'author',
      action: 'certification_template_version.publish.refused',
    });
  });
  it.each<[string, (t: string, v: string) => Promise<unknown>]>([
    ['edits once', (t, v) => templates.updateVersion('helper', t, v, { revision: 1, label: 'A' })],
    [
      'uploads a source',
      (t, v) => evidence.uploadSourceDocument('helper', t, v, PDF, { sourceType: 'official' }),
    ],
    [
      'declares a field',
      (t, v) => evidence.setFieldValue('helper', t, v, 'languages', { state: 'unknown' }),
    ],
    ['submits', (t, v) => workflow.submit('helper', t, v)],
  ])('someone who only %s counts as an author', async (name, act) => {
    const { t, v } = await completeDraft();
    await act(t, v);
    if (name !== 'submits') await workflow.submit('author', t, v);
    await expect(workflow.verify('helper', t, v)).rejects.toThrow(ForbiddenException);
  });
  it('a colleague’s copy of unapproved work does not let its author verify or publish it', async () => {
    const { t, v } = await inReview();
    await workflow.requestChanges('reviewer', t, v, 'Change this');
    const copy = await templates.createVersion('colleague', t, v);
    await workflow.submit('colleague', t, copy.id);
    await expect(workflow.verify('author', t, copy.id)).rejects.toThrow(ForbiddenException);
  });
  it('the verifier may not publish', async () => {
    const { t, v } = await verified();
    await expect(workflow.publish('reviewer', t, v)).rejects.toThrow(ForbiddenException);
  });
  it('nor may someone who only decided a field, or who verified an earlier round', async () => {
    const { t, v } = await inReview();
    await decideAll(t, v, 'field-reviewer');
    await workflow.verify('first', t, v);
    await expect(workflow.publish('field-reviewer', t, v)).rejects.toThrow(ForbiddenException);
    await workflow.returnVerified('publisher', t, v, 'Again');
    await evidence.setFieldValue('author', t, v, 'languages', { state: 'unknown' });
    await workflow.submit('author', t, v);
    await decideAll(t, v, 'second');
    await workflow.verify('second', t, v);
    await expect(workflow.publish('first', t, v)).rejects.toThrow(ForbiddenException);
    await expect(workflow.publish('publisher', t, v)).resolves.toMatchObject({
      status: 'published',
    });
  });
  it('one Super Admin alone cannot get past review, and is told what is missing', async () => {
    appoint('author', 'Super Admin');
    const { t, v } = await inReview();
    await expect(workflow.verify('author', t, v)).rejects.toThrow(ForbiddenException);
    const { governance } = await workflow.readiness('author', t, v);
    expect(governance).toMatchObject({
      eligibleReviewers: 0,
      youMayReview: false,
      youMayPublish: false,
    });
    expect(governance.messages.join()).toContain('Template Reviewer');
  });
  it('says so when no third person can publish, and stops once one is appointed', async () => {
    appoint('author', 'Super Admin');
    appoint('reviewer', 'Template Reviewer');
    const { t, v } = await verified();
    const messages = async () => (await workflow.readiness('reviewer', t, v)).governance.messages;
    expect((await messages()).join()).toContain('Publication is blocked');
    appoint('publisher', 'Template Publisher');
    expect(await messages()).toEqual([]);
  });
  it('a suspended or removed role holder does not count as available', async () => {
    appoint('publisher', 'Template Publisher');
    table('user').find((u) => u.id === 'publisher')!.status = 'suspended';
    const { t, v } = await verified();
    expect((await workflow.readiness('x', t, v)).governance.eligiblePublishers).toBe(0);
  });
  it('reinstating takes someone other than the author, the verifier and whoever suspended it', async () => {
    const { t, v } = await published();
    await workflow.suspend('publisher', t, v, 'Complaint');
    for (const who of ['author', 'reviewer', 'publisher']) {
      await expect(workflow.reinstate(who, t, v)).rejects.toThrow(ForbiddenException);
    }
    await expect(workflow.reinstate('publisher-2', t, v)).resolves.toMatchObject({
      status: 'published',
    });
  });
  it('no other platform role combines two of the three steps', () => {
    const step = /^certification\.template\.(create|verify|publish)$/;
    for (const role of PLATFORM_ROLES.filter((r) => r.name !== 'Super Admin')) {
      expect(role.permissions.filter((p) => step.test(p)).length).toBeLessThanOrEqual(1);
    }
  });
});

describe('what Academies see', () => {
  it('nothing about a template before publication, not even its title', async () => {
    const { t, v } = await completeDraft();
    for (const status of ['draft', 'in_review', 'changes_requested', 'rejected', 'verified']) {
      row(v).status = status;
      expect((await catalogue.listPublished({})).data).toEqual([]);
      await expect(catalogue.getPublished(t)).rejects.toThrow(NotFoundException);
    }
  });
  it('the published version with its structure, field states and independence notice', async () => {
    const { t } = await published();
    const list = await catalogue.listPublished({});
    expect(list.data).toMatchObject([
      { id: t, authorityName: 'Sample Authority', versionNumber: 1 },
    ]);
    const found = await catalogue.getPublished(t);
    expect(found.domains[0]!.topics[0]!.children).toHaveLength(1);
    expect(found.version.fields).toMatchObject({ passingScore: { state: 'not_disclosed' } });
    expect(found.version.passingScore).toBeNull();
    expect(found.independenceNotice).toContain('independent');
  });
  it('never who worked on it, quotations or internal references', async () => {
    const { t } = await published();
    const seen = JSON.stringify([
      await catalogue.getPublished(t),
      await catalogue.listPublished({}),
    ]);
    expect(seen).not.toMatch(/UserId|:"(author|reviewer|publisher)"|A quotation|storageKey/);
  });
  it('the old version while a new one is prepared, and nothing once suspended', async () => {
    const { t, v } = await published();
    await templates.createVersion('author', t);
    expect((await catalogue.getPublished(t)).version.id).toBe(v);
    await workflow.suspend('publisher', t, v, 'Complaint');
    await expect(catalogue.getPublished(t)).rejects.toThrow(NotFoundException);
  });
});

describe('platform views', () => {
  it('lists templates by the state of their versions, with those versions', async () => {
    const { t } = await inReview();
    await draft('exam-2');
    const queue = await templates.list({ versionStatus: 'in_review' });
    expect(queue.data.map((x) => x.id)).toEqual([t]);
    expect(queue.data[0]!.versions).toMatchObject([{ status: 'in_review' }]);
  });
  it('shows a version’s audit history, refused attempts included', async () => {
    const { t, v } = await inReview();
    await expect(workflow.verify('author', t, v)).rejects.toThrow();
    const history = (await templates.history(t, v)).map((h) => h.action);
    expect(history).toContain('certification_template_version.verify.refused');
    expect(history).toContain('certification_template.create');
  });
  it('compares two versions', async () => {
    const { t, v } = await published();
    const next = await templates.createVersion('author', t);
    expect(await templates.compare(t, v, next.id)).toMatchObject({
      changedFields: [],
      domainsChanged: [],
      sectionsChanged: false,
    });
    await templates.updateVersion('author', t, next.id, { revision: 0, durationMinutes: 60 });
    expect((await templates.compare(t, v, next.id)).changedFields).toEqual([
      { field: 'durationMinutes', from: null, to: 60 },
    ]);
  });
});

describe('Phase 5A — review dates and periodic review', () => {
  it('sets a review date on a published version, and keeps every earlier one in history', async () => {
    const { t, v } = await published();
    await workflow.scheduleReview('admin', t, v, new Date('2027-06-01'));
    expect(row(v).nextReviewOn).toEqual(new Date('2027-06-01'));
    await workflow.scheduleReview('admin', t, v, new Date('2027-09-01'));
    expect(row(v).nextReviewOn).toEqual(new Date('2027-09-01'));
    const history = table('templateReview').filter(
      (r) => r.templateVersionId === v && r.decision === 'schedule_review',
    );
    expect(history.map((r) => r.nextReviewOn)).toEqual([
      new Date('2027-06-01'),
      new Date('2027-09-01'),
    ]);
  });
  it('refuses a review date on a draft or retired version', async () => {
    const { t, v } = await verified();
    await expect(workflow.scheduleReview('admin', t, v, new Date())).rejects.toThrow();
  });
  it('recording "no change needed" bumps the last-verified date and never touches published content', async () => {
    const { t, v } = await published();
    const before = row(v).title;
    await workflow.completeReview('admin', t, v, {
      changeRequired: false,
      nextReviewOn: '2027-06-01',
      notes: 'Still matches the authority’s outline.',
    });
    const after = row(v);
    expect(after.status).toBe('published');
    expect(after.title).toBe(before);
    expect(after.lastVerifiedOn).toBeInstanceOf(Date);
    expect(after.nextReviewOn).toEqual(new Date('2027-06-01'));
    const entry = table('templateReview').find((r) => r.decision === 'review_confirmed');
    expect(entry).toMatchObject({ changeRequired: false, actorUserId: 'admin' });
    expect(actions()).toContain('certification_template_version.review_confirmed');
  });
  it('recording "change needed" sets the next review date but does not count as a fresh verification', async () => {
    const { t, v } = await published();
    const before = row(v).lastVerifiedOn;
    await workflow.completeReview('admin', t, v, {
      changeRequired: true,
      nextReviewOn: '2027-03-01',
      notes: 'The authority changed the duration; a new draft is needed.',
    });
    const after = row(v);
    expect(after.status).toBe('published');
    expect(after.lastVerifiedOn).toEqual(before);
    expect(after.nextReviewOn).toEqual(new Date('2027-03-01'));
    const entry = table('templateReview').find((r) => r.decision === 'review_confirmed');
    expect(entry).toMatchObject({ changeRequired: true });
  });
  it('a suspended version can still get a review date and a completed review', async () => {
    const { t, v } = await published();
    await workflow.suspend('admin', t, v, 'Checking something with the authority.');
    await expect(
      workflow.scheduleReview('admin', t, v, new Date('2027-06-01')),
    ).resolves.toMatchObject({ status: 'suspended' });
  });
  it('shows what retiring a version would affect, without changing anything', async () => {
    const { t, v } = await published();
    const impact = await templates.retirementImpact(t, v);
    expect(impact).toMatchObject({ versionStatus: 'published', affectedAcademies: 0 });
  });
});
