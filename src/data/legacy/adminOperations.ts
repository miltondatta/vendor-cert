/* VCS · Milestone 5 · Platform Admin – Operations — illustrative demonstration data only.
   Builds on the Milestone 4 records (organizations, users) and the Milestone 2 marketplace taxonomy, so every
   application, taxonomy item and moderation case links to something the earlier screens already show. */
import type { IconName } from '@/components/icons';
import { ORGS0, USERS0, type AdminUser, type Org } from '@/data/legacy/admin';
import { PRODUCTS, TAXONOMY, certOf, type TaxNode } from '@/data/legacy/marketplace';

/* ================= people ================= */
export const REVIEWERS = ['Farida Rahman', 'Tomás Herrera', 'Aisha Karim', 'Jonas Weber', 'Mina Park'];
const staff = (id: string, first: string, last: string, country: string, registered: string): AdminUser => ({ id, first, last, country, email: `${first.toLowerCase()}.${last.toLowerCase()}@vcs.example`, phone: '+44 20 7946 0' + id.slice(-3), type: 'Platform Admin', status: 'Active', verified: true, registered, lastLogin: '2026-12-18T08:15', mfa: true, locked: false, memberships: [] });
const applicant = (id: string, first: string, last: string, country: string, domain: string, orgId: string, joined: string, status: 'Pending approval' | 'Active' = 'Pending approval'): AdminUser => ({
  id, first, last, country, email: `${first.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.${last.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}@${domain}`, phone: '+1 555 01' + id.slice(-2), type: 'Vendor Member', status: 'Active', verified: true,
  registered: joined, lastLogin: '2026-12-17T10:00', mfa: false, locked: false, memberships: [{ orgId, role: status === 'Active' ? 'Owner' : 'Owner (applicant)', status, joined }],
});
const EXTRA_USERS: AdminUser[] = [
  staff('USR-10005', 'Aisha', 'Karim', 'Pakistan', '2025-01-08'), staff('USR-10006', 'Jonas', 'Weber', 'Germany', '2025-03-17'), staff('USR-10007', 'Mina', 'Park', 'South Korea', '2025-10-02'),
  applicant('USR-10080', 'Anil', 'Kapoor', 'India', 'nimbus-cloud.example', 'ORG-2015', '2026-12-02'),
  applicant('USR-10081', 'Maricel', 'Santos', 'Philippines', 'carebridge.example', 'ORG-2016', '2026-11-24'),
  applicant('USR-10082', 'Thabo', 'Nkosi', 'South Africa', 'ironclad-safety.example', 'ORG-2017', '2026-12-16'),
  applicant('USR-10083', 'Lena', 'Fischer', 'Germany', 'vertex-data.example', 'ORG-2018', '2026-12-17'),
  applicant('USR-10084', 'Diego', 'Ramírez', 'Mexico', 'forge-skills.example', 'ORG-2019', '2026-11-30'),
  applicant('USR-10085', 'Marta', 'Kowalczyk', 'Poland', 'sentinel-cyber.example', 'ORG-2020', '2026-12-05'),
  applicant('USR-10086', 'Wanjiru', 'Kamau', 'Kenya', 'edupath.example', 'ORG-2021', '2026-11-20', 'Active'),
  applicant('USR-10087', 'Chidi', 'Eze', 'Nigeria', 'summit-finance.example', 'ORG-2022', '2026-12-14'),
];
export const USERS_M5: AdminUser[] = [...USERS0, ...EXTRA_USERS];

/* ================= organizations (M4 set + new vendor applicants) ================= */
const org = (o: Omit<Org, 'initials'>): Org => ({ initials: o.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase(), ...o });
const vdoc = (name: string, uploaded: string, size = '284 KB') => ({ name, size, uploaded });
const EXTRA_ORGS: Org[] = [
  org({ id: 'ORG-2015', name: 'Nimbus Cloud Academy', tone: 'bg-info-700 text-white', type: 'Vendor', legal: 'Nimbus Cloud Academy Pvt Ltd', regNo: 'IN-U80904KA2021PTC1', website: 'nimbus-cloud.example', industry: 'Information Technology', category: 'Cloud Computing', country: 'India', address: '12 MG Road, Bengaluru 560001', contactId: 'USR-10080', status: 'Pending', registered: '2026-12-02', verification: { status: 'In review', ref: 'VAP-2026-1031', docs: [vdoc('certificate-of-incorporation.pdf', '2026-12-02'), vdoc('gst-registration.pdf', '2026-12-02')] } }),
  org({ id: 'ORG-2016', name: 'CareBridge Nursing Institute', tone: 'bg-error text-white', type: 'Vendor', legal: 'CareBridge Nursing Institute Inc.', regNo: 'PH-SEC-CS202118842', website: 'carebridge.example', industry: 'Healthcare', category: 'Nursing', country: 'Philippines', address: '6750 Ayala Ave, Makati City 1226', contactId: 'USR-10081', status: 'Pending', registered: '2026-11-24', verification: { status: 'In review', ref: 'VAP-2026-0954', docs: [vdoc('sec-registration.pdf', '2026-11-24')] } }),
  org({ id: 'ORG-2017', name: 'Ironclad Safety Training', tone: 'bg-warning-700 text-white', type: 'Vendor', legal: 'Ironclad Safety Training (Pty) Ltd', regNo: 'ZA-2019/284771/07', website: 'ironclad-safety.example', industry: 'Construction', category: 'Site Safety', country: 'South Africa', address: '44 Loop St, Cape Town 8001', contactId: 'USR-10082', status: 'Pending', registered: '2026-12-16', verification: { status: 'In review', ref: 'VAP-2026-1047', docs: [vdoc('cipc-registration.pdf', '2026-12-16')] } }),
  org({ id: 'ORG-2018', name: 'Vertex Data Labs', tone: 'bg-brand-dark text-white', type: 'Vendor', legal: 'Vertex Data Labs GmbH', regNo: 'DE-HRB-221874', website: 'vertex-data.example', industry: 'Information Technology', category: 'Data & Analytics', country: 'Germany', address: 'Torstraße 109, 10119 Berlin', contactId: 'USR-10083', status: 'Pending', registered: '2026-12-17', verification: { status: 'In review', ref: 'VAP-2026-1049', docs: [vdoc('handelsregister-auszug.pdf', '2026-12-17')] } }),
  org({ id: 'ORG-2019', name: 'Forge Manufacturing Skills', tone: 'bg-ink text-white', type: 'Vendor', legal: 'Forge Manufacturing Skills S.A. de C.V.', regNo: 'MX-FMS-190622', website: 'forge-skills.example', industry: 'Manufacturing', category: 'Quality Management', country: 'Mexico', address: 'Av. Constitución 2050, Monterrey', contactId: 'USR-10084', status: 'Pending', registered: '2026-11-30', verification: { status: 'In review', ref: 'VAP-2026-0963', docs: [vdoc('acta-constitutiva.pdf', '2026-11-30')] } }),
  org({ id: 'ORG-2020', name: 'Sentinel Cyber Academy', tone: 'bg-ink-3 text-white', type: 'Vendor', legal: 'Sentinel Cyber Academy sp. z o.o.', regNo: 'PL-KRS-0000912284', website: 'sentinel-cyber.example', industry: 'Cybersecurity', category: 'Security Operations', country: 'Poland', address: 'ul. Prosta 20, 00-850 Warszawa', contactId: 'USR-10085', status: 'Rejected', registered: '2026-12-05', verification: { status: 'Rejected', ref: 'VAP-2026-0989', docs: [vdoc('krs-extract.pdf', '2026-12-05')] } }),
  org({ id: 'ORG-2021', name: 'EduPath Teacher Prep', tone: 'bg-success-700 text-white', type: 'Vendor', legal: 'EduPath Teacher Preparation Ltd', regNo: 'KE-PVT-2020-AB12CD', website: 'edupath.example', industry: 'Education', category: 'Teaching Practice', country: 'Kenya', address: 'Riverside Drive 14, Nairobi', contactId: 'USR-10086', status: 'Active', registered: '2026-11-20', verification: { status: 'Verified', ref: 'VAP-2026-0941', docs: [vdoc('certificate-of-incorporation.pdf', '2026-11-20')] } }),
  org({ id: 'ORG-2022', name: 'Summit Finance Academy', tone: 'bg-warning-700 text-white', type: 'Vendor', legal: 'Summit Finance Academy Ltd', regNo: 'NG-RC-1784420', website: 'summit-finance.example', industry: 'Finance & Accounting', category: 'Financial Analysis', country: 'Nigeria', address: '7 Adeola Odeku St, Victoria Island, Lagos', contactId: 'USR-10087', status: 'Pending', registered: '2026-12-14', verification: { status: 'In review', ref: 'VAP-2026-1038', docs: [vdoc('cac-certificate.pdf', '2026-12-14')] } }),
];
export const ORGS_M5: Org[] = [...ORGS0, ...EXTRA_ORGS];

