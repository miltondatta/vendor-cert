import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { DuplicateDetectionService } from './duplicate-detection.service';
import { PlatformQuestionBanksController } from './platform-question-banks.controller';
import { PlatformQuestionsController } from './platform-questions.controller';
import { QuestionBanksController } from './question-banks.controller';
import { QuestionBanksService } from './question-banks.service';
import { QuestionImportController } from './question-import.controller';
import { QuestionImportService } from './question-import.service';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';

/**
 * Milestone 07 — Question Bank and Question Management. Fills in this
 * Milestone 02 structural placeholder — `BACKEND_MILESTONE_PLAN.md`
 * originally numbered this scope "M06"; the project's actual Milestone 06
 * was retasked to Certification Authority/Catalog management instead (the
 * same renumbering pattern already documented for Milestone 04's own
 * placeholder swap). The brief's own suggested directory,
 * `src/modules/question-banks/`, is used for every file inside this
 * module, but the module itself stays at its pre-existing path/name so
 * `app.module.ts`'s import is unchanged.
 *
 * `AdminPrismaService`/`TenantContextService`/`AuditService` come from the
 * already-`@Global()` `PrismaModule`/`AuditModule` (Milestone 03), same
 * convention as every other feature module here. `QueueModule` supplies
 * the `question-import` queue's producer side; `QuestionImportProcessor`
 * (the consumer) is registered separately in the worker-only
 * `QueueWorkerModule`, exactly like `BulkImportProcessor`.
 */
@Module({
  imports: [QueueModule],
  controllers: [
    QuestionBanksController,
    PlatformQuestionBanksController,
    QuestionsController,
    PlatformQuestionsController,
    QuestionImportController,
  ],
  providers: [
    QuestionBanksService,
    QuestionsService,
    DuplicateDetectionService,
    QuestionImportService,
  ],
})
export class QuestionsModule {}
