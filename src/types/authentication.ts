/* Types for the authentication demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */

export type Persona = 'candidate' | 'vendor1' | 'corporate1' | 'multi' | 'admin';
export type MemberStatus = 'Active' | 'Pending approval' | 'Suspended';
export type Membership = { id: string; org: string; initials: string; kind: 'academy' | 'corporate'; orgType: string; role: string; status: MemberStatus; since: string; tone: string };
export type Invitation = { id: string; org: string; initials: string; kind: 'academy' | 'corporate'; orgType: string; role: string; roleNote: string; inviter: string; inviterEmail: string; sentTo: string; expires: string; tone: string };
/* ---------- Academy application (illustrative) ---------- */
export type AcademyDraft = {
  legal: string; display: string; orgType: string | null; country: string | null; regNo: string; founded: string; size: string; about: string;
  industries: string[]; categories: string[]; languages: string[];
  website: string; bizEmail: string; phone: string; city: string; supportEmail: string;
  doc: boolean; authority: boolean; declOwn: boolean; declNoDumps: boolean; declTerms: boolean;
};
export type AcademyApp = { status: 'none' | 'pending' | 'approved'; draft: AcademyDraft | null; ref: string; submitted: string };

/* ---------------- seed dataset shapes ---------------- */
/** `PERSONAS` · platform/identity/personas.json */
export type PersonasSeed = { id: Persona; label: string; hint: string }[];
/** `ME` · platform/identity/me.json */
export type MeSeed = { name: string; display: string; email: string; country: string; lang: string; tz: string; };
/** `MEMBERSHIPS` · platform/identity/memberships.json */
export type MembershipsSeed = Record<Persona, Membership[]>;
/** `INVITES` · platform/identity/invites.json */
export type InvitesSeed = Record<Persona, Invitation[]>;
/** `SESSIONS` · platform/identity/sessions.json */
export type SessionsSeed = ({ id: string; device: string; place: string; when: string; current: boolean; icon: 'layout'; } | { id: string; device: string; place: string; when: string; current: boolean; icon: 'grid'; })[];
/** `COUNTRIES` · platform/identity/countries.json */
export type CountriesSeed = { value: string; label: string; }[];
/** `TIMEZONES` · platform/identity/timezones.json */
export type TimezonesSeed = ({ value: string; label: string; hint: string; } | { value: string; label: string; hint?: undefined; })[];
/** `PROFESSIONS` · platform/identity/professions.json */
export type ProfessionsSeed = { value: string; label: string; }[];
/** `OBJECTIVES` · platform/identity/objectives.json */
export type ObjectivesSeed = string[];
/** `EMPTY_DRAFT` · platform/identity/empty-draft.json */
export type EmptyDraftSeed = AcademyDraft;
/** `SAMPLE_DRAFT` · platform/identity/sample-draft.json */
export type SampleDraftSeed = AcademyDraft;
/** `ORG_TYPES` · platform/identity/org-types.json */
export type OrgTypesSeed = { value: string; label: string; }[];
/** `ORG_SIZES` · platform/identity/org-sizes.json */
export type OrgSizesSeed = string[];
/** `CONTENT_LANGS` · platform/identity/content-langs.json */
export type ContentLangsSeed = string[];
