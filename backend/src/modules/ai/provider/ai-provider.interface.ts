import type { AiTaskType } from '@prisma/client';

/**
 * Milestone 14 §4 — the one provider-agnostic surface every AI feature in
 * this codebase talks to. No business module may import an SDK (OpenAI,
 * Anthropic, etc.) directly or branch on a provider name — everything
 * goes through this interface, resolved via `AiProviderRegistry`
 * (environment-driven, per-task, centralized — brief §4.2).
 *
 * `AiProvider.capabilities` lets a caller fail clearly ("this provider does
 * not support X") instead of silently degrading. A provider implements
 * only the task types it actually supports; `AiProviderRegistry` is the
 * one place that resolves "which provider/model for this task" and raises
 * if the configured provider cannot do it.
 */
export interface AiCapability {
  taskType: AiTaskType;
  supportsStructuredOutput: boolean;
}

/** What every AI call records, win or lose — never invented (brief §4.3/§12). */
export interface AiCallMetadata {
  provider: string;
  model: string;
  tokensPrompt: number | null;
  tokensCompletion: number | null;
  durationMs: number;
  correlationId: string;
}

export interface AiCallResult<T> {
  output: T;
  metadata: AiCallMetadata;
}

/** Thrown by a provider on a classified failure; callers persist `kind`/`message` rather than invent their own classification. */
export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly kind:
      'timeout' | 'unsupported_capability' | 'invalid_output' | 'provider_error',
    public readonly provider: string,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface BlueprintDiscoveryInput {
  certificationName: string;
  certificationCode?: string | null;
  authorityName?: string | null;
  sourceTexts: { fileName: string; text: string }[];
}

/** Matches `BlueprintDraftVersion.domains`' documented JSON shape (schema.prisma). */
export interface BlueprintDomainObjective {
  code: string;
  text: string;
  inferred: boolean;
  confidence?: number;
  sourceEvidenceRefs?: string[];
  subObjectives?: { code: string; text: string; inferred: boolean }[];
}
export interface BlueprintDomainOutput {
  code: string;
  name: string;
  description?: string;
  weightPct?: number;
  confidence?: number;
  inferred: boolean;
  sourceEvidenceRefs?: string[];
  objectives: BlueprintDomainObjective[];
}
export interface BlueprintDiscoveryOutput {
  domains: BlueprintDomainOutput[];
  flags: { type: string; message: string }[];
  weightingComplete: boolean;
  weightingTotal: number | null;
}

export interface BlueprintAnalysisInput {
  domains: BlueprintDomainOutput[];
  sourceTexts: { fileName: string; text: string }[];
}
export interface BlueprintAnalysisFinding {
  id: string;
  kind:
    | 'duplicate_objective'
    | 'missing_objective'
    | 'contradiction'
    | 'completeness_gap'
    | 'source_mapping';
  message: string;
  domainCode?: string;
  objectiveCode?: string;
  inferred: boolean;
  confidence?: number;
}
export interface BlueprintAnalysisOutput {
  findings: BlueprintAnalysisFinding[];
}

export interface QuestionGenerationInput {
  questionType: string;
  difficulty?: string | null;
  topic?: string | null;
  domainCode?: string | null;
  objectiveCode?: string | null;
  language: string;
  targetAudience?: string | null;
  sourceMaterial?: string | null;
  instructions?: string | null;
  count: number;
}
export interface GeneratedQuestionOption {
  label: string;
  isCorrect?: boolean;
  order?: number;
  matchKey?: string;
  rationale: string;
}
export interface GeneratedSubQuestion {
  text: string;
  options?: GeneratedQuestionOption[];
}
export interface GeneratedQuestionOutput {
  title: string;
  text?: string;
  scenarioContent?: string;
  options?: GeneratedQuestionOption[];
  correctAnswer?: boolean;
  acceptedAnswers?: string[];
  rubric?: string;
  subQuestions?: GeneratedSubQuestion[];
  explanation: string;
  correctAnswerRationale: string;
  marks: number;
  tags: string[];
}
export interface QuestionGenerationOutput {
  questions: GeneratedQuestionOutput[];
}

export interface QualityReviewInput {
  questionText: string;
  options: { label: string; isCorrect?: boolean }[];
  explanation?: string | null;
  difficulty?: string | null;
  marks?: number | null;
}
export interface QualityReviewFinding {
  id: string;
  dimension:
    | 'clarity'
    | 'grammar'
    | 'ambiguity'
    | 'relevance'
    | 'difficulty_alignment'
    | 'distractor_quality'
    | 'duplicate_content'
    | 'correctness_concern'
    | 'missing_info'
    | 'scoring_consistency'
    | 'misleading_wording';
  message: string;
  field?: string;
}
export interface QualityReviewOutput {
  findings: QualityReviewFinding[];
}

export interface EvaluationAssistInput {
  questionText: string;
  candidateResponseText: string;
  criteria: { id: string; label: string; maxMarks: number; description?: string | null }[];
  referenceGuidance?: string | null;
}
export interface CriterionSuggestion {
  criterionId: string;
  suggestedMarks: number;
  maxMarks: number;
  explanation: string;
  evidence: string;
}
export interface EvaluationAssistOutput {
  criterionSuggestions: CriterionSuggestion[];
  overallSuggestedScore: number;
  strengths: string;
  weaknesses: string;
  missingElements: string;
  suggestedFeedback: string;
  confidenceNote: string;
}

export interface AiProvider {
  readonly name: string;
  readonly capabilities: AiCapability[];
  supports(taskType: AiTaskType): boolean;

  discoverBlueprint(
    input: BlueprintDiscoveryInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<BlueprintDiscoveryOutput>>;

  analyzeBlueprint(
    input: BlueprintAnalysisInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<BlueprintAnalysisOutput>>;

  generateQuestions(
    input: QuestionGenerationInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<QuestionGenerationOutput>>;

  reviewQuality(
    input: QualityReviewInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<QualityReviewOutput>>;

  assistEvaluation(
    input: EvaluationAssistInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<EvaluationAssistOutput>>;
}
