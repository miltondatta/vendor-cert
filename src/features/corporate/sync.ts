/* Corporate ⇄ employee synchronisation rules (M15 integration), kept free of UI code so the cross-workspace sync
   (src/services/bridge.ts) can run without loading the Corporate workspace screens. */
import { productOf as cpProduct, scoreOf, type Entitlement } from '@/data/domain/candidate';
import { NOW, type Assignment, type Unit } from '@/data/domain/corporate';

/** Farah's organization-assigned exams as entitlements in her own Candidate Portal (one entitlement per assignment, never duplicated). */
export const orgEnts = (as: Assignment[], orgName: string, prev: Entitlement[]): Entitlement[] => as.filter((a) => a.memberId === 'CM-1004' && a.entId && (a.status === 'Not started' || a.status === 'In progress' || a.status === 'Completed')).map((a) => {
  const old = prev.find((e) => e.id === a.entId);
  return { id: a.entId!, productId: a.productId, source: 'Organization', org: { name: orgName, assignment: a.id, deadline: a.deadline, instructions: a.instructions || undefined }, purchased: a.assigned, expires: a.accessEnd, version: a.version, attempts: a.attempts, history: old?.history ?? [], lastAccess: old?.lastAccess ?? a.assigned };
});

/** Attempt status flows back to the organization's assignment record (linked by entitlement id, never copied). */
export const assignmentsFromAttempts = (as: Assignment[], ents: Entitlement[]): Assignment[] => as.map((a) => { const e = ents.find((x) => x.id === a.entId); if (!e || a.status === 'Completed') return a; const open = e.history.find((h) => h.status === 'In progress'); const done = [...e.history].reverse().find((h) => h.status === 'Submitted');
      if (done) { const sc = scoreOf(cpProduct(a.productId), done); return sc ? { ...a, status: 'Completed', started: a.started ?? done.started.slice(0, 10), completed: (done.submitted ?? NOW).slice(0, 10), score: Math.round(sc.pct), domains: sc.domains.map((d) => Math.round(d.pct)), attemptId: done.id } : { ...a, status: 'In progress', started: a.started ?? done.started.slice(0, 10), attemptId: done.id }; }
      if (open) return { ...a, status: 'In progress', started: a.started ?? open.started.slice(0, 10), attemptId: open.id }; return a; });
export const unitsFromAttempts = (us: Unit[], assignments: Assignment[], ents: Entitlement[]): Unit[] => us.map((u) => { const a = assignments.find((x) => x.unitId === u.id); const e = a && ents.find((x) => x.id === a.entId); return e && e.history.length && u.status === 'Assigned' ? { ...u, status: 'In use' } : u; });

