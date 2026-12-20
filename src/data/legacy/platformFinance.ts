/* VCS · M6 — Finance & Settings sample data. Demonstration data only.
   Everything financial is derived from ONE generated transaction ledger, so dashboards, reports, vendor statements and
   payouts reconcile by construction:
     Net sales        = Gross − Discount − Refund − Chargeback
     Net sales        = Platform commission + Vendor earnings        (commission uses the rule SNAPSHOT stored on the transaction)
     Net platform rev = Commission + Subscription fees − Processing fees − Chargeback fees − Vendor adjustments
     Tax is collected on behalf of tax authorities and is never revenue.
   Amounts on a transaction are in its presentment currency; fxUsd / fxSettle are the conversion SNAPSHOTS taken at payment time. */

export const TODAY = '2026-12-18';
export type Cur = 'USD' | 'EUR' | 'GBP';
export const CURS: Cur[] = ['USD', 'EUR', 'GBP'];
/** Sample reporting rates (1 USD = x) used only to present USD totals in another reporting currency. */
export const REPORT_RATE: Record<Cur, number> = { USD: 1, EUR: 0.92, GBP: 0.79 };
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
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261218);
const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];

/** Months Jan 2025 … Dec 2026 */
export const MONTHS = Array.from({ length: 24 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
export const monthLabel = (m: string) => new Date(`${m}-01T00:00`).toLocaleString('en-US', { month: 'short' }) + (m.endsWith('-01') ? ` ${m.slice(2, 4)}` : '');
const FX: Record<Cur, (mi: number) => number> = { USD: () => 1, EUR: (mi) => r2(1.06 + 0.035 * Math.sin(mi / 3.2)) * 1, GBP: (mi) => r2(1.25 + 0.03 * Math.cos(mi / 4)) };
export const fxUsd = (c: Cur, month: string) => FX[c](Math.max(0, MONTHS.indexOf(month)));

/* ---------------- vendors & products ---------------- */
export type ProductType = 'Mock examination' | 'Practice bundle' | 'Question set' | 'Readiness assessment';
export type FinProduct = { id: string; vendorId: string; title: string; type: ProductType; usd: number };
export type PayoutMethod = { type: 'Bank transfer' | 'PayPal'; label: string; masked: string };
export type FinVendor = { orgId: string; industry: string; settle: Cur; since: string; until?: string; weight: number; method: PayoutMethod; contact: { name: string; email: string } };
export const FIN_VENDORS: FinVendor[] = [
  { orgId: 'ORG-2001', industry: 'Information Technology', settle: 'GBP', since: '2025-01', weight: 1.7, method: { type: 'Bank transfer', label: 'Sample Bank UK · GBP account', masked: '•••• 4821' }, contact: { name: 'Daniel Mensah', email: 'd.mensah@northwind-cert.example' } },
  { orgId: 'ORG-2002', industry: 'Healthcare', settle: 'USD', since: '2025-01', weight: 1.3, method: { type: 'Bank transfer', label: 'Sample Bank Singapore · USD account', masked: '•••• 0937' }, contact: { name: 'Priya Raman', email: 'p.raman@meridian-health.example' } },
  { orgId: 'ORG-2003', industry: 'Engineering', settle: 'USD', since: '2025-02', weight: 1.0, method: { type: 'Bank transfer', label: 'Sample National Bank US', masked: '•••• 5510' }, contact: { name: 'Michael Torres', email: 'm.torres@atlas-eng.example' } },
  { orgId: 'ORG-2007', industry: 'Information Technology', settle: 'EUR', since: '2025-05', until: '2026-11-20', weight: 0.8, method: { type: 'Bank transfer', label: 'Sample Banque · EUR IBAN', masked: 'FR76 •••• •••• 3304' }, contact: { name: 'Camille Laurent', email: 'c.laurent@quantia.example' } },
  { orgId: 'ORG-2009', industry: 'Project Management', settle: 'USD', since: '2025-03', weight: 0.9, method: { type: 'PayPal', label: 'PayPal business account', masked: 'p••••@cornerstone-pm.example' }, contact: { name: 'Liam O’Connor', email: 'l.oconnor@cornerstone-pm.example' } },
  { orgId: 'ORG-2021', industry: 'Education', settle: 'USD', since: '2026-09', weight: 0.7, method: { type: 'Bank transfer', label: 'Sample Bank Kenya · USD account', masked: '•••• 7716' }, contact: { name: 'Wanjiru Kamau', email: 'w.kamau@edupath.example' } },
];
export const finVendor = (id: string) => FIN_VENDORS.find((v) => v.orgId === id)!;
export const PRODUCTS6: FinProduct[] = [
  { id: 'p-csa-mock', vendorId: 'ORG-2001', title: 'Cloud Security Associate – Full Mock Examination', type: 'Mock examination', usd: 34 },
  { id: 'p-csa-bundle', vendorId: 'ORG-2001', title: 'Cloud Security Associate – 3 Practice Exams Bundle', type: 'Practice bundle', usd: 79 },
  { id: 'p-cap-sim', vendorId: 'ORG-2001', title: 'Cloud Architecture Professional – Full Simulation', type: 'Mock examination', usd: 159 },
  { id: 'p-ccn-ready', vendorId: 'ORG-2002', title: 'Critical Care Nursing – Readiness Assessment', type: 'Readiness assessment', usd: 42 },
  { id: 'p-pccn', vendorId: 'ORG-2002', title: 'Paediatric Critical Care Nursing – Mock Examination', type: 'Mock examination', usd: 45 },
  { id: 'p-ptc-qs', vendorId: 'ORG-2002', title: 'Pharmacy Technician – Practice Question Set', type: 'Question set', usd: 19 },
  { id: 'p-sef-mock', vendorId: 'ORG-2003', title: 'Structural Engineering Fundamentals – Mock Exam', type: 'Mock examination', usd: 39 },
  { id: 'p-ees', vendorId: 'ORG-2003', title: 'Electrical Engineering Safety – Readiness Assessment', type: 'Readiness assessment', usd: 32 },
  { id: 'p-ohs', vendorId: 'ORG-2003', title: 'Site Safety Supervisor – Practice Exam', type: 'Mock examination', usd: 27 },
  { id: 'p-qda', vendorId: 'ORG-2007', title: 'Data Analyst Associate – Mock Exam', type: 'Mock examination', usd: 29 },
  { id: 'p-qml', vendorId: 'ORG-2007', title: 'Machine Learning Engineer – Practice Bundle', type: 'Practice bundle', usd: 89 },
  { id: 'p-qdpa', vendorId: 'ORG-2007', title: 'Data Platform Architect – Full Simulation', type: 'Mock examination', usd: 169 },
  { id: 'p-pdp-qs', vendorId: 'ORG-2009', title: 'Project Delivery Professional – Practice Questions', type: 'Question set', usd: 25 },
  { id: 'p-asp-full', vendorId: 'ORG-2009', title: 'Agile Scrum Practitioner – Full Mock', type: 'Mock examination', usd: 36 },
  { id: 'p-tlr', vendorId: 'ORG-2021', title: 'Teaching Licensure Readiness – Assessment', type: 'Readiness assessment', usd: 31 },
  { id: 'p-cmq', vendorId: 'ORG-2021', title: 'Classroom Management – Question Set', type: 'Question set', usd: 15 },
];
export const productById = (id: string) => PRODUCTS6.find((p) => p.id === id)!;

/* ---------------- commission rules ---------------- */
export type RuleScope = 'Global' | 'Industry' | 'Vendor';
export type RuleType = 'Percentage' | 'Fixed' | 'Tiered';
export type Tier = { from: number; to: number | null; rate: number };
export type RuleStatus = 'Active' | 'Scheduled' | 'Inactive';
export type RuleChange = { at: string; by: string; text: string; before?: string; after?: string };
export type CommissionRule = {
  id: string; name: string; desc: string; scope: RuleScope; industry?: string; vendorId?: string; type: RuleType;
  rate?: number; fixedUsd?: number; tiers?: Tier[]; productTypes: ProductType[]; from: string; to: string | null; priority: number; status: RuleStatus; history: RuleChange[];
};
export const RULES0: CommissionRule[] = [
  { id: 'CR-001', name: 'Global platform default', desc: 'Default commission on every marketplace sale when no industry or vendor rule applies.', scope: 'Global', type: 'Percentage', rate: 20, productTypes: [], from: '2025-01-01', to: null, priority: 300, status: 'Active',
    history: [{ at: '2024-12-02T10:00', by: 'Farida Rahman', text: 'Created rule', after: '20% · from 01 Jan 2025' }] },
  { id: 'CR-002', name: 'Marketplace launch promotion', desc: 'Reduced global rate for the first quarter after launch.', scope: 'Global', type: 'Percentage', rate: 15, productTypes: [], from: '2025-01-01', to: '2025-03-31', priority: 290, status: 'Inactive',
    history: [{ at: '2024-12-02T10:05', by: 'Farida Rahman', text: 'Created rule', after: '15% · 01 Jan – 31 Mar 2025' }, { at: '2025-04-01T00:00', by: 'System', text: 'Expired at end date', before: 'Active', after: 'Inactive' }] },
  { id: 'CR-003', name: 'Healthcare sector rate', desc: 'Lower rate to grow clinical readiness content.', scope: 'Industry', industry: 'Healthcare', type: 'Percentage', rate: 15, productTypes: [], from: '2025-06-01', to: null, priority: 200, status: 'Active',
    history: [{ at: '2025-05-20T14:12', by: 'Tomás Herrera', text: 'Created rule', after: '15% · from 01 Jun 2025' }] },
  { id: 'CR-004', name: 'Information Technology tiered rate', desc: 'Tiered by unit price (USD equivalent): premium simulations carry a lower rate.', scope: 'Industry', industry: 'Information Technology', type: 'Tiered',
    tiers: [{ from: 0, to: 50, rate: 22 }, { from: 50, to: 150, rate: 18 }, { from: 150, to: null, rate: 15 }], productTypes: [], from: '2026-03-01', to: null, priority: 210, status: 'Active',
    history: [{ at: '2026-02-10T09:30', by: 'Farida Rahman', text: 'Created rule', after: '22% / 18% / 15% · from 01 Mar 2026' }, { at: '2026-02-24T11:02', by: 'Jonas Weber', text: 'Updated top tier', before: '≥ USD 150: 16%', after: '≥ USD 150: 15%' }] },
  { id: 'CR-005', name: 'Northwind partner rate', desc: 'Negotiated vendor rate under the 2026 partner agreement.', scope: 'Vendor', vendorId: 'ORG-2001', type: 'Percentage', rate: 12, productTypes: [], from: '2026-01-01', to: null, priority: 100, status: 'Active',
    history: [{ at: '2025-12-15T16:40', by: 'Farida Rahman', text: 'Created rule', after: '12% · from 01 Jan 2026' }] },
  { id: 'CR-006', name: 'Cornerstone fixed fee', desc: 'Fixed platform fee per unit under the 2027 agreement.', scope: 'Vendor', vendorId: 'ORG-2009', type: 'Fixed', fixedUsd: 4.5, productTypes: [], from: '2027-01-01', to: null, priority: 110, status: 'Scheduled',
    history: [{ at: '2026-12-09T13:20', by: 'Tomás Herrera', text: 'Created rule', after: 'USD 4.50 per unit · from 01 Jan 2027' }] },
  { id: 'CR-007', name: 'Engineering sector rate', desc: 'Standard engineering and construction rate.', scope: 'Industry', industry: 'Engineering', type: 'Percentage', rate: 18, productTypes: [], from: '2025-01-01', to: null, priority: 220, status: 'Active',
    history: [{ at: '2024-12-02T10:10', by: 'Farida Rahman', text: 'Created rule', after: '18% · from 01 Jan 2025' }] },
  { id: 'CR-008', name: 'Engineering winter promotion', desc: 'Seasonal rate on mock examinations and readiness assessments.', scope: 'Industry', industry: 'Engineering', type: 'Percentage', rate: 16, productTypes: ['Mock examination', 'Readiness assessment'], from: '2026-12-01', to: '2027-02-28', priority: 215, status: 'Active',
    history: [{ at: '2026-11-25T10:45', by: 'Aisha Karim', text: 'Created rule', after: '16% · 01 Dec 2026 – 28 Feb 2027' }] },
];
const SCOPE_RANK: Record<RuleScope, number> = { Vendor: 0, Industry: 1, Global: 2 };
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
  r.type === 'Fixed' ? Math.min(net, r2((r.fixedUsd! / fx) * qty)) : r2((net * rateFor(r, unitUsd)) / 100);

/* ---------------- transactions ---------------- */
export type TxStatus = 'Successful' | 'Pending' | 'Failed' | 'Refunded' | 'Partially refunded' | 'Chargeback';
export type PayMethod = 'Card' | 'Digital wallet' | 'Bank transfer' | 'Corporate invoice';
export type Customer = { name: string; email: string; type: 'Candidate' | 'Corporate'; country: string; billing: string };
export type Txn = {
  id: string; order: string; ref: string; at: string; month: string; customer: Customer; vendorId: string; productId: string; productType: ProductType; industry: string;
  qty: number; unit: number; currency: Cur; fxUsd: number; fxSettle: number; method: PayMethod; status: TxStatus; failure?: string;
  gross: number; discount: number; coupon?: string; tax: number; refund: number; chargeback: number; cbFee: number;
  ruleId: string; rateText: string; commission: number; fee: number; vendorEarn: number; settleEarn: number;
};
const FIRST = ['Amara', 'Rahul', 'Sofia', 'Kenji', 'Fatima', 'Lucas', 'Chen', 'Olivia', 'Mateo', 'Aisha', 'Noah', 'Ingrid', 'Tariq', 'Elena', 'Kwame', 'Yuki', 'Hannah', 'Omar', 'Lea', 'Diego', 'Nadia', 'Samuel', 'Mei', 'Pedro'];
const LAST = ['Okafor', 'Sharma', 'Rossi', 'Tanaka', 'Hassan', 'Moreau', 'Wei', 'Brown', 'García', 'Bello', 'Schmidt', 'Larsen', 'Aziz', 'Popescu', 'Mensah', 'Sato', 'Becker', 'Haddad', 'Dubois', 'Silva', 'Novak', 'Adeyemi', 'Lin', 'Costa'];
const COUNTRIES: [string, Cur][] = [['United States', 'USD'], ['United States', 'USD'], ['India', 'USD'], ['Nigeria', 'USD'], ['Canada', 'USD'], ['Philippines', 'USD'], ['Singapore', 'USD'], ['United Kingdom', 'GBP'], ['United Kingdom', 'GBP'], ['Germany', 'EUR'], ['France', 'EUR'], ['Netherlands', 'EUR'], ['Ireland', 'EUR'], ['Spain', 'EUR']];
const CORPS: Customer[] = [
  { name: 'Harbor Logistics Group', email: 'learning@harbor-logistics.example', type: 'Corporate', country: 'Netherlands', billing: 'Harbor Logistics Group BV · Rotterdam, Netherlands · VAT NL•••••••B01' },
  { name: 'Kestrel Hospitals', email: 'education@kestrel-hospitals.example', type: 'Corporate', country: 'United Kingdom', billing: 'Kestrel Hospitals Trust · Leeds, United Kingdom · VAT GB•••••••42' },
  { name: 'Lumen Analytics Ltd', email: 'people@lumen-analytics.example', type: 'Corporate', country: 'Ireland', billing: 'Lumen Analytics Limited · Dublin, Ireland · VAT IE•••••••8W' },
];
const FAILS = ['Card declined by issuer', 'Insufficient funds', '3-D Secure authentication failed', 'Payment session expired'];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso.slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);

export type RefundStatus = 'Requested' | 'Under review' | 'Approved' | 'Rejected' | 'Processed';
export type Refund = { id: string; txnId: string; amount: number; currency: Cur; reason: string; requested: string; status: RefundStatus; decided?: string; ref?: string; note?: string; partial: boolean };
const REFUND_REASONS = ['Purchased the wrong product', 'Duplicate purchase', 'Technical issue prevented access to the exam', 'Product content did not match the description', 'Corporate seat no longer needed'];

function generate() {
  const txns: Txn[] = []; const refunds: Refund[] = [];
  let n = 4100, rf = 700;
  MONTHS.forEach((month, mi) => {
    const days = month === '2026-12' ? 18 : new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
    const vendors = FIN_VENDORS.filter((v) => v.since <= month && (!v.until || v.until.slice(0, 7) >= month));
    const wsum = vendors.reduce((a, v) => a + v.weight, 0);
    const count = Math.round((14 + mi * 1.45 + (mi % 12 === 8 || mi % 12 === 9 ? 6 : 0)) * (days / 30));
    for (let k = 0; k < count; k++) {
      let x = R() * wsum; const v = vendors.find((vv) => (x -= vv.weight) < 0) ?? vendors[0];
      const day = String(1 + Math.floor(R() * days)).padStart(2, '0');
      let at = `${month}-${day}T${String(7 + Math.floor(R() * 14)).padStart(2, '0')}:${String(Math.floor(R() * 60)).padStart(2, '0')}`;
      if (v.until && at.slice(0, 10) > v.until) at = `${v.until}T10:00`;
      const products = PRODUCTS6.filter((p) => p.vendorId === v.orgId);
      const p = pick(products);
      const corp = R() < 0.12;
      let customer: Customer; let currency: Cur;
      if (corp) { customer = pick(CORPS); currency = customer.country === 'United Kingdom' ? 'GBP' : 'EUR'; }
      else { const [country, c] = pick(COUNTRIES); const f = pick(FIRST), l = pick(LAST); currency = c; customer = { name: `${f} ${l}`, email: `${f.toLowerCase()}.${l.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}@example.com`, type: 'Candidate', country, billing: `${country} · card billing address on file` }; }
      if (v.orgId === 'ORG-2007') currency = 'EUR';
      const fx = fxUsd(currency, month);
      const qty = corp ? 5 + Math.floor(R() * 21) : 1;
      const unit = currency === 'USD' ? p.usd : r2(p.usd / fx);
      const gross = r2(unit * qty);
      const couponR = R(); const coupon = !corp && couponR < 0.14 ? (couponR < 0.05 ? 'SAVE20' : 'WELCOME10') : corp ? 'VOLUME15' : undefined;
      const discount = coupon ? r2(gross * (coupon === 'SAVE20' ? 0.2 : coupon === 'VOLUME15' ? 0.15 : 0.1)) : 0;
      const tax = currency === 'USD' ? 0 : r2((gross - discount) * 0.2);
      const age = daysBetween(at, TODAY);
      const sr = R();
      let status: TxStatus = age <= 1 && sr < 0.3 ? 'Pending' : sr < 0.04 ? 'Failed' : 'Successful';
      const method: PayMethod = corp ? (R() < 0.6 ? 'Corporate invoice' : 'Bank transfer') : R() < 0.74 ? 'Card' : 'Digital wallet';
      const id = `TXN-${month.slice(2, 4)}${month.slice(5)}-${String(++n).padStart(5, '0')}`;
      let refund = 0, chargeback = 0, cbFee = 0;
      if (status === 'Successful' && R() < 0.05) {
        const partial = qty > 1 || R() < 0.35; const amt = partial ? r2((gross - discount) * (qty > 1 ? Math.min(0.6, 2 / qty) : 0.5)) : r2(gross - discount);
        const requested = addDays(at, 1 + Math.floor(R() * 6));
        const old = daysBetween(requested, TODAY) > 9;
        const st: RefundStatus = old ? (R() < 0.85 ? 'Processed' : 'Rejected') : (['Requested', 'Under review', 'Approved', 'Rejected'] as RefundStatus[])[Math.floor(R() * 4)];
        const rid = `RFD-${String(++rf).padStart(5, '0')}`;
        refunds.push({ id: rid, txnId: id, amount: amt, currency, reason: pick(REFUND_REASONS), requested, status: st, partial, decided: st === 'Processed' || st === 'Rejected' || st === 'Approved' ? addDays(requested, 2) : undefined, ref: st === 'Processed' ? `re_••••${Math.floor(R() * 9000 + 1000)}` : undefined, note: st === 'Rejected' ? 'Exam attempt already completed; outside refund policy.' : undefined });
        if (st === 'Processed') { refund = amt; status = partial ? 'Partially refunded' : 'Refunded'; }
      }
      const unitUsd = r2(unit * fx);
      const { rule } = resolveRule(RULES0, v.orgId, v.industry, p.type, at, false);
      const captured = status !== 'Pending' && status !== 'Failed';
      const net = captured ? r2(gross - discount - refund - chargeback) : 0;
      const commission = captured ? commissionOf(rule, net, qty, unitUsd, fx) : 0;
      const fee = captured ? r2((gross - discount + tax) * 0.029 + 0.3 / fx) : 0;
      const vendorEarn = r2(net - commission);
      const fxSettle = r2((fx / fxUsd(v.settle, month)) * 10000) / 10000;
      txns.push({ id, order: `ORD-${month.slice(2, 4)}${month.slice(5)}-${String(n + 3100).padStart(5, '0')}`, ref: `pay_••••${Math.floor(R() * 9000 + 1000)}`, at, month, customer, vendorId: v.orgId, productId: p.id, productType: p.type, industry: v.industry,
        qty, unit, currency, fxUsd: fx, fxSettle, method, status, failure: status === 'Failed' ? pick(FAILS) : undefined, gross, discount, coupon, tax, refund, chargeback, cbFee,
        ruleId: rule.id, rateText: `${rule.type === 'Fixed' ? `USD ${rule.fixedUsd!.toFixed(2)} per unit` : `${rateFor(rule, unitUsd)}%`} · ${rule.id} ${rule.name}`, commission, fee, vendorEarn, settleEarn: r2(vendorEarn * fxSettle) });
    }
  });
  txns.sort((a, b) => (a.at < b.at ? 1 : -1));
  // Two chargebacks (disputes) — represented separately from refunds.
  [txns.find((t) => t.month === '2026-10' && t.status === 'Successful' && t.vendorId === 'ORG-2009' && t.qty === 1), txns.find((t) => t.month === '2026-11' && t.status === 'Successful' && t.vendorId === 'ORG-2003' && t.qty === 1)].forEach((t) => {
    if (!t) return;
    t.status = 'Chargeback'; t.chargeback = r2(t.gross - t.discount); t.cbFee = r2(15 / t.fxUsd); t.commission = 0; t.vendorEarn = 0; t.settleEarn = 0;
  });
  // Keep a realistic open queue: recent eligible purchases with refund requests still in progress (no amounts change until processed).
  const openStates: RefundStatus[] = ['Requested', 'Requested', 'Under review', 'Approved'];
  txns.filter((t) => t.status === 'Successful' && !refunds.some((r) => r.txnId === t.id) && daysBetween(t.at.slice(0, 10), TODAY) >= 2 && daysBetween(t.at.slice(0, 10), TODAY) <= 12)
    .filter((_, i) => i % 3 === 1).slice(0, openStates.length).forEach((t, i) => {
      const st = openStates[i]; const partial = t.qty > 1; const amt = partial ? r2((t.gross - t.discount) * Math.min(0.6, 2 / t.qty)) : r2(t.gross - t.discount);
      const requested = addDays(t.at.slice(0, 10), 1);
      refunds.push({ id: `RFD-${String(++rf).padStart(5, '0')}`, txnId: t.id, amount: amt, currency: t.currency, reason: REFUND_REASONS[i % REFUND_REASONS.length], requested, status: st, partial, decided: st === 'Approved' ? addDays(requested, 1) : undefined });
    });
  return { txns, refunds: refunds.sort((a, b) => (a.requested < b.requested ? 1 : -1)) };
}
const GEN = generate();
export const TXNS: Txn[] = GEN.txns;
export const REFUNDS0: Refund[] = GEN.refunds;
export const txnById = (id: string) => TXNS.find((t) => t.id === id);
export const isCaptured = (t: Txn) => t.status !== 'Pending' && t.status !== 'Failed';
export const netSales = (t: Txn) => (isCaptured(t) ? r2(t.gross - t.discount - t.refund - t.chargeback) : 0);
export const platformNet = (t: Txn) => r2(t.commission - t.fee - t.cbFee);
export type Settlement = 'Settled' | 'In hold period' | 'Disputed' | 'Refunded' | 'Not captured';
export const HOLD_DAYS = 7;
export const settlementOf = (t: Txn): Settlement => (!isCaptured(t) ? 'Not captured' : t.status === 'Chargeback' ? 'Disputed' : t.status === 'Refunded' ? 'Refunded' : daysBetween(t.at, TODAY) < HOLD_DAYS ? 'In hold period' : 'Settled');

/* ---------------- adjustments ---------------- */
export type Adjustment = { id: string; vendorId: string; amount: number; currency: Cur; reason: string; at: string; by: string; payoutMonth: string };
export const ADJUSTMENTS: Adjustment[] = [
  { id: 'ADJ-0031', vendorId: 'ORG-2001', amount: 25, currency: 'GBP', reason: 'Goodwill credit — marketplace listing outage 14–15 Aug', at: '2026-08-16T12:00', by: 'Farida Rahman', payoutMonth: '2026-08' },
  { id: 'ADJ-0034', vendorId: 'ORG-2003', amount: -18, currency: 'USD', reason: 'Correction — vendor earnings recorded twice on a corporate order', at: '2026-09-22T09:40', by: 'Jonas Weber', payoutMonth: '2026-09' },
  { id: 'ADJ-0038', vendorId: 'ORG-2002', amount: 40, currency: 'USD', reason: 'Platform co-funding of the Q4 nursing campaign discount', at: '2026-11-05T15:10', by: 'Tomás Herrera', payoutMonth: '2026-11' },
  { id: 'ADJ-0041', vendorId: 'ORG-2009', amount: -12.4, currency: 'USD', reason: 'Commission adjustment — corrected rate on a disputed corporate order', at: '2026-12-08T10:25', by: 'Farida Rahman', payoutMonth: '2026-12' },
];

/* ---------------- payouts ---------------- */
export type PayoutStatus = 'Requested' | 'Under review' | 'Approved' | 'Processing' | 'Completed' | 'Failed' | 'On hold' | 'Rejected';
export type PayoutEvent = { at: string; by: string; status: PayoutStatus | 'Note'; text: string };
export type Payout = { id: string; vendorId: string; currency: Cur; period: string; requested: number; payable: number; fee: number; requestDate: string; due: string; status: PayoutStatus; method: PayoutMethod; reviewer?: string; history: PayoutEvent[]; note?: string; replaces?: string };
export const IN_FLIGHT: PayoutStatus[] = ['Requested', 'Under review', 'Approved', 'Processing', 'On hold'];
const payoutFee = (m: PayoutMethod, amt: number) => (m.type === 'PayPal' ? Math.min(20, r2(amt * 0.02)) : Math.min(25, r2(amt * 0.005)));
export const monthEarnings = (vendorId: string, month: string) => r2(TXNS.filter((t) => t.vendorId === vendorId && t.month === month).reduce((a, t) => a + t.settleEarn, 0));
const nextMonth = (m: string) => MONTHS[MONTHS.indexOf(m) + 1] ?? '2027-01';
function payouts(): Payout[] {
  const out: Payout[] = [];
  FIN_VENDORS.forEach((v) => {
    MONTHS.filter((m) => m >= v.since && m <= '2026-11').forEach((m) => {
      const earn = r2(monthEarnings(v.orgId, m) + ADJUSTMENTS.filter((a) => a.vendorId === v.orgId && a.payoutMonth === m).reduce((x, a) => x + a.amount, 0));
      if (earn <= 0) return;
      const req = `${nextMonth(m)}-03`; const id = `PO-${nextMonth(m).slice(2, 4)}${nextMonth(m).slice(5)}-${v.orgId.slice(-2)}`;
      const base: Payout = { id, vendorId: v.orgId, currency: v.settle, period: m, requested: earn, payable: earn, fee: payoutFee(v.method, earn), requestDate: req, due: addDays(req, 7), status: 'Completed', method: v.method, reviewer: 'Farida Rahman',
        history: [{ at: `${req}T09:00`, by: v.contact.name, status: 'Requested', text: `Requested payout for ${monthLabel(m)} earnings` }, { at: `${addDays(req, 1)}T11:00`, by: 'Farida Rahman', status: 'Approved', text: 'Approved after balance check' }, { at: `${addDays(req, 2)}T08:30`, by: 'System', status: 'Processing', text: 'Sent to the payout provider (simulated)' }, { at: `${addDays(req, 4)}T16:00`, by: 'System', status: 'Completed', text: 'Provider confirmed settlement (simulated)' }] };
      out.push(base);
    });
  });
  const P = (id: string) => out.find((p) => p.id === id)!;
  // Failed then replaced (Meridian, Sep earnings)
  const f = P('PO-2610-02'); const repl: Payout = { ...f, id: 'PO-2610-02R', replaces: f.id, requestDate: '2026-10-09', due: '2026-10-16', history: [{ at: '2026-10-09T10:00', by: 'Tomás Herrera', status: 'Approved', text: `Re-issued after ${f.id} failed; vendor confirmed corrected beneficiary name` }, { at: '2026-10-10T08:30', by: 'System', status: 'Processing', text: 'Sent to the payout provider (simulated)' }, { at: '2026-10-13T15:20', by: 'System', status: 'Completed', text: 'Provider confirmed settlement (simulated)' }] };
  f.status = 'Failed'; f.note = 'Beneficiary bank rejected the transfer: account name mismatch.'; f.history = [...f.history.slice(0, 3), { at: '2026-10-08T14:05', by: 'System', status: 'Failed', text: 'Beneficiary bank rejected the transfer: account name mismatch. Funds returned to the vendor balance.' }];
  out.push(repl);
  // Duplicate request rejected (Cornerstone, Aug)
  const d = P('PO-2609-09'); out.push({ ...d, id: 'PO-2609-09D', status: 'Rejected', requestDate: '2026-09-04', due: '2026-09-11', note: 'Duplicate request — PO-2609-09 already covers August earnings.', history: [{ at: '2026-09-04T08:12', by: d.method.masked, status: 'Requested', text: 'Requested payout for Aug earnings' }, { at: '2026-09-04T13:40', by: 'Aisha Karim', status: 'Rejected', text: 'Duplicate request — PO-2609-09 already covers August earnings.' }] });
  // December requests (Nov earnings) in every workflow state
  const set = (id: string, status: PayoutStatus, extra: Partial<Payout>, hist: PayoutEvent[]) => { const p = P(id); if (!p) return; Object.assign(p, { status, ...extra }); p.history = [p.history[0], ...hist]; };
  set('PO-2612-01', 'Completed', {}, [{ at: '2026-12-04T10:00', by: 'Farida Rahman', status: 'Approved', text: 'Approved after balance check' }, { at: '2026-12-05T08:30', by: 'System', status: 'Processing', text: 'Sent to the payout provider (simulated)' }, { at: '2026-12-09T15:00', by: 'System', status: 'Completed', text: 'Provider confirmed settlement (simulated)' }]);
  set('PO-2612-02', 'Processing', {}, [{ at: '2026-12-15T09:10', by: 'Tomás Herrera', status: 'Approved', text: 'Approved after balance check' }, { at: '2026-12-16T08:30', by: 'System', status: 'Processing', text: 'Sent to the payout provider (simulated). Awaiting settlement confirmation.' }]);
  set('PO-2612-03', 'Approved', { reviewer: 'Aisha Karim' }, [{ at: '2026-12-17T14:25', by: 'Aisha Karim', status: 'Approved', text: 'Approved. Not yet sent — approval does not transfer funds.' }]);
  set('PO-2612-07', 'On hold', { reviewer: 'Farida Rahman', note: 'Organization suspended on 20 Nov 2026 pending a moderation escalation (MOD-3104).' }, [{ at: '2026-12-04T09:30', by: 'Farida Rahman', status: 'On hold', text: 'On hold: organization suspended pending moderation escalation MOD-3104.' }]);
  set('PO-2612-09', 'Under review', { reviewer: 'Jonas Weber' }, [{ at: '2026-12-16T11:00', by: 'Jonas Weber', status: 'Under review', text: 'Checking a disputed corporate order from October before approval.' }]);
  set('PO-2612-21', 'Requested', { reviewer: undefined }, []);
  const e = P('PO-2612-21'); if (e) { e.requestDate = '2026-12-16'; e.due = '2026-12-23'; e.requested = r2(e.requested + 260); e.payable = e.requested; e.fee = payoutFee(e.method, e.payable); e.history[0] = { ...e.history[0], at: '2026-12-16T18:20', text: 'Requested payout including December sales' }; }
  return out.sort((a, b) => (a.requestDate < b.requestDate ? 1 : a.requestDate > b.requestDate ? -1 : a.id < b.id ? -1 : 1));
}
export const PAYOUTS0 = payouts();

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
}

