/* Demo-data recovery (Milestone 6): reset one workspace's saved screen data, where that is safe.

   Each workspace keeps its screen data under its own DemoStore namespace (pub:, adm:, ven:, corp:, cand:<id>:).
   A workspace reset removes only that namespace; the next visit starts from the sample data. Never touched by a
   workspace reset (use "Reset all demo data" for those):
   - the platform transaction ledger (financial history is not deleted),
   - record-id counters and the workflow history (wf:*), so ids are never reused,
   - other workspaces' records.
   Cross-workspace records are rebuilt by the sync steps on the next visit (e.g. a pending Academy application or a
   submitted listing is added to Platform Admin again; Farah's organization-assigned exams come back from the
   Corporate assignments). */
import type { WsId } from '@/data/domain/personas';
import { demo } from '@/services/demoStore';
import { readKeep } from '@/services/workflows';
import type { Entitlement } from '@/data/domain/candidate';
import { TXNS } from '@/data/domain/platformFinance';

export type ResetPlan = { ws: WsId; label: string; keys: string[]; safe: boolean; reason?: string; keeps: string[] };

const nsOf = (ws: WsId, cid?: string) => (ws === 'public' ? 'pub:' : ws === 'admin' ? 'adm:' : ws === 'academy' ? 'ven:' : ws === 'corporate' ? 'corp:' : `cand:${cid}:`);

export function workspaceResetPlan(ws: WsId, label: string, cid?: string): ResetPlan {
  const keys = [...demo.keys(nsOf(ws, cid)), ...(ws === 'candidate' && cid ? demo.keys(`bridge:lastPurchase:${cid}`) : [])];
  const keeps = ['Platform transaction history', 'Record ids and workflow history', 'Other workspaces’ data'];
  if (ws === 'candidate' && !cid) return { ws, label, keys: [], safe: false, reason: 'No candidate is selected.', keeps };
  if (ws === 'academy') {
    // Products published during the demo exist only in the Academy's saved data. Once bought, removing them would
    // leave orders, entitlements and transactions pointing at a product that no longer exists.
    const published = readKeep<string[]>('wf:published', () => []).map((id) => `p-${id.toLowerCase()}`);
    const ents = demo.keys('cand:').filter((k) => k.endsWith(':ents')).flatMap((k) => (demo.get(k) as Entitlement[] | undefined) ?? []);
    const sold = published.filter((pid) => ents.some((e) => e.productId === pid) || TXNS.some((t) => t.productId === pid));
    if (sold.length) return { ws, label, keys, safe: false, reason: `Products published in this demo have already been bought (${sold.join(', ')}). Use “Reset all demo data” instead, so orders, access and transactions are reset together.`, keeps };
  }
  return { ws, label, keys, safe: true, keeps };
}

/** Removes the workspace's saved screen data. The caller reloads the page so every module starts again. */
export function resetWorkspace(plan: ResetPlan) {
  if (!plan.safe) throw new Error(plan.reason ?? 'This workspace cannot be reset on its own.');
  demo.deleteMany(plan.keys);
  demo.flush();
}
