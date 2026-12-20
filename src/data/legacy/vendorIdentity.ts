/* VCS · Milestone 7 · Vendor Portal — illustrative sample data.
   People, memberships and organizations continue the Milestone 3/4/5 records (USR-/ORG- ids, Brightpath application VAP-SAMPLE-1042).
   A user has ONE global identity (USR-…) and a separate membership (MBR-…) with its own role and status in each organization.
   In production the backend decides every permission; the UI never enforces access. */
import { TAX0, APPS0, type AppDoc } from '@/data/legacy/adminOperations';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';

/* ---------------- permissions ---------------- */
export type PermCat = 'org' | 'team' | 'qb' | 'exam' | 'mkt' | 'fin' | 'an';
export const CATS: { id: PermCat; label: string; short: string; icon: string; available: boolean }[] = [
  { id: 'org', label: 'Organization Management', short: 'Organization', icon: 'building', available: true },
  { id: 'team', label: 'Team Management', short: 'Team', icon: 'users', available: true },
  { id: 'qb', label: 'Question Bank', short: 'Questions', icon: 'book', available: false },
  { id: 'exam', label: 'Examination Management', short: 'Exams', icon: 'clipboard', available: false },
  { id: 'mkt', label: 'Marketplace', short: 'Marketplace', icon: 'store', available: false },
  { id: 'fin', label: 'Finance', short: 'Finance', icon: 'wallet', available: false },
  { id: 'an', label: 'Analytics', short: 'Analytics', icon: 'chart', available: false },
];
export type Perm = { id: string; cat: PermCat; label: string; desc: string; view?: boolean; sensitive?: boolean };
const p = (id: string, cat: PermCat, label: string, desc: string, x: Partial<Perm> = {}): Perm => ({ id, cat, label, desc, ...x });
export const PERMS: Perm[] = [
  p('org.view', 'org', 'View organization profile', 'See the organization profile, verification status and completion.', { view: true }),
  p('org.edit', 'org', 'Edit organization profile', 'Change profile, business, contact and public vendor information.'),
  p('org.settings', 'org', 'Manage organization settings', 'Change workspace settings, defaults and workspace notifications.', { sensitive: true }),
  p('team.view', 'team', 'View members', 'See team members, their roles and membership status.', { view: true }),
  p('team.invite', 'team', 'Invite members', 'Send invitations to join the organization.'),
  p('team.invites', 'team', 'Manage invitations', 'Resend and revoke pending invitations.'),
  p('team.role', 'team', 'Change member roles', 'Assign roles to members and manage custom roles.', { sensitive: true }),
  p('team.suspend', 'team', 'Suspend memberships', 'Suspend or reactivate a member’s access to this organization.', { sensitive: true }),
  p('team.remove', 'team', 'Remove memberships', 'Remove a member from this organization. Their VCS account is kept.', { sensitive: true }),
  p('qb.view', 'qb', 'View question bank', 'Browse questions and their review status.', { view: true }),
  p('qb.create', 'qb', 'Create questions', 'Write new questions and explanations.'),
  p('qb.edit', 'qb', 'Edit questions', 'Change existing questions.'),
  p('qb.delete', 'qb', 'Delete questions', 'Retire or delete questions.', { sensitive: true }),
  p('qb.io', 'qb', 'Import/export questions', 'Bulk import and export question files.'),
  p('qb.approve', 'qb', 'Approve questions', 'Approve questions after review.'),
  p('exam.view', 'exam', 'View exams', 'See examinations and their configuration.', { view: true }),
  p('exam.create', 'exam', 'Create exams', 'Build new examinations from approved questions.'),
  p('exam.edit', 'exam', 'Edit exams', 'Change examination structure and content.'),
  p('exam.publish', 'exam', 'Publish exams', 'Make an examination available for products.', { sensitive: true }),
  p('exam.unpublish', 'exam', 'Unpublish exams', 'Withdraw a published examination.', { sensitive: true }),
  p('exam.eval', 'exam', 'Manage evaluation settings', 'Passing scores, timing and result rules.'),
  p('mkt.view', 'mkt', 'View products', 'See marketplace products and their status.', { view: true }),
  p('mkt.create', 'mkt', 'Create products', 'Create new marketplace products.'),
  p('mkt.edit', 'mkt', 'Edit products', 'Change product listings.'),
  p('mkt.publish', 'mkt', 'Publish products', 'Submit products for marketplace publication.', { sensitive: true }),
  p('mkt.pricing', 'mkt', 'Manage pricing', 'Set product prices and discounts.', { sensitive: true }),
  p('fin.dash', 'fin', 'View financial dashboard', 'See the organization’s sales and earnings summary.', { view: true }),
  p('fin.tx', 'fin', 'View transactions', 'See individual sales transactions.', { view: true }),
  p('fin.earn', 'fin', 'View vendor earnings', 'See earnings, settlement and balance.', { view: true }),
  p('fin.payout', 'fin', 'Manage payout requests', 'Request payouts of settled earnings.', { sensitive: true }),
  p('an.view', 'an', 'View reports', 'Open organization reports and analytics.', { view: true }),
  p('an.export', 'an', 'Export reports', 'Download report files.'),
];
export const permById = (id: string) => PERMS.find((x) => x.id === id)!;
/** Capabilities that exist only for VCS platform staff — shown locked, never grantable by an organization. */
export const PLATFORM_ONLY = ['Platform administration and global user management', 'Approve or reject vendor verification', 'Manage the platform taxonomy', 'Approve and process vendor payouts', 'Change platform security or payment settings'];

