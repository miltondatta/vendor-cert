/* VCS · M6 — Finance & Settings sample data. Demonstration data only.
   Everything financial is derived from ONE generated transaction ledger, so dashboards, reports, vendor statements and
   payouts reconcile by construction:
     Net sales        = Gross − Discount − Refund − Chargeback
     Net sales        = Platform commission + Vendor earnings        (commission uses the rule SNAPSHOT stored on the transaction)
     Net platform rev = Commission + Subscription fees − Processing fees − Chargeback fees − Vendor adjustments
     Tax is collected on behalf of tax authorities and is never revenue.
   Amounts on a transaction are in its presentment currency; fxUsd / fxSettle are the conversion SNAPSHOTS taken at payment time. */
/* Milestone 3: sample records are loaded from src/data/seed/platform/finance/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Adjustment, AuditEvent, AuditResult, CommissionRule, Cur, Customer, FinProduct, FinVendor, PayMethod, Payout, PayoutEvent, PayoutMethod, PayoutStatus, Plan, ProductType, Refund, RefundStatus, RuleChange, RuleScope, RuleStatus, RuleType, Settlement, Tier, TxStatus, Txn } from '@/types/platformFinance';
export type * from '@/types/platformFinance';

export const TODAY = '2026-12-18';export const CURS: Cur[] = dataset('platform/finance/curs');
/** Sample reporting rates (1 USD = x) used only to present USD totals in another reporting currency. */
export const REPORT_RATE: Record<Cur, number> = dataset('platform/finance/report-rate');
export const RATE_NOTE = 'Totals are converted to USD at each transaction’s snapshot rate, then to the reporting currency at sample rates of 18 Dec 2026 (1 USD = 0.92 EUR = 0.79 GBP).';

const r2 = (n: number) => Math.round(n * 100) / 100;
export const round2 = r2;
const fmtCache: Record<string, Intl.NumberFormat> = {};
export const money = (v: number, cur: Cur | string, opts: { sign?: boolean; compact?: boolean } = {}) => {
  const key = `${cur}${opts.compact ? 'c' : ''}`;
  const f = (fmtCache[key] ??= new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, ...(opts.compact ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }));
  const s = f.format(Math.abs(v));
  return v < 0 ? `−${s}` : opts.sign && v > 0 ? `+${s}` : s;
};

/* ---------------- deterministic generator ---------------- */

/** Months Jan 2025 … Dec 2026 */
export const MONTHS = dataset('platform/finance/months');
export const monthLabel = (m: string) => new Date(`${m}-01T00:00`).toLocaleString('en-US', { month: 'short' }) + (m.endsWith('-01') ? ` ${m.slice(2, 4)}` : '');
const FX: Record<Cur, (mi: number) => number> = { USD: () => 1, EUR: (mi) => r2(1.06 + 0.035 * Math.sin(mi / 3.2)) * 1, GBP: (mi) => r2(1.25 + 0.03 * Math.cos(mi / 4)) };
export const fxUsd = (c: Cur, month: string) => FX[c](Math.max(0, MONTHS.indexOf(month)));export const FIN_VENDORS: FinVendor[] = dataset('platform/finance/fin-vendors');
export const finVendor = (id: string) => FIN_VENDORS.find((v) => v.orgId === id)!;
export const PRODUCTS6: FinProduct[] = dataset('platform/finance/products6');
export const productById = (id: string) => PRODUCTS6.find((p) => p.id === id)!;export const RULES0: CommissionRule[] = dataset('platform/finance/rules');
const SCOPE_RANK: Record<RuleScope, number> = dataset('platform/finance/scope-rank');
/** A rule applies to a sale when its target and effective window match. With `live`, inactive rules are ignored (today's view);
    without it (history), rules are judged by their window only — exactly what the system did at the time. */
export const ruleMatches = (r: CommissionRule, vendorId: string, industry: string, type: ProductType, date: string, live = true) =>
  (!live || r.status !== 'Inactive') && r.from <= date.slice(0, 10) && (!r.to || r.to >= date.slice(0, 10))
  && (r.scope === 'Global' || (r.scope === 'Industry' && r.industry === industry) || (r.scope === 'Vendor' && r.vendorId === vendorId))
  && (!r.productTypes.length || r.productTypes.includes(type));
export const sortRules = (a: CommissionRule, b: CommissionRule) => SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] || a.priority - b.priority;
export const resolveRule = (rules: CommissionRule[], vendorId: string, industry: string, type: ProductType, date: string, live = true) => {
  const c = rules.filter((r) => ruleMatches(r, vendorId, industry, type, date, live)).sort(sortRules);
  return { rule: c[0], overridden: c.slice(1) };
};
export const rateFor = (r: CommissionRule, unitUsd: number) => (r.type === 'Tiered' ? r.tiers!.find((t) => unitUsd >= t.from && (t.to == null || unitUsd < t.to))!.rate : r.rate ?? 0);
export const ruleSummary = (r: CommissionRule) => (r.type === 'Percentage' ? `${r.rate}%` : r.type === 'Fixed' ? `USD ${r.fixedUsd?.toFixed(2)} per unit` : r.tiers!.map((t) => `${t.rate}%`).join(' / ') + ' tiered');
export const commissionOf = (r: CommissionRule, net: number, qty: number, unitUsd: number, fx: number) =>
  r.type === 'Fixed' ? Math.min(net, r2((r.fixedUsd! / fx) * qty)) : r2((net * rateFor(r, unitUsd)) / 100);const FIRST = dataset('platform/finance/first');
