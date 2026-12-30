import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { requirePublishedExamination } from '../../src/modules/candidates/candidate-access';
import { ExaminationAllocationsService } from '../../src/modules/examinations/examination-allocations.service';
import { ExaminationBlueprintsService } from '../../src/modules/examinations/examination-blueprints.service';
import { ExaminationSectionsService } from '../../src/modules/examinations/examination-sections.service';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { MemoryPrisma, type Row } from '../support/memory-prisma';

const A = 'academy-a';
const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const SETTINGS = {
  totalQuestions: 2,
  totalMarks: 10,
  totalDurationMinutes: 30,
  passingThreshold: 60,
  passingThresholdType: 'percentage' as const,
};

/**
 * The real services over arrays. Row-level security, triggers and locks are
 * PostgreSQL's and are not proven here. `ann` creates, `rev` reviews, `pub`
 * publishes; `bob` belongs to another Academy.
 */
describe('Academy examinations', () => {
  let db: MemoryPrisma;
  let exams: ExaminationsService;
  let blueprints: ExaminationBlueprintsService;
  let sections: ExaminationSectionsService;
  let questions: ExaminationAllocationsService;
  const t = (name: string) => db.tables[name]!;
  const by = (name: string, id: unknown) => t(name).find((row) => row.id === id) ?? null;
  const actions = () => t('auditLog').map((entry) => entry.action);

  beforeEach(() => {
    db = new MemoryPrisma({
      examination: {
        currentVersion: (row) => by('examinationVersion', row.currentVersionId),
        certification: (row) => by('certification', row.certificationId),
        author: (row) => by('user', row.authorId),
        reviewer: (row) => by('user', row.reviewerId),
        versions: (row) => t('examinationVersion').filter((v) => v.examinationId === row.id),
      },
      examinationVersion: { examination: (row) => by('examination', row.examinationId) },
      examinationSection: {},
      examinationQuestion: {
        question: (row) => by('question', row.questionId),
        questionVersion: (row) => by('questionVersion', row.questionVersionId),
      },
      examinationQuestionPool: {},
      examinationQuestionPoolPin: {},
      examinationEvaluationRule: {},
      examinationTemplateSource: {},
      examinationReview: { actor: (row) => by('user', row.actorId) },
      auditLog: { actor: (row) => by('user', row.actorUserId) },
      certification: {},
      questionBank: {},
      question: {
        currentVersion: (row) => by('questionVersion', row.currentVersionId),
        bank: (row) => by('questionBank', row.bankId),
        versions: (row) => t('questionVersion').filter((v) => v.questionId === row.id),
      },
      questionVersion: {},
      user: {},
      userRole: {
        role: (row) => ({ scope: 'academy', type: 'system', name: row.roleName }),
        user: (row) => by('user', row.userId),
      },
      academyMember: {},
    });
    for (const name of [
      'examination',
      'examinationVersion',
      'examinationSection',
      'examinationReview',
      'auditLog',
    ]) {
      db.stamped.add(name);
    }
    t('certification').push(
      { id: 'cert', ownerType: 'platform', academyId: null, status: 'active', name: 'Official' },
      { id: 'old', ownerType: 'platform', academyId: null, status: 'inactive', name: 'Old' },
      { id: 'theirs', ownerType: 'academy', academyId: 'academy-b', status: 'active', name: 'B' },
    );
    t('questionBank').push(
      { id: 'bank', academyId: A, status: 'active', name: 'Ours' },
      { id: 'shared', academyId: null, status: 'active', name: 'Shared' },
      { id: 'bank-b', academyId: 'academy-b', status: 'active', name: 'Theirs' },
    );
    addMember('ann', 'Examination Manager');
    addMember('rev', 'Reviewer');
    addMember('pub', 'Examination Manager');
    for (let i = 1; i <= 6; i += 1) addQuestion(`q${i}`, 'bank', A, i <= 3 ? 'A' : 'B');
    addQuestion('qb', 'bank-b', 'academy-b', 'A');

    const tenant = {
      withTenantContext: (_c: unknown, fn: (tx: MemoryPrisma) => Promise<unknown>) =>
        db.$transaction(fn),
    } as never;
    const audit = new AuditService(db as never);
    blueprints = new ExaminationBlueprintsService(tenant, audit);
    exams = new ExaminationsService(tenant, audit, blueprints, db as never);
    sections = new ExaminationSectionsService(tenant, audit);
    questions = new ExaminationAllocationsService(tenant, audit);
  });

  function addMember(id: string, roleName: string) {
    if (!by('user', id)) t('user').push({ id, firstName: id, status: 'active', deletedAt: null });
    t('userRole').push({ userId: id, academyId: A, roleName, status: 'active', deletedAt: null });
    t('academyMember').push({
      userId: id,
      academyId: A,
      status: 'active',
      deletedAt: null,
      invitationStatus: 'accepted',
      memberKind: 'staff',
      provisioningStatus: 'confirmed',
    });
  }
  function addQuestion(id: string, bankId: string, academyId: string | null, domainTag: string) {
    t('question').push({
      id,
      bankId,
      academyId,
      domainTag,
      type: 'true_false',
      status: 'published',
      deletedAt: null,
      currentVersionId: `${id}-v1`,
    });
    t('questionVersion').push({
      id: `${id}-v1`,
      questionId: id,
      versionNumber: 1,
      status: 'published',
      marks: 5,
      difficulty: 'easy',
      tags: [],
      title: null,
      scenarioContent: null,
      content: { text: `Question ${id}`, correctAnswer: true },
    });
  }

  const create = (blueprint: Row = {}, extra: Row = {}) =>
    exams.create('ann', A, {
      certificationId: 'cert',
      name: 'Exam',
      examinationType: 'mock',
      blueprint: { ...SETTINGS, ...blueprint },
      ...extra,
    } as never);
  const section = (examId: string, versionId: string, extra: Row = {}) =>
    sections.create('ann', A, examId, versionId, {
      name: 'Section',
      sequence: 0,
      questionCount: 2,
      marks: 10,
      ...extra,
    } as never);
  /** An examination with one chosen question and one draw rule, ready for review. */
  async function complete(settings: Row = {}) {
    const exam = await create(settings);
    const id = exam.id as string;
    const versionId = exam.currentVersionId as string;
    const { id: sectionId } = await section(id, versionId);
    await questions.createMany('ann', A, id, versionId, { sectionId, questionIds: ['q1'] });
    await questions.create('ann', A, id, versionId, {
      selectionMethod: 'rule_based',
      sectionId,
      label: 'Rest',
      bankIds: ['bank'],
      domainTags: ['B'],
      drawCount: 1,
      marksPerQuestion: 5,
    } as never);
    return { id, versionId, sectionId };
  }
  async function published(settings: Row = {}) {
    const exam = await complete(settings);
    await exams.submitForReview('ann', A, exam.id);
    await exams.approve('rev', A, exam.id, {});
    await exams.publish('pub', A, exam.id);
    return exam;
  }
  const status = (versionId: string) => by('examinationVersion', versionId)!.status;

  describe('creating', () => {
    it('stores the settings, the scoring method and the version in one step', async () => {
      const exam = await create({
        evaluationMethod: 'weighted_domain',
        domainWeights: { A: 50, B: 50 },
        negativeMarkingEnabled: true,
        negativeMarkingFraction: 0.25,
        availabilityEnd: inDays(9),
        enrollmentDeadline: inDays(8),
        maxAttempts: 3,
        randomizeQuestionOrder: true,
      });
      expect(by('examinationVersion', exam.currentVersionId)).toMatchObject({
        status: 'draft',
        versionNumber: 1,
        negativeMarkingFraction: 0.25,
        maxAttempts: 3,
        randomizeQuestionOrder: true,
        availabilityEnd: expect.any(Date),
      });
      expect(t('examinationEvaluationRule')[0]).toMatchObject({
        method: 'weighted_domain',
        domainWeights: { A: 50, B: 50 },
      });
      expect(exam.academyId).toBe(A);
    });
    it('leaves nothing behind when the settings are wrong', async () => {
      await expect(create({ passingThreshold: 200 })).rejects.toThrow(BadRequestException);
      expect(t('examination')).toHaveLength(0);
      expect(t('examinationVersion')).toHaveLength(0);
    });
    it.each(['old', 'theirs', 'unknown'])(
      'refuses the certification "%s"',
      async (certificationId) => {
        await expect(create({}, { certificationId })).rejects.toThrow(BadRequestException);
      },
    );
    it('offers active platform certifications and the Academy’s own', async () => {
      const { certifications } = await exams.options('ann', A);
      expect(certifications.map((c) => c.id)).toEqual(['cert']);
    });
  });

  describe('editing', () => {
    it('checks a changed setting against the stored ones', async () => {
      const { id, versionId } = await complete();
      await expect(
        blueprints.update('ann', A, id, versionId, { evaluationMethod: 'weighted_domain' }),
      ).rejects.toThrow(/weight for each domain/);
      await blueprints.update('ann', A, id, versionId, {
        evaluationMethod: 'weighted_domain',
        domainWeights: { A: 50, B: 50 },
      });
      await expect(
        blueprints.update('ann', A, id, versionId, { passingThresholdType: 'marks' }),
      ).rejects.toThrow(/percent/);
      await expect(
        blueprints.update('ann', A, id, versionId, { totalMarks: null as never }),
      ).rejects.toThrow(/cannot be null/);
    });
    it('refuses a change prepared on an older state, whoever made the newer one', async () => {
      const { id, versionId } = await complete();
      const expectedUpdatedAt = by('examinationVersion', versionId)!.updatedAt.toISOString();
      await blueprints.update('pub', A, id, versionId, { totalDurationMinutes: 45 });
      await expect(
        blueprints.update('ann', A, id, versionId, { totalDurationMinutes: 60, expectedUpdatedAt }),
      ).rejects.toThrow(ConflictException);
      expect(by('examinationVersion', versionId)!.totalDurationMinutes).toBe(45);

      const details = by('examination', id)!.updatedAt.toISOString();
      await exams.update('pub', A, id, { name: 'First' });
      await expect(
        exams.update('ann', A, id, { name: 'Second', expectedUpdatedAt: details }),
      ).rejects.toThrow(ConflictException);
    });
    it('a change to the questions counts as a change to the version', async () => {
      const { id, versionId } = await complete();
      const expectedUpdatedAt = by('examinationVersion', versionId)!.updatedAt.toISOString();
      await questions.remove('pub', A, id, versionId, t('examinationQuestionPool')[0]!.id);
      await expect(
        blueprints.update('ann', A, id, versionId, { totalMarks: 20, expectedUpdatedAt }),
      ).rejects.toThrow(ConflictException);
    });
    it('is not done when the audit entry cannot be written', async () => {
      const { id, versionId } = await complete();
      db.broken.add('auditLog');
      await expect(
        blueprints.update('ann', A, id, versionId, { totalDurationMinutes: 99 }),
      ).rejects.toThrow();
      expect(by('examinationVersion', versionId)!.totalDurationMinutes).toBe(30);
    });

    const LOCKED = ['in_review', 'approved', 'rejected', 'published', 'superseded', 'archived'];
    it.each(LOCKED)('nothing can be changed in a version that is %s', async (state) => {
      const { id, versionId, sectionId } = await complete();
      by('examinationVersion', versionId)!.status = state;
      const pool = t('examinationQuestionPool')[0]!.id;
      const before = structuredClone(db.tables);
      for (const change of [
        () => blueprints.update('ann', A, id, versionId, { totalMarks: 99 }),
        () => sections.update('ann', A, id, versionId, sectionId, { name: 'X' }),
        () => sections.remove('ann', A, id, versionId, sectionId),
        () => section(id, versionId, { sequence: 5 }),
        () => questions.createMany('ann', A, id, versionId, { sectionId, questionIds: ['q2'] }),
        () => questions.update('ann', A, id, versionId, pool, { drawCount: 1 }),
        () => questions.remove('ann', A, id, versionId, pool),
      ]) {
        await expect(change()).rejects.toThrow(BadRequestException);
      }
      if (state !== 'superseded' && state !== 'archived') {
        await expect(exams.update('ann', A, id, { name: 'X' })).rejects.toThrow(
          BadRequestException,
        );
      }
      expect(db.tables).toEqual(before);
    });
  });

  describe('choosing questions', () => {
    it('never shows or accepts another Academy’s questions', async () => {
      const { id, versionId, sectionId } = await complete();
      addQuestion('qs', 'shared', null, 'A');
      const list = await questions.available('ann', A, id, versionId, {});
      expect(list.data.map((q) => q.id).sort()).toEqual(['q2', 'q3', 'q4', 'q5', 'q6', 'qs']);
      expect(JSON.stringify(list)).not.toContain('correctAnswer');
      const { banks } = await questions.sources('ann', A, id, versionId);
      expect(banks.map((b) => b.id).sort()).toEqual(['bank', 'shared']);

      await questions.remove('ann', A, id, versionId, t('examinationQuestionPool')[0]!.id);
      await expect(
        questions.createMany('ann', A, id, versionId, { sectionId, questionIds: ['qb'] }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        questions.create('ann', A, id, versionId, {
          selectionMethod: 'rule_based',
          sectionId,
          bankIds: ['bank-b'],
          drawCount: 1,
          marksPerQuestion: 5,
        } as never),
      ).rejects.toThrow(/not accessible/);
    });
    it('takes the published version with its marks and domain', async () => {
      await complete();
      expect(t('examinationQuestion')).toEqual([
        expect.objectContaining({ questionVersionId: 'q1-v1', marks: 5, domainTag: 'A' }),
      ]);
    });
    it('refuses unpublished questions, foreign versions, duplicates and a full section', async () => {
      const { id, versionId, sectionId } = await complete();
      const add = (questionIds: string[]) =>
        questions.createMany('ann', A, id, versionId, { sectionId, questionIds });
      await expect(add(['q2'])).rejects.toThrow(/room for 0/);
      await questions.remove('ann', A, id, versionId, t('examinationQuestionPool')[0]!.id);
      await expect(add(['q1'])).rejects.toThrow(/already/);
      await expect(add(['q2', 'q3'])).rejects.toThrow(/room for 1/);
      by('questionVersion', 'q2-v1')!.status = 'approved';
      await expect(add(['q2'])).rejects.toThrow(/published version/);
      await expect(
        questions.create('ann', A, id, versionId, {
          selectionMethod: 'manual',
          sectionId,
          questionId: 'q3',
          questionVersionId: 'q4-v1',
          marks: 5,
        }),
      ).rejects.toThrow(/published version/);
      expect(t('examinationQuestion')).toHaveLength(1);
    });
    it('keeps to the question types of the section, also when drawing', async () => {
      const { id, versionId, sectionId } = await complete();
      await questions.remove('ann', A, id, versionId, t('examinationQuestionPool')[0]!.id);
      by('examinationSection', sectionId)!.questionTypeRestrictions = ['single_choice'];
      await expect(
        questions.createMany('ann', A, id, versionId, { sectionId, questionIds: ['q2'] }),
      ).rejects.toThrow(/does not permit/);
      await questions.create('ann', A, id, versionId, {
        selectionMethod: 'rule_based',
        sectionId,
        bankIds: ['bank'],
        drawCount: 1,
        marksPerQuestion: 5,
      } as never);
      expect((await questions.list('ann', A, id, versionId)).pools[0]!.eligibleCount).toBe(0);
    });
  });

  it('a removed section takes its choice of questions with it, and nothing else', async () => {
    const { id, versionId, sectionId } = await complete();
    const kept = await section(id, versionId, { sequence: 1, name: 'Kept' });
    await questions.createMany('ann', A, id, versionId, {
      sectionId: kept.id,
      questionIds: ['q2'],
    });
    await sections.remove('ann', A, id, versionId, sectionId);
    expect(t('examinationSection').map((s) => s.id)).toEqual([kept.id]);
    expect(t('examinationQuestion').map((q) => q.questionId)).toEqual(['q2']);
    expect(t('examinationQuestionPool')).toEqual([]);
    expect(t('question')).toHaveLength(7);
  });

  describe('another Academy', () => {
    it('finds none of it, by any call', async () => {
      const { id, versionId, sectionId } = await complete();
      const B = 'academy-b';
      for (const call of [
        () => exams.getById('bob', B, id),
        () => exams.preview('bob', B, id),
        () => exams.history('bob', B, id),
        () => exams.reviewReadiness('bob', B, id),
        () => exams.update('bob', B, id, { name: 'X' }),
        () => exams.submitForReview('bob', B, id),
        () => exams.approve('bob', B, id, {}),
        () => exams.publish('bob', B, id),
        () => exams.deactivate('bob', B, id),
        () => exams.archive('bob', B, id),
        () => exams.changeDates('bob', B, id, { availabilityEnd: inDays(5) }),
        () => blueprints.getById('bob', B, id, versionId),
        () => blueprints.update('bob', B, id, versionId, { totalMarks: 1 }),
        () => blueprints.clone('bob', B, id, versionId),
        () => sections.remove('bob', B, id, versionId, sectionId),
        () => questions.list('bob', B, id, versionId),
        () => questions.available('bob', B, id, versionId, {}),
      ]) {
        await expect(call()).rejects.toThrow(NotFoundException);
      }
      expect((await exams.list('bob', B, {})).data).toEqual([]);
      expect((await exams.summary('bob', B)).total).toBe(0);
    });
  });

  describe('review', () => {
    it('an incomplete examination is not submitted, and says what is missing', async () => {
      const { id } = await create();
      await expect(exams.submitForReview('ann', A, id)).rejects.toThrow(/no sections/);
    });
    it('needs someone who worked on no part of it', async () => {
      const { id, versionId } = await complete();
      addMember('rev2', 'Academy Owner');
      await blueprints.update('rev2', A, id, versionId, { totalDurationMinutes: 40 });
      await exams.submitForReview('ann', A, id);
      await expect(exams.approve('ann', A, id, {})).rejects.toThrow(/worked on this version/);
      await expect(exams.approve('rev2', A, id, {})).rejects.toThrow(/worked on this version/);
      expect(await exams.reviewReadiness('rev2', A, id)).toMatchObject({
        independentReviewers: 1,
        actorPreparedThis: true,
        actorMayReview: false,
        blockedReason: null,
      });
      await exams.approve('rev', A, id, {});
      expect(status(versionId)).toBe('approved');
    });
    it('stays blocked in an Academy with one member, and explains it', async () => {
      const { id, versionId } = await complete();
      t('userRole').length = 0;
      t('academyMember').length = 0;
      addMember('ann', 'Academy Owner');
      await exams.submitForReview('ann', A, id);
      const readiness = await exams.reviewReadiness('ann', A, id);
      expect(readiness).toMatchObject({ independentReviewers: 0, actorMayReview: false });
      expect(readiness.blockedReason).toMatch(/second person/);
      await expect(exams.approve('ann', A, id, {})).rejects.toThrow();
      await expect(exams.publish('ann', A, id)).rejects.toThrow(/approved/);
      expect(status(versionId)).toBe('in_review');
    });
    it('does not count people who are suspended or have left', async () => {
      const { id } = await complete();
      t('academyMember').find((m) => m.userId === 'rev')!.status = 'suspended';
      expect((await exams.reviewReadiness('ann', A, id)).independentReviewers).toBe(0);
    });
    it('a decision on an older state is refused', async () => {
      const { id, versionId } = await complete();
      await exams.submitForReview('ann', A, id);
      const seen = by('examinationVersion', versionId)!.updatedAt.toISOString();
      await exams.withdrawFromReview('ann', A, id);
      await blueprints.update('ann', A, id, versionId, { instructions: 'Changed' });
      await exams.submitForReview('ann', A, id);
      await expect(exams.approve('rev', A, id, { expectedUpdatedAt: seen })).rejects.toThrow(
        ConflictException,
      );
      expect(status(versionId)).toBe('in_review');
    });
    it('can be withdrawn only while it runs', async () => {
      const { id } = await complete();
      await expect(exams.withdrawFromReview('ann', A, id)).rejects.toThrow(BadRequestException);
    });
  });

  describe('publication', () => {
    it('needs an approval', async () => {
      const { id } = await complete();
      await expect(exams.publish('pub', A, id)).rejects.toThrow(/approved/);
      await exams.submitForReview('ann', A, id);
      await expect(exams.publish('pub', A, id)).rejects.toThrow(/approved/);
    });
    it('draws the questions with their domain and freezes them in the snapshot', async () => {
      const { id, versionId } = await published();
      const rows = t('examinationQuestion').filter((q) => q.examinationVersionId === versionId);
      expect(rows).toHaveLength(2);
      const drawn = rows.find((row) => row.selectionMethod === 'rule_based')!;
      expect(drawn).toMatchObject({ domainTag: 'B', marks: 5, sequence: 1 });
      expect(t('examinationQuestionPoolPin')[0]!.questionVersionIds).toEqual([
        drawn.questionVersionId,
      ]);
      const snapshot = by('examinationVersion', versionId)!.officialBlueprintSnapshot;
      expect(snapshot.examQuestions).toHaveLength(2);
      expect(by('examination', id)!.status).toBe('active');
      expect((await exams.getById('ann', A, id)).currentVersion).not.toHaveProperty(
        'officialBlueprintSnapshot',
      );
    });
    it('publishes nothing when the questions have run out since', async () => {
      const { id, versionId } = await complete();
      await exams.submitForReview('ann', A, id);
      await exams.approve('rev', A, id, {});
      for (const question of t('question')) question.status = 'archived';
      await expect(exams.publish('pub', A, id)).rejects.toThrow(BadRequestException);
      expect(status(versionId)).toBe('approved');
      expect(t('examinationQuestion')).toHaveLength(1);
    });
    it('withdrawing it does not open the content again', async () => {
      const { id, versionId } = await published();
      await exams.unpublish('pub', A, id);
      expect(status(versionId)).toBe('superseded');
      await expect(blueprints.update('ann', A, id, versionId, { totalMarks: 99 })).rejects.toThrow(
        BadRequestException,
      );
      await expect(exams.publish('pub', A, id)).rejects.toThrow(BadRequestException);
    });
  });

  describe('after publication', () => {
    it('the end date and the enrolment deadline change, and both are audited', async () => {
      const { id, versionId } = await published({ availabilityEnd: inDays(10) });
      const before = structuredClone(by('examinationVersion', versionId)!);
      const next = { availabilityEnd: inDays(30), enrollmentDeadline: inDays(20) };
      await exams.changeDates('pub', A, id, { ...next, reason: 'More time' });

      const after = by('examinationVersion', versionId)!;
      const { availabilityEnd, enrollmentDeadline, updatedAt: _u, ...rest } = after;
      expect(availabilityEnd.toISOString()).toBe(next.availabilityEnd);
      expect(enrollmentDeadline.toISOString()).toBe(next.enrollmentDeadline);
      expect(before).toMatchObject(rest);

      const entry = t('auditLog').at(-1)!;
      expect(entry).toMatchObject({
        action: 'examination.dates_changed',
        actorUserId: 'pub',
        academyId: A,
        metadata: {
          reason: 'More time',
          changes: {
            availabilityEnd: {
              from: before.availabilityEnd.toISOString(),
              to: next.availabilityEnd,
            },
            enrollmentDeadline: { from: null, to: next.enrollmentDeadline },
          },
        },
      });
      expect((await exams.history('ann', A, id))[0]).toMatchObject({
        kind: 'dates_changed',
        note: 'More time',
        actor: { id: 'pub', name: 'pub' },
      });
    });
    it('does not change them without an audit entry', async () => {
      const { id, versionId } = await published();
      db.broken.add('auditLog');
      await expect(
        exams.changeDates('pub', A, id, { availabilityEnd: inDays(30) }),
      ).rejects.toThrow();
      expect(by('examinationVersion', versionId)!.availabilityEnd).toBeFalsy();
    });
    it('refuses past dates, a deadline after the end, no change and an old state', async () => {
      const { id, versionId } = await published({ availabilityEnd: inDays(10) });
      const { updatedAt, availabilityEnd } = by('examinationVersion', versionId)!;
      const change = (dto: Row) => exams.changeDates('pub', A, id, dto);
      await expect(change({ availabilityEnd: inDays(-1) })).rejects.toThrow(/future/);
      await expect(change({ enrollmentDeadline: inDays(11) })).rejects.toThrow(/after the end/);
      await expect(change({ availabilityEnd: availabilityEnd.toISOString() })).rejects.toThrow(
        /Nothing/,
      );
      await change({ availabilityEnd: inDays(12) });
      await expect(
        change({ availabilityEnd: inDays(13), expectedUpdatedAt: updatedAt.toISOString() }),
      ).rejects.toThrow(ConflictException);
    });
    it('is only for published examinations', async () => {
      const { id } = await complete();
      await expect(exams.changeDates('pub', A, id, { availabilityEnd: inDays(9) })).rejects.toThrow(
        BadRequestException,
      );
    });
    it('the name and description stay as they are', async () => {
      const { id } = await published();
      await expect(exams.update('ann', A, id, { name: 'X' })).rejects.toThrow(/end date/);
    });
  });

  describe('a new version', () => {
    it('carries every setting over and draws its pools again instead of keeping both', async () => {
      const { id, versionId } = await published({
        evaluationMethod: 'weighted_domain',
        domainWeights: { A: 40, B: 60 },
        negativeMarkingEnabled: true,
        negativeMarkingFraction: 0.5,
        availabilityEnd: inDays(10),
        enrollmentDeadline: inDays(9),
        maxAttempts: 2,
      });
      const next = await blueprints.clone('ann', A, id, versionId);
      const [old, fresh] = [
        by('examinationVersion', versionId)!,
        by('examinationVersion', next.id)!,
      ];
      for (const field of [
        'totalMarks',
        'negativeMarkingEnabled',
        'negativeMarkingFraction',
        'availabilityEnd',
        'enrollmentDeadline',
        'maxAttempts',
      ]) {
        expect({ [field]: fresh[field] }).toEqual({ [field]: old[field] });
      }
      const rule = t('examinationEvaluationRule').find((r) => r.examinationVersionId === next.id);
      expect(rule).toMatchObject({ method: 'weighted_domain', domainWeights: { A: 40, B: 60 } });
      const rows = () => t('examinationQuestion').filter((q) => q.examinationVersionId === next.id);
      expect(rows().map((q) => q.selectionMethod)).toEqual(['manual']);

      await exams.submitForReview('ann', A, id);
      await exams.approve('rev', A, id, {});
      await exams.publish('pub', A, id);
      expect(rows()).toHaveLength(2);
      expect(status(versionId)).toBe('superseded');
    });
    it('leaves the published one available to candidates until it is replaced', async () => {
      const { id, versionId } = await published();
      const next = await blueprints.clone('ann', A, id, versionId);
      expect(by('examination', id)!.currentVersionId).toBe(next.id);
      expect((await requirePublishedExamination(db as never, id)).version.id).toBe(versionId);
      expect((await exams.getById('ann', A, id)).publishedVersion).toMatchObject({ id: versionId });
    });
    it('uses the question as it is published now and leaves out what is gone', async () => {
      const { id, versionId } = await published();
      by('questionVersion', 'q1-v1')!.status = 'superseded';
      t('questionVersion').push({ id: 'q1-v2', questionId: 'q1', status: 'published', marks: 5 });
      const second = await blueprints.clone('ann', A, id, versionId);
      expect(second.unavailableQuestions).toBe(0);
      expect(t('examinationQuestion').at(-1)!.questionVersionId).toBe('q1-v2');
    });
    it('is refused while another one is in work', async () => {
      const { id, versionId } = await published();
      await blueprints.clone('ann', A, id, versionId);
      await expect(blueprints.clone('ann', A, id, versionId)).rejects.toThrow(/still in work/);
    });
    it('does not bring back rejected work that later versions left behind', async () => {
      const { id, versionId } = await complete();
      await exams.submitForReview('ann', A, id);
      await exams.reject('rev', A, id, { note: 'No' });
      const second = await blueprints.clone('ann', A, id, versionId);
      by('examinationVersion', second.id)!.status = 'approved';
      await expect(blueprints.clone('pub', A, id, versionId)).rejects.toThrow(/latest version/);
    });
  });

  it('suspends, resumes and archives, each in the history', async () => {
    const { id, versionId } = await published();
    await exams.deactivate('pub', A, id);
    expect(await exams.getById('ann', A, id)).toMatchObject({
      status: 'inactive',
      stage: 'suspended',
    });
    await exams.activate('pub', A, id);
    await exams.archive('pub', A, id);
    expect(status(versionId)).toBe('archived');
    const kinds = (await exams.history('ann', A, id)).map((entry) => entry.kind);
    expect([...kinds].sort()).toEqual(
      ['approved', 'archived', 'created', 'published', 'resumed', 'submitted', 'suspended'].sort(),
    );
    await expect(blueprints.clone('ann', A, id, versionId)).rejects.toThrow(/archived/);
    expect(actions()).toContain('examination.publish');
  });
});
