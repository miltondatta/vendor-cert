/* VCS · Milestone 4 · Platform Admin — illustrative demonstration data only.
   One global identity (AdminUser) can hold many organization memberships, each with its own role and status.
   Membership status is separate from the global account status. Candidates are users, never organizations. */

export type UserType = 'Candidate' | 'Vendor Member' | 'Corporate Member' | 'Platform Admin';
export type AccountStatus = 'Active' | 'Pending' | 'Suspended' | 'Inactive';
export type MemberStatus = 'Active' | 'Invited' | 'Pending approval' | 'Suspended';
export type OrgType = 'Vendor' | 'Corporate';
export type OrgStatus = 'Active' | 'Pending' | 'Suspended' | 'Rejected';

export type Membership = { orgId: string; role: string; status: MemberStatus; joined: string };
export type AdminUser = {
  id: string; first: string; last: string; email: string; phone: string; country: string;
  type: UserType; status: AccountStatus; verified: boolean; registered: string; lastLogin: string | null;
  mfa: boolean; locked: boolean; memberships: Membership[];
};
export type Org = {
  id: string; name: string; initials: string; tone: string; type: OrgType; legal: string; regNo: string; website: string;
  industry: string; category: string; country: string; address: string; contactId: string; status: OrgStatus; registered: string;
  verification: { status: 'Verified' | 'In review' | 'Not submitted' | 'Rejected' | 'Not required'; ref?: string; docs: { name: string; size: string; uploaded: string }[] };
};
export type Note = { id: string; author: string; at: string; text: string; edited?: string };
export type Activity = { id: string; at: string; actor: string; text: string; kind: 'user' | 'org' | 'security' | 'admin'; status?: string; target?: { kind: 'user' | 'org'; id: string } };

export const TODAY = '2026-12-18';
export const ADMIN = { id: 'USR-10002', name: 'Farida Rahman', email: 'farida.rahman@vcs.example', role: 'Platform Administrator' };

