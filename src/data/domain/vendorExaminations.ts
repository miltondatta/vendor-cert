/* VCS · Milestone 9 · Examination Management — illustrative sample data.
   Exams belong to a vendor organization (Milestone 7) and select questions from the Milestone 8 question banks.
   Every exam version pins exact question versions (immutable snapshots). Published versions are never edited; changes create a new version.
   Candidate results, attempts and products are demonstration figures only. */
/* Milestone 3: sample records are loaded from src/data/seed/vendor/examinations/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Access, Attempts, Availability, Basic, CertificationMeta, CfgX, Config, EAct, EStatus, EvalMethod, Evaluation, Exam, ExamType, Pool, Rules, Scoring, Section } from '@/types/vendorExaminations';
export type * from '@/types/vendorExaminations';
import { QUESTIONS0, liveVersion, type Question } from '@/data/domain/vendorQuestions';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
export const EXAM_TYPES: { id: ExamType; label: string; icon: string; desc: string; example: string }[] = dataset('vendor/examinations/exam-types');
export const examType = (t: ExamType) => EXAM_TYPES.find((x) => x.id === t)!;
export const ESTATUSES: EStatus[] = dataset('vendor/examinations/estatuses');
export const EVAL_METHODS: { id: EvalMethod; label: string; icon: string; desc: string; best: string }[] = dataset('vendor/examinations/eval-methods');
export const evalMethod = (m: EvalMethod) => EVAL_METHODS.find((x) => x.id === m)!;
export const READINESS_DISCLAIMER = 'Readiness estimates are practice indicators based on this examination’s configured evaluation method. They do not guarantee success in any official examination or certification.';
export const ecur = (e: Exam) => e.versions[e.versions.length - 1];
export const elive = (e: Exam) => [...e.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Scheduled');

/* ---------------- people ---------------- */
const NAMES: Record<string, string> = dataset('vendor/examinations/names');
export const pname = (id?: string) => (id ? NAMES[id] ?? id : '—');

/* ---------------- defaults ---------------- */
const uid = (p: string, i: number) => `${p}${i}`;
export const sec = (i: number, name: string, x: Partial<Section> = {}): Section => ({ id: uid('s', i), name, desc: '', count: 0, marks: 0, duration: null, mandatory: true, nav: 'free', diff: { Easy: 0, Medium: 0, Hard: 0 }, types: {}, source: [], instructions: '', ...x });
export const RULES0: Rules = dataset('vendor/examinations/rules');
export const EVAL0: Evaluation = dataset('vendor/examinations/eval');
export const SCORING0: Scoring = dataset('vendor/examinations/scoring');
export const AVAIL0: Availability = dataset('vendor/examinations/avail');
export const ATTEMPTS0: Attempts = dataset('vendor/examinations/attempts');
export const ACCESS0: Access = dataset('vendor/examinations/access');
export const POOL0: Pool = dataset('vendor/examinations/pool');

/* ---------------- question helpers (Milestone 8 data) ---------------- */
const Qs = QUESTIONS0;
const qById = (id: string) => Qs.find((q) => q.id === id)!;
const liveOf = (q: Question) => liveVersion(q);
/** Items from question ids, pinned to the latest approved/published version. */

const B = (name: string, code: string, short: string, type: ExamType, x: Partial<Basic> = {}): Basic => ({ name, code, short, desc: `${short} Built by Northwind Certification Co. for candidates preparing for the Cloud Security Associate credential.`, industry: 'it', category: 'it-cloud', subcategory: 'it-cloud-sec', domain: 'd-iam', lang: 'English', type, difficulty: 'Mixed', instructions: 'Read each question carefully. Choose the best answer. You can flag questions and return to them before submitting.', tags: [], ...x });
const cfg = (basic: Basic, x: CfgX): Config => ({ basic, multi: false, sections: [sec(1, 'All questions')], items: [], pool: POOL0, scoring: SCORING0, availability: AVAIL0, attempts: ATTEMPTS0, access: ACCESS0, eligibility: { mode: 'purchase', note: '' }, previewed: true, ...x, rules: { ...RULES0, ...x.rules }, evaluation: { ...EVAL0, ...x.evaluation } });
const syncSections = (c: Config): Config => ({ ...c, sections: c.sections.map((s) => { const it = c.items.filter((i) => i.sectionId === s.id); return it.length ? { ...s, count: it.length, marks: it.reduce((a, b) => a + b.marks, 0) } : s; }) });

let rv = 45 /* continues after the records built into the JSON seed */;

/* ---------------- EX-NW-01 · Full mock (section-based, published v2, v1 superseded) ---------------- */

/* ---------------- EX-NW-02 · Practice exam 2 (published v1, new draft v2) ---------------- */

/* ---------------- other Northwind exams ---------------- */

export const EXAMS0: Exam[] = dataset('vendor/examinations/exams');
/** Certification metadata of a Custom Certification examination (manual configuration, no blueprint). */
export const CUSTOM_CERTIFICATION: CertificationMeta = { creationMode: 'custom', certificationId: null, blueprintId: null, blueprintVersion: null, officialBlueprintSnapshot: null, mockConfigurationOverrides: null };
/** Certification metadata of any Config. Examinations saved before Milestone 2 have none and are Custom Certification examinations. */
export const certificationOf = (c: Config): CertificationMeta => c.certification ?? CUSTOM_CERTIFICATION;
export const isStandard = (c: Config) => certificationOf(c).creationMode === 'standard';
export const newConfig = (type: ExamType, b: Partial<Basic> = {}): Config => cfg({ ...B('', '', '', type, { desc: '', instructions: 'Read each question carefully and choose the best answer.' }), ...b }, { previewed: false, certification: CUSTOM_CERTIFICATION, eligibility: { mode: 'purchase', note: '' }, rules: { duration: type === 'practice' ? 30 : 60, timer: type !== 'practice', autoSubmit: type !== 'practice', navigation: type === 'timed' ? 'linear' : 'free' }, multi: type === 'section', sections: type === 'section' ? [sec(1, 'Section 1'), sec(2, 'Section 2')] : [sec(1, 'All questions')] });
export const EACT0: EAct[] = dataset('vendor/examinations/eact');
export { qById };
