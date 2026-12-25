import { Module } from '@nestjs/common';
import { EvaluationModule } from '../evaluation/evaluation.module';
import { IdentityModule } from '../identity/identity.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { QueueModule } from '../../queue/queue.module';
import { CandidateAcademiesController } from './candidate-academies.controller';
import { CandidateAcademiesService } from './candidate-academies.service';
import { CandidateAnswersController } from './candidate-answers.controller';
import { CandidateAnswersService } from './candidate-answers.service';
import { CandidateProfileController } from './candidate-profile.controller';
import { CandidateProfileService } from './candidate-profile.service';
import { EligibilityController } from './eligibility.controller';
import { EligibilityService } from './eligibility.service';
import { EnrollmentsController } from './enrollments.controller';
import { EnrollmentsService } from './enrollments.service';
import { EntitlementService } from './entitlement.service';
import { ExaminationSessionsController } from './examination-sessions.controller';
import { ExaminationSessionsService } from './examination-sessions.service';

/**
 * Milestone 09 — Candidate Management and Examination Delivery. `QueueModule`
 * supplies `@InjectQueue(EXAMINATION_TIMEOUT_QUEUE)` for
 * `ExaminationSessionsService` (producer side — the worker-process
 * *consumer*, `ExaminationTimeoutProcessor`, is registered only in
 * `QueueWorkerModule`, never here, same split every other queue in this
 * codebase uses). `IdentityModule` supplies `UsersService`
 * (`CandidateAcademiesService.invite`'s `createPendingUser` reuse, same
 * precedent as `AcademiesModule`).
 */
@Module({
  imports: [QueueModule, IdentityModule, EvaluationModule, SubscriptionsModule],
  controllers: [
    CandidateProfileController,
    CandidateAcademiesController,
    EligibilityController,
    EnrollmentsController,
    ExaminationSessionsController,
    CandidateAnswersController,
  ],
  providers: [
    CandidateProfileService,
    CandidateAcademiesService,
    EntitlementService,
    EligibilityService,
    EnrollmentsService,
    ExaminationSessionsService,
    CandidateAnswersService,
  ],
  exports: [ExaminationSessionsService, EnrollmentsService],
})
export class CandidatesModule {}
