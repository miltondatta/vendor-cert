/* Candidate purchases (Workflow 1 and 2): one shared path for the public-marketplace checkout and the checkout inside
   the Candidate workspace. Order → entitlements → platform transactions → exam profiles, with stable ids.
   - Duplicate purchases/entitlements are prevented: a product the candidate already has active access to
     (not expired, attempts left) is not sold again; the line is skipped and reported.
   - Calls are serialised, so a double click or a repeated confirmation cannot create a second order.
   Simulated only: no payment is taken. */
import type { CartLine } from '@/features/marketplace/market/components';
import { quoteFor, type Quote } from '@/features/marketplace/market/pricing';
import { CANDIDATES, ENTITLEMENTS0, ORDERS0, addDays, leftOf, productOf, statusOf, versionOf, type CandidateId, type Entitlement, type Order } from '@/data/domain/candidate';
import type { Txn } from '@/data/domain/platformFinance';
import { keepRepository, readKeep } from './keepRepository';
import { newId } from './ids';
import { DEMO_NOW, logWorkflow } from './events';
import { buildTransaction, recordTransactions, splitLines } from './transactions';
import { ensureProfile } from './examProfiles';

const DAY = DEMO_NOW.slice(0, 10);
export const candKey = (cid: CandidateId, k: 'ents' | 'orders') => `cand:${cid}:${k}`;
export const candidateEntitlements = (cid: CandidateId) => keepRepository<Entitlement>(candKey(cid, 'ents'), () => ENTITLEMENTS0[cid] ?? []);
export const candidateOrders = (cid: CandidateId) => keepRepository<Order>(candKey(cid, 'orders'), () => ORDERS0[cid] ?? []);
export const readEntitlements = (cid: CandidateId) => readKeep<Entitlement[]>(candKey(cid, 'ents'), () => ENTITLEMENTS0[cid] ?? []);

/** The entitlement that already gives access to the product, if any (organization-assigned access counts too). */
export const activeEntitlement = (ents: Entitlement[], productId: string) => ents.find((e) => e.productId === productId && statusOf(e) !== 'Expired' && leftOf(e) > 0);
export const ownsActive = (cid: CandidateId, productId: string) => !!activeEntitlement(readEntitlements(cid), productId);

export type PurchaseOptions = {
  origin: 'marketplace' | 'candidate';
  /** Price breakdown already shown to the buyer (candidate checkout with coupon/tax); recomputed when lines were skipped. */
  quote?: Quote; discountNote?: string; method?: string;
};
export type PurchaseResult = { order: Order | null; ents: Entitlement[]; txns: Txn[]; skipped: { productId: string; title: string; entId: string }[] };

let queue: Promise<unknown> = Promise.resolve();

export function purchaseForCandidate(cid: CandidateId, lines: CartLine[], opts: PurchaseOptions): Promise<PurchaseResult> {
  const run = queue.then(() => doPurchase(cid, lines, opts));
  queue = run.catch(() => undefined);
  return run;
}

async function doPurchase(cid: CandidateId, lines: CartLine[], opts: PurchaseOptions): Promise<PurchaseResult> {
  const entRepo = candidateEntitlements(cid); const orderRepo = candidateOrders(cid);
  const owned = await entRepo.getAll();
  const skipped: PurchaseResult['skipped'] = [];
  const keep = lines.filter((l) => {
    const e = activeEntitlement(owned, l.productId);
    if (e) skipped.push({ productId: l.productId, title: productOf(l.productId).title, entId: e.id });
    return !e;
  });
  if (skipped.length) logWorkflow('duplicate-blocked', `${cid}: ${skipped.map((s) => s.productId).join(', ')} not sold again (active entitlement ${skipped.map((s) => s.entId).join(', ')})`, skipped.map((s) => s.entId));
  if (!keep.length) return { order: null, ents: [], txns: [], skipped };

  const q = opts.quote && !skipped.length ? opts.quote : quoteFor(keep, null, null);
  const free = q.total === 0;
  const oid = newId.candidateOrder();
  const order: Order = {
    id: oid, at: DEMO_NOW, lines: keep.map((l) => ({ productId: l.productId, qty: l.qty, price: productOf(l.productId).price })),
    subtotal: q.subtotal, discount: q.discount, discountNote: opts.discountNote, tax: q.tax, taxNote: q.taxNote, total: q.total, status: free ? 'Free' : 'Paid',
    method: free ? 'Free product' : opts.method ?? (opts.origin === 'marketplace' ? 'Card •• 42 (simulated, public marketplace checkout)' : 'Card •• 42 (simulated)'),
    ref: free ? '—' : newId.paymentRef(), invoice: free ? undefined : newId.invoice(),
  };
  const ents: Entitlement[] = keep.map((l) => {
    const p = productOf(l.productId); const ver = versionOf(p.id);
    return { id: newId.entitlement(), productId: p.id, orderId: oid, source: 'Purchase', purchased: DAY, expires: addDays(DAY, p.accessDays), version: { id: ver.id, v: ver.v }, attempts: p.attempts, history: [], lastAccess: DEMO_NOW };
  });
  await orderRepo.create(order);
  for (const e of [...ents].reverse()) await entRepo.create(e); // newest first, in cart order
  ents.forEach(ensureProfile);
  logWorkflow('purchase', `${cid} bought ${keep.map((l) => l.productId).join(', ')} (${opts.origin} checkout, order ${oid})`, [oid]);
  logWorkflow('entitlement', `${ents.length} entitlement${ents.length > 1 ? 's' : ''} added to ${cid}'s My Exams`, ents.map((e) => e.id));

  let txns: Txn[] = [];
  if (!free) {
    const u = CANDIDATES[cid].user;
    const customer = { name: `${u.first} ${u.last}`, email: u.email, type: 'Candidate' as const, country: u.country, billing: `${u.country} · card billing address on file` };
    const sale = splitLines(keep.map((l) => ({ productId: l.productId, qty: l.qty, unit: productOf(l.productId).price })), q.discount, q.tax, opts.discountNote?.split(' ')[0]);
    txns = await recordTransactions(sale.map((s) => buildTransaction(s, { customer, method: 'Card', captured: true })).filter((t): t is Txn => !!t), `order ${oid}`);
  }
  return { order, ents, txns, skipped };
}
