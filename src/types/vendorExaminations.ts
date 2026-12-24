/* Types for the academyExaminations demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { Difficulty, QType } from '@/types/vendorQuestions';
import type { FieldState, NumberRange } from '@/types/certifications';

/* ---------------- types ---------------- */
export type ExamType = 'fixed' | 'random' | 'section' | 'practice' | 'timed';
export type EStatus = 'Draft' | 'In Review' | 'Changes Requested' | 'Approved' | 'Published' | 'Scheduled' | 'Rejected' | 'Archived';
export type EVStatus = EStatus | 'Superseded';
export type EvalMethod = 'passfail' | 'percent' | 'weighted' | 'domain' | 'scaled' | 'rubric' | 'readiness' | 'hybrid';
export type Section = { id: string; name: string; desc: string; count: number; marks: number; duration: number | null; mandatory: boolean; nav: 'free' | 'linear'; diff: Record<Difficulty, number>; types: Partial<Record<QType, number>>; source: string[]; instructions: string };
/** An attached question, pinned to one approved version. `domainId` (Blueprint initiative M3, optional) is the blueprint
    domain the Academy attached it to in a Standard Certification examination. */
export type Item = { qid: string; v: number; sectionId: string; marks: number; domainId?: string };
export type Pool = { banks: string[]; subjects: string[]; tags: string[]; types: QType[]; draw: number; diff: Record<Difficulty, number>; method: 'per-attempt' | 'per-candidate' | 'fixed-form'; subjectDist: Record<string, number> };
export type Rules = { duration: number; navigation: 'free' | 'linear' | 'section'; prevNext: boolean; markReview: boolean; changeAnswers: boolean; randQ: boolean; randOpts: boolean; sectionInstr: boolean; showMarks: boolean; timer: boolean; autoSubmit: boolean };
export type Grade = { id: string; label: string; min: number };
export type Domain = { id: string; name: string; weight: number; threshold: number; subjects: string[] };
export type Level = { id: string; label: string; min: number; feedback: string; recommendation: string };
export type Evaluation = {
  method: EvalMethod;
  passPct: number; passMarks: number; minScore: number; sectionPass: Record<string, number>;
  rounding: 'nearest' | 'down' | 'up'; decimals: 0 | 1; grades: Grade[];
  sectionWeights: Record<string, number>; domainWeights: Record<string, number>; weightBasis: 'section' | 'domain';
  domains: Domain[];
  scaleMin: number; scaleMax: number; scalePass: number; scaleMethod: 'linear' | 'banded'; scaleNote: string;
  rubric: { id: string; criterion: string; desc: string; weight: number }[]; rubricScale: 4 | 5 | 10; evaluatorNote: string;
  levels: Level[]; domainReq: number;
  hybrid: { objective: number; domain: number; manual: number; readiness: boolean };
};
export type Scoring = { negative: boolean; penalty: number; partial: boolean; msq: 'all-or-nothing' | 'proportional' | 'per-option'; unanswered: 'zero' | 'penalty'; floorZero: boolean };
export type Availability = { mode: 'immediate' | 'scheduled'; start: string; end: string; tz: string; enrollStart: string; enrollEnd: string; conditions: string[] };
export type Attempts = { max: number; unlimited: boolean; retake: boolean; wait: number; showPrevious: boolean; policy: 'best' | 'latest'; release: 'immediate' | 'after-review' | 'date'; releaseDate: string };
export type Access = { identity: boolean; accessCode: boolean; code: string; timeout: number; browserWarning: boolean; period: number; acknowledge: boolean };
export type Eligibility = { mode: 'free' | 'all' | 'restricted' | 'purchase' | 'invite'; note: string };
export type Basic = { name: string; code: string; short: string; desc: string; industry: string; category: string; subcategory: string; domain: string; lang: string; type: ExamType; difficulty: Difficulty | 'Mixed'; instructions: string; tags: string[] };
/* ---------------- certification metadata (Blueprint initiative · Milestone 2) ----------------
   Optional and backward compatible: a Config without `certification` is a Custom Certification examination. */
