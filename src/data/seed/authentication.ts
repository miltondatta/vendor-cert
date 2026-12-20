/* VCS · Milestone 3 — ILLUSTRATIVE identity sample data. All people and organizations are fictional.
   In production every membership, role and status below is returned by the VCS backend; the UI never decides access. */

export type Persona = 'candidate' | 'vendor1' | 'corporate1' | 'multi' | 'admin';
export const PERSONAS: { id: Persona; label: string; hint: string }[] = [
  { id: 'candidate', label: 'Candidate only', hint: 'No organization memberships' },
  { id: 'vendor1', label: 'Vendor member (1 org)', hint: 'One active vendor membership' },
  { id: 'corporate1', label: 'Corporate member (1 org)', hint: 'One active corporate membership' },
  { id: 'multi', label: 'Multiple memberships', hint: '2 vendor · 2 corporate · 2 invitations' },
  { id: 'admin', label: 'Platform administrator', hint: 'Admin role · MFA required by policy' },
];

export const ME = { name: 'Amara Okafor', display: 'Amara', email: 'amara.okafor@example.com', country: 'bd', lang: 'en', tz: 'Asia/Dhaka' };

/** Masks an email for display: a••••••r@example.com */
export const maskEmail = (e: string) => {
  const [u, d] = e.split('@');
  if (!d) return e;
  return `${u[0]}${'•'.repeat(Math.max(2, Math.min(6, u.length - 2)))}${u.length > 2 ? u[u.length - 1] : ''}@${d}`;
};

export type MemberStatus = 'Active' | 'Pending approval' | 'Suspended';
export type Membership = { id: string; org: string; initials: string; kind: 'vendor' | 'corporate'; orgType: string; role: string; status: MemberStatus; since: string; tone: string };
export type Invitation = { id: string; org: string; initials: string; kind: 'vendor' | 'corporate'; orgType: string; role: string; roleNote: string; inviter: string; inviterEmail: string; sentTo: string; expires: string; tone: string };

const HARBOR: Membership = { id: 'm-harbor', org: 'Harbor Logistics Group', initials: 'HL', kind: 'corporate', orgType: 'Corporate', role: 'Learner', status: 'Active', since: 'Jan 2026', tone: 'bg-warning-700 text-white' };
const NORTHWIND: Membership = { id: 'm-northwind', org: 'Northwind Certification Co.', initials: 'NC', kind: 'vendor', orgType: 'Training provider', role: 'Content manager', status: 'Active', since: 'Mar 2025', tone: 'bg-brand-dark text-white' };

export const MEMBERSHIPS: Record<Persona, Membership[]> = {
  candidate: [],
  vendor1: [NORTHWIND],
  corporate1: [HARBOR],
  admin: [],
  multi: [
    NORTHWIND,
    { id: 'm-meridian', org: 'Meridian Health Academy', initials: 'MH', kind: 'vendor', orgType: 'Training provider', role: 'Item reviewer', status: 'Pending approval', since: 'Nov 2026', tone: 'bg-info-700 text-white' },
    HARBOR,
    { id: 'm-kestrel', org: 'Kestrel Hospitals Trust', initials: 'KH', kind: 'corporate', orgType: 'Corporate', role: 'Learning coordinator', status: 'Suspended', since: 'Jun 2025', tone: 'bg-ink-2 text-white' },
  ],
};

export const INVITES: Record<Persona, Invitation[]> = {
  candidate: [], vendor1: [], corporate1: [], admin: [],
  multi: [
    { id: 'i-atlas', org: 'Atlas Engineering Group', initials: 'AE', kind: 'vendor', orgType: 'Training provider', role: 'Question author', roleNote: 'Draft and edit practice questions for review. Cannot publish products or see finances.', inviter: 'Daniel Mensah', inviterEmail: 'd.mensah@atlas.example', sentTo: 'amara.okafor@example.com', expires: '23 Dec 2026', tone: 'bg-success-700 text-white' },
    { id: 'i-lumen', org: 'Lumen Analytics Ltd', initials: 'LA', kind: 'corporate', orgType: 'Corporate', role: 'Learner', roleNote: 'Take assigned practice examinations. Results are shared with Lumen’s learning team.', inviter: 'Priya Raman', inviterEmail: 'p.raman@lumen.example', sentTo: 'amara.okafor@example.com', expires: '30 Dec 2026', tone: 'bg-brand-dark text-white' },
  ],
};
export const SAMPLE_INVITE = INVITES.multi[0];

