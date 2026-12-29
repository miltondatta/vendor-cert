import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CertificationExamsService } from '../../src/modules/platform-governance/certification-exams.service';
import { MemoryPrisma } from '../support/memory-prisma';

/**
 * Phase 1 Task 1.1/1.2/1.3 — `certification_exams` and
 * `authority_source_policies` over `MemoryPrisma`, the same "the few Prisma
 * calls the module makes, over arrays" style `separation-of-duties.spec.ts`
 * already uses for the AI module. Says nothing about the real migration's
 * triggers, grants or RLS — those need the (not yet approved) integration
 * database.
 */
function foundationDatabase(): MemoryPrisma {
  return new MemoryPrisma({
    certification: {},
    certificationAuthority: {},
    certificationExam: {},
    authoritySourcePolicy: {},
    auditLog: {},
  });
}

describe('CertificationExamsService', () => {
  let db: MemoryPrisma;
  let service: CertificationExamsService;

  beforeEach(() => {
    db = foundationDatabase();
    db.tables.certificationAuthority!.push(
      { id: 'pmi', code: 'PMI', status: 'active', deletedAt: null },
      { id: 'inactive-authority', code: 'OLD', status: 'inactive', deletedAt: null },
    );
    db.tables.certification!.push(
      { id: 'active-platform-cert', ownerType: 'platform', authorityId: 'pmi', academyId: null, status: 'active' },
      { id: 'draft-platform-cert', ownerType: 'platform', authorityId: 'pmi', academyId: null, status: 'draft' },
      {
        id: 'inactive-authority-cert',
        ownerType: 'platform',
        authorityId: 'inactive-authority',
        academyId: null,
        status: 'active',
      },
      { id: 'academy-cert', ownerType: 'academy', authorityId: null, academyId: 'academy-a', status: 'active' },
    );
    const audit = new AuditService(db as never);
    service = new CertificationExamsService(db as never, db as never, audit);
  });

  it('creates an exam for an active certification under an active authority, copying ownership', async () => {
    const exam = await service.create('actor', 'active-platform-cert', { name: 'Core 1', code: '200-301' });
    expect(exam.ownerType).toBe('platform');
    expect(exam.authorityId).toBe('pmi');
    expect(exam.academyId).toBeNull();
    expect(exam.status).toBe('planned');
    const audited = db.tables.auditLog!.find((row) => row.action === 'certification_exam.create');
    expect(audited?.targetId).toBe(exam.id);
  });

  it('refuses a new exam for a draft certification', async () => {
    await expect(service.create('actor', 'draft-platform-cert', { name: 'X' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses a new exam when the issuing authority is inactive', async () => {
    await expect(service.create('actor', 'inactive-authority-cert', { name: 'X' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('allows an academy-owned certification (no authority to check) to get an exam', async () => {
    const exam = await service.create('actor', 'academy-cert', { name: 'Mock Final' });
    expect(exam.ownerType).toBe('academy');
    expect(exam.academyId).toBe('academy-a');
    expect(exam.authorityId).toBeNull();
  });

  it('refuses a duplicate exam code within the same authority', async () => {
    await service.create('actor', 'active-platform-cert', { name: 'Core 1', code: '200-301' });
    await expect(
      service.create('actor', 'active-platform-cert', { name: 'Core 1 retake', code: '200-301' }),
    ).rejects.toThrow(ConflictException);
  });

  it('walks the lifecycle planned -> active -> retiring -> retired', async () => {
    const created = await service.create('actor', 'active-platform-cert', { name: 'Core 1' });
    const active = await service.setStatus('actor', 'active-platform-cert', created.id, 'activate');
    expect(active.status).toBe('active');
    const retiring = await service.setStatus('actor', 'active-platform-cert', created.id, 'start-retiring');
    expect(retiring.status).toBe('retiring');
    const retired = await service.setStatus('actor', 'active-platform-cert', created.id, 'retire');
    expect(retired.status).toBe('retired');
  });

  it('refuses an out-of-order transition', async () => {
    const created = await service.create('actor', 'active-platform-cert', { name: 'Core 1' });
    await expect(
      service.setStatus('actor', 'active-platform-cert', created.id, 'start-retiring'),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('AuthoritySourcePoliciesService', () => {
  let db: MemoryPrisma;
  let service: AuthoritySourcePoliciesService;

  beforeEach(() => {
    db = foundationDatabase();
    db.tables.certificationAuthority!.push({ id: 'pmi', code: 'PMI', status: 'active', deletedAt: null });
    const audit = new AuditService(db as never);
    service = new AuthoritySourcePoliciesService(db as never, audit);
  });

  it('a missing row is never read as permission: manual-only, AI disabled by default', async () => {
    const effective = await service.effectivePolicy('pmi');
    expect(effective).toMatchObject({
      collectionMode: 'manual_only',
      aiExtractionMode: 'not_allowed',
      aiQuestionGenMode: 'not_allowed',
      monitoringAllowed: false,
      hasExplicitPolicy: false,
    });
  });

  it('no authority at all also falls back to the manual-only default', async () => {
    const effective = await service.effectivePolicy(null);
    expect(effective.hasExplicitPolicy).toBe(false);
    expect(effective.collectionMode).toBe('manual_only');
  });

  it('creates then updates one row per authority, each change audited', async () => {
    const created = await service.upsert('actor', 'pmi', { permissionReference: 'none on record' });
    expect(created.collectionMode).toBe('manual_only');
    const updated = await service.upsert('actor', 'pmi', { aiExtractionMode: 'with_permission' });
    expect(updated.id).toBe(created.id);
    expect(updated.aiExtractionMode).toBe('with_permission');

    const actions = db.tables.auditLog!.map((row) => row.action);
    expect(actions).toEqual(['authority_source_policy.create', 'authority_source_policy.update']);

    const effective = await service.effectivePolicy('pmi');
    expect(effective).toMatchObject({ aiExtractionMode: 'with_permission', hasExplicitPolicy: true });
  });
});
