import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CORE_FIELDS } from '../../src/modules/certification-templates/template-fields';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateAssignmentService } from '../../src/modules/certification-templates/template-assignment.service';
import { TemplateReviewerDashboardService } from '../../src/modules/certification-templates/template-reviewer-dashboard.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { MemoryPrisma } from '../support/memory-prisma';

/**
 * Milestone 01 §5/§6/§7 — per-template assignment, and the guard
 * `TemplateWorkflowService` calls before a verify-side action. Unit tests
 * only: `MemoryPrisma` has no triggers or RLS (see `certification-templates.spec.ts`'s
 * own note); the database's own `template_assignments_one_active_per_template`
 * partial unique index is exercised separately, against real Postgres, in
 * `certification-templates.db-spec.ts`.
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
    templateAssignment: {},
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
let assignments: TemplateAssignmentService;
let dashboard: TemplateReviewerDashboardService;
const validation = new TemplateValidationService();
const silent = { versionChanged: async () => [], deliver: async () => undefined } as never;

const table = (name: string) => db.tables[name]!;
const PDF = { originalname: 'outline.pdf', size: 9, buffer: Buffer.from('%PDF-1.7 ') };

/** Real role-based exemption, driven by the same `user_roles`/`role` tables `holdersOf` reads — not a blanket stub, so these tests exercise `assertMayActOnAssignedTemplate`'s actual logic. */
function fakePermissions() {
  return {
    hasPermission: async (userId: string, permission: string) => {
      const roleIds = table('userRole')
        .filter((ur) => ur.userId === userId && ur.status === 'active')
        .map((ur) => ur.roleId);
      return PLATFORM_ROLES.some(
        (role) => roleIds.includes(role.name) && role.permissions.includes(permission),
      );
    },
  } as never;
}

/** Gives someone a platform role, as user administration would. */
function appoint(userId: string, role: string) {
  if (!table('user').some((u) => u.id === userId)) {
    table('user').push({ id: userId, email: `${userId}@example.test`, status: 'active', deletedAt: null });
  }
  table('userRole').push({ userId, roleId: role, status: 'active', deletedAt: null });
}

async function completeDraft(examId = 'exam-1') {
  const created = await templates.create('author', { title: 'Sample', certificationExamId: examId });
  const t = created.id;
  const v = created.versions[0]!.id;
  await templates.updateVersion('author', t, v, {
    revision: 0,
    domains: [
      {
        domainKey: 'd1',
        name: 'Domain 1',
        order: 0,
        weightPct: 100,
        topics: [{ title: 'Objective', order: 0 }],
      },
    ],
  });
  const doc = await evidence.uploadSourceDocument('author', t, v, PDF, {
    sourceType: 'official',
    title: 'Sample outline',
  });
  for (const path of CORE_FIELDS) {
    await evidence.setFieldValue(
      'author',
      t,
      v,
      path,
      path === 'domains'
        ? { state: 'known', sourceDocumentId: doc.id, quotation: 'A quotation' }
        : { state: 'not_disclosed' },
    );
  }
  return { t, v };
}

async function inReview(examId?: string) {
  const ids = await completeDraft(examId);
  await workflow.submit('author', ids.t, ids.v);
  return ids;
}

/** Decides every field of the version — `verify()`'s blockers require it, independent of assignment. */
async function decideAll(t: string, v: string, reviewer: string) {
  for (const field of table('templateFieldRecord').filter((r) => r.templateVersionId === v)) {
    await workflow.fieldDecision(reviewer, t, v, { fieldPath: field.fieldPath, verification: 'verified' });
  }
}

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
  for (const id of ['exam-1', 'exam-2', 'exam-3']) {
    table('certificationExam').push({
      id,
      name: `Sample Exam ${id}`,
      status: 'active',
      authorityId: 'auth-1',
      certificationId: 'cert-1',
    });
  }
  for (const role of PLATFORM_ROLES) {
    table('role').push({ id: role.name, name: role.name, scope: 'platform', type: 'system' });
  }
  const audit = new AuditService(db as never);
  const shared = new TemplateSharedQueries(db as never);
  const policies = new AuthoritySourcePoliciesService(db as never, audit);
  templates = new OfficialTemplatesService(db as never, audit, shared);
  assignments = new TemplateAssignmentService(db as never, audit, shared, fakePermissions());
  dashboard = new TemplateReviewerDashboardService(db as never, assignments);
  workflow = new TemplateWorkflowService(
    db as never,
    audit,
    shared,
    validation,
    silent,
    assignments,
  );
  evidence = new TemplateSourceEvidenceService(
    db as never,
    { buildKey: () => 'k', put: async () => undefined, get: async () => PDF.buffer } as never,
    audit,
    shared,
    policies,
  );
  appoint('author', 'Platform Admin');
  appoint('admin', 'Platform Admin');
  appoint('reviewer', 'Template Reviewer');
  appoint('outsider', 'Template Reviewer');
  appoint('publisher', 'Template Publisher');
});

