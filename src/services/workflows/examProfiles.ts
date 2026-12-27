/* Exam profiles for entitlements (Workflow 1, 3 and 5): every entitlement can be started in the examination
   environment. Uses the approved M13 profiles, or for Northwind products the questions Northwind has approved in its
   own question bank (so questions created and approved in the Academy workspace are what the candidate answers). */
import { PRODUCTS, productAt } from '@/data/domain/marketplace';
import { PROFILES, type Item, type Profile } from '@/data/domain/examProfiles';
import { QUESTIONS0, type Question } from '@/data/domain/vendorQuestions';
import type { Entitlement } from '@/data/domain/candidate';
import { EXAMS0, elive, type Exam } from '@/data/domain/vendorExaminations';
import { readKeep } from './keepRepository';
import { buildRuntimeExam, examVersionFor } from '@/services/examRuntime';

type Opt = { text: string; correct: boolean };
const latest = (q: Question) => q.versions[q.versions.length - 1];

function examQuestionIds(examId: string): string[] {
  const ex = readKeep<Exam[]>('ven:exams', () => EXAMS0).find((x) => x.id === examId);
  const v = ex && (elive(ex) ?? ex.versions[ex.versions.length - 1]);
  return v ? v.cfg.items.map((i) => i.qid) : [];
}
function itemsFromAcademyQuestions(only?: string[]): Item[] {
  const qs = readKeep<Question[]>('ven:questions', () => QUESTIONS0);
  // an exam published with direct candidate access uses exactly its own selected questions, in exam order
  const sorted = only ? only.map((id) => qs.find((q) => q.id === id)).filter((q): q is Question => !!q && ['mcq', 'msq', 'tf'].includes(q.type))
    : (() => {
      const ok = qs.filter((q) => q.orgId === 'ORG-2001' && (q.status === 'Approved' || q.status === 'Published') && ['mcq', 'msq', 'tf'].includes(q.type));
      // newest first, so a question approved during the demo is part of the exam
      return [...ok].sort((a, b) => (b.updated > a.updated ? 1 : b.updated < a.updated ? -1 : 0)).slice(0, 12);
    })();
  return sorted.map((q, i): Item | null => {
    const c = latest(q).content; const opts = (c.options ?? []) as Opt[]; const why = { explanation: c.explanation || undefined, references: c.references?.length ? c.references : undefined };
    if (q.type === 'tf') return { ...why, n: i + 1, type: 'tf', text: c.text, key: !!c.tf, marks: 1 };
    if (!opts.length) return null;
    const keys = opts.map((o, k) => (o.correct ? k : -1)).filter((k) => k >= 0);
    return q.type === 'msq'
      ? { ...why, n: i + 1, type: 'msq', text: c.text, instructions: `Select ${keys.length} answers.`, select: keys.length, options: opts.map((o) => o.text), key: keys, marks: 1 }
      : { ...why, n: i + 1, type: 'mcq', text: c.text, options: opts.map((o) => o.text), key: keys[0] ?? 0, marks: 1 };
  }).filter((x): x is Item => !!x).map((x, i) => ({ ...x, n: i + 1 }));
}

/** Makes sure the M13 exam environment can run this entitlement. */
export function ensureProfile(e: Entitlement) {
  if (PROFILES.some((p) => p.entId === e.id)) return;
  const prod = productAt(e.productId, e.version?.v);
  // Blueprint initiative · M4: a product that delivers one Academy mock examination runs that examination version as configured
  if (prod?.examId && examProfile(e, prod.examId, prod.id)) return;
  const same = PROFILES.find((p) => p.productId === e.productId);
  if (same) { PROFILES.push({ ...same, entId: e.id }); return; }
  if (!prod || (prod.academyId !== 'v-northwind' && !prod.examId)) return; // other Academies: the approved M12 pre-exam screen is shown
  const base = PROFILES.find((p) => p.id === 'cma')!;
  const authored = itemsFromAcademyQuestions(prod.examId ? examQuestionIds(prod.examId) : undefined);
  if (!authored.length) return;
  const pr: Profile = { ...base, id: `nw-${e.id}`, productId: e.productId, entId: e.id, label: 'Free navigation · objective · automatic evaluation · questions from the Academy’s approved bank', authored, sectionNotes: prod.sections.map((s) => `${s.name} questions.`), prior: undefined };
  PROFILES.push(pr);
}

/** Builds the exam profile for an entitlement to an Academy mock examination through the runtime adapter: the pinned question
    versions, the examination's own navigation and scoring, and random draws seeded by the entitlement (refresh-safe). */
function examProfile(e: Entitlement, examId: string, productId: string): boolean {
  const ex = readKeep<Exam[]>('ven:exams', () => EXAMS0).find((x) => x.id === examId);
  const ver = ex && examVersionFor(ex, e.version?.v);
  if (!ex || !ver) return false;
  const qs = readKeep<Question[]>('ven:questions', () => QUESTIONS0);
  const rt = buildRuntimeExam(ver.cfg, qs, ex.orgId, e.id);
  if (!rt.items.length) return false;
  const base = PROFILES.find((p) => p.id === 'cma')!;
  const kind = rt.sections.some((s) => s.domainId) ? 'certification domains as sections' : `${rt.sections.length} section${rt.sections.length === 1 ? '' : 's'}`;
  PROFILES.push({
    ...base, id: `ex-${e.id}`, productId, version: ver.v, entId: e.id, prior: undefined,
    label: `${ex.id} v${ver.v} · ${ver.cfg.rules.navigation} navigation · ${kind} · ${rt.policy.evaluation === 'hybrid' ? 'some answers reviewed by the Academy' : 'automatic evaluation'}`,
    policy: { ...base.policy, ...rt.policy, calculator: 'Not specified by the Academy', references: 'No reference materials', fullscreen: false, scheduled: false, exit: 'warn', timerOnLeave: 'continues', resume: 'while-time-remains', confirmStart: true, unansweredAllowed: true, accommodations: 'None configured for this attempt' },
    scoring: rt.scoring, authored: rt.items, sectionNotes: rt.sections.map((s) => s.note),
  });
  return true;
}
