/* Stable record ids for records created by the workflows. Counters are saved in the workspace store, so ids keep
   increasing after a refresh and never repeat (Reset demo data restarts them with the seed data).
   Ranges start above every id in the seed data. */
import { demo } from '@/services/demoStore';

const KEY = 'wf:seq';
function next(kind: string): number {
  const seq = (demo.get(KEY) as Record<string, number> | undefined) ?? {};
  const n = (seq[kind] ?? 0) + 1;
  demo.set(KEY, { ...seq, [kind]: n });
  return n;
}

export const newId = {
  candidateOrder: () => `ORD-C-${700000 + next('candidate-order')}`,
  entitlement: () => `ENT-${50000 + next('entitlement')}`,
  invoice: () => `INV-C-2026-${String(90000 + next('invoice'))}`,
  paymentRef: () => `PAY-SIM-${String(5000 + next('payment'))}`,
  transaction: () => `TXN-2612-${80000 + next('transaction')}`,
  financeOrder: () => `ORD-2612-${80000 + next('finance-order')}`,
  event: () => `WF-${String(next('event')).padStart(5, '0')}`,
};

/** True for transaction ids created by the workflows (not part of the seed). */
export const isWorkflowTxn = (id: string) => /^TXN-2612-8\d{4}$/.test(id);