describe('assigning a verifier', () => {
  it('refuses to assign someone who does not hold Template Reviewer', async () => {
    const { t } = await completeDraft();
    appoint('clerk', 'Platform Support');
    await expect(assignments.assign('admin', t, 'clerk')).rejects.toThrow(BadRequestException);
  });

  it('assigns, and the current assignment is visible with its history', async () => {
    const { t } = await completeDraft();
    await assignments.assign('admin', t, 'reviewer', 'first pass');
    const detail = await assignments.assignmentDetail(t);
    expect(detail.current).toMatchObject({ assignedToUserId: 'reviewer', status: 'active' });
    expect(detail.history).toHaveLength(1);
  });

  it('refuses a second active assignment to the same reviewer', async () => {
    const { t } = await completeDraft();
    await assignments.assign('admin', t, 'reviewer');
    await expect(assignments.assign('admin', t, 'reviewer')).rejects.toThrow(ConflictException);
  });

  it('reassigning ends the previous assignment and keeps it in history', async () => {
    const { t } = await completeDraft();
    await assignments.assign('admin', t, 'reviewer');
    await assignments.assign('admin', t, 'outsider');
    const detail = await assignments.assignmentDetail(t);
    expect(detail.current).toMatchObject({ assignedToUserId: 'outsider', status: 'active' });
    expect(detail.history).toHaveLength(2);
    expect(detail.history.find((a) => a.assignedToUserId === 'reviewer')).toMatchObject({
      status: 'ended',
      endReason: 'Reassigned',
    });
  });

  it('removing the active assignment leaves the template unassigned', async () => {
    const { t } = await completeDraft();
    await assignments.assign('admin', t, 'reviewer');
    await assignments.remove('admin', t, 'No longer needed');
    expect(await assignments.currentAssignment(t)).toBeNull();
    await expect(assignments.remove('admin', t)).rejects.toThrow(ConflictException);
  });

  it('eligible verifiers are exactly the holders of certification.template.verify', async () => {
    appoint('superadmin', 'Super Admin');
    const names = (await assignments.eligibleVerifiers()).map((v) => v.id).sort();
    expect(names).toEqual(['outsider', 'reviewer', 'superadmin'].sort());
  });
});

