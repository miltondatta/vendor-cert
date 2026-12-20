/* VCS · M14 · Corporate Portal — demonstration data for Harbor Logistics Group (ORG-2010, the corporate organization from Milestone 4).
   People are organization memberships that point to global VCS identities; nobody gets a second account. Products, prices and exam versions come
   from the existing marketplace catalogue (USD). No vendor has configured volume pricing, so none is shown. */
import type { IconName } from '@/components/icons';
import { ORGS0 } from '@/data/legacy/admin';
import { TODAY, addDays, fmtD, productOf, sectionsOf, usd0, versionOf, vendorOf, type Product } from '@/data/legacy/candidate';

export { TODAY, addDays, fmtD, productOf, usd0, vendorOf };
export const NOW = '2026-12-18T10:30';
export const ORG_BASE = ORGS0.find((o) => o.id === 'ORG-2010')!;
export type OrgInfo = { id: string; name: string; legal: string; type: string; industry: string; country: string; website: string; email: string; phone: string; size: string; address: string; regNo: string; taxId: string; contact: string; designation: string; status: 'Active' | 'Pending verification' | 'New'; created: string; initials: string; logo: boolean; brandOnCertificates: boolean; brandInEmails: boolean };
export const ORG0: OrgInfo = { id: ORG_BASE.id, name: ORG_BASE.name, legal: ORG_BASE.legal, type: 'Company', industry: 'Logistics & Supply Chain', country: ORG_BASE.country, website: ORG_BASE.website, email: 'learning@harbor-logistics.example', phone: '+31 10 555 0142', size: '1,000 – 4,999 employees', address: ORG_BASE.address, regNo: ORG_BASE.regNo, taxId: 'NL-SAMPLE-8812.B01', contact: 'Pieter de Vries', designation: 'Chief People Officer', status: 'Active', created: ORG_BASE.registered, initials: 'HL', logo: true, brandOnCertificates: false, brandInEmails: true };
export const ORG_TYPES = ['Company', 'Enterprise', 'Government Organization', 'Educational Institution', 'Training Organization', 'Other Organization'];
export const ORG_SIZES = ['1 – 49 employees', '50 – 249 employees', '250 – 999 employees', '1,000 – 4,999 employees', '5,000+ employees'];
export const CORP_INDUSTRIES = ['Logistics & Supply Chain', 'Financial Services', 'Healthcare', 'Construction & Engineering', 'Information Technology', 'Public Sector', 'Education', 'Manufacturing', 'Retail', 'Other'];

/* ---------------- roles (organization-scoped; independent of vendor roles) ---------------- */
export type Perm = 'org.settings' | 'admins' | 'emp.view' | 'emp.manage' | 'dept.manage' | 'buy' | 'assign' | 'campaign' | 'monitor' | 'analytics' | 'reports' | 'fin.view' | 'fin.manage' | 'audit';
export const PERM_LABEL: Record<Perm, string> = { 'org.settings': 'Manage organization settings', admins: 'Manage administrators & roles', 'emp.view': 'View employee records', 'emp.manage': 'Add, edit and invite employees', 'dept.manage': 'Manage departments', buy: 'Purchase exam products', assign: 'Assign exams', campaign: 'Manage exam campaigns', monitor: 'Monitor exam progress', analytics: 'View organizational analytics', reports: 'Generate reports', 'fin.view': 'View purchases & invoices', 'fin.manage': 'Manage billing settings', audit: 'View audit log' };
export type RoleId = 'owner' | 'admin' | 'hr' | 'training' | 'finance' | 'dept' | 'analyst' | 'employee' | 'readonly';
export type CRole = { id: RoleId; name: string; desc: string; perms: Perm[]; scoped?: boolean; icon: IconName };
const ALL: Perm[] = Object.keys(PERM_LABEL) as Perm[];
export const CROLES: CRole[] = [
  { id: 'owner', name: 'Corporate Owner', icon: 'key', desc: 'Full control of the organization, its administrators, purchasing and billing.', perms: ALL },
  { id: 'admin', name: 'Corporate Admin', icon: 'shield', desc: 'Manages employees, departments, invitations and exam assignments. No billing.', perms: ['emp.view', 'emp.manage', 'dept.manage', 'assign', 'campaign', 'monitor', 'analytics', 'reports', 'audit'] },
  { id: 'hr', name: 'HR Manager', icon: 'users', desc: 'Maintains employee records and departments and follows participation.', perms: ['emp.view', 'emp.manage', 'dept.manage', 'monitor', 'reports'] },
  { id: 'training', name: 'Training Manager', icon: 'grad-cap', desc: 'Buys training packages (authorized at Harbor), assigns exams and runs campaigns.', perms: ['emp.view', 'buy', 'assign', 'campaign', 'monitor', 'analytics', 'reports'] },
  { id: 'finance', name: 'Finance Manager', icon: 'wallet', desc: 'Views purchases and invoices and manages billing details.', perms: ['fin.view', 'fin.manage', 'reports'] },
  { id: 'dept', name: 'Department Manager', icon: 'building', desc: 'Sees and assigns exams only for the departments they manage.', perms: ['emp.view', 'assign', 'monitor', 'analytics', 'reports'], scoped: true },
  { id: 'analyst', name: 'Analyst', icon: 'chart', desc: 'Views aggregated analytics and runs aggregate reports. No employee or financial actions.', perms: ['analytics', 'reports'] },
  { id: 'employee', name: 'Employee', icon: 'user', desc: 'Takes assigned exams and sees only their own results, through the Candidate Portal.', perms: [] },
  { id: 'readonly', name: 'Read-only', icon: 'eye', desc: 'Views the dashboard and aggregated analytics it has been given. Changes nothing.', perms: ['analytics'] },
];
export const roleOf = (id: RoleId) => CROLES.find((r) => r.id === id)!;

