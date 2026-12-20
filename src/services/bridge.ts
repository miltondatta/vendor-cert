/* VCS Interactive Prototype · cross-module demonstration flows.
   Connects the approved modules through the demo store (browser state only):
   - a confirmed public-marketplace order creates the purchase record and exam entitlement in the buyer's Candidate workspace;
   - every candidate entitlement gets an exam profile for the M13 exam environment (approved M13 profiles, or Northwind's own
     approved M8 questions for Northwind products, so vendor-authored questions are what the candidate answers);
   - corporate assignments for Farah appear in her Candidate workspace, and her attempts flow back to corporate monitoring;
   - products a vendor publishes in the Vendor Portal appear in the public marketplace catalogue. */
import { quoteFor, type CartLine } from '@/features/marketplace/market/components';
import { CERTS, PRODUCTS, type Product as MProduct } from '@/data/domain/marketplace';
import { ENTITLEMENTS0, ORDERS0, addDays, productOf, versionOf, type CandidateId, type Entitlement, type Order } from '@/data/domain/candidate';
import { PROFILES, type Item, type Profile } from '@/data/domain/examProfiles';
import { FARAH_ENT, ORG0, buildInventory, type Assignment, type Unit } from '@/data/domain/corporate';
import { assignmentsFromAttempts, orgEnts, unitsFromAttempts } from '@/features/corporate/CorporateWorkspace';
import { QUESTIONS0, type Question } from '@/data/domain/vendorQuestions';
import { PRODUCTS0 as VPRODUCTS0, type Product as VProduct } from '@/data/domain/vendorCommerce';
import { EXAMS0, elive, type Exam } from '@/data/domain/vendorExaminations';
import { demo } from '@/services/demoStore';

const DAY = '2026-12-18';
const AT = '2026-12-18T10:35';

/* ---------------- candidate purchases ---------------- */
const candKey = (cid: CandidateId, k: string) => `cand:${cid}:${k}`;
const candEnts = (cid: CandidateId) => (demo.get(candKey(cid, 'ents')) as Entitlement[] | undefined) ?? ENTITLEMENTS0[cid];
const candOrders = (cid: CandidateId) => (demo.get(candKey(cid, 'orders')) as Order[] | undefined) ?? ORDERS0[cid];

/** Simulated order → purchase record + one entitlement per product (same shapes the M12 checkout creates). */
export function recordCandidatePurchase(cid: CandidateId, lines: CartLine[]) {
  if (!lines.length) return null;
  const orders = candOrders(cid); const ents = candEnts(cid);
  const n = orders.length + 1; const oid = `ORD-C-6122${10 + n}`;
  const q = quoteFor(lines, null, null);
  const order: Order = {
    id: oid, at: AT, lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, price: productOf(l.productId).price })),
    subtotal: q.subtotal, discount: q.discount, tax: q.tax, taxNote: q.taxNote, total: q.total, status: q.total === 0 ? 'Free' : 'Paid',
    method: 'Card •• 42 (simulated, public marketplace checkout)', ref: `SIM-${oid.slice(-4)}`,
  };
  const fresh: Entitlement[] = lines.map((l, i) => {
    const p = productOf(l.productId); const ver = versionOf(p.id);
    return { id: `ENT-308${String(10 + n * 3 + i)}`, productId: p.id, orderId: oid, source: 'Purchase', purchased: DAY, expires: addDays(DAY, p.accessDays), version: { id: ver.id, v: ver.v }, attempts: p.attempts, history: [], lastAccess: AT };
  });
  demo.set(candKey(cid, 'orders'), [order, ...orders]);
  demo.set(candKey(cid, 'ents'), [...fresh, ...ents]);
  demo.set(`bridge:lastPurchase:${cid}`, { entId: fresh[0].id, orderId: oid });
  fresh.forEach(ensureProfile);
  return { order, ents: fresh };
}

