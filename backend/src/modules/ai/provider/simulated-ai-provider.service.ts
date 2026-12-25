import { Injectable } from '@nestjs/common';
import { AiTaskType } from '@prisma/client';
import type {
  AiCallResult,
  AiCapability,
  AiProvider,
  BlueprintAnalysisFinding,
  BlueprintAnalysisInput,
  BlueprintAnalysisOutput,
  BlueprintDiscoveryInput,
  BlueprintDiscoveryOutput,
  BlueprintDomainOutput,
  CriterionSuggestion,
  EvaluationAssistInput,
  EvaluationAssistOutput,
  GeneratedQuestionOption,
  GeneratedQuestionOutput,
  QualityReviewFinding,
  QualityReviewInput,
  QualityReviewOutput,
  QuestionGenerationInput,
  QuestionGenerationOutput,
} from './ai-provider.interface';
import { AiProviderError } from './ai-provider.interface';

/**
 * Milestone 14 Decision 5 (carried from Milestone 01's "AI Blueprint
 * Discovery: scaffolding only") — the one concrete `AiProvider`
 * implementation registered in this codebase. Deterministic, offline, no
 * network call, no credential, no real model. Every output it produces is
 * clearly templated and exists to exercise the real workflow end-to-end
 * (job orchestration, review/approval, provenance, entitlement
 * enforcement, RLS) — never to represent genuine certification knowledge,
 * genuine question quality, or genuine subjective grading. Nothing in this
 * class may be read as "the AI verified/graded/authored this" by a
 * reviewer; every output field that could be mistaken for a real claim
 * carries the word "simulated" or `inferred: true`.
 */
@Injectable()
export class SimulatedAiProvider implements AiProvider {
  readonly name = 'simulated';
  readonly capabilities: AiCapability[] = [
    { taskType: AiTaskType.blueprint_discovery, supportsStructuredOutput: true },
    { taskType: AiTaskType.blueprint_analysis, supportsStructuredOutput: true },
    { taskType: AiTaskType.question_generation, supportsStructuredOutput: true },
    { taskType: AiTaskType.quality_review, supportsStructuredOutput: true },
    { taskType: AiTaskType.evaluation_assist, supportsStructuredOutput: true },
  ];

  supports(taskType: AiTaskType): boolean {
    return this.capabilities.some((c) => c.taskType === taskType);
  }

  private async timed<T>(fn: () => T): Promise<{ output: T; durationMs: number }> {
    const start = Date.now();
    const output = fn();
    return { output, durationMs: Date.now() - start };
  }

