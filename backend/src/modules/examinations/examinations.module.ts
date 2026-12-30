import { Module } from '@nestjs/common';
import { CertificationTemplatesModule } from '../certification-templates/certification-templates.module';
import { ExaminationAllocationsController } from './examination-allocations.controller';
import { ExaminationAllocationsService } from './examination-allocations.service';
import { ExaminationBlueprintsController } from './examination-blueprints.controller';
import { ExaminationBlueprintsService } from './examination-blueprints.service';
import { ExaminationSectionsController } from './examination-sections.controller';
import { ExaminationSectionsService } from './examination-sections.service';
import { ExaminationTemplatesController } from './examination-templates.controller';
import { ExaminationTemplatesService } from './examination-templates.service';
import { ExaminationsController } from './examinations.controller';
import { ExaminationsService } from './examinations.service';

/**
 * Milestone 08 — Examination Management and Examination Blueprint. Fills
 * in this Milestone 02 structural placeholder (unchanged path/name, same
 * precedent as Milestone 07's `QuestionsModule`). `TenantContextService`/
 * `AuditService` come from the already-`@Global()` `PrismaModule`/
 * `AuditModule`. No platform-owned Examination surface exists this
 * milestone (`MILESTONE_08_REPORT.md §1`), so there is only one controller
 * per resource, unlike Milestone 06/07's dual Academy/platform split.
 */
@Module({
  // One direction only: certification-templates never imports examinations.
  imports: [CertificationTemplatesModule],
  controllers: [
    ExaminationsController,
    ExaminationBlueprintsController,
    ExaminationSectionsController,
    ExaminationAllocationsController,
    ExaminationTemplatesController,
  ],
  providers: [
    ExaminationsService,
    ExaminationBlueprintsService,
    ExaminationSectionsService,
    ExaminationAllocationsService,
    ExaminationTemplatesService,
  ],
})
export class ExaminationsModule {}
