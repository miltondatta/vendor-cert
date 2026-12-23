/* Types for the platformFinance demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */

export type Cur = 'USD' | 'EUR' | 'GBP';
/* ---------------- Academies & products ---------------- */
export type ProductType = 'Mock examination' | 'Practice bundle' | 'Question set' | 'Readiness assessment';
export type FinProduct = { id: string; academyId: string; title: string; type: ProductType; usd: number };
export type PayoutMethod = { type: 'Bank transfer' | 'PayPal'; label: string; masked: string };
export type FinAcademy = { orgId: string; industry: string; settle: Cur; since: string; until?: string; weight: number; method: PayoutMethod; contact: { name: string; email: string } };
/* ---------------- commission rules ---------------- */
export type RuleScope = 'Global' | 'Industry' | 'Academy';
export type RuleType = 'Percentage' | 'Fixed' | 'Tiered';
export type Tier = { from: number; to: number | null; rate: number };
export type RuleStatus = 'Active' | 'Scheduled' | 'Inactive';
export type RuleChange = { at: string; by: string; text: string; before?: string; after?: string };
export type CommissionRule = {
  id: string; name: string; desc: string; scope: RuleScope; industry?: string; academyId?: string; type: RuleType;
  rate?: number; fixedUsd?: number; tiers?: Tier[]; productTypes: ProductType[]; from: string; to: string | null; priority: number; status: RuleStatus; history: RuleChange[];
};
/* ---------------- transactions ---------------- */
export type TxStatus = 'Successful' | 'Pending' | 'Failed' | 'Refunded' | 'Partially refunded' | 'Chargeback';
export type PayMethod = 'Card' | 'Digital wallet' | 'Bank transfer' | 'Corporate invoice';
export type Customer = { name: string; email: string; type: 'Candidate' | 'Corporate'; country: string; billing: string };
export type Txn = {
  id: string; order: string; ref: string; at: string; month: string; customer: Customer; academyId: string; productId: string; productType: ProductType; industry: string;
  qty: number; unit: number; currency: Cur; fxUsd: number; fxSettle: number; method: PayMethod; status: TxStatus; failure?: string;
  gross: number; discount: number; coupon?: string; tax: number; refund: number; chargeback: number; cbFee: number;
  ruleId: string; rateText: string; commission: number; fee: number; academyEarn: number; settleEarn: number;
};
export type RefundStatus = 'Requested' | 'Under review' | 'Approved' | 'Rejected' | 'Processed';
export type Refund = { id: string; txnId: string; amount: number; currency: Cur; reason: string; requested: string; status: RefundStatus; decided?: string; ref?: string; note?: string; partial: boolean };
export type Settlement = 'Settled' | 'In hold period' | 'Disputed' | 'Refunded' | 'Not captured';
/* ---------------- adjustments ---------------- */
export type Adjustment = { id: string; academyId: string; amount: number; currency: Cur; reason: string; at: string; by: string; payoutMonth: string };
/* ---------------- payouts ---------------- */
export type PayoutStatus = 'Requested' | 'Under review' | 'Approved' | 'Processing' | 'Completed' | 'Failed' | 'On hold' | 'Rejected';
export type PayoutEvent = { at: string; by: string; status: PayoutStatus | 'Note'; text: string };
export type Payout = { id: string; academyId: string; currency: Cur; period: string; requested: number; payable: number; fee: number; requestDate: string; due: string; status: PayoutStatus; method: PayoutMethod; reviewer?: string; history: PayoutEvent[]; note?: string; replaces?: string };
/* ---------------- subscriptions (platform plans, NOT exam product prices) ---------------- */
export type Plan = { id: string; name: string; audience: 'Academy' | 'Corporate'; desc: string; price: number; cycle: 'Monthly' | 'Annual'; features: string[]; limits: string; status: 'Active' | 'Draft' | 'Retired'; available: boolean; subscribers: number };
/* ---------------- audit log ---------------- */
export type AuditResult = 'Success' | 'Failed' | 'Denied';
export type AuditEvent = { id: string; at: string; admin: string; action: string; module: string; target: string; ip: string; result: AuditResult; desc: string; before?: string; after?: string; reason?: string };

/* ---------------- seed dataset shapes ---------------- */
/** `CURS` · platform/finance/curs.json */
export type CursSeed = Cur[];
/** `REPORT_RATE` · platform/finance/report-rate.json */
export type ReportRateSeed = Record<Cur, number>;
/** `MONTHS` · platform/finance/months.json */
export type MonthsSeed = string[];
/** `FIN_ACADEMIES` · platform/finance/fin-vendors.json */
export type FinAcademiesSeed = FinAcademy[];
/** `PRODUCTS6` · platform/finance/products6.json */
export type Products6Seed = FinProduct[];
/** `RULES0` · platform/finance/rules.json */
export type RulesSeed = CommissionRule[];
/** `SCOPE_RANK` · platform/finance/scope-rank.json */
export type ScopeRankSeed = Record<RuleScope, number>;
/** `FIRST` · platform/finance/first.json */
export type FirstSeed = string[];
/** `LAST` · platform/finance/last.json */
export type LastSeed = string[];
/** `COUNTRIES` · platform/finance/countries.json */
export type CountriesSeed = [string, Cur][];
/** `CORPS` · platform/finance/corps.json */
export type CorpsSeed = Customer[];
/** `FAILS` · platform/finance/fails.json */
export type FailsSeed = string[];
/** `REFUND_REASONS` · platform/finance/refund-reasons.json */
export type RefundReasonsSeed = string[];
/** `TXNS` · platform/finance/txns.json */
export type TxnsSeed = Txn[];
/** `REFUNDS0` · platform/finance/refunds.json */
export type RefundsSeed = Refund[];
/** `ADJUSTMENTS` · platform/finance/adjustments.json */
export type AdjustmentsSeed = Adjustment[];
/** `IN_FLIGHT` · platform/finance/in-flight.json */
export type InFlightSeed = PayoutStatus[];
/** `PAYOUTS0` · platform/finance/payouts.json */
export type PayoutsSeed = Payout[];
/** `PLANS0` · platform/finance/plans.json */
export type PlansSeed = Plan[];
/** `AUDIT0` · platform/finance/audit.json */
export type AuditSeed = AuditEvent[];
/** `ADMIN_SESSIONS` · platform/finance/admin-sessions.json */
export type AdminSessionsSeed = ({ id: string; admin: string; role: string; device: string; ip: string; location: string; started: string; current: boolean; } | { id: string; admin: string; role: string; device: string; ip: string; location: string; started: string; current?: undefined; })[];
