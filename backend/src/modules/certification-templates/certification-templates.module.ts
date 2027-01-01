import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlatformGovernanceModule } from '../platform-governance/platform-governance.module';
import { StorageModule } from '../storage/storage.module';
import { AcademyCertificationTemplatesController } from './academy-certification-templates.controller';
import { AcademyChangeReportsController } from './academy-change-reports.controller';
import { AcademyChangeReportsService } from './academy-change-reports.service';
import { AcademyTemplatesController } from './academy-templates.controller';
import { AcademyTemplatesService } from './academy-templates.service';
import { OfficialTemplatesService } from './official-templates.service';
import { PlatformCertificationTemplatesController } from './platform-certification-templates.controller';
import { PlatformChangeReportsController } from './platform-change-reports.controller';
import { PlatformChangeReportsService } from './platform-change-reports.service';
import { PlatformSourceMonitoringController } from './platform-source-monitoring.controller';
import { PlatformTemplateAssignmentsController } from './platform-template-assignments.controller';
import { PlatformTemplateReviewsController } from './platform-template-reviews.controller';
import { SourceMonitoringDashboardService } from './source-monitoring-dashboard.service';
import { SourceMonitoringService } from './source-monitoring.service';
import { SourceReviewTasksService } from './source-review-tasks.service';
import { TemplateAssignmentService } from './template-assignment.service';
import { TemplateCatalogueService } from './template-catalogue.service';
import { TemplateNoticesModule } from './template-notices.module';
import { TemplateReviewerDashboardService } from './template-reviewer-dashboard.service';
import { TemplateReviewMonitoringService } from './template-review-monitoring.service';
import { TemplateSharedQueries } from './template-shared-queries.service';
import { TemplateSourceEvidenceService } from './template-source-evidence.service';
import { TemplateUpdatesService } from './template-updates.service';
import { TemplateValidationService } from './template-validation.service';
import { TemplateWorkflowService } from './template-workflow.service';

/**
 * Task 2.1 — the Official Certification Template Library module. Does not
 * import `ExaminationsModule` or `AiModule` (API design doc §1's module
 * dependency diagram draws no `certification-templates -> examinations`
 * or `-> ai` edge until a later phase); only `StorageModule` for
 * source-document uploads and `PlatformGovernanceModule` for the source
 * policies that apply to them.
 * `PrismaModule`/`AuditModule` are `@Global()` — no explicit import needed
 * (same note `platform-governance.module.ts`/`examinations.module.ts` carry).
 */
@Module({
  imports: [StorageModule, PlatformGovernanceModule, TemplateNoticesModule, NotificationsModule],
  controllers: [
    // Before `PlatformCertificationTemplatesController`/`AcademyCertificationTemplatesController`:
    // each one's bare `GET :id` would otherwise swallow the change-reports routes first.
    PlatformChangeReportsController,
    PlatformTemplateReviewsController,
    PlatformTemplateAssignmentsController,
    PlatformSourceMonitoringController,
    PlatformCertificationTemplatesController,
    AcademyChangeReportsController,
    AcademyCertificationTemplatesController,
    AcademyTemplatesController,
  ],
  providers: [
    OfficialTemplatesService,
    TemplateWorkflowService,
    TemplateValidationService,
    TemplateSourceEvidenceService,
    TemplateCatalogueService,
    TemplateSharedQueries,
    AcademyTemplatesService,
    TemplateUpdatesService,
    TemplateReviewMonitoringService,
    AcademyChangeReportsService,
    PlatformChangeReportsService,
    SourceMonitoringService,
    SourceMonitoringDashboardService,
    SourceReviewTasksService,
    TemplateAssignmentService,
    TemplateReviewerDashboardService,
  ],
  // `examinations` reads what it can be made from, and saves an examination as a template.
  exports: [TemplateCatalogueService, AcademyTemplatesService],
})
export class CertificationTemplatesModule {}