/* ---------------- roles ---------------- */
export type Role = { id: string; name: string; type: 'System' | 'Custom'; desc: string; perms: string[]; status: 'Active' | 'Inactive'; color: string; icon: string; created: string; updated: string; createdBy: string };
const ALL = PERMS.map((x) => x.id);
const cat = (...c: PermCat[]) => PERMS.filter((x) => c.includes(x.cat)).map((x) => x.id);
const SYS = (id: string, name: string, desc: string, perms: string[], color: string, icon: string): Role => ({ id, name, type: 'System', desc, perms, status: 'Active', color, icon, created: '2025-01-01', updated: '2026-11-02', createdBy: 'VCS (system role)' });
export const SYSTEM_ROLES: Role[] = [
  SYS('owner', 'Organization Owner', 'Full control of the organization, including ownership transfer. At least one active owner is always required.', ALL, '#0F766E', 'key'),
  SYS('admin', 'Organization Administrator', 'Manages the organization profile, team, roles and settings. Cannot change or remove an owner.', ALL, '#0D9488', 'shield'),
  SYS('exam-mgr', 'Exam Manager', 'Plans and publishes examinations and oversees the question bank.', ['org.view', 'team.view', ...cat('qb', 'exam'), 'mkt.view', 'an.view'], '#257DE0', 'clipboard'),
  SYS('author', 'Question Author', 'Writes and edits questions for review.', ['org.view', 'team.view', 'qb.view', 'qb.create', 'qb.edit', 'qb.io', 'exam.view'], '#6A4CE2', 'edit'),
  SYS('reviewer', 'Reviewer', 'Reviews and approves questions written by authors.', ['org.view', 'team.view', 'qb.view', 'qb.approve', 'exam.view', 'an.view'], '#7C3AED', 'eye'),
  SYS('finance', 'Finance Manager', 'Views sales and earnings, manages pricing and payout requests.', ['org.view', 'team.view', 'mkt.view', 'mkt.pricing', ...cat('fin'), 'an.view', 'an.export'], '#B45309', 'wallet'),
  SYS('analyst', 'Analyst', 'Reads reports and performance data across modules.', ['org.view', 'team.view', 'qb.view', 'exam.view', 'mkt.view', 'fin.dash', 'an.view', 'an.export'], '#0369A1', 'chart'),
  SYS('readonly', 'Read-only Member', 'Can view the organization and published content, but change nothing.', ['org.view', 'team.view', 'qb.view', 'exam.view', 'mkt.view', 'an.view'], '#64748B', 'book'),
];