/* ---------------- subscriptions (platform plans, NOT exam product prices) ---------------- */
export type Plan = { id: string; name: string; audience: 'Vendor' | 'Corporate'; desc: string; price: number; cycle: 'Monthly' | 'Annual'; features: string[]; limits: string; status: 'Active' | 'Draft' | 'Retired'; available: boolean; subscribers: number };
export const PLANS0: Plan[] = [
  { id: 'PL-VS', name: 'Vendor Starter', audience: 'Vendor', desc: 'List products on the marketplace with standard commission.', price: 0, cycle: 'Monthly', features: ['Up to 5 published products', 'Standard analytics', 'Email support'], limits: '5 products · 1,000 questions', status: 'Active', available: true, subscribers: 3 },
  { id: 'PL-VP', name: 'Vendor Professional', audience: 'Vendor', desc: 'For established vendors with larger catalogues.', price: 149, cycle: 'Monthly', features: ['Up to 40 published products', 'Advanced analytics', 'Coupon campaigns', 'Priority support'], limits: '40 products · 15,000 questions', status: 'Active', available: true, subscribers: 4 },
  { id: 'PL-VE', name: 'Vendor Enterprise', audience: 'Vendor', desc: 'Unlimited catalogue with a dedicated partner manager.', price: 4900, cycle: 'Annual', features: ['Unlimited products', 'Custom reporting', 'Dedicated partner manager'], limits: 'Unlimited', status: 'Active', available: true, subscribers: 1 },
  { id: 'PL-CT', name: 'Corporate Team', audience: 'Corporate', desc: 'Buy and assign practice exams to employees.', price: 299, cycle: 'Monthly', features: ['Up to 200 seats', 'Assignment dashboard', 'Invoice billing'], limits: '200 seats', status: 'Active', available: true, subscribers: 3 },
  { id: 'PL-CE', name: 'Corporate Enterprise (pilot)', audience: 'Corporate', desc: 'Pilot plan for large employers. Not yet on sale.', price: 0, cycle: 'Annual', features: ['Unlimited seats', 'SSO', 'Custom contract'], limits: 'Custom', status: 'Draft', available: false, subscribers: 0 },
];
/** Subscription revenue per month in USD (sample): monthly plans × subscribers, annual plans recognised monthly. */
export const SUBS_USD = MONTHS.map((_, i) => r2(149 * Math.min(4, 1 + Math.floor(i / 6)) + (i >= 9 ? 4900 / 12 : 0) + 299 * Math.min(3, 1 + Math.floor(i / 8))));
export const subsUsd = (month: string) => SUBS_USD[MONTHS.indexOf(month)] ?? 0;

