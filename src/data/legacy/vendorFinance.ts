/* VCS · M11 · Vendor Finance & Analytics — data layer.
   Every financial figure is derived from the Milestone 6 platform ledger (TXNS, REFUNDS0, PAYOUTS0, ADJUSTMENTS), filtered to the
   signed-in organization, so vendor views reconcile with Platform Admin. Sample data only — no payment, refund or payout is real.
   Settlement view: each transaction is converted once, at the exchange rate recorded on the transaction, into the vendor's
   settlement currency (Northwind: GBP). Original-currency views never mix currencies. */
import { ADJUSTMENTS, FIN_VENDORS, IN_FLIGHT, PAYOUTS0, REFUNDS0, RULES0, TXNS, addDays, isCaptured, productById, settlementOf, type CommissionRule, type Cur, type Payout, type PayoutEvent, type PayoutMethod, type PayoutStatus, type ProductType, type Refund, type Txn } from '@/data/legacy/platformFinance';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
export const TZ_NOTE = 'Dates and times in UTC.';
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + b, 0));
export const CURS: Cur[] = ['USD', 'EUR', 'GBP'];
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);

/* ---------------- vendor scope ---------------- */
export const finVendorOf = (orgId: string) => FIN_VENDORS.find((v) => v.orgId === orgId);
export const txnsOf = (orgId: string) => TXNS.filter((t) => t.vendorId === orgId);

/* ---------------- products & exam references ---------------- */
/** Milestone 10 product IDs for Milestone 6 ledger products, where the product still exists in the catalogue. */
const PRD: Record<string, string> = { 'p-csa-mock': 'PRD-NW-001', 'p-csa-bundle': 'PRD-NW-002', 'p-sef-mock': 'PRD-AT-001' };
export const prodOf = (id: string) => { const p = productById(id); return { ...p, prd: PRD[id] as string | undefined }; };
export const prodsOf = (orgId: string) => [...new Set(txnsOf(orgId).map((t) => t.productId))].map(prodOf);
/** The examination version a purchase gave access to (Milestone 9). Sales before Examination Management have no recorded version. */
export function examRefOf(t: Txn): { label: string; exams: { id: string; v: number }[] } {
  const d = t.at.slice(0, 10);
  const nw01 = d >= '2026-09-14' ? 2 : d >= '2026-06-01' ? 1 : 0;
  if (t.productId === 'p-csa-mock') return nw01 ? { label: `EX-NW-01 v${nw01}`, exams: [{ id: 'EX-NW-01', v: nw01 }] } : { label: 'Legacy content — sold before examination versioning (Milestone 9)', exams: [] };
  if (t.productId === 'p-csa-bundle') {
    const ex = [...(nw01 ? [{ id: 'EX-NW-01', v: nw01 }] : []), ...(d >= '2026-10-20' ? [{ id: 'EX-NW-02', v: 1 }] : [])];
    return ex.length ? { label: ex.map((e) => `${e.id} v${e.v}`).join(' + ') + (ex.length < 2 ? ' + legacy practice sets' : ''), exams: ex } : { label: 'Legacy content — sold before examination versioning (Milestone 9)', exams: [] };
  }
  return { label: 'Legacy content — no Milestone 9 examination recorded', exams: [] };
}

/* ---------------- settlement-currency figures ---------------- */
/** Per-transaction amounts in the settlement currency. Net earnings is the ledger value (t.settleEarn) used for payouts;
    eligible sales are converted component by component and commission is the difference, so every identity holds exactly. */