/* ---------------- departments ---------------- */
export type Dept = { id: string; code: string; name: string; managerId: string | null; status: 'Active' | 'Archived'; created: string; desc: string };
export const DEPTS0: Dept[] = [
  { id: 'D-FIN', code: 'FIN', name: 'Finance', managerId: 'CM-1003', status: 'Active', created: '2025-01-20', desc: 'Accounting, treasury and controlling.' },
  { id: 'D-OPS', code: 'OPS', name: 'Warehouse Operations', managerId: 'CM-1010', status: 'Active', created: '2025-01-20', desc: 'Rotterdam and Istanbul distribution centres.' },
  { id: 'D-SCM', code: 'SCM', name: 'Supply Chain & Trade', managerId: 'CM-1017', status: 'Active', created: '2025-01-20', desc: 'Planning, procurement and trade compliance.' },
  { id: 'D-HR', code: 'HR', name: 'People & Culture', managerId: 'CM-1021', status: 'Active', created: '2025-01-20', desc: 'HR business partnering and learning & development.' },
  { id: 'D-PMO', code: 'PMO', name: 'Project Office', managerId: 'CM-1024', status: 'Active', created: '2025-04-02', desc: 'Network expansion and systems projects.' },
  { id: 'D-CUS', code: 'CUS', name: 'Customs Brokerage', managerId: null, status: 'Archived', created: '2025-01-20', desc: 'Merged into Supply Chain & Trade in August 2026.' },
];

