import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { describeChanges } from './academy-template-origins';
import { TemplateCatalogueService } from './template-catalogue.service';
import { usageOf } from './template-usage';

/**
 * Where a notice leads: what became of one official template, which of the
 * Academy's own examinations and templates rest on which version of it, and
 * what is different in the newest one. Nothing is changed here or by it.
 */
@Injectable()
export class TemplateUpdatesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly catalogue: TemplateCatalogueService,
  ) {}

  async impact(actorUserId: string, academyId: string, templateId: string) {
    const versions = await this.catalogue.releasedVersions(templateId);
    if (!versions.length) throw new NotFoundException('Certification template not found.');
    const { usage, standIn } = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const usage = await usageOf(
          tx,
          versions.map((v) => v.id),
        );
        const own = usage.find((u) => u.kind === 'template' && u.academyId === academyId);
        const standIn = own
          ? await tx.certificationTemplate.findFirst({ where: { id: own.id, academyId } })
          : null;
        return { usage: usage.filter((u) => u.academyId === academyId), standIn };
      },
    );
    const read = (versionId: string) => this.catalogue.released(versionId, standIn ?? undefined);

    const newest = await read(versions[0]!.id);
    const used = [];
    for (const version of versions) {
      const by = usage.filter((u) => u.officialVersionId === version.id);
      if (!by.length) continue;
      const older = version.id !== versions[0]!.id;
      const { released, blocker } = older ? await read(version.id) : newest;
      used.push({
        id: version.id,
        versionNumber: version.versionNumber,
        status: version.status,
        notSelectableReason: blocker,
        usedBy: by.map(({ kind, id, name, status }) => ({ kind, id, name, status })),
        changes: older ? describeChanges(released, newest.released) : null,
      });
    }
    const { released } = newest;
    return {
      templateId,
      title: released.title,
      authorityName: released.authorityName,
      certificationName: released.certificationName,
      newest: {
        id: released.version.id,
        versionNumber: released.version.versionNumber,
        status: released.version.status,
        changeSummary: released.version.changeSummary,
        effectiveFrom: released.version.effectiveFrom,
        selectable: !newest.blocker,
        notSelectableReason: newest.blocker,
      },
      used,
    };
  }
}
