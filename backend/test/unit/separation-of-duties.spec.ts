import { ConflictException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import { PERMISSIONS } from '../../src/common/security/permissions.catalogue';
import { ACADEMY_ROLES, PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import {
  assertMayPublishOfficialTemplate,
  unreviewedAuthors,
} from '../../src/common/security/separation-of-duties';
import { AuditService } from '../../src/modules/audit/audit.service';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { QuestionsService } from '../../src/modules/questions/questions.service';
import { MemoryPrisma, type Row } from '../support/memory-prisma';

describe('certification template permissions', () => {
  const templates = (role: string, roles = PLATFORM_ROLES) =>
    roles
      .find((r) => r.name === role)!
      .permissions.filter((p) => p.startsWith('certification.template.'))
      .map((p) => p.split('.').pop())
      .sort();

  it('certification.template.view is a platform permission', () => {
    expect(PERMISSIONS.find((p) => p.id === 'certification.template.view')?.scope).toBe('platform');
  });

  it('each role holds exactly what was approved', () => {
    expect(templates('Super Admin')).toEqual(['assign', 'create', 'publish', 'verify', 'view']);
    expect(templates('Platform Admin')).toEqual(['assign', 'create', 'view']);
    expect(templates('Template Reviewer')).toEqual(['verify', 'view']);
    expect(templates('Platform Support')).toEqual([]);
    expect(templates('Finance Administrator')).toEqual([]);
    expect(templates('Examination Manager', ACADEMY_ROLES)).toEqual([]);
  });

  it('a Platform Admin gets verify only by also holding the reviewer role, and never publish from it', () => {
    const held = new PermissionResolutionService().permissionsOf('platform', [
      'Platform Admin',
      'Template Reviewer',
    ]);
    expect(held.has('certification.template.verify')).toBe(true);
    expect(held.has('certification.template.publish')).toBe(false);
  });
});

describe('official template publication takes three people', () => {
  const publish = (actorUserId: string, verifiedByUserId: string | null, authors = ['author']) =>
    assertMayPublishOfficialTemplate({ actorUserId, verifiedByUserId, preparedByUserIds: authors });

  it('three different people may complete it', () => {
    expect(() => publish('publisher', 'verifier')).not.toThrow();
  });
  it('the author may not publish', () => {
    expect(() => publish('author', 'verifier')).toThrow(ForbiddenException);
    expect(() => publish('uploader', 'verifier', ['author', 'uploader'])).toThrow(
      ForbiddenException,
    );
  });
  it('the verifier may not publish', () => {
    expect(() => publish('verifier', 'verifier')).toThrow(ForbiddenException);
  });
  it('nothing is published unverified, self-verified or without a known author', () => {
    expect(() => publish('publisher', null)).toThrow(ConflictException);
    expect(() => publish('publisher', 'author')).toThrow(ConflictException);
    expect(() => publish('publisher', 'verifier', [])).toThrow(ConflictException);
  });
});

describe('unreviewedAuthors', () => {
  const v = (id: string, previousVersionId: string | null, authorId: string, status: string) => ({
    id,
    previousVersionId,
    authorId,
    status,
  });
  it('follows copies back to the last version that passed review', () => {
    const versions = [
      v('1', null, 'ann', 'published'),
      v('2', '1', 'bob', 'changes_requested'),
      v('3', '2', 'cat', 'in_review'),
    ];
    expect([...unreviewedAuthors(versions, '3')].sort()).toEqual(['bob', 'cat']);
  });
  it('ends on a loop or an unknown version', () => {
    expect([
      ...unreviewedAuthors([v('1', '2', 'a', 'draft'), v('2', '1', 'b', 'draft')], '1'),
    ]).toHaveLength(2);
    expect([...unreviewedAuthors([], 'x')]).toEqual([]);
  });
});

/** `ann` owns the item and wrote version 1; the tests add what happened after. */
describe.each(['examination', 'question'] as const)('%s review', (kind) => {
  const versionModel = `${kind}Version`;
  const reviewModel = `${kind}Review`;
  let db: MemoryPrisma;
  let review: (action: 'approve' | 'reject' | 'requestRevision', actor: string) => Promise<unknown>;

  beforeEach(() => {
    db = new MemoryPrisma({ [kind]: {}, [versionModel]: {}, [reviewModel]: {}, auditLog: {} });
    db.tables[kind]!.push({
      id: 'item',
      academyId: 'a',
      deletedAt: null,
      authorId: 'ann',
      currentVersionId: 'v1',
      status: 'draft',
    });
    const tenant = {
      withTenantContext: (_ctx: unknown, fn: (tx: MemoryPrisma) => Promise<unknown>) =>
        db.$transaction(fn),
    };
    const audit = new AuditService(db as never);
    const exams = new ExaminationsService(tenant as never, audit, {} as never, db as never);
    const questions = new QuestionsService(
      db as never,
      tenant as never,
      audit,
      {} as never,
      {} as never,
    );
    review = (action, actor) =>
      kind === 'examination'
        ? exams[action](actor, 'a', 'item', { note: 'because' })
        : questions[action]({ actorUserId: actor, academyId: 'a' }, 'item', { note: 'because' });
  });

  /** Adds versions in order, each copied from the one before; the last is current. */
  function history(...versions: [author: string, status: string][]) {
    versions.forEach(([authorId, status], i) =>
      db.tables[versionModel]!.push({
        id: `v${i + 1}`,
        [`${kind}Id`]: 'item',
        versionNumber: i + 1,
        previousVersionId: i ? `v${i}` : null,
        authorId,
        status,
      } as Row),
    );
    db.tables[kind]![0]!.currentVersionId = `v${versions.length}`;
  }
  const current = () => db.tables[versionModel]!.at(-1)!;

  it('the author of an original version may not decide on it, by any route, and the attempt is audited', async () => {
    history(['ann', 'in_review']);
    for (const action of ['approve', 'reject', 'requestRevision'] as const) {
      await expect(review(action, 'ann')).rejects.toThrow(ForbiddenException);
    }
    expect(current().status).toBe('in_review');
    expect(db.tables.auditLog!.map((a) => a.action)).toEqual([
      `${kind}.approved.refused`,
      `${kind}.rejected.refused`,
      `${kind}.changes_requested.refused`,
    ]);
  });

  it('whoever cloned or edited it into a new version may not approve that version', async () => {
    history(['ann', 'published'], ['bob', 'in_review']);
    await expect(review('approve', 'bob')).rejects.toThrow(ForbiddenException);
  });

  it('an author cannot get their unreviewed work approved by having someone else copy it', async () => {
    history(['ann', 'published'], ['bob', 'changes_requested'], ['cat', 'in_review']);
    await expect(review('approve', 'bob')).rejects.toThrow(ForbiddenException);
    await expect(review('approve', 'ann')).rejects.toThrow(ForbiddenException);
  });

  it('an independent reviewer may approve, and so may the author of an earlier, reviewed version', async () => {
    history(['ann', 'published'], ['bob', 'published'], ['cat', 'in_review']);
    await review('approve', 'bob');
    expect(current()).toMatchObject({ status: 'approved', reviewerId: 'bob' });
    expect(db.tables[reviewModel]).toHaveLength(1);
    expect(db.tables.auditLog!.map((a) => a.action)).toEqual([`${kind}.approved`]);
  });
});
