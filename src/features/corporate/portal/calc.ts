/* VCS · M14 · Derived corporate figures. Every dashboard, analytics view and report uses these, so the numbers reconcile.
   Assigned ≠ completed: completion counts only assignments whose attempt was submitted. */
import { MONTHS, PASS_MARK, productOf, type Assignment, type COrder, type Dept, type Member, type Unit } from '@/data/domain/corporate';
import { sectionsOf } from '@/data/domain/candidate';

export type Scope = string[] | null;
export const scoped = <T extends { deptId: string }>(xs: T[], scope: Scope) => (scope == null ? xs : xs.filter((x) => scope.includes(x.deptId)));
export function scopedAssignments(as: Assignment[], members: Member[], scope: Scope) { if (scope == null) return as; const ids = new Set(members.filter((m) => scope.includes(m.deptId)).map((m) => m.id)); return as.filter((a) => ids.has(a.memberId)); }
export const live = (as: Assignment[]) => as.filter((a) => a.status !== 'Revoked');
export const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** purchased = assigned + available + expired (never assigned) + awaiting payment. "Used" is the part of assigned whose attempt has started or finished. */
export function inventory(units: Unit[], productId?: string) {
  const u = productId ? units.filter((x) => x.productId === productId) : units;
  return { purchased: u.length, assigned: u.filter((x) => x.assignmentId).length, used: u.filter((x) => x.status === 'Used' || x.status === 'In use').length, notStarted: u.filter((x) => x.status === 'Assigned').length,
    available: u.filter((x) => x.status === 'Available').length, expired: u.filter((x) => x.status === 'Expired' && !x.assignmentId).length, awaiting: u.filter((x) => x.status === 'Awaiting payment').length };
}
export function assignStats(as: Assignment[]) {
  const l = live(as); const c = (s: Assignment['status']) => l.filter((a) => a.status === s).length;
  const done = l.filter((a) => a.status === 'Completed'); const scores = done.map((a) => a.score!).filter((x) => x != null);
  const withPass = done.filter((a) => PASS_MARK(a.productId) != null);
  return { total: l.length, notStarted: c('Not started'), inProgress: c('In progress'), completed: done.length, expired: c('Expired'), awaiting: c('Awaiting acceptance'), pending: c('Not started') + c('In progress') + c('Awaiting acceptance'),
    avgScore: avg(scores), completionRate: pct(done.length, l.length), passRate: withPass.length ? pct(withPass.filter((a) => a.score! >= PASS_MARK(a.productId)!).length, withPass.length) : null, passBase: withPass.length };
}
export function memberStats(ms: Member[]) { return { total: ms.filter((m) => m.status !== 'Deactivated').length, active: ms.filter((m) => m.status === 'Active').length, invited: ms.filter((m) => m.status === 'Invited').length, deactivated: ms.filter((m) => m.status === 'Deactivated').length }; }
export function monthly(as: Assignment[], ms: Member[]) {
  return MONTHS.map((ym) => {
    const assigned = live(as).filter((a) => a.assigned.startsWith(ym)).length; const done = as.filter((a) => a.completed?.startsWith(ym));
    const participants = new Set(as.filter((a) => a.started?.startsWith(ym) || a.completed?.startsWith(ym)).map((a) => a.memberId)).size;
    return { ym, assigned, completed: done.length, avgScore: avg(done.map((a) => a.score!)), participants, members: ms.filter((m) => (m.joined ?? '9999') <= `${ym}-31`).length };
  });
}
export function deptRows(depts: Dept[], ms: Member[], as: Assignment[]) {
  return depts.filter((d) => d.status === 'Active').map((d) => { const mem = ms.filter((m) => m.deptId === d.id && m.status !== 'Deactivated'); const ids = new Set(ms.filter((m) => m.deptId === d.id).map((m) => m.id)); const a = as.filter((x) => ids.has(x.memberId)); const s = assignStats(a); return { d, employees: mem.length, assigned: s.total, completed: s.completed, avgScore: s.avgScore, completionRate: s.completionRate }; });
}
/** Domain performance across completed assignments, per product section (aggregated; no individual answers). */
export function domainPerf(as: Assignment[]) {
  const out: { productId: string; domain: string; avg: number; n: number }[] = [];
  const byP: Record<string, Assignment[]> = {}; as.filter((a) => a.status === 'Completed' && a.domains).forEach((a) => { (byP[a.productId] ??= []).push(a); });
  Object.entries(byP).forEach(([pid, xs]) => sectionsOf(productOf(pid)).forEach((s, i) => out.push({ productId: pid, domain: s.name, avg: avg(xs.map((a) => a.domains![i]))!, n: xs.length })));
  return out;
}
export const band = (score: number) => (score >= 75 ? 'Strong' : score >= 60 ? 'Moderate' : 'Needs improvement');
export function readiness(as: Assignment[]) {
  const done = as.filter((a) => a.status === 'Completed'); const b = { Strong: 0, Moderate: 0, 'Needs improvement': 0 } as Record<string, number>;
  done.forEach((a) => { b[band(a.score!)]++; });
  return { bands: b, n: done.length, needing: new Set(done.filter((a) => a.score! < 60).map((a) => a.memberId)).size };
}
export function spend(orders: COrder[]) {
  const paid = orders.filter((o) => o.status === 'Paid'); const pend = orders.filter((o) => o.status === 'Pending');
  const s = (xs: COrder[], k: 'total' | 'subtotal' | 'tax') => Math.round(xs.reduce((a, o) => a + o[k], 0) * 100) / 100;
  return { orders: orders.length, paidTotal: s(paid, 'total'), paidNet: s(paid, 'subtotal'), paidTax: s(paid, 'tax'), pendingTotal: s(pend, 'total'), paidCount: paid.length, pendingCount: pend.length, all: s(orders, 'total') };
}
/** Net (pre-VAT) list value of units still assignable — shown only because every order is in one currency (USD). */
export const availableValue = (units: Unit[]) => units.filter((u) => u.status === 'Available').reduce((a, u) => a + productOf(u.productId).price, 0);
