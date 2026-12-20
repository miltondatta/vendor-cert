/* VCS · Milestone 9 · Examination Management — illustrative sample data.
   Exams belong to a vendor organization (Milestone 7) and select questions from the Milestone 8 question banks.
   Every exam version pins exact question versions (immutable snapshots). Published versions are never edited; changes create a new version.
   Candidate results, attempts and products are demonstration figures only. */
import { CATS } from '@/data/legacy/vendorIdentity';
import { QUESTIONS0, cur, liveVersion, type Difficulty, type QType, type Question } from '@/data/legacy/vendorQuestions';

for (const id of ['qb', 'exam']) { const c = CATS.find((x) => x.id === id); if (c) c.available = true; }

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';

/* ---------------- types ---------------- */
export type ExamType = 'fixed' | 'random' | 'section' | 'practice' | 'timed';
export const EXAM_TYPES: { id: ExamType; label: string; icon: string; desc: string; example: string }[] = [
  { id: 'fixed', label: 'Fixed Question Exam', icon: 'list', desc: 'Every candidate gets the same questions you select, in a set or shuffled order.', example: 'A 40-question end-of-course check.' },
  { id: 'random', label: 'Randomized Question Exam', icon: 'refresh', desc: 'Questions are drawn from a pool for each attempt, following the distribution you configure.', example: 'Draw 30 of 120 approved questions: 10 easy, 15 medium, 5 hard.' },
  { id: 'section', label: 'Section-Based Exam', icon: 'layers', desc: 'Separate sections with their own questions, marks and optional timing — like many certification exams.', example: 'Identity (20 q) · Data protection (20 q) · Operations (25 q).' },
  { id: 'practice', label: 'Practice Exam', icon: 'book', desc: 'Low-stakes practice with explanations shown after each answer and unlimited attempts.', example: 'Weekly 15-question topic practice.' },
  { id: 'timed', label: 'Timed Mock Exam', icon: 'clock', desc: 'Full-length timed simulation with strict navigation and auto-submit when time runs out.', example: '90-minute mock under exam conditions.' },
];
export const examType = (t: ExamType) => EXAM_TYPES.find((x) => x.id === t)!;
export type EStatus = 'Draft' | 'In Review' | 'Changes Requested' | 'Approved' | 'Published' | 'Scheduled' | 'Rejected' | 'Archived';
export const ESTATUSES: EStatus[] = ['Draft', 'In Review', 'Changes Requested', 'Approved', 'Published', 'Scheduled', 'Rejected', 'Archived'];
export type EVStatus = EStatus | 'Superseded';
export type EvalMethod = 'passfail' | 'percent' | 'weighted' | 'domain' | 'scaled' | 'rubric' | 'readiness' | 'hybrid';
export const EVAL_METHODS: { id: EvalMethod; label: string; icon: string; desc: string; best: string }[] = [
  { id: 'passfail', label: 'Pass/Fail', icon: 'check-circle', desc: 'Candidates pass when they reach a passing mark or percentage.', best: 'Short checks with one clear bar.' },
  { id: 'percent', label: 'Percentage-Based', icon: 'percent', desc: 'A percentage score with optional grade bands and rounding rules.', best: 'Practice exams and progress tracking.' },
  { id: 'weighted', label: 'Weighted Scoring', icon: 'scale', desc: 'Sections or domains count for different shares of the final score.', best: 'Section-based exams where some areas matter more.' },
  { id: 'domain', label: 'Domain-Based Scoring', icon: 'grid', desc: 'Separate scores per performance domain, each with its own threshold.', best: 'Diagnosing strengths and weaknesses.' },
  { id: 'scaled', label: 'Scaled Scoring', icon: 'sliders', desc: 'Converts raw marks to a reporting scale (for example 100–1000).', best: 'Mock exams that report on a familiar scale.' },
  { id: 'rubric', label: 'Rubric / Manual Evaluation', icon: 'edit', desc: 'Evaluators mark responses against weighted criteria.', best: 'Essays and scenario write-ups.' },
  { id: 'readiness', label: 'Readiness Estimate', icon: 'target', desc: 'Maps performance to readiness levels with feedback and recommendations.', best: 'Diagnostic and “am I ready?” checks.' },
  { id: 'hybrid', label: 'Hybrid Evaluation', icon: 'layers', desc: 'Combines objective scoring, domain weights, manual evaluation and readiness indicators.', best: 'Exams mixing auto-marked and essay questions.' },
];
export const evalMethod = (m: EvalMethod) => EVAL_METHODS.find((x) => x.id === m)!;
export const READINESS_DISCLAIMER = 'Readiness estimates are practice indicators based on this examination’s configured evaluation method. They do not guarantee success in any official examination or certification.';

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
export const ecur = (e: Exam) => e.versions[e.versions.length - 1];
export const elive = (e: Exam) => [...e.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Scheduled');

/* ---------------- people ---------------- */
const NAMES: Record<string, string> = { 'USR-10004': 'Amara Okafor', 'USR-10110': 'Ben Carter', 'USR-10105': 'Lucía Romero', 'USR-10011': 'Oliver Whitfield', 'USR-10013': 'Daniel Mensah', 'USR-10012': 'Priya Nair', 'USR-10111': 'Lena Brooks', 'USR-10112': 'Carlos Vega', 'USR-10101': 'Sophie Laurent' };
export const pname = (id?: string) => (id ? NAMES[id] ?? id : '—');

/* ---------------- defaults ---------------- */
const uid = (p: string, i: number) => `${p}${i}`;
export const sec = (i: number, name: string, x: Partial<Section> = {}): Section => ({ id: uid('s', i), name, desc: '', count: 0, marks: 0, duration: null, mandatory: true, nav: 'free', diff: { Easy: 0, Medium: 0, Hard: 0 }, types: {}, source: [], instructions: '', ...x });
export const RULES0: Rules = { duration: 90, navigation: 'free', prevNext: true, markReview: true, changeAnswers: true, randQ: false, randOpts: true, sectionInstr: true, showMarks: true, timer: true, autoSubmit: true };
export const EVAL0: Evaluation = {
  method: 'passfail', passPct: 70, passMarks: 0, minScore: 0, sectionPass: {}, rounding: 'nearest', decimals: 0,
  grades: [{ id: 'g1', label: 'Distinction', min: 85 }, { id: 'g2', label: 'Merit', min: 75 }, { id: 'g3', label: 'Pass', min: 70 }, { id: 'g4', label: 'Not yet', min: 0 }],
  sectionWeights: {}, domainWeights: {}, weightBasis: 'section',
  domains: [{ id: 'd1', name: 'Knowledge', weight: 30, threshold: 60, subjects: [] }, { id: 'd2', name: 'Practical Application', weight: 30, threshold: 60, subjects: [] }, { id: 'd3', name: 'Problem Solving', weight: 25, threshold: 55, subjects: [] }, { id: 'd4', name: 'Professional Practice', weight: 15, threshold: 50, subjects: [] }],
  scaleMin: 100, scaleMax: 1000, scalePass: 700, scaleMethod: 'linear', scaleNote: 'Scaled scores are an illustrative reporting scale for this practice exam only.',
  rubric: [{ id: 'r1', criterion: 'Technical accuracy', desc: 'Statements are correct and precise.', weight: 40 }, { id: 'r2', criterion: 'Completeness', desc: 'Covers every part of the prompt.', weight: 30 }, { id: 'r3', criterion: 'Reasoning', desc: 'Justifies choices and trade-offs.', weight: 20 }, { id: 'r4', criterion: 'Clarity', desc: 'Well organized and easy to follow.', weight: 10 }], rubricScale: 4, evaluatorNote: 'Mark each criterion independently. Add a short comment for any score below 2.',
  levels: [{ id: 'l1', label: 'Ready', min: 80, feedback: 'Strong across all domains.', recommendation: 'Take a final timed mock, then schedule your official exam when you feel confident.' }, { id: 'l2', label: 'Nearly ready', min: 65, feedback: 'Solid, with one or two weaker domains.', recommendation: 'Review the domains below 60% and retake this exam in 1–2 weeks.' }, { id: 'l3', label: 'Developing', min: 45, feedback: 'Foundations in place; several gaps.', recommendation: 'Work through the study guide chapters for each weak domain before retaking.' }, { id: 'l4', label: 'Getting started', min: 0, feedback: 'Early in preparation.', recommendation: 'Start with the topic practice exams before attempting full mocks.' }], domainReq: 60,
  hybrid: { objective: 60, domain: 25, manual: 15, readiness: true },
};
export const SCORING0: Scoring = { negative: false, penalty: 0.25, partial: true, msq: 'proportional', unanswered: 'zero', floorZero: true };
export const AVAIL0: Availability = { mode: 'immediate', start: '', end: '', tz: 'Europe/London (GMT)', enrollStart: '', enrollEnd: '', conditions: ['Candidate account verified'] };
export const ATTEMPTS0: Attempts = { max: 3, unlimited: false, retake: true, wait: 2, showPrevious: true, policy: 'best', release: 'immediate', releaseDate: '' };
export const ACCESS0: Access = { identity: false, accessCode: false, code: '', timeout: 30, browserWarning: true, period: 0, acknowledge: true };
export const POOL0: Pool = { banks: [], subjects: [], tags: [], types: [], draw: 0, diff: { Easy: 0, Medium: 0, Hard: 0 }, method: 'per-attempt', subjectDist: {} };

/* ---------------- question helpers (Milestone 8 data) ---------------- */
const Qs = QUESTIONS0;
const qById = (id: string) => Qs.find((q) => q.id === id)!;
const usedIn = (examId: string) => Qs.filter((q) => q.usage.some((u) => u.examId === examId)).map((q) => ({ q, v: q.usage.find((u) => u.examId === examId)!.v }));
const liveOf = (q: Question) => liveVersion(q);
/** Items from question ids, pinned to the latest approved/published version. */
const pick = (ids: string[], sectionOf: (q: Question) => string = () => 's1'): Item[] => ids.map(qById).filter((q) => q && liveOf(q)).map((q) => { const lv = liveOf(q)!; return { qid: q.id, v: lv.v, sectionId: sectionOf(q), marks: lv.meta.marks }; });
const bySubject = (map: Record<string, string>) => (q: Question) => map[cur(q).meta.subject] ?? 's1';

const B = (name: string, code: string, short: string, type: ExamType, x: Partial<Basic> = {}): Basic => ({ name, code, short, desc: `${short} Built by Northwind Certification Co. for candidates preparing for the Cloud Security Associate credential.`, industry: 'it', category: 'it-cloud', subcategory: 'it-cloud-sec', domain: 'd-iam', lang: 'English', type, difficulty: 'Mixed', instructions: 'Read each question carefully. Choose the best answer. You can flag questions and return to them before submitting.', tags: [], ...x });
type CfgX = Partial<Omit<Config, 'evaluation' | 'rules'>> & { evaluation?: Partial<Evaluation>; rules?: Partial<Rules> };
const cfg = (basic: Basic, x: CfgX): Config => ({ basic, multi: false, sections: [sec(1, 'All questions')], items: [], pool: POOL0, scoring: SCORING0, availability: AVAIL0, attempts: ATTEMPTS0, access: ACCESS0, eligibility: { mode: 'purchase', note: '' }, previewed: true, ...x, rules: { ...RULES0, ...x.rules }, evaluation: { ...EVAL0, ...x.evaluation } });
const syncSections = (c: Config): Config => ({ ...c, sections: c.sections.map((s) => { const it = c.items.filter((i) => i.sectionId === s.id); return it.length ? { ...s, count: it.length, marks: it.reduce((a, b) => a + b.marks, 0) } : s; }) });

let rv = 0;
const trail = (e: { authorId: string; reviewer?: string; versions: EVersion[] }): EReview[] => {
  const out: EReview[] = [];
  const E = (at: string, kind: EReviewKind, by: string, v: number, note?: string) => out.push({ id: `ER-${700 + ++rv}`, at, kind, by, v, note });
  e.versions.forEach((ver, i) => {
    if (i > 0) E(`${ver.created}T08:30`, 'New version', ver.authorId, ver.v, `Created v${ver.v} from v${ver.v - 1}`);
    if (ver.status === 'Draft') return;
    E(`${ver.created}T16:00`, i > 0 && ver.status !== 'In Review' ? 'Submitted' : 'Submitted', ver.authorId, ver.v);
    if (!e.reviewer) return;
    E(`${ver.created}T16:30`, 'Assigned', 'USR-10011', ver.v, `Assigned to ${pname(e.reviewer)}`);
    if (ver.status === 'In Review') return;
    E(`${ver.approved ?? ver.created}T09:10`, 'Review started', e.reviewer, ver.v);
    if (ver.status === 'Changes Requested') E(`${ver.approved ?? ver.created}T15:00`, 'Changes requested', e.reviewer, ver.v, 'Section 2 has no duration although the rules say sections are timed, and the passing threshold (60%) is lower than the other mocks (70%). Please align or explain.');
    if (ver.status === 'Rejected') E(`${ver.approved ?? ver.created}T15:00`, 'Rejected', e.reviewer, ver.v, 'Eight of the selected questions are still drafts and the exam duplicates the Full Mock. Please merge into the Full Mock instead.');
    if (['Approved', 'Published', 'Scheduled', 'Superseded'].includes(ver.status)) E(`${ver.approved ?? ver.created}T11:00`, 'Approved', e.reviewer, ver.v);
    if (ver.published) E(`${ver.published}T09:00`, 'Published', 'USR-10004', ver.v, ver.status === 'Scheduled' ? 'Scheduled for 10 Jan 2027' : undefined);
  });
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
};
type Seed = { id: string; orgId?: string; status: EStatus; author: string; reviewer?: string; created: string; versions: Omit<EVersion, 'authorId' | 'reviewerId'>[]; assignment?: Omit<EAssignment, 'by' | 'at'>; perf?: Perf; products?: string[] };
const mk = (s: Seed): Exam => {
  const versions = s.versions.map((v) => ({ ...v, authorId: s.author, reviewerId: ['Draft', 'In Review'].includes(v.status) ? undefined : s.reviewer, cfg: syncSections(v.cfg) }));
  const last = versions[versions.length - 1];
  return { id: s.id, orgId: s.orgId ?? 'ORG-2001', status: s.status, authorId: s.author, created: s.created, updated: last.created, versions, review: trail({ authorId: s.author, reviewer: s.reviewer, versions }), assignment: s.assignment ? { ...s.assignment, by: 'USR-10011', at: `${last.created}T16:30` } : undefined, perf: s.perf, products: s.products ?? [] };
};

/* ---------------- EX-NW-01 · Full mock (section-based, published v2, v1 superseded) ---------------- */
const nw01Sections = [sec(1, 'Identity & access', { desc: 'Authentication, authorization and least privilege.', duration: 50, instructions: 'Answer all questions in this section before moving on.' }), sec(2, 'Data protection', { desc: 'Encryption, key management and data handling.', duration: 40 }), sec(3, 'Network security & operations', { desc: 'Network controls, monitoring and incident response.', duration: 40 })];
const nw01Map = bySubject({ 'Identity & access': 's1', 'Data protection': 's2', Compliance: 's3', 'Network security': 's3', Governance: 's3', 'Zero Trust': 's3', Resilience: 's3', Architecture: 's3' });
const nw01Items: Item[] = usedIn('EX-NW-01').map(({ q, v }) => ({ qid: q.id, v, sectionId: nw01Map(q), marks: q.versions.find((x) => x.v === v)!.meta.marks }));
const NW01v2 = cfg(B('Cloud Security Associate – Full Mock Examination', 'CSA-MOCK-01', 'A full-length mock of the Cloud Security Associate exam across three domains.', 'section', { difficulty: 'Mixed', tags: ['csa', 'mock'] }),
  { multi: true, sections: nw01Sections, items: nw01Items, rules: { duration: 130, navigation: 'section' }, evaluation: { method: 'domain', passPct: 70, sectionWeights: { s1: 40, s2: 35, s3: 25 }, domains: EVAL0.domains.map((d, i) => ({ ...d, subjects: [['Identity & access'], ['Data protection'], ['Network security', 'Compliance'], ['Governance']][i] })) }, availability: { ...AVAIL0, mode: 'immediate', start: '2026-09-14T09:00' }, attempts: { ...ATTEMPTS0, max: 3 } });
const NW01v1: Config = { ...NW01v2, items: nw01Items.slice(0, -3).map((i) => (i.qid === 'Q-NW-1001' ? { ...i, v: 1 } : i)), rules: { ...NW01v2.rules, duration: 120 }, evaluation: { ...NW01v2.evaluation, method: 'passfail', passPct: 65 }, basic: { ...NW01v2.basic, instructions: 'Choose the best answer for each question.' } };

/* ---------------- EX-NW-02 · Practice exam 2 (published v1, new draft v2) ---------------- */
const nw02Items: Item[] = usedIn('EX-NW-02').map(({ q, v }) => ({ qid: q.id, v, sectionId: 's1', marks: q.versions.find((x) => x.v === v)!.meta.marks }));
const NW02v1 = cfg(B('Cloud Security Associate – Practice Exam 2', 'CSA-PRAC-02', 'Untimed practice with explanations after each answer.', 'practice', { difficulty: 'Medium', tags: ['csa', 'practice'] }), { items: nw02Items, rules: { duration: 60, timer: false, autoSubmit: false, randQ: true }, evaluation: { method: 'percent', passPct: 70 }, attempts: { ...ATTEMPTS0, unlimited: true, wait: 0, policy: 'latest' } });
const NW02v2: Config = { ...NW02v1, items: [...nw02Items.map((i) => (i.qid === 'Q-NW-1001' ? { ...i, v: 3 } : i)), ...pick(['Q-NW-1003', 'Q-NW-1018'])], basic: { ...NW02v1.basic, short: 'Untimed practice with explanations after each answer — now including encryption and residency questions.' } };

/* ---------------- other Northwind exams ---------------- */
const elig = (bank: string[], n: number) => Qs.filter((q) => bank.includes(q.bankId) && liveOf(q) && q.status !== 'Archived').slice(0, n).map((q) => q.id);
const NW03 = cfg(B('Zero Trust Readiness Check', 'ZT-READY-01', 'A randomized diagnostic that estimates readiness for Zero Trust design questions.', 'random', { domain: 'd-iam', tags: ['zero-trust', 'diagnostic'] }),
  { pool: { ...POOL0, banks: ['QB-101', 'QB-102'], draw: 12, diff: { Easy: 5, Medium: 5, Hard: 2 }, method: 'per-attempt', subjectDist: { 'Identity & access': 6, 'Zero Trust': 3, 'Network security': 3 } }, sections: [sec(1, 'Drawn questions', { count: 12, marks: 12 })], rules: { duration: 25 }, evaluation: { method: 'readiness' }, previewed: false });
const NW04 = cfg(B('Data Protection – Timed Mock', 'CSA-DP-TM', 'A 45-minute timed mock focused on encryption and key management.', 'timed', { domain: 'd-dp', difficulty: 'Medium', tags: ['data-protection', 'timed'] }), { items: pick(elig(['QB-104', 'QB-101'], 10)), rules: { duration: 45, navigation: 'free', changeAnswers: true }, evaluation: { method: 'passfail', passPct: 70 }, availability: { ...AVAIL0, mode: 'scheduled', start: '2027-01-05T09:00', end: '2027-06-30T23:59' } });
const NW05 = cfg(B('Cloud Compliance Practitioner – Mock Exam', 'CCP-MOCK-01', 'Shared responsibility, audit evidence and data residency.', 'fixed', { domain: 'd-cc', difficulty: 'Medium', tags: ['compliance'] }), { items: pick(elig(['QB-105'], 8)), rules: { duration: 40 }, evaluation: { method: 'percent', passPct: 70 } });
const NW06 = cfg(B('Identity & Access – Quick Practice', 'IAM-QP-01', 'Fifteen-minute identity and access practice set.', 'practice', { difficulty: 'Easy', tags: ['iam', 'practice'] }), { items: pick(elig(['QB-101'], 8)), rules: { duration: 15, timer: false, autoSubmit: false }, evaluation: { method: 'passfail', passPct: 60 }, availability: { ...AVAIL0, mode: 'scheduled', start: '2027-01-10T09:00', end: '2027-12-31T23:59', enrollStart: '2026-12-20T00:00', enrollEnd: '2027-12-15T23:59' } });
const nw07s = [sec(1, 'Architecture scenarios', { desc: 'Scenario-based design questions.', duration: 40 }), sec(2, 'Recovery planning', { desc: 'Recovery objectives and strategies.', duration: null, mandatory: false })];
const NW07 = cfg(B('Resilience Architecture – Case Exam', 'RES-CASE-01', 'Case-based exam on availability, recovery objectives and failure design.', 'section', { category: 'it-cloud', subcategory: 'it-cloud-arch', domain: 'd-res', difficulty: 'Hard', tags: ['resilience'] }),
  { multi: true, sections: nw07s, items: pick(elig(['QB-103', 'QB-101'], 8), (q) => (q.bankId === 'QB-103' ? 's2' : 's1')), rules: { duration: 70, navigation: 'section' }, evaluation: { method: 'scaled', passPct: 60, scalePass: 650, sectionWeights: { s1: 60, s2: 40 } } });
const NW08 = cfg(B('Network Security Final (2019 programme)', 'NS-2019-FIN', 'Retired final exam from the 2019 programme.', 'fixed', { category: 'it-net', subcategory: '', domain: '', tags: ['legacy'] }), { items: pick(['Q-NW-1009', 'Q-NW-1016']), rules: { duration: 60 } });
const NW09 = cfg(B('Cloud Security Associate – Diagnostic', '', '', 'fixed', { desc: '', instructions: '', domain: '' }), { items: pick(['Q-NW-1001', 'Q-NW-1003']).concat([{ qid: 'Q-NW-1012', v: 1, sectionId: 's1', marks: 1 }, { qid: 'Q-NW-1004', v: 1, sectionId: 's1', marks: 1 }]), rules: { duration: 0 }, evaluation: { method: 'weighted', sectionWeights: { s1: 90 } }, availability: { ...AVAIL0, mode: 'scheduled', start: '2027-02-01T09:00', end: '2027-01-15T17:00' }, previewed: false });
const NW10 = cfg(B('Zero Trust Architect – Mock', 'ZTA-MOCK-01', 'Mock exam for Zero Trust architecture.', 'fixed', { tags: ['zero-trust'] }), { items: pick(elig(['QB-102'], 4)).concat(['Q-NW-1013', 'Q-NW-1014'].map((id) => ({ qid: id, v: 1, sectionId: 's1', marks: 2 }))), rules: { duration: 30 } });
const NW11 = cfg(B('Access Design – Written Assessment', 'IAM-ESSAY-01', 'A written assessment marked against a rubric.', 'fixed', { difficulty: 'Hard', tags: ['essay'] }), { items: [{ qid: 'Q-NW-1001', v: 2, sectionId: 's1', marks: 1 } as Item].concat(pick(['Q-NW-1018', 'Q-NW-1006'])), rules: { duration: 45 }, evaluation: { method: 'rubric' }, attempts: { ...ATTEMPTS0, release: 'after-review' }, previewed: false });
const AT01 = cfg(B('Structural Engineering – Practice Examination', 'SE-PRAC-01', 'Practice examination on beams, supports and materials.', 'practice', { industry: 'eng', category: 'e-struct', subcategory: '', domain: '', difficulty: 'Medium', desc: 'Practice examination on beams, supports and materials for Atlas Engineering candidates.' }), { items: usedIn('EX-AT-01').map(({ q, v }) => ({ qid: q.id, v, sectionId: 's1', marks: cur(q).meta.marks })).concat(pick(['Q-AT-2002'])), rules: { duration: 30 }, evaluation: { method: 'percent' } });

const PERF = (attempts: number, avg: number, passRate: number, sections: [string, number][]): Perf => ({ attempts, candidates: Math.round(attempts * 0.72), avg, passRate, sections: sections.map(([name, a]) => ({ name, avg: a })) });
export const EXAMS0: Exam[] = [
  mk({ id: 'EX-NW-01', status: 'Published', author: 'USR-10004', reviewer: 'USR-10110', created: '2026-05-12', products: ['Cloud Security Associate – Full Mock Examination', 'Cloud Security Associate – 3 Practice Exams Bundle'], perf: PERF(1284, 71.4, 63, [['Identity & access', 74], ['Data protection', 69], ['Network security & operations', 70]]),
    versions: [{ v: 1, status: 'Superseded', created: '2026-05-12', approved: '2026-05-28', published: '2026-06-01', summary: 'Initial version', cfg: NW01v1 }, { v: 2, status: 'Published', created: '2026-09-02', approved: '2026-09-10', published: '2026-09-14', summary: 'Added three operations questions, longer duration, domain-based scoring and 70% pass mark', cfg: NW01v2 }] }),
  mk({ id: 'EX-NW-02', status: 'Draft', author: 'USR-10004', reviewer: 'USR-10110', created: '2026-10-01', products: ['Cloud Security Associate – 3 Practice Exams Bundle'], perf: PERF(2310, 68.2, 58, [['All questions', 68]]),
    versions: [{ v: 1, status: 'Published', created: '2026-10-01', approved: '2026-10-15', published: '2026-10-20', summary: 'Initial version', cfg: NW02v1 }, { v: 2, status: 'Draft', created: '2026-12-16', summary: 'Update Q-NW-1001 to v3 and add two new questions', cfg: NW02v2 }] }),
  mk({ id: 'EX-NW-03', status: 'Draft', author: 'USR-10105', created: '2026-12-01', versions: [{ v: 1, status: 'Draft', created: '2026-12-01', summary: 'Initial version', cfg: NW03 }] }),
  mk({ id: 'EX-NW-04', status: 'In Review', author: 'USR-10004', reviewer: 'USR-10110', created: '2026-12-10', assignment: { reviewerId: 'USR-10110', priority: 'High', due: '2026-12-21', note: 'Needed for the January launch.' }, versions: [{ v: 1, status: 'In Review', created: '2026-12-15', summary: 'Initial version', cfg: NW04 }] }),
  mk({ id: 'EX-NW-05', status: 'Approved', author: 'USR-10110', reviewer: 'USR-10004', created: '2026-11-20', versions: [{ v: 1, status: 'Approved', created: '2026-11-28', approved: '2026-12-04', summary: 'Initial version', cfg: NW05 }] }),
  mk({ id: 'EX-NW-06', status: 'Scheduled', author: 'USR-10105', reviewer: 'USR-10004', created: '2026-11-02', products: ['Identity & Access Quick Practice (planned)'], versions: [{ v: 1, status: 'Scheduled', created: '2026-11-25', approved: '2026-12-01', published: '2026-12-02', summary: 'Initial version', cfg: NW06 }] }),
  mk({ id: 'EX-NW-07', status: 'Changes Requested', author: 'USR-10105', reviewer: 'USR-10110', created: '2026-11-15', versions: [{ v: 1, status: 'Changes Requested', created: '2026-12-08', approved: '2026-12-11', summary: 'Initial version', cfg: NW07 }] }),
  mk({ id: 'EX-NW-08', status: 'Archived', author: 'USR-10011', reviewer: 'USR-10004', created: '2019-05-10', versions: [{ v: 1, status: 'Archived', created: '2019-05-10', approved: '2019-05-20', published: '2019-06-01', summary: 'Initial version', cfg: NW08 }] }),
  mk({ id: 'EX-NW-09', status: 'Draft', author: 'USR-10105', created: '2026-12-17', versions: [{ v: 1, status: 'Draft', created: '2026-12-17', summary: 'Initial version', cfg: NW09 }] }),
  mk({ id: 'EX-NW-10', status: 'Rejected', author: 'USR-10105', reviewer: 'USR-10004', created: '2026-11-05', versions: [{ v: 1, status: 'Rejected', created: '2026-11-18', approved: '2026-11-22', summary: 'Initial version', cfg: NW10 }] }),
  mk({ id: 'EX-NW-11', status: 'Draft', author: 'USR-10004', created: '2026-12-12', versions: [{ v: 1, status: 'Draft', created: '2026-12-12', summary: 'Initial version', cfg: NW11 }] }),
  mk({ id: 'EX-AT-01', orgId: 'ORG-2003', status: 'Published', author: 'USR-10112', reviewer: 'USR-10111', created: '2026-05-10', perf: PERF(412, 66, 55, [['All questions', 66]]), versions: [{ v: 1, status: 'Published', created: '2026-05-20', approved: '2026-05-28', published: '2026-06-02', summary: 'Initial version', cfg: AT01 }] }),
];
export const newConfig = (type: ExamType, b: Partial<Basic> = {}): Config => cfg({ ...B('', '', '', type, { desc: '', instructions: 'Read each question carefully and choose the best answer.' }), ...b }, { previewed: false, eligibility: { mode: 'purchase', note: '' }, rules: { duration: type === 'practice' ? 30 : 60, timer: type !== 'practice', autoSubmit: type !== 'practice', navigation: type === 'timed' ? 'linear' : 'free' }, multi: type === 'section', sections: type === 'section' ? [sec(1, 'Section 1'), sec(2, 'Section 2')] : [sec(1, 'All questions')] });

/* ---------------- activity ---------------- */
export type EAct = { id: string; orgId: string; at: string; who: string; kind: 'created' | 'questions' | 'evaluation' | 'submitted' | 'approved' | 'published' | 'version' | 'changes' | 'rejected' | 'archived'; text: string; ref?: string };
export const EACT0: EAct[] = [
  { id: 'EA-301', orgId: 'ORG-2001', at: '2026-12-17T15:20', who: 'Lucía Romero', kind: 'created', text: 'created EX-NW-09 Cloud Security Associate – Diagnostic', ref: 'EX-NW-09' },
  { id: 'EA-300', orgId: 'ORG-2001', at: '2026-12-16T10:05', who: 'Amara Okafor', kind: 'version', text: 'created version 2 of EX-NW-02 Practice Exam 2', ref: 'EX-NW-02' },
  { id: 'EA-299', orgId: 'ORG-2001', at: '2026-12-16T10:30', who: 'Amara Okafor', kind: 'questions', text: 'added 2 questions to EX-NW-02 v2', ref: 'EX-NW-02' },
  { id: 'EA-298', orgId: 'ORG-2001', at: '2026-12-15T16:00', who: 'Amara Okafor', kind: 'submitted', text: 'submitted EX-NW-04 Data Protection – Timed Mock for review', ref: 'EX-NW-04' },
  { id: 'EA-297', orgId: 'ORG-2001', at: '2026-12-12T11:40', who: 'Amara Okafor', kind: 'evaluation', text: 'set rubric evaluation on EX-NW-11', ref: 'EX-NW-11' },
  { id: 'EA-296', orgId: 'ORG-2001', at: '2026-12-11T15:00', who: 'Ben Carter', kind: 'changes', text: 'requested changes on EX-NW-07', ref: 'EX-NW-07' },
  { id: 'EA-295', orgId: 'ORG-2001', at: '2026-12-04T11:00', who: 'Amara Okafor', kind: 'approved', text: 'approved EX-NW-05 Cloud Compliance Practitioner – Mock', ref: 'EX-NW-05' },
  { id: 'EA-294', orgId: 'ORG-2001', at: '2026-12-02T09:00', who: 'Amara Okafor', kind: 'published', text: 'scheduled EX-NW-06 for 10 Jan 2027', ref: 'EX-NW-06' },
  { id: 'EA-293', orgId: 'ORG-2001', at: '2026-11-22T15:00', who: 'Amara Okafor', kind: 'rejected', text: 'rejected EX-NW-10 Zero Trust Architect – Mock', ref: 'EX-NW-10' },
  { id: 'EA-201', orgId: 'ORG-2003', at: '2026-06-02T09:00', who: 'Lena Brooks', kind: 'published', text: 'published EX-AT-01', ref: 'EX-AT-01' },
];
export { qById };
