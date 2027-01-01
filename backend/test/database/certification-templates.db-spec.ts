import { randomUUID } from 'node:crypto';
import { type Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE, testDatabaseUrl } from '../../scripts/test-database-url';
import { AuditService } from '../../src/modules/audit/audit.service';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { CORE_FIELDS } from '../../src/modules/certification-templates/template-fields';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';

/**
 * The Phase 2 rules inside PostgreSQL: triggers, constraints, grants and
 * row-level security, with the real database accounts, and the real services
 * on top of them. All data is synthetic and named so. Decisions can never be
 * deleted, so each run uses its own ids instead of cleaning up.
 */
type Tx = Prisma.TransactionClient;
/** `minimal` leaves the source excerpt out of Prisma's messages, where these tests would find their own text. */
const connect = (name: string) =>
  new PrismaClient({
    datasources: { db: { url: testDatabaseUrl(process.env[name], name) } },
    errorFormat: 'minimal',
  });
const owner = connect('DATABASE_URL');
const admin = connect('APP_ADMIN_DATABASE_URL');
const app = connect('APP_DATABASE_URL');

const run = `syn-${randomUUID().slice(0, 8)}`;
const who = (name: string) => `${run}-${name}`;
const [AUTHOR, REVIEWER, PUBLISHER, OTHER] = ['author', 'reviewer', 'publisher', 'other'].map(
  who,
) as [string, string, string, string];

const audit = new AuditService(admin as never);
const shared = new TemplateSharedQueries(admin as never);
const policies = new AuthoritySourcePoliciesService(admin as never, audit);
const templates = new OfficialTemplatesService(admin as never, audit, shared);
// Assignment gating (Milestone 01) is an application-layer concern on top of these database
// rules — exempt every actor here, same as before this module existed, so the scenarios below
// stay about what they were written to test: triggers, constraints, grants and RLS.
const assignments = { assertMayActOnAssignedTemplate: async () => undefined } as never;
const workflow = new TemplateWorkflowService(
  admin as never,
  audit,
  shared,
  new TemplateValidationService(),
  policies,
  { versionChanged: async () => [], deliver: async () => undefined } as never,
  assignments,
);
const storage = { buildKey: () => `synthetic/${randomUUID()}`, put: async () => undefined };
const evidence = new TemplateSourceEvidenceService(
  admin as never,
  storage as never,
  audit,
  shared,
  policies,
);
const catalogue = new TemplateCatalogueService(app as never, shared);

/** The change must be refused with this message. Whatever happens, it is rolled back. */
const refused = (db: PrismaClient, change: (tx: Tx) => Promise<unknown>, message: RegExp) =>
  expect(
    db.$transaction(async (tx) => {
      await change(tx);
      throw new Error('ACCEPTED');
    }),
  ).rejects.toThrow(message);
/** The change must be possible. It is rolled back as well. */
const accepted = (db: PrismaClient, change: (tx: Tx) => Promise<unknown>) =>
  refused(db, change, /ACCEPTED/);
const DENIED = /permission denied/;