export type CreationMode = 'standard' | 'custom';
/** Full-length mock, short practice examination, or domain-based practice. */
export type MockFormat = 'full' | 'short' | 'domain';
/** A blueprint value as it was when the draft was created: its state, value and the evidence ids that support it. */
export type SnapshotField<T = unknown> = { state: FieldState; value: T | null; evidenceIds: string[] };
export type SnapshotDomain = { id: string; code: string; name: string; weight: SnapshotField<number>; topics: string[]; recommendedMockQuestionCount: SnapshotField<number>;
  /** Present when the template version records them. */
  description?: SnapshotField<string>; weightRange?: SnapshotField<NumberRange>; questionAllocation?: SnapshotField<number> };
export type SnapshotSection = { id: string; name: string; order: number; durationMinutes: SnapshotField<number>; domainIds: string[] };
export type SnapshotSource = { id: string; title: string; url: string; organization: string; reference: string; accessedAt?: string; documentRevision?: string };
/** Read-only copy of the published blueprint version used to create the examination. It never contains questions. */
export type OfficialBlueprintSnapshot = {
  capturedAt: string;
  /** Absent in snapshots taken before Academy initiative M3. */
  authorityId?: string; certificationId?: string;
  certificationName: string; certificationCode: string; provider: string;
  /** Absent in snapshots taken before Academy initiative M5. */
  templateTitle?: string;
  blueprintId: string; versionId: string; versionLabel: string; versionNumber: string; publishedAt: string | null;
  identity: Record<string, SnapshotField>; parameters: Record<string, SnapshotField>; rules: Record<string, SnapshotField>;
  domains: SnapshotDomain[]; sections?: SnapshotSection[]; sources: SnapshotSource[];
};
/** Where a mock setting came from: the official blueprint or the Academy. */
export type SettingSource = 'official' | 'academy';
export type MockConfigurationOverrides = {
  format: MockFormat;
  questionCount: { value: number; source: SettingSource };
  durationMinutes: { value: number; source: SettingSource };
  /** Blueprint domains included (all for full-length and short practice). */
  domainIds: string[];
  /** Planned questions per domain, from the official weights. A planning target only: no questions are attached. */
  domainAllocation: Record<string, number>;
  /** Domain-based practice: which section holds which domain (Milestone 3; absent in drafts made before it). */
  sectionDomains?: Record<string, string>;
  appliedAt: string;
};
/** How one blueprint domain gets its questions (Milestone 3). Questions always come from the Academy's own banks. */
export type DomainMethod = 'manual' | 'random';
export type DomainPlan = {
  /** Manual override of the required question count per domain (Academy decision). */
  overrides: Record<string, number>;
  methods: Record<string, DomainMethod>;
  /** Randomized pool per domain, using the existing Pool settings (banks, types, difficulty distribution, draw, method). */
  pools: Record<string, Pool>;
  /** Mapping rules: question subjects (free text) or taxonomy items (`tax:<id>`) that belong to each blueprint domain. */
  mapping: Record<string, string[]>;
  /** Explicit domain of individual questions whose metadata matches no rule (or more than one). */
  questionDomains: Record<string, string>;
  /** Question versions each randomized pool draws from (Academy initiative M6). Recorded when the pool is configured and
      never updated on its own. Absent in examinations made before it: those follow the latest approved versions. */
  poolPins?: Record<string, PoolPin>;
};
/** `key` identifies the pool settings and mapping the members were resolved from. */
export type PoolPin = { key: string; members: { qid: string; v: number }[] };
export type CertificationMeta = {
  creationMode: CreationMode;
  certificationId: string | null;
  /** Certification Authority. Absent in drafts made before Academy initiative M3; read it with standardExamReference(). */
  authorityId?: string | null;
  /** Standard Examination Template (templateId). */
  blueprintId: string | null;
  /** Template version id (templateVersionId), e.g. BPV-CCNA-20. */
  blueprintVersion: string | null;
  officialBlueprintSnapshot: OfficialBlueprintSnapshot | null;
  mockConfigurationOverrides: MockConfigurationOverrides | null;
  /** Academy's own note about the examination. Never shown to candidates. */
  internalDescription?: string;
  /** Question attachment plan per blueprint domain (Milestone 3). Absent until the Academy configures it. */
  domainPlan?: DomainPlan;
};
export type Config = { basic: Basic; multi: boolean; sections: Section[]; rules: Rules; items: Item[]; pool: Pool; evaluation: Evaluation; scoring: Scoring; availability: Availability; attempts: Attempts; access: Access; eligibility: Eligibility; previewed: boolean; certification?: CertificationMeta;
  /** Custom randomized examinations: the question versions of the pool, recorded when the version is published. Absent on drafts and on examinations published earlier. */
  publishedPool?: PoolPin['members'] };