/* ---------------- members (membership ≠ global identity) ---------------- */
export type Employment = 'Full-time' | 'Part-time' | 'Contractor' | 'On leave';
export type MStatus = 'Active' | 'Invited' | 'Deactivated';
export type Member = { id: string; userId: string | null; first: string; last: string; email: string; empId: string; deptId: string; title: string; managerId: string | null; location: string; roleId: RoleId; employment: Employment; status: MStatus; joined: string | null; invited: string; lastActive: string | null; accountSince?: string };
const M = (id: string, userId: string | null, first: string, last: string, empId: string, deptId: string, title: string, roleId: RoleId, location: string, x: Partial<Member> = {}): Member => ({ id, userId, first, last, email: `${first.toLowerCase()}.${last.toLowerCase().replace(/\s/g, '')}@harbor-logistics.example`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace('ı', 'i'), empId, deptId, title, managerId: null, location, roleId, employment: 'Full-time', status: 'Active', joined: '2025-02-03', invited: '2025-02-01', lastActive: '2026-12-15T09:12', ...x });
export const MEMBERS0: Member[] = [
  M('CM-1001', 'USR-10040', 'Pieter', 'de Vries', 'HLG-0007', 'D-HR', 'Chief People Officer', 'owner', 'Rotterdam, NL', { joined: '2025-01-20', invited: '2025-01-20', lastActive: '2026-12-18T08:55' }),
  M('CM-1003', 'USR-10301', 'Sanne', 'Visser', 'HLG-0112', 'D-FIN', 'Head of Finance', 'finance', 'Rotterdam, NL', { managerId: 'CM-1001', lastActive: '2026-12-17T16:20' }),
  M('CM-1004', 'USR-10240', 'Farah', 'Siddiqui', 'HLG-2291', 'D-FIN', 'Financial Analyst', 'employee', 'Dhaka sourcing office, BD', { email: 'farah.siddiqui@example.com', managerId: 'CM-1003', joined: '2026-12-17', invited: '2026-12-16', lastActive: '2026-12-17T21:05', accountSince: '2026-12-17' }),
  M('CM-1005', 'USR-10302', 'Joost', 'Jansen', 'HLG-0540', 'D-FIN', 'Management Accountant', 'employee', 'Rotterdam, NL', { managerId: 'CM-1003', lastActive: '2026-12-12T11:40' }),
  M('CM-1006', 'USR-10303', 'Aisha', 'Bello', 'HLG-1187', 'D-FIN', 'Accounts Payable Specialist', 'employee', 'Rotterdam, NL', { managerId: 'CM-1003', employment: 'Part-time', lastActive: '2026-12-18T09:47' }),
  M('CM-1007', null, 'Tom', 'Hendriks', 'HLG-2310', 'D-FIN', 'Graduate Accountant', 'employee', 'Rotterdam, NL', { managerId: 'CM-1003', status: 'Invited', joined: null, invited: '2026-12-14', lastActive: null }),
  M('CM-1008', 'USR-10304', 'Hendrik', 'Vos', 'HLG-0221', 'D-FIN', 'Internal Audit Lead', 'readonly', 'Rotterdam, NL', { managerId: 'CM-1003', lastActive: '2026-12-09T14:00' }),
  M('CM-1010', 'USR-10305', 'Willem', 'de Groot', 'HLG-0098', 'D-OPS', 'Head of Warehouse Operations', 'dept', 'Rotterdam, NL', { managerId: 'CM-1001', lastActive: '2026-12-18T07:31' }),
  M('CM-1011', 'USR-10041', 'Elif', 'Yılmaz', 'HLG-0412', 'D-OPS', 'Shift Supervisor', 'employee', 'Istanbul, TR', { email: 'elif.yilmaz@harbor-logistics.example', managerId: 'CM-1010', joined: '2025-02-02', lastActive: '2026-12-10T09:30' }),
  M('CM-1012', 'USR-10306', 'Mateusz', 'Kowal', 'HLG-0733', 'D-OPS', 'Safety Coordinator', 'employee', 'Rotterdam, NL', { managerId: 'CM-1010', lastActive: '2026-12-16T13:10' }),
  M('CM-1013', 'USR-10307', 'Rui', 'Costa', 'HLG-0861', 'D-OPS', 'Warehouse Team Lead', 'employee', 'Rotterdam, NL', { managerId: 'CM-1010', lastActive: '2026-11-28T06:45' }),
  M('CM-1014', 'USR-10308', 'Nadia', 'El Amrani', 'HLG-0977', 'D-OPS', 'Forklift Team Lead', 'employee', 'Rotterdam, NL', { managerId: 'CM-1010', employment: 'On leave', lastActive: '2026-10-30T08:00' }),
  M('CM-1015', null, 'Kofi', 'Boateng', 'HLG-2302', 'D-OPS', 'Site Supervisor', 'employee', 'Istanbul, TR', { managerId: 'CM-1010', status: 'Invited', joined: null, invited: '2026-12-11', lastActive: null }),
  M('CM-1016', 'USR-10309', 'Lars', 'Peters', 'HLG-0655', 'D-OPS', 'Inventory Controller', 'employee', 'Rotterdam, NL', { managerId: 'CM-1010', status: 'Deactivated', employment: 'Contractor', lastActive: '2026-10-14T17:00' }),
  M('CM-1017', 'USR-10310', 'Priyanka', 'Shah', 'HLG-0340', 'D-SCM', 'Head of Supply Planning', 'employee', 'Rotterdam, NL', { managerId: 'CM-1001', lastActive: '2026-12-17T10:05' }),
  M('CM-1018', 'USR-10311', 'Hugo', 'Martin', 'HLG-0902', 'D-SCM', 'Procurement Specialist', 'employee', 'Antwerp, BE', { managerId: 'CM-1017', lastActive: '2026-12-11T15:22' }),
  M('CM-1019', 'USR-10312', 'Yasmin', 'Haddad', 'HLG-1240', 'D-SCM', 'Trade Compliance Analyst', 'employee', 'Rotterdam, NL', { managerId: 'CM-1017', lastActive: '2026-12-18T10:02' }),
  M('CM-1020', 'USR-10120', 'Jonas', 'Weber', 'HLG-2305', 'D-SCM', 'Customs Specialist', 'employee', 'Hamburg, DE', { email: 'jonas.weber@example.net', managerId: 'CM-1017', status: 'Invited', joined: null, invited: '2026-12-15', lastActive: null, accountSince: '2026-05-09' }),
  M('CM-1021', 'USR-10313', 'Marloes', 'Kuipers', 'HLG-0015', 'D-HR', 'People Director', 'hr', 'Rotterdam, NL', { managerId: 'CM-1001', lastActive: '2026-12-18T09:15' }),
  M('CM-1022', 'USR-10314', 'Lotte', 'Mulder', 'HLG-0420', 'D-HR', 'Learning & Development Lead', 'training', 'Rotterdam, NL', { managerId: 'CM-1021', lastActive: '2026-12-18T10:11' }),
  M('CM-1023', 'USR-10315', 'Chen', 'Wei', 'HLG-1015', 'D-HR', 'HR Business Partner', 'employee', 'Rotterdam, NL', { managerId: 'CM-1021', lastActive: '2026-12-04T12:30' }),
  M('CM-1024', 'USR-10316', 'Ravi', 'Menon', 'HLG-0230', 'D-PMO', 'Head of Project Office', 'admin', 'Rotterdam, NL', { managerId: 'CM-1001', joined: '2025-04-02', lastActive: '2026-12-18T08:40' }),
  M('CM-1025', 'USR-10317', 'Sofia', 'Rossi', 'HLG-1102', 'D-PMO', 'Project Manager', 'employee', 'Rotterdam, NL', { managerId: 'CM-1024', joined: '2025-04-02', lastActive: '2026-12-14T16:44' }),
  M('CM-1026', 'USR-10318', 'Ben', 'Okonkwo', 'HLG-1356', 'D-PMO', 'Scrum Master', 'employee', 'Rotterdam, NL', { managerId: 'CM-1024', employment: 'Contractor', lastActive: '2026-12-18T10:20' }),
  M('CM-1027', 'USR-10319', 'Emma', 'de Wit', 'HLG-1420', 'D-PMO', 'People Analytics Analyst', 'analyst', 'Rotterdam, NL', { managerId: 'CM-1024', lastActive: '2026-12-16T11:00' }),
];
export const nameOf = (m: Pick<Member, 'first' | 'last'>) => `${m.first} ${m.last}`;
/** Global VCS accounts outside Harbor that an invitation by email can match (identity is never duplicated). */
export const KNOWN_ACCOUNTS: { email: string; name: string; userId: string; since: string }[] = [
  { email: 'amara.okafor@example.com', name: 'Amara Okafor', userId: 'USR-10004', since: '2025-03-14' },
  { email: 'jonas.weber@example.net', name: 'Jonas Weber', userId: 'USR-10120', since: '2026-05-09' },
  { email: 'farah.siddiqui@example.com', name: 'Farah Siddiqui', userId: 'USR-10240', since: '2026-12-17' },
  { email: 'g.ansah@example.org', name: 'Grace Ansah', userId: 'USR-10422', since: '2026-02-11' },
];

