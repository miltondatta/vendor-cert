/* VCS · cross-workspace synchronisation (Milestone 5). Connects the approved modules; all data stays in the browser.
   The business workflows themselves live in src/services/workflows; this file runs the synchronisation steps the
   unified app calls before a workspace opens, and the Academy-listing → marketplace catalogue link:
   - a confirmed public-marketplace order creates the order, exam entitlements and platform transactions
     (workflows/purchases.ts; no duplicate access is sold);
   - every candidate entitlement gets an exam profile for the exam environment (workflows/examProfiles.ts);
   - corporate assignments for Farah appear in her Candidate workspace, and her attempts flow back to corporate monitoring;
   - products an Academy publishes appear in the public marketplace and in the finance catalogue;
   - Academy applications and product listings go to Platform Admin review and the decisions come back (workflows/reviews.ts). */
import type { CartLine } from '@/features/marketplace/market/components';
import { ACADEMIES, CERTS, PRODUCTS, TAXONOMY, findPath, holdProduct, type Product as MProduct, type TaxNode } from '@/data/domain/marketplace';
import { examProductId, isDirectAccess } from '@/services/examAccess';
import type { CandidateId, Entitlement } from '@/data/domain/candidate';
import { PRODUCTS6, type ProductType } from '@/data/domain/platformFinance';
import { FARAH_ENT, ORG0, buildInventory, type Assignment, type Unit } from '@/data/domain/corporate';
import { assignmentsFromAttempts, orgEnts, unitsFromAttempts } from '@/features/corporate/sync';
import { PRODUCTS0 as VPRODUCTS0, type Product as VProduct } from '@/data/domain/vendorCommerce';
import { EXAMS0, elive, type Exam } from '@/data/domain/vendorExaminations';
import { TAX0, type TaxItem } from '@/data/domain/adminOperations';
import { TAX } from '@/data/domain/vendorIdentity';
import { demo } from '@/services/demoStore';
import { buildRuntimeExam, mockIdentity, wasPublished } from '@/services/examRuntime';
import { isBlueprintExam } from '@/services/examCreation/domainAttachment';
import { CERTIFICATIONS0 } from '@/data/domain/certifications';
import { QUESTIONS0, type Question } from '@/data/domain/vendorQuestions';
import { VERSION } from '@/data/domain/candidate';
import {
  candKey, ensureProfile, logWorkflow, purchaseForCandidate, readEntitlements, readKeep, writeKeep,
  syncApplicantFromAdmin, syncApplicationsToAdmin, syncListingDecisionsToAcademy, syncListingsToAdmin,
  type Notice, type PurchaseResult,
} from '@/services/workflows';

const DAY = '2026-12-18';

/* ---------------- candidate purchases ---------------- */
/** Public-marketplace checkout → order, entitlements and platform transactions (no duplicate access is sold). */
export async function recordCandidatePurchase(cid: CandidateId, lines: CartLine[]): Promise<PurchaseResult | null> {
  if (!lines.length) return null;
  const res = await purchaseForCandidate(cid, lines, { origin: 'marketplace' });
  if (res.order && res.ents.length) demo.set(`bridge:lastPurchase:${cid}`, { entId: res.ents[0].id, orderId: res.order.id });
  return res;
}
export { ensureProfile };

/* ---------------- corporate ⇄ employee (Farah) ---------------- */
const corp = <T,>(k: string, seed: () => T) => readKeep<T>(`corp:${k}`, seed);
let inv: ReturnType<typeof buildInventory> | null = null;
const seedInv = () => (inv ??= buildInventory());

/** Before the Candidate workspace opens: exams the organization assigned are present once, linked by entitlement id.
    An account without the corporate Employee role has none. */
