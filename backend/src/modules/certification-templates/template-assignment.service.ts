import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PermissionsService } from '../../auth/permissions.service';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { type Db, TemplateSharedQueries } from './template-shared-queries.service';

/**
 * Milestone 01 §5/§6 — who a certification template is assigned to for
 * verification, and the guard every verify-side workflow step calls before
 * acting. Platform Admin and Super Admin hold `certification.template.create`
 * and are exempt (brief §4/§7: they retain the ability to verify directly);
 * everyone else must be the template's current assigned reviewer.
 *
 * "Eligible" verifiers are computed the same way `TemplateWorkflowService`'s
 * own governance check already does — anyone holding
 * `certification.template.verify` — so assigning someone who does not
 * actually hold Template Reviewer (or Super Admin) is refused up front,
 * instead of silently creating an assignment nobody can act on.
 */
@Injectable()
export class TemplateAssignmentService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
    private readonly permissions: PermissionsService,
  ) {}

  async eligibleVerifiers(): Promise<{ id: string; name: string }[]> {
    const ids = await this.shared.holdersOf('certification.template.verify');
    const names = await this.shared.namesOf(ids);
    return ids
      .map((id) => ({ id, name: names[id] ?? id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async currentAssignment(templateId: string, db: Db = this.admin) {
    return db.templateAssignment.findFirst({ where: { templateId, status: 'active' } });
  }

  async assignmentDetail(templateId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const [current, history] = await Promise.all([
      this.currentAssignment(templateId),
      this.admin.templateAssignment.findMany({
        where: { templateId },
        orderBy: { assignedAt: 'desc' },
      }),
    ]);
    const names = await this.shared.namesOf([
      ...history.flatMap((row) => [row.assignedToUserId, row.assignedByUserId, row.endedByUserId]),
    ]);
    const named = (row: (typeof history)[number]) => ({
      ...row,
      assignedToName: names[row.assignedToUserId] ?? row.assignedToUserId,
      assignedByName: names[row.assignedByUserId] ?? row.assignedByUserId,
      endedByName: row.endedByUserId ? (names[row.endedByUserId] ?? row.endedByUserId) : null,
    });
    return {
      current: current ? named(current) : null,
      history: history.map(named),
    };
  }

  /** Assigns, or reassigns (ending whichever assignment is currently active). */
  async assign(actorUserId: string, templateId: string, userId: string, note?: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const eligible = await this.shared.holdersOf('certification.template.verify');
    if (!eligible.includes(userId)) {
      throw new BadRequestException(
        'This user does not hold the Template Reviewer role, so they cannot be assigned as a verifier.',
      );
    }
    const entry = {
      actorUserId,
      action: 'certification_template_assignment.assign',
      targetType: 'certification_template',
      targetId: templateId,
      metadata: { assignedToUserId: userId, note },
    };
    return this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        const now = new Date();
        const current = await tx.templateAssignment.findFirst({
          where: { templateId, status: 'active' },
        });
        if (current && current.assignedToUserId === userId) {
          throw new ConflictException('This template is already assigned to this reviewer.');
        }
        if (current) {
          await tx.templateAssignment.update({
            where: { id: current.id },
            data: { status: 'ended', endedAt: now, endedByUserId: actorUserId, endReason: 'Reassigned' },
          });
        }
        const created = await tx.templateAssignment.create({
          data: { templateId, assignedToUserId: userId, assignedByUserId: actorUserId, note, status: 'active' },
        });
        await this.audit.recordIn(tx, {
          ...entry,
          metadata: { ...entry.metadata, reassignedFromUserId: current?.assignedToUserId ?? null },
        });
        return created;
      }),
    );
  }

  async remove(actorUserId: string, templateId: string, reason?: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const entry = {
      actorUserId,
      action: 'certification_template_assignment.remove',
      targetType: 'certification_template',
      targetId: templateId,
      metadata: { reason },
    };
    return this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        const current = await tx.templateAssignment.findFirst({
          where: { templateId, status: 'active' },
        });
        if (!current) throw new ConflictException('This template has no active assignment to remove.');
        const updated = await tx.templateAssignment.update({
          where: { id: current.id },
          data: { status: 'ended', endedAt: new Date(), endedByUserId: actorUserId, endReason: reason },
        });
        await this.audit.recordIn(tx, { ...entry, metadata: { ...entry.metadata, assignedToUserId: current.assignedToUserId } });
        return updated;
      }),
    );
  }

  /**
   * Throws unless `actorUserId` may act on this template's verify-side
   * workflow: holds `certification.template.create` (Platform Admin/Super
   * Admin, exempt per brief §4/§7), or is its current assigned reviewer.
   */
  async assertMayActOnAssignedTemplate(actorUserId: string, templateId: string, db: Db = this.admin): Promise<void> {
    const exempt = await this.permissions.hasPermission(actorUserId, 'certification.template.create', {});
    if (exempt) return;
    const current = await db.templateAssignment.findFirst({ where: { templateId, status: 'active' } });
    if (!current || current.assignedToUserId !== actorUserId) {
      throw new ForbiddenException('This template has not been assigned to you.');
    }
  }

  /** The template ids currently assigned to this user — for the verifier's own dashboard (Milestone 01 §6). Never accepts a caller-supplied user id. */
  async myAssignedTemplateIds(userId: string): Promise<string[]> {
    const rows = await this.admin.templateAssignment.findMany({
      where: { assignedToUserId: userId, status: 'active' },
      select: { templateId: true },
    });
    return rows.map((row) => row.templateId);
  }
}