/* ================= Module A — vendor applications ================= */
export type AppStatus = 'Pending review' | 'Under review' | 'More information required' | 'Approved' | 'Rejected';
export type Priority = 'Normal' | 'High' | 'Urgent';
export type DocStatus = 'Verified' | 'Pending check' | 'Missing' | 'Needs replacement';
export type AppDoc = { id: string; name: string; category: string; uploaded: string | null; status: DocStatus; pages: number; size?: string };
export type CheckKey = 'identity' | 'registration' | 'contact' | 'website' | 'documents' | 'industry' | 'profile';
export const CHECKLIST: { k: CheckKey; label: string; hint: string }[] = [
  { k: 'identity', label: 'Business identity verified', hint: 'Legal name matches the registration certificate' },
  { k: 'registration', label: 'Registration information reviewed', hint: 'Number checked against the public registry' },
  { k: 'contact', label: 'Contact information checked', hint: 'Applicant email verified; phone reachable' },
  { k: 'website', label: 'Website reviewed', hint: 'Domain matches the business; no misleading claims' },
  { k: 'documents', label: 'Business documents reviewed', hint: 'All required documents present and legible' },
  { k: 'industry', label: 'Industry / category selection reviewed', hint: 'Matches the services described' },
  { k: 'profile', label: 'Vendor profile reviewed', hint: 'Description and proposed products follow content policy' },
];
export type AppEvent = { id: string; at: string; actor: string; kind: 'submitted' | 'assigned' | 'documents' | 'info-request' | 'vendor-response' | 'status' | 'decision' | 'note'; text: string; detail?: string };
export type AppNote = { id: string; at: string; author: string; text: string };
export type Application = {
  id: string; orgId: string; industry: string; category: string; country: string; applicantId: string; submitted: string;
  reviewer: string | null; status: AppStatus; priority: Priority; deadline: string | null; decided?: string;
  description: string; operating: string[]; services: string[]; experience: string; targets: string[]; proposed: string[];
  docs: AppDoc[]; checklist: Record<CheckKey, boolean>; notes: AppNote[]; history: AppEvent[]; infoRequest?: { items: string[]; due: string; message: string };
};
const ALL_DONE: Record<CheckKey, boolean> = { identity: true, registration: true, contact: true, website: true, documents: true, industry: true, profile: true };
const NONE: Record<CheckKey, boolean> = { identity: false, registration: false, contact: false, website: false, documents: false, industry: false, profile: false };
const part = (...k: CheckKey[]) => ({ ...NONE, ...Object.fromEntries(k.map((x) => [x, true])) }) as Record<CheckKey, boolean>;
const DOC_SET = (d: string, o: Partial<Record<'reg' | 'tax' | 'auth' | 'cred', DocStatus | null>> = {}): AppDoc[] => [
  { id: 'reg', name: 'Business registration certificate', category: 'Legal registration', uploaded: d, status: o.reg ?? 'Pending check', pages: 2, size: '284 KB' },
  { id: 'tax', name: 'Tax identification document', category: 'Tax / business ID', uploaded: o.tax === 'Missing' ? null : d, status: o.tax ?? 'Pending check', pages: 1, size: '142 KB' },
  { id: 'auth', name: 'Authorization letter', category: 'Signatory authority', uploaded: o.auth === 'Missing' ? null : d, status: o.auth ?? 'Pending check', pages: 1, size: '96 KB' },
  { id: 'cred', name: 'Supporting credentials', category: 'Subject-matter credentials', uploaded: o.cred === 'Missing' ? null : d, status: o.cred ?? 'Pending check', pages: 4, size: '1.2 MB' },
];
const ev = (id: string, at: string, actor: string, kind: AppEvent['kind'], text: string, detail?: string): AppEvent => ({ id, at, actor, kind, text, detail });
type Seed = Pick<Application, 'id' | 'orgId' | 'submitted' | 'reviewer' | 'status' | 'priority' | 'deadline'> & Partial<Application>;
const mk = (s: Seed): Application => {
  const o = ORGS_M5.find((x) => x.id === s.orgId)!;
  const who = USERS_M5.find((u) => u.id === o.contactId);
  const name = who ? `${who.first} ${who.last}` : 'Applicant';
  const t = s.submitted;
  const decided = s.decided;
  const base: AppEvent[] = [ev(`${s.id}-1`, `${t}T10:02`, name, 'submitted', `submitted the vendor application for ${o.name}`, '5-step organization wizard · 4 documents · declarations accepted')];
  if (s.reviewer) base.push(ev(`${s.id}-2`, `${t}T15:40`, 'Farida Rahman', 'assigned', `assigned ${s.reviewer} as reviewer`, `Priority ${s.priority}${s.deadline ? ` · due ${s.deadline}` : ''}`));
  if (s.status !== 'Pending review' && s.reviewer) base.push(ev(`${s.id}-3`, `${t}T16:05`, s.reviewer, 'status', 'started the review', 'Status changed: Pending review → Under review'));
  if (s.status === 'Approved') base.push(ev(`${s.id}-4`, `${decided}T11:20`, s.reviewer!, 'documents', 'marked all documents as verified'), ev(`${s.id}-5`, `${decided}T11:32`, s.reviewer!, 'decision', 'approved the application', 'Organization moved to Active · vendor workspace enabled'));
  if (s.status === 'Rejected') base.push(ev(`${s.id}-5`, `${decided}T14:10`, s.reviewer!, 'decision', 'rejected the application', s.history?.[0]?.detail ?? 'Reason shared with the applicant'));
  return {
    industry: o.industry, category: o.category, country: o.country, applicantId: o.contactId,
    description: `${o.name} prepares professionals for ${o.category.toLowerCase()} examinations through practice tests written by working practitioners.`,
    operating: [o.country], services: ['Mock examinations', 'Practice question sets'], experience: '4 years preparing candidates; 2,100 learners trained', targets: [o.industry], proposed: [`${o.category} – Mock Examination`],
    docs: DOC_SET(t), checklist: s.status === 'Approved' ? ALL_DONE : NONE, notes: [],
    ...s, history: [...base, ...(s.history ?? []).filter((h) => h.kind !== 'decision')].sort((a, b) => (a.at < b.at ? 1 : -1)),
  };
};
export const APPS0: Application[] = [
  mk({ id: 'VAP-SAMPLE-1042', orgId: 'ORG-2004', submitted: '2026-12-18', reviewer: null, status: 'Pending review', priority: 'Normal', deadline: '2026-12-23',
    description: 'Brightpath Learning is a Dhaka-based training provider preparing nurses and allied health professionals for licensing and specialty examinations. Content is written and reviewed by registered nurses.',
    operating: ['Bangladesh', 'India', 'Nepal'], services: ['Mock examinations', 'Readiness assessments', 'Bengali-language practice sets'], experience: '6 years · 3,400 learners · 12 clinical educators', targets: ['Healthcare'], proposed: ['Critical Care Nursing – Readiness Assessment (Bengali)', 'Community Nursing – Practice Question Set'],
    docs: DOC_SET('2026-12-18', { auth: 'Missing' }), notes: [{ id: 'bn1', at: '2026-12-18T10:20', author: 'Farida Rahman', text: 'Registration certificate received. Cross-check registration number with RJSC registry before approval.' }] }),
  mk({ id: 'VAP-2026-0998', orgId: 'ORG-2005', submitted: '2026-12-15', reviewer: 'Tomás Herrera', status: 'Under review', priority: 'High', deadline: '2026-12-22', checklist: part('identity', 'registration', 'contact', 'website'),
    description: 'Ledgerline prepares accountants and auditors for professional audit and assurance examinations across Canada and the US.', operating: ['Canada', 'United States'], services: ['Mock examinations', 'Practice bundles'], experience: '9 years · 11,000 learners', targets: ['Finance & Accounting'], proposed: ['Internal Audit Practitioner – Mock Examination', 'Audit & Assurance – 3 Practice Exams Bundle'],
    docs: DOC_SET('2026-12-15', { reg: 'Verified', tax: 'Verified' }), notes: [{ id: 'ln1', at: '2026-12-16T09:40', author: 'Tomás Herrera', text: 'Ontario registry lookup matches. Waiting on authorization letter review — signatory is a director, looks fine.' }] }),
  mk({ id: 'VAP-2026-0971', orgId: 'ORG-2006', submitted: '2026-12-09', reviewer: 'Aisha Karim', status: 'Under review', priority: 'Normal', deadline: '2026-12-19', checklist: part('identity', 'registration', 'contact', 'website', 'documents', 'industry', 'profile'),
    description: 'SkyBridge runs knowledge-test preparation for aircraft maintenance technicians in the Gulf region.', operating: ['United Arab Emirates', 'Saudi Arabia', 'Qatar'], services: ['Mock examinations', 'Arabic/English question sets'], experience: '5 years · 1,800 technicians', targets: ['Aviation'], proposed: ['Aircraft Maintenance – Airframe Module Mock Exam'],
    docs: DOC_SET('2026-12-09', { reg: 'Verified', tax: 'Verified', auth: 'Verified', cred: 'Verified' }) }),
  mk({ id: 'VAP-2026-1031', orgId: 'ORG-2015', submitted: '2026-12-02', reviewer: 'Farida Rahman', status: 'Under review', priority: 'Normal', deadline: '2026-12-20', checklist: part('identity', 'contact'),
    operating: ['India', 'Singapore', 'United Arab Emirates'], services: ['Mock examinations', 'Hands-on lab question sets'], experience: '3 years · 5,200 learners', targets: ['Information Technology'], proposed: ['Cloud Architecture – Full Simulation', 'Cloud DevOps – Practice Bundle'],
    docs: DOC_SET('2026-12-02', { reg: 'Verified', tax: 'Verified' }) }),
  mk({ id: 'VAP-2026-0954', orgId: 'ORG-2016', submitted: '2026-11-24', reviewer: 'Jonas Weber', status: 'More information required', priority: 'High', deadline: '2026-12-23', checklist: part('identity', 'registration', 'contact', 'website'),
    docs: DOC_SET('2026-11-24', { reg: 'Verified', tax: 'Needs replacement', auth: 'Missing' }),
    infoRequest: { items: ['Signed authorization letter', 'Legible tax identification document'], due: '2026-12-23', message: 'Please upload a signed authorization letter for the applicant and a clearer copy of your tax identification document.' },
    history: [ev('c-ir', '2026-11-28T12:30', 'Jonas Weber', 'info-request', 'requested more information', 'Authorization letter missing · tax ID unreadable · response due 23 Dec 2026'), ev('c-vr', '2026-12-04T08:10', 'Maricel Santos', 'vendor-response', 'replied to the information request', '“We are getting the letter signed by our board chair and will upload it next week.”')] }),
  mk({ id: 'VAP-2026-1047', orgId: 'ORG-2017', submitted: '2026-12-16', reviewer: null, status: 'Pending review', priority: 'Normal', deadline: '2026-12-21' }),
  mk({ id: 'VAP-2026-1049', orgId: 'ORG-2018', submitted: '2026-12-17', reviewer: null, status: 'Pending review', priority: 'Urgent', deadline: '2026-12-19',
    notes: [{ id: 'vn1', at: '2026-12-17T16:02', author: 'Tomás Herrera', text: 'Applicant asked for an expedited review ahead of a partner launch. Marked urgent; standard checks still apply.' }] }),
  mk({ id: 'VAP-2026-0963', orgId: 'ORG-2019', submitted: '2026-11-30', reviewer: 'Aisha Karim', status: 'More information required', priority: 'Normal', deadline: '2026-12-19', checklist: part('identity', 'contact'),
    docs: DOC_SET('2026-11-30', { reg: 'Verified', cred: 'Missing' }),
    infoRequest: { items: ['Supporting credentials for subject-matter experts'], due: '2026-12-19', message: 'Please provide CVs or credentials for the people writing your quality management content.' },
    history: [ev('f-ir', '2026-12-03T10:00', 'Aisha Karim', 'info-request', 'requested more information', 'Supporting credentials missing · response due 19 Dec 2026')] }),
  mk({ id: 'VAP-2026-0989', orgId: 'ORG-2020', submitted: '2026-12-05', reviewer: 'Jonas Weber', status: 'Rejected', priority: 'Normal', deadline: null, decided: '2026-12-12', checklist: part('identity', 'registration', 'contact', 'website', 'documents'),
    history: [ev('s-d', '2026-12-12T14:10', 'Jonas Weber', 'decision', 'rejected', 'Website and sample content claim an official partnership with a certification body that could not be confirmed.')] }),
  mk({ id: 'VAP-2026-0941', orgId: 'ORG-2021', submitted: '2026-11-20', reviewer: 'Farida Rahman', status: 'Approved', priority: 'Normal', deadline: null, decided: '2026-12-11', docs: DOC_SET('2026-11-20', { reg: 'Verified', tax: 'Verified', auth: 'Verified', cred: 'Verified' }) }),
  mk({ id: 'VAP-2026-0912', orgId: 'ORG-2008', submitted: '2026-11-02', reviewer: 'Farida Rahman', status: 'Rejected', priority: 'High', deadline: null, decided: '2026-11-04', checklist: part('identity', 'contact', 'documents'),
    docs: DOC_SET('2026-11-02', { reg: 'Needs replacement', tax: 'Missing', auth: 'Missing', cred: 'Missing' }),
    history: [ev('r-d', '2026-11-04T14:10', 'Farida Rahman', 'decision', 'rejected', 'Sample content matched leaked live exam items (content policy §3.2).')] }),
  mk({ id: 'VAP-2026-1038', orgId: 'ORG-2022', submitted: '2026-12-14', reviewer: 'Mina Park', status: 'Pending review', priority: 'Normal', deadline: '2026-12-21' }),
  ...(['ORG-2001', 'ORG-2002', 'ORG-2003', 'ORG-2007', 'ORG-2009'] as const).map((id) => { const o = ORGS_M5.find((x) => x.id === id)!; return mk({ id: `VAP-${id.slice(4)}`, orgId: id, submitted: o.registered, reviewer: 'Tomás Herrera', status: 'Approved', priority: 'Normal', deadline: null, decided: o.registered, docs: DOC_SET(o.registered, { reg: 'Verified', tax: 'Verified', auth: 'Verified', cred: 'Verified' }) }); }),
];
export const VERIFY_SERIES = {
  labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  received: [9, 11, 10, 14, 16, 19], approved: [5, 4, 6, 5, 7, 4], rejected: [1, 2, 1, 3, 2, 2],
  reviewDays: [6.8, 6.1, 5.9, 5.2, 4.8, 4.4],
};
export const REVIEW_TARGET_DAYS = 5;