/* ---------------- purchases & entitlement units (USD only) ---------------- */
export const VAT = 0.21;
export const VAT_NOTE = 'VAT 21% (Netherlands, sample rate)';
export type PayStatus = 'Paid' | 'Pending' | 'Failed';
export type COrder = { id: string; at: string; productId: string; qty: number; unit: number; subtotal: number; tax: number; total: number; status: PayStatus; method: string; txn: string; invoice: string; due?: string; buyer: string; window: string };
const r2 = (n: number) => Math.round(n * 100) / 100;
const O = (id: string, at: string, productId: string, qty: number, status: PayStatus, method: string, txn: string, invoice: string, buyer: string, due?: string): COrder => { const unit = productOf(productId).price; const subtotal = r2(unit * qty); const tax = r2(subtotal * VAT); return { id, at, productId, qty, unit, subtotal, tax, total: r2(subtotal + tax), status, method, txn, invoice, buyer, due, window: addDays(at, 365) }; };
export const ORDERS0: COrder[] = [
  O('CO-ORD-7088', '2025-11-10T10:20', 'p-hrp', 6, 'Paid', 'Bank transfer', 'TXN-HLG-55102', 'INV-HLG-2025-0311', 'Marloes Kuipers'),
  O('CO-ORD-7101', '2026-09-02T09:05', 'p-ohs', 12, 'Paid', 'Company card ···· 4417', 'TXN-HLG-61840', 'INV-HLG-2026-0904', 'Lotte Mulder'),
  O('CO-ORD-7124', '2026-10-14T14:32', 'p-cma', 10, 'Paid', 'Company card ···· 4417', 'TXN-HLG-62977', 'INV-HLG-2026-1015', 'Lotte Mulder'),
  O('CO-ORD-7139', '2026-11-20T11:48', 'p-pdp', 8, 'Paid', 'Bank transfer', 'TXN-HLG-63518', 'INV-HLG-2026-1121', 'Pieter de Vries'),
  O('CO-ORD-7152', '2026-12-09T16:10', 'p-aml', 5, 'Pending', 'Bank transfer (invoice)', 'TXN-HLG-64201', 'INV-HLG-2026-1209', 'Lotte Mulder', '2027-01-08'),
];
export const ASSIGN_WINDOW_NOTE = 'Units can be assigned for 12 months after purchase (VCS corporate purchasing rule). The employee’s access period then follows the product’s own access period.';
export type UStatus = 'Available' | 'Assigned' | 'In use' | 'Used' | 'Expired' | 'Awaiting payment';
export type Unit = { id: string; orderId: string; productId: string; version: { id: string; v: number }; status: UStatus; assignmentId: string | null; expires: string };

