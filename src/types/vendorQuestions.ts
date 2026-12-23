/* Types for the academyQuestions demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */

/* ---------------- types ---------------- */
export type QType = 'mcq' | 'msq' | 'tf' | 'fib' | 'short' | 'essay' | 'scenario' | 'match' | 'order';
export type QStatus = 'Draft' | 'In Review' | 'Changes Requested' | 'Approved' | 'Published' | 'Rejected' | 'Archived';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type Opt = { id: string; text: string; correct: boolean };
export type Rubric = { id: string; criterion: string; weight: number; desc: string };
export type EvalMethod = 'exact' | 'keyword' | 'manual' | 'rubric';
export type Content = {
  text: string; explanation: string; references: string[];
  options?: Opt[]; partial?: 'none' | 'proportional' | 'all-or-nothing';
  tf?: boolean;
  blanks?: { id: string; answers: string[] }[]; caseSensitive?: boolean; trimSpaces?: boolean;
  expected?: string; variants?: string[]; evalMethod?: EvalMethod; keywords?: string[];
  guidelines?: string; wordLimit?: number; rubric?: Rubric[];
  scenario?: { title: string; body: string; info: string }; subs?: { id: string; prompt: string; options: Opt[] }[];
  pairs?: { id: string; left: string; right: string }[];
  order?: { id: string; text: string }[];
};
export type Meta = { difficulty: Difficulty; marks: number; negative: number; time: number; tags: string[]; subject: string; topic: string };
export type VStatus = QStatus | 'Superseded';
export type Version = { v: number; status: VStatus; authorId: string; reviewerId?: string; created: string; approved?: string; summary: string; content: Content; meta: Meta };
export type ReviewKind = 'Submitted' | 'Assigned' | 'Review started' | 'Changes requested' | 'Resubmitted' | 'Approved' | 'Rejected' | 'Published' | 'Note';
export type ReviewEvent = { id: string; at: string; kind: ReviewKind; by: string; v: number; note?: string };
export type Assignment = { reviewerId: string; priority: 'Normal' | 'High' | 'Urgent'; due: string; note?: string; by: string; at: string };
export type Usage = { examId: string; v: number };
export type Question = {
  id: string; orgId: string; bankId: string; type: QType; title?: string; lang: string;
  industry: string; category: string; subcategory: string | null; domain: string | null;
  status: QStatus; authorId: string; reviewerId?: string; created: string; updated: string; notes?: string;
  versions: Version[]; review: ReviewEvent[]; assignment?: Assignment; usage: Usage[];
};
export type Bank = {
  id: string; orgId: string; name: string; desc: string; industry: string; category: string; subcategory: string | null; domains: string[];
  subjects: string[]; lang: string; difficulty: Difficulty[]; tags: string[]; status: 'Active' | 'Archived'; createdBy: string; created: string; updated: string;
  settings: { defaultDifficulty: Difficulty; contributors: 'all' | 'assigned'; reviewers: 1 | 2; selfReview: false; contributorIds: string[] };
};
export type Exam = { id: string; orgId: string; name: string; status: 'Published' | 'Draft'; published?: string; productId?: string };
export type ImportRec = { id: string; orgId: string; file: string; by: string; at: string; total: number; ok: number; failed: number; status: 'Completed' | 'Completed with errors' | 'Failed' | 'In progress' | 'Cancelled'; bankId: string; type: string };
export type Seed = { id: string; orgId?: string; bankId: string; type: QType; title?: string; status: QStatus; author: string; reviewer?: string; created: string; updated?: string; content: Content; meta: Partial<Meta> & { subject: string; topic: string };
  history?: { summary: string; content?: Partial<Content>; meta?: Partial<Meta>; status?: VStatus; created: string; approved?: string }[]; usage?: Usage[]; assignment?: Omit<Assignment, 'by' | 'at'>; notes?: string; rejectNote?: string; changesNote?: string; curSummary?: string };
export type ImportRow = { row: number; text: string; type: string; answer: string; subject: string; difficulty: string; marks: string; issues: { level: 'error' | 'warning' | 'duplicate'; msg: string; field: string }[] };
/* ---------------- question activity (dashboard feed) ---------------- */
export type QAct = { id: string; orgId: string; at: string; who: string; kind: 'created' | 'updated' | 'submitted' | 'approved' | 'rejected' | 'archived' | 'imported' | 'changes' | 'published'; text: string; ref?: string };

/* ---------------- seed dataset shapes ---------------- */
/** `QTYPES` · vendor/questions/qtypes.json */
export type QtypesSeed = { id: QType; label: string; short: string; icon: string; desc: string; example: string; auto: boolean }[];
/** `QSTATUSES` · vendor/questions/qstatuses.json */
export type QstatusesSeed = QStatus[];
/** `EXAMS` · vendor/questions/exams.json */
export type ExamsSeed = Exam[];
/** `BANKS0` · vendor/questions/banks.json */
export type BanksSeed = Bank[];
/** `AUTHORS` · vendor/questions/authors.json */
export type AuthorsSeed = Record<string, string[]>;
/** `REVIEWERS` · vendor/questions/reviewers.json */
export type ReviewersSeed = Record<string, string[]>;
/** `NAMES` · vendor/questions/names.json */
export type NamesSeed = Record<string, string>;
/** `TERMS` · vendor/questions/terms.json */
export type TermsSeed = [string, string, string, string][];
/** `GEN_STATUS` · vendor/questions/gen-status.json */
export type GenStatusSeed = QStatus[];
/** `REV` · vendor/questions/rev.json */
export type RevSeed = string[];
/** `QUESTIONS0` · vendor/questions/questions.json */
export type QuestionsSeed = Question[];
/** `DUPLICATES` · vendor/questions/duplicates.json */
export type DuplicatesSeed = Record<string, string>;
/** `IMPORTS0` · vendor/questions/imports.json */
export type ImportsSeed = ImportRec[];
/** `IMPORT_FILE` · vendor/questions/import-file.json */
export type ImportFileSeed = { name: string; size: string; type: string; rows: number; };
/** `SOURCE_COLUMNS` · vendor/questions/source-columns.json */
export type SourceColumnsSeed = string[];
/** `VCS_FIELDS` · vendor/questions/vcs-fields.json */
export type VcsFieldsSeed = { id: string; label: string; required?: boolean }[];
/** `AUTO_MAP` · vendor/questions/auto-map.json */
export type AutoMapSeed = Record<string, string>;
/** `IMPORT_ROWS` · vendor/questions/import-rows.json */
export type ImportRowsSeed = ImportRow[];
/** `TEMPLATES` · vendor/questions/templates.json */
export type TemplatesSeed = { type: QType; required: string[]; optional: string[] }[];
/** `QACTIVITY0` · vendor/questions/qactivity.json */
export type QactivitySeed = QAct[];