export function sline(t: Txn) {
  const f = t.fxSettle; const c = isCaptured(t);
  const gross = c ? r2(t.gross * f) : 0, discount = c ? r2(t.discount * f) : 0, refund = c ? r2(t.refund * f) : 0, chargeback = c ? r2(t.chargeback * f) : 0;
  const eligible = r2(gross - discount - refund - chargeback);
  const net = c ? t.settleEarn : 0;
  return { gross, discount, refund, chargeback, eligible, commission: r2(eligible - net), net, tax: c ? r2(t.tax * f) : 0 };
}
/** Original-currency amounts (never mixed with other currencies). */
export function oline(t: Txn) {
  const c = isCaptured(t);
  const eligible = c ? r2(t.gross - t.discount - t.refund - t.chargeback) : 0;
  return { gross: c ? t.gross : 0, discount: c ? t.discount : 0, refund: c ? t.refund : 0, chargeback: c ? t.chargeback : 0, eligible, commission: c ? t.commission : 0, net: c ? t.vendorEarn : 0, tax: c ? t.tax : 0 };
}
export type Fig = ReturnType<typeof sline> & { orders: number; units: number; refunded: number; customers: number };
export function figs(txs: Txn[], mode: 'settle' | Cur = 'settle'): Fig {
  const sel = mode === 'settle' ? txs : txs.filter((t) => t.currency === mode);
  const L = sel.map((t) => (mode === 'settle' ? sline(t) : oline(t)));
  const k = (f: keyof ReturnType<typeof sline>) => sum(L.map((x) => x[f]));
  const cap = sel.filter(isCaptured);
  return { gross: k('gross'), discount: k('discount'), refund: k('refund'), chargeback: k('chargeback'), eligible: k('eligible'), commission: k('commission'), net: k('net'), tax: k('tax'),
    orders: cap.length, units: cap.reduce((a, t) => a + t.qty, 0), refunded: cap.filter((t) => t.refund > 0).length, customers: new Set(cap.map((t) => t.customer.email)).size };
}

