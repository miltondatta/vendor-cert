/* VCS · Milestone 8 · Question Management — illustrative sample data.
   Questions belong to a vendor organization (Milestone 7 ORG ids) and a question bank; taxonomy ids come from the Milestone 5 Platform Admin taxonomy.
   Every question keeps an immutable list of versions: editing an approved/published question appends a new version; nothing is overwritten.
   Exam references are demonstration only — the Exam Builder arrives in a later milestone. */
import { CATS } from '@/data/legacy/vendorIdentity';

/* In this milestone the Question Bank module is available, so its permissions now take effect. */
const qbCat = CATS.find((c) => c.id === 'qb'); if (qbCat) qbCat.available = true;

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export const addDays = (d: string, n: number) => { const x = new Date(`${d.slice(0, 10)}T12:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
let seed = 20261218;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

/* ---------------- types ---------------- */
export type QType = 'mcq' | 'msq' | 'tf' | 'fib' | 'short' | 'essay' | 'scenario' | 'match' | 'order';
export const QTYPES: { id: QType; label: string; short: string; icon: string; desc: string; example: string; auto: boolean }[] = [
  { id: 'mcq', label: 'Single-answer multiple choice', short: 'Multiple choice', icon: 'check-circle', desc: 'One correct answer among several options.', example: 'Which control best enforces least privilege?', auto: true },
  { id: 'msq', label: 'Multiple select', short: 'Multiple select', icon: 'list', desc: 'Two or more correct answers; partial marking is configured explicitly.', example: 'Select TWO controls that reduce the impact of leaked keys.', auto: true },
  { id: 'tf', label: 'True / False', short: 'True/False', icon: 'sliders', desc: 'A statement the candidate marks as true or false.', example: 'Encryption at rest protects data from users with valid credentials.', auto: true },
  { id: 'fib', label: 'Fill in the blank', short: 'Fill in the blank', icon: 'type', desc: 'Candidates type the missing word(s); several accepted variants.', example: 'The maximum tolerable data loss is the recovery ____ objective.', auto: true },
  { id: 'short', label: 'Short answer', short: 'Short answer', icon: 'edit', desc: 'A brief typed answer evaluated by match, keywords, a reviewer or a rubric.', example: 'Name the protocol that protects data in transit to a website.', auto: false },
  { id: 'essay', label: 'Essay', short: 'Essay', icon: 'file', desc: 'An extended written response marked against a weighted rubric.', example: 'Explain how you would design access for 40 engineers across three accounts.', auto: false },
  { id: 'scenario', label: 'Scenario-based', short: 'Scenario', icon: 'layers', desc: 'A case description followed by one or more linked sub-questions.', example: 'A public storage bucket was found exposed… answer the questions below.', auto: true },
  { id: 'match', label: 'Matching', short: 'Matching', icon: 'link', desc: 'Pair each item on the left with one item on the right.', example: 'Match each control to the threat it mitigates.', auto: true },
  { id: 'order', label: 'Ordering', short: 'Ordering', icon: 'arrow-down', desc: 'Put items into the correct sequence.', example: 'Order the phases of incident response.', auto: true },
];
export const qtype = (t: QType) => QTYPES.find((x) => x.id === t)!;
export type QStatus = 'Draft' | 'In Review' | 'Changes Requested' | 'Approved' | 'Published' | 'Rejected' | 'Archived';
export const QSTATUSES: QStatus[] = ['Draft', 'In Review', 'Changes Requested', 'Approved', 'Published', 'Rejected', 'Archived'];
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type Opt = { id: string; text: string; correct: boolean };
export type Rubric = { id: string; criterion: string; weight: number; desc: string };
export type EvalMethod = 'exact' | 'keyword' | 'manual' | 'rubric';
export type Content = {
  text: string; explanation: string; references: string[];
  options?: Opt[]; partial?: 'none' | 'proportional' | 'all-or-nothing';
  tf?: boolean;
  blanks?: { id: string; answers: string[] }[]; caseSensitive?: boolean; trimSpaces?: boolean;
  expected?: string; variants?: string[]; evalMethod?: EvalMethod; keywords?: string[];
  guidelines?: string; wordLimit?: number; rubric?: Rubric[];
  scenario?: { title: string; body: string; info: string }; subs?: { id: string; prompt: string; options: Opt[] }[];
  pairs?: { id: string; left: string; right: string }[];
  order?: { id: string; text: string }[];
};
export type Meta = { difficulty: Difficulty; marks: number; negative: number; time: number; tags: string[]; subject: string; topic: string };
export type VStatus = QStatus | 'Superseded';
export type Version = { v: number; status: VStatus; authorId: string; reviewerId?: string; created: string; approved?: string; summary: string; content: Content; meta: Meta };
export type ReviewKind = 'Submitted' | 'Assigned' | 'Review started' | 'Changes requested' | 'Resubmitted' | 'Approved' | 'Rejected' | 'Published' | 'Note';
export type ReviewEvent = { id: string; at: string; kind: ReviewKind; by: string; v: number; note?: string };
export type Assignment = { reviewerId: string; priority: 'Normal' | 'High' | 'Urgent'; due: string; note?: string; by: string; at: string };
export type Usage = { examId: string; v: number };
export type Question = {
  id: string; orgId: string; bankId: string; type: QType; title?: string; lang: string;
  industry: string; category: string; subcategory: string | null; domain: string | null;
  status: QStatus; authorId: string; reviewerId?: string; created: string; updated: string; notes?: string;
  versions: Version[]; review: ReviewEvent[]; assignment?: Assignment; usage: Usage[];
};
export const cur = (q: Question) => q.versions[q.versions.length - 1];
export const liveVersion = (q: Question) => [...q.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Approved');

export type Bank = {
  id: string; orgId: string; name: string; desc: string; industry: string; category: string; subcategory: string | null; domains: string[];
  subjects: string[]; lang: string; difficulty: Difficulty[]; tags: string[]; status: 'Active' | 'Archived'; createdBy: string; created: string; updated: string;
  settings: { defaultDifficulty: Difficulty; contributors: 'all' | 'assigned'; reviewers: 1 | 2; selfReview: false; contributorIds: string[] };
};
export type Exam = { id: string; orgId: string; name: string; status: 'Published' | 'Draft'; published?: string; productId?: string };
export type ImportRec = { id: string; orgId: string; file: string; by: string; at: string; total: number; ok: number; failed: number; status: 'Completed' | 'Completed with errors' | 'Failed' | 'In progress' | 'Cancelled'; bankId: string; type: string };

/* ---------------- exams (references only) ---------------- */
export const EXAMS: Exam[] = [
  { id: 'EX-NW-01', orgId: 'ORG-2001', name: 'Cloud Security Associate – Full Mock Examination', status: 'Published', published: '2026-09-14', productId: 'p-csa-mock' },
  { id: 'EX-NW-02', orgId: 'ORG-2001', name: 'Cloud Security Associate – Practice Exam 2', status: 'Published', published: '2026-10-20', productId: 'p-csa-bundle' },
  { id: 'EX-NW-03', orgId: 'ORG-2001', name: 'Zero Trust Readiness Check', status: 'Draft' },
  { id: 'EX-AT-01', orgId: 'ORG-2003', name: 'Structural Engineering – Practice Examination', status: 'Published', published: '2026-06-02' },
];
export const examById = (id: string) => EXAMS.find((e) => e.id === id)!;

/* ---------------- question banks ---------------- */
const B = (id: string, orgId: string, name: string, desc: string, industry: string, category: string, subcategory: string | null, domains: string[], subjects: string[], createdBy: string, created: string, updated: string, x: Partial<Bank> = {}): Bank => ({
  id, orgId, name, desc, industry, category, subcategory, domains, subjects, lang: 'English', difficulty: ['Easy', 'Medium', 'Hard'], tags: [], status: 'Active', createdBy, created, updated,
  settings: { defaultDifficulty: 'Medium', contributors: 'all', reviewers: 1, selfReview: false, contributorIds: [] }, ...x,
});
export const BANKS0: Bank[] = [
  B('QB-101', 'ORG-2001', 'Cloud Security Associate – Core', 'Core objectives for the Cloud Security Associate practice programme: identity, data protection and network controls.', 'it', 'it-cloud', 'it-cloud-sec', ['d-iam', 'd-dp'], ['Identity & access', 'Data protection', 'Network security'], 'USR-10105', '2025-03-02', '2026-12-17', { tags: ['csa', 'core'], settings: { defaultDifficulty: 'Medium', contributors: 'assigned', reviewers: 1, selfReview: false, contributorIds: ['USR-10012', 'USR-10102', 'USR-10109', 'USR-10105'] } }),
  B('QB-102', 'ORG-2001', 'Zero Trust Architecture', 'Continuous verification, microsegmentation and identity-centric design.', 'it', 'it-cloud', 'it-cloud-sec', ['d-iam'], ['Zero Trust', 'Network security'], 'USR-10105', '2025-11-10', '2026-12-16', { tags: ['zero-trust'], difficulty: ['Medium', 'Hard'] }),
  B('QB-103', 'ORG-2001', 'Cloud Architecture Foundations', 'Resilience, availability and recovery objectives for cloud workloads.', 'it', 'it-cloud', 'it-cloud-arch', ['d-res'], ['Resilience', 'Architecture'], 'USR-10110', '2025-06-18', '2026-12-09'),
  B('QB-104', 'ORG-2001', 'Data Protection & Encryption', 'Encryption, key management, tokenization and data classification.', 'it', 'it-cloud', 'it-cloud-sec', ['d-dp'], ['Data protection'], 'USR-10105', '2025-08-04', '2026-12-12', { tags: ['encryption'] }),
  B('QB-105', 'ORG-2001', 'Cloud Compliance Practitioner', 'Shared responsibility, audit evidence and data residency.', 'it', 'it-cloud', 'it-cloud-sec', ['d-cc'], ['Compliance', 'Governance'], 'USR-10004', '2026-02-20', '2026-11-28', { settings: { defaultDifficulty: 'Medium', contributors: 'all', reviewers: 2, selfReview: false, contributorIds: [] } }),
  B('QB-106', 'ORG-2001', 'Network Security (2019 edition)', 'Retired bank from the 2019 programme. Kept for audit; no new questions.', 'it', 'it-net', null, [], ['Network security'], 'USR-10011', '2019-05-02', '2025-01-15', { status: 'Archived' }),
  B('QB-107', 'ORG-2001', 'Cloud DevOps Security', 'New bank for pipeline and infrastructure-as-code security. No questions yet.', 'it', 'it-cloud', 'it-cloud-devops', [], ['DevSecOps'], 'USR-10110', '2026-12-15', '2026-12-15', { tags: ['devsecops'] }),
  B('QB-201', 'ORG-2003', 'Structural Analysis Fundamentals', 'Beams, frames, loads and material behaviour.', 'eng', 'e-struct', null, [], ['Structural analysis', 'Materials'], 'USR-10111', '2025-07-02', '2026-12-14'),
  B('QB-301', 'ORG-2004', 'Adult Critical Care Nursing', 'Ventilation, haemodynamics and deterioration recognition.', 'health', 'h-nursing', 'h-n-critical', ['d-adult-cc'], ['Critical care'], 'USR-10031', '2026-12-18', '2026-12-18'),
];

/* ---------------- people (Milestone 7 global users) ---------------- */
export const AUTHORS: Record<string, string[]> = { 'ORG-2001': ['USR-10012', 'USR-10102', 'USR-10109', 'USR-10105'], 'ORG-2003': ['USR-10019'], 'ORG-2004': ['USR-10113', 'USR-10031'] };
export const REVIEWERS: Record<string, string[]> = { 'ORG-2001': ['USR-10013', 'USR-10107', 'USR-10105'], 'ORG-2003': ['USR-10013'], 'ORG-2004': ['USR-10031'] };

/* ---------------- builders ---------------- */
const o = (...xs: [string, boolean?][]): Opt[] => xs.map(([text, correct], i) => ({ id: 'abcdefgh'[i], text, correct: !!correct }));
type Seed = { id: string; orgId?: string; bankId: string; type: QType; title?: string; status: QStatus; author: string; reviewer?: string; created: string; updated?: string; content: Content; meta: Partial<Meta> & { subject: string; topic: string };
  history?: { summary: string; content?: Partial<Content>; meta?: Partial<Meta>; status?: VStatus; created: string; approved?: string }[]; usage?: Usage[]; assignment?: Omit<Assignment, 'by' | 'at'>; notes?: string; rejectNote?: string; changesNote?: string; curSummary?: string };
const bankOf = (id: string) => BANKS0.find((b) => b.id === id)!;
const NAMES: Record<string, string> = { 'USR-10012': 'Priya Nair', 'USR-10102': 'Kwame Asante', 'USR-10109': 'Fatima Zahra', 'USR-10105': 'Lucía Romero', 'USR-10013': 'Daniel Mensah', 'USR-10107': 'Aiko Tanaka', 'USR-10019': 'Marcus Bell', 'USR-10113': 'Rafiq Islam', 'USR-10031': 'Nusrat Jahan', 'USR-10004': 'Amara Okafor', 'USR-10110': 'Ben Carter', 'USR-10111': 'Lena Brooks', 'USR-10011': 'Oliver Whitfield', 'USR-10101': 'Sophie Laurent' };
export const personName = (id?: string) => (id ? NAMES[id] ?? id : '—');
let ev = 0;
function build(s: Seed): Question {
  const b = bankOf(s.bankId);
  const meta: Meta = { difficulty: 'Medium', marks: 1, negative: 0, time: 60, tags: [], ...s.meta };
  const versions: Version[] = [];
  (s.history ?? []).forEach((h, i) => versions.push({ v: i + 1, status: h.status ?? 'Superseded', authorId: s.author, reviewerId: h.approved ? s.reviewer : undefined, created: h.created, approved: h.approved, summary: h.summary, content: { ...s.content, ...h.content }, meta: { ...meta, ...h.meta } }));
  const created = s.updated ?? s.created;
  const approved = ['Approved', 'Published'].includes(s.status) ? addDays(created, 2) : undefined;
  versions.push({ v: versions.length + 1, status: s.status, authorId: s.author, reviewerId: approved || s.status === 'Rejected' || s.status === 'Changes Requested' ? s.reviewer : undefined, created, approved, summary: versions.length ? s.curSummary ?? 'Revised content' : 'Initial version', content: s.content, meta });
  // review trail
  const review: ReviewEvent[] = [];
  const E = (at: string, kind: ReviewKind, by: string, v: number, note?: string) => review.push({ id: `RV-${4000 + ++ev}`, at, kind, by, v, note });
  versions.forEach((ver) => {
    if (ver.status === 'Draft') return;
    const t = ver.created;
    E(`${t}T09:10`, ver.v === 1 ? 'Submitted' : 'Resubmitted', ver.authorId, ver.v);
    if (s.reviewer || ver.reviewerId) {
      const rv = ver.reviewerId ?? s.reviewer!;
      E(`${t}T10:00`, 'Assigned', 'USR-10105', ver.v, `Assigned to ${personName(rv)}`);
      if (ver.status !== 'In Review') E(`${addDays(t, 1)}T14:20`, 'Review started', rv, ver.v);
      if (ver.status === 'Approved' || ver.status === 'Published' || ver.status === 'Superseded') E(`${ver.approved ?? addDays(t, 2)}T11:05`, 'Approved', rv, ver.v);
      if (ver.status === 'Published') E(`${addDays(ver.approved ?? t, 3)}T09:00`, 'Published', 'USR-10110', ver.v, 'Marked ready for use in published exams');
      if (ver.status === 'Rejected') E(`${addDays(t, 2)}T16:40`, 'Rejected', rv, ver.v, s.rejectNote);
      if (ver.status === 'Changes Requested') E(`${addDays(t, 2)}T15:30`, 'Changes requested', rv, ver.v, s.changesNote);
    }
  });
  review.sort((a, b2) => (a.at < b2.at ? 1 : -1));
  return {
    id: s.id, orgId: s.orgId ?? b.orgId, bankId: s.bankId, type: s.type, title: s.title, lang: 'English', industry: b.industry, category: b.category, subcategory: b.subcategory, domain: b.domains[0] ?? null,
    status: s.status, authorId: s.author, reviewerId: s.reviewer, created: versions[0].created, updated: created, notes: s.notes, versions, review, usage: s.usage ?? [],
    assignment: s.assignment ? { ...s.assignment, by: 'USR-10105', at: `${created}T10:00` } : undefined,
  };
}

/* ---------------- hand-written questions (all types) ---------------- */
const SEEDS: Seed[] = [
  { id: 'Q-NW-1001', bankId: 'QB-101', type: 'mcq', status: 'Published', author: 'USR-10012', reviewer: 'USR-10013', created: '2025-04-02', updated: '2026-11-21',
    content: { text: 'A reporting job needs to read objects from one storage bucket every night. Which permission set best follows the principle of least privilege?', options: o(['Read-only access to that single bucket, granted to the job’s workload identity', true], ['Read and write access to all buckets in the account'], ['Administrator access, removed after the first successful run'], ['Read-only access to every bucket in the organization']), explanation: 'Least privilege limits both the actions (read only) and the scope (one bucket) to exactly what the task needs. Broad or temporary administrator rights still expose far more than required.', references: ['NIST SP 800-53 Rev. 5, AC-6 Least Privilege', 'Northwind study guide, chapter 2'] },
    meta: { subject: 'Identity & access', topic: 'Least privilege', difficulty: 'Medium', marks: 1, time: 60, tags: ['iam', 'least-privilege'] },
    history: [
      { summary: 'Initial version', created: '2025-04-02', approved: '2025-04-05', status: 'Superseded', content: { text: 'A reporting job reads one bucket each night. Which permissions follow least privilege?', options: o(['Read-only access to that bucket', true], ['Read and write access to all buckets'], ['Administrator access']), references: ['NIST SP 800-53 Rev. 5, AC-6'] }, meta: { difficulty: 'Easy' } },
      { summary: 'Added a fourth option and clarified the workload identity', created: '2025-09-01', approved: '2025-09-03', status: 'Superseded', content: { options: o(['Read-only access to that single bucket, granted to the job’s workload identity', true], ['Read and write access to all buckets in the account'], ['Temporary administrator access for the first run'], ['Read-only access to every bucket in the organization']), references: ['NIST SP 800-53 Rev. 5, AC-6 Least Privilege'] }, meta: { tags: ['iam'], difficulty: 'Easy' } },
    ], curSummary: 'Changed difficulty to Medium, rewrote option C and added the study-guide reference', usage: [{ examId: 'EX-NW-01', v: 2 }, { examId: 'EX-NW-02', v: 2 }] },
  { id: 'Q-NW-1002', bankId: 'QB-101', type: 'msq', status: 'Published', author: 'USR-10102', reviewer: 'USR-10107', created: '2025-05-11', updated: '2025-05-11',
    content: { text: 'An access key for a deployment pipeline was accidentally committed to a public repository. Which TWO actions most directly reduce the impact?', options: o(['Revoke the exposed key and issue a new one', true], ['Replace long-lived keys with short-lived credentials from a workload identity', true], ['Make the repository private'], ['Increase the password length policy'], ['Enable verbose application logging']), partial: 'proportional', explanation: 'Revoking the key stops further misuse, and short-lived credentials limit the window of any future leak. Making the repository private does not invalidate copies already taken.', references: ['Northwind study guide, chapter 3 – Secrets'] },
    meta: { subject: 'Identity & access', topic: 'Credential management', difficulty: 'Medium', marks: 2, negative: 0, time: 90, tags: ['secrets', 'incident'] }, usage: [{ examId: 'EX-NW-01', v: 1 }] },
  { id: 'Q-NW-1003', bankId: 'QB-104', type: 'tf', status: 'Approved', author: 'USR-10109', reviewer: 'USR-10013', created: '2026-10-02',
    content: { text: 'Encryption at rest prevents an attacker who has valid application credentials from reading the stored data.', tf: false, explanation: 'False. Encryption at rest protects media and backups; an application with valid credentials receives decrypted data. Access control limits what those credentials can read.', references: ['Cloud Security Alliance, Security Guidance v4, Domain 11'] },
    meta: { subject: 'Data protection', topic: 'Encryption at rest', difficulty: 'Medium', marks: 1, time: 45, tags: ['encryption'] } },
  { id: 'Q-NW-1004', bankId: 'QB-103', type: 'fib', status: 'In Review', author: 'USR-10012', created: '2026-12-15', assignment: undefined,
    content: { text: 'The maximum acceptable amount of data loss, measured in time, is called the recovery [blank1] objective.', blanks: [{ id: 'blank1', answers: ['point', 'Point'] }], caseSensitive: false, trimSpaces: true, partial: 'none', explanation: 'The recovery point objective (RPO) is measured backwards from the incident; the recovery time objective (RTO) measures how long restoration may take.', references: ['ISO 22301:2019, clause 8.2.3'] },
    meta: { subject: 'Resilience', topic: 'Recovery objectives', difficulty: 'Easy', marks: 1, time: 40, tags: ['rpo', 'dr'] } },
  { id: 'Q-NW-1005', bankId: 'QB-101', type: 'short', status: 'Draft', author: 'USR-10012', created: '2026-12-17',
    content: { text: 'Name the protocol most commonly used to protect data in transit between a browser and a web application.', expected: 'TLS', variants: ['Transport Layer Security', 'TLS 1.3', 'TLS 1.2', 'HTTPS (TLS)'], evalMethod: 'exact', keywords: [], explanation: 'Transport Layer Security (TLS) encrypts HTTP traffic; HTTPS is HTTP over TLS.', references: [] },
    meta: { subject: 'Data protection', topic: 'Encryption in transit', difficulty: 'Easy', marks: 1, time: 45, tags: ['tls'] }, notes: 'Check whether “HTTPS” alone should be accepted.' },
  { id: 'Q-NW-1006', bankId: 'QB-101', type: 'essay', status: 'Changes Requested', author: 'USR-10102', reviewer: 'USR-10107', created: '2026-12-08',
    content: { text: 'A company has 40 engineers working across three cloud accounts (development, staging and production). Describe how you would design their access so that it follows least privilege and remains auditable.', guidelines: 'A strong answer covers federation with a central identity provider, role-based or attribute-based access, separate production access with approval (just-in-time), and centralised audit logging.', wordLimit: 400, evalMethod: 'rubric', rubric: [{ id: 'r1', criterion: 'Identity architecture', weight: 30, desc: 'Central identity provider and federation to each account' }, { id: 'r2', criterion: 'Least privilege design', weight: 30, desc: 'Roles scoped per environment; no shared administrator accounts' }, { id: 'r3', criterion: 'Production safeguards', weight: 25, desc: 'Just-in-time or approved elevation for production' }, { id: 'r4', criterion: 'Auditability', weight: 15, desc: 'Central, tamper-evident audit logging and periodic access review' }], explanation: 'Marked by a reviewer against the rubric.', references: ['Northwind study guide, chapter 2'] },
    meta: { subject: 'Identity & access', topic: 'Access design', difficulty: 'Hard', marks: 10, time: 900, tags: ['iam', 'essay'] }, changesNote: 'Rubric weights add up correctly, but the guidelines mention “attribute-based access” which isn’t covered in the study guide. Please align the guidelines with chapter 2 or add a reference.' },
  { id: 'Q-NW-1007', bankId: 'QB-101', type: 'scenario', title: 'Exposed storage bucket', status: 'In Review', author: 'USR-10109', reviewer: 'USR-10013', created: '2026-12-14', assignment: { reviewerId: 'USR-10013', priority: 'High', due: '2026-12-19', note: 'Needed for the January practice set.' },
    content: { text: 'Answer the questions about the scenario.', scenario: { title: 'Exposed storage bucket', body: 'During a routine posture scan, the security team finds that a storage bucket containing customer invoices has been publicly readable for 11 days. Access logs are enabled. The bucket is used by a billing service that runs under its own workload identity.', info: 'Bucket: invoices-prod · Objects: 18,240 · Public reads in the last 11 days: 312 from 41 IP addresses.' }, subs: [
      { id: 's1', prompt: 'What should the team do first?', options: o(['Block public access to the bucket', true], ['Delete the bucket'], ['Rotate the billing service credentials'], ['Notify all customers immediately']) },
      { id: 's2', prompt: 'Which evidence best shows whether invoices were actually downloaded?', options: o(['The bucket’s access logs for the exposure period', true], ['The bucket’s current access policy'], ['The billing service’s application logs'], ['The cloud provider’s status page']) },
    ], explanation: 'Containment comes first: removing public access stops further exposure without destroying evidence. Access logs then establish what was read and by whom.', references: ['NIST SP 800-61 Rev. 2, section 3.3'] },
    meta: { subject: 'Data protection', topic: 'Incident response', difficulty: 'Medium', marks: 4, time: 240, tags: ['scenario', 'incident'] } },
  { id: 'Q-NW-1008', bankId: 'QB-101', type: 'match', status: 'Approved', author: 'USR-10105', reviewer: 'USR-10013', created: '2026-11-04',
    content: { text: 'Match each control to the threat it mitigates most directly.', pairs: [{ id: 'p1', left: 'Multi-factor authentication', right: 'Credential stuffing' }, { id: 'p2', left: 'Encryption at rest', right: 'Theft of storage media or snapshots' }, { id: 'p3', left: 'Microsegmentation', right: 'Lateral movement' }, { id: 'p4', left: 'Key rotation', right: 'Long-term misuse of a leaked key' }], explanation: 'Each control addresses a specific step an attacker would take.', references: ['Northwind study guide, appendix B'] },
    meta: { subject: 'Network security', topic: 'Controls', difficulty: 'Medium', marks: 4, time: 120, tags: ['controls'] } },
  { id: 'Q-NW-1009', bankId: 'QB-101', type: 'order', status: 'Published', author: 'USR-10109', reviewer: 'USR-10107', created: '2025-10-10',
    content: { text: 'Put the phases of incident handling in the order recommended by NIST.', order: [{ id: 'o1', text: 'Preparation' }, { id: 'o2', text: 'Detection and analysis' }, { id: 'o3', text: 'Containment, eradication and recovery' }, { id: 'o4', text: 'Post-incident activity' }], explanation: 'NIST SP 800-61 describes these four phases; containment, eradication and recovery are grouped as one phase.', references: ['NIST SP 800-61 Rev. 2, figure 3-1'] },
    meta: { subject: 'Network security', topic: 'Incident response', difficulty: 'Easy', marks: 2, time: 90, tags: ['incident'] }, usage: [{ examId: 'EX-NW-02', v: 1 }] },
  { id: 'Q-NW-1010', bankId: 'QB-101', type: 'mcq', status: 'Rejected', author: 'USR-10102', reviewer: 'USR-10013', created: '2026-11-30',
    content: { text: 'Which cloud provider is the most secure?', options: o(['The largest provider', true], ['The cheapest provider'], ['Any provider with a data centre in your country'], ['It depends on configuration']), explanation: '', references: [] },
    meta: { subject: 'Governance', topic: 'Provider selection', difficulty: 'Easy', marks: 1, time: 30, tags: [] }, rejectNote: 'Subjective — there is no defensible single correct answer, and the keyed answer contradicts the shared responsibility model. Please rewrite around a measurable criterion.' },
  { id: 'Q-NW-1011', bankId: 'QB-106', type: 'mcq', status: 'Archived', author: 'USR-10012', reviewer: 'USR-10013', created: '2019-06-12',
    content: { text: 'Which protocol version is recommended for securing web traffic?', options: o(['SSL 3.0', true], ['TLS 1.0'], ['SSH 1'], ['WEP']), explanation: 'Retired: the keyed answer is obsolete.', references: [] },
    meta: { subject: 'Network security', topic: 'Protocols', difficulty: 'Easy', marks: 1, time: 30, tags: ['legacy'] } },
  { id: 'Q-NW-1012', bankId: 'QB-101', type: 'mcq', status: 'Draft', author: 'USR-10012', created: '2026-12-18',
    content: { text: 'Which term describes verifying identity using two or more independent types of factor?', options: o(['Multi-factor authentication', true], ['Single sign-on'], ['Federation'], ['Password rotation']), explanation: 'MFA combines something you know, have or are.', references: [] },
    meta: { subject: 'Identity & access', topic: 'Authentication', difficulty: 'Easy', marks: 1, time: 40, tags: ['mfa'] }, notes: 'Draft — may overlap with an existing MFA question.' },
  { id: 'Q-NW-1013', bankId: 'QB-102', type: 'msq', status: 'In Review', author: 'USR-10105', created: '2026-12-16',
    content: { text: 'Which THREE statements reflect Zero Trust principles?', options: o(['Every request is authenticated and authorized, wherever it originates', true], ['Access decisions use identity, device health and context', true], ['Networks are divided into small segments with their own policies', true], ['Users inside the corporate network are trusted by default'], ['A VPN connection grants access to all internal applications']), partial: 'all-or-nothing', explanation: 'Zero Trust removes implicit trust based on network location.', references: ['NIST SP 800-207, section 2.1'] },
    meta: { subject: 'Zero Trust', topic: 'Principles', difficulty: 'Medium', marks: 3, time: 90, tags: ['zero-trust'] } },
  { id: 'Q-NW-1014', bankId: 'QB-102', type: 'scenario', title: 'Contractor remote access', status: 'Draft', author: 'USR-10109', created: '2026-12-11',
    content: { text: 'Answer the question about the scenario.', scenario: { title: 'Contractor remote access', body: 'A design agency needs access to one internal web application for six weeks. Today, contractors receive a VPN account that reaches the whole internal network.', info: '12 contractors · 1 application · company-managed laptops are not available' }, subs: [{ id: 's1', prompt: 'Which approach best applies Zero Trust?', options: o(['An identity-aware proxy granting access to that one application after MFA and device checks', true], ['A VPN account restricted to working hours'], ['Shared credentials stored in a password manager'], ['Allow-listing the agency’s office IP address']) }], explanation: 'An identity-aware proxy grants per-application access based on identity and context instead of network location.', references: [] },
    meta: { subject: 'Zero Trust', topic: 'Access', difficulty: 'Hard', marks: 2, time: 180, tags: ['zero-trust'] } },
  { id: 'Q-NW-1015', bankId: 'QB-104', type: 'fib', status: 'Draft', author: 'USR-10109', reviewer: 'USR-10013', created: '2025-12-02', updated: '2026-12-17',
    history: [{ summary: 'Initial version', created: '2025-12-02', approved: '2025-12-04', status: 'Published', content: { blanks: [{ id: 'blank1', answers: ['envelope'] }], references: ['NIST SP 800-57 Part 1 Rev. 5'] } }],
    curSummary: 'Accept “envelope-key” spelling and add a second reference',
    content: { text: 'Encrypting a data key with a separate key-encryption key is called [blank1] encryption.', blanks: [{ id: 'blank1', answers: ['envelope', 'envelope-key'] }], caseSensitive: false, trimSpaces: true, partial: 'none', explanation: 'Envelope encryption lets the master key stay in a key management service while data keys are used locally.', references: ['NIST SP 800-57 Part 1 Rev. 5', 'Cloud KMS developer guide, “Envelope encryption”'] },
    meta: { subject: 'Data protection', topic: 'Key management', difficulty: 'Medium', marks: 1, time: 45, tags: ['kms'] }, usage: [{ examId: 'EX-NW-01', v: 1 }, { examId: 'EX-NW-02', v: 1 }] },
  { id: 'Q-NW-1016', bankId: 'QB-105', type: 'tf', status: 'Published', author: 'USR-10105', reviewer: 'USR-10107', created: '2026-03-03',
    content: { text: 'Under the shared responsibility model, the customer is always responsible for configuring access to the data they store in the cloud.', tf: true, explanation: 'True. Providers secure the underlying infrastructure; customers configure identity, access and data protection for their own resources.', references: ['CSA Security Guidance v4, Domain 1'] },
    meta: { subject: 'Compliance', topic: 'Shared responsibility', difficulty: 'Easy', marks: 1, time: 30, tags: ['shared-responsibility'] }, usage: [{ examId: 'EX-NW-01', v: 1 }] },
  { id: 'Q-NW-1017', bankId: 'QB-103', type: 'order', status: 'Changes Requested', author: 'USR-10102', reviewer: 'USR-10107', created: '2026-12-05',
    content: { text: 'Order these recovery strategies from the lowest to the highest typical recovery time objective.', order: [{ id: 'o1', text: 'Multi-site active/active' }, { id: 'o2', text: 'Warm standby' }, { id: 'o3', text: 'Pilot light' }, { id: 'o4', text: 'Backup and restore' }], explanation: 'Active/active recovers almost immediately; backup and restore takes longest.', references: [] },
    meta: { subject: 'Resilience', topic: 'Disaster recovery', difficulty: 'Medium', marks: 2, time: 90, tags: ['dr'] }, changesNote: 'Please add a reference and state that times are “typical”, since they vary by workload.' },
  { id: 'Q-NW-1018', bankId: 'QB-105', type: 'short', status: 'Approved', author: 'USR-10109', reviewer: 'USR-10013', created: '2026-11-12',
    content: { text: 'In one or two sentences, explain what “data residency” means for a cloud workload.', expected: 'Keeping data stored and processed within a specific geographic or legal boundary.', variants: [], evalMethod: 'keyword', keywords: ['location', 'country', 'region', 'jurisdiction', 'boundary'], explanation: 'Look for the idea of a required geographic or legal location.', references: ['EU GDPR, Chapter V'] },
    meta: { subject: 'Compliance', topic: 'Data residency', difficulty: 'Medium', marks: 2, time: 120, tags: ['residency'] } },
  // Atlas
  { id: 'Q-AT-2001', bankId: 'QB-201', type: 'mcq', status: 'Published', author: 'USR-10019', reviewer: 'USR-10013', created: '2025-08-10',
    content: { text: 'A simply supported beam with a 6 m span carries a uniformly distributed load of 10 kN/m. What is the maximum bending moment?', options: o(['45 kN·m', true], ['60 kN·m'], ['30 kN·m'], ['90 kN·m']), explanation: 'For a simply supported beam under UDL, M max = wL²/8 = 10 × 36 / 8 = 45 kN·m at midspan.', references: ['Hibbeler, Structural Analysis, 10th ed., chapter 4'] },
    meta: { subject: 'Structural analysis', topic: 'Bending moment', difficulty: 'Medium', marks: 2, time: 150, tags: ['beams'] }, usage: [{ examId: 'EX-AT-01', v: 1 }] },
  { id: 'Q-AT-2002', bankId: 'QB-201', type: 'fib', status: 'Approved', author: 'USR-10019', reviewer: 'USR-10013', created: '2026-09-02',
    content: { text: 'Within the elastic limit, the ratio of stress to strain is called the modulus of [blank1].', blanks: [{ id: 'blank1', answers: ['elasticity', 'Young’s modulus'] }], caseSensitive: false, trimSpaces: true, partial: 'none', explanation: 'Also called Young’s modulus (E).', references: [] },
    meta: { subject: 'Materials', topic: 'Elasticity', difficulty: 'Easy', marks: 1, time: 40, tags: ['materials'] } },
  { id: 'Q-AT-2003', bankId: 'QB-201', type: 'tf', status: 'In Review', author: 'USR-10019', created: '2026-12-12',
    content: { text: 'A fixed support resists vertical and horizontal forces but not moment.', tf: false, explanation: 'False — a fixed support also resists moment; a pinned support does not.', references: [] },
    meta: { subject: 'Structural analysis', topic: 'Supports', difficulty: 'Easy', marks: 1, time: 30, tags: ['supports'] } },
  // Brightpath
  { id: 'Q-BP-3001', bankId: 'QB-301', type: 'mcq', status: 'Draft', author: 'USR-10113', created: '2026-12-18',
    content: { text: 'A ventilated patient’s SpO₂ falls suddenly to 84% and the high-pressure alarm sounds. What is the nurse’s first action?', options: o(['Disconnect from the ventilator and hand-ventilate with 100% oxygen while assessing', true], ['Increase the ventilator FiO₂ and wait five minutes'], ['Silence the alarm and recheck in 15 minutes'], ['Request a chest X-ray']), explanation: 'DOPES: rule out displacement, obstruction, pneumothorax, equipment failure and stacked breaths while maintaining oxygenation manually.', references: ['Brightpath clinical handbook, section 4'] },
    meta: { subject: 'Critical care', topic: 'Ventilation', difficulty: 'Hard', marks: 2, time: 120, tags: ['ventilation'] } },
  { id: 'Q-BP-3002', bankId: 'QB-301', type: 'tf', status: 'Draft', author: 'USR-10113', created: '2026-12-18',
    content: { text: 'A mean arterial pressure of 65 mmHg is a common minimum target in adult septic shock.', tf: true, explanation: 'Surviving Sepsis Campaign guidelines recommend an initial MAP target of 65 mmHg.', references: ['Surviving Sepsis Campaign 2021'] },
    meta: { subject: 'Critical care', topic: 'Haemodynamics', difficulty: 'Medium', marks: 1, time: 40, tags: ['sepsis'] } },
];

/* ---------------- generated single-answer questions (cloud security glossary) ---------------- */
const TERMS: [string, string, string, string][] = [
  // term, definition, bankId, subject
  ['Least privilege', 'granting only the permissions required to perform a task', 'QB-101', 'Identity & access'],
  ['Separation of duties', 'splitting a critical task so that no single person can complete it alone', 'QB-101', 'Identity & access'],
  ['Role-based access control', 'assigning permissions to roles rather than to individual users', 'QB-101', 'Identity & access'],
  ['Attribute-based access control', 'evaluating user, resource and environment attributes at request time', 'QB-101', 'Identity & access'],
  ['Federation', 'trusting identities issued by an external identity provider', 'QB-101', 'Identity & access'],
  ['Just-in-time access', 'granting elevated permissions only for a limited time when needed', 'QB-101', 'Identity & access'],
  ['Multi-factor authentication', 'verifying identity with two or more independent types of factor', 'QB-101', 'Identity & access'],
  ['Security group', 'a stateful virtual firewall attached to cloud resources', 'QB-101', 'Network security'],
  ['Bastion host', 'a hardened server used as the single entry point for administrative access', 'QB-101', 'Network security'],
  ['Defense in depth', 'layering independent controls so that one failure is not fatal', 'QB-101', 'Network security'],
  ['Audit logging', 'recording who did what, and when, for later investigation', 'QB-101', 'Network security'],
  ['Encryption in transit', 'protecting data while it moves between systems, typically with TLS', 'QB-104', 'Data protection'],
  ['Encryption at rest', 'protecting stored data so it is unreadable without the key', 'QB-104', 'Data protection'],
  ['Key rotation', 'replacing cryptographic keys on a schedule to limit exposure', 'QB-104', 'Data protection'],
  ['Tokenization', 'replacing sensitive values with substitutes mapped in a secure vault', 'QB-104', 'Data protection'],
  ['Data classification', 'labelling data by sensitivity to decide how it must be handled', 'QB-104', 'Data protection'],
  ['Secrets manager', 'a service that stores and rotates credentials outside application code', 'QB-104', 'Data protection'],
  ['Microsegmentation', 'dividing a network into small zones with individual access policies', 'QB-102', 'Zero Trust'],
  ['Continuous verification', 're-evaluating trust for every request rather than once at sign-in', 'QB-102', 'Zero Trust'],
  ['Policy enforcement point', 'the component that allows or blocks a connection based on a policy decision', 'QB-102', 'Zero Trust'],
  ['Device posture check', 'confirming a device meets security requirements before granting access', 'QB-102', 'Zero Trust'],
  ['Recovery time objective', 'the maximum acceptable time to restore a service after a disruption', 'QB-103', 'Resilience'],
  ['Availability zone', 'an isolated location in a region with independent power and networking', 'QB-103', 'Resilience'],
  ['Immutable infrastructure', 'replacing servers instead of modifying them after deployment', 'QB-103', 'Architecture'],
  ['Auto scaling', 'adding or removing capacity automatically in response to demand', 'QB-103', 'Architecture'],
  ['Shared responsibility model', 'the division of security duties between the provider and the customer', 'QB-105', 'Compliance'],
  ['Data residency', 'keeping data within a specific geographic or legal boundary', 'QB-105', 'Compliance'],
  ['Audit evidence', 'records that demonstrate a control operated as designed during a period', 'QB-105', 'Governance'],
  ['Cloud security posture management', 'continuously detecting misconfigurations across cloud accounts', 'QB-105', 'Governance'],
];
const GEN_STATUS: QStatus[] = ['Published', 'Published', 'Approved', 'Published', 'Draft', 'In Review', 'Approved', 'Published', 'Changes Requested', 'Published', 'Approved', 'Draft', 'Published', 'In Review', 'Rejected', 'Published'];
const AUTH = ['USR-10012', 'USR-10102', 'USR-10109', 'USR-10105'];
const REV = ['USR-10013', 'USR-10107'];
const GEN: Seed[] = TERMS.map(([term, def, bankId, subject], i) => {
  const peers = TERMS.filter((t) => t[2] === bankId && t[0] !== term).map((t) => t[0]);
  const others = TERMS.filter((t) => t[0] !== term).map((t) => t[0]);
  const pool = [...peers, ...others];
  const d = [pool[(i * 3) % pool.length], pool[(i * 3 + 1) % pool.length], pool[(i * 3 + 2) % pool.length]].filter((x, k, a) => a.indexOf(x) === k && x !== term);
  while (d.length < 3) d.push(others[(i + d.length * 5) % others.length]);
  const correctAt = i % 4;
  const opts = d.slice(0, 3); opts.splice(correctAt, 0, term);
  const status = GEN_STATUS[i % GEN_STATUS.length];
  const created = addDays(TODAY, -Math.round(8 + rnd() * 380));
  const reviewer = status === 'Draft' ? undefined : REV[i % 2];
  const noExpl = i % 9 === 4, noRef = i % 5 === 2;
  return {
    id: `Q-NW-${1100 + i}`, bankId, type: 'mcq' as QType, status, author: AUTH[i % 4], reviewer, created,
    content: { text: `Which term best describes ${def}?`, options: opts.map((t, k) => ({ id: 'abcd'[k], text: t, correct: t === term })), explanation: noExpl ? '' : `${term} means ${def}. The other options describe related but different concepts.`, references: noRef ? [] : ['Northwind cloud security glossary'] },
    meta: { subject, topic: term, difficulty: (['Easy', 'Medium', 'Easy', 'Hard'] as Difficulty[])[i % 4], marks: 1, time: 45, tags: [subject.toLowerCase().replace(/[^a-z]+/g, '-')] },
    usage: status === 'Published' ? [{ examId: i % 3 === 0 ? 'EX-NW-02' : 'EX-NW-01', v: 1 }, ...(i % 4 === 0 ? [{ examId: 'EX-NW-03', v: 1 }] : [])] : [],
    rejectNote: status === 'Rejected' ? 'Two options are near-synonyms in common usage, so the question is ambiguous. Replace the distractors.' : undefined,
    changesNote: status === 'Changes Requested' ? 'The definition is too close to the wording of option C. Please rephrase the stem.' : undefined,
    assignment: status === 'In Review' && i % 2 === 1 ? { reviewerId: reviewer!, priority: 'Normal' as const, due: addDays(TODAY, 3) } : undefined,
  };
});

export const QUESTIONS0: Question[] = [...SEEDS, ...GEN].map(build);
// Q-NW-1012 is intentionally a near-duplicate of the generated MFA question (duplicate indicator demo).
export const DUPLICATES: Record<string, string> = { 'Q-NW-1012': 'Q-NW-1106' };

/* ---------------- imports ---------------- */
export const IMPORTS0: ImportRec[] = [
  { id: 'IMP-3015', orgId: 'ORG-2001', file: 'resilience-q1-2027.xlsx', by: 'USR-10105', at: '2026-12-18T11:32', total: 36, ok: 0, failed: 0, status: 'In progress', bankId: 'QB-103', type: 'Excel' },
  { id: 'IMP-3014', orgId: 'ORG-2001', file: 'zero-trust-set-december.xlsx', by: 'USR-10105', at: '2026-12-16T15:02', total: 24, ok: 21, failed: 3, status: 'Completed with errors', bankId: 'QB-102', type: 'Excel' },
  { id: 'IMP-3013', orgId: 'ORG-2001', file: 'iam-glossary-v2.csv', by: 'USR-10012', at: '2026-12-02T10:40', total: 40, ok: 40, failed: 0, status: 'Completed', bankId: 'QB-101', type: 'CSV' },
  { id: 'IMP-3012', orgId: 'ORG-2001', file: 'dr-questions.csv', by: 'USR-10102', at: '2026-11-18T09:15', total: 12, ok: 0, failed: 12, status: 'Failed', bankId: 'QB-103', type: 'CSV' },
  { id: 'IMP-3011', orgId: 'ORG-2001', file: 'compliance-batch-1.xlsx', by: 'USR-10109', at: '2026-10-07T13:22', total: 18, ok: 18, failed: 0, status: 'Completed', bankId: 'QB-105', type: 'Excel' },
  { id: 'IMP-3010', orgId: 'ORG-2001', file: 'encryption-mcq.csv', by: 'USR-10012', at: '2026-08-30T08:50', total: 30, ok: 0, failed: 0, status: 'Cancelled', bankId: 'QB-104', type: 'CSV' },
  { id: 'IMP-4001', orgId: 'ORG-2003', file: 'beams-set-a.csv', by: 'USR-10019', at: '2026-09-01T11:00', total: 15, ok: 14, failed: 1, status: 'Completed with errors', bankId: 'QB-201', type: 'CSV' },
];

/* ---------------- import simulation fixture (screens 23–26) ---------------- */
export const IMPORT_FILE = { name: 'cloud-security-batch-jan.csv', size: '48 KB', type: 'CSV (comma-separated)', rows: 12 };
export const SOURCE_COLUMNS = ['Question', 'Type', 'A', 'B', 'C', 'D', 'Answer', 'Why', 'Topic area', 'Level', 'Lang', 'Points', 'Labels', 'Internal ref'];
export const VCS_FIELDS: { id: string; label: string; required?: boolean }[] = [
  { id: 'text', label: 'Question text', required: true }, { id: 'type', label: 'Question type', required: true }, { id: 'optA', label: 'Option A' }, { id: 'optB', label: 'Option B' }, { id: 'optC', label: 'Option C' }, { id: 'optD', label: 'Option D' },
  { id: 'answer', label: 'Correct answer', required: true }, { id: 'explanation', label: 'Explanation' }, { id: 'subject', label: 'Subject', required: true }, { id: 'difficulty', label: 'Difficulty' }, { id: 'lang', label: 'Language' }, { id: 'marks', label: 'Marks' }, { id: 'tags', label: 'Tags' }, { id: 'ref', label: 'External reference ID' },
];
export const AUTO_MAP: Record<string, string> = { Question: 'text', Type: 'type', A: 'optA', B: 'optB', C: 'optC', D: 'optD', Answer: 'answer', Why: 'explanation', Level: 'difficulty', Lang: 'lang', Points: 'marks', Labels: 'tags' };
export type ImportRow = { row: number; text: string; type: string; answer: string; subject: string; difficulty: string; marks: string; issues: { level: 'error' | 'warning' | 'duplicate'; msg: string; field: string }[] };
export const IMPORT_ROWS: ImportRow[] = [
  { row: 2, text: 'Which control limits a compromised workload to its own network segment?', type: 'MCQ', answer: 'B', subject: 'Network security', difficulty: 'Medium', marks: '1', issues: [] },
  { row: 3, text: 'Which credential type expires automatically after a short period?', type: 'MCQ', answer: 'A', subject: 'Identity & access', difficulty: 'Easy', marks: '1', issues: [] },
  { row: 4, text: '', type: 'MCQ', answer: 'C', subject: 'Data protection', difficulty: 'Easy', marks: '1', issues: [{ level: 'error', msg: 'Missing question text', field: 'Question text' }] },
  { row: 5, text: 'Envelope encryption protects data keys with a key-encryption key.', type: 'True-False', answer: 'True', subject: 'Data protection', difficulty: 'Easy', marks: '1', issues: [{ level: 'error', msg: 'Invalid question type “True-False” (use TF or True/False)', field: 'Question type' }] },
  { row: 6, text: 'Which TWO practices reduce secret sprawl?', type: 'MSQ', answer: '', subject: 'Identity & access', difficulty: 'Medium', marks: '2', issues: [{ level: 'error', msg: 'No correct answer selected', field: 'Correct answer' }] },
  { row: 7, text: 'Which term describes verifying identity using two or more independent types of factor?', type: 'MCQ', answer: 'A', subject: 'Identity & access', difficulty: 'Easy', marks: '1', issues: [{ level: 'duplicate', msg: 'Looks similar to Q-NW-1106 (same stem)', field: 'Question text' }] },
  { row: 8, text: 'What does RTO measure?', type: 'MCQ', answer: 'D', subject: 'Resilience', difficulty: 'Easy', marks: '1', issues: [{ level: 'error', msg: 'Missing required answer options (only A and B provided)', field: 'Option C, Option D' }] },
  { row: 9, text: 'Which service stores and rotates database passwords?', type: 'MCQ', answer: 'C', subject: 'Data protection', difficulty: 'Medium', marks: 'two', issues: [{ level: 'error', msg: 'Invalid marks value “two” (use a number)', field: 'Marks' }] },
  { row: 10, text: 'Which evidence shows a control operated throughout the audit period?', type: 'MCQ', answer: 'A', subject: 'Cloud auditing', difficulty: 'Medium', marks: '1', issues: [{ level: 'error', msg: 'Unknown taxonomy value “Cloud auditing” for Subject', field: 'Subject' }] },
  { row: 11, text: 'Which design keeps a service available if one availability zone fails?', type: 'MCQ', answer: 'B', subject: 'Resilience', difficulty: 'Medium', marks: '1', issues: [{ level: 'warning', msg: 'No explanation provided', field: 'Explanation' }] },
  { row: 12, text: 'Order the steps for rotating an encryption key without downtime.', type: 'Ordering', answer: '2,1,3,4', subject: 'Data protection', difficulty: 'Hard', marks: '2', issues: [] },
  { row: 13, text: 'Which ID is duplicated in this file?', type: 'MCQ', answer: 'A', subject: 'Identity & access', difficulty: 'Easy', marks: '1', issues: [{ level: 'error', msg: 'Duplicate question reference NW-IMP-07 (also row 7)', field: 'External reference ID' }] },
];
export const TEMPLATES: { type: QType; required: string[]; optional: string[] }[] = [
  { type: 'mcq', required: ['Question', 'Type = MCQ', 'Option A–D', 'Answer (A–D)', 'Subject'], optional: ['Option E–F', 'Explanation', 'Difficulty', 'Language', 'Marks', 'Negative marks', 'Tags', 'Reference'] },
  { type: 'msq', required: ['Question', 'Type = MSQ', 'Option A–D', 'Answers (e.g. A;C)', 'Subject'], optional: ['Partial marking', 'Explanation', 'Difficulty', 'Marks', 'Tags'] },
  { type: 'tf', required: ['Question', 'Type = TF', 'Answer (True/False)', 'Subject'], optional: ['Explanation', 'Difficulty', 'Marks', 'Tags'] },
  { type: 'fib', required: ['Question with [blank]', 'Type = FIB', 'Accepted answers (;-separated)', 'Subject'], optional: ['Case sensitive', 'Explanation', 'Marks'] },
  { type: 'short', required: ['Question', 'Type = SHORT', 'Expected answer', 'Evaluation method', 'Subject'], optional: ['Variants', 'Keywords', 'Explanation'] },
  { type: 'essay', required: ['Prompt', 'Type = ESSAY', 'Word limit', 'Subject'], optional: ['Guidelines', 'Rubric (criterion:weight;…)', 'References'] },
  { type: 'match', required: ['Instruction', 'Type = MATCH', 'Pairs (left=right;…)', 'Subject'], optional: ['Explanation', 'Marks'] },
  { type: 'order', required: ['Instruction', 'Type = ORDER', 'Items in correct order (;-separated)', 'Subject'], optional: ['Explanation', 'Marks'] },
];

/* ---------------- question activity (dashboard feed) ---------------- */
export type QAct = { id: string; orgId: string; at: string; who: string; kind: 'created' | 'updated' | 'submitted' | 'approved' | 'rejected' | 'archived' | 'imported' | 'changes' | 'published'; text: string; ref?: string };
export const QACTIVITY0: QAct[] = [
  { id: 'QA-901', orgId: 'ORG-2001', at: '2026-12-18T09:12', who: 'Priya Nair', kind: 'created', text: 'created draft Q-NW-1012', ref: 'Q-NW-1012' },
  { id: 'QA-900', orgId: 'ORG-2001', at: '2026-12-17T16:30', who: 'Priya Nair', kind: 'created', text: 'created draft Q-NW-1005', ref: 'Q-NW-1005' },
  { id: 'QA-899', orgId: 'ORG-2001', at: '2026-12-16T15:04', who: 'Lucía Romero', kind: 'imported', text: 'imported 21 of 24 questions into Zero Trust Architecture', ref: 'IMP-3014' },
  { id: 'QA-898', orgId: 'ORG-2001', at: '2026-12-16T11:20', who: 'Lucía Romero', kind: 'submitted', text: 'submitted Q-NW-1013 for review', ref: 'Q-NW-1013' },
  { id: 'QA-897', orgId: 'ORG-2001', at: '2026-12-15T10:02', who: 'Priya Nair', kind: 'submitted', text: 'submitted Q-NW-1004 for review', ref: 'Q-NW-1004' },
  { id: 'QA-896', orgId: 'ORG-2001', at: '2026-12-10T15:30', who: 'Aiko Tanaka', kind: 'changes', text: 'requested changes on Q-NW-1006', ref: 'Q-NW-1006' },
  { id: 'QA-895', orgId: 'ORG-2001', at: '2026-12-02T16:40', who: 'Daniel Mensah', kind: 'rejected', text: 'rejected Q-NW-1010', ref: 'Q-NW-1010' },
  { id: 'QA-894', orgId: 'ORG-2001', at: '2026-11-23T11:05', who: 'Daniel Mensah', kind: 'approved', text: 'approved version 3 of Q-NW-1001', ref: 'Q-NW-1001' },
  { id: 'QA-893', orgId: 'ORG-2001', at: '2026-11-21T09:00', who: 'Priya Nair', kind: 'updated', text: 'edited Q-NW-1001 (new version 3)', ref: 'Q-NW-1001' },
  { id: 'QA-892', orgId: 'ORG-2001', at: '2025-01-15T12:00', who: 'Oliver Whitfield', kind: 'archived', text: 'archived the bank Network Security (2019 edition)', ref: 'QB-106' },
  { id: 'QA-801', orgId: 'ORG-2003', at: '2026-12-12T10:00', who: 'Marcus Bell', kind: 'submitted', text: 'submitted Q-AT-2003 for review', ref: 'Q-AT-2003' },
  { id: 'QA-701', orgId: 'ORG-2004', at: '2026-12-18T10:50', who: 'Rafiq Islam', kind: 'created', text: 'created draft Q-BP-3001', ref: 'Q-BP-3001' },
];
