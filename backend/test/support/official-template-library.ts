import { randomUUID } from 'node:crypto';
import { type Prisma, PrismaClient } from '@prisma/client';
import { expect } from 'vitest';
import { TEST_DATABASE, testDatabaseUrl } from '../../scripts/test-database-url';
import type { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import type { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import type { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';

export type Tx = Prisma.TransactionClient;

export const connect = (name: string) =>
  new PrismaClient({
    datasources: { db: { url: testDatabaseUrl(process.env[name], name) } },
    errorFormat: 'minimal',
    transactionOptions: { maxWait: 20_000, timeout: 25_000 },
  });

export async function assertTestDatabase(databases: PrismaClient[]): Promise<void> {
  for (const db of databases) {
    const [{ name }] = await db.$queryRaw<
      [{ name: string }]
    >`SELECT current_database()::text AS name`;
    if (name !== TEST_DATABASE) throw new Error(`Refusing to run against ${name}.`);
  }
}

/** The change must fail with this message. It is rolled back either way; "ACCEPTED" means the database took it. */
export const refused = (db: PrismaClient, change: (tx: Tx) => Promise<unknown>, message: RegExp) =>
  expect(
    db.$transaction(async (tx) => {
      await change(tx);
      throw new Error('ACCEPTED');
    }),
  ).rejects.toThrow(message);

const KNOWN = [
  'totalQuestions',
  'totalMarks',
  'durationMinutes',
  'questionTypes',
  'passingScore',
  'scoringMethod',
  'domains',
];
interface People {
  author: string;
  verifier: string;
  publisher: string;
}

/** Official templates made the way the platform makes them: by an author, a verifier and a publisher. */
export function library(
  services: {
    templates: OfficialTemplatesService;
    workflow: TemplateWorkflowService;
    evidence: TemplateSourceEvidenceService;
  },
  { author, verifier, publisher }: People,
) {
  const { templates, workflow, evidence } = services;
  async function release(t: string, v: string) {
    await workflow.submit(author, t, v);
    for (const fieldPath of KNOWN) {
      await workflow.fieldDecision(verifier, t, v, { fieldPath, verification: 'verified' });
    }
    await workflow.verify(verifier, t, v);
    await workflow.publish(publisher, t, v);
  }
  return {
    async publish(title: string, certificationExamId: string, content: object) {
      const created = await templates.create(author, { title, certificationExamId });
      const [t, v] = [created.id, created.versions[0]!.id];
      await templates.updateVersion(author, t, v, { revision: 0, ...content });
      const doc = await evidence.uploadSourceDocument(
        author,
        t,
        v,
        { originalname: 'synthetic.pdf', size: 9, buffer: Buffer.from('%PDF-1.7 ') },
        { sourceType: 'official', title: `SYNTHETIC source ${randomUUID().slice(0, 8)}` },
      );
      for (const path of KNOWN) {
        await evidence.setFieldValue(author, t, v, path, {
          state: 'known',
          sourceDocumentId: doc.id,
          quotation: 'SYNTHETIC quotation',
        });
      }
      await release(t, v);
      return { t, v };
    },
    /** Publishes a changed version, which replaces the present one. */
    async revise(t: string, content: object) {
      const next = await templates.createVersion(author, t);
      await templates.updateVersion(author, t, next.id, { revision: 0, ...content });
      await release(t, next.id);
      return next.id;
    },
  };
}