let exams = 0;
async function newExam(): Promise<string> {
  const id = `${run}-exam-${++exams}`;
  await admin.certificationExam.create({
    data: {
      id,
      certificationId: who('cert'),
      ownerType: 'platform',
      authorityId: who('authority'),
      name: `SYNTHETIC exam ${exams}`,
      status: 'active',
    },
  });
  return id;
}
interface Ids {
  t: string;
  v: string;
}
async function draft(): Promise<Ids> {
  const created = await templates.create(AUTHOR, {
    title: `SYNTHETIC template ${run}`,
    certificationExamId: await newExam(),
  });
  const ids = { t: created.id, v: created.versions[0]!.id };
  await templates.updateVersion(AUTHOR, ids.t, ids.v, {
    revision: 0,
    totalQuestions: 10,
    domains: [
      {
        domainKey: 'd1',
        name: 'SYNTHETIC domain',
        order: 0,
        weightPct: 100,
        topics: [
          {
            title: 'SYNTHETIC objective',
            order: 0,
            children: [{ title: 'SYNTHETIC sub', order: 0 }],
          },
        ],
      },
    ],
    sections: [{ name: 'SYNTHETIC section', order: 0, questionCount: 10 }],
  });
  const doc = await evidence.uploadSourceDocument(
    AUTHOR,
    ids.t,
    ids.v,
    { originalname: 'synthetic.pdf', size: 9, buffer: Buffer.from('%PDF-1.7 ') },
    { sourceType: 'official', title: 'SYNTHETIC source' },
  );
  for (const path of [...CORE_FIELDS, 'sections']) {
    const known = ['totalQuestions', 'domains', 'sections'].includes(path);
    await evidence.setFieldValue(
      AUTHOR,
      ids.t,
      ids.v,
      path,
      known
        ? { state: 'known', sourceDocumentId: doc.id, quotation: 'SYNTHETIC quotation' }
        : { state: 'not_disclosed' },
    );
  }
  return ids;
}
async function inReview(): Promise<Ids> {
  const ids = await draft();
  await workflow.submit(AUTHOR, ids.t, ids.v);
  return ids;
}
async function verify({ t, v }: Ids, decider = REVIEWER, verifier = REVIEWER) {
  const fields = await admin.templateFieldRecord.findMany({ where: { templateVersionId: v } });
  for (const { fieldPath } of fields) {
    await workflow.fieldDecision(decider, t, v, { fieldPath, verification: 'verified' });
  }
  await workflow.verify(verifier, t, v);
}
async function verified(): Promise<Ids> {
  const ids = await inReview();
  await verify(ids);
  return ids;
}
async function published(): Promise<Ids> {
  const ids = await verified();
  await workflow.publish(PUBLISHER, ids.t, ids.v);
  return ids;
}
const version = (id: string) =>
  admin.certificationTemplateVersion.findUniqueOrThrow({ where: { id } });
const setVersion =
  (id: string, data: Prisma.CertificationTemplateVersionUncheckedUpdateInput) => (tx: Tx) =>
    tx.certificationTemplateVersion.update({ where: { id }, data });
const review = (id: string, actorUserId: string, decision: string) => (tx: Tx) =>
  tx.templateReview.create({
    data: { templateVersionId: id, actorUserId, decision: decision as never, reason: 'SYNTHETIC' },
  });

beforeAll(async () => {
  for (const db of [owner, admin, app]) {
    const [{ name }] = await db.$queryRaw<
      [{ name: string }]
    >`SELECT current_database()::text AS name`;
    if (name !== TEST_DATABASE) throw new Error(`Refusing to run against ${name}.`);
  }
  await admin.user.createMany({
    data: [AUTHOR, REVIEWER, PUBLISHER, OTHER].map((id) => ({ id, email: `${id}@example.test` })),
  });
  await admin.academy.createMany({
    data: ['academy-a', 'academy-b'].map((n) => ({ id: who(n), name: `SYNTHETIC ${n}` })),
  });
  await admin.certificationAuthority.create({
    data: { id: who('authority'), code: who('authority'), name: 'SYNTHETIC authority' },
  });
  await admin.certification.createMany({
    data: ['cert', 'cert-2'].map((n) => ({
      id: who(n),
      ownerType: 'platform' as const,
      authorityId: who('authority'),
      name: `SYNTHETIC ${n}`,
      status: 'active' as const,
    })),
  });
});
afterAll(() => Promise.all([owner, admin, app].map((db) => db.$disconnect())));