/* ---------------- global identities ---------------- */
export type GlobalStatus = 'Active' | 'Inactive' | 'Suspended';
export type GUser = { id: string; first: string; last: string; email: string; country: string; status: GlobalStatus; mfa: boolean; since: string };
const U = (id: string, first: string, last: string, domain: string, country: string, since: string, x: Partial<GUser> = {}): GUser => ({ id, first, last, email: `${first.toLowerCase().replace(/\s/g, '')}.${last.toLowerCase()}@${domain}`, country, status: 'Active', mfa: false, since, ...x });
export const GLOBAL_USERS: GUser[] = [
  U('USR-10004', 'Amara', 'Okafor', 'example.com', 'Nigeria', '2025-03-14', { mfa: true }),
  U('USR-10011', 'Oliver', 'Whitfield', 'northwind-cert.example', 'United Kingdom', '2025-02-11', { mfa: true }),
  U('USR-10012', 'Priya', 'Nair', 'northwind-cert.example', 'India', '2025-02-19'),
  U('USR-10013', 'Daniel', 'Mensah', 'northwind-cert.example', 'Ghana', '2025-03-01', { mfa: true }),
  U('USR-10014', 'Mei Ling', 'Tan', 'meridian-health.example', 'Singapore', '2025-04-03', { mfa: true }),
  U('USR-10018', 'Hannah', 'Kowalski', 'atlas-eng.example', 'United States', '2025-06-21', { mfa: true }),
  U('USR-10019', 'Marcus', 'Bell', 'atlas-eng.example', 'United States', '2025-07-08'),
  U('USR-10031', 'Nusrat', 'Jahan', 'brightpath.example', 'Bangladesh', '2026-12-18', { mfa: true }),
  // Added in Milestone 7 (organization staff not listed in the Milestone 4 sample)
  U('USR-10101', 'Sophie', 'Laurent', 'northwind-cert.example', 'France', '2025-02-14', { mfa: true }),
  U('USR-10102', 'Kwame', 'Asante', 'northwind-cert.example', 'Ghana', '2025-05-20'),
  U('USR-10103', 'Elena', 'Petrova', 'northwind-cert.example', 'Bulgaria', '2025-06-02', { mfa: true }),
  U('USR-10104', 'Tomasz', 'Nowak', 'northwind-cert.example', 'Poland', '2025-08-11'),
  U('USR-10105', 'Lucía', 'Romero', 'northwind-cert.example', 'Spain', '2025-09-03'),
  U('USR-10106', 'Jonah', 'Fischer', 'gmail.example', 'Germany', '2025-10-15', { status: 'Inactive' }),
  U('USR-10107', 'Aiko', 'Tanaka', 'northwind-cert.example', 'Japan', '2026-01-12'),
  U('USR-10108', 'Samuel', 'Okoye', 'northwind-cert.example', 'Nigeria', '2026-12-16'),
  U('USR-10109', 'Fatima', 'Zahra', 'northwind-cert.example', 'Morocco', '2026-04-08'),
  U('USR-10110', 'Ben', 'Carter', 'northwind-cert.example', 'Australia', '2026-07-21', { mfa: true }),
  U('USR-10111', 'Lena', 'Brooks', 'atlas-eng.example', 'United States', '2025-06-25', { mfa: true }),
  U('USR-10112', 'Carlos', 'Vega', 'atlas-eng.example', 'Mexico', '2025-09-30'),
  U('USR-10113', 'Rafiq', 'Islam', 'brightpath.example', 'Bangladesh', '2026-12-18'),
  U('USR-10120', 'Grace', 'Achieng', 'meridian-health.example', 'Kenya', '2025-04-22'),
];
export const userById = (id: string) => GLOBAL_USERS.find((u) => u.id === id)!;
export const fullName = (u: GUser) => `${u.first} ${u.last}`;

/* ---------------- memberships ---------------- */
export type MStatus = 'Active' | 'Pending' | 'Suspended';
export type Member = { id: string; orgId: string; userId: string; roleId: string; status: MStatus; joined: string; lastActive: string | null; title: string; note?: string };
const M = (id: string, orgId: string, userId: string, roleId: string, status: MStatus, joined: string, lastActive: string | null, title: string, note?: string): Member => ({ id, orgId, userId, roleId, status, joined, lastActive, title, note });
export const MEMBERS0: Member[] = [
  M('MBR-1001', 'ORG-2001', 'USR-10011', 'owner', 'Active', '2025-02-11', '2026-12-18T09:20', 'Managing Director'),
  M('MBR-1002', 'ORG-2001', 'USR-10101', 'admin', 'Active', '2025-02-14', '2026-12-18T08:05', 'Operations Lead'),
  M('MBR-1003', 'ORG-2001', 'USR-10012', 'author', 'Active', '2025-02-19', '2026-12-16T11:02', 'Senior Question Writer'),
  M('MBR-1004', 'ORG-2001', 'USR-10013', 'reviewer', 'Active', '2025-03-01', '2026-12-15T14:44', 'Technical Reviewer'),
  M('MBR-1005', 'ORG-2001', 'USR-10004', 'exam-mgr', 'Active', '2025-03-14', '2026-12-18T07:12', 'Content Manager', 'Role mapped from the Milestone 3/4 label “Content manager”.'),
  M('MBR-1006', 'ORG-2001', 'USR-10102', 'author', 'Active', '2025-05-20', '2026-12-17T16:40', 'Question Writer'),
  M('MBR-1007', 'ORG-2001', 'USR-10103', 'finance', 'Active', '2025-06-02', '2026-12-17T10:12', 'Finance Manager'),
  M('MBR-1008', 'ORG-2001', 'USR-10104', 'analyst', 'Active', '2025-08-11', '2026-12-12T13:30', 'Data Analyst'),
  M('MBR-1009', 'ORG-2001', 'USR-10105', 'c-content-lead', 'Active', '2025-09-03', '2026-12-18T10:48', 'Content Lead'),
  M('MBR-1010', 'ORG-2001', 'USR-10106', 'readonly', 'Suspended', '2025-10-15', '2026-09-02T09:00', 'Contract Translator', 'Suspended after the translation contract ended (Nov 2026).'),
  M('MBR-1011', 'ORG-2001', 'USR-10107', 'reviewer', 'Active', '2026-01-12', '2026-12-14T08:55', 'Security Reviewer'),
  M('MBR-1012', 'ORG-2001', 'USR-10108', 'author', 'Pending', '2026-12-16', null, 'Question Writer', 'Accepted the invitation; awaiting administrator approval.'),
  M('MBR-1013', 'ORG-2001', 'USR-10109', 'author', 'Active', '2026-04-08', '2026-12-11T12:20', 'Question Writer'),
  M('MBR-1014', 'ORG-2001', 'USR-10110', 'exam-mgr', 'Active', '2026-07-21', '2026-12-18T11:02', 'Exam Programme Manager'),
  M('MBR-2001', 'ORG-2003', 'USR-10018', 'owner', 'Active', '2025-06-21', '2026-12-17T19:22', 'Founder & CEO'),
  M('MBR-2002', 'ORG-2003', 'USR-10111', 'admin', 'Active', '2025-06-25', '2026-12-17T15:00', 'Head of Operations'),
  M('MBR-2003', 'ORG-2003', 'USR-10019', 'author', 'Active', '2025-07-08', '2026-12-14T15:50', 'Structural Engineer (author)'),
  M('MBR-2004', 'ORG-2003', 'USR-10013', 'reviewer', 'Active', '2025-07-02', '2026-12-16T09:30', 'Peer Reviewer'),
  M('MBR-2005', 'ORG-2003', 'USR-10112', 'exam-mgr', 'Active', '2025-09-30', '2026-12-10T10:10', 'Programme Manager'),
  M('MBR-3001', 'ORG-2004', 'USR-10031', 'owner', 'Active', '2026-12-18', '2026-12-18T10:02', 'Director'),
  M('MBR-3002', 'ORG-2004', 'USR-10113', 'author', 'Active', '2026-12-18', '2026-12-18T10:40', 'Clinical Educator'),
  M('MBR-4001', 'ORG-2002', 'USR-10014', 'owner', 'Active', '2025-04-03', '2026-12-18T06:30', 'Academic Director'),
  M('MBR-4002', 'ORG-2002', 'USR-10120', 'exam-mgr', 'Active', '2025-04-22', '2026-12-11T10:15', 'Content Manager'),
  M('MBR-4003', 'ORG-2002', 'USR-10004', 'author', 'Pending', '2026-12-10', null, 'Question Author'),
];