function syncEmployeeEntitlements(isEmployee: boolean) {
  const assignments = corp<Assignment[]>('assignments', () => seedInv().assignments);
  const org = corp<{ name: string }>('org', () => ORG0);
  const prev = readEntitlements('farah');
  const own = prev.filter((e) => e.source !== 'Organization');
  const assigned = isEmployee ? orgEnts(assignments, org.name, prev) : [];
  writeKeep(candKey('farah', 'ents'), [...assigned, ...own]);
  [...assigned, ...own].forEach(ensureProfile);
}
/** Before the Corporate workspace opens: Farah's attempts update the assignment and entitlement-unit records. */
export function syncCorporateFromAttempts() {
  const ents = demo.get(candKey('farah', 'ents')) as Entitlement[] | undefined;
  if (!ents) return;
  const assignments = corp<Assignment[]>('assignments', () => seedInv().assignments);
  const units = corp<Unit[]>('units', () => seedInv().units);
  const next = assignmentsFromAttempts(assignments, ents);
  const done = (as: Assignment[]) => as.filter((a) => a.status === 'Completed').map((a) => a.id);
  const newly = done(next).filter((id) => !done(assignments).includes(id));
  if (newly.length) logWorkflow('assignment-result', `corporate monitoring updated from Farah’s attempts: ${newly.join(', ')} completed`, newly);
  writeKeep('corp:assignments', next);
  writeKeep('corp:units', unitsFromAttempts(units, assignments, ents));
}
/** Entitlements of the candidate about to be shown, each with an exam profile. */
export function prepareCandidate(cid: CandidateId, isEmployee: boolean) {
  if (cid === 'farah') syncEmployeeEntitlements(isEmployee);
  readEntitlements(cid).forEach(ensureProfile);
}
export { FARAH_ENT };

/* ---------------- platform reviews ---------------- */
/** Runs the review synchronisation for the workspace about to open and returns notifications for the reviewer. */
export function syncReviews(ws: 'public' | 'admin' | 'academy' | 'candidate' | 'corporate'): Notice[] {
  if (ws === 'admin') return [...syncApplicationsToAdmin(), ...syncListingsToAdmin()];
  if (ws === 'academy') return syncListingDecisionsToAcademy();
  if (ws === 'public') return syncApplicantFromAdmin();
  return [];
}

/* ---------------- Academy-published products → marketplace and finance catalogue ---------------- */
const ACADEMY_OF: Record<string, string> = { 'ORG-2001': 'v-northwind', 'ORG-2003': 'v-atlas' };
const TYPE_OF: Record<string, ProductType> = { bundle: 'Practice bundle', practice: 'Question set' };
const seededPublished = new Set(VPRODUCTS0.filter((p) => p.listing.status === 'Published').map((p) => p.id));
const added = new Set<string>();
const examSize = (exams: Exam[], ref?: { examId: string }) => {
  const ex = ref && exams.find((e) => e.id === ref.examId); const v = ex && (elive(ex) ?? ex.versions[ex.versions.length - 1]);
  const cfg = v?.cfg as { questions?: number; duration?: number; minutes?: number } | undefined;
  return { questions: cfg?.questions ?? 65, duration: cfg?.duration ?? cfg?.minutes ?? 90 };
};
/** Products whose listing was published during the demo are added to the shared catalogue (USD prices only; no conversion is invented).
    Unpublishing or archiving removes them again; buyers keep the entitlements they already have. */
