/* Marketplace sales → platform transactions (Workflow 1, 4 and 6).
   A confirmed purchase adds one transaction per product line to the shared transactions collection
   (platform/finance/txns), which Platform Admin finance and Academy finance both read. Amounts follow the same rules
   as the sample ledger: USD presentment, commission from the live commission rules, payment fee 2.9% + 0.30,
   earnings converted to the Academy's settlement currency at the month's sample rate. Nothing is charged. */
import { FIN_ACADEMIES, PRODUCTS6, RULES0, TXNS, commissionOf, fxUsd, rateFor, resolveRule, type CommissionRule, type Customer, type PayMethod, type Txn } from '@/data/domain/platformFinance';
import { repositories } from '@/services/dataInitialization';
import { RepositoryError } from '@/data/repositories';
import { readKeep } from './keepRepository';
import { isWorkflowTxn, newId } from './ids';
import { DEMO_NOW, logWorkflow } from './events';

const r2 = (n: number) => Math.round(n * 100) / 100;
const byNewest = (a: Txn, b: Txn) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);

// Transactions saved by earlier sessions load at the end of the collection; keep the ledger newest first.
if (TXNS.some((t) => isWorkflowTxn(t.id))) TXNS.sort(byNewest);

export type SaleLine = { productId: string; qty: number; unit: number; discount: number; tax: number; coupon?: string };
export type SaleContext = { customer: Customer; method: PayMethod; captured: boolean; at?: string };

/** Builds the transaction for one sold line, or null when the product is not in the finance catalogue. */
export function buildTransaction(line: SaleLine, ctx: SaleContext): Txn | null {
  const p = PRODUCTS6.find((x) => x.id === line.productId);
  const v = p && FIN_ACADEMIES.find((x) => x.orgId === p.academyId);
  if (!p || !v) return null;
  const at = ctx.at ?? DEMO_NOW; const month = at.slice(0, 7);
  const rules = readKeep<CommissionRule[]>('adm:rules', () => RULES0); // commission rules as currently configured by Platform Admin
  const { rule } = resolveRule(rules, v.orgId, v.industry, p.type, at, true);
  if (!rule) return null;
  const gross = r2(line.unit * line.qty);
  const net = ctx.captured ? r2(gross - line.discount) : 0;
  const commission = ctx.captured ? commissionOf(rule, net, line.qty, line.unit, 1) : 0;
  const fee = ctx.captured ? r2((gross - line.discount + line.tax) * 0.029 + 0.3) : 0;
  const academyEarn = r2(net - commission);
  const fxSettle = r2((1 / fxUsd(v.settle, month)) * 10000) / 10000;
  return {
    id: newId.transaction(), order: newId.financeOrder(), ref: `pay_••••${String(4000 + (TXNS.length % 5000)).slice(-4)}`, at, month, customer: ctx.customer,
    academyId: v.orgId, productId: p.id, productType: p.type, industry: v.industry, qty: line.qty, unit: line.unit, currency: 'USD', fxUsd: 1, fxSettle,
    method: ctx.method, status: ctx.captured ? 'Successful' : 'Pending', gross, discount: line.discount, coupon: line.coupon, tax: line.tax, refund: 0, chargeback: 0, cbFee: 0,
    ruleId: rule.id, rateText: `${rule.type === 'Fixed' ? `USD ${rule.fixedUsd!.toFixed(2)} per unit` : `${rateFor(rule, line.unit)}%`} · ${rule.id} ${rule.name}`,
    commission, fee, academyEarn, settleEarn: r2(academyEarn * fxSettle),
  };
}

/** Adds transactions to the shared ledger: the running workspaces see them at once, and they are saved for later launches. */
export async function recordTransactions(txns: Txn[], context: string): Promise<Txn[]> {
  const repo = repositories().records('platform/finance/txns');
  const saved: Txn[] = [];
  for (const t of txns) {
    if (TXNS.some((x) => x.id === t.id)) continue;
    try { await repo.create(t); } catch (e) { if (!(e instanceof RepositoryError && e.code === 'duplicate-id')) throw e; }
    const i = TXNS.findIndex((x) => x.at < t.at);
    TXNS.splice(i < 0 ? TXNS.length : i, 0, t);
    saved.push(t);
  }
  if (saved.length) logWorkflow('transaction', `${saved.length} transaction${saved.length > 1 ? 's' : ''} recorded for ${context}`, saved.map((t) => t.id));
  return saved;
}

/** Splits an order-level discount and tax across lines in proportion to their value (cents reconciled on the last line). */
export function splitLines(lines: { productId: string; qty: number; unit: number }[], discount: number, tax: number, coupon?: string): SaleLine[] {
  const total = lines.reduce((a, l) => a + l.unit * l.qty, 0) || 1;
  let d = 0, t = 0;
  return lines.map((l, i) => {
    const last = i === lines.length - 1;
    const share = (l.unit * l.qty) / total;
    const ld = last ? r2(discount - d) : r2(discount * share); d = r2(d + ld);
    const lt = last ? r2(tax - t) : r2(tax * share); t = r2(t + lt);
    return { ...l, discount: ld, tax: lt, coupon };
  });
}