/* ---------------- periods ---------------- */
export type Gran = 'day' | 'week' | 'month' | 'quarter' | 'year';
export const GRANS: { value: Gran; label: string }[] = [{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }, { value: 'quarter', label: 'Quarterly' }, { value: 'year', label: 'Yearly' }];
export type Range = { preset: string; from: string; to: string };
export const PRESETS = [{ value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: 'qtd', label: 'This quarter' }, { value: 'ytd', label: 'Year to date (2026)' }, { value: '12m', label: 'Last 12 months' }, { value: 'all', label: 'All time (since Jan 2025)' }, { value: 'custom', label: 'Custom range…' }];
export const FIRST_DAY = '2025-01-01';
export function rangeOf(preset: string, from?: string, to?: string): Range {
  const t = TODAY;
  const m: Record<string, string> = { '30d': addDays(t, -29), '90d': addDays(t, -89), qtd: '2026-10-01', ytd: '2026-01-01', '12m': addDays('2025-12-19', 0), all: FIRST_DAY };
  if (preset === 'custom') return { preset, from: from ?? addDays(t, -29), to: to ?? t };
  return { preset, from: m[preset] ?? addDays(t, -89), to: t };
}
export const prevRange = (r: Range): Range => { const len = daysBetween(r.from, r.to) + 1; return { preset: 'prev', from: addDays(r.from, -len), to: addDays(r.from, -1) }; };
export const inRange = (iso: string, r: Range) => iso.slice(0, 10) >= r.from && iso.slice(0, 10) <= r.to;
export const fmtDay = (d: string) => new Date(`${d.slice(0, 10)}T00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const rangeLabel = (r: Range) => `${fmtDay(r.from)} – ${fmtDay(r.to)}`;
export const defaultGran = (r: Range): Gran => { const d = daysBetween(r.from, r.to); return d <= 31 ? 'day' : d <= 120 ? 'week' : d <= 750 ? 'month' : 'quarter'; };
const weekStart = (d: string) => { const x = new Date(`${d}T00:00Z`); const wd = (x.getUTCDay() + 6) % 7; return addDays(d, -wd); };
export function bucketOf(iso: string, g: Gran) {
  const d = iso.slice(0, 10);
  return g === 'day' ? d : g === 'week' ? weekStart(d) : g === 'month' ? d.slice(0, 7) : g === 'quarter' ? `${d.slice(0, 4)}-Q${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}` : d.slice(0, 4);
}
export function buckets(r: Range, g: Gran) {
  const out: string[] = []; let d = r.from; let guard = 0;
  while (d <= r.to && guard++ < 800) { const b = bucketOf(d, g); if (out[out.length - 1] !== b) out.push(b); d = addDays(d, 1); }
  return out;
}
export const bucketLabel = (b: string, g: Gran) => g === 'day' || g === 'week' ? new Date(`${b}T00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }) + (g === 'week' ? ' wk' : '')
  : g === 'month' ? new Date(`${b}-01T00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : b.replace('-', ' ');
/** Series of a per-transaction value by bucket (settlement currency unless a currency is given). */
export function series(txs: Txn[], r: Range, g: Gran, f: (t: Txn) => number) {
  const keys = buckets(r, g); const acc = new Map(keys.map((k) => [k, 0]));
  txs.filter((t) => inRange(t.at, r)).forEach((t) => { const k = bucketOf(t.at, g); if (acc.has(k)) acc.set(k, acc.get(k)! + f(t)); });
  return { keys, labels: keys.map((k) => bucketLabel(k, g)), values: keys.map((k) => r2(acc.get(k)!)) };
}
export const pct = (now: number, prev: number) => (prev === 0 ? (now === 0 ? 0 : null) : r2(((now - prev) / Math.abs(prev)) * 100));

/* ---------------- commission ---------------- */
export const rulesFor = (orgId: string, industry: string) => RULES0.filter((r) => r.scope === 'Global' || (r.scope === 'Industry' && r.industry === industry) || (r.scope === 'Vendor' && r.vendorId === orgId));
export const ruleById = (id: string) => RULES0.find((r) => r.id === id) as CommissionRule;
export const basisOf = (r: CommissionRule) => (r.type === 'Fixed' ? 'Fixed amount per unit sold, capped at the eligible sale amount' : r.type === 'Tiered' ? 'Percentage of eligible sales; rate depends on the unit price (USD equivalent)' : 'Percentage of eligible sales (gross − discounts − refunds − chargebacks)');
export const ILLUSTRATION = { gross: 10000, discounts: 500, refunds: 200, rate: 10 };

/* ---------------- payouts ---------------- */
export type VStatus = PayoutStatus | 'Cancelled';
export type VPayout = Omit<Payout, 'status' | 'history'> & { status: VStatus; history: (Omit<PayoutEvent, 'status'> & { status: VStatus | 'Note' })[]; destination?: string };
export const PAYOUT_MIN = 50;
export const payoutFee = (m: PayoutMethod, amt: number) => (m.type === 'PayPal' ? Math.min(20, r2(amt * 0.02)) : Math.min(25, r2(amt * 0.005)));
export const payoutsOf = (orgId: string): VPayout[] => PAYOUTS0.filter((p) => p.vendorId === orgId).map((p) => ({ ...p, history: [...p.history] }));
export const PAYOUTS_ALL: VPayout[] = PAYOUTS0.map((p) => ({ ...p, history: [...p.history] }));
export const shownStatus = (s: VStatus) => (s === 'Completed' ? 'Paid' : s);
export const inFlight = (s: VStatus) => (IN_FLIGHT as string[]).includes(s);
export const DESTINATIONS: Record<string, { id: string; method: PayoutMethod; currency: Cur; verified: boolean }[]> = {};
FIN_VENDORS.forEach((v) => { DESTINATIONS[v.orgId] = [{ id: 'dest-1', method: v.method, currency: v.settle, verified: true }]; });
DESTINATIONS['ORG-2001'].push({ id: 'dest-2', method: { type: 'PayPal', label: 'PayPal business account', masked: 'f••••@northwind-cert.example' }, currency: 'GBP', verified: false });

/** All-time balances in the settlement currency. Net earnings = available + pending (hold) + in payout + paid. */
export function balances(orgId: string, payouts: VPayout[]) {
  const v = finVendorOf(orgId); const txs = txnsOf(orgId);
  const net = sum(txs.map((t) => sline(t).net));
  const pending = sum(txs.filter((t) => settlementOf(t) === 'In hold period').map((t) => t.settleEarn));
  const adj = sum(ADJUSTMENTS.filter((a) => a.vendorId === orgId).map((a) => a.amount));
  const ps = payouts.filter((p) => p.vendorId === orgId);
  const paid = sum(ps.filter((p) => p.status === 'Completed').map((p) => p.payable));
  const inPayout = sum(ps.filter((p) => inFlight(p.status)).map((p) => p.payable));
  const available = r2(net - pending + adj - paid - inPayout);
  return { currency: (v?.settle ?? 'USD') as Cur, net, adj, pending, paid, inPayout, available, total: r2(net + adj) };
}
export const nextPayoutDate = () => '2027-01-04';

/* ---------------- refunds & disputes ---------------- */
export const refundsOf = (orgId: string): Refund[] => { const ids = new Set(txnsOf(orgId).map((t) => t.id)); return REFUNDS0.filter((r) => ids.has(r.txnId)); };
export type DStatus = 'Needs response' | 'Under review' | 'Won' | 'Lost';
export type Dispute = { id: string; txnId: string; amount: number; currency: Cur; reason: string; opened: string; due?: string; status: DStatus; resolution?: string; events: { at: string; by: string; text: string }[]; evidence?: string };
export function disputesOf(orgId: string): Dispute[] {
  const txs = txnsOf(orgId).filter((t) => t.status === 'Successful' && t.qty === 1);
  const lost = txnsOf(orgId).filter((t) => t.status === 'Chargeback').map((t, i): Dispute => ({ id: `DSP-${1150 + i}`, txnId: t.id, amount: t.chargeback, currency: t.currency, reason: 'Cardholder disputed the charge with their bank', opened: addDays(t.at, 20), status: 'Lost', resolution: `Card issuer ruled for the cardholder. ${t.chargeback.toFixed(2)} ${t.currency} and the dispute fee were deducted as a chargeback.`, events: [{ at: `${addDays(t.at, 20)}T09:00`, by: 'Payment provider', text: 'Dispute opened by the card issuer' }, { at: `${addDays(t.at, 41)}T15:00`, by: 'Payment provider', text: 'Resolved in favour of the cardholder' }] }));
  const open = txs.find((t) => t.month === '2026-12' && settlementOf(t) === 'Settled');
  const won = txs.find((t) => t.month === '2026-10');
  const out: Dispute[] = [...lost];
  if (open) out.push({ id: 'DSP-1201', txnId: open.id, amount: r2(open.gross - open.discount), currency: open.currency, reason: 'Cardholder does not recognise the transaction', opened: '2026-12-15', due: '2026-12-24', status: 'Needs response',
    events: [{ at: '2026-12-15T08:20', by: 'Payment provider', text: 'Dispute opened by the card issuer' }, { at: '2026-12-15T09:05', by: 'VCS Finance', text: 'Vendor asked for proof of access (exam sign-in and attempt records)' }] });
  if (won) out.push({ id: 'DSP-1174', txnId: won.id, amount: r2(won.gross - won.discount), currency: won.currency, reason: 'Product or service not received', opened: '2026-10-21', status: 'Won', resolution: 'Evidence of exam access accepted by the card issuer. No amount was deducted.',
    events: [{ at: '2026-10-21T10:00', by: 'Payment provider', text: 'Dispute opened by the card issuer' }, { at: '2026-10-23T14:30', by: 'Northwind (via VCS)', text: 'Access evidence submitted: account sign-ins and two completed attempts' }, { at: '2026-11-12T11:00', by: 'Payment provider', text: 'Resolved in favour of the merchant' }] });
  return out.sort((a, b) => (a.opened < b.opened ? 1 : -1));
}

/* ---------------- customers ---------------- */
export type Cust = { key: string; name: string; email: string; type: 'Candidate' | 'Corporate'; country: string; txs: Txn[]; first: string; last: string; spend: number; purchases: number; refunds: number };
export function customersOf(txs: Txn[]): Cust[] {
  const m = new Map<string, Txn[]>();
  txs.filter(isCaptured).forEach((t) => { const k = t.customer.email; m.set(k, [...(m.get(k) ?? []), t]); });
  return [...m.entries()].map(([key, ts]) => { const s = [...ts].sort((a, b) => (a.at < b.at ? -1 : 1)); const c = s[0].customer;
    return { key, name: c.name, email: c.email, type: c.type, country: c.country, txs: s, first: s[0].at, last: s[s.length - 1].at, spend: sum(s.map((t) => sline(t).eligible)), purchases: s.length, refunds: s.filter((t) => t.refund > 0).length }; })
    .sort((a, b) => b.spend - a.spend);
}
export const REGION: Record<string, string> = { 'United States': 'North America', Canada: 'North America', India: 'Asia-Pacific', Philippines: 'Asia-Pacific', Singapore: 'Asia-Pacific', Nigeria: 'Africa', 'United Kingdom': 'Europe', Germany: 'Europe', France: 'Europe', Netherlands: 'Europe', Ireland: 'Europe', Spain: 'Europe' };
export const maskEmail = (e: string) => { const [u, d] = e.split('@'); return `${u[0]}•••@${d}`; };

/* ---------------- exam performance (demonstration, NOT purchases) ---------------- */
export type ExamPerf = { examId: string; title: string; product: string; category: string; months: string[]; attempts: number[]; completedPct: number; avg: number[]; pass: number; minutes: number; rating: number; ratings: number; feedback: string[]; candidates: number };
const spread = (total: number, w: number[]) => { const s = w.reduce((a, b) => a + b, 0); const out = w.map((x) => Math.round((total * x) / s)); out[out.length - 1] += total - out.reduce((a, b) => a + b, 0); return out; };
export const EXAM_PERF: Record<string, ExamPerf[]> = {
  'ORG-2001': [
    { examId: 'EX-NW-01', title: 'Cloud Security Associate – Full Mock Examination', product: 'PRD-NW-001 · PRD-NW-002', category: 'Cloud security', months: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], attempts: spread(1284, [8, 12, 15, 18, 21, 24, 14]), completedPct: 88, avg: [68.9, 69.6, 70.2, 71.1, 72.0, 72.4, 72.8], pass: 63, minutes: 104, rating: 4.4, ratings: 212, candidates: 924,
      feedback: ['Scenario questions felt close to the real exam style.', 'Explanations for the identity section were very helpful.', 'Timer warnings could be more visible on mobile.'] },
    { examId: 'EX-NW-02', title: 'Cloud Security Associate – Practice Set 2', product: 'PRD-NW-002 · PRD-NW-003', category: 'Cloud security', months: ['2026-10', '2026-11', '2026-12'], attempts: spread(2310, [30, 45, 25]), completedPct: 93, avg: [67.1, 68.4, 69.0], pass: 58, minutes: 38, rating: 4.2, ratings: 167, candidates: 1663,
      feedback: ['Good for quick revision between study sessions.', 'Would like more questions on logging and monitoring.'] },
  ],
};

/* ---------------- activity ---------------- */
export type FAct = { id: string; at: string; kind: 'purchase' | 'refund' | 'commission' | 'payout-req' | 'payout-paid' | 'adjustment' | 'dispute'; text: string; amount?: number; currency?: Cur; ref?: string };
export function activityOf(orgId: string, payouts: VPayout[]): FAct[] {
  const txs = txnsOf(orgId).filter(isCaptured).slice(0, 14);
  const out: FAct[] = [];
  txs.forEach((t) => { out.push({ id: `a-${t.id}`, at: t.at, kind: 'purchase', text: `${t.customer.type === 'Corporate' ? `${t.customer.name} bought ${t.qty} seats of` : 'Purchase of'} ${productById(t.productId).title}`, amount: r2(t.gross - t.discount), currency: t.currency, ref: t.id });
    out.push({ id: `c-${t.id}`, at: t.at, kind: 'commission', text: `Platform commission deducted (${t.rateText.split(' · ')[0]})`, amount: -t.commission, currency: t.currency, ref: t.id }); });
  refundsOf(orgId).filter((r) => r.status === 'Processed' || r.status === 'Requested').slice(0, 5).forEach((r) => out.push({ id: `r-${r.id}`, at: `${r.decided ?? r.requested}T12:00`, kind: 'refund', text: r.status === 'Processed' ? `Refund ${r.id} processed` : `Refund ${r.id} requested — awaiting VCS review`, amount: r.status === 'Processed' ? -r.amount : undefined, currency: r.currency, ref: r.id }));
  payouts.filter((p) => p.vendorId === orgId).slice(0, 5).forEach((p) => { out.push({ id: `pq-${p.id}`, at: p.history[0].at, kind: 'payout-req', text: `Payout ${p.id} requested`, amount: p.requested, currency: p.currency, ref: p.id });
    const done = p.history.find((h) => h.status === 'Completed'); if (done) out.push({ id: `pp-${p.id}`, at: done.at, kind: 'payout-paid', text: `Payout ${p.id} paid (simulated settlement)`, amount: p.payable, currency: p.currency, ref: p.id }); });
  ADJUSTMENTS.filter((a) => a.vendorId === orgId).forEach((a) => out.push({ id: a.id, at: a.at, kind: 'adjustment', text: `Adjustment ${a.id}: ${a.reason}`, amount: a.amount, currency: a.currency, ref: a.id }));
  disputesOf(orgId).forEach((d) => out.push({ id: d.id, at: `${d.opened}T09:00`, kind: 'dispute', text: `Dispute ${d.id} opened — ${d.status.toLowerCase()}`, ref: d.id }));
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

export type { Cur, Txn, Refund, ProductType, CommissionRule, PayoutMethod };
export { isCaptured, settlementOf, productById, addDays };