export function syncAcademyListings() {
  const vps = demo.get('ven:products') as VProduct[] | undefined;
  for (const id of added) {
    const i = PRODUCTS.findIndex((p) => p.id === id); if (i >= 0) PRODUCTS.splice(i, 1);
    const j = PRODUCTS6.findIndex((p) => p.id === id); if (j >= 0) PRODUCTS6.splice(j, 1);
  }
  added.clear();
  if (!vps) return;
  const exams = (demo.get('ven:exams') as Exam[] | undefined) ?? EXAMS0;
  const logged = readKeep<string[]>('wf:published', () => []);
  const newlyLogged: string[] = [];
  for (const v of vps) {
    // a listing that is no longer offered stays readable for its buyers
    const listed = !v.archived && v.listing.status === 'Published'; if ((!listed && !logged.includes(v.id)) || seededPublished.has(v.id)) continue;
    const academyId = ACADEMY_OF[v.orgId]; if (!academyId || v.pricing.currency !== 'USD') continue;
    const id = `p-${v.id.toLowerCase()}`; if (PRODUCTS.some((p) => p.id === id)) continue;
    const size = examSize(exams, v.exams[0]);
    // Blueprint initiative · M4: a listing whose examination is a published Standard Certification mock delivers that
    // examination through the runtime adapter (custom listings keep their existing behaviour)
    const lex = v.exams[0] && exams.find((e) => e.id === v.exams[0].examId); const llive = lex && elive(lex);
    const build = (ver: Exam['versions'][number] | undefined): MProduct => {
      const lrt = ver && isBlueprintExam(ver.cfg) ? buildRuntimeExam(ver.cfg, readKeep<Question[]>('ven:questions', () => QUESTIONS0), lex!.orgId, `catalogue:${lex!.id}`) : null;
      const type: MProduct['type'] = v.type === 'bundle' ? 'Practice bundle' : v.type === 'practice' ? 'Question set' : 'Mock examination';
      const price = v.pricing.free ? 0 : v.pricing.sale ?? v.pricing.base;
      return {
        id, title: v.listing.title || v.name, certId: (lrt && ver ? blueprintCert(ver.cfg) : null) ?? (CERTS.some((c) => c.id === v.certId) ? v.certId : generalCert().id), academyId,
        type, questions: lrt ? lrt.items.length : size.questions, duration: lrt ? lrt.duration : size.duration, languages: ['English'], price, currency: 'USD',
        difficulty: v.difficulty, availability: 'Available', added: DAY, popularity: 1,
        sections: lrt ? lrt.sections.map((x) => ({ name: x.name, weight: x.weight, count: x.count })) : [{ name: v.domain || 'General', weight: 100 }],
        questionTypes: lrt ? lrt.questionTypes : ['Multiple choice'], attempts: 3, accessDays: 90, includes: [...v.listing.features.slice(0, 3), 'Published from the Academy Portal in this prototype session'], couponEligible: false,
        ...(lrt && lrt.items.length ? { examId: lex!.id, passMark: ver!.cfg.evaluation.passPct } : {}),
      };
    };
    ensureAcademy(academyId, v.orgId);
    const mp = build(llive);
    for (const x of lex ? lex.versions.filter((y) => y === llive || wasPublished(y)) : []) { const p = x === llive ? mp : build(x); if (p.examId) holdProduct(p, x.v, x === llive); }
    holdProduct(mp, 0, !!llive || !lex);
    if (!listed) continue;
    if (llive && mp.examId) VERSION[id] = { id: lex!.id, v: llive.v, published: (llive.published ?? DAY).slice(0, 10) };
    PRODUCTS.push(mp); added.add(id);
    // the finance catalogue uses the same product id, so sales of this product reach admin and Academy finance
    if (!PRODUCTS6.some((p) => p.id === id)) PRODUCTS6.push({ id, academyId: v.orgId, title: mp.title, type: TYPE_OF[v.type] ?? 'Mock examination', usd: mp.price });
    if (!logged.includes(v.id)) newlyLogged.push(v.id);
  }
  if (newlyLogged.length) {
    writeKeep('wf:published', [...logged, ...newlyLogged]);
    newlyLogged.forEach((pid) => logWorkflow('listing-published', `${pid} published by the Academy and listed in the public marketplace as p-${pid.toLowerCase()}`, [pid]));
  }
}

/* ---------------- Academy exams published with direct candidate access → candidate catalogue ---------------- */
const examAdded = new Set<string>();
const certFor = (b: { industry: string; category: string; subcategory: string }, academyId: string) =>
  CERTS.find((c) => b.subcategory && c.categoryId === b.subcategory) ?? CERTS.find((c) => c.categoryId === b.category)
  ?? CERTS.find((c) => findPath(c.categoryId)?.some((n) => n.id === b.category)) ?? CERTS.find((c) => findPath(c.categoryId)?.[0]?.id === b.industry)
  ?? CERTS.find((c) => PRODUCTS.some((p) => p.academyId === academyId && p.certId === c.id)) ?? generalCert();