/* ---------------- custom roles per organization ---------------- */
export const CUSTOM_ROLES0: Record<string, Role[]> = {
  'ORG-2001': [
    { id: 'c-content-lead', name: 'Content Lead', type: 'Custom', desc: 'Leads question writing and exam drafting. Cannot publish exams or see finances.', perms: ['org.view', 'team.view', 'qb.view', 'qb.create', 'qb.edit', 'qb.io', 'qb.approve', 'exam.view', 'exam.create', 'exam.edit', 'an.view'], status: 'Active', color: '#0E7490', icon: 'layers', created: '2025-09-01', updated: '2026-10-14', createdBy: 'Sophie Laurent' },
    { id: 'c-contract-rev', name: 'Contract Reviewer', type: 'Custom', desc: 'Short-term external reviewers. Retired while no contracts are active.', perms: ['org.view', 'qb.view', 'qb.approve'], status: 'Inactive', color: '#9F1239', icon: 'eye', created: '2025-11-03', updated: '2026-11-30', createdBy: 'Sophie Laurent' },
  ],
  'ORG-2003': [], 'ORG-2004': [], 'ORG-2002': [],
};

/* ---------------- invitations ---------------- */
export type InvStatus = 'Pending' | 'Accepted' | 'Expired' | 'Revoked';
export type Invite = { id: string; orgId: string; email: string; first?: string; last?: string; roleId: string; invitedBy: string; sent: string; expires: string; status: InvStatus; message?: string; existingUserId?: string; extra?: string[] };
export const INVITES0: Invite[] = [
  { id: 'INV-7012', orgId: 'ORG-2001', email: 'r.mwangi@northwind-cert.example', first: 'Ruth', last: 'Mwangi', roleId: 'reviewer', invitedBy: 'Sophie Laurent', sent: '2026-12-15', expires: '2026-12-22', status: 'Pending', message: 'Welcome aboard — you’ll review the new Zero Trust question set.' },
  { id: 'INV-7011', orgId: 'ORG-2001', email: 'marcus.bell@atlas-eng.example', roleId: 'author', invitedBy: 'Oliver Whitfield', sent: '2026-12-12', expires: '2026-12-19', status: 'Pending', existingUserId: 'USR-10019' },
  { id: 'INV-7010', orgId: 'ORG-2001', email: 'samuel.okoye@northwind-cert.example', first: 'Samuel', last: 'Okoye', roleId: 'author', invitedBy: 'Sophie Laurent', sent: '2026-12-09', expires: '2026-12-16', status: 'Accepted', existingUserId: 'USR-10108' },
  { id: 'INV-7008', orgId: 'ORG-2001', email: 'ben.carter@northwind-cert.example', first: 'Ben', last: 'Carter', roleId: 'exam-mgr', invitedBy: 'Oliver Whitfield', sent: '2026-07-18', expires: '2026-07-25', status: 'Accepted', existingUserId: 'USR-10110' },
  { id: 'INV-7006', orgId: 'ORG-2001', email: 'h.osei@freelance.example', first: 'Hope', last: 'Osei', roleId: 'author', invitedBy: 'Sophie Laurent', sent: '2026-11-20', expires: '2026-11-27', status: 'Expired' },
  { id: 'INV-7004', orgId: 'ORG-2001', email: 'k.ito@contractor.example', roleId: 'c-contract-rev', invitedBy: 'Sophie Laurent', sent: '2026-10-30', expires: '2026-11-06', status: 'Revoked', message: 'Contract cancelled before start.' },
  { id: 'INV-8003', orgId: 'ORG-2003', email: 'p.adeyemi@atlas-eng.example', first: 'Peter', last: 'Adeyemi', roleId: 'author', invitedBy: 'Lena Brooks', sent: '2026-12-14', expires: '2026-12-21', status: 'Pending' },
  { id: 'INV-8001', orgId: 'ORG-2003', email: 'amara.okafor@example.com', roleId: 'author', invitedBy: 'Daniel Mensah', sent: '2026-12-16', expires: '2026-12-23', status: 'Pending', existingUserId: 'USR-10004', message: 'Milestone 3 invitation — Atlas would like you to help draft structural engineering questions.' },
  { id: 'INV-9001', orgId: 'ORG-2004', email: 'tania.haque@brightpath.example', first: 'Tania', last: 'Haque', roleId: 'reviewer', invitedBy: 'Nusrat Jahan', sent: '2026-12-18', expires: '2026-12-25', status: 'Pending' },
];