/* ---------------- audit log ---------------- */
export type AuditResult = 'Success' | 'Failed' | 'Denied';
export type AuditEvent = { id: string; at: string; admin: string; action: string; module: string; target: string; ip: string; result: AuditResult; desc: string; before?: string; after?: string; reason?: string };
export const AUDIT0: AuditEvent[] = [
  { id: 'AUD-90412', at: '2026-12-18T09:42', admin: 'Farida Rahman', action: 'Signed in', module: 'Security', target: 'USR-10002 Farida Rahman', ip: '203.0.113.••', result: 'Success', desc: 'Administrator signed in with MFA.' },
  { id: 'AUD-90408', at: '2026-12-17T14:25', admin: 'Aisha Karim', action: 'Approved payout', module: 'Payouts', target: 'PO-2612-03 Atlas Engineering Group', ip: '198.51.100.••', result: 'Success', desc: 'Payout approved after balance check. Approval does not transfer funds.', before: 'Requested', after: 'Approved' },
  { id: 'AUD-90401', at: '2026-12-16T11:00', admin: 'Jonas Weber', action: 'Started payout review', module: 'Payouts', target: 'PO-2612-09 Cornerstone PM Partners', ip: '198.51.100.••', result: 'Success', desc: 'Payout moved to Under review.', before: 'Requested', after: 'Under review' },
  { id: 'AUD-90377', at: '2026-12-12T16:02', admin: 'Tomás Herrera', action: 'Changed setting', module: 'Settings', target: 'Payment settings · Refund window', ip: '203.0.113.••', result: 'Success', desc: 'Refund request window updated.', before: '14 days', after: '7 days', reason: 'Align with published refund policy v3.' },
  { id: 'AUD-90361', at: '2026-12-09T13:20', admin: 'Tomás Herrera', action: 'Created commission rule', module: 'Commission', target: 'CR-006 Cornerstone fixed fee', ip: '203.0.113.••', result: 'Success', desc: 'Scheduled vendor-specific rule.', after: 'USD 4.50 per unit · from 01 Jan 2027' },
  { id: 'AUD-90355', at: '2026-12-08T10:25', admin: 'Farida Rahman', action: 'Recorded adjustment', module: 'Finance', target: 'ADJ-0041 Cornerstone PM Partners', ip: '203.0.113.••', result: 'Success', desc: 'Vendor balance adjustment with reason.', after: '−USD 12.40', reason: 'Corrected rate on a disputed corporate order.' },
  { id: 'AUD-90340', at: '2026-12-05T08:51', admin: 'Mina Park', action: 'Changed setting', module: 'Security', target: 'Security settings · Session timeout', ip: '192.0.2.••', result: 'Denied', desc: 'Change blocked: requires the Platform Admin role.', before: '30 minutes', after: '240 minutes' },
  { id: 'AUD-90322', at: '2026-12-04T09:30', admin: 'Farida Rahman', action: 'Placed payout on hold', module: 'Payouts', target: 'PO-2612-07 Quantia Data School', ip: '203.0.113.••', result: 'Success', desc: 'Payout on hold while the organization is suspended.', before: 'Requested', after: 'On hold', reason: 'Organization suspended pending MOD-3104.' },
  { id: 'AUD-90298', at: '2026-11-25T10:45', admin: 'Aisha Karim', action: 'Created commission rule', module: 'Commission', target: 'CR-008 Engineering winter promotion', ip: '198.51.100.••', result: 'Success', desc: 'Industry rule overlapping CR-007 for selected product types.', after: '16% · 01 Dec 2026 – 28 Feb 2027' },
  { id: 'AUD-90260', at: '2026-11-20T17:05', admin: 'Farida Rahman', action: 'Suspended organization', module: 'Organizations', target: 'ORG-2007 Quantia Data School', ip: '203.0.113.••', result: 'Success', desc: 'Organization suspended.', before: 'Active', after: 'Suspended', reason: 'Escalated moderation case MOD-3104.' },
  { id: 'AUD-90211', at: '2026-11-14T08:03', admin: 'Jonas Weber', action: 'Exported report', module: 'Reports', target: 'Vendor earnings report · Oct 2026', ip: '198.51.100.••', result: 'Success', desc: 'CSV export generated (sample).' },
  { id: 'AUD-90180', at: '2026-10-08T14:05', admin: 'System', action: 'Payout failed', module: 'Payouts', target: 'PO-2610-02 Meridian Health Academy', ip: '—', result: 'Failed', desc: 'Beneficiary bank rejected the transfer: account name mismatch.', before: 'Processing', after: 'Failed' },
  { id: 'AUD-90122', at: '2026-09-30T19:44', admin: 'Unknown', action: 'Sign-in attempt', module: 'Security', target: 'USR-10003 Tomás Herrera', ip: '45.••.••.12', result: 'Failed', desc: 'Five failed sign-in attempts; account locked for 15 minutes.' },
];
export const ADMIN_SESSIONS = [
  { id: 'S-1', admin: 'Farida Rahman', role: 'Platform Admin', device: 'Chrome · Windows', ip: '203.0.113.••', location: 'Dhaka, BD', started: '2026-12-18T09:42', current: true },
  { id: 'S-2', admin: 'Tomás Herrera', role: 'Platform Admin', device: 'Safari · macOS', ip: '203.0.113.••', location: 'Madrid, ES', started: '2026-12-18T08:15' },
  { id: 'S-3', admin: 'Aisha Karim', role: 'Finance reviewer', device: 'Edge · Windows', ip: '198.51.100.••', location: 'Lagos, NG', started: '2026-12-18T07:58' },
  { id: 'S-4', admin: 'Jonas Weber', role: 'Finance reviewer', device: 'Firefox · Linux', ip: '198.51.100.••', location: 'Berlin, DE', started: '2026-12-17T22:10' },
];