describe('what the migration created', () => {
  const TABLES = [
    'certification_template_versions',
    'certification_templates',
    'template_domains',
    'template_field_evidence',
    'template_field_records',
    'template_reviews',
    'template_sections',
    'template_topics',
    'template_version_contributors',
  ];
  const names = async (sql: string) =>
    (await owner.$queryRawUnsafe<{ n: string }[]>(sql)).map((r) => r.n).sort();
  const list = `('${TABLES.join("','")}')`;

  it('nine tables, seven enums, sixteen triggers and the policies', async () => {
    expect(
      await names(`SELECT table_name n FROM information_schema.tables WHERE table_name IN ${list}`),
    ).toEqual(TABLES);
    // Scoped by name, not by prefix: Phase 5A added its own `template_change_report_*`
    // enums, which a prefix match on `template_` would otherwise also pick up here.
    const ENUMS = [
      'certification_template_kind',
      'certification_template_status',
      'template_field_origin',
      'template_field_state',
      'template_field_verification',
      'template_review_decision',
      'template_version_status',
    ];
    expect(
      await names(`SELECT typname n FROM pg_type WHERE typtype = 'e' AND typname IN ('${ENUMS.join("','")}')`),
    ).toEqual(ENUMS);
    const triggers = await names(
      `SELECT tgname n FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
       WHERE NOT tgisinternal AND tgenabled = 'O' AND c.relname IN ${list}`,
    );
    expect(triggers).toHaveLength(16);
    // The two of the blueprint recovery, for the columns it added.
    expect(triggers).toEqual(
      expect.arrayContaining([
        'certification_template_versions_exam_details_chk',
        'template_field_records_citations_chk',
      ]),
    );
    // The two of Phase 3B, for the templates of Academies.
    expect(triggers.filter((n) => n.endsWith('_academy_chk'))).toEqual([
      'certification_template_versions_academy_chk',
      'certification_templates_academy_chk',
    ]);
    const visible = TABLES.filter((t) => !/evidence|records|reviews|contributors/.test(t));
    // Reading for each, and writing for Academies: content is replaced, the rest is never deleted.
    expect(
      await names(`SELECT tablename || ' ' || cmd n FROM pg_policies WHERE tablename IN ${list}`),
    ).toEqual(
      visible
        .flatMap((t) => {
          const write = t.startsWith('template_') ? ['DELETE', 'INSERT'] : ['INSERT', 'UPDATE'];
          return ['SELECT', ...write].map((cmd) => `${t} ${cmd}`);
        })
        .sort(),
    );
    expect(
      await names(
        `SELECT relname n FROM pg_class WHERE relrowsecurity AND relforcerowsecurity AND relname IN ${list}`,
      ),
    ).toEqual(visible);
  });

  it('exactly the intended grants', async () => {
    const rows = await owner.$queryRawUnsafe<{ t: string; g: string; p: string }[]>(
      `SELECT table_name::text t, grantee::text g, string_agg(privilege_type, ',' ORDER BY privilege_type) p
       FROM information_schema.role_table_grants
       WHERE table_name IN ${list} AND grantee IN ('app_user', 'app_admin', 'PUBLIC') GROUP BY 1, 2`,
    );
    const actual = Object.fromEntries(rows.map((r) => [`${r.g} ${r.t}`, r.p]));
    const expected: Record<string, string> = {};
    for (const t of TABLES) {
      const history = /reviews|contributors/.test(t);
      expected[`app_admin ${t}`] = history ? 'INSERT,SELECT' : 'DELETE,INSERT,SELECT,UPDATE';
      if (!history && !/evidence|records/.test(t))
        expected[`app_user ${t}`] = 'DELETE,INSERT,SELECT';
    }
    expected['app_user certification_templates'] = 'INSERT,SELECT';
    expected['app_user certification_template_versions'] = 'INSERT,SELECT,UPDATE';
    expect(actual).toEqual(expected);
    // Of a template itself, an Academy's connection can change these columns only.
    expect(
      await names(
        `SELECT column_name::text n FROM information_schema.column_privileges
         WHERE table_name = 'certification_templates' AND grantee = 'app_user' AND privilege_type = 'UPDATE'`,
      ),
    ).toEqual(['dismissed_official_version_id', 'status', 'title', 'updated_at']);
  });
});

describe('ownership', () => {
  it('an official template matches its exam and belongs to no Academy', async () => {
    const data = {
      kind: 'official' as const,
      title: 'SYNTHETIC',
      certificationExamId: await newExam(),
      certificationId: who('cert'),
      authorityId: who('authority'),
      createdByUserId: AUTHOR,
    };
    const create = (over: object) => (tx: Tx) =>
      tx.certificationTemplate.create({ data: { ...data, ...over } });
    await accepted(admin, create({}));
    await refused(admin, create({ certificationId: who('cert-2') }), /certification_id must match/);
    await refused(admin, create({ certificationExamId: null }), /needs a certification exam/);
    await refused(
      admin,
      create({ academyId: who('academy-a') }),
      /certification_templates_kind_owner_chk/,
    );
    await refused(
      admin,
      async (tx) => {
        await create({})(tx);
        await create({})(tx);
      },
      /Unique constraint/,
    );
  });
  it('a version belongs to the same Academy as its template', async () => {
    const { t } = await draft();
    await refused(
      admin,
      (tx) =>
        tx.certificationTemplateVersion.create({
          data: {
            templateId: t,
            academyId: who('academy-a'),
            versionNumber: 9,
            createdByUserId: AUTHOR,
          },
        }),
      /academy_id must match the template's academy_id/,
    );
  });
});