/* ---------------- organizations ---------------- */
export type VStatus = 'Pending Verification' | 'Approved' | 'More Information Required' | 'Suspended';
export type OrgProfile = {
  id: string; name: string; legal: string; type: string; initials: string; tone: string; banner: string; website: string; desc: string;
  industry: string; category: string; subcategory: string | null; domains: string[];
  regNo: string; country: string; state: string; city: string; postal: string; address: string;
  contactName: string; contactEmail: string; contactPhone: string; supportEmail: string;
  publicDesc: string; specializations: string[]; experience: string; coverage: string[]; showPublicEmail: boolean;
  registered: string; marketVendorId?: string; vstatus: VStatus; appId: string;
};
export const ORGS0: OrgProfile[] = [
  { id: 'ORG-2001', name: 'Northwind Certification Co.', legal: 'Northwind Certification Company Ltd', type: 'Training company', initials: 'NC', tone: 'bg-brand-dark text-white', banner: 'bg-nav', website: 'https://northwind-cert.example', desc: 'Northwind builds scenario-based practice examinations for cloud and security professionals, written by practising architects.',
    industry: 'it', category: 'it-cloud', subcategory: 'it-cloud-sec', domains: ['d-iam', 'd-dp'], regNo: 'GB-08814527', country: 'United Kingdom', state: 'Greater London', city: 'London', postal: 'EC2A 1AH', address: '18 Finsbury Square',
    contactName: 'Oliver Whitfield', contactEmail: 'oliver.whitfield@northwind-cert.example', contactPhone: '+44 20 7946 0811', supportEmail: 'support@northwind-cert.example',
    publicDesc: 'Practice exams for cloud and security professionals, with detailed explanations written by working cloud architects.', specializations: ['Cloud security', 'Identity & access', 'Zero Trust'], experience: '8 years · 41,000 learners', coverage: ['United Kingdom', 'European Union', 'India'], showPublicEmail: false,
    registered: '2025-02-11', marketVendorId: 'v-northwind', vstatus: 'Approved', appId: 'VAP-2025-0112' },
  { id: 'ORG-2003', name: 'Atlas Engineering Group', legal: 'Atlas Engineering Group LLC', type: 'Professional association', initials: 'AE', tone: 'bg-ink text-white', banner: 'bg-ink', website: 'https://atlas-eng.example', desc: 'Discipline-specific engineering practice exams with worked solutions.',
    industry: 'eng', category: 'e-struct', subcategory: null, domains: [], regNo: 'US-DE-6620193', country: 'United States', state: 'Pennsylvania', city: 'Philadelphia', postal: '19106', address: '400 Market St',
    contactName: 'Hannah Kowalski', contactEmail: 'hannah.kowalski@atlas-eng.example', contactPhone: '+1 215 555 0190', supportEmail: '',
    publicDesc: 'Engineering and construction exam simulations with worked solutions.', specializations: ['Structural engineering'], experience: '', coverage: ['United States'], showPublicEmail: false,
    registered: '2025-06-21', marketVendorId: 'v-atlas', vstatus: 'Approved', appId: 'VAP-2025-0388' },
  { id: 'ORG-2004', name: 'Brightpath Learning', legal: 'Brightpath Learning Ltd', type: 'Training company', initials: 'BL', tone: 'bg-brand-dark text-white', banner: 'bg-brand-dark', website: 'https://brightpath.example', desc: 'Brightpath prepares nurses and allied health professionals for international certification examinations.',
    industry: 'health', category: 'h-nursing', subcategory: 'h-n-critical', domains: ['d-adult-cc'], regNo: 'C-SAMPLE-48213', country: 'Bangladesh', state: 'Dhaka Division', city: 'Dhaka', postal: '1213', address: 'House 42, Road 11, Banani',
    contactName: 'Nusrat Jahan', contactEmail: 'nusrat.jahan@brightpath.example', contactPhone: '+880 2 5555 0142', supportEmail: 'help@brightpath.example',
    publicDesc: 'Nursing and allied-health exam preparation from Dhaka, written by registered nurses.', specializations: ['Critical care nursing', 'Bengali-language practice'], experience: '6 years · 3,400 learners · 12 clinical educators', coverage: ['Bangladesh', 'India', 'Nepal'], showPublicEmail: true,
    registered: '2026-12-18', vstatus: 'Pending Verification', appId: 'VAP-SAMPLE-1042' },
  { id: 'ORG-2002', name: 'Meridian Health Academy', legal: 'Meridian Health Academy Pte Ltd', type: 'Training company', initials: 'MH', tone: 'bg-info-700 text-white', banner: 'bg-info', website: 'https://meridian-health.example', desc: 'Clinical readiness assessments for nursing and pharmacy.',
    industry: 'health', category: 'h-nursing', subcategory: null, domains: [], regNo: 'SG-201922817K', country: 'Singapore', state: '', city: 'Singapore', postal: '048619', address: '9 Raffles Place, #22-01',
    contactName: 'Mei Ling Tan', contactEmail: 'meiling.tan@meridian-health.example', contactPhone: '+65 6555 0110', supportEmail: '', publicDesc: '', specializations: [], experience: '', coverage: [], showPublicEmail: false,
    registered: '2025-04-03', marketVendorId: 'v-meridian', vstatus: 'Approved', appId: 'VAP-2025-0201' },
];

