/* Exam profiles for entitlements (Workflow 1, 3 and 5): every entitlement can be started in the examination
   environment. Uses the approved M13 profiles, or for Northwind products the questions Northwind has approved in its
   own question bank (so questions created and approved in the Vendor workspace are what the candidate answers). */
import { PRODUCTS } from '@/data/domain/marketplace';
import { PROFILES, type Item, type Profile } from '@/data/domain/examProfiles';
import { QUESTIONS0, type Question } from '@/data/domain/vendorQuestions';
import type { Entitlement } from '@/data/domain/candidate';
import { readKeep } from './keepRepository';

type Opt = { text: string; correct: boolean };
const latest = (q: Question) => q.versions[q.versions.length - 1];

function itemsFromVendorQuestions(): Item[] {
  const qs = readKeep<Question[]>('ven:questions', () => QUESTIONS0);
  const ok = qs.filter((q) => q.orgId === 'ORG-2001' && (q.status === 'Approved' || q.status === 'Published') && ['mcq', 'msq', 'tf'].includes(q.type));
  // newest first, so a question approved during the demo is part of the exam
  const sorted = [...ok].sort((a, b) => (b.updated > a.updated ? 1 : b.updated < a.updated ? -1 : 0)).slice(0, 12);
  return sorted.map((q, i): Item | null => {
    const c = latest(q).content; const opts = (c.options ?? []) as Opt[];
    if (q.type === 'tf') return { n: i + 1, type: 'tf', text: c.text, key: !!c.tf, marks: 1 };
    if (!opts.length) return null;
    const keys = opts.map((o, k) => (o.correct ? k : -1)).filter((k) => k >= 0);
    return q.type === 'msq'
      ? { n: i + 1, type: 'msq', text: c.text, instructions: `Select ${keys.length} answers.`, select: keys.length, options: opts.map((o) => o.text), key: keys, marks: 1 }
      : { n: i + 1, type: 'mcq', text: c.text, options: opts.map((o) => o.text), key: keys[0] ?? 0, marks: 1 };
  }).filter((x): x is Item => !!x).map((x, i) => ({ ...x, n: i + 1 }));
}

/** Makes sure the M13 exam environment can run this entitlement. */
export function ensureProfile(e: Entitlement) {
  if (PROFILES.some((p) => p.entId === e.id)) return;
  const same = PROFILES.find((p) => p.productId === e.productId);
  if (same) { PROFILES.push({ ...same, entId: e.id }); return; }
  const prod = PRODUCTS.find((p) => p.id === e.productId);
  if (prod?.vendorId !== 'v-northwind') return; // other vendors: the approved M12 pre-exam screen is shown
  const base = PROFILES.find((p) => p.id === 'cma')!;
  const authored = itemsFromVendorQuestions();
  if (!authored.length) return;
  const pr: Profile = { ...base, id: `nw-${e.id}`, productId: e.productId, entId: e.id, label: 'Free navigation · objective · automatic evaluation · questions from Northwind’s approved bank', authored, sectionNotes: prod.sections.map((s) => `${s.name} questions.`), prior: undefined };
  PROFILES.push(pr);
}
