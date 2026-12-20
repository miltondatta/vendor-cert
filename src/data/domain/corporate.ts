/* VCS · M14 · Corporate Portal — demonstration data for Harbor Logistics Group (ORG-2010, the corporate organization from Milestone 4).
   People are organization memberships that point to global VCS identities; nobody gets a second account. Products, prices and exam versions come
   from the existing marketplace catalogue (USD). No vendor has configured volume pricing, so none is shown. */
/* Milestone 3: sample records are loaded from src/data/seed/corporate/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { AS, AStatus, Act, Assignment, Audit, COrder, CRole, CStatus, Campaign, Dept, Employment, MStatus, Member, OrgInfo, PayStatus, Perm, ReportId, RoleId, UStatus, Unit } from '@/types/corporate';
export type * from '@/types/corporate';
import type { IconName } from '@/components/icons';
import { ORGS0 } from '@/data/domain/admin';
import { TODAY, addDays, fmtD, productOf, sectionsOf, usd0, versionOf, vendorOf, type Product } from '@/data/domain/candidate';

export { TODAY, addDays, fmtD, productOf, usd0, vendorOf };
export const NOW = '2026-12-18T10:30';
export const ORG_BASE = ORGS0.find((o) => o.id === 'ORG-2010')!;export const ORG0: OrgInfo = { id: ORG_BASE.id, name: ORG_BASE.name, legal: ORG_BASE.legal, type: 'Company', industry: 'Logistics & Supply Chain', country: ORG_BASE.country, website: ORG_BASE.website, email: 'learning@harbor-logistics.example', phone: '+31 10 555 0142', size: '1,000 – 4,999 employees', address: ORG_BASE.address, regNo: ORG_BASE.regNo, taxId: 'NL-SAMPLE-8812.B01', contact: 'Pieter de Vries', designation: 'Chief People Officer', status: 'Active', created: ORG_BASE.registered, initials: 'HL', logo: true, brandOnCertificates: false, brandInEmails: true };
export const ORG_TYPES = dataset('corporate/org-types');
export const ORG_SIZES = dataset('corporate/org-sizes');
export const CORP_INDUSTRIES = dataset('corporate/corp-industries');export const PERM_LABEL: Record<Perm, string> = dataset('corporate/perm-label');export const CROLES: CRole[] = dataset('corporate/croles');
export const roleOf = (id: RoleId) => CROLES.find((r) => r.id === id)!;export const DEPTS0: Dept[] = dataset('corporate/depts');export const MEMBERS0: Member[] = dataset('corporate/members');
export const nameOf = (m: Pick<Member, 'first' | 'last'>) => `${m.first} ${m.last}`;
/** Global VCS accounts outside Harbor that an invitation by email can match (identity is never duplicated). */
export const KNOWN_ACCOUNTS: { email: string; name: string; userId: string; since: string }[] = dataset('corporate/known-accounts');

/* ---------------- purchases & entitlement units (USD only) ---------------- */
export const VAT = 0.21;
export const VAT_NOTE = 'VAT 21% (Netherlands, sample rate)';const r2 = (n: number) => Math.round(n * 100) / 100;
export const ORDERS0: COrder[] = dataset('corporate/orders');
export const ASSIGN_WINDOW_NOTE = 'Units can be assigned for 12 months after purchase (VCS corporate purchasing rule). The employee’s access period then follows the product’s own access period.';// [memberId, productId, status, assigned, deadline, score, campaignId, completed/started]
const SEED: AS[] = [
  ['CM-1023', 'p-hrp', 'Completed', '2025-11-12', '2026-01-31', 72, undefined, '2026-01-19'], ['CM-1021', 'p-hrp', 'Completed', '2025-11-12', '2026-01-31', 81, undefined, '2026-01-08'],
  ['CM-1022', 'p-hrp', 'Completed', '2025-11-12', '2026-01-31', 77, undefined, '2025-12-20'], ['CM-1001', 'p-hrp', 'Completed', '2025-11-12', '2026-01-31', 69, undefined, '2026-01-27'],
  ['CM-1011', 'p-ohs', 'Completed', '2026-09-08', '2026-11-30', 78, 'CMP-288', '2026-10-21'], ['CM-1012', 'p-ohs', 'Completed', '2026-09-08', '2026-11-30', 86, 'CMP-288', '2026-10-02'],
  ['CM-1013', 'p-ohs', 'Completed', '2026-09-08', '2026-11-30', 64, 'CMP-288', '2026-11-26'], ['CM-1010', 'p-ohs', 'Completed', '2026-09-08', '2026-11-30', 82, 'CMP-288', '2026-09-29'],
  ['CM-1016', 'p-ohs', 'Completed', '2026-09-08', '2026-11-30', 58, 'CMP-288', '2026-10-09'], ['CM-1014', 'p-ohs', 'Expired', '2026-09-08', '2026-11-30', undefined, 'CMP-288', undefined],
  ['CM-1005', 'p-cma', 'Completed', '2026-10-16', '2026-12-15', 74, undefined, '2026-12-03'], ['CM-1003', 'p-cma', 'Completed', '2026-10-16', '2026-12-15', 68, undefined, '2026-12-11'],
  ['CM-1006', 'p-cma', 'In progress', '2026-12-15', '2027-01-31', undefined, 'CMP-301', '2026-12-18'], ['CM-1004', 'p-cma', 'Not started', '2026-12-17', '2027-01-31', undefined, 'CMP-301', undefined],
  ['CM-1025', 'p-pdp', 'Completed', '2026-11-22', '2027-01-15', 71, undefined, '2026-12-14'], ['CM-1026', 'p-pdp', 'In progress', '2026-11-22', '2027-01-15', undefined, undefined, '2026-12-18'],
  ['CM-1024', 'p-pdp', 'Not started', '2026-11-22', '2027-01-15', undefined, undefined, undefined], ['CM-1027', 'p-pdp', 'Not started', '2026-11-25', '2027-01-15', undefined, undefined, undefined],
];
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
}export const CAMPAIGNS0: Campaign[] = dataset('corporate/campaigns');export const ACTS0: Act[] = dataset('corporate/acts');export const AUDIT0: Audit[] = dataset('corporate/audit');
export const SESSIONS = dataset('corporate/sessions');
export const LOGINS = dataset('corporate/logins');export const REPORTS: { id: ReportId; name: string; desc: string; icon: IconName; perm: Perm[]; personal: boolean }[] = dataset('corporate/reports');
export const NOTIF_SETTINGS0 = dataset('corporate/notif-settings');
/** Sample CSV rows for the bulk-import simulation (no file is read). */
export const CSV_HEADERS = dataset('corporate/csv-headers');
export const CSV_ROWS: string[][] = dataset('corporate/csv-rows');
export const MONTHS = dataset('corporate/months');
export const monthLabel = (ym: string) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(ym.slice(5, 7)) - 1];
export const PASS_MARK = (productId: string) => productOf(productId).passMark ?? null;
