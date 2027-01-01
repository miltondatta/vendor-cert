import { Injectable } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TemplateAssignmentService } from './template-assignment.service';

const TABS = ['assigned', 'pending', 'under_review', 'verified', 'rejected', 'returned'] as const;
export type ReviewerDashboardTab = (typeof TABS)[number];

/**
 * Milestone 01 §6 — the Template Reviewer's own dashboard: "My Assigned
 * Templates", "Pending Verification", "Under Review", "Verified",
 * "Rejected" and "Returned for Correction". Filtered at the database query
 * level from the caller's own id only (never a client-supplied user id),
 * per the brief's explicit instruction not to retrieve everything and hide
 * the rest in the frontend.
 *
 * The underlying state machine (`TemplateVersionStatus`) has a single
 * `in_review` status — there is no separate "started, not yet decided"
 * state to distinguish "Pending Verification" from "Under Review" with.
 * Both tabs therefore show the same assigned-and-in-review set; splitting
 * them further would mean inventing a status the workflow service does not
 * have and the brief does not ask for. "Verified"/"Rejected"/"Returned for
 * Correction" use this reviewer's own recorded decisions
 * (`verifiedByUserId`/`TemplateReview.actorUserId`), not current
 * assignment, so a version still shows under the reviewer's own history
 * even if the template was later reassigned to someone else.
 *
 * "My Assigned Templates" itself excludes a still-drafting version: being
 * assigned to a template does not surface it before the author actually
 * submits it, since there is nothing yet to review.
 */
@Injectable()
export class TemplateReviewerDashboardService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly assignments: TemplateAssignmentService,
  ) {}

  async myAssignments(userId: string, requestedTab?: string) {
    const tab: ReviewerDashboardTab = TABS.includes(requestedTab as ReviewerDashboardTab)
      ? (requestedTab as ReviewerDashboardTab)
      : 'assigned';
    const templateIds = await this.assignments.myAssignedTemplateIds(userId);

    const [assignedVersions, pendingVersions, verified, rejected, returned] = await Promise.all([
      // Assignment alone is not enough to show up here: a version the author
      // is still drafting has nothing yet for the reviewer to do, so it stays
      // out of "My Assigned Templates" until it is actually submitted.
      templateIds.length
        ? this.admin.certificationTemplateVersion.findMany({
            where: { templateId: { in: templateIds }, status: { not: 'draft' } },
          })
        : Promise.resolve([]),
      templateIds.length
        ? this.admin.certificationTemplateVersion.findMany({
            where: { templateId: { in: templateIds }, status: 'in_review' },
          })
        : Promise.resolve([]),
      this.admin.certificationTemplateVersion.findMany({
        where: { verifiedByUserId: userId, status: { in: ['verified', 'published', 'superseded'] } },
      }),
      this.rejectedByMe(userId),
      this.returnedByMe(userId),
    ]);

    const counts = {
      assigned: assignedVersions.length,
      pending: pendingVersions.length,
      under_review: pendingVersions.length,
      verified: verified.length,
      rejected: rejected.length,
      returned: returned.length,
    };

    const versions =
      tab === 'assigned'
        ? assignedVersions
        : tab === 'pending' || tab === 'under_review'
          ? pendingVersions
          : tab === 'verified'
            ? verified
            : tab === 'rejected'
              ? rejected
              : returned;

    return { tab, counts, templates: await this.withTemplateSummary(versions) };
  }

  private async rejectedByMe(userId: string) {
    const reviews = await this.admin.templateReview.findMany({
      where: { decision: 'reject', actorUserId: userId },
    });
    const versionIds = [...new Set(reviews.map((review) => review.templateVersionId))];
    if (versionIds.length === 0) return [];
    return this.admin.certificationTemplateVersion.findMany({
      where: { id: { in: versionIds }, status: 'rejected' },
    });
  }

  private async returnedByMe(userId: string) {
    const reviews = await this.admin.templateReview.findMany({
      where: { decision: 'request_changes', actorUserId: userId },
      orderBy: { createdAt: 'desc' },
    });
    const versionIds = [...new Set(reviews.map((review) => review.templateVersionId))];
    if (versionIds.length === 0) return [];
    // Only while the version is still exactly where that return left it — a resubmission
    // (back to in_review) or a publisher's own return supersedes this reviewer's action.
    return this.admin.certificationTemplateVersion.findMany({
      where: { id: { in: versionIds }, status: 'changes_requested' },
    });
  }

  private async withTemplateSummary<
    T extends { id: string; templateId: string; versionNumber: number; status: string; submittedAt: Date | null },
  >(versions: T[]) {
    if (versions.length === 0) return [];
    const templates = await this.admin.certificationTemplate.findMany({
      where: { id: { in: [...new Set(versions.map((v) => v.templateId))] } },
    });
    const templateOf = new Map(templates.map((t) => [t.id, t]));
    return versions.map((version) => ({
      version,
      template: templateOf.get(version.templateId) ?? null,
    }));
  }
}