/* ---------------- assignments ---------------- */
export type AStatus = 'Not started' | 'In progress' | 'Completed' | 'Expired' | 'Revoked' | 'Awaiting acceptance';
export type Assignment = { id: string; unitId: string; memberId: string; productId: string; version: { id: string; v: number }; assigned: string; by: string; accessStart: string; accessEnd: string; deadline: string; attempts: number; notify: 'email-app' | 'app' | 'none'; instructions: string; status: AStatus; started?: string; completed?: string; score?: number; domains?: number[]; campaignId?: string; attemptId?: string; entId?: string };
type AS = [string, string, AStatus, string, string, number | undefined, string | undefined, string | undefined];
// [memberId, productId, status, assigned, deadline, score, campaignId, completed/started]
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
}

/* ---------------- campaigns ---------------- */
export type CStatus = 'Planned' | 'Active' | 'Completed' | 'Archived';
export type Campaign = { id: string; name: string; desc: string; deptIds: string[]; group: string; productIds: string[]; start: string; end: string; objectives: string; managerId: string; reminders: 'weekly' | 'fortnightly' | 'before-deadline' | 'none'; status: CStatus; created: string; participants: string[] };
export const CAMPAIGNS0: Campaign[] = [
  { id: 'CMP-301', name: 'Q1 2027 Finance Certification Drive', desc: 'Management accounting readiness for the finance team ahead of the spring CMA sitting.', deptIds: ['D-FIN'], group: 'Finance analysts and accountants', productIds: ['p-cma'], start: '2026-12-15', end: '2027-03-31', objectives: 'Every participant completes one full mock by 31 January; average score of 70% or more by March.', managerId: 'CM-1022', reminders: 'weekly', status: 'Active', created: '2026-12-12', participants: ['CM-1004', 'CM-1006'] },
  { id: 'CMP-288', name: 'Warehouse Safety Readiness 2026', desc: 'Site safety supervisor practice for shift and team leads before the Q4 audit.', deptIds: ['D-OPS'], group: 'Shift supervisors and team leads', productIds: ['p-ohs'], start: '2026-09-08', end: '2026-11-30', objectives: 'All team leads complete the practice exam before the November safety audit.', managerId: 'CM-1010', reminders: 'before-deadline', status: 'Completed', created: '2026-09-03', participants: ['CM-1010', 'CM-1011', 'CM-1012', 'CM-1013', 'CM-1014', 'CM-1016'] },
  { id: 'CMP-305', name: 'PMO Delivery Upskilling', desc: 'Project delivery practice for the network-expansion programme team.', deptIds: ['D-PMO'], group: 'Project managers', productIds: ['p-pdp'], start: '2027-01-11', end: '2027-04-30', objectives: 'Build a shared baseline in delivery practice before the 2027 programme starts.', managerId: 'CM-1024', reminders: 'fortnightly', status: 'Planned', created: '2026-12-10', participants: [] },
];

