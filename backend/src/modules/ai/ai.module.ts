import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { EvaluationModule } from '../evaluation/evaluation.module';
import { PlatformGovernanceModule } from '../platform-governance/platform-governance.module';
import { StorageModule } from '../storage/storage.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { AiEvaluationSuggestionsController } from './ai-evaluation-suggestions.controller';
import { AiEvaluationSuggestionsService } from './ai-evaluation-suggestions.service';
import { AiPromptTemplatesController } from './ai-prompt-templates.controller';
import { AiPromptTemplatesService } from './ai-prompt-templates.service';
import { AiQualityReviewController } from './ai-quality-review.controller';
import { AiQualityReviewService } from './ai-quality-review.service';
import { AiUsageAdminController } from './ai-usage-admin.controller';
import { AiUsageAdminService } from './ai-usage-admin.service';
import { AiUsageService } from './ai-usage.service';
import { BlueprintAnalysisController } from './blueprint-analysis.controller';
import { BlueprintAnalysisService } from './blueprint-analysis.service';
import { BlueprintDiscoveryController } from './blueprint-discovery.controller';
import { BlueprintDiscoveryService } from './blueprint-discovery.service';
import { CertificationSourcePolicyService } from './certification-source-policy.service';
import { DocumentExtractionService } from './document-extraction.service';
import { PlatformBlueprintDiscoveryController } from './platform-blueprint-discovery.controller';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import { SimulatedAiProvider } from './provider/simulated-ai-provider.service';
import { QuestionGenerationController } from './question-generation.controller';
import { QuestionGenerationService } from './question-generation.service';

/**
 * Milestone 14 — AI Blueprint Discovery and AI Integration. Unlike every
 * milestone since Milestone 06, there was no Milestone 02 placeholder for
 * this scope at all (`app.module.ts` never listed one) — this module is
 * wired in fresh. API-process side only, mirroring `EvaluationModule`'s
 * own split: every `*Processor` (the actual AI-call/job-consuming half of
 * each feature) is registered only in `QueueWorkerModule`, never here.
 * `EvaluationModule` is imported for `ManualEvaluationService` (the one
 * real write path for AI-assisted evaluation's final marks);
 * `SubscriptionsModule` for `EntitlementsService` (Milestone 11
 * entitlement enforcement, via `AiUsageService`). `PlatformGovernanceModule`
 * is imported for `AuthoritySourcePoliciesService` — Phase 1's reconciled,
 * DB-backed replacement for `CertificationSourcePolicyService`'s old
 * hardcoded policy map. `StorageModule` for `ObjectStorageService`, moved
 * out of this module in Phase 2 (see its own comment).
 */
@Module({
  imports: [QueueModule, EvaluationModule, SubscriptionsModule, PlatformGovernanceModule, StorageModule],
  controllers: [
    AiPromptTemplatesController,
    BlueprintDiscoveryController,
    PlatformBlueprintDiscoveryController,
    BlueprintAnalysisController,
    QuestionGenerationController,
    AiQualityReviewController,
    AiEvaluationSuggestionsController,
    AiUsageAdminController,
  ],
  providers: [
    SimulatedAiProvider,
    AiProviderRegistry,
    DocumentExtractionService,
    CertificationSourcePolicyService,
    AiUsageService,
    AiUsageAdminService,
    AiPromptTemplatesService,
    BlueprintDiscoveryService,
    BlueprintAnalysisService,
    QuestionGenerationService,
    AiQualityReviewService,
    AiEvaluationSuggestionsService,
  ],
})
export class AiModule {}