describe('content is locked from submission', () => {
  let states: [string, Ids][];
  let open: Ids;
  beforeAll(async () => {
    open = await draft();
    states = [
      ['in_review', await inReview()],
      ['verified', await verified()],
      ['published', await published()],
    ];
  });

  it('the version itself, for the administrator account and the owner alike', async () => {
    for (const [status, { v }] of states) {
      expect((await version(v)).status).toBe(status);
      for (const db of [admin, owner]) {
        await refused(db, setVersion(v, { totalQuestions: 99 }), /immutable/);
        await refused(db, setVersion(v, { totalMarks: 99 }), /immutable/);
        await refused(db, setVersion(v, { frozenSources: [] }), /immutable|only by publishing/);
        await refused(
          db,
          (tx) => tx.certificationTemplateVersion.delete({ where: { id: v } }),
          /only a draft can be deleted/,
        );
      }
    }
  });

  it('domains, objectives and sections: no adding, changing, removing or moving', async () => {
    const mine = { templateVersionId: open.v };
    const [openDomain, openSection] = await Promise.all([
      admin.templateDomain.findFirstOrThrow({ where: mine }),
      admin.templateSection.findFirstOrThrow({ where: mine }),
    ]);
    await accepted(admin, (tx) =>
      tx.templateDomain.update({ where: { id: openDomain.id }, data: { name: 'SYNTHETIC 2' } }),
    );
    for (const [, { v }] of states) {
      const where = { templateVersionId: v };
      const domain = await admin.templateDomain.findFirstOrThrow({ where });
      const topic = await admin.templateTopic.findFirstOrThrow({ where: { domainId: domain.id } });
      const section = await admin.templateSection.findFirstOrThrow({ where });
      const changes: ((tx: Tx) => Promise<unknown>)[] = [
        (tx) =>
          tx.templateDomain.create({ data: { ...where, domainKey: 'x', name: 'x', order: 1 } }),
        (tx) => tx.templateDomain.update({ where: { id: domain.id }, data: { name: 'x' } }),
        (tx) =>
          tx.templateDomain.update({ where: { id: domain.id }, data: { ...mine, domainKey: 'm' } }),
        (tx) =>
          tx.templateDomain.update({
            where: { id: openDomain.id },
            data: { ...where, domainKey: 'm' },
          }),
        (tx) => tx.templateTopic.create({ data: { domainId: domain.id, title: 'x', order: 1 } }),
        (tx) => tx.templateTopic.update({ where: { id: topic.id }, data: { title: 'x' } }),
        (tx) =>
          tx.templateTopic.update({ where: { id: topic.id }, data: { domainId: openDomain.id } }),
        (tx) => tx.templateTopic.deleteMany({ where: { domainId: domain.id } }),
        (tx) => tx.templateSection.create({ data: { ...where, name: 'x', order: 1 } }),
        (tx) =>
          tx.templateSection.update({ where: { id: section.id }, data: { questionCount: 1 } }),
        (tx) =>
          tx.templateSection.update({
            where: { id: openSection.id },
            data: { ...where, order: 7 },
          }),
        (tx) => tx.templateSection.delete({ where: { id: section.id } }),
      ];
      for (const change of changes) await refused(admin, change, /immutable/);
    }
  });

  it('declared fields and evidence: only the reviewer’s decision, and only while in review', async () => {
    for (const [status, { v }] of states) {
      const field = await admin.templateFieldRecord.findFirstOrThrow({
        where: { templateVersionId: v, fieldPath: 'domains' },
        include: { evidence: true },
      });
      const cite = field.evidence[0]!;
      const setField = (data: Prisma.TemplateFieldRecordUpdateInput) => (tx: Tx) =>
        tx.templateFieldRecord.update({ where: { id: field.id }, data });
      const setEvidence = (data: Prisma.TemplateFieldEvidenceUpdateInput) => (tx: Tx) =>
        tx.templateFieldEvidence.update({ where: { id: cite.id }, data });
      const fieldLocked =
        status === 'in_review'
          ? /only the reviewer's decision may change/
          : /field records are locked/;
      const evidenceLocked = /evidence of a submitted version is immutable/;
      await refused(admin, setField({ state: 'unknown' }), fieldLocked);
      await refused(admin, setField({ origin: 'platform_recommendation' }), fieldLocked);
      await refused(admin, setEvidence({ quotation: 'x' }), evidenceLocked);
      await refused(
        admin,
        (tx) => tx.templateFieldEvidence.delete({ where: { id: cite.id } }),
        evidenceLocked,
      );
      await refused(
        admin,
        (tx) => tx.templateFieldRecord.delete({ where: { id: field.id } }),
        /cannot be deleted once submitted/,
      );
      const [setDecision, setCiteDecision] = [
        setField({ verification: 'rejected', note: 'SYNTHETIC' }),
        setEvidence({ decision: 'rejected' }),
      ];
      if (status === 'in_review') {
        await accepted(admin, setDecision);
        await accepted(admin, setCiteDecision);
      } else {
        await refused(admin, setDecision, fieldLocked);
        await refused(admin, setCiteDecision, evidenceLocked);
      }
    }
  });
});