export type EVersion = { v: number; status: EVStatus; authorId: string; reviewerId?: string; created: string; approved?: string; published?: string; summary: string; cfg: Config;
  /** Temporary prototype control: submitted with blocking validation errors (see FORCE_SUBMIT). */
  forced?: boolean };
export type EReviewKind = 'Submitted' | 'Assigned' | 'Review started' | 'Changes requested' | 'Resubmitted' | 'Approved' | 'Rejected' | 'Published' | 'Note' | 'New version';
export type EReview = { id: string; at: string; kind: EReviewKind; by: string; v: number; note?: string };
export type EAssignment = { reviewerId: string; priority: 'Normal' | 'High' | 'Urgent'; due: string; note?: string; by: string; at: string };
export type Perf = { attempts: number; candidates: number; avg: number; passRate: number; sections: { name: string; avg: number }[] };
export type Exam = { id: string; orgId: string; status: EStatus; authorId: string; created: string; updated: string; versions: EVersion[]; review: EReview[]; assignment?: EAssignment; perf?: Perf; products: string[] };
export type CfgX = Partial<Omit<Config, 'evaluation' | 'rules'>> & { evaluation?: Partial<Evaluation>; rules?: Partial<Rules> };
export type Seed = { id: string; orgId?: string; status: EStatus; author: string; reviewer?: string; created: string; versions: Omit<EVersion, 'authorId' | 'reviewerId'>[]; assignment?: Omit<EAssignment, 'by' | 'at'>; perf?: Perf; products?: string[] };
/* ---------------- activity ---------------- */
export type EAct = { id: string; orgId: string; at: string; who: string; kind: 'created' | 'questions' | 'evaluation' | 'submitted' | 'approved' | 'published' | 'version' | 'changes' | 'rejected' | 'archived'; text: string; ref?: string };

/* ---------------- seed dataset shapes ---------------- */
/** `EXAM_TYPES` · vendor/examinations/exam-types.json */
export type ExamTypesSeed = { id: ExamType; label: string; icon: string; desc: string; example: string }[];
/** `ESTATUSES` · vendor/examinations/estatuses.json */
export type EstatusesSeed = EStatus[];
/** `EVAL_METHODS` · vendor/examinations/eval-methods.json */
export type EvalMethodsSeed = { id: EvalMethod; label: string; icon: string; desc: string; best: string }[];
/** `NAMES` · vendor/examinations/names.json */
export type NamesSeed = Record<string, string>;
/** `RULES0` · vendor/examinations/rules.json */
export type RulesSeed = Rules;
/** `EVAL0` · vendor/examinations/eval.json */
export type EvalSeed = Evaluation;
/** `SCORING0` · vendor/examinations/scoring.json */
export type ScoringSeed = Scoring;
/** `AVAIL0` · vendor/examinations/avail.json */
export type AvailSeed = Availability;
/** `ATTEMPTS0` · vendor/examinations/attempts.json */
export type AttemptsSeed = Attempts;
/** `ACCESS0` · vendor/examinations/access.json */
export type AccessSeed = Access;
/** `POOL0` · vendor/examinations/pool.json */
export type PoolSeed = Pool;
/** `EXAMS0` · vendor/examinations/exams.json */
export type ExamsSeed = Exam[];
/** `EACT0` · vendor/examinations/eact.json */
export type EactSeed = EAct[];