/* ---------------- verification records (Milestone 5 process) ---------------- */
export type VEvent = { at: string; text: string; who: string; kind: 'submitted' | 'review' | 'info' | 'response' | 'approved' | 'rejected' | 'suspended' };
export type Verification = { appId: string; submitted: string; reviewer: string | null; docs: AppDoc[]; feedback: string | null; missing: string[]; due: string | null; events: VEvent[] };
const approvedDocs = (d: string): AppDoc[] => ['Business registration certificate|Legal registration|2', 'Tax identification document|Tax / business ID|1', 'Authorization letter|Signatory authority|1', 'Supporting credentials|Subject-matter credentials|4']
  .map((s, i) => { const [name, category, pages] = s.split('|'); return { id: ['reg', 'tax', 'auth', 'cred'][i], name, category, uploaded: d, status: 'Verified' as const, pages: Number(pages) }; });
const bright = APPS0.find((a) => a.id === 'VAP-SAMPLE-1042');
export const VERIFICATIONS: Record<string, Verification> = {
  'ORG-2001': { appId: 'VAP-2025-0112', submitted: '2025-02-11', reviewer: 'Tomás Herrera', docs: approvedDocs('2025-02-11'), feedback: 'All documents verified. Welcome to VCS.', missing: [], due: null,
    events: [{ at: '2025-02-11T10:00', text: 'Application submitted', who: 'Oliver Whitfield', kind: 'submitted' }, { at: '2025-02-12T09:15', text: 'Review started', who: 'Tomás Herrera', kind: 'review' }, { at: '2025-02-14T16:30', text: 'Organization approved', who: 'Tomás Herrera', kind: 'approved' }] },
  'ORG-2003': { appId: 'VAP-2025-0388', submitted: '2025-06-21', reviewer: 'Aisha Karim', docs: approvedDocs('2025-06-21'), feedback: 'Approved.', missing: [], due: null,
    events: [{ at: '2025-06-21T12:00', text: 'Application submitted', who: 'Hannah Kowalski', kind: 'submitted' }, { at: '2025-06-23T10:00', text: 'Review started', who: 'Aisha Karim', kind: 'review' }, { at: '2025-06-25T14:10', text: 'Organization approved', who: 'Aisha Karim', kind: 'approved' }] },
  'ORG-2004': { appId: 'VAP-SAMPLE-1042', submitted: bright?.submitted ?? '2026-12-18', reviewer: bright?.reviewer ?? null, docs: bright?.docs ?? [], feedback: null, missing: (bright?.docs ?? []).filter((d) => d.status === 'Missing').map((d) => d.name), due: '2026-12-23',
    events: [{ at: '2026-12-18T10:02', text: 'Application submitted', who: 'Nusrat Jahan', kind: 'submitted' }] },
  'ORG-2002': { appId: 'VAP-2025-0201', submitted: '2025-04-03', reviewer: 'Tomás Herrera', docs: approvedDocs('2025-04-03'), feedback: 'Approved.', missing: [], due: null, events: [{ at: '2025-04-03T09:00', text: 'Application submitted', who: 'Mei Ling Tan', kind: 'submitted' }, { at: '2025-04-07T11:00', text: 'Organization approved', who: 'Tomás Herrera', kind: 'approved' }] },
};