/** Listed under when the catalogue has no matching certification. */
function generalCert() {
  const found = CERTS.find((c) => c.id === 'c-general'); if (found) return found;
  const c = { id: 'c-general', name: 'General', code: 'GENERAL', categoryId: TAXONOMY[0].id, body: '', level: 'Professional' as const };
  CERTS.push(c); return c;
}
/** The catalogue starts without Academies: the publishing one is added with its first product. */
function ensureAcademy(id: string, orgId: string) {
  if (ACADEMIES.some((a) => a.id === id)) return;
  const org = (demo.get('ven:orgs') as { id: string; name: string; initials: string; publicDesc: string; website: string }[] | undefined)?.find((o) => o.id === orgId);
  ACADEMIES.push({ id, name: org?.name ?? 'My academy', initials: org?.initials ?? 'MA', tagline: '', about: org?.publicDesc ?? '', industries: [], languages: ['English'], website: org?.website ?? '', verified: true, since: DAY.slice(0, 4), expertise: [] });
}
/** Blueprint initiative · M4: a Standard Certification mock is listed under the certification its blueprint describes,
    never under an unrelated marketplace certification. The entry is added to the catalogue in memory only. */
function blueprintCert(c: Exam['versions'][number]['cfg']): string | null {
  const s = c.certification?.officialBlueprintSnapshot; if (!isBlueprintExam(c) || !s) return null;
  const id = `c-bp-${(c.certification!.certificationId ?? s.certificationCode).toLowerCase()}`;
  if (!CERTS.some((x) => x.id === id)) {
    const rec = CERTIFICATIONS0.find((x) => x.id === c.certification!.certificationId);
    const cat = [c.basic.subcategory, c.basic.category, c.basic.industry].find((t) => t && findPath(t)) ?? TAXONOMY[0].id;
    const lvl = (['Foundation', 'Associate', 'Professional', 'Expert'] as const).find((l) => l === rec?.level) ?? 'Professional';
    CERTS.push({ id, name: s.certificationName, code: s.certificationCode, categoryId: cat, body: s.provider.replace(/\.$/, ''), level: lvl });
  }
  return id;
}
/** A published examination whose eligibility is "Free", "Available to all eligible candidates" or "Invitation-based access" gives
    candidates free access without a marketplace listing. All are listed in Explore Exams; invitation exams can also be
    shared with the invitation link shown to the Academy. Scheduled exams show as "Coming soon" until they are published. "Purchase required" exams still reach candidates
    through a product in Products & Marketplace. Unpublishing removes the product; candidates keep access they already have. */