describe('three separate people, inside the database', () => {
  it('a contributor can record no decision on the version', async () => {
    const review1 = await inReview();
    for (const decision of ['verify', 'reject', 'request_changes']) {
      await refused(
        admin,
        review(review1.v, AUTHOR, decision),
        /a contributor to this version may not/,
      );
      await accepted(admin, review(review1.v, REVIEWER, decision));
    }
    const ready = await verified();
    await refused(
      admin,
      review(ready.v, AUTHOR, 'publish'),
      /a contributor to this version may not/,
    );
    await refused(
      admin,
      review(ready.v, REVIEWER, 'publish'),
      /a verifier of a version may not publish/,
    );
    await accepted(admin, review(ready.v, PUBLISHER, 'publish'));
  });
  it('someone who decided only a field cannot publish', async () => {
    const ids = await inReview();
    await verify(ids, OTHER, REVIEWER);
    await refused(
      admin,
      review(ids.v, OTHER, 'publish'),
      /a verifier of a version may not publish/,
    );
    await expect(workflow.publish(OTHER, ids.t, ids.v)).rejects.toThrow(/verifying/);
  });
  it('a status cannot change without its decision, by any account', async () => {
    const [{ v }, ready] = [await inReview(), await verified()];
    const now = new Date();
    for (const db of [admin, owner]) {
      await refused(
        db,
        setVersion(v, { status: 'verified', verifiedByUserId: REVIEWER, verifiedAt: now }),
        /needs a recorded/,
      );
      await refused(
        db,
        setVersion(ready.v, {
          status: 'published',
          publishedByUserId: PUBLISHER,
          publishedAt: now,
        }),
        /needs a recorded/,
      );
      await refused(
        db,
        setVersion(ready.v, { verifiedByUserId: OTHER }),
        /only by a change of status/,
      );
    }
    await refused(
      admin,
      async (tx) => {
        await review(ready.v, PUBLISHER, 'publish')(tx);
        await setVersion(ready.v, { status: 'published', publishedByUserId: OTHER })(tx);
      },
      /not the one who decided/,
    );
  });
  it('whoever suspended a version cannot reinstate it; someone independent can', async () => {
    const { t, v } = await published();
    await workflow.suspend(PUBLISHER, t, v, 'SYNTHETIC reason');
    await refused(
      admin,
      review(v, PUBLISHER, 'reinstate'),
      /who suspended a version may not reinstate/,
    );
    await refused(admin, review(v, AUTHOR, 'reinstate'), /a contributor to this version may not/);
    await refused(
      admin,
      review(v, REVIEWER, 'reinstate'),
      /a verifier of a version may not publish/,
    );
    await expect(workflow.reinstate(OTHER, t, v)).resolves.toMatchObject({ status: 'published' });
  });
  it('decisions and contributors are never changed or removed, and carry their real time', async () => {
    const { v } = await verified();
    const where = { templateVersionId: v };
    const attempts: ((tx: Tx) => Promise<unknown>)[] = [
      (tx) => tx.templateReview.updateMany({ where, data: { reason: 'x' } }),
      (tx) => tx.templateReview.deleteMany({ where }),
      (tx) => tx.templateVersionContributor.updateMany({ where, data: { role: 'x' } }),
      (tx) => tx.templateVersionContributor.deleteMany({ where }),
    ];
    for (const attempt of attempts) {
      await refused(admin, attempt, DENIED);
      await refused(owner, attempt, /rows can only be added/);
    }
    await accepted(admin, async (tx) => {
      const row = await tx.templateReview.create({
        data: { ...where, actorUserId: PUBLISHER, decision: 'publish', createdAt: new Date(0) },
      });
      const stored = await tx.templateReview.findUniqueOrThrow({ where: { id: row.id } });
      expect(Math.abs(stored.createdAt.getTime() - Date.now())).toBeLessThan(600_000);
    });
  });
});