const LAST = dataset('platform/finance/last');
const COUNTRIES: [string, Cur][] = dataset('platform/finance/countries');
const CORPS: Customer[] = dataset('platform/finance/corps');
const FAILS = dataset('platform/finance/fails');
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso.slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);const REFUND_REASONS = dataset('platform/finance/refund-reasons');

export const TXNS: Txn[] = dataset('platform/finance/txns');
export const REFUNDS0: Refund[] = dataset('platform/finance/refunds');
export const txnById = (id: string) => TXNS.find((t) => t.id === id);
export const isCaptured = (t: Txn) => t.status !== 'Pending' && t.status !== 'Failed';
export const netSales = (t: Txn) => (isCaptured(t) ? r2(t.gross - t.discount - t.refund - t.chargeback) : 0);
export const platformNet = (t: Txn) => r2(t.commission - t.fee - t.cbFee);export const HOLD_DAYS = 7;
export const settlementOf = (t: Txn): Settlement => (!isCaptured(t) ? 'Not captured' : t.status === 'Chargeback' ? 'Disputed' : t.status === 'Refunded' ? 'Refunded' : daysBetween(t.at, TODAY) < HOLD_DAYS ? 'In hold period' : 'Settled');export const ADJUSTMENTS: Adjustment[] = dataset('platform/finance/adjustments');export const IN_FLIGHT: PayoutStatus[] = dataset('platform/finance/in-flight');
export const monthEarnings = (vendorId: string, month: string) => r2(TXNS.filter((t) => t.vendorId === vendorId && t.month === month).reduce((a, t) => a + t.settleEarn, 0));
export const PAYOUTS0 = dataset('platform/finance/payouts');

/** Vendor ledger in the vendor’s settlement currency. Only settled earnings are available for payout. */
export function vendorLedger(vendorId: string, payoutsList: Payout[], from = '0000', to = '9999') {
  const v = finVendor(vendorId);
  const txs = TXNS.filter((t) => t.vendorId === vendorId && t.at.slice(0, 10) >= from && t.at.slice(0, 10) <= to);
  const S = (f: (t: Txn) => number, sel = (_t: Txn) => true) => r2(txs.filter(sel).reduce((a, t) => a + f(t) * t.fxSettle, 0));
  const sales = S((t) => t.gross - t.discount, isCaptured);
  const refunds = S((t) => t.refund);
  const chargebacks = S((t) => t.chargeback);
  const commission = S((t) => t.commission);
  const earnings = r2(sales - refunds - chargebacks - commission);
  const hold = S((t) => t.vendorEarn, (t) => settlementOf(t) === 'In hold period');
  const adjustments = r2(ADJUSTMENTS.filter((a) => a.vendorId === vendorId && a.at.slice(0, 10) >= from && a.at.slice(0, 10) <= to).reduce((a, x) => a + x.amount, 0));
  const ps = payoutsList.filter((p) => p.vendorId === vendorId);
  const paid = r2(ps.filter((p) => p.status === 'Completed').reduce((a, p) => a + p.payable, 0));
  const inFlight = r2(ps.filter((p) => IN_FLIGHT.includes(p.status)).reduce((a, p) => a + p.payable, 0));
  // Available is all-time (not period filtered): settled earnings + adjustments − completed − in-flight payouts
  const allSettled = r2(TXNS.filter((t) => t.vendorId === vendorId && settlementOf(t) !== 'In hold period').reduce((a, t) => a + t.settleEarn, 0));
  const allAdj = r2(ADJUSTMENTS.filter((a) => a.vendorId === vendorId).reduce((a, x) => a + x.amount, 0));
  const available = r2(allSettled + allAdj - paid - inFlight);
  return { v, currency: v.settle, txs, sales, refunds, chargebacks, commission, earnings, hold, adjustments, paid, inFlight, available, disputed: txs.filter((t) => t.status === 'Chargeback').length };
}export const PLANS0: Plan[] = dataset('platform/finance/plans');
/** Subscription revenue per month in USD (sample): monthly plans × subscribers, annual plans recognised monthly. */
export const SUBS_USD = MONTHS.map((_, i) => r2(149 * Math.min(4, 1 + Math.floor(i / 6)) + (i >= 9 ? 4900 / 12 : 0) + 299 * Math.min(3, 1 + Math.floor(i / 8))));
export const subsUsd = (month: string) => SUBS_USD[MONTHS.indexOf(month)] ?? 0;export const AUDIT0: AuditEvent[] = dataset('platform/finance/audit');
export const ADMIN_SESSIONS = dataset('platform/finance/admin-sessions');