/* ================= Module B — taxonomy (flat, extensible; seeded from the M2 marketplace tree) ================= */
export type TaxKind = 'industry' | 'category' | 'subcategory' | 'domain';
export const KIND_LABEL: Record<TaxKind, string> = { industry: 'Industry', category: 'Category', subcategory: 'Subcategory', domain: 'Certification domain' };
export const KIND_PLURAL: Record<TaxKind, string> = { industry: 'Industries', category: 'Categories', subcategory: 'Subcategories', domain: 'Certification domains' };
export type TaxStatus = 'Active' | 'Inactive';
export type TaxItem = { id: string; kind: TaxKind; parentId: string | null; name: string; code: string; desc: string; icon?: IconName; order: number; status: TaxStatus; updated: string; updatedBy: string; vendors: number; products: number };
const KINDS: TaxKind[] = ['industry', 'category', 'subcategory', 'domain'];
const IND_CODE: Record<string, string> = { it: 'IT', health: 'HLT', eng: 'ENG', fin: 'FIN', pm: 'PM', edu: 'EDU', biz: 'BIZ', con: 'CON', avi: 'AVI', other: 'OTH' };
const abbr = (s: string) => s.replace(/&/g, ' ').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 4) || 'X';
const usage = (n: TaxNode) => { const ids = (function d(x: TaxNode): string[] { return [x.id, ...(x.children ?? []).flatMap(d)]; })(n); return PRODUCTS.filter((p) => ids.includes(certOf(p.certId).categoryId)).length; };
const seedTax = (): TaxItem[] => {
  const out: TaxItem[] = [];
  const walk = (nodes: TaxNode[], depth: number, parent: TaxItem | null) => nodes.forEach((n, i) => {
    const kind = KINDS[Math.min(depth, 3)];
    const code = depth === 0 ? IND_CODE[n.id] ?? abbr(n.name) : `${parent!.code}-${abbr(n.name)}`;
    const products = usage(n);
    const it: TaxItem = { id: n.id, kind, parentId: parent?.id ?? null, name: n.name, code, desc: n.desc, icon: n.icon, order: i + 1, status: 'Active', updated: '2026-09-14', updatedBy: 'Tomás Herrera', products, vendors: products ? Math.max(1, Math.ceil(products / 2)) + (depth === 0 ? 3 : 0) : depth === 0 ? 2 : 0 };
    out.push(it); if (n.children) walk(n.children, depth + 1, it);
  });
  walk(TAXONOMY, 0, null);
  return out;
};
const add = (id: string, kind: TaxKind, parentId: string | null, name: string, code: string, desc: string, order: number, extra: Partial<TaxItem> = {}): TaxItem =>
  ({ id, kind, parentId, name, code, desc, order, status: 'Active', updated: '2026-12-10', updatedBy: 'Farida Rahman', vendors: 0, products: 0, ...extra });
