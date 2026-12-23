/* Workflow history: one entry per cross-workspace step (purchase, entitlement, transaction, review decision,
   publication, assignment result). Saved in the workspace store; cleared by Reset demo data. */
import { demo } from '@/services/demoStore';
import { newId } from './ids';

export type WorkflowKind = 'purchase' | 'duplicate-blocked' | 'entitlement' | 'transaction' | 'corporate-purchase' | 'academy-application' | 'application-decision' | 'listing-review' | 'listing-decision' | 'listing-published' | 'assignment-result';
export type WorkflowEvent = { id: string; at: string; kind: WorkflowKind; text: string; refs: string[] };

const KEY = 'wf:events';
export const DEMO_NOW = '2026-12-18T10:35';

export const workflowEvents = () => (demo.get(KEY) as WorkflowEvent[] | undefined) ?? [];
export function logWorkflow(kind: WorkflowKind, text: string, refs: string[] = []) {
  const e: WorkflowEvent = { id: newId.event(), at: DEMO_NOW, kind, text, refs };
  demo.set(KEY, [e, ...workflowEvents()].slice(0, 500));
  return e;
}

/** Messages for the reviewer, shown as notifications when the receiving workspace opens. */
export type Notice = { tone: 'success' | 'info' | 'warning'; title: string; body: string };