/* ---------- formatting ---------- */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtD = (iso: string | null) => { if (!iso) return 'Never'; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${String(d).padStart(2, '0')} ${MON[m - 1]} ${y}`; };
export const fmtDT = (iso: string) => `${fmtD(iso)}, ${iso.slice(11, 16) || '09:00'}`;
export const daysAgo = (iso: string | null) => (iso ? Math.round((Date.parse(TODAY) - Date.parse(iso.slice(0, 10))) / 864e5) : Infinity);
export const relD = (iso: string | null) => { const d = daysAgo(iso); return d === Infinity ? 'Never' : d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : fmtD(iso); };
export const fullName = (u: AdminUser) => `${u.first} ${u.last}`;

/* ---------- organizations ---------- */
const O = (o: Omit<Org, 'initials' | 'verification'> & { verification?: Org['verification'] }): Org => ({
  initials: o.name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
  verification: o.verification ?? (o.type === 'Corporate' ? { status: 'Not required', docs: [] } : { status: 'Verified', ref: `VAP-${o.id.slice(4)}`, docs: [{ name: 'certificate-of-incorporation.pdf', size: '312 KB', uploaded: o.registered }] }),
  ...o,
});
export const ORGS0: Org[] = [
  O({ id: 'ORG-2001', name: 'Northwind Certification Co.', tone: 'bg-brand-dark text-white', type: 'Vendor', legal: 'Northwind Certification Company Ltd', regNo: 'GB-08814527', website: 'northwind-cert.example', industry: 'Information Technology', category: 'Cloud Security', country: 'United Kingdom', address: '18 Finsbury Square, London EC2A 1AH', contactId: 'USR-10011', status: 'Active', registered: '2025-02-11' }),
  O({ id: 'ORG-2002', name: 'Meridian Health Academy', tone: 'bg-info-700 text-white', type: 'Vendor', legal: 'Meridian Health Academy Pte Ltd', regNo: 'SG-201922817K', website: 'meridian-health.example', industry: 'Healthcare', category: 'Nursing', country: 'Singapore', address: '9 Raffles Place, #22-01, Singapore 048619', contactId: 'USR-10014', status: 'Active', registered: '2025-04-03' }),
  O({ id: 'ORG-2003', name: 'Atlas Engineering Group', tone: 'bg-ink text-white', type: 'Vendor', legal: 'Atlas Engineering Group LLC', regNo: 'US-DE-6620193', website: 'atlas-eng.example', industry: 'Engineering', category: 'Structural Engineering', country: 'United States', address: '400 Market St, Philadelphia, PA 19106', contactId: 'USR-10018', status: 'Active', registered: '2025-06-21' }),
  O({ id: 'ORG-2004', name: 'Brightpath Learning', tone: 'bg-brand-dark text-white', type: 'Vendor', legal: 'Brightpath Learning Ltd', regNo: 'C-SAMPLE-48213', website: 'brightpath.example', industry: 'Healthcare', category: 'Nursing', country: 'Bangladesh', address: 'House 42, Road 11, Banani, Dhaka 1213', contactId: 'USR-10031', status: 'Pending', registered: '2026-12-18',
    verification: { status: 'In review', ref: 'VAP-SAMPLE-1042', docs: [{ name: 'business-registration.pdf', size: '240 KB', uploaded: '2026-12-18' }] } }),
  O({ id: 'ORG-2005', name: 'Ledgerline Finance Institute', tone: 'bg-warning-700 text-white', type: 'Vendor', legal: 'Ledgerline Finance Institute Inc.', regNo: 'CA-ON-2290471', website: 'ledgerline.example', industry: 'Finance & Accounting', category: 'Audit', country: 'Canada', address: '120 Adelaide St W, Toronto, ON M5H 1T1', contactId: 'USR-10022', status: 'Pending', registered: '2026-12-15',
    verification: { status: 'In review', ref: 'VAP-2026-0998', docs: [{ name: 'articles-of-incorporation.pdf', size: '518 KB', uploaded: '2026-12-15' }, { name: 'tax-registration.pdf', size: '146 KB', uploaded: '2026-12-15' }] } }),
  O({ id: 'ORG-2006', name: 'SkyBridge Aviation Training', tone: 'bg-info-700 text-white', type: 'Vendor', legal: 'SkyBridge Aviation Training FZ-LLC', regNo: 'AE-DXB-73311', website: 'skybridge.example', industry: 'Aviation', category: 'Aircraft Maintenance', country: 'United Arab Emirates', address: 'Building 6, Dubai Airport Freezone, Dubai', contactId: 'USR-10025', status: 'Pending', registered: '2026-12-09',
    verification: { status: 'In review', ref: 'VAP-2026-0971', docs: [{ name: 'trade-licence.pdf', size: '402 KB', uploaded: '2026-12-09' }] } }),
  O({ id: 'ORG-2007', name: 'Quantia Data School', tone: 'bg-error-700 text-white', type: 'Vendor', legal: 'Quantia Data School SAS', regNo: 'FR-852114903', website: 'quantia.example', industry: 'Information Technology', category: 'Data & Analytics', country: 'France', address: '27 Rue du Faubourg, 75010 Paris', contactId: 'USR-10027', status: 'Suspended', registered: '2025-09-14' }),
  O({ id: 'ORG-2008', name: 'Rapid Cert Answers', tone: 'bg-ink-3 text-white', type: 'Vendor', legal: 'Rapid Cert Answers Ltd', regNo: 'Unverified', website: 'rapid-answers.example', industry: 'Information Technology', category: 'Cybersecurity', country: 'United Kingdom', address: 'Not provided', contactId: 'USR-10033', status: 'Rejected', registered: '2026-11-02',
    verification: { status: 'Rejected', ref: 'VAP-2026-0912', docs: [{ name: 'company-details.pdf', size: '88 KB', uploaded: '2026-11-02' }] } }),
  O({ id: 'ORG-2009', name: 'Cornerstone PM Partners', tone: 'bg-success-700 text-white', type: 'Vendor', legal: 'Cornerstone PM Partners Pty Ltd', regNo: 'AU-ACN-618332190', website: 'cornerstone-pm.example', industry: 'Project Management', category: 'Agile Practice', country: 'Australia', address: '1 Collins St, Melbourne VIC 3000', contactId: 'USR-10029', status: 'Active', registered: '2025-11-28' }),
  O({ id: 'ORG-2010', name: 'Harbor Logistics Group', tone: 'bg-warning-700 text-white', type: 'Corporate', legal: 'Harbor Logistics Group BV', regNo: 'NL-KVK-71104229', website: 'harbor-logistics.example', industry: 'Business Management', category: 'Supply Chain', country: 'Netherlands', address: 'Wilhelminakade 91, 3072 AP Rotterdam', contactId: 'USR-10040', status: 'Active', registered: '2025-01-20' }),
  O({ id: 'ORG-2011', name: 'Kestrel Hospitals', tone: 'bg-error text-white', type: 'Corporate', legal: 'Kestrel Hospitals Trust', regNo: 'GB-RC000771', website: 'kestrel-hospitals.example', industry: 'Healthcare', category: 'Critical Care', country: 'United Kingdom', address: 'Kestrel Way, Leeds LS2 9JT', contactId: 'USR-10043', status: 'Active', registered: '2025-03-08' }),
  O({ id: 'ORG-2012', name: 'Lumen Analytics Ltd', tone: 'bg-brand-accent text-white', type: 'Corporate', legal: 'Lumen Analytics Limited', regNo: 'IE-638812', website: 'lumen-analytics.example', industry: 'Information Technology', category: 'Data & Analytics', country: 'Ireland', address: '2 Grand Canal Square, Dublin D02 A342', contactId: 'USR-10046', status: 'Active', registered: '2025-08-16' }),
  O({ id: 'ORG-2013', name: 'Sahel Construction Corp', tone: 'bg-warning-700 text-white', type: 'Corporate', legal: 'Sahel Construction Corporation SA', regNo: 'SN-DKR-2019-B-1182', website: 'sahel-construction.example', industry: 'Construction', category: 'Site Safety', country: 'Senegal', address: 'Route de Ngor, Dakar', contactId: 'USR-10049', status: 'Pending', registered: '2026-12-12', verification: { status: 'In review', docs: [{ name: 'registre-commerce.pdf', size: '290 KB', uploaded: '2026-12-12' }] } }),
  O({ id: 'ORG-2014', name: 'Orion Retail Holdings', tone: 'bg-info-700 text-white', type: 'Corporate', legal: 'Orion Retail Holdings S.A. de C.V.', regNo: 'MX-ORH-150822', website: 'orion-retail.example', industry: 'Business Management', category: 'Human Resources', country: 'Mexico', address: 'Av. Reforma 222, Ciudad de México', contactId: 'USR-10052', status: 'Suspended', registered: '2025-05-30' }),
];

/* ---------- users ---------- */
type Seed = [string, string, string, string, UserType, AccountStatus, boolean, string, string | null, string, Membership[]?, Partial<AdminUser>?];
const M = (orgId: string, role: string, status: MemberStatus, joined: string): Membership => ({ orgId, role, status, joined });
const SEEDS: Seed[] = [
  ['USR-10002', 'Farida', 'Rahman', 'Bangladesh', 'Platform Admin', 'Active', true, '2024-09-02', '2026-12-18T08:41', 'vcs.example', [], { mfa: true }],
  ['USR-10003', 'Tomás', 'Herrera', 'Spain', 'Platform Admin', 'Active', true, '2024-09-02', '2026-12-17T16:05', 'vcs.example', [], { mfa: true }],
  ['USR-10004', 'Amara', 'Okafor', 'Nigeria', 'Vendor Member', 'Active', true, '2025-03-14', '2026-12-18T07:12', 'example.com', [M('ORG-2001', 'Content manager', 'Active', '2025-03-14'), M('ORG-2010', 'Learner', 'Active', '2025-06-02'), M('ORG-2002', 'Question author', 'Pending approval', '2026-12-10'), M('ORG-2011', 'Learner', 'Suspended', '2025-04-19')], { mfa: true }],
  ['USR-10011', 'Oliver', 'Whitfield', 'United Kingdom', 'Vendor Member', 'Active', true, '2025-02-11', '2026-12-18T09:20', 'northwind-cert.example', [M('ORG-2001', 'Owner', 'Active', '2025-02-11')], { mfa: true }],
  ['USR-10012', 'Priya', 'Nair', 'India', 'Vendor Member', 'Active', true, '2025-02-19', '2026-12-16T11:02', 'northwind-cert.example', [M('ORG-2001', 'Question author', 'Active', '2025-02-19')]],
  ['USR-10013', 'Daniel', 'Mensah', 'Ghana', 'Vendor Member', 'Active', true, '2025-03-01', '2026-12-15T14:44', 'northwind-cert.example', [M('ORG-2001', 'Reviewer', 'Active', '2025-03-01'), M('ORG-2003', 'Reviewer', 'Active', '2025-07-02')]],
  ['USR-10014', 'Mei Ling', 'Tan', 'Singapore', 'Vendor Member', 'Active', true, '2025-04-03', '2026-12-18T06:30', 'meridian-health.example', [M('ORG-2002', 'Owner', 'Active', '2025-04-03')], { mfa: true }],
  ['USR-10015', 'Grace', 'Achieng', 'Kenya', 'Vendor Member', 'Active', true, '2025-04-22', '2026-12-11T10:15', 'meridian-health.example', [M('ORG-2002', 'Content manager', 'Active', '2025-04-22')]],
  ['USR-10016', 'Ravi', 'Chandran', 'Malaysia', 'Vendor Member', 'Inactive', true, '2025-05-09', '2026-06-02T09:00', 'meridian-health.example', [M('ORG-2002', 'Question author', 'Suspended', '2025-05-09')]],
  ['USR-10018', 'Hannah', 'Kowalski', 'United States', 'Vendor Member', 'Active', true, '2025-06-21', '2026-12-17T19:22', 'atlas-eng.example', [M('ORG-2003', 'Owner', 'Active', '2025-06-21')], { mfa: true }],
  ['USR-10019', 'Marcus', 'Bell', 'United States', 'Vendor Member', 'Active', true, '2025-07-08', '2026-12-14T15:50', 'atlas-eng.example', [M('ORG-2003', 'Question author', 'Active', '2025-07-08')]],
  ['USR-10022', 'Sophie', 'Tremblay', 'Canada', 'Vendor Member', 'Active', true, '2026-12-15', '2026-12-17T13:05', 'ledgerline.example', [M('ORG-2005', 'Owner (applicant)', 'Pending approval', '2026-12-15')]],
  ['USR-10025', 'Khalid', 'Al-Mansouri', 'United Arab Emirates', 'Vendor Member', 'Active', true, '2026-12-09', '2026-12-16T08:12', 'skybridge.example', [M('ORG-2006', 'Owner (applicant)', 'Pending approval', '2026-12-09')]],
  ['USR-10027', 'Camille', 'Laurent', 'France', 'Vendor Member', 'Suspended', true, '2025-09-14', '2026-11-20T17:40', 'quantia.example', [M('ORG-2007', 'Owner', 'Suspended', '2025-09-14')], { locked: true }],
  ['USR-10029', 'Liam', 'O’Connor', 'Australia', 'Vendor Member', 'Active', true, '2025-11-28', '2026-12-12T22:10', 'cornerstone-pm.example', [M('ORG-2009', 'Owner', 'Active', '2025-11-28')]],
  ['USR-10031', 'Nusrat', 'Jahan', 'Bangladesh', 'Vendor Member', 'Active', true, '2026-12-18', '2026-12-18T10:02', 'brightpath.example', [M('ORG-2004', 'Owner (applicant)', 'Pending approval', '2026-12-18')]],
  ['USR-10033', 'Jason', 'Pike', 'United Kingdom', 'Candidate', 'Suspended', false, '2026-11-02', '2026-11-04T12:00', 'rapid-answers.example', [], { locked: true }],
  ['USR-10040', 'Pieter', 'de Vries', 'Netherlands', 'Corporate Member', 'Active', true, '2025-01-20', '2026-12-17T08:55', 'harbor-logistics.example', [M('ORG-2010', 'Learning manager', 'Active', '2025-01-20')], { mfa: true }],
  ['USR-10041', 'Elif', 'Yılmaz', 'Türkiye', 'Corporate Member', 'Active', true, '2025-02-02', '2026-12-10T09:30', 'harbor-logistics.example', [M('ORG-2010', 'Learner', 'Active', '2025-02-02')]],
  ['USR-10043', 'Rebecca', 'Hughes', 'United Kingdom', 'Corporate Member', 'Active', true, '2025-03-08', '2026-12-18T07:58', 'kestrel-hospitals.example', [M('ORG-2011', 'Learning manager', 'Active', '2025-03-08')]],
  ['USR-10044', 'Samuel', 'Adeyemi', 'United Kingdom', 'Corporate Member', 'Active', false, '2026-12-14', null, 'kestrel-hospitals.example', [M('ORG-2011', 'Learner', 'Invited', '2026-12-14')]],
  ['USR-10046', 'Aoife', 'Brennan', 'Ireland', 'Corporate Member', 'Active', true, '2025-08-16', '2026-12-13T12:40', 'lumen-analytics.example', [M('ORG-2012', 'Learning manager', 'Active', '2025-08-16')]],
  ['USR-10049', 'Moussa', 'Diop', 'Senegal', 'Corporate Member', 'Pending', false, '2026-12-12', null, 'sahel-construction.example', [M('ORG-2013', 'Owner (applicant)', 'Pending approval', '2026-12-12')]],
  ['USR-10052', 'Lucía', 'Fernández', 'Mexico', 'Corporate Member', 'Active', true, '2025-05-30', '2026-10-01T10:10', 'orion-retail.example', [M('ORG-2014', 'Learning manager', 'Suspended', '2025-05-30')]],
  ['USR-10060', 'Arjun', 'Mehta', 'India', 'Candidate', 'Active', true, '2026-01-12', '2026-12-18T05:47', 'example.com'],
  ['USR-10061', 'Chloé', 'Dubois', 'France', 'Candidate', 'Active', true, '2026-02-03', '2026-12-17T21:16', 'example.com'],
  ['USR-10062', 'Kwame', 'Asante', 'Ghana', 'Candidate', 'Active', true, '2026-03-19', '2026-12-16T18:03', 'example.com'],
  ['USR-10063', 'Yuki', 'Sato', 'Japan', 'Candidate', 'Inactive', true, '2025-10-07', '2026-04-11T08:20', 'example.com'],
  ['USR-10064', 'Fatima', 'Zahra', 'Morocco', 'Candidate', 'Active', true, '2026-05-22', '2026-12-15T20:41', 'example.com'],
  ['USR-10065', 'Mateo', 'Rossi', 'Italy', 'Candidate', 'Pending', false, '2026-12-17', null, 'example.com'],
  ['USR-10066', 'Sara', 'Lindqvist', 'Sweden', 'Candidate', 'Active', true, '2026-07-30', '2026-12-09T09:09', 'example.com'],
  ['USR-10067', 'Omar', 'Haddad', 'Jordan', 'Candidate', 'Active', true, '2026-08-14', '2026-12-18T04:26', 'example.com'],
  ['USR-10068', 'Ana', 'Souza', 'Brazil', 'Candidate', 'Pending', false, '2026-12-16', null, 'example.com'],
  ['USR-10069', 'Tariq', 'Hossain', 'Bangladesh', 'Candidate', 'Active', true, '2026-09-02', '2026-12-14T16:30', 'example.com'],
  ['USR-10070', 'Isabella', 'Moreno', 'Spain', 'Candidate', 'Suspended', true, '2026-04-25', '2026-11-28T11:11', 'example.com', [], { locked: true }],
  ['USR-10071', 'Nikolai', 'Petrov', 'Bulgaria', 'Candidate', 'Active', true, '2026-10-10', '2026-12-17T07:07', 'example.com'],
  ['USR-10072', 'Zainab', 'Bello', 'Nigeria', 'Candidate', 'Pending', false, '2026-12-18', null, 'example.com'],
  ['USR-10073', 'Ethan', 'Clarke', 'New Zealand', 'Candidate', 'Active', true, '2026-11-03', '2026-12-18T09:55', 'example.com'],
  ['USR-10074', 'Leila', 'Karimi', 'Canada', 'Candidate', 'Inactive', false, '2025-12-01', '2026-01-04T15:00', 'example.com'],
  ['USR-10075', 'Hiroshi', 'Tanaka', 'Japan', 'Candidate', 'Active', true, '2026-11-21', '2026-12-16T03:33', 'example.com'],
];
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f’' ]/g, '').toLowerCase();
export const USERS0: AdminUser[] = SEEDS.map(([id, first, last, country, type, status, verified, registered, lastLogin, domain, memberships = [], extra = {}], i) => ({
  id, first, last, country, type, status, verified, registered, lastLogin,
  email: `${slug(first)}.${slug(last)}@${domain}`,
  phone: `+${[44, 1, 880, 33, 65, 234, 91][i % 7]} ${String(7000 + i * 137).slice(0, 4)} ${String(100000 + i * 7919).slice(-6)}`,
  mfa: false, locked: false, memberships, ...extra,
}));

/* ---------- activity ---------- */
export const ACTIVITY0: Activity[] = [
  { id: 'a1', at: '2026-12-18T10:02', actor: 'Nusrat Jahan', text: 'submitted a vendor application for Brightpath Learning', kind: 'org', status: 'Pending', target: { kind: 'org', id: 'ORG-2004' } },
  { id: 'a2', at: '2026-12-18T09:48', actor: 'Zainab Bello', text: 'registered as a new candidate', kind: 'user', status: 'Pending', target: { kind: 'user', id: 'USR-10072' } },
  { id: 'a3', at: '2026-12-18T08:41', actor: 'Farida Rahman', text: 'signed in to Platform Administration', kind: 'security' },
  { id: 'a4', at: '2026-12-17T16:20', actor: 'Tomás Herrera', text: 'approved Cornerstone PM Partners profile update', kind: 'org', status: 'Active', target: { kind: 'org', id: 'ORG-2009' } },
  { id: 'a5', at: '2026-12-17T11:05', actor: 'Mateo Rossi', text: 'registered as a new candidate', kind: 'user', status: 'Pending', target: { kind: 'user', id: 'USR-10065' } },
  { id: 'a6', at: '2026-12-16T15:31', actor: 'Tomás Herrera', text: 'suspended the account of Isabella Moreno', kind: 'admin', status: 'Suspended', target: { kind: 'user', id: 'USR-10070' } },
  { id: 'a7', at: '2026-12-15T13:02', actor: 'Sophie Tremblay', text: 'submitted a vendor application for Ledgerline Finance Institute', kind: 'org', status: 'Pending', target: { kind: 'org', id: 'ORG-2005' } },
  { id: 'a8', at: '2026-12-14T10:10', actor: 'Rebecca Hughes', text: 'invited Samuel Adeyemi to Kestrel Hospitals', kind: 'org', target: { kind: 'org', id: 'ORG-2011' } },
  { id: 'a9', at: '2026-12-12T09:00', actor: 'Moussa Diop', text: 'registered a new corporate organization, Sahel Construction Corp', kind: 'org', status: 'Pending', target: { kind: 'org', id: 'ORG-2013' } },
  { id: 'a10', at: '2026-12-11T14:22', actor: 'Mei Ling Tan', text: 'updated the Meridian Health Academy profile', kind: 'org', target: { kind: 'org', id: 'ORG-2002' } },
];

export const USER_NOTES: Record<string, Note[]> = {
  'USR-10004': [{ id: 'n1', author: 'Tomás Herrera', at: '2026-04-19T10:30', text: 'Kestrel Hospitals paused this membership after the learner contract ended. Global account unaffected.' }],
  'USR-10070': [{ id: 'n2', author: 'Tomás Herrera', at: '2026-12-16T15:31', text: 'Suspended after three chargeback disputes on 28 Nov. Finance team reviewing. Do not reactivate before finance sign-off.' }, { id: 'n3', author: 'Farida Rahman', at: '2026-12-17T09:12', text: 'Candidate emailed support asking for status. Replied with standard suspension notice.' }],
  'USR-10033': [{ id: 'n4', author: 'Farida Rahman', at: '2026-11-04T12:10', text: 'Account linked to rejected application VAP-2026-0912 (leaked exam content). Suspended pending trust & safety review.' }],
};
export const ORG_NOTES: Record<string, Note[]> = {
  'ORG-2004': [{ id: 'on1', author: 'Farida Rahman', at: '2026-12-18T10:20', text: 'Registration certificate received. Cross-check registration number with RJSC registry before approval.' }],
  'ORG-2007': [{ id: 'on2', author: 'Tomás Herrera', at: '2026-11-20T17:45', text: 'Suspended: copyright complaint from a certification body regarding 2 published exams. Awaiting vendor response.' }],
  'ORG-2008': [{ id: 'on3', author: 'Farida Rahman', at: '2026-11-04T12:05', text: 'Rejected: sample content matched leaked live exam items. Content policy §3.2.' }],
};

/* ---------- dashboard series (demonstration) ---------- */
export const REG_SERIES = {
  daily: { labels: ['12 Dec', '13 Dec', '14 Dec', '15 Dec', '16 Dec', '17 Dec', '18 Dec'], reg: [38, 31, 27, 44, 52, 47, 41], active: [1260, 1185, 1102, 1311, 1356, 1340, 1298] },
  weekly: { labels: ['W43', 'W44', 'W45', 'W46', 'W47', 'W48', 'W49', 'W50', 'W51'], reg: [212, 236, 228, 251, 274, 268, 293, 301, 280], active: [3920, 4010, 4105, 4180, 4290, 4355, 4470, 4520, 4610] },
  monthly: { labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], reg: [842, 917, 1003, 1088, 1162, 905], active: [5210, 5480, 5795, 6020, 6310, 6402] },
};
export const ORG_GROWTH = { labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], vendor: [41, 44, 48, 51, 55, 58], corporate: [22, 24, 27, 29, 31, 34], approved: [5, 4, 6, 5, 7, 4], pending: [3, 5, 4, 6, 5, 9] };
export const PLATFORM = { users: 12840, active: 6402, pendingVerif: 318, orgs: 92, activeVendors: 46, pendingVendors: 9, corporate: 34, suspended: 57,
  prev: { users: 11920, active: 6010, pendingVerif: 342, orgs: 85, activeVendors: 43, pendingVendors: 6, corporate: 31, suspended: 49 } };
export const USER_DIST = [{ k: 'Candidates', v: 11204 }, { k: 'Vendor members', v: 1086 }, { k: 'Corporate members', v: 538 }, { k: 'Platform admins', v: 12 }];
export const ORG_STATUS_DIST = [{ k: 'Active', v: 71 }, { k: 'Pending', v: 12 }, { k: 'Suspended', v: 5 }, { k: 'Rejected', v: 4 }];

export const ROLES: Record<OrgType, string[]> = { Vendor: ['Owner', 'Content manager', 'Question author', 'Reviewer'], Corporate: ['Learning manager', 'Learner'] };
export const COUNTRIES = ['Australia', 'Bangladesh', 'Brazil', 'Canada', 'France', 'Ghana', 'India', 'Ireland', 'Netherlands', 'Nigeria', 'Senegal', 'Singapore', 'United Arab Emirates', 'United Kingdom', 'United States'];
export const INDUSTRIES: Record<string, string[]> = {
  'Information Technology': ['Cloud Security', 'Cybersecurity', 'Data & Analytics', 'Networking'],
  Healthcare: ['Nursing', 'Critical Care', 'Pharmacy'],
  Engineering: ['Structural Engineering', 'Electrical Engineering'],
  'Finance & Accounting': ['Accounting', 'Audit', 'Risk & Compliance'],
  'Project Management': ['Agile Practice', 'Predictive Delivery'],
  'Business Management': ['Human Resources', 'Supply Chain'],
  Construction: ['Site Safety', 'Estimating & Cost'],
  Aviation: ['Aircraft Maintenance', 'Flight Operations'],
};