export const TAX0: TaxItem[] = [
  ...seedTax().map((t) => (t.id === 'it-cloud-sec' ? { ...t, kind: 'subcategory' as const } : t)),
  // IT additions
  add('it-soft', 'category', 'it', 'Software Development', 'IT-SD', 'Application development, testing and secure coding.', 5, { vendors: 2 }),
  add('it-db', 'category', 'it', 'Database Administration', 'IT-DBA', 'Database operations, performance and backup.', 6),
  add('it-ai', 'category', 'it', 'Artificial Intelligence', 'IT-AI', 'Machine learning engineering and responsible AI.', 7, { vendors: 1 }),
  add('it-main', 'category', 'it', 'Mainframe Systems', 'IT-MF', 'Legacy mainframe operations. Retired from new listings.', 8, { status: 'Inactive', updated: '2026-10-02', updatedBy: 'Tomás Herrera', products: 1, vendors: 1 }),
  add('it-cloud-admin', 'subcategory', 'it-cloud', 'Cloud Administration', 'IT-CC-CA', 'Operating and monitoring cloud workloads.', 3),
  add('it-cloud-devops', 'subcategory', 'it-cloud', 'Cloud DevOps', 'IT-CC-CD', 'Pipelines, infrastructure as code and release automation.', 4, { vendors: 1 }),
  add('it-cloud-infra', 'subcategory', 'it-cloud', 'Cloud Infrastructure', 'IT-CC-CI', 'Compute, storage and network foundations.', 5),
  add('d-iam', 'domain', 'it-cloud-sec', 'Identity & Access Management', 'IT-CC-CS-IAM', 'Authentication, authorization and least privilege.', 1, { products: 2, vendors: 1 }),
  add('d-dp', 'domain', 'it-cloud-sec', 'Data Protection', 'IT-CC-CS-DP', 'Encryption, key management and data classification.', 2, { products: 2, vendors: 1 }),
  add('d-cc', 'domain', 'it-cloud-sec', 'Cloud Compliance', 'IT-CC-CS-CC', 'Frameworks, audit evidence and shared responsibility.', 3),
  add('d-res', 'domain', 'it-cloud-arch', 'Resilience & Availability', 'IT-CC-CA-RA', 'Designing for failure and recovery.', 1),
  // Healthcare additions
  add('h-lab', 'category', 'health', 'Medical Laboratory', 'HLT-ML', 'Laboratory science and specimen handling.', 4),
  add('h-admin', 'category', 'health', 'Healthcare Administration', 'HLT-HA', 'Health services management and operations.', 5),
  add('h-code', 'category', 'health', 'Medical Coding', 'HLT-MC', 'Clinical coding and health information.', 6, { vendors: 1 }),
  add('d-adult-cc', 'domain', 'h-n-critical', 'Adult Critical Care', 'HLT-N-CC-ACC', 'Adult intensive care competencies.', 2, { products: 1, vendors: 1 }),
  // Finance additions
  add('f-fa', 'category', 'fin', 'Financial Analysis', 'FIN-FA', 'Valuation, modelling and investment analysis.', 4, { vendors: 1 }),
  add('f-bank', 'category', 'fin', 'Banking Operations', 'FIN-BO', 'Retail and commercial banking operations.', 5),
  add('d-frep', 'domain', 'f-acc', 'Financial Reporting', 'FIN-A-FR', 'IFRS and GAAP reporting standards. Linked directly to its category.', 1, { products: 1, vendors: 1 }),
  // New industries
  add('cyb', 'industry', null, 'Cybersecurity', 'CYB', 'Security operations, governance and offensive security.', 11, { icon: 'shield', vendors: 1 }),
  add('cyb-soc', 'category', 'cyb', 'Security Operations', 'CYB-SO', 'Monitoring, detection and incident response.', 1, { vendors: 1 }),
  add('cyb-grc', 'category', 'cyb', 'Governance, Risk & Compliance', 'CYB-GRC', 'Security governance and risk management.', 2),
  add('cyb-soc-an', 'subcategory', 'cyb-soc', 'SOC Analysis', 'CYB-SO-SA', 'Tier 1–3 security operations analysis.', 1),
  add('d-ir', 'domain', 'cyb-soc-an', 'Incident Response', 'CYB-SO-SA-IR', 'Triage, containment and recovery.', 1),
  add('mfg', 'industry', null, 'Manufacturing', 'MFG', 'Quality, lean operations and industrial maintenance.', 12, { icon: 'layers', vendors: 1 }),
  add('mfg-qm', 'category', 'mfg', 'Quality Management', 'MFG-QM', 'Quality systems, inspection and auditing.', 1, { vendors: 1 }),
  add('mfg-lean', 'category', 'mfg', 'Lean & Six Sigma', 'MFG-LSS', 'Process improvement and statistical quality.', 2),
  add('mar', 'industry', null, 'Maritime', 'MAR', 'Ship operations and port logistics. Deactivated pending vendor demand.', 13, { icon: 'globe', status: 'Inactive', updated: '2026-10-21', updatedBy: 'Tomás Herrera' }),
  add('mar-deck', 'category', 'mar', 'Deck Operations', 'MAR-DO', 'Navigation and cargo handling.', 1, { status: 'Inactive', updated: '2026-10-21', updatedBy: 'Tomás Herrera' }),
];
export type TaxChange = { id: string; at: string; admin: string; action: 'Created' | 'Updated' | 'Reordered' | 'Activated' | 'Deactivated'; itemId: string; kind: TaxKind; name: string; field?: string; before?: string; after?: string };
export const TAX_HISTORY0: TaxChange[] = [
  { id: 'th1', at: '2026-12-10T11:04', admin: 'Farida Rahman', action: 'Created', itemId: 'it-ai', kind: 'category', name: 'Artificial Intelligence', after: 'Information Technology → Artificial Intelligence' },
  { id: 'th2', at: '2026-12-10T10:52', admin: 'Farida Rahman', action: 'Created', itemId: 'cyb', kind: 'industry', name: 'Cybersecurity', after: 'Code CYB · Active' },
  { id: 'th3', at: '2026-12-09T16:30', admin: 'Mina Park', action: 'Updated', itemId: 'h-clin', kind: 'category', name: 'Clinical Data', field: 'Description', before: 'Clinical research data.', after: 'Clinical research and health data management.' },
  { id: 'th4', at: '2026-12-08T09:15', admin: 'Tomás Herrera', action: 'Reordered', itemId: 'it-sec', kind: 'category', name: 'Cybersecurity', field: 'Display order', before: '2', after: '4' },
  { id: 'th5', at: '2026-12-04T13:40', admin: 'Farida Rahman', action: 'Created', itemId: 'mfg', kind: 'industry', name: 'Manufacturing', after: 'Code MFG · Active' },
  { id: 'th6', at: '2026-11-27T10:05', admin: 'Jonas Weber', action: 'Updated', itemId: 'fin', kind: 'industry', name: 'Finance & Accounting', field: 'Name', before: 'Finance', after: 'Finance & Accounting' },
  { id: 'th7', at: '2026-11-18T15:22', admin: 'Aisha Karim', action: 'Created', itemId: 'd-iam', kind: 'domain', name: 'Identity & Access Management', after: 'Cloud Computing → Cloud Security → Identity & Access Management' },
  { id: 'th8', at: '2026-10-21T17:00', admin: 'Tomás Herrera', action: 'Deactivated', itemId: 'mar', kind: 'industry', name: 'Maritime', field: 'Status', before: 'Active', after: 'Inactive' },
  { id: 'th9', at: '2026-10-02T12:12', admin: 'Tomás Herrera', action: 'Deactivated', itemId: 'it-main', kind: 'category', name: 'Mainframe Systems', field: 'Status', before: 'Active', after: 'Inactive' },
  { id: 'th10', at: '2026-09-14T09:00', admin: 'Tomás Herrera', action: 'Updated', itemId: 'it-cloud', kind: 'category', name: 'Cloud Computing', field: 'Code', before: 'IT-CLD', after: 'IT-CC' },
];

