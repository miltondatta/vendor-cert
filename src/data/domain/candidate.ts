/* VCS · M12 · Candidate Portal — data layer.
   Catalogue: the Milestone 2 public marketplace (PRODUCTS, ACADEMIES, CERTS, TAXONOMY). Identity: Milestone 7 global users.
   Everything here is fictional sample data for one candidate's own account. No payment, attempt or result is real. */
/* Milestone 3: sample records are loaded from src/data/seed/candidate/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Attempt, CandidateId, EStatus, Entitlement, Goal, Order, PlanId, QItem, ReviewPolicy, Session, Ticket } from '@/types/candidate';
export type * from '@/types/candidate';
import { CERTS, PRODUCTS, TAXONOMY, ACADEMIES, certOf, findPath, listedProducts, productAt, productOf, academyOf, type Product } from '@/data/domain/marketplace';
import { GLOBAL_USERS, MEMBERS0, ORGS0, type GUser } from '@/data/domain/vendorIdentity';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T10:30';
export const r1 = (n: number) => Math.round(n * 10) / 10;
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso.slice(0, 10)}T00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
export const fmtD = (iso?: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
export const fmtDT = (iso?: string | null) => (iso ? `${fmtD(iso)}${iso.length > 10 ? ` · ${iso.slice(11, 16)}` : ''}` : '—');
export const usd = (n: number) => (n === 0 ? 'Free' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n));
export const usd0 = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
export const mins = (m: number) => (m === 0 ? 'Untimed' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

/* ---------------- catalogue helpers ---------------- */
export { CERTS, PRODUCTS, TAXONOMY, ACADEMIES, certOf, productAt, productOf, academyOf, findPath, listedProducts };
export type { Product };
/** What a candidate's access delivers: the product at the examination version it was issued for. */
export const productOfEnt = (e: Pick<Entitlement, 'productId' | 'version'>) => productAt(e.productId, e.version?.v);
export const industryOf = (p: Product) => findPath(certOf(p.certId).categoryId)?.[0]?.name ?? '—';
export const categoryOf = (p: Product) => { const t = findPath(certOf(p.certId).categoryId) ?? []; return t[1]?.name ?? t[0]?.name ?? '—'; };
export const subcategoryOf = (p: Product) => { const t = findPath(certOf(p.certId).categoryId) ?? []; return t.length > 2 ? t[t.length - 1].name : '—'; };
/** Section names for products whose Milestone 2 record only has generic "Domain n" labels. Weights are unchanged. */
const COVER: Record<string, string[]> = dataset('candidate/cover');
export const sectionsOf = (p: Product) => p.sections.map((s, i) => ({ name: s.name.startsWith('Domain ') && COVER[p.id] ? COVER[p.id][i] ?? s.name : s.name, weight: s.weight }));
export const isGenericSections = (p: Product) => p.sections.some((s) => s.name.startsWith('Domain '));
/** Published examination version each product currently delivers. Northwind versions are the Milestone 9 records. */
export const VERSION: Record<string, { id: string; v: number; published: string }> = dataset('candidate/version');
export const versionOf = (pid: string) => VERSION[pid] ?? { id: `EX-${pid.slice(2, 6).toUpperCase()}-01`, v: 1, published: productOf(pid).added };
export const EVAL: Record<Product['type'], string> = dataset('candidate/eval');
export const REVIEW: Record<string, ReviewPolicy> = dataset('candidate/review');
export const reviewOf = (pid: string): ReviewPolicy => REVIEW[pid] ?? { mode: 'after-submit', duringAccessOnly: true, restricted: 0, label: 'Explanations unlock after submission.' };
export const RECENT = dataset('candidate/recent');
const FARAH: GUser = dataset('candidate/farah');
export const CANDIDATES: Record<CandidateId, { user: GUser; display: string; title: string; org: string; industry: string; level: string; tz: string; phone: string; interests: string[]; plan: PlanId; streak: number; goal: string }> = {
  amara: { user: GLOBAL_USERS.find((u) => u.id === 'USR-10004')!, display: 'Amara', title: 'Learning & assessment specialist', org: 'Northwind Certification Co.', industry: 'Information Technology', level: 'Mid-career', tz: 'Africa/Lagos (UTC+01:00)', phone: '+234 80• ••• ••21', interests: ['Management accounting', 'Instructional design', 'Compliance'], plan: 'plus', streak: 6, goal: 'Reach 75% on the Management Accountant Part 1 mock by 15 Jan 2027' },
  farah: { user: FARAH, display: FARAH.first, title: '', org: '', industry: '', level: '', tz: 'Asia/Dhaka (UTC+06:00)', phone: '', interests: [], plan: 'free', streak: 0, goal: '' },
};
/** Academy memberships come from the Milestone 7 organization records for the same global user. */
export const academyWorkspacesOf = (userId: string) => MEMBERS0.filter((m) => m.userId === userId && m.status === 'Active').map((m) => ({ orgId: m.orgId, org: ORGS0.find((o) => o.id === m.orgId)?.name ?? m.orgId, role: m.roleId, title: m.title }));
export const PLANS: { id: PlanId; name: string; price: number; blurb: string; benefits: string[]; allowance: number; limits: [string, string][] }[] = dataset('candidate/plans');
export const SUBSCRIPTION = dataset('candidate/subscription');
/** Section question counts: largest-remainder split of the question total by published weight. */
export function sectionCounts(p: Product) {
  // a product that delivers an Academy mock examination knows its exact counts (Blueprint initiative · Milestone 4)
  if (p.sections.length && p.sections.every((x) => x.count != null) && p.sections.reduce((a, x) => a + (x.count ?? 0), 0) === p.questions) return p.sections.map((x) => x.count!);
  const sec = sectionsOf(p); const raw = sec.map((s) => (p.questions * s.weight) / 100); const base = raw.map(Math.floor);
  let left = p.questions - base.reduce((a, b) => a + b, 0);
  raw.map((x, i) => ({ i, f: x - Math.floor(x) })).sort((a, b) => b.f - a.f).forEach(({ i }) => { if (left > 0) { base[i]++; left--; } });
  return base;
}
export const ENTITLEMENTS0: Record<CandidateId, Entitlement[]> = dataset('candidate/entitlements');
export const ORDERS0: Record<CandidateId, Order[]> = dataset('candidate/orders');
export const SUB_INVOICES: Record<CandidateId, { id: string; at: string; amount: number; period: string; status: 'Paid' }[]> = dataset('candidate/sub-invoices');
export const REFUND_NOTE: Record<string, string> = dataset('candidate/refund-note');