/* ---------------- activity & audit ---------------- */
export type Act = { id: string; at: string; actor: string; text: string; icon: IconName; tone: 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral'; kind: 'invite' | 'join' | 'purchase' | 'assign' | 'start' | 'complete' | 'report' | 'other'; memberId?: string };
export const ACTS0: Act[] = [
  { id: 'A-18', at: '2026-12-18T09:47', actor: 'Aisha Bello', text: 'started Management Accountant Part 1 – Mock Examination', icon: 'clock', tone: 'info', kind: 'start', memberId: 'CM-1006' },
  { id: 'A-17', at: '2026-12-18T08:30', actor: 'Ben Okonkwo', text: 'started Project Delivery Professional – Full Simulation', icon: 'clock', tone: 'info', kind: 'start', memberId: 'CM-1026' },
  { id: 'A-16', at: '2026-12-17T21:05', actor: 'Farah Siddiqui', text: 'joined Harbor Logistics Group with her existing VCS account', icon: 'check-circle', tone: 'success', kind: 'join', memberId: 'CM-1004' },
  { id: 'A-15', at: '2026-12-17T10:14', actor: 'Lotte Mulder', text: 'assigned Management Accountant Part 1 to Farah Siddiqui (CMP-301)', icon: 'clipboard', tone: 'brand', kind: 'assign', memberId: 'CM-1004' },
  { id: 'A-14', at: '2026-12-16T15:30', actor: 'Emma de Wit', text: 'generated the Department Summary Report', icon: 'file', tone: 'neutral', kind: 'report' },
  { id: 'A-13', at: '2026-12-15T11:02', actor: 'Marloes Kuipers', text: 'invited Jonas Weber (existing VCS account)', icon: 'mail', tone: 'info', kind: 'invite', memberId: 'CM-1020' },
  { id: 'A-12', at: '2026-12-14T16:44', actor: 'Sofia Rossi', text: 'completed Project Delivery Professional – Full Simulation', icon: 'check-circle', tone: 'success', kind: 'complete', memberId: 'CM-1025' },
  { id: 'A-11', at: '2026-12-14T09:20', actor: 'Marloes Kuipers', text: 'invited Tom Hendriks', icon: 'mail', tone: 'info', kind: 'invite', memberId: 'CM-1007' },
  { id: 'A-10', at: '2026-12-11T13:00', actor: 'Sanne Visser', text: 'completed Management Accountant Part 1 – Mock Examination', icon: 'check-circle', tone: 'success', kind: 'complete', memberId: 'CM-1003' },
  { id: 'A-09', at: '2026-12-11T10:00', actor: 'Willem de Groot', text: 'invited Kofi Boateng', icon: 'mail', tone: 'info', kind: 'invite', memberId: 'CM-1015' },
  { id: 'A-08', at: '2026-12-09T16:10', actor: 'Lotte Mulder', text: 'purchased 5 × AML Specialist – Practice Exam (CO-ORD-7152, payment pending)', icon: 'cart', tone: 'warning', kind: 'purchase' },
  { id: 'A-07', at: '2026-12-03T17:25', actor: 'Joost Jansen', text: 'completed Management Accountant Part 1 – Mock Examination', icon: 'check-circle', tone: 'success', kind: 'complete', memberId: 'CM-1005' },
  { id: 'A-06', at: '2026-11-22T09:00', actor: 'Ravi Menon', text: 'assigned Project Delivery Professional to 3 employees', icon: 'clipboard', tone: 'brand', kind: 'assign' },
  { id: 'A-05', at: '2026-11-20T11:48', actor: 'Pieter de Vries', text: 'purchased 8 × Project Delivery Professional – Full Simulation (CO-ORD-7139)', icon: 'cart', tone: 'brand', kind: 'purchase' },
];
export type Audit = { id: string; at: string; actor: string; action: string; target: string; result: 'Success' | 'Denied' | 'Failed'; ip: string };
export const AUDIT0: Audit[] = [
  { id: 'AU-9921', at: '2026-12-18T10:11', actor: 'Lotte Mulder', action: 'Viewed entitlement inventory', target: 'Entitlements', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9920', at: '2026-12-18T09:15', actor: 'Marloes Kuipers', action: 'Updated employee record', target: 'Aisha Bello · HLG-1187', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9919', at: '2026-12-18T08:41', actor: 'Willem de Groot', action: 'Opened employee outside managed department', target: 'Yasmin Haddad · SCM', result: 'Denied', ip: '85.144.x.x' },
  { id: 'AU-9918', at: '2026-12-17T10:14', actor: 'Lotte Mulder', action: 'Assigned exam', target: 'ASG-5114 → Farah Siddiqui', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9917', at: '2026-12-16T15:30', actor: 'Emma de Wit', action: 'Generated report', target: 'Department Summary Report (PDF)', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9916', at: '2026-12-16T09:02', actor: 'Emma de Wit', action: 'Opened finance overview', target: 'Finance & Billing', result: 'Denied', ip: '145.53.x.x' },
  { id: 'AU-9915', at: '2026-12-15T11:02', actor: 'Marloes Kuipers', action: 'Invited employee', target: 'jonas.weber@example.net', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9914', at: '2026-12-12T08:20', actor: 'Pieter de Vries', action: 'Changed role', target: 'Emma de Wit → Analyst', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9913', at: '2026-12-09T16:10', actor: 'Lotte Mulder', action: 'Placed order', target: 'CO-ORD-7152', result: 'Success', ip: '145.53.x.x' },
  { id: 'AU-9912', at: '2026-12-09T16:08', actor: 'Lotte Mulder', action: 'Card payment', target: 'CO-ORD-7152', result: 'Failed', ip: '145.53.x.x' },
  { id: 'AU-9911', at: '2026-12-02T14:00', actor: 'Ravi Menon', action: 'Archived department', target: 'Customs Brokerage (CUS)', result: 'Success', ip: '145.53.x.x' },
];
export const SESSIONS = [{ id: 'S1', device: 'Chrome on Windows · Rotterdam, NL', at: '2026-12-18T08:55', current: true }, { id: 'S2', device: 'Safari on iPhone · Rotterdam, NL', at: '2026-12-17T19:40', current: false }, { id: 'S3', device: 'Edge on Windows · Antwerp, BE', at: '2026-12-11T09:05', current: false }];
export const LOGINS = [{ at: '2026-12-18T08:55', where: 'Rotterdam, NL · Chrome', ok: true }, { at: '2026-12-17T19:40', where: 'Rotterdam, NL · Safari (iOS)', ok: true }, { at: '2026-12-16T07:12', where: 'Unknown location · Firefox', ok: false }, { at: '2026-12-15T08:31', where: 'Rotterdam, NL · Chrome', ok: true }];

/* ---------------- reports ---------------- */
export type ReportId = 'directory' | 'dept' | 'assign' | 'complete' | 'perf' | 'ready' | 'campaign' | 'purchase' | 'util' | 'analytics';
export const REPORTS: { id: ReportId; name: string; desc: string; icon: IconName; perm: Perm[]; personal: boolean }[] = [
  { id: 'directory', name: 'Employee Directory Report', desc: 'Members, departments, roles and membership status.', icon: 'users', perm: ['emp.view'], personal: true },
  { id: 'dept', name: 'Department Summary Report', desc: 'Headcount, assignments and completion by department.', icon: 'building', perm: ['analytics', 'emp.view'], personal: false },
  { id: 'assign', name: 'Exam Assignment Report', desc: 'Every assignment with its status and deadline.', icon: 'clipboard', perm: ['monitor'], personal: true },
  { id: 'complete', name: 'Exam Completion Report', desc: 'Completed attempts and completion dates.', icon: 'check-circle', perm: ['monitor'], personal: true },
  { id: 'perf', name: 'Employee Performance Report', desc: 'Scores of assigned exams by employee.', icon: 'chart', perm: ['monitor'], personal: true },
  { id: 'ready', name: 'Certification Readiness Report', desc: 'Aggregated readiness bands by exam and department.', icon: 'target', perm: ['analytics'], personal: false },
  { id: 'campaign', name: 'Campaign Performance Report', desc: 'Participation and completion per campaign.', icon: 'flag', perm: ['campaign', 'analytics'], personal: false },
  { id: 'purchase', name: 'Purchase History Report', desc: 'Orders, quantities, VAT and totals.', icon: 'receipt', perm: ['fin.view', 'buy'], personal: false },
  { id: 'util', name: 'Entitlement Utilization Report', desc: 'Purchased, assigned, used, available and expired units.', icon: 'layers', perm: ['fin.view', 'buy', 'assign'], personal: false },
  { id: 'analytics', name: 'Organizational Analytics Report', desc: 'KPIs, trends and department comparison.', icon: 'trending-up', perm: ['analytics'], personal: false },
];
export const NOTIF_SETTINGS0 = [
  { key: 'invite', label: 'Employee invitation notifications', desc: 'Email sent to an employee when you invite them; copy to the inviter.', email: true, app: true },
  { key: 'assign', label: 'Assignment notifications', desc: 'Tell employees when an exam is assigned to them.', email: true, app: true },
  { key: 'deadline', label: 'Deadline reminders', desc: '7 days and 1 day before an assignment deadline.', email: true, app: true },
  { key: 'complete', label: 'Completion notifications', desc: 'Notify the assigning manager when an employee completes an exam.', email: false, app: true },
  { key: 'report', label: 'Report notifications', desc: 'Tell the requester when a scheduled report is ready.', email: true, app: false },
];
/** Sample CSV rows for the bulk-import simulation (no file is read). */
export const CSV_HEADERS = ['Full Name', 'Work Email', 'Staff No', 'Dept', 'Position', 'Line Manager', 'Office'];
export const CSV_ROWS: string[][] = [
  ['Daan Smit', 'daan.smit@harbor-logistics.example', 'HLG-2320', 'OPS', 'Warehouse Associate', 'Willem de Groot', 'Rotterdam, NL'],
  ['Ayşe Demir', 'ayse.demir@harbor-logistics.example', 'HLG-2321', 'OPS', 'Shift Supervisor', 'Willem de Groot', 'Istanbul, TR'],
  ['Grace Ansah', 'g.ansah@example.org', 'HLG-2322', 'SCM', 'Demand Planner', 'Priyanka Shah', 'Rotterdam, NL'],
  ['Mark Visser', 'mark.visser@harbor-logistics', 'HLG-2323', 'FIN', 'Accountant', 'Sanne Visser', 'Rotterdam, NL'],
  ['Julia Novak', '', 'HLG-2324', 'PMO', 'Project Coordinator', 'Ravi Menon', 'Rotterdam, NL'],
  ['Joost Jansen', 'joost.jansen@harbor-logistics.example', 'HLG-0540', 'FIN', 'Management Accountant', 'Sanne Visser', 'Rotterdam, NL'],
  ['Pablo Ortega', 'pablo.ortega@harbor-logistics.example', 'HLG-2325', 'LEGAL', 'Contracts Officer', '', 'Rotterdam, NL'],
  ['Daan Smit', 'daan.smit@harbor-logistics.example', 'HLG-2326', 'OPS', 'Warehouse Associate', 'Willem de Groot', 'Rotterdam, NL'],
  ['Noor Hassan', 'noor.hassan@harbor-logistics.example', 'HLG-2327', 'HR', 'Recruiter', 'Marloes Kuipers', 'Rotterdam, NL'],
];
export const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
export const monthLabel = (ym: string) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(ym.slice(5, 7)) - 1];
export const PASS_MARK = (productId: string) => productOf(productId).passMark ?? null;
