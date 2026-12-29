/* Types for the admin demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */

export type UserType = 'Candidate' | 'Academy Member' | 'Corporate Member' | 'Platform Admin';
export type AccountStatus = 'Active' | 'Pending' | 'Suspended' | 'Inactive';
export type MemberStatus = 'Active' | 'Invited' | 'Pending approval' | 'Suspended';
export type OrgType = 'Academy' | 'Corporate';
export type OrgStatus = 'Active' | 'Pending' | 'Suspended' | 'Rejected' | 'Withdrawn' | 'Inactive' | 'Terminated';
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
/* ---------- users ---------- */
export type Seed = [string, string, string, string, UserType, AccountStatus, boolean, string, string | null, string, Membership[]?, Partial<AdminUser>?];

/* ---------------- seed dataset shapes ---------------- */
/** `ADMIN` · platform/admin/admin.json */
export type AdminSeed = { id: string; name: string; email: string; role: string; };
/** `MON` · platform/admin/mon.json */
export type MonSeed = string[];
/** `ORGS0` · platform/admin/orgs.json */
export type OrgsSeed = Org[];
/** `USERS0` · platform/admin/users.json */
export type UsersSeed = AdminUser[];
/** `ACTIVITY0` · platform/admin/activity.json */
export type ActivitySeed = Activity[];
/** `USER_NOTES` · platform/admin/user-notes.json */
export type UserNotesSeed = Record<string, Note[]>;
/** `ORG_NOTES` · platform/admin/org-notes.json */
export type OrgNotesSeed = Record<string, Note[]>;
/** `REG_SERIES` · platform/admin/reg-series.json */
export type RegSeriesSeed = { daily: { labels: string[]; reg: number[]; active: number[]; }; weekly: { labels: string[]; reg: number[]; active: number[]; }; monthly: { labels: string[]; reg: number[]; active: number[]; }; };
/** `ORG_GROWTH` · platform/admin/org-growth.json */
export type OrgGrowthSeed = { labels: string[]; academy: number[]; corporate: number[]; approved: number[]; pending: number[]; };
/** `PLATFORM` · platform/admin/platform.json */
export type PlatformSeed = { users: number; active: number; pendingVerif: number; orgs: number; activeAcademies: number; pendingAcademies: number; corporate: number; suspended: number; prev: { users: number; active: number; pendingVerif: number; orgs: number; activeAcademies: number; pendingAcademies: number; corporate: number; suspended: number; }; };
/** `USER_DIST` · platform/admin/user-dist.json */
export type UserDistSeed = { k: string; v: number; }[];
/** `ORG_STATUS_DIST` · platform/admin/org-status-dist.json */
export type OrgStatusDistSeed = { k: string; v: number; }[];
/** `ROLES` · platform/admin/roles.json */
export type RolesSeed = Record<OrgType, string[]>;
/** `COUNTRIES` · platform/admin/countries.json */
export type CountriesSeed = string[];
/** `INDUSTRIES` · platform/admin/industries.json */
export type IndustriesSeed = Record<string, string[]>;