/* ---------------- taxonomy (Milestone 5, Platform Admin maintained) ---------------- */
export const TAX = TAX0;
export const taxName = (id: string | null) => (id ? TAX.find((t) => t.id === id)?.name ?? id : '—');
export const taxChildren = (parentId: string | null, kind: string) => TAX.filter((t) => t.parentId === parentId && t.kind === kind).sort((a, b) => a.order - b.order);
export const taxDomainsUnder = (ids: (string | null)[]) => TAX.filter((t) => t.kind === 'domain' && ids.includes(t.parentId));

/* ---------------- future-module sample metrics (clearly labelled) ---------------- */
export const FUTURE_METRICS: Record<string, { published: number; drafts: number; products: number; candidates: number }> = {
  'ORG-2001': { published: 14, drafts: 6, products: 11, candidates: 4280 },
  'ORG-2003': { published: 5, drafts: 2, products: 4, candidates: 960 },
  'ORG-2004': { published: 0, drafts: 2, products: 0, candidates: 0 },
  'ORG-2002': { published: 9, drafts: 3, products: 7, candidates: 2110 },
};

/* ---------------- activity & role history ---------------- */
export type ActKind = 'invite' | 'join' | 'role' | 'profile' | 'settings' | 'security' | 'membership' | 'expired' | 'suspended';
export type Activity = { id: string; orgId: string; at: string; actor: string; kind: ActKind; text: string; target?: string; detail?: string };
const A = (id: string, orgId: string, at: string, actor: string, kind: ActKind, text: string, target?: string, detail?: string): Activity => ({ id, orgId, at, actor, kind, text, target, detail });
export const ACTIVITY0: Activity[] = [
  A('ACT-5101', 'ORG-2001', '2026-12-18T10:48', 'Lucía Romero', 'security', 'signed in with two-step verification', 'Lucía Romero', 'New device · Madrid'),
  A('ACT-5100', 'ORG-2001', '2026-12-17T15:22', 'Sophie Laurent', 'settings', 'changed the workspace time zone', 'Workspace settings', 'UTC → Europe/London'),
  A('ACT-5099', 'ORG-2001', '2026-12-16T09:12', 'Samuel Okoye', 'join', 'accepted the invitation and is awaiting approval', 'Samuel Okoye', 'INV-7010 · Question Author'),
  A('ACT-5098', 'ORG-2001', '2026-12-15T11:05', 'Sophie Laurent', 'invite', 'invited r.mwangi@northwind-cert.example as Reviewer', 'INV-7012'),
  A('ACT-5097', 'ORG-2001', '2026-12-12T14:30', 'Oliver Whitfield', 'invite', 'invited marcus.bell@atlas-eng.example as Question Author', 'INV-7011', 'Existing VCS account — no new account will be created'),
  A('ACT-5096', 'ORG-2001', '2026-12-10T10:40', 'Oliver Whitfield', 'profile', 'updated the public vendor description', 'Organization profile'),
  A('ACT-5095', 'ORG-2001', '2026-11-28T09:00', 'System', 'expired', 'invitation to h.osei@freelance.example expired', 'INV-7006'),
  A('ACT-5094', 'ORG-2001', '2026-11-30T16:10', 'Sophie Laurent', 'role', 'deactivated the custom role Contract Reviewer', 'Contract Reviewer'),
  A('ACT-5093', 'ORG-2001', '2026-11-12T13:00', 'Sophie Laurent', 'suspended', 'suspended Jonah Fischer’s membership', 'Jonah Fischer', 'Translation contract ended'),
  A('ACT-5092', 'ORG-2001', '2026-10-14T12:30', 'Sophie Laurent', 'role', 'updated permissions of Content Lead', 'Content Lead', '+ Approve questions'),
  A('ACT-5091', 'ORG-2001', '2026-09-30T08:44', 'System', 'security', 'blocked 5 failed sign-in attempts for Tomasz Nowak', 'Tomasz Nowak', 'Account locked 15 minutes (platform policy)'),
  A('ACT-5090', 'ORG-2001', '2026-07-22T10:00', 'Oliver Whitfield', 'role', 'assigned Exam Manager to Ben Carter', 'Ben Carter'),
  A('ACT-6005', 'ORG-2003', '2026-12-16T10:02', 'Daniel Mensah', 'invite', 'invited amara.okafor@example.com as Question Author', 'INV-8001', 'Existing VCS account'),
  A('ACT-6004', 'ORG-2003', '2026-12-14T09:30', 'Lena Brooks', 'invite', 'invited p.adeyemi@atlas-eng.example as Question Author', 'INV-8003'),
  A('ACT-6003', 'ORG-2003', '2026-11-02T11:00', 'Hannah Kowalski', 'profile', 'changed the organization type', 'Organization profile'),
  A('ACT-7002', 'ORG-2004', '2026-12-18T10:40', 'Rafiq Islam', 'join', 'joined the organization', 'Rafiq Islam'),
  A('ACT-7001', 'ORG-2004', '2026-12-18T10:30', 'Nusrat Jahan', 'invite', 'invited tania.haque@brightpath.example as Reviewer', 'INV-9001'),
  A('ACT-7000', 'ORG-2004', '2026-12-18T10:02', 'Nusrat Jahan', 'profile', 'submitted the organization for verification', 'VAP-SAMPLE-1042'),
];
export type RoleEvent = { id: string; orgId: string; at: string; admin: string; kind: 'Role created' | 'Role updated' | 'Permission added' | 'Permission removed' | 'Role assigned' | 'Role revoked' | 'Role deactivated' | 'Role activated'; role: string; target?: string; detail?: string };
export const ROLE_HISTORY0: RoleEvent[] = [
  { id: 'RH-310', orgId: 'ORG-2001', at: '2026-12-16T09:20', admin: 'Sophie Laurent', kind: 'Role assigned', role: 'Question Author', target: 'Samuel Okoye', detail: 'Assigned on invitation acceptance (INV-7010)' },
  { id: 'RH-305', orgId: 'ORG-2001', at: '2026-11-30T16:10', admin: 'Sophie Laurent', kind: 'Role deactivated', role: 'Contract Reviewer', detail: 'No active contracts' },
  { id: 'RH-301', orgId: 'ORG-2001', at: '2026-10-14T12:30', admin: 'Sophie Laurent', kind: 'Permission added', role: 'Content Lead', detail: 'Approve questions' },
  { id: 'RH-298', orgId: 'ORG-2001', at: '2026-10-14T12:30', admin: 'Sophie Laurent', kind: 'Permission removed', role: 'Content Lead', detail: 'Publish exams' },
  { id: 'RH-290', orgId: 'ORG-2001', at: '2026-09-01T09:00', admin: 'Sophie Laurent', kind: 'Role created', role: 'Content Lead', detail: '11 permissions' },
  { id: 'RH-288', orgId: 'ORG-2001', at: '2026-09-03T10:00', admin: 'Sophie Laurent', kind: 'Role assigned', role: 'Content Lead', target: 'Lucía Romero', detail: 'Previously Question Author' },
  { id: 'RH-287', orgId: 'ORG-2001', at: '2026-09-03T10:00', admin: 'Sophie Laurent', kind: 'Role revoked', role: 'Question Author', target: 'Lucía Romero' },
  { id: 'RH-270', orgId: 'ORG-2001', at: '2026-07-22T10:00', admin: 'Oliver Whitfield', kind: 'Role assigned', role: 'Exam Manager', target: 'Ben Carter' },
  { id: 'RH-240', orgId: 'ORG-2001', at: '2025-11-03T11:00', admin: 'Sophie Laurent', kind: 'Role created', role: 'Contract Reviewer', detail: '3 permissions' },
  { id: 'RH-401', orgId: 'ORG-2003', at: '2025-09-30T10:00', admin: 'Lena Brooks', kind: 'Role assigned', role: 'Exam Manager', target: 'Carlos Vega' },
  { id: 'RH-501', orgId: 'ORG-2004', at: '2026-12-18T10:40', admin: 'Nusrat Jahan', kind: 'Role assigned', role: 'Question Author', target: 'Rafiq Islam' },
];