describe('verify-side actions are assignment-gated for a plain reviewer', () => {
  it('a Template Reviewer with no assignment cannot verify', async () => {
    const { t, v } = await inReview();
    await expect(workflow.verify('reviewer', t, v)).rejects.toThrow(ForbiddenException);
    await expect(workflow.verify('reviewer', t, v)).rejects.toThrow('not been assigned to you');
  });

  it('a Template Reviewer with no assignment cannot reject, request changes, or decide a field', async () => {
    const { t, v } = await inReview();
    await expect(workflow.reject('reviewer', t, v, 'bad')).rejects.toThrow(ForbiddenException);
    await expect(workflow.requestChanges('reviewer', t, v, 'bad')).rejects.toThrow(ForbiddenException);
    await expect(
      workflow.fieldDecision('reviewer', t, v, { fieldPath: 'domains', verification: 'verified' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('once assigned, that reviewer may verify', async () => {
    const { t, v } = await inReview();
    await assignments.assign('admin', t, 'reviewer');
    await decideAll(t, v, 'reviewer');
    await expect(workflow.verify('reviewer', t, v)).resolves.toMatchObject({ status: 'verified' });
  });

  it('a different reviewer, even one otherwise eligible, is still refused', async () => {
    const { t, v } = await inReview();
    await assignments.assign('admin', t, 'outsider');
    await expect(workflow.verify('reviewer', t, v)).rejects.toThrow(ForbiddenException);
  });

  it('reassigning away mid-review blocks the first reviewer and allows the second', async () => {
    const { t, v } = await inReview();
    await assignments.assign('admin', t, 'reviewer');
    await assignments.assign('admin', t, 'outsider');
    await expect(workflow.verify('reviewer', t, v)).rejects.toThrow(ForbiddenException);
    await decideAll(t, v, 'outsider');
    await expect(workflow.verify('outsider', t, v)).resolves.toMatchObject({ status: 'verified' });
  });

  it('Platform Admin (holds certification.template.create) remains exempt, assigned or not', async () => {
    const { t, v } = await inReview();
    await decideAll(t, v, 'admin');
    await expect(workflow.verify('admin', t, v)).resolves.toMatchObject({ status: 'verified' });
  });
});

describe('publish-side actions stay identity-gated, not assignment-gated', () => {
  it('a Template Publisher may return a verified version without ever being assigned', async () => {
    const { t, v } = await inReview();
    await assignments.assign('admin', t, 'reviewer');
    await decideAll(t, v, 'reviewer');
    await workflow.verify('reviewer', t, v);
    await expect(workflow.returnVerified('publisher', t, v, 'needs another pass')).resolves.toMatchObject({
      status: 'changes_requested',
    });
  });
});

describe("a reviewer's own dashboard", () => {
  it('my-assignments: pending shows only this reviewer\'s assigned, in-review templates', async () => {
    const a = await inReview('exam-1');
    const b = await inReview('exam-2');
    await assignments.assign('admin', a.t, 'reviewer');
    await assignments.assign('admin', b.t, 'outsider');
    const mine = await dashboard.myAssignments('reviewer', 'pending');
    expect(mine.templates.map((row) => row.template?.id)).toEqual([a.t]);
    expect(mine.counts.assigned).toBe(1);
  });

  it('verified/rejected/returned reflect this reviewer’s own past decisions, even after reassignment', async () => {
    const verifiedCase = await inReview('exam-1');
    const rejectedCase = await inReview('exam-2');
    const returnedCase = await inReview('exam-3');
    for (const { t } of [verifiedCase, rejectedCase, returnedCase]) {
      await assignments.assign('admin', t, 'reviewer');
    }
    await decideAll(verifiedCase.t, verifiedCase.v, 'reviewer');
    await workflow.verify('reviewer', verifiedCase.t, verifiedCase.v);
    await workflow.reject('reviewer', rejectedCase.t, rejectedCase.v, 'incomplete');
    await workflow.requestChanges('reviewer', returnedCase.t, returnedCase.v, 'fix the domains');
    // Reassigning away afterward must not erase the reviewer's own history.
    await assignments.assign('admin', verifiedCase.t, 'outsider');

    const verified = await dashboard.myAssignments('reviewer', 'verified');
    expect(verified.templates.map((row) => row.template?.id)).toEqual([verifiedCase.t]);
    const rejected = await dashboard.myAssignments('reviewer', 'rejected');
    expect(rejected.templates.map((row) => row.template?.id)).toEqual([rejectedCase.t]);
    const returned = await dashboard.myAssignments('reviewer', 'returned');
    expect(returned.templates.map((row) => row.template?.id)).toEqual([returnedCase.t]);
  });

  it('a still-drafting version does not show in "My Assigned Templates" until it is submitted', async () => {
    const { t, v } = await completeDraft();
    await assignments.assign('admin', t, 'reviewer');
    const before = await dashboard.myAssignments('reviewer', 'assigned');
    expect(before.templates).toEqual([]);
    expect(before.counts.assigned).toBe(0);

    await workflow.submit('author', t, v);
    const after = await dashboard.myAssignments('reviewer', 'assigned');
    expect(after.templates.map((row) => row.template?.id)).toEqual([t]);
    expect(after.counts.assigned).toBe(1);
  });

  it('an unknown tab falls back to "assigned"', async () => {
    const { t } = await inReview();
    await assignments.assign('admin', t, 'reviewer');
    const result = await dashboard.myAssignments('reviewer', 'not-a-real-tab');
    expect(result.tab).toBe('assigned');
    expect(result.templates.map((row) => row.template?.id)).toEqual([t]);
  });
});
