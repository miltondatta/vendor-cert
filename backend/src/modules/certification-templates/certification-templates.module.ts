import { Module } from '@nestjs/common';
import { PlatformGovernanceModule } from '../platform-governance/platform-governance.module';
import { StorageModule } from '../storage/storage.module';
import { AcademyCertificationTemplatesController } from './academy-certification-templates.controller';
import { AcademyTemplatesController } from './academy-templates.controller';
import { AcademyTemplatesService } from './academy-templates.service';
import { OfficialTemplatesService } from './official-templates.service';
import { PlatformCertificationTemplatesController } from './platform-certification-templates.controller';
import { TemplateCatalogueService } from './template-catalogue.service';
import { TemplateNoticesModule } from './template-notices.module';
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
  imports: [StorageModule, PlatformGovernanceModule, TemplateNoticesModule],
  controllers: [
    PlatformCertificationTemplatesController,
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
  ],
  // `examinations` reads what it can be made from, and saves an examination as a template.
  exports: [TemplateCatalogueService, AcademyTemplatesService],
})
export class CertificationTemplatesModule {}