/* ---------------- personas (who is signed in) ---------------- */
export type Persona = 'oliver' | 'daniel' | 'amara' | 'nusrat' | 'priya' | 'lucia' | 'tomasz' | 'elena' | 'ben' | 'sophie';
export const PERSONAS: { id: Persona; userId: string; label: string; hint: string }[] = [
  { id: 'oliver', userId: 'USR-10011', label: 'Oliver Whitfield', hint: 'Owner · Northwind (only owner)' },
  { id: 'daniel', userId: 'USR-10013', label: 'Daniel Mensah', hint: 'Reviewer · Northwind and Atlas' },
  { id: 'amara', userId: 'USR-10004', label: 'Amara Okafor', hint: 'Exam Manager · Northwind; pending at Meridian' },
  { id: 'nusrat', userId: 'USR-10031', label: 'Nusrat Jahan', hint: 'Owner · Brightpath (pending verification)' },
];

/* ---------------- workspace settings defaults ---------------- */
export type WsSettings = { name: string; lang: string; tz: string; dateFmt: string; timeFmt: string; landing: string; widgets: string[]; notifyDigest: string; notifyAdmins: boolean; touched?: boolean };
export const WS_DEFAULT = (o: OrgProfile): WsSettings => ({ name: o.name, lang: 'English', tz: o.country === 'United Kingdom' ? 'Europe/London' : o.country === 'Bangladesh' ? 'Asia/Dhaka' : 'America/New_York', dateFmt: 'DD MMM YYYY', timeFmt: '24-hour', landing: 'dashboard', widgets: ['team', 'activity', 'checklist', 'future'], notifyDigest: 'daily', notifyAdmins: true });
