import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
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
import { AuthoritySourcePoliciesService } from '../platform-governance/authority-source-policies.service';
import type { CompleteReviewDto } from './dto/complete-review.dto';
import type { FieldDecisionDto } from './dto/field-decision.dto';
import { TemplateAssignmentService } from './template-assignment.service';
import {
  type Db,
  type LockedVersion,
  TemplateSharedQueries,
} from './template-shared-queries.service';
import {
  NOTICE_TRANSACTION,
  type TemplateNotice,
  TemplateNotifier,
} from './template-notifier.service';
import { TemplateValidationService } from './template-validation.service';

const REVIEWER_CONFLICT =
  'You worked on this version, so another template reviewer must decide on it.';

/** §5/§8 — a review date can be set or recorded while Academies can still see the version. */
const REVIEWABLE: readonly TemplateVersionStatus[] = ['published', 'suspended'];

/** Only §5/§8 (`schedule_review`/`review_confirmed`) ever set these. */
interface ReviewFields {
  changeRequired?: boolean;
  nextReviewOn?: Date;
}

interface Transition {
  /** Audit action, and the decision recorded in `template_reviews` where the step is one. */
  name: string;
  decision?: TemplateReviewDecision;
  from: readonly TemplateVersionStatus[];
  reason?: string;
  reasonRequired?: string;
  reviewFields?: ReviewFields;
  /** What the Academies that use the template are told. */
  notice?: Exclude<TemplateNotice, 'unavailable'>;
  /** Runs under the lock. Returns the columns to write. */
  apply: (
    tx: Prisma.TransactionClient,
    locked: LockedVersion,
  ) => Promise<Prisma.CertificationTemplateVersionUncheckedUpdateManyInput>;
}

/**
 * Task 2.7/2.8 — the only place that decides a version's status (editing a
 * returned version reopens it as a draft, see `lockForEditing`). Each step
 * runs in one transaction that locks the template, checks state and identity
 * again, records the decision, then moves the status with its expected
 * starting status in the condition: two attempts at once cannot both succeed.
 * Refused attempts are audited. The migration's triggers check the same
 * order, decisions and identities for every connection.
 */
