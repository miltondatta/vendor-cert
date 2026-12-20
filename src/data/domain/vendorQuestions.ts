/* VCS · Milestone 8 · Question Management — illustrative sample data.
   Questions belong to a vendor organization (Milestone 7 ORG ids) and a question bank; taxonomy ids come from the Milestone 5 Platform Admin taxonomy.
   Every question keeps an immutable list of versions: editing an approved/published question appends a new version; nothing is overwritten.
   Exam references are demonstration only — the Exam Builder arrives in a later milestone. */
/* Milestone 3: sample records are loaded from src/data/seed/vendor/questions/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Assignment, Bank, Content, Difficulty, EvalMethod, Exam, ImportRec, ImportRow, Meta, Opt, QAct, QStatus, QType, Question, ReviewEvent, ReviewKind, Rubric, Seed, Usage, VStatus, Version } from '@/types/vendorQuestions';
export type * from '@/types/vendorQuestions';
import { CATS } from '@/data/domain/vendorIdentity';

/* In this milestone the Question Bank module is available, so its permissions now take effect. */
const qbCat = CATS.find((c) => c.id === 'qb'); if (qbCat) qbCat.available = true;

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export const addDays = (d: string, n: number) => { const x = new Date(`${d.slice(0, 10)}T12:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
let seed = 924046848 /* continues after the records built into the JSON seed */;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };export const QTYPES: { id: QType; label: string; short: string; icon: string; desc: string; example: string; auto: boolean }[] = dataset('vendor/questions/qtypes');
export const qtype = (t: QType) => QTYPES.find((x) => x.id === t)!;export const QSTATUSES: QStatus[] = dataset('vendor/questions/qstatuses');export const cur = (q: Question) => q.versions[q.versions.length - 1];
export const liveVersion = (q: Question) => [...q.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Approved');
/* ---------------- exams (references only) ---------------- */
export const EXAMS: Exam[] = dataset('vendor/questions/exams');
export const examById = (id: string) => EXAMS.find((e) => e.id === id)!;

/* ---------------- question banks ---------------- */
export const BANKS0: Bank[] = dataset('vendor/questions/banks');

/* ---------------- people (Milestone 7 global users) ---------------- */
export const AUTHORS: Record<string, string[]> = dataset('vendor/questions/authors');
export const REVIEWERS: Record<string, string[]> = dataset('vendor/questions/reviewers');

/* ---------------- builders ---------------- */
const NAMES: Record<string, string> = dataset('vendor/questions/names');
export const personName = (id?: string) => (id ? NAMES[id] ?? id : '—');

/* ---------------- hand-written questions (all types) ---------------- */

/* ---------------- generated single-answer questions (cloud security glossary) ---------------- */
const TERMS: [string, string, string, string][] = dataset('vendor/questions/terms');
const GEN_STATUS: QStatus[] = dataset('vendor/questions/gen-status');
const REV = dataset('vendor/questions/rev');

export const QUESTIONS0: Question[] = dataset('vendor/questions/questions');
// Q-NW-1012 is intentionally a near-duplicate of the generated MFA question (duplicate indicator demo).
export const DUPLICATES: Record<string, string> = dataset('vendor/questions/duplicates');

/* ---------------- imports ---------------- */
export const IMPORTS0: ImportRec[] = dataset('vendor/questions/imports');

/* ---------------- import simulation fixture (screens 23–26) ---------------- */
export const IMPORT_FILE = dataset('vendor/questions/import-file');
export const SOURCE_COLUMNS = dataset('vendor/questions/source-columns');
export const VCS_FIELDS: { id: string; label: string; required?: boolean }[] = dataset('vendor/questions/vcs-fields');
export const AUTO_MAP: Record<string, string> = dataset('vendor/questions/auto-map');export const IMPORT_ROWS: ImportRow[] = dataset('vendor/questions/import-rows');
export const TEMPLATES: { type: QType; required: string[]; optional: string[] }[] = dataset('vendor/questions/templates');export const QACTIVITY0: QAct[] = dataset('vendor/questions/qactivity');