export const SESSIONS = [
  { id: 's1', device: 'Chrome on Windows', place: 'Dhaka, Bangladesh', when: 'Active now', current: true, icon: 'layout' as const },
  { id: 's2', device: 'Safari on iPhone', place: 'Dhaka, Bangladesh', when: '2 hours ago', current: false, icon: 'grid' as const },
  { id: 's3', device: 'Firefox on macOS', place: 'London, United Kingdom', when: '3 days ago', current: false, icon: 'layout' as const },
];

export const COUNTRIES = [
  { value: 'bd', label: 'Bangladesh' }, { value: 'ae', label: 'United Arab Emirates' }, { value: 'eg', label: 'Egypt' }, { value: 'fr', label: 'France' },
  { value: 'es', label: 'Spain' }, { value: 'mx', label: 'Mexico' }, { value: 'ng', label: 'Nigeria' }, { value: 'gb', label: 'United Kingdom' }, { value: 'us', label: 'United States' },
];
export const TIMEZONES = [
  { value: 'Asia/Dhaka', label: '(UTC+06:00) Dhaka', hint: 'Detected' }, { value: 'Asia/Dubai', label: '(UTC+04:00) Dubai' }, { value: 'Africa/Cairo', label: '(UTC+02:00) Cairo' },
  { value: 'Europe/Paris', label: '(UTC+01:00) Paris' }, { value: 'Europe/Madrid', label: '(UTC+01:00) Madrid' }, { value: 'Africa/Lagos', label: '(UTC+01:00) Lagos' },
  { value: 'Europe/London', label: '(UTC+00:00) London' }, { value: 'America/New_York', label: '(UTC−05:00) New York' }, { value: 'America/Mexico_City', label: '(UTC−06:00) Mexico City' },
];
export const PROFESSIONS = ['Nurse / midwife', 'Software engineer', 'Cloud / infrastructure engineer', 'Civil / structural engineer', 'Accountant', 'Project manager', 'Teacher / trainer', 'Aviation technician', 'Business analyst', 'Student', 'Other'].map((p) => ({ value: p, label: p }));
export const OBJECTIVES = ['Pass an upcoming certification exam', 'Benchmark my current readiness', 'Keep my skills current', 'Meet an employer requirement', 'Explore a new career field'];

/* ---------- Vendor application (illustrative) ---------- */
export type VendorDraft = {
  legal: string; display: string; orgType: string | null; country: string | null; regNo: string; founded: string; size: string; about: string;
  industries: string[]; categories: string[]; languages: string[];
  website: string; bizEmail: string; phone: string; city: string; supportEmail: string;
  doc: boolean; authority: boolean; declOwn: boolean; declNoDumps: boolean; declTerms: boolean;
};
export const EMPTY_DRAFT: VendorDraft = { legal: '', display: '', orgType: null, country: null, regNo: '', founded: '', size: '', about: '', industries: [], categories: [], languages: ['English'], website: '', bizEmail: '', phone: '', city: '', supportEmail: '', doc: false, authority: false, declOwn: false, declNoDumps: false, declTerms: false };
export const SAMPLE_DRAFT: VendorDraft = { legal: 'Brightpath Learning Ltd', display: 'Brightpath Learning', orgType: 'Training company', country: 'bd', regNo: 'C-SAMPLE-48213', founded: '2019', size: '11–50', about: 'Brightpath prepares nurses and allied health professionals for international certification examinations.', industries: ['health'], categories: ['h-nursing'], languages: ['English', 'Bengali'], website: 'https://brightpath.example', bizEmail: 'partners@brightpath.example', phone: '+880 2 5555 0142', city: 'Dhaka', supportEmail: 'help@brightpath.example', doc: true, authority: true, declOwn: true, declNoDumps: true, declTerms: true };
export type VendorApp = { status: 'none' | 'pending' | 'approved'; draft: VendorDraft | null; ref: string; submitted: string };
export const ORG_TYPES = ['Training company', 'Independent instructor', 'Academic institution', 'Professional association', 'Corporate academy'].map((v) => ({ value: v, label: v }));
export const ORG_SIZES = ['Just me', '2–10', '11–50', '51–200', '200+'];
export const CONTENT_LANGS = ['English', 'Bengali', 'Arabic', 'French', 'Spanish'];
