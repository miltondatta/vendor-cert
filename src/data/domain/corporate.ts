/* VCS · M14 · Corporate Portal — demonstration data for Harbor Logistics Group (ORG-2010, the corporate organization from Milestone 4).
   People are organization memberships that point to global VCS identities; nobody gets a second account. Products, prices and exam versions come
   from the existing marketplace catalogue (USD). No Academy has configured volume pricing, so none is shown. */
/* Milestone 3: sample records are loaded from src/data/seed/corporate/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { AS, Act, Assignment, Audit, COrder, CRole, Campaign, Dept, Member, OrgInfo, Perm, ReportId, RoleId, Unit } from '@/types/corporate';
export type * from '@/types/corporate';
import type { IconName } from '@/components/icons';
import { TODAY, addDays, fmtD, productOf, sectionsOf, usd0, versionOf, academyOf, type Product } from '@/data/domain/candidate';

export { TODAY, addDays, fmtD, productOf, usd0, academyOf };
export const NOW = '2026-12-18T10:30';
/** The signed-in account's organization. The backend does not return its details to the app yet, so they start blank. */
export const ORG0: OrgInfo = { id: 'ORG-2010', name: 'My organization', legal: 'My organization', type: 'Company', industry: '', country: '', website: '', email: '', phone: '', size: '', address: '', regNo: '', taxId: '', contact: '', designation: '', status: 'Active', created: TODAY, initials: 'MO', logo: false, brandOnCertificates: false, brandInEmails: false };
export const ORG_TYPES = dataset('corporate/org-types');
export const ORG_SIZES = dataset('corporate/org-sizes');
export const CORP_INDUSTRIES = dataset('corporate/corp-industries');
export const PERM_LABEL: Record<Perm, string> = dataset('corporate/perm-label');
export const CROLES: CRole[] = dataset('corporate/croles');
export const roleOf = (id: RoleId) => CROLES.find((r) => r.id === id)!;
export const DEPTS0: Dept[] = dataset('corporate/depts');
export const MEMBERS0: Member[] = dataset('corporate/members');
export const nameOf = (m: Pick<Member, 'first' | 'last'>) => `${m.first} ${m.last}`;
/** Global VCS accounts outside Harbor that an invitation by email can match (identity is never duplicated). */
export const KNOWN_ACCOUNTS: { email: string; name: string; userId: string; since: string }[] = dataset('corporate/known-accounts');

/* ---------------- purchases & entitlement units (USD only) ---------------- */
export const VAT = 0.21;
export const VAT_NOTE = 'VAT 21% (Netherlands, sample rate)';
const r2 = (n: number) => Math.round(n * 100) / 100;
export const ORDERS0: COrder[] = dataset('corporate/orders');
export const ASSIGN_WINDOW_NOTE = 'Units can be assigned for 12 months after purchase (VCS corporate purchasing rule). The employee’s access period then follows the product’s own access period.';// [memberId, productId, status, assigned, deadline, score, campaignId, completed/started]
const SEED: AS[] = [];
const domainsFor = (p: Product, score: number, k: number) => sectionsOf(p).map((_, i) => Math.max(30, Math.min(98, Math.round(score + ((i * 7 + k * 5) % 19) - 9))));
export const FARAH_ENT = 'ENT-31404';
export function buildInventory(): { units: Unit[]; assignments: Assignment[] } {
  const units: Unit[] = []; const assignments: Assignment[] = []; const used: Record<string, number> = {};
  ORDERS0.forEach((o) => { for (let i = 1; i <= o.qty; i++) { const v = versionOf(o.productId); units.push({ id: `CE-${o.id.slice(7)}-${String(i).padStart(2, '0')}`, orderId: o.id, productId: o.productId, version: { id: v.id, v: v.v }, status: o.status === 'Pending' ? 'Awaiting payment' : o.window < TODAY ? 'Expired' : 'Available', assignmentId: null, expires: o.window }); } });
  SEED.forEach(([memberId, productId, status, assigned, deadline, score, campaignId, when], k) => {
    const u = units.find((x) => x.productId === productId && x.assignmentId == null)!; const p = productOf(productId);
    const id = `ASG-${5101 + k}`; used[productId] = (used[productId] ?? 0) + 1;
    u.assignmentId = id; u.status = status === 'Completed' ? 'Used' : status === 'In progress' ? 'In use' : status === 'Expired' ? 'Expired' : 'Assigned';
    assignments.push({ id, unitId: u.id, memberId, productId, version: u.version, assigned, by: productId === 'p-pdp' ? 'Ravi Menon' : productId === 'p-ohs' ? 'Willem de Groot' : 'Lotte Mulder', accessStart: assigned, accessEnd: addDays(assigned, p.accessDays), deadline, attempts: Math.min(2, p.attempts), notify: 'email-app', instructions: campaignId === 'CMP-301' ? 'Complete one full attempt before 31 January. Book a quiet two hours — the timer can’t be paused.' : '', status, campaignId,
      started: status === 'In progress' ? `${when}T08:30` : status === 'Completed' ? addDays(when!, -1) : undefined, completed: status === 'Completed' ? when : undefined, score, domains: score != null ? domainsFor(p, score, k) : undefined,
      attemptId: status === 'Completed' || status === 'In progress' ? `ATT-${74010 + k}` : undefined, entId: memberId === 'CM-1004' ? FARAH_ENT : `ENT-${31380 + k}` });
  });
  // Units whose 12-month assignment window passed while unassigned (HRP lot) stay expired; consumed units keep their status.
  return { units, assignments };
}
export const CAMPAIGNS0: Campaign[] = dataset('corporate/campaigns');
export const ACTS0: Act[] = dataset('corporate/acts');
export const AUDIT0: Audit[] = dataset('corporate/audit');
export const SESSIONS = dataset('corporate/sessions');
export const LOGINS = dataset('corporate/logins');
export const REPORTS: { id: ReportId; name: string; desc: string; icon: IconName; perm: Perm[]; personal: boolean }[] = dataset('corporate/reports');
export const NOTIF_SETTINGS0 = dataset('corporate/notif-settings');
/** Sample CSV rows for the bulk-import simulation (no file is read). */
export const CSV_HEADERS = dataset('corporate/csv-headers');
export const CSV_ROWS: string[][] = dataset('corporate/csv-rows');
export const MONTHS = dataset('corporate/months');
export const monthLabel = (ym: string) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(ym.slice(5, 7)) - 1];
export const PASS_MARK = (productId: string) => productOf(productId).passMark ?? null;
