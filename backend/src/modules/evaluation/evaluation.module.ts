import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { AcademyResultsController } from './academy-results.controller';
import { AcademyResultsService } from './academy-results.service';
import { EvaluationTriggerService } from './evaluation-trigger.service';
import { ManualEvaluationController } from './manual-evaluation.controller';
import { ManualEvaluationService } from './manual-evaluation.service';
import { ReportingController } from './reporting.controller';
import { ReportingService } from './reporting.service';
import { ResultsController } from './results.controller';
import { ResultsService } from './results.service';

/**
 * Milestone 10 — Examination Evaluation, Scoring and Results. API-process
 * side only: `EvaluationTriggerService` (the producer half of the
 * evaluation queue, used by `CandidatesModule`'s session service and by
 * the re-evaluation approval route below) plus the request-facing
 * results/manual-evaluation/reporting surface. The actual scoring engine
 * and its BullMQ consumer (`EvaluationEngineService`/`EvaluationProcessor`)
 * are registered only in `QueueWorkerModule` — never here — matching
 * every other queue's API/worker split in this codebase (brief §3: "keep
 * API and worker processes separate").
 *
 * `ManualEvaluationService` is also exported as of Milestone 14 —
 * `AiEvaluationSuggestionsService` calls its unmodified `submitMarks` on a
 * human evaluator's accept/modify action, the one real write path for
 * final marks (brief §9.4 "final marks committed through the existing
 * evaluation service").
 */
@Module({
  imports: [QueueModule],
  controllers: [
    ResultsController,
    AcademyResultsController,
    ManualEvaluationController,
    ReportingController,
  ],
  providers: [
    EvaluationTriggerService,
    ResultsService,
    AcademyResultsService,
    ManualEvaluationService,
    ReportingService,
  ],
  exports: [EvaluationTriggerService, ManualEvaluationService],
})
export class EvaluationModule {}