/* ================= Module C — content moderation ================= */
export type ContentType = 'Vendor Profile' | 'Product Listing' | 'Public Description';
export type CaseStatus = 'Pending' | 'Under review' | 'Resolved';
export type Outcome = 'Approved' | 'Changes requested' | 'Hidden temporarily' | 'Rejected';
export type CaseSource = 'New submission' | 'User reports' | 'Automated flag';
export type ModCase = {
  id: string; type: ContentType; title: string; orgId: string; submitted: string; priority: Priority; status: CaseStatus; moderator: string | null; source: CaseSource;
  reason: string; escalated?: { to: string; at: string; why: string }; outcome?: Outcome; hidden?: boolean;
  content: { heading: string; body: string[]; claims: string[]; flagged?: string[] }; decisions: { at: string; by: string; action: string; reason: string }[];
};
export type ReportCat = 'Misleading information' | 'Copyright concern' | 'Inappropriate content' | 'False certification claim' | 'Misrepresentation of vendor affiliation' | 'Other';
export const REPORT_CATS: ReportCat[] = ['Misleading information', 'Copyright concern', 'Inappropriate content', 'False certification claim', 'Misrepresentation of vendor affiliation', 'Other'];
export type ReportStatus = 'Open' | 'Under review' | 'Upheld' | 'No violation found';
export type Report = { id: string; caseId: string; reporter: { name: string; role: string; userId?: string }; category: ReportCat; description: string; at: string; status: ReportStatus };
export const CASES0: ModCase[] = [
  { id: 'MOD-3101', type: 'Product Listing', title: 'Cloud Security Associate – Full Mock Examination', orgId: 'ORG-2001', submitted: '2026-12-11', priority: 'High', status: 'Under review', moderator: 'Tomás Herrera', source: 'User reports',
    reason: '3 reports say the listing implies endorsement by the certification body.',
    content: { heading: 'Cloud Security Associate – Full Mock Examination', body: ['65 scenario-based questions mapped to the published exam objectives, with explanations for every answer.', 'Built by practitioners who hold the certification. Officially aligned with the 2026 exam blueprint.'], claims: ['“Officially aligned with the 2026 exam blueprint”', '“Written by certified practitioners”'], flagged: ['Officially aligned'] },
    decisions: [{ at: '2026-03-02T10:00', by: 'Mina Park', action: 'Approved', reason: 'Initial listing review — no issues.' }] },
  { id: 'MOD-3102', type: 'Vendor Profile', title: 'Brightpath Learning — public vendor profile', orgId: 'ORG-2004', submitted: '2026-12-18', priority: 'Normal', status: 'Pending', moderator: null, source: 'New submission',
    reason: 'New vendor profile submitted with the vendor application. Publishes only after verification approval.',
    content: { heading: 'Brightpath Learning', body: ['Nursing and allied-health exam preparation from Dhaka, written by registered nurses.', 'Practice in Bengali or English with explanations reviewed by clinical educators.'], claims: ['“Written by registered nurses”'] }, decisions: [] },
  { id: 'MOD-3103', type: 'Product Listing', title: 'Paediatric Critical Care Nursing – Mock Examination', orgId: 'ORG-2002', submitted: '2026-12-16', priority: 'Normal', status: 'Pending', moderator: null, source: 'New submission',
    reason: 'Updated listing description and new sample questions.',
    content: { heading: 'Paediatric Critical Care Nursing – Mock Examination', body: ['125 case-based questions covering neonatal and paediatric intensive care.', 'Includes a readiness score by domain.'], claims: ['“Case studies reviewed by PICU nurses”'] }, decisions: [{ at: '2026-06-12T09:30', by: 'Aisha Karim', action: 'Approved', reason: 'Initial listing review — no issues.' }] },
  { id: 'MOD-3104', type: 'Public Description', title: 'Quantia Data School — “About us”', orgId: 'ORG-2007', submitted: '2026-11-19', priority: 'Urgent', status: 'Under review', moderator: 'Farida Rahman', source: 'User reports',
    reason: '5 reports of copied certification-body material in the public description.', escalated: { to: 'Trust & Safety lead', at: '2026-11-21T09:15', why: 'Copyright complaint received from a certification body; legal review needed.' }, hidden: true,
    content: { heading: 'About Quantia Data School', body: ['Quantia publishes data analytics practice exams in French and English.', 'Our question bank reproduces the official exam guide so you know exactly what to expect.'], claims: ['“Reproduces the official exam guide”'], flagged: ['reproduces the official exam guide'] },
    decisions: [{ at: '2026-11-20T17:40', by: 'Tomás Herrera', action: 'Hidden temporarily', reason: 'Copyright concern pending review. Organization suspended in parallel (see Organization Management).' }] },
  { id: 'MOD-3105', type: 'Product Listing', title: 'Structural Engineering Fundamentals – Mock Exam', orgId: 'ORG-2003', submitted: '2026-12-14', priority: 'Normal', status: 'Under review', moderator: 'Aisha Karim', source: 'User reports',
    reason: '1 report: listing promises a guaranteed pass.',
    content: { heading: 'Structural Engineering Fundamentals – Mock Exam', body: ['110 questions with worked calculation explanations.', 'Pass first time — guaranteed, or your money back.'], claims: ['“Pass first time — guaranteed”'], flagged: ['guaranteed'] }, decisions: [] },
  { id: 'MOD-3106', type: 'Product Listing', title: 'Agile Scrum Practitioner – Mock Exam', orgId: 'ORG-2001', submitted: '2026-12-01', priority: 'Normal', status: 'Resolved', moderator: 'Mina Park', source: 'New submission', outcome: 'Approved',
    reason: 'New free listing.', content: { heading: 'Agile Scrum Practitioner – Mock Exam', body: ['A free 60-question mock exam for agile practitioners.'], claims: [] }, decisions: [{ at: '2026-12-02T11:10', by: 'Mina Park', action: 'Approved', reason: 'Accurate description; no affiliation claims.' }] },
  { id: 'MOD-3107', type: 'Vendor Profile', title: 'EduPath Teacher Prep — public vendor profile', orgId: 'ORG-2021', submitted: '2026-12-12', priority: 'Normal', status: 'Pending', moderator: 'Jonas Weber', source: 'New submission',
    reason: 'Profile created after verification approval.', content: { heading: 'EduPath Teacher Prep', body: ['Teacher licensing exam preparation for East Africa.', 'Practice tests written by experienced head teachers.'], claims: ['“Written by experienced head teachers”'] }, decisions: [] },
  { id: 'MOD-3108', type: 'Product Listing', title: 'Project Delivery Professional – Full Simulation', orgId: 'ORG-2001', submitted: '2026-12-13', priority: 'High', status: 'Pending', moderator: null, source: 'User reports',
    reason: '2 reports say buying the product “awards” a certificate.', content: { heading: 'Project Delivery Professional – Full Simulation', body: ['A 180-question simulation of the full exam.', 'Complete it to earn your VCS Project Delivery certificate.'], claims: ['“Earn your VCS Project Delivery certificate”'], flagged: ['certificate'] }, decisions: [] },
  { id: 'MOD-3109', type: 'Public Description', title: 'Cornerstone PM Partners — profile tagline', orgId: 'ORG-2009', submitted: '2026-12-05', priority: 'Normal', status: 'Resolved', moderator: 'Tomás Herrera', source: 'Automated flag', outcome: 'Changes requested',
    reason: 'Automated check flagged the word “official”.', content: { heading: 'Cornerstone PM Partners', body: ['Your official partner for agile certification success.'], claims: ['“official partner”'], flagged: ['official partner'] },
    decisions: [{ at: '2026-12-06T10:45', by: 'Tomás Herrera', action: 'Changes requested', reason: 'Remove “official partner” — no affiliation with a certification body is on record.' }] },
  { id: 'MOD-3110', type: 'Product Listing', title: 'Site Safety Supervisor – Practice Exam', orgId: 'ORG-2003', submitted: '2026-12-17', priority: 'Normal', status: 'Pending', moderator: null, source: 'New submission',
    reason: 'New listing in Construction → Site Safety.', content: { heading: 'Site Safety Supervisor – Practice Exam', body: ['90 questions on site hazards, permits and incident reporting, in English and Bengali.'], claims: [] }, decisions: [] },
  { id: 'MOD-3111', type: 'Vendor Profile', title: 'Cornerstone PM Partners — public vendor profile', orgId: 'ORG-2009', submitted: '2026-12-15', priority: 'Normal', status: 'Pending', moderator: 'Mina Park', source: 'Automated flag',
    reason: 'Automated check flagged “100% pass rate” wording.', content: { heading: 'Cornerstone PM Partners', body: ['Agile and predictive project delivery practice exams from Melbourne.', 'Our learners enjoy a 100% pass rate.'], claims: ['“100% pass rate”'], flagged: ['100% pass rate'] }, decisions: [] },
  { id: 'MOD-3112', type: 'Product Listing', title: 'Critical Care Nursing – Readiness Assessment', orgId: 'ORG-2002', submitted: '2026-11-26', priority: 'Normal', status: 'Resolved', moderator: 'Aisha Karim', source: 'User reports', outcome: 'Approved',
    reason: '1 report of a broken sample question.', content: { heading: 'Critical Care Nursing – Readiness Assessment', body: ['150 questions across cardiovascular, respiratory and neurology domains.'], claims: [] },
    decisions: [{ at: '2026-11-28T14:00', by: 'Aisha Karim', action: 'Approved', reason: 'Report was about a display bug (fixed by vendor). No policy issue.' }] },
];
export const REPORTS0: Report[] = [
  { id: 'RPT-5501', caseId: 'MOD-3101', reporter: { name: 'Arjun Mehta', role: 'Candidate', userId: 'USR-10060' }, category: 'Misrepresentation of vendor affiliation', description: 'The listing says “officially aligned”, which made me think it is from the exam provider. It is not.', at: '2026-12-11T19:20', status: 'Under review' },
  { id: 'RPT-5502', caseId: 'MOD-3101', reporter: { name: 'Chloé Dubois', role: 'Candidate', userId: 'USR-10061' }, category: 'Misleading information', description: 'Wording suggests endorsement by the certification body.', at: '2026-12-12T08:04', status: 'Under review' },
  { id: 'RPT-5503', caseId: 'MOD-3101', reporter: { name: 'Anonymous visitor', role: 'Signed-out visitor' }, category: 'Misleading information', description: '“Official” claim on a third-party practice test.', at: '2026-12-13T22:41', status: 'Open' },
  { id: 'RPT-5504', caseId: 'MOD-3104', reporter: { name: 'Certification body legal team', role: 'Rights holder' }, category: 'Copyright concern', description: 'Text in the public description and sample questions reproduces our copyrighted exam guide.', at: '2026-11-19T09:00', status: 'Upheld' },
  { id: 'RPT-5505', caseId: 'MOD-3104', reporter: { name: 'Kwame Asante', role: 'Candidate', userId: 'USR-10062' }, category: 'Copyright concern', description: 'Sample questions look copied from the official guide.', at: '2026-11-19T14:12', status: 'Under review' },
  { id: 'RPT-5506', caseId: 'MOD-3105', reporter: { name: 'Hannah Kowalski', role: 'Vendor member', userId: 'USR-10018' }, category: 'Misleading information', description: 'A pass cannot be guaranteed by any practice exam.', at: '2026-12-14T11:30', status: 'Under review' },
  { id: 'RPT-5507', caseId: 'MOD-3108', reporter: { name: 'Pieter de Vries', role: 'Corporate learning manager', userId: 'USR-10040' }, category: 'False certification claim', description: 'Our staff thought they would get a certificate from VCS by completing this simulation.', at: '2026-12-13T09:50', status: 'Open' },
  { id: 'RPT-5508', caseId: 'MOD-3108', reporter: { name: 'Omar Haddad', role: 'Candidate', userId: 'USR-10067' }, category: 'False certification claim', description: 'Listing says I will “earn a certificate”. Is VCS an awarding body?', at: '2026-12-14T17:05', status: 'Open' },
  { id: 'RPT-5509', caseId: 'MOD-3112', reporter: { name: 'Grace Achieng', role: 'Vendor member', userId: 'USR-10015' }, category: 'Other', description: 'Sample question 3 shows a broken image.', at: '2026-11-26T08:20', status: 'No violation found' },
  { id: 'RPT-5510', caseId: 'MOD-3104', reporter: { name: 'Sara Lindqvist', role: 'Candidate', userId: 'USR-10066' }, category: 'Inappropriate content', description: 'Vendor replied to a review with abusive language.', at: '2026-11-20T10:00', status: 'Open' },
];
export type ModEvent = { id: string; at: string; moderator: string; action: 'Approved' | 'Rejected' | 'Hidden temporarily' | 'Changes requested' | 'Report resolved' | 'Escalated' | 'Assigned' | 'Restored'; caseId: string; title: string; reason: string };
export const MOD_HISTORY0: ModEvent[] = [
  { id: 'mh1', at: '2026-12-06T10:45', moderator: 'Tomás Herrera', action: 'Changes requested', caseId: 'MOD-3109', title: 'Cornerstone PM Partners — profile tagline', reason: 'Remove “official partner” — no affiliation on record.' },
  { id: 'mh2', at: '2026-12-02T11:10', moderator: 'Mina Park', action: 'Approved', caseId: 'MOD-3106', title: 'Agile Scrum Practitioner – Mock Exam', reason: 'Accurate description; no affiliation claims.' },
  { id: 'mh3', at: '2026-11-28T14:00', moderator: 'Aisha Karim', action: 'Report resolved', caseId: 'MOD-3112', title: 'Critical Care Nursing – Readiness Assessment', reason: 'RPT-5509: display bug, fixed by vendor. No violation found.' },
  { id: 'mh4', at: '2026-11-28T14:01', moderator: 'Aisha Karim', action: 'Approved', caseId: 'MOD-3112', title: 'Critical Care Nursing – Readiness Assessment', reason: 'Listing unchanged; no policy issue.' },
  { id: 'mh5', at: '2026-11-21T09:15', moderator: 'Farida Rahman', action: 'Escalated', caseId: 'MOD-3104', title: 'Quantia Data School — “About us”', reason: 'Copyright complaint from a certification body; legal review needed.' },
  { id: 'mh6', at: '2026-11-20T17:40', moderator: 'Tomás Herrera', action: 'Hidden temporarily', caseId: 'MOD-3104', title: 'Quantia Data School — “About us”', reason: 'Copyright concern pending review.' },
  { id: 'mh7', at: '2026-11-04T12:00', moderator: 'Farida Rahman', action: 'Rejected', caseId: 'MOD-3090', title: 'Rapid Cert Answers — “Real exam questions” bundle', reason: 'Content matched leaked live exam items (policy §3.2).' },
  { id: 'mh8', at: '2026-10-30T15:30', moderator: 'Jonas Weber', action: 'Approved', caseId: 'MOD-3071', title: 'Aircraft Maintenance Technician (General) – Mock Exam', reason: 'Listing accurate; languages verified.' },
];
export const MOD_SERIES = { labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], opened: [18, 22, 19, 27, 31, 24], resolved: [16, 21, 20, 24, 28, 17], hours: [41, 38, 35, 33, 29, 26] };