export function syncPublishedExams() {
  for (const id of examAdded) { const i = PRODUCTS.findIndex((p) => p.id === id); if (i >= 0) PRODUCTS.splice(i, 1); }
  examAdded.clear();
  const exams = (demo.get('ven:exams') as Exam[] | undefined) ?? EXAMS0;
  const qs = readKeep<Question[]>('ven:questions', () => QUESTIONS0);
  for (const ex of exams) {
    // the live version stays available while a newer version is drafted or reviewed
    const listedV = ex.status === 'Archived' ? undefined : elive(ex);
    // every version candidates may hold; only the live one is listed
    for (const live of ex.versions.filter((x) => x === listedV || wasPublished(x))) {
      const c = live.cfg; const mode = c.eligibility.mode;
      if (!isDirectAccess(mode)) continue;
      const academyId = ACADEMY_OF[ex.orgId]; if (!academyId) continue;
      ensureAcademy(academyId, ex.orgId);
      const id = examProductId(ex.id); if (live === listedV && PRODUCTS.some((p) => p.id === id)) continue;
      // Blueprint initiative · M4: the product describes exactly what the candidate engine will run (runtime adapter)
      const rt = buildRuntimeExam(c, qs, ex.orgId, `catalogue:${ex.id}`);
      const mock = mockIdentity(ex, live.v)?.certification;
      const product: MProduct = {
        id, title: c.basic.name || ex.id, certId: blueprintCert(c) ?? certFor(c.basic, academyId).id, academyId,
        type: c.basic.type === 'practice' ? 'Question set' : 'Mock examination',
        questions: rt.items.length, duration: rt.duration, languages: [c.basic.lang || 'English'], price: 0, currency: 'USD',
        difficulty: c.basic.difficulty === 'Easy' ? 'Beginner' : c.basic.difficulty === 'Hard' ? 'Advanced' : 'Intermediate',
        availability: live.status === 'Scheduled' ? 'Coming soon' : 'Available', added: live.published ?? DAY, popularity: 1,
        sections: rt.sections.map((s) => ({ name: s.name, weight: s.weight, count: s.count })), questionTypes: rt.questionTypes.length ? rt.questionTypes : ['Multiple choice'],
        attempts: c.attempts.unlimited ? 99 : Math.max(1, c.attempts.max), accessDays: 365, passMark: c.evaluation.passPct,
        includes: [
          `${rt.items.length} questions · ${rt.sections.length} ${mock ? 'certification domain' : 'section'}${rt.sections.length === 1 ? '' : 's'}`,
          ...(mock ? [`Independent mock based on the ${mock.provider} ${mock.code} examination template ${mock.versionLabel.split(' · ')[0]} — not an official exam`, `Pass mark ${c.evaluation.passPct}% set by the Academy, not the official passing score`] : []),
          mode === 'invite' ? 'Invitation-based access' : mode === 'free' ? 'Free for every signed-in candidate' : 'Free access for eligible candidates', 'Published by the Academy in this prototype',
        ],
        couponEligible: false, examId: ex.id,
      };
      holdProduct(product, live.v, live === listedV);
      if (live !== listedV) continue;
      PRODUCTS.push(product);
      VERSION[id] = { id: ex.id, v: live.v, published: (live.published ?? DAY).slice(0, 10) };
      examAdded.add(id);
    }
  }
}

/* ---------------- Platform Admin taxonomy → Academy screens ---------------- */
/** Industries, categories, subcategories and certification domains saved by Platform Admin (Industry & Taxonomy)
    become the taxonomy the Academy workspace classifies question banks, exams and products with. */
export function syncTaxonomy() {
  const saved = demo.get('adm:tax') as TaxItem[] | undefined;
  TAX.splice(0, TAX.length, ...(Array.isArray(saved) ? saved : TAX0));
  syncMarketplaceTaxonomy(Array.isArray(saved) ? saved : null);
}

/* The public marketplace, Academy registration and candidate pages browse the marketplace tree (industry → category →
   subcategory). It is rebuilt from the original sample tree plus what Platform Admin saved:
   - names, descriptions and icons edited by the admin are shown;
   - new active industries, categories and subcategories are added under their parent;
   - sample nodes are never removed (products and certifications point at them); certification domains are not part
     of the marketplace tree. */
const MARKET_TAX0: TaxNode[] = structuredClone(TAXONOMY);
function syncMarketplaceTaxonomy(admin: TaxItem[] | null) {
  const tree = structuredClone(MARKET_TAX0);
  if (admin) {
    const byId = new Map<string, TaxNode>();
    const index = (ns: TaxNode[]) => ns.forEach((n) => { byId.set(n.id, n); if (n.children) index(n.children); });
    index(tree);
    for (const t of admin) {
      const n = byId.get(t.id); if (!n) continue;
      n.name = t.name; n.desc = t.desc; if (t.icon) n.icon = t.icon;
    }
    const added = admin.filter((t) => t.kind !== 'domain' && t.status === 'Active' && !byId.has(t.id)).sort((a, b) => a.order - b.order);
    // parents first, so a new category under a new industry finds its parent
    for (const kind of ['industry', 'category', 'subcategory'] as const) {
      for (const t of added.filter((x) => x.kind === kind)) {
        const node: TaxNode = { id: t.id, name: t.name, desc: t.desc, ...(t.icon ? { icon: t.icon } : {}) };
        if (t.parentId === null) { tree.push(node); byId.set(t.id, node); continue; }
        const parent = byId.get(t.parentId); if (!parent) continue;
        (parent.children ??= []).push(node); byId.set(t.id, node);
      }
    }
  }
  TAXONOMY.splice(0, TAXONOMY.length, ...tree);
}
