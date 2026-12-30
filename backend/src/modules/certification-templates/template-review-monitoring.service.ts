import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CertificationTemplateVersion, TemplateVersionStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { TemplateReviewConfig } from '../../common/config/configuration';
import type { ReviewDashboardQueryDto, ReviewStatus } from './dto/review-dashboard-query.dto';

const REVIEWED_FAMILY: TemplateVersionStatus[] = ['published', 'suspended'];

/** Where one template's current version stands against its review date. Never mutually exclusive with `underReview`/`recentlyReviewed`. */
export function reviewStatusOf(
  version: Pick<CertificationTemplateVersion, 'nextReviewOn'>,
  now: Date,
  upcomingDays: number,
): Exclude<ReviewStatus, 'under_review' | 'recently_reviewed'> {
  if (!version.nextReviewOn) return 'missing_date';
  const due = version.nextReviewOn;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  if (dueDay < today) return 'overdue';
  if (dueDay.getTime() === today.getTime()) return 'due_today';
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + upcomingDays);
  if (dueDay <= horizon) return 'approaching';
  return 'on_track';
}

/**
 * Phase 5A §7 — the Platform Admin monitoring overview. Reads only; every
 * count and row comes from `certification_template_versions` and
 * `template_reviews`, which the review-date and human-review endpoints
 * already write. No new table.
 */
@Injectable()
export class TemplateReviewMonitoringService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly config: ConfigService,
  ) {}

  async dashboard(query: ReviewDashboardQueryDto) {
    const { upcomingDays, recentDays } = this.config.get<TemplateReviewConfig>('templateReview')!;
    const now = new Date();
    const recentSince = new Date(now.getTime() - recentDays * 24 * 60 * 60 * 1000);

    const templates = await this.admin.certificationTemplate.findMany({
      where: {
        kind: 'official',
        status: query.templateStatus ?? 'active',
        authorityId: query.authorityId,
        certificationId: query.certificationId,
      },
    });
    const versions = await this.admin.certificationTemplateVersion.findMany({
      where: { templateId: { in: templates.map((t) => t.id) }, academyId: null },
    });

    const rows = templates.flatMap((template) => {
      const own = versions.filter((v) => v.templateId === template.id);
      const current = own.find((v) => REVIEWED_FAMILY.includes(v.status));
      if (!current) return [];
      const underReview = own.some((v) => v.status === 'in_review' || v.status === 'verified');
      const recentlyReviewed = !!current.lastVerifiedOn && current.lastVerifiedOn >= recentSince;
      const dateStatus = reviewStatusOf(current, now, upcomingDays);
      return [
        {
          templateId: template.id,
          code: template.code,
          title: template.title,
          versionId: current.id,
          versionNumber: current.versionNumber,
          versionStatus: current.status,
          nextReviewOn: current.nextReviewOn,
          lastVerifiedOn: current.lastVerifiedOn,
          reviewStatus: dateStatus,
          underReview,
          recentlyReviewed,
        },
      ];
    });

    const matchesDue = (r: (typeof rows)[number]) =>
      (!query.dueFrom || (r.nextReviewOn && r.nextReviewOn >= new Date(query.dueFrom))) &&
      (!query.dueTo || (r.nextReviewOn && r.nextReviewOn <= new Date(query.dueTo)));
    const matchesStatus = (r: (typeof rows)[number]) => {
      if (!query.reviewStatus) return true;
      if (query.reviewStatus === 'under_review') return r.underReview;
      if (query.reviewStatus === 'recently_reviewed') return r.recentlyReviewed;
      return r.reviewStatus === query.reviewStatus;
    };
    const filtered = rows.filter((r) => matchesDue(r) && matchesStatus(r));

    const summary = {
      totalPublished: rows.length,
      approaching: rows.filter((r) => r.reviewStatus === 'approaching').length,
      dueToday: rows.filter((r) => r.reviewStatus === 'due_today').length,
      overdue: rows.filter((r) => r.reviewStatus === 'overdue').length,
      missingDate: rows.filter((r) => r.reviewStatus === 'missing_date').length,
      underReview: rows.filter((r) => r.underReview).length,
      recentlyReviewed: rows.filter((r) => r.recentlyReviewed).length,
    };

    const { skip, take } = paginationArgs(query);
    const page = filtered.slice(skip, skip + take);
    return { summary, ...paginate(page, filtered.length, query) };
  }
}
