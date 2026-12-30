import { beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { QuestionsService } from '../../src/modules/questions/questions.service';
import { MemoryPrisma } from '../support/memory-prisma';

describe('editing a question', () => {
  let db: MemoryPrisma;
  let questions: QuestionsService;
  const edit = (actorUserId: string, dto: object) =>
    questions.update({ actorUserId, academyId: 'a' }, 'q', dto as never);

  beforeEach(() => {
    db = new MemoryPrisma({
      question: {
        currentVersion: (row) =>
          db.tables.questionVersion!.find((v) => v.id === row.currentVersionId) ?? null,
      },
      questionVersion: { options: () => [], attachments: () => [] },
      questionOption: {},
      questionAttachment: {},
      auditLog: {},
    });
    db.tables.question!.push({
      id: 'q',
      academyId: 'a',
      authorId: 'ann',
      type: 'true_false',
      status: 'draft',
      domainTag: 'Old',
      deletedAt: null,
      currentVersionId: 'v1',
    });
    db.tables.questionVersion!.push({
      id: 'v1',
      questionId: 'q',
      versionNumber: 1,
      authorId: 'ann',
      status: 'draft',
      marks: 1,
      difficulty: 'easy',
      tags: [],
      content: { text: 'Text', correctAnswer: true },
    });
    const tenant = {
      withTenantContext: (_c: unknown, fn: (tx: MemoryPrisma) => Promise<unknown>) =>
        db.$transaction(fn),
    };
    questions = new QuestionsService(
      db as never,
      tenant as never,
      new AuditService(db as never),
      {} as never,
      { hash: (text: string) => text } as never,
    );
  });

  it('stores a changed domain', async () => {
    await edit('ann', { domainTag: 'New' });
    expect(db.tables.question![0]!.domainTag).toBe('New');
    await edit('ann', { domainTag: '' });
    expect(db.tables.question![0]!.domainTag).toBeNull();
  });
  it('the author changes their own draft in place', async () => {
    await edit('ann', { text: 'New text' });
    expect(db.tables.questionVersion).toHaveLength(1);
    expect(db.tables.questionVersion![0]!.content).toMatchObject({
      text: 'New text',
      correctAnswer: true,
    });
  });
  it('somebody else’s change is their own version, so that neither can review it', async () => {
    await edit('bob', { text: 'New text' });
    expect(db.tables.questionVersion!.map((v) => v.authorId)).toEqual(['ann', 'bob']);
    expect(db.tables.questionVersion![0]!.content.text).toBe('Text');
  });
});
