import type { Prisma } from '@prisma/client';

/** An examination or an adapted template that rests on an official version. */
export interface Usage {
  academyId: string;
  /** The official version it rests on. */
  officialVersionId: string;
  kind: 'examination' | 'template';
  id: string;
  name: string;
  status: string;
}

/**
 * What rests on these official versions: examinations made from one directly
 * or through an adapted template, and the adapted templates themselves. What
 * is archived is left out. In a tenant transaction the database shows the
 * Academy's own only; an administrator's transaction sees every Academy's.
 */
export async function usageOf(
  tx: Prisma.TransactionClient,
  officialVersionIds: string[],
): Promise<Usage[]> {
  if (!officialVersionIds.length) return [];
  const among = { in: officialVersionIds };
  const [sources, adapted] = await Promise.all([
    tx.examinationTemplateSource.findMany({
      where: { OR: [{ templateVersionId: among }, { officialTemplateVersionId: among }] },
      select: {
        examinationVersionId: true,
        templateVersionId: true,
        officialTemplateVersionId: true,
      },
    }),
    tx.certificationTemplateVersion.findMany({
      where: { copiedFromVersionId: among, academyId: { not: null } },
      select: { templateId: true, copiedFromVersionId: true },
    }),
  ]);
  const [versions, templates] = await Promise.all([
    tx.examinationVersion.findMany({
      where: { id: { in: sources.map((s) => s.examinationVersionId) } },
      select: { id: true, examinationId: true },
    }),
    tx.certificationTemplate.findMany({
      where: { id: { in: adapted.map((v) => v.templateId) }, status: 'active' },
    }),
  ]);
  const examinations = await tx.examination.findMany({
    where: {
      id: { in: versions.map((v) => v.examinationId) },
      deletedAt: null,
      status: { not: 'archived' },
    },
  });

  const examinationOf = new Map(versions.map((v) => [v.id, v.examinationId]));
  const found = new Map<string, Usage>();
  const add = (usage: Usage) =>
    found.set([usage.kind, usage.id, usage.officialVersionId].join(), usage);
  for (const source of sources) {
    const exam = examinations.find((e) => e.id === examinationOf.get(source.examinationVersionId));
    if (!exam) continue;
    add({
      academyId: exam.academyId,
      officialVersionId: source.officialTemplateVersionId ?? source.templateVersionId,
      kind: 'examination',
      id: exam.id,
      name: exam.name,
      status: exam.status,
    });
  }
  for (const version of adapted) {
    const template = templates.find((t) => t.id === version.templateId);
    if (!template) continue;
    add({
      academyId: template.academyId!,
      officialVersionId: version.copiedFromVersionId!,
      kind: 'template',
      id: template.id,
      name: template.title,
      status: template.status,
    });
  }
  return [...found.values()];
}