/* ---------------- exam profiles ---------------- */
type Opt = { text: string; correct: boolean };
const latest = (q: Question) => q.versions[q.versions.length - 1];
function itemsFromVendorQuestions(): Item[] {
  const qs = (demo.get('ven:questions') as Question[] | undefined) ?? QUESTIONS0;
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

/* ---------------- corporate ⇄ employee (Farah) ---------------- */
const corp = <T,>(k: string, seed: () => T) => (demo.get(`corp:${k}`) as T | undefined) ?? seed();
let inv: ReturnType<typeof buildInventory> | null = null;
const seedInv = () => (inv ??= buildInventory());

/** Before Farah's Candidate workspace opens: her organization-assigned exams are present once, linked by entitlement id. */
export function syncEmployeeEntitlements() {
  const assignments = corp<Assignment[]>('assignments', () => seedInv().assignments);
  const org = corp<{ name: string }>('org', () => ORG0);
  const prev = candEnts('farah');
  const own = prev.filter((e) => e.source !== 'Organization');
  const assigned = orgEnts(assignments, org.name, prev);
  demo.set(candKey('farah', 'ents'), [...assigned, ...own]);
  [...assigned, ...own].forEach(ensureProfile);
}
/** Before the Corporate workspace opens: Farah's attempts update the assignment and entitlement-unit records. */
export function syncCorporateFromAttempts() {
  const ents = demo.get(candKey('farah', 'ents')) as Entitlement[] | undefined;
  if (!ents) return;
  const assignments = corp<Assignment[]>('assignments', () => seedInv().assignments);
  const units = corp<Unit[]>('units', () => seedInv().units);
  demo.set('corp:assignments', assignmentsFromAttempts(assignments, ents));
  demo.set('corp:units', unitsFromAttempts(units, assignments, ents));
}
/** Entitlements of the candidate about to be shown, each with an exam profile. */
export function prepareCandidate(cid: CandidateId) {
  if (cid === 'farah') syncEmployeeEntitlements();
  candEnts(cid).forEach(ensureProfile);
}
export { FARAH_ENT };

/* ---------------- vendor-published products → marketplace ---------------- */
const VENDOR_OF: Record<string, string> = { 'ORG-2001': 'v-northwind', 'ORG-2003': 'v-atlas' };
const seededPublished = new Set(VPRODUCTS0.filter((p) => p.listing.status === 'Published').map((p) => p.id));
const added = new Set<string>();
const examSize = (exams: Exam[], ref?: { examId: string }) => {
  const ex = ref && exams.find((e) => e.id === ref.examId); const v = ex && (elive(ex) ?? ex.versions[ex.versions.length - 1]);
  const cfg = v?.cfg as { questions?: number; duration?: number; minutes?: number } | undefined;
  return { questions: cfg?.questions ?? 65, duration: cfg?.duration ?? cfg?.minutes ?? 90 };
};
/** Products whose listing was published during the demo are added to the shared catalogue (USD prices only; no conversion is invented). */
export function syncVendorListings() {
  const vps = demo.get('ven:products') as VProduct[] | undefined;
  for (const id of added) { const i = PRODUCTS.findIndex((p) => p.id === id); if (i >= 0) PRODUCTS.splice(i, 1); }
  added.clear();
  if (!vps) return;
  const exams = (demo.get('ven:exams') as Exam[] | undefined) ?? EXAMS0;
  for (const v of vps) {
    if (v.archived || v.listing.status !== 'Published' || seededPublished.has(v.id)) continue;
    const vendorId = VENDOR_OF[v.orgId]; if (!vendorId || v.pricing.currency !== 'USD') continue;
    const id = `p-${v.id.toLowerCase()}`; if (PRODUCTS.some((p) => p.id === id)) continue;
    const size = examSize(exams, v.exams[0]);
    const mp: MProduct = {
      id, title: v.listing.title || v.name, certId: CERTS.some((c) => c.id === v.certId) ? v.certId : 'c-csa', vendorId,
      type: v.type === 'bundle' ? 'Practice bundle' : v.type === 'practice' ? 'Question set' : 'Mock examination',
      questions: size.questions, duration: size.duration, languages: ['English'], price: v.pricing.free ? 0 : v.pricing.sale ?? v.pricing.base, currency: 'USD',
      difficulty: v.difficulty, availability: 'Available', added: DAY, popularity: 1, sections: [{ name: v.domain || 'General', weight: 100 }],
      questionTypes: ['Multiple choice'], attempts: 3, accessDays: 90, includes: [...v.listing.features.slice(0, 3), 'Published from the Vendor Portal in this prototype session'], couponEligible: false,
    };
    PRODUCTS.push(mp); added.add(id);
  }
}
