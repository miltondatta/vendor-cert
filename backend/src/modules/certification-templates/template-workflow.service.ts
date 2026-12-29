import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type {
  CertificationTemplateVersion,
  Prisma,
  TemplateReviewDecision,
  TemplateVersionStatus,
} from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import {
  assertIndependentReviewer,
  assertMayPublishOfficialTemplate,
} from '../../common/security/separation-of-duties';
import { AuditService } from '../audit/audit.service';
import type { FieldDecisionDto } from './dto/field-decision.dto';
import { TemplateSharedQueries } from './template-shared-queries.service';
import { TemplateValidationService } from './template-validation.service';

const IN_REVIEW_OR_VERIFIED = ['in_review', 'verified'] as const;

/**
 * Task 2.7/2.8 — the only place a `CertificationTemplateVersion.status`
 * changes. Every transition writes its expected starting status into the
 * database condition ("A status change includes the expected current
 * status in its database condition" — API design doc §2), so two
 * concurrent attempts cannot both succeed; the loser gets a 409. Identity
 * checks reuse Phase 0's `separation-of-duties.ts` rather than
 * reimplementing them — `template_reviews_separation_of_duty_chk`
 * (migration trigger) is the unconditional backstop if this service is
 * ever bypassed.
 */
@Injectable()
export class TemplateWorkflowService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
    private readonly validation: TemplateValidationService,
  ) {}

  async blockers(templateId: string, versionId: string): Promise<string[]> {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    const [domains, sections, fieldRecords] = await Promise.all([
      this.admin.templateDomain.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateSection.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateFieldRecord.findMany({ where: { templateVersionId: versionId } }),
    ]);
    const reviewBlockers = await this.fieldReviewBlockers(fieldRecords);
    return [
      ...this.validation.structuralBlockers(version, domains, sections),
      ...reviewBlockers,
    ];
  }

  async submit(actorUserId: string, templateId: string, versionId: string): Promise<CertificationTemplateVersion> {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'draft') {
      throw new ConflictException(`Cannot submit a version whose status is "${version.status}".`);
    }
    const blockers = await this.blockers(templateId, versionId);
    const structuralOnly = blockers.filter((b) => !b.includes('reviewer'));
    if (structuralOnly.length > 0) {
      throw new ConflictException({ message: 'This version is not ready to submit.', blockers: structuralOnly });
    }

    return this.admin.$transaction(async (tx) => {
      const updated = await this.transitionOrThrow(tx, versionId, ['draft'], {
        status: 'in_review',
        submittedAt: new Date(),
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.submit',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId },
      });
      return updated;
    });
  }

  async fieldDecision(
    actorUserId: string,
    templateId: string,
    versionId: string,
    dto: FieldDecisionDto,
  ) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'in_review') {
      throw new ConflictException('Fields can only be decided while a version is in review.');
    }
    const contributors = await this.shared.contributorIds(versionId);
    assertIndependentReviewer(actorUserId, contributors);

    const field = await this.admin.templateFieldRecord.findFirst({
      where: { templateVersionId: versionId, fieldPath: dto.fieldPath },
    });
    if (!field) {
      throw new BadRequestException(`No field "${dto.fieldPath}" exists on this version.`);
    }

    return this.admin.$transaction(async (tx) => {
      const updated = await tx.templateFieldRecord.update({
        where: { id: field.id },
        data: {
          verification: dto.verification,
          origin: dto.origin ?? field.origin,
          note: dto.note ?? field.note,
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
        },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_field.decide',
        targetType: 'template_field_record',
        targetId: field.id,
        metadata: { templateId, versionId, fieldPath: dto.fieldPath, verification: dto.verification },
      });
      return updated;
    });
  }

  async verify(actorUserId: string, templateId: string, versionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'in_review') {
      throw new ConflictException(`Cannot verify a version whose status is "${version.status}".`);
    }
    const contributors = await this.shared.contributorIds(versionId);
    assertIndependentReviewer(actorUserId, contributors);

    const blockers = await this.blockers(templateId, versionId);
    if (blockers.length > 0) {
      throw new ConflictException({ message: 'This version cannot be verified yet.', blockers });
    }

    return this.admin.$transaction(async (tx) => {
      const now = new Date();
      const updated = await this.transitionOrThrow(tx, versionId, ['in_review'], {
        status: 'verified',
        verifiedAt: now,
        verifiedByUserId: actorUserId,
        lastVerifiedOn: now,
      });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'verify' as TemplateReviewDecision },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.verify',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId },
      });
      return updated;
    });
  }

  async requestChanges(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    if (!reason) throw new BadRequestException('A reason is required to request changes.');
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (!IN_REVIEW_OR_VERIFIED.includes(version.status as 'in_review' | 'verified')) {
      throw new ConflictException(`Cannot request changes on a version whose status is "${version.status}".`);
    }
    const contributors = await this.shared.contributorIds(versionId);
    assertIndependentReviewer(actorUserId, contributors);

    return this.admin.$transaction(async (tx) => {
      const updated = await this.transitionOrThrow(tx, versionId, [...IN_REVIEW_OR_VERIFIED], {
        status: 'changes_requested',
        verifiedAt: null,
        verifiedByUserId: null,
      });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'request_changes', reason },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.request_changes',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, reason },
      });
      return updated;
    });
  }

  async reject(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    if (!reason) throw new BadRequestException('A reason is required to reject a version.');
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'in_review') {
      throw new ConflictException(`Cannot reject a version whose status is "${version.status}".`);
    }
    const contributors = await this.shared.contributorIds(versionId);
    assertIndependentReviewer(actorUserId, contributors);

    return this.admin.$transaction(async (tx) => {
      const updated = await this.transitionOrThrow(tx, versionId, ['in_review'], { status: 'rejected' });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'reject', reason },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.reject',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, reason },
      });
      return updated;
    });
  }

  async publish(actorUserId: string, templateId: string, versionId: string) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'verified') {
      throw new ConflictException(`Cannot publish a version whose status is "${version.status}".`);
    }
    const contributors = await this.shared.contributorIds(versionId);
    assertMayPublishOfficialTemplate({
      actorUserId,
      preparedByUserIds: contributors,
      verifiedByUserId: version.verifiedByUserId,
    });

    const blockers = await this.blockers(templateId, versionId);
    if (blockers.length > 0) {
      throw new ConflictException({ message: 'This version cannot be published yet.', blockers });
    }
    if (template.certificationExamId) {
      const exam = await this.admin.certificationExam.findFirst({
        where: { id: template.certificationExamId },
      });
      if (exam && exam.status !== 'active') {
        throw new ConflictException('The certification exam is not active.');
      }
    }
    if (template.authorityId) {
      const authority = await this.admin.certificationAuthority.findFirst({
        where: { id: template.authorityId },
      });
      if (authority && authority.status !== 'active') {
        throw new ConflictException('The certification authority is not active.');
      }
    }

    return this.admin.$transaction(async (tx) => {
      const now = new Date();
      const currentlyPublished = await tx.certificationTemplateVersion.findFirst({
        where: { templateId, status: 'published' },
      });
      if (currentlyPublished) {
        await tx.certificationTemplateVersion.update({
          where: { id: currentlyPublished.id },
          data: { status: 'superseded', effectiveTo: now },
        });
      }
      const updated = await this.transitionOrThrow(tx, versionId, ['verified'], {
        status: 'published',
        publishedAt: now,
        publishedByUserId: actorUserId,
        effectiveFrom: now,
        supersedesVersionId: currentlyPublished?.id ?? null,
      });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'publish' },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.publish',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, supersedesVersionId: currentlyPublished?.id ?? null },
      });
      return updated;
    });
  }

  async suspend(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    if (!reason) throw new BadRequestException('A reason is required to suspend a published version.');
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'published') {
      throw new ConflictException(`Cannot suspend a version whose status is "${version.status}".`);
    }

    return this.admin.$transaction(async (tx) => {
      const updated = await this.transitionOrThrow(tx, versionId, ['published'], { status: 'suspended' });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'suspend', reason },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.suspend',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, reason },
      });
      return updated;
    });
  }

  async reinstate(actorUserId: string, templateId: string, versionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'suspended') {
      throw new ConflictException(`Cannot reinstate a version whose status is "${version.status}".`);
    }

    return this.admin.$transaction(async (tx) => {
      const updated = await this.transitionOrThrow(tx, versionId, ['suspended'], { status: 'published' });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'reinstate' },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.reinstate',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId },
      });
      return updated;
    });
  }

  async retire(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    const retirable = ['published', 'superseded', 'suspended'] as const;
    if (!(retirable as readonly string[]).includes(version.status)) {
      throw new ConflictException(`Cannot retire a version whose status is "${version.status}".`);
    }

    return this.admin.$transaction(async (tx) => {
      const updated = await this.transitionOrThrow(tx, versionId, retirable, {
        status: 'retired',
        effectiveTo: version.effectiveTo ?? new Date(),
      });
      await tx.templateReview.create({
        data: { templateVersionId: versionId, actorUserId, decision: 'retire', reason },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.retire',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, reason },
      });
      return updated;
    });
  }

  private async fieldReviewBlockers(
    fieldRecords: { id: string; fieldPath: string; state: string; verification: string }[],
  ): Promise<string[]> {
    if (fieldRecords.length === 0) return [];
    const ids = fieldRecords.map((f) => f.id);
    const evidence = await this.admin.templateFieldEvidence.findMany({
      where: { fieldRecordId: { in: ids } },
    });
    return this.validation.reviewBlockers(
      fieldRecords.map((f) => ({
        ...f,
        hasAcceptedEvidence: evidence.some(
          (e) => e.fieldRecordId === f.id && e.decision !== 'rejected',
        ),
      })),
    );
  }

  private async transitionOrThrow(
    tx: Prisma.TransactionClient,
    versionId: string,
    fromStatuses: readonly TemplateVersionStatus[],
    data: Record<string, unknown>,
  ): Promise<CertificationTemplateVersion> {
    const result = await tx.certificationTemplateVersion.updateMany({
      where: { id: versionId, status: { in: [...fromStatuses] } },
      data,
    });
    if (result.count !== 1) {
      throw new ConflictException('This version changed since you last read it. Reload and try again.');
    }
    return tx.certificationTemplateVersion.findFirst({ where: { id: versionId } }) as Promise<CertificationTemplateVersion>;
  }
}
