import { BadRequestException } from '@nestjs/common';
import { ExaminationStatus } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { assertExaminationDeliverable } from '../../src/modules/candidates/candidate-access';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { MemoryPrisma } from '../support/memory-prisma';

/** "Suspended" on screen is the stored status `inactive`: there is no separate state. */
describe('suspending an examination', () => {
  let db: MemoryPrisma;
  let exams: ExaminationsService;
  const exam = () => db.tables.examination![0]!;

  beforeEach(() => {
    db = new MemoryPrisma({ examination: {}, examinationVersion: {}, auditLog: {} });
    db.tables.examinationVersion!.push({ id: 'v', examinationId: 'e', status: 'published' });
    db.tables.examination!.push({ id: 'e', academyId: 'a', deletedAt: null, status: 'active' });
    const tenant = {
      withTenantContext: (_c: unknown, fn: (tx: MemoryPrisma) => Promise<unknown>) =>
        db.$transaction(fn),
    };
    exams = new ExaminationsService(
      tenant as never,
      new AuditService(db as never),
      {} as never,
      db as never,
    );
  });

  it('uses the existing status', () => {
    expect(Object.keys(ExaminationStatus)).toEqual(['draft', 'active', 'inactive', 'archived']);
  });
  it('suspends an active examination and resumes it, with an audit entry for each', async () => {
    await exams.deactivate('u', 'a', 'e');
    expect(exam().status).toBe('inactive');
    await exams.activate('u', 'a', 'e');
    expect(exam().status).toBe('active');
    expect(db.tables.auditLog!.map((l) => l.action)).toEqual([
      'examination.inactive',
      'examination.active',
    ]);
  });
  it.each(['draft', 'inactive', 'archived'])('cannot suspend one that is %s', async (status) => {
    exam().status = status;
    await expect(exams.deactivate('u', 'a', 'e')).rejects.toThrow(BadRequestException);
    expect(exam().status).toBe(status);
  });
  it('cannot resume one whose published version was withdrawn', async () => {
    exam().status = 'inactive';
    db.tables.examinationVersion![0]!.status = 'superseded';
    await expect(exams.activate('u', 'a', 'e')).rejects.toThrow(BadRequestException);
    expect(exam().status).toBe('inactive');
  });
  it('candidates cannot take a suspended examination', () => {
    const version = {
      status: 'published',
      availabilityStart: null,
      availabilityEnd: null,
    } as const;
    expect(() => assertExaminationDeliverable({ status: 'inactive' }, version)).toThrow(
      BadRequestException,
    );
    expect(() => assertExaminationDeliverable({ status: 'active' }, version)).not.toThrow();
  });
});