  private isHeaderLine(line: string): boolean {
    const trimmed = line.trim();
    if (trimmed.length < 3 || trimmed.length > 100) return false;
    if (/^\d+(\.\d+)*[.):]?\s+\S/.test(trimmed)) return true;
    if (trimmed === trimmed.toUpperCase() && /[A-Z]{3,}/.test(trimmed)) return true;
    if (/^(domain|objective|module|topic|section|chapter)\b/i.test(trimmed)) return true;
    return false;
  }

  private extractWeightPct(line: string): number | undefined {
    const match = line.match(/(\d{1,3})\s*%/);
    if (!match) return undefined;
    const value = Number(match[1]);
    return value >= 0 && value <= 100 ? value : undefined;
  }

  async discoverBlueprint(
    input: BlueprintDiscoveryInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<BlueprintDiscoveryOutput>> {
    if (input.sourceTexts.length === 0 || input.sourceTexts.every((s) => !s.text.trim())) {
      throw new AiProviderError(
        'No extractable text was found in the provided source document(s).',
        'invalid_output',
        this.name,
      );
    }

    const { output, durationMs } = await this.timed(() => {
      const headerLines: { line: string; fileName: string }[] = [];
      for (const source of input.sourceTexts) {
        for (const line of source.text.split(/\r?\n/)) {
          if (this.isHeaderLine(line))
            headerLines.push({ line: line.trim(), fileName: source.fileName });
        }
      }

      const domains: BlueprintDomainOutput[] = [];
      const flags: { type: string; message: string }[] = [];

      if (headerLines.length === 0) {
        domains.push({
          code: 'D1',
          name: `${input.certificationName} — General Domain`,
          description:
            'No structured headings were detected in the supplied source material; this is a single placeholder domain (simulated, inferred).',
          inferred: true,
          confidence: 0.3,
          sourceEvidenceRefs: input.sourceTexts.map((s) => s.fileName),
          objectives: [
            {
              code: 'D1.O1',
              text: 'Review the source material manually and define domains/objectives (no reliable structure was auto-detected).',
              inferred: true,
              confidence: 0.3,
            },
          ],
        });
        flags.push({
          type: 'low_structure_confidence',
          message:
            'No clear domain/objective headings were detected in the source text (simulated heuristic).',
        });
      } else {
        headerLines.slice(0, 12).forEach((h, i) => {
          const domainCode = `D${i + 1}`;
          const weightPct = this.extractWeightPct(h.line);
          domains.push({
            code: domainCode,
            name: h.line.replace(/\s*\(\d{1,3}\s*%\)\s*$/, '').trim() || `Domain ${i + 1}`,
            inferred: true,
            confidence: 0.5,
            weightPct,
            sourceEvidenceRefs: [h.fileName],
            objectives: [
              {
                code: `${domainCode}.O1`,
                text: `Candidates should demonstrate competency related to: ${h.line}`,
                inferred: true,
                confidence: 0.5,
                sourceEvidenceRefs: [h.fileName],
              },
            ],
          });
        });
      }

      const withWeight = domains.filter((d) => typeof d.weightPct === 'number');
      const weightingComplete = withWeight.length > 0 && withWeight.length === domains.length;
      const weightingTotal = withWeight.length
        ? withWeight.reduce((sum, d) => sum + (d.weightPct ?? 0), 0)
        : null;
      if (!weightingComplete) {
        flags.push({
          type: 'incomplete_weighting',
          message:
            'The source material did not state an explicit weighting percentage for every domain; weightings are not invented.',
        });
      }

      return { domains, flags, weightingComplete, weightingTotal };
    });

    return {
      output,
      metadata: {
        provider: this.name,
        model,
        tokensPrompt: null,
        tokensCompletion: null,
        durationMs,
        correlationId,
      },
    };
  }

  async analyzeBlueprint(
    input: BlueprintAnalysisInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<BlueprintAnalysisOutput>> {
    const { output, durationMs } = await this.timed(() => {
      const findings: BlueprintAnalysisFinding[] = [];
      let seq = 1;

      if (input.domains.length === 0) {
        findings.push({
          id: `F${seq++}`,
          kind: 'completeness_gap',
          message: 'This blueprint version has no domains defined.',
          inferred: false,
        });
      }

      const seenObjectiveText = new Map<string, string>();
      for (const domain of input.domains) {
        for (const objective of domain.objectives) {
          const norm = objective.text.trim().toLowerCase();
          if (seenObjectiveText.has(norm)) {
            findings.push({
              id: `F${seq++}`,
              kind: 'duplicate_objective',
              message: `Objective "${objective.text}" (${objective.code}) appears near-identical to ${seenObjectiveText.get(norm)} (simulated text match).`,
              domainCode: domain.code,
              objectiveCode: objective.code,
              inferred: true,
              confidence: 0.6,
            });
          } else {
            seenObjectiveText.set(norm, objective.code);
          }
        }
        if (!domain.sourceEvidenceRefs || domain.sourceEvidenceRefs.length === 0) {
          findings.push({
            id: `F${seq++}`,
            kind: 'source_mapping',
            message: `Domain "${domain.name}" (${domain.code}) has no recorded source evidence reference.`,
            domainCode: domain.code,
            inferred: false,
          });
        }
      }

      const headerLines = new Set<string>();
      for (const source of input.sourceTexts) {
        for (const line of source.text.split(/\r?\n/)) {
          if (this.isHeaderLine(line)) headerLines.add(line.trim().toLowerCase());
        }
      }
      const coveredHeaders = new Set(
        input.domains.flatMap((d) => d.objectives.map((o) => o.text.toLowerCase())),
      );
      for (const header of headerLines) {
        const covered = [...coveredHeaders].some((t) => t.includes(header) || header.includes(t));
        if (!covered) {
          findings.push({
            id: `F${seq++}`,
            kind: 'missing_objective',
            message: `Source heading "${header}" does not appear to be represented by any current objective (simulated heuristic).`,
            inferred: true,
            confidence: 0.4,
          });
        }
      }

      const totalWeight = input.domains.reduce((sum, d) => sum + (d.weightPct ?? 0), 0);
      if (totalWeight > 100) {
        findings.push({
          id: `F${seq++}`,
          kind: 'contradiction',
          message: `Domain weightings sum to ${totalWeight}%, which exceeds 100%.`,
          inferred: false,
        });
      }

      return { findings };
    });

    return {
      output,
      metadata: {
        provider: this.name,
        model,
        tokensPrompt: null,
        tokensCompletion: null,
        durationMs,
        correlationId,
      },
    };
  }

  async generateQuestions(
    input: QuestionGenerationInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<QuestionGenerationOutput>> {
    const { output, durationMs } = await this.timed(() => {
      const topic =
        input.topic ?? input.objectiveCode ?? input.domainCode ?? 'the certification domain';
      const questions: GeneratedQuestionOutput[] = [];
      for (let i = 0; i < input.count; i += 1) {
        questions.push(this.buildOneQuestion(input, topic, i));
      }
      return { questions };
    });

    return {
      output,
      metadata: {
        provider: this.name,
        model,
        tokensPrompt: null,
        tokensCompletion: null,
        durationMs,
        correlationId,
      },
    };
  }

  private buildOneQuestion(
    input: QuestionGenerationInput,
    topic: string,
    index: number,
  ): GeneratedQuestionOutput {
    const base: GeneratedQuestionOutput = {
      title: `[Simulated] ${topic} — question ${index + 1}`,
      explanation: `(Simulated) This question exercises knowledge of ${topic}.`,
      correctAnswerRationale: '(Simulated) The correct option directly addresses the stated topic.',
      marks: 1,
      tags: [topic].filter(Boolean),
    };

    switch (input.questionType) {
      case 'true_false':
        return { ...base, text: `(Simulated statement about ${topic}.)`, correctAnswer: true };
      case 'fill_blank':
        return {
          ...base,
          text: `(Simulated) The key term related to ${topic} is ____.`,
          acceptedAnswers: ['simulated-answer'],
        };
      case 'short_answer':
        return {
          ...base,
          text: `(Simulated) Briefly explain a key concept of ${topic}.`,
          rubric:
            '(Simulated rubric) Award full marks for a response that names the concept and gives one correct detail.',
        };
      case 'scenario':
        return {
          ...base,
          scenarioContent: `(Simulated scenario) A candidate encounters a situation involving ${topic}.`,
          text: `(Simulated) What is the best course of action?`,
          options: this.buildOptions(topic),
        };
      case 'case_study':
        return {
          ...base,
          scenarioContent: `(Simulated case study) A multi-part scenario involving ${topic}.`,
          subQuestions: [
            {
              text: `(Simulated) Part 1 — identify the key issue related to ${topic}.`,
              options: this.buildOptions(topic),
            },
            {
              text: `(Simulated) Part 2 — recommend the best next action for ${topic}.`,
              options: this.buildOptions(topic),
            },
          ],
        };
      case 'matching':
        return {
          ...base,
          text: `(Simulated) Match each term to its correct description for ${topic}.`,
          options: [
            {
              label: `${topic} term A`,
              matchKey: 'pair-1',
              rationale: '(Simulated) Paired by definition.',
            },
            {
              label: `${topic} description A`,
              matchKey: 'pair-1',
              rationale: '(Simulated) Paired by definition.',
            },
            {
              label: `${topic} term B`,
              matchKey: 'pair-2',
              rationale: '(Simulated) Paired by definition.',
            },
            {
              label: `${topic} description B`,
              matchKey: 'pair-2',
              rationale: '(Simulated) Paired by definition.',
            },
          ],
        };
      case 'ordering':
        return {
          ...base,
          text: `(Simulated) Place the following steps related to ${topic} in the correct order.`,
          options: [0, 1, 2, 3].map((o) => ({
            label: `(Simulated) Step ${o + 1} of ${topic}`,
            order: o,
            rationale: '(Simulated) Ordered by typical sequence.',
          })),
        };
      case 'multiple_select':
        return {
          ...base,
          text: `(Simulated) Which of the following statements about ${topic} are correct? (Select all that apply.)`,
          options: this.buildOptions(topic, 2),
        };
      case 'single_choice':
      default:
        return {
          ...base,
          text: `(Simulated) Which of the following best describes ${topic}?`,
          options: this.buildOptions(topic, 1),
        };
    }
  }

  private buildOptions(topic: string, correctCount = 1): GeneratedQuestionOption[] {
    return [0, 1, 2, 3].map((i) => ({
      label: `(Simulated) Option ${String.fromCharCode(65 + i)} for ${topic}`,
      isCorrect: i < correctCount,
      rationale:
        i < correctCount
          ? '(Simulated) Marked correct for exercising the review/publication workflow.'
          : '(Simulated) Marked incorrect — a plausible distractor.',
    }));
  }

  async reviewQuality(
    input: QualityReviewInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<QualityReviewOutput>> {
    const { output, durationMs } = await this.timed(() => {
      const findings: QualityReviewFinding[] = [];
      let seq = 1;

      if (input.questionText.trim().length < 10) {
        findings.push({
          id: `F${seq++}`,
          dimension: 'clarity',
          message:
            'Question text is very short; consider whether it provides enough context (simulated heuristic).',
          field: 'text',
        });
      }
      if (!/[.?!]\s*$/.test(input.questionText.trim())) {
        findings.push({
          id: `F${seq++}`,
          dimension: 'grammar',
          message: 'Question text does not end with terminal punctuation (simulated heuristic).',
          field: 'text',
        });
      }
      const labels = input.options.map((o) => o.label.trim().toLowerCase());
      const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
      if (dupes.length > 0) {
        findings.push({
          id: `F${seq++}`,
          dimension: 'duplicate_content',
          message: 'Two or more answer options have identical text.',
          field: 'options',
        });
      }
      if (input.options.length > 0 && !input.options.some((o) => o.isCorrect)) {
        findings.push({
          id: `F${seq++}`,
          dimension: 'correctness_concern',
          message: 'No option is marked as the correct answer.',
          field: 'options',
        });
      }
      if (!input.explanation || !input.explanation.trim()) {
        findings.push({
          id: `F${seq++}`,
          dimension: 'missing_info',
          message: 'No explanation is recorded for this question version.',
          field: 'explanation',
        });
      }
      if (input.marks != null && input.marks <= 0) {
        findings.push({
          id: `F${seq++}`,
          dimension: 'scoring_consistency',
          message: 'Marks value is zero or negative.',
          field: 'marks',
        });
      }

      return { findings };
    });

    return {
      output,
      metadata: {
        provider: this.name,
        model,
        tokensPrompt: null,
        tokensCompletion: null,
        durationMs,
        correlationId,
      },
    };
  }

  async assistEvaluation(
    input: EvaluationAssistInput,
    model: string,
    correlationId: string,
  ): Promise<AiCallResult<EvaluationAssistOutput>> {
    const { output, durationMs } = await this.timed(() => {
      const responseLength = input.candidateResponseText.trim().length;
      const criterionSuggestions: CriterionSuggestion[] = input.criteria.map((criterion) => {
        // (Simulated, deterministic) response-length-based heuristic — never a real
        // judgment of correctness. Clamped to [0, maxMarks].
        const ratio = Math.max(0, Math.min(1, responseLength / 200));
        const suggestedMarks = Math.round(criterion.maxMarks * ratio * 100) / 100;
        return {
          criterionId: criterion.id,
          suggestedMarks,
          maxMarks: criterion.maxMarks,
          explanation: `(Simulated) Suggested from response length relative to criterion "${criterion.label}"; a human evaluator must verify actual content.`,
          evidence: input.candidateResponseText.slice(0, 200),
        };
      });
      const overallSuggestedScore = criterionSuggestions.reduce((s, c) => s + c.suggestedMarks, 0);

      return {
        criterionSuggestions,
        overallSuggestedScore,
        strengths: '(Simulated) Not a substantive assessment — response was non-empty.',
        weaknesses:
          '(Simulated) Not a substantive assessment — depth/correctness were not evaluated.',
        missingElements:
          '(Simulated) Unknown — this suggestion is heuristic, not a content assessment.',
        suggestedFeedback:
          '(Simulated draft feedback) This is an AI-assisted draft suggestion only; a qualified human evaluator must review the candidate response before any marks are finalized.',
        confidenceNote:
          'Low — this provider is a deterministic simulation and does not read or understand the response content.',
      };
    });

    return {
      output,
      metadata: {
        provider: this.name,
        model,
        tokensPrompt: null,
        tokensCompletion: null,
        durationMs,
        correlationId,
      },
    };
  }
}
