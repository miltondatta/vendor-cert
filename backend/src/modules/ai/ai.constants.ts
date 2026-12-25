export const BLUEPRINT_DISCOVERY_QUEUE = 'ai-blueprint-discovery';
export const BLUEPRINT_ANALYSIS_QUEUE = 'ai-blueprint-analysis';
export const QUESTION_GENERATION_QUEUE = 'ai-question-generation';
export const AI_QUALITY_REVIEW_QUEUE = 'ai-quality-review';
export const AI_EVALUATION_SUGGESTION_QUEUE = 'ai-evaluation-suggestion';

export enum BlueprintDiscoveryJobName {
  Run = 'run',
}
export enum BlueprintAnalysisJobName {
  Run = 'run',
}
export enum QuestionGenerationJobName {
  Run = 'run',
}
export enum AiQualityReviewJobName {
  Run = 'run',
}
export enum AiEvaluationSuggestionJobName {
  Run = 'run',
}

export interface BlueprintDiscoveryRunJobData {
  discoveryRequestId: string;
  generationJobId: string;
}
export interface BlueprintAnalysisRunJobData {
  analysisRunId: string;
  generationJobId: string;
}
export interface QuestionGenerationRunJobData {
  requestId: string;
  generationJobId: string;
}
export interface AiQualityReviewRunJobData {
  reviewId: string;
  generationJobId: string;
}
export interface AiEvaluationSuggestionRunJobData {
  suggestionId: string;
  generationJobId: string;
}

/** Brief §5.1 — accepted source document formats and the size ceiling for this milestone. */
export const BLUEPRINT_SOURCE_MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MiB
export const BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.txt'] as const;