describe('lifecycle', () => {
  const ALL =
    'draft in_review changes_requested rejected verified published superseded retired suspended';
  /** Every other status is refused: the step does not exist, or it needs a decision that was not made. */
  const refusesTheRest = async (v: string, from: string, without: string[] = []) => {
    expect((await version(v)).status).toBe(from);
    for (const to of ALL.split(' ').filter((s) => s !== from && !without.includes(s))) {
      const steps = DECIDED[from]?.includes(to) ? /needs a recorded/ : /cannot go from/;
      await refused(admin, setVersion(v, { status: to as never }), steps);
    }
    for (const to of without) await accepted(admin, setVersion(v, { status: to as never }));
  };
  const DECIDED: Record<string, string[]> = {
    in_review: ['verified', 'rejected', 'changes_requested'],
    verified: ['changes_requested', 'published'],
    published: ['suspended', 'retired'],
    suspended: ['published', 'retired'],
    superseded: ['retired'],
  };
  it('refuses every other step before publication', async () => {
    await refusesTheRest((await draft()).v, 'draft', ['in_review']);
    const first = await inReview();
    await refusesTheRest(first.v, 'in_review');
    await workflow.reject(REVIEWER, first.t, first.v, 'SYNTHETIC reason');
    await refusesTheRest(first.v, 'rejected');
    const second = await verified();
    await refusesTheRest(second.v, 'verified');
    await workflow.returnVerified(PUBLISHER, second.t, second.v, 'SYNTHETIC reason');
    await refusesTheRest(second.v, 'changes_requested', ['draft']);
  });
  it('refuses every other step after publication', async () => {
    const { t, v } = await published();
    await refusesTheRest(v, 'published', ['superseded']);
    await workflow.suspend(PUBLISHER, t, v, 'SYNTHETIC reason');
    await refusesTheRest(v, 'suspended');
    await workflow.retire(PUBLISHER, t, v, 'SYNTHETIC reason');
    await refusesTheRest(v, 'retired');
  });
  it('a version starts as a draft', async () => {
    const { t } = await draft();
    await refused(
      admin,
      (tx) =>
        tx.certificationTemplateVersion.create({
          data: { templateId: t, versionNumber: 9, status: 'published', createdByUserId: AUTHOR },
        }),
      /starts as a draft/,
    );
  });
  it('return, edit, submit and publish again; then a second version replaces the first', async () => {
    const ids = await verified();
    await workflow.returnVerified(PUBLISHER, ids.t, ids.v, 'SYNTHETIC reason');
    await templates.updateVersion(AUTHOR, ids.t, ids.v, { revision: 1, durationMinutes: null });
    expect((await version(ids.v)).status).toBe('draft');
    await workflow.submit(AUTHOR, ids.t, ids.v);
    await verify(ids);
    await workflow.publish(PUBLISHER, ids.t, ids.v);

    const next = await templates.createVersion(AUTHOR, ids.t);
    const second = { t: ids.t, v: next.id };
    await workflow.submit(AUTHOR, second.t, second.v);
    await verify(second);
    await workflow.publish(PUBLISHER, second.t, second.v);
    expect(await version(second.v)).toMatchObject({
      status: 'published',
      supersedesVersionId: ids.v,
    });
    await refusesTheRest(ids.v, 'superseded');
    await workflow.retire(PUBLISHER, second.t, second.v, 'SYNTHETIC reason');
    expect((await version(second.v)).status).toBe('retired');
    const actions = (await templates.history(second.t, second.v)).map((h) => h.action);
    expect(actions).toContain('certification_template_version.publish');
  });
  it('requests at the same time: one publication, and different version numbers', async () => {
    const { t, v } = await verified();
    const results = await Promise.allSettled(
      [PUBLISHER, OTHER].map((actor) => workflow.publish(actor, t, v)),
    );
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const made = await Promise.all([1, 2, 3].map(() => templates.createVersion(AUTHOR, t)));
    expect(made.map((m) => m.versionNumber).sort()).toEqual([2, 3, 4]);
  });
});