@Injectable()
export class TemplateWorkflowService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
    private readonly validation: TemplateValidationService,
    private readonly policies: AuthoritySourcePoliciesService,
    private readonly notifier: TemplateNotifier,
    private readonly assignments: TemplateAssignmentService,
  ) {}

  /** What prevents this version's next step, and who may take it. */
  async readiness(actorUserId: string, templateId: string, versionId: string) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    return {
      blockers: await this.blockers(this.admin, { template, version }),
      governance: await this.governance(actorUserId, version),
    };
  }

  submit(actorUserId: string, templateId: string, versionId: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'submit',
      from: ['draft'],
      apply: async (tx, locked) => {
        await this.assertNoBlockers(tx, locked, 'This version is not ready to submit.');
        // Whoever submits stands behind the content, so they count as an author.
        await this.shared.addContributor(tx, versionId, actorUserId, 'submitter');
        // Values may have changed since an earlier review: every field is decided anew.
        const fields = await tx.templateFieldRecord.findMany({
          where: { templateVersionId: versionId },
        });
        await tx.templateFieldRecord.updateMany({
          where: { templateVersionId: versionId },
          data: { verification: 'unverified', verifiedByUserId: null, verifiedAt: null },
        });
        await tx.templateFieldEvidence.updateMany({
          where: { fieldRecordId: { in: fields.map((f) => f.id) } },
          data: { decision: null, reviewerUserId: null },
        });
        return { status: 'in_review', submittedAt: new Date() };
      },
    });
  }

  async fieldDecision(
    actorUserId: string,
    templateId: string,
    versionId: string,
    dto: FieldDecisionDto,
  ) {
    const entry = {
      actorUserId,
      action: 'certification_template_field.decide',
      targetType: 'certification_template_version',
      targetId: versionId,
      metadata: { templateId, fieldPath: dto.fieldPath, verification: dto.verification },
    };
    return this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        const { version } = await this.shared.lockVersion(tx, templateId, versionId);
        if (version.status !== 'in_review') {
          throw new ConflictException('Fields can only be decided while a version is in review.');
        }
        await this.assignments.assertMayActOnAssignedTemplate(actorUserId, templateId, tx);
        assertIndependentReviewer(
          actorUserId,
          await this.shared.contributorIds(versionId, tx),
          REVIEWER_CONFLICT,
        );
        if (dto.verification !== 'verified' && !dto.note?.trim()) {
          throw new BadRequestException('Say what is wrong with this field.');
        }
        const field = await tx.templateFieldRecord.findFirst({
          where: { templateVersionId: versionId, fieldPath: dto.fieldPath },
        });
        if (!field) {
          throw new BadRequestException(`No field "${dto.fieldPath}" exists on this version.`);
        }
        const updated = await tx.templateFieldRecord.update({
          where: { id: field.id },
          data: {
            verification: dto.verification,
            note: dto.note ?? field.note,
            verifiedByUserId: actorUserId,
            verifiedAt: new Date(),
          },
        });
        await tx.templateFieldEvidence.updateMany({
          where: { fieldRecordId: field.id },
          data: {
            decision: dto.verification === 'verified' ? 'accepted' : 'rejected',
            reviewerUserId: actorUserId,
          },
        });
        await this.audit.recordIn(tx, entry);
        return updated;
      }),
    );
  }

  verify(actorUserId: string, templateId: string, versionId: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'verify',
      decision: 'verify',
      from: ['in_review'],
      apply: async (tx, locked) => {
        await this.assignments.assertMayActOnAssignedTemplate(actorUserId, templateId, tx);
        await this.assertReviewer(tx, actorUserId, versionId);
        await this.assertNoBlockers(tx, locked, 'This version cannot be verified yet.');
        const now = new Date();
        return {
          status: 'verified',
          verifiedAt: now,
          verifiedByUserId: actorUserId,
          lastVerifiedOn: now,
        };
      },
    });
  }

  /** The reviewer sends a version back while it is in review. */
  requestChanges(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    return this.sendBack(actorUserId, templateId, versionId, 'in_review', reason);
  }

  /** The publisher sends a verified version back. Its verification no longer counts. */
  returnVerified(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    return this.sendBack(actorUserId, templateId, versionId, 'verified', reason);
  }

  private sendBack(
    actorUserId: string,
    templateId: string,
    versionId: string,
    from: TemplateVersionStatus,
    reason?: string,
  ) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'request_changes',
      decision: 'request_changes',
      from: [from],
      reason,
      reasonRequired: 'A reason is required to request changes.',
      apply: async (tx) => {
        // Only the reviewer-driven path (in_review -> changes_requested) is assignment-gated;
        // the publisher's own `returnVerified` (verified -> changes_requested) is not — brief §4/§7
        // restrict only the verify-side actions, publishing stays identity-gated as today.
        if (from === 'in_review') {
          await this.assignments.assertMayActOnAssignedTemplate(actorUserId, templateId, tx);
        }
        await this.assertReviewer(tx, actorUserId, versionId);
        return { status: 'changes_requested', verifiedAt: null, verifiedByUserId: null };
      },
    });
  }

  reject(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'reject',
      decision: 'reject',
      from: ['in_review'],
      reason,
      reasonRequired: 'A reason is required to reject a version.',
      apply: async (tx) => {
        await this.assignments.assertMayActOnAssignedTemplate(actorUserId, templateId, tx);
        await this.assertReviewer(tx, actorUserId, versionId);
        return { status: 'rejected' };
      },
    });
  }

  publish(actorUserId: string, templateId: string, versionId: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'publish',
      decision: 'publish',
      notice: 'new_version',
      from: ['verified'],
      apply: async (tx, locked) => {
        await this.assertPublisher(tx, actorUserId, locked.version);
        await this.assertNoBlockers(tx, locked, 'This version cannot be published yet.');

        const now = new Date();
        const current = await tx.certificationTemplateVersion.findFirst({
          where: { templateId, status: 'published' },
        });
        if (current) {
          await tx.certificationTemplateVersion.update({
            where: { id: current.id },
            data: { status: 'superseded', effectiveTo: now },
          });
        }
        return {
          status: 'published',
          publishedAt: now,
          publishedByUserId: actorUserId,
          effectiveFrom: now,
          supersedesVersionId: current?.id ?? null,
          ...(await this.releasedView(tx, versionId)),
        };
      },
    });
  }

  suspend(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'suspend',
      decision: 'suspend',
      notice: 'suspended',
      from: ['published'],
      reason,
      reasonRequired: 'A reason is required to suspend a published version.',
      apply: async () => ({ status: 'suspended' }),
    });
  }

  /** Puts a suspended version back in front of Academies, so it takes the same independence as publishing. */
  reinstate(actorUserId: string, templateId: string, versionId: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'reinstate',
      decision: 'reinstate',
      from: ['suspended'],
      apply: async (tx, locked) => {
        await this.assertPublisher(tx, actorUserId, locked.version);
        if ((await this.suspendedBy(versionId, tx)) === actorUserId) {
          throw new ForbiddenException(
            'You suspended this version, so another publisher must reinstate it.',
          );
        }
        const blockers = await this.catalogueBlockers(tx, locked);
        if (blockers.length > 0) throw refusal('This version cannot be reinstated.', blockers);
        const current = await tx.certificationTemplateVersion.findFirst({
          where: { templateId, status: 'published' },
        });
        if (current) {
          throw new ConflictException(
            `Version ${current.versionNumber} is published. Only one version can be published at a time.`,
          );
        }
        return { status: 'published' };
      },
    });
  }

  retire(actorUserId: string, templateId: string, versionId: string, reason?: string) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'retire',
      decision: 'retire',
      notice: 'retired',
      from: ['published', 'superseded', 'suspended'],
      reason,
      reasonRequired: 'A reason is required to retire a version.',
      apply: async (_tx, { version }) => ({
        status: 'retired',
        effectiveTo: version.effectiveTo ?? new Date(),
      }),
    });
  }

  /** §5 — sets or reschedules a published version's next review date, without completing a review. */
  scheduleReview(actorUserId: string, templateId: string, versionId: string, nextReviewOn: Date) {
    return this.step(actorUserId, templateId, versionId, {
      name: 'schedule_review',
      decision: 'schedule_review',
      from: REVIEWABLE,
      reviewFields: { nextReviewOn },
      apply: async () => ({ nextReviewOn }),
    });
  }

  /**
   * §8 — a human review of a published version: confirms it is still
   * accurate, or finds that a change is needed. Never republishes or
   * otherwise touches the version's content; when a change is needed, the
   * reviewer starts an ordinary new draft afterward (`createVersion`), a
   * separate call this method does not make on its own.
   */
  completeReview(actorUserId: string, templateId: string, versionId: string, dto: CompleteReviewDto) {
    const nextReviewOn = new Date(dto.nextReviewOn);
    return this.step(actorUserId, templateId, versionId, {
      name: 'review_confirmed',
      decision: 'review_confirmed',
      from: REVIEWABLE,
      reason: dto.notes,
      reviewFields: { changeRequired: dto.changeRequired, nextReviewOn },
      // Only a review that found nothing to change re-affirms accuracy; one that
      // found a change leaves lastVerifiedOn as the last date it was actually accurate.
      apply: async () => ({ nextReviewOn, ...(dto.changeRequired ? {} : { lastVerifiedOn: new Date() }) }),
    });
  }

  private async step(
    actorUserId: string,
    templateId: string,
    versionId: string,
    transition: Transition,
  ): Promise<CertificationTemplateVersion> {
    const { name, decision, from } = transition;
    const reason = transition.reason?.trim() || undefined;
    const entry = {
      actorUserId,
      action: `certification_template_version.${name}`,
      targetType: 'certification_template_version',
      targetId: versionId,
      metadata: { templateId, ...(reason && { reason }) },
    };
    return this.audit.recordingRefusal(entry, async () => {
      if (transition.reasonRequired && !reason) {
        throw new BadRequestException(transition.reasonRequired);
      }
      const { changed, events } = await this.admin.$transaction(async (tx) => {
        const locked = await this.shared.lockVersion(tx, templateId, versionId);
        const { version } = locked;
        if (locked.template.status === 'archived') {
          throw new ConflictException('This template is archived. Restore it first.');
        }
        if (!from.includes(version.status)) {
          throw new ConflictException(
            `This is not possible while the version’s status is "${version.status}".`,
          );
        }
        const data = await transition.apply(tx, locked);
        // Before the status: the database accepts a new status only with its decision on record.
        if (decision) {
          await tx.templateReview.create({
            data: {
              templateVersionId: versionId,
              actorUserId,
              decision,
              reason,
              ...transition.reviewFields,
            },
          });
        }
        const moved = await tx.certificationTemplateVersion.updateMany({
          where: { id: versionId, status: version.status },
          data,
        });
        if (moved.count !== 1) {
          throw new ConflictException(
            'This version changed since you last read it. Reload and try again.',
          );
        }
        await this.audit.recordIn(tx, {
          ...entry,
          metadata: { ...entry.metadata, from: version.status, to: data.status },
        });
        const events = transition.notice
          ? await this.notifier.versionChanged(tx, transition.notice, templateId, versionId)
          : [];
        return { changed: await this.shared.getVersionOrThrow(templateId, versionId, tx), events };
      }, NOTICE_TRANSACTION);
      await this.notifier.deliver(events);
      return changed;
    });
  }

  private async assertReviewer(tx: Db, actorUserId: string, versionId: string): Promise<void> {
    assertIndependentReviewer(
      actorUserId,
      await this.shared.contributorIds(versionId, tx),
      REVIEWER_CONFLICT,
    );
  }

  private async assertPublisher(
    db: Db,
    actorUserId: string,
    version: CertificationTemplateVersion,
  ): Promise<void> {
    assertMayPublishOfficialTemplate({
      actorUserId,
      preparedByUserIds: await this.shared.contributorIds(version.id, db),
      verifiedByUserId: version.verifiedByUserId,
    });
    if ((await this.shared.verifierIds(version, db)).has(actorUserId)) {
      throw new ForbiddenException(
        'You took part in verifying this version. Another publisher must do this.',
      );
    }
  }

  private async suspendedBy(versionId: string, db: Db): Promise<string | undefined> {
    const rows = await db.templateReview.findMany({
      where: { templateVersionId: versionId, decision: 'suspend' },
      orderBy: { createdAt: 'asc' },
    });
    return rows.at(-1)?.actorUserId;
  }

  private async assertNoBlockers(db: Db, locked: LockedVersion, message: string): Promise<void> {
    const blockers = await this.blockers(db, locked);
    if (blockers.length > 0) throw refusal(message, blockers);
  }

  private async blockers(db: Db, { template, version }: LockedVersion): Promise<string[]> {
    const editing = version.status === 'draft' || version.status === 'changes_requested';
    if (!editing && version.status !== 'in_review' && version.status !== 'verified') return [];
    const [{ domains, sections }, records, policy] = await Promise.all([
      this.shared.structure(version.id, db),
      this.shared.fields(version.id, db),
      this.policies.effectivePolicy(template.authorityId),
    ]);
    const fields = records.map((f) => ({
      ...f,
      evidence: f.evidence.map((e) => ({
        sourceType: e.document?.sourceType,
        decision: e.decision ?? null,
      })),
    }));
    return [
      ...this.validation.structuralBlockers(version, domains, sections),
      ...this.validation.declarationBlockers(
        version,
        domains,
        sections,
        fields,
        policy.aiExtractionMode !== 'not_allowed',
      ),
      ...(editing ? [] : this.validation.reviewBlockers(fields)),
      ...(version.status === 'verified'
        ? await this.catalogueBlockers(db, { template, version })
        : []),
    ];
  }

  private async catalogueBlockers(db: Db, { template }: LockedVersion): Promise<string[]> {
    const [exam, authority] = await Promise.all([
      template.certificationExamId
        ? db.certificationExam.findFirst({ where: { id: template.certificationExamId } })
        : null,
      template.authorityId
        ? db.certificationAuthority.findFirst({ where: { id: template.authorityId } })
        : null,
    ]);
    return [
      ...(exam?.status === 'active' ? [] : ['The certification exam is not active.']),
      ...(!template.authorityId || authority?.status === 'active'
        ? []
        : ['The certification authority is not active.']),
    ];
  }

  /**
   * Whether three different people are available. Counts accounts with a
   * recorded role that allows the step and that took no conflicting part; the
   * actor's own permission is still checked on the request itself.
   */
  private async governance(actorUserId: string, version: CertificationTemplateVersion) {
    const [authors, verifiers, canVerify, canPublish] = await Promise.all([
      this.shared.contributorIds(version.id),
      this.shared.verifierIds(version),
      this.shared.holdersOf('certification.template.verify'),
      this.shared.holdersOf('certification.template.publish'),
    ]);
    const eligibleReviewers = canVerify.filter((id) => !authors.has(id)).length;
    const publishers = canPublish.filter((id) => !authors.has(id) && !verifiers.has(id));

    const messages: string[] = [];
    if (['draft', 'changes_requested', 'in_review'].includes(version.status)) {
      if (eligibleReviewers === 0) {
        messages.push(
          'No independent template reviewer is available. A Super Admin must give the Template Reviewer role to someone who did not work on this version.',
        );
      }
      const pairs = canVerify.some((v) => !authors.has(v) && publishers.some((p) => p !== v));
      if (eligibleReviewers > 0 && !pairs) {
        messages.push(
          'Publication will stay blocked: it needs a third person with the Template Publisher role, other than the author and the verifier.',
        );
      }
    } else if (version.status === 'verified' && publishers.length === 0) {
      messages.push(
        'Publication is blocked: no publisher is available who neither worked on nor verified this version. A Super Admin must give the Template Publisher role to a third person.',
      );
    }

    return {
      eligibleReviewers,
      eligiblePublishers: publishers.length,
      messages,
      youMayReview: !authors.has(actorUserId),
      youMayPublish: !authors.has(actorUserId) && !verifiers.has(actorUserId),
    };
  }

  /** The sources and field states Academies may see, frozen at publication. No quotations and no staff. */
  private async releasedView(tx: Db, versionId: string) {
    const fields = await this.shared.fields(versionId, tx);
    const documents = new Map(
      fields.flatMap((f) => f.evidence).map((e) => [e.sourceDocumentId, e.document]),
    );
    const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null;
    return {
      frozenSources: [...documents.values()].flatMap((d) =>
        d
          ? [
              {
                title: d.title ?? d.fileName,
                publisher: d.publisher ?? null,
                webAddress: d.webAddress ?? null,
                revisionLabel: d.revisionLabel ?? null,
                publishedOn: day(d.publishedOn),
                retrievedOn: day(d.retrievedAt),
                sourceType: d.sourceType,
              },
            ]
          : [],
      ),
      frozenFields: Object.fromEntries(
        fields.map((f) => [
          f.fieldPath,
          {
            state: f.state,
            origin: f.origin,
            verification: f.verification,
            verifiedOn: day(f.verifiedAt),
          },
        ]),
      ),
    };
  }
}

/** The reasons go into the message too, so the audit entry and a simple client both have them. */
const refusal = (message: string, blockers: string[]): HttpException =>
  new ConflictException({ message: `${message} ${blockers.join(' ')}`, blockers });
