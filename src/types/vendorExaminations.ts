/* Types for the vendorExaminations demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { Difficulty, QType } from '@/types/vendorQuestions';

/* ---------------- types ---------------- */
export type ExamType = 'fixed' | 'random' | 'section' | 'practice' | 'timed';
export type EStatus = 'Draft' | 'In Review' | 'Changes Requested' | 'Approved' | 'Published' | 'Scheduled' | 'Rejected' | 'Archived';
export type EVStatus = EStatus | 'Superseded';
export type EvalMethod = 'passfail' | 'percent' | 'weighted' | 'domain' | 'scaled' | 'rubric' | 'readiness' | 'hybrid';
export type Section = { id: string; name: string; desc: string; count: number; marks: number; duration: number | null; mandatory: boolean; nav: 'free' | 'linear'; diff: Record<Difficulty, number>; types: Partial<Record<QType, number>>; source: string[]; instructions: string };
export type Item = { qid: string; v: number; sectionId: string; marks: number };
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
export type Eligibility = { mode: 'all' | 'restricted' | 'purchase' | 'invite'; note: string };
export type Basic = { name: string; code: string; short: string; desc: string; industry: string; category: string; subcategory: string; domain: string; lang: string; type: ExamType; difficulty: Difficulty | 'Mixed'; instructions: string; tags: string[] };
export type Config = { basic: Basic; multi: boolean; sections: Section[]; rules: Rules; items: Item[]; pool: Pool; evaluation: Evaluation; scoring: Scoring; availability: Availability; attempts: Attempts; access: Access; eligibility: Eligibility; previewed: boolean };
export type EVersion = { v: number; status: EVStatus; authorId: string; reviewerId?: string; created: string; approved?: string; published?: string; summary: string; cfg: Config };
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