describe('what an Academy’s connection can reach', () => {
  const as = <T>(academy: string | null, read: (tx: Tx) => Promise<T>) =>
    app.$transaction(async (tx) => {
      if (academy)
        await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${academy}, true)`;
      return read(tx);
    });

  it('nothing of an unpublished template, not even its title', async () => {
    for (const { t, v } of [await draft(), await inReview(), await verified()]) {
      await as(who('academy-a'), async (tx) => {
        expect(await tx.certificationTemplate.count({ where: { id: t } })).toBe(0);
        expect(await tx.certificationTemplateVersion.count({ where: { id: v } })).toBe(0);
        expect(await tx.templateDomain.count({ where: { templateVersionId: v } })).toBe(0);
        expect(await tx.templateSection.count({ where: { templateVersionId: v } })).toBe(0);
        expect(await tx.templateTopic.count({ where: { domain: { templateVersionId: v } } })).toBe(
          0,
        );
      });
      await expect(catalogue.getPublished(t)).rejects.toThrow('not found');
    }
  });
  it('a published template in full, a newer draft of it not at all', async () => {
    const { t, v } = await published();
    const next = await templates.createVersion(AUTHOR, t);
    const found = await catalogue.getPublished(t);
    expect(found).toMatchObject({
      authorityName: 'SYNTHETIC authority',
      certificationName: 'SYNTHETIC cert',
      version: { id: v, totalQuestions: 10, sources: [{ title: 'SYNTHETIC source' }] },
      domains: [{ topics: [{ children: [{ title: 'SYNTHETIC sub' }] }] }],
      sections: [{ questionCount: 10 }],
    });
    const seen = JSON.stringify(found);
    for (const hidden of ['SYNTHETIC quotation', 'synthetic/']) expect(seen).not.toContain(hidden);
    // As whole values: the id of the authority, which is shown, begins like the author's.
    for (const person of [AUTHOR, REVIEWER, PUBLISHER]) expect(seen).not.toContain(`"${person}"`);
    const list = await catalogue.listPublished({ pageSize: 100 });
    expect(list.data.map((x) => x.id)).toContain(t);
    await as(null, async (tx) => {
      expect(await tx.certificationTemplateVersion.count({ where: { id: next.id } })).toBe(0);
      expect(await tx.templateDomain.count({ where: { templateVersionId: next.id } })).toBe(0);
    });
    await workflow.suspend(PUBLISHER, t, v, 'SYNTHETIC reason');
    await expect(catalogue.getPublished(t)).rejects.toThrow('not found');
  });
  it('no fields, evidence, contributors or decisions', async () => {
    const reads: ((tx: Tx) => Promise<unknown>)[] = [
      (tx) => tx.templateFieldRecord.findFirst(),
      (tx) => tx.templateFieldEvidence.findFirst(),
      (tx) => tx.templateVersionContributor.findFirst(),
      (tx) => tx.templateReview.findFirst(),
      // Milestone 01 §6 — an Academy never sees who a template is assigned to for review.
      (tx) => tx.templateAssignment.findFirst(),
    ];
    for (const read of reads) await refused(app, read, DENIED);
  });
  it('and it can change nothing official, with or without an Academy', async () => {
    const { t, v } = await published();
    const where = { templateVersionId: v };
    const content = () =>
      Promise.all([
        admin.certificationTemplate.findUnique({ where: { id: t } }),
        version(v),
        admin.templateDomain.findMany({ where, include: { topics: true } }),
        admin.templateSection.findMany({ where }),
      ]);
    const before = await content();
    // Academies may write rows of their own, so these run, but reach no official row.
    const reachNothing: ((tx: Tx) => Promise<number>)[] = [
      (tx) => tx.$executeRaw`UPDATE certification_templates SET title = 'x' WHERE id = ${t}`,
      (tx) =>
        tx.$executeRaw`UPDATE certification_template_versions SET label = 'x' WHERE id = ${v}`,
      async (tx) => (await tx.templateDomain.deleteMany({ where })).count,
      async (tx) => (await tx.templateSection.deleteMany({ where })).count,
      (tx) =>
        tx.$executeRaw`DELETE FROM template_topics WHERE domain_id IN (SELECT id FROM template_domains WHERE template_version_id = ${v})`,
    ];
    for (const academy of [null, who('academy-a')]) {
      for (const write of reachNothing) expect(await as(academy, write)).toBe(0);
    }
    expect(await content()).toEqual(before);

    const denied: ((tx: Tx) => Promise<unknown>)[] = [
      (tx) => tx.$executeRaw`UPDATE certification_templates SET kind = 'official' WHERE id = ${t}`,
      (tx) => tx.$executeRaw`DELETE FROM certification_templates WHERE id = ${t}`,
      (tx) => tx.$executeRaw`DELETE FROM certification_template_versions WHERE id = ${v}`,
      (tx) => tx.$executeRaw`UPDATE template_topics SET title = 'x'`,
      (tx) => review(v, OTHER, 'suspend')(tx),
    ];
    for (const write of denied) await refused(app, write, DENIED);
  });
  it('an Academy’s own template is hidden from every other Academy', async () => {
    const own = await admin.certificationTemplate.create({
      data: {
        kind: 'academy_custom',
        academyId: who('academy-a'),
        certificationId: who('cert'),
        title: 'SYNTHETIC own',
        createdByUserId: AUTHOR,
        versions: {
          create: { versionNumber: 1, academyId: who('academy-a'), createdByUserId: AUTHOR },
        },
      },
    });
    const count = (academy: string | null) =>
      as(academy, async (tx) => [
        await tx.certificationTemplate.count({ where: { id: own.id } }),
        await tx.certificationTemplateVersion.count({ where: { templateId: own.id } }),
      ]);
    expect(await count(who('academy-a'))).toEqual([1, 1]);
    expect(await count(who('academy-b'))).toEqual([0, 0]);
    expect(await count(null)).toEqual([0, 0]);
  });
});

describe('template assignments — the database’s own rules', () => {
  it('at most one active assignment per template, enforced by the partial unique index', async () => {
    const { t } = await draft();
    await admin.templateAssignment.create({
      data: { templateId: t, assignedToUserId: REVIEWER, assignedByUserId: AUTHOR },
    });
    await expect(
      admin.templateAssignment.create({
        data: { templateId: t, assignedToUserId: OTHER, assignedByUserId: AUTHOR },
      }),
    ).rejects.toThrow(/unique constraint/i);
    // Ending the first and creating a new active one is not a duplicate.
    await admin.templateAssignment.updateMany({
      where: { templateId: t, status: 'active' },
      data: { status: 'ended', endedAt: new Date(), endedByUserId: AUTHOR },
    });
    await expect(
      admin.templateAssignment.create({
        data: { templateId: t, assignedToUserId: OTHER, assignedByUserId: AUTHOR },
      }),
    ).resolves.toMatchObject({ assignedToUserId: OTHER, status: 'active' });
    // Two ended rows for the same template are not duplicates of each other either.
    expect(await admin.templateAssignment.count({ where: { templateId: t } })).toBe(2);
  });

  it('is append/update-only: no app_user access, and no DELETE grant even for app_admin', async () => {
    await refused(app, (tx) => tx.templateAssignment.findFirst(), DENIED);
    const { t } = await draft();
    const created = await admin.templateAssignment.create({
      data: { templateId: t, assignedToUserId: REVIEWER, assignedByUserId: AUTHOR },
    });
    await refused(
      admin,
      (tx) => tx.$executeRaw`DELETE FROM template_assignments WHERE id = ${created.id}`,
      DENIED,
    );
  });
});