/* ---------------- scoring ---------------- */
export const STRONG = 75, MODERATE = 60;
export const band = (pct: number) => (pct >= STRONG ? 'Strong' : pct >= MODERATE ? 'Moderate' : 'Needs improvement');
export function scoreOf(p: Product, a: Attempt) {
  const counts = sectionCounts(p); const sec = sectionsOf(p);
  if (a.status !== 'Submitted' || a.review) return null;
  const domains = sec.map((s, i) => ({ name: s.name, weight: s.weight, total: counts[i], correct: a.correct[i], pct: r1((a.correct[i] / counts[i]) * 100) }));
  const pct = r1(domains.reduce((x, d) => x + (d.pct * d.weight) / 100, 0));
  const correct = a.correct.reduce((x, y) => x + y, 0);
  const pass = p.passMark != null && p.type !== 'Question set' ? pct >= p.passMark : null;
  return { domains, pct, correct, incorrect: a.answered - correct, unanswered: p.questions - a.answered, pass };
}
export function statusOf(e: Entitlement): EStatus {
  if (e.expires < TODAY) return 'Expired';
  if (e.history.some((a) => a.status === 'In progress')) return 'In progress';
  return e.history.length ? 'Completed' : 'Not started';
}
export const usedOf = (e: Entitlement) => e.history.length;
export const leftOf = (e: Entitlement) => Math.max(0, e.attempts - e.history.length);
/** Indicative readiness: 60% latest submitted score + 40% mean of earlier submitted scores (latest only if just one). */
export function readinessOf(p: Product, e: Entitlement) {
  const s = e.history.map((a) => scoreOf(p, a)).filter(Boolean) as NonNullable<ReturnType<typeof scoreOf>>[];
  if (!s.length || p.type === 'Question set') return null;
  const last = s[s.length - 1].pct; const prev = s.slice(0, -1);
  const v = prev.length ? r1(0.6 * last + 0.4 * (prev.reduce((a, x) => a + x.pct, 0) / prev.length)) : last;
  return { value: v, label: v >= 80 ? 'Well prepared' : v >= 70 ? 'Approaching target' : v >= 60 ? 'Developing' : 'Early stage' };
}
export const READINESS_DISCLAIMER = 'This readiness estimate is based on your performance in VCS mock examinations. It is an indicative practice assessment and does not guarantee passing an official certification examination.';
export const QUESTIONS: Record<string, QItem[]> = dataset('candidate/questions');

/* ---------------- reviews (Milestone 2 rating summaries; reviewer names shortened for privacy) ---------------- */
export const REVIEWS: Record<string, { dist: number[]; items: { by: string; at: string; stars: number; text: string; attempts: number }[] }> = dataset('candidate/reviews');
export const SESSIONS0: Record<CandidateId, Session[]> = dataset('candidate/sessions');
export const GOAL0: Record<CandidateId, Goal | null> = dataset('candidate/goal');
export const CERT_GOALS0: Record<CandidateId, { certs: string[]; date: string; academies: string[]; priorities: string; career: string }> = dataset('candidate/cert-goals');
export const WISHLIST0: Record<CandidateId, { productId: string; added: string }[]> = dataset('candidate/wishlist');

/* ---------------- notifications, security, support ---------------- */
export const NOTIF_PREFS0 = dataset('candidate/notif-prefs');
export const SESSIONS_SEC = dataset('candidate/sessions-sec');
export const LOGINS = dataset('candidate/logins');
export const TICKETS0: Record<CandidateId, Ticket[]> = dataset('candidate/tickets');
export const FAQ = dataset('candidate/faq');
export const EMPTY_NOTIFS = [] as { id: number; icon: string; tone: string; title: string; time: string; unread: boolean }[];
export const academyOfProduct = (pid: string) => academyOf(productOf(pid).academyId);
export const PRICES_NOTE = 'Prices are set by Academies in USD.';
export { TAXONOMY as TAX };
