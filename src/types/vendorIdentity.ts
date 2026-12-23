/* Types for the academyIdentity demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { AppDoc } from '@/types/adminOperations';

/* ---------------- permissions ---------------- */
export type PermCat = 'org' | 'team' | 'qb' | 'exam' | 'mkt' | 'fin' | 'an';
export type Perm = { id: string; cat: PermCat; label: string; desc: string; view?: boolean; sensitive?: boolean };
/* ---------------- roles ---------------- */
export type Role = { id: string; name: string; type: 'System' | 'Custom'; desc: string; perms: string[]; status: 'Active' | 'Inactive'; color: string; icon: string; created: string; updated: string; createdBy: string };
/* ---------------- global identities ---------------- */
export type GlobalStatus = 'Active' | 'Inactive' | 'Suspended';
export type GUser = { id: string; first: string; last: string; email: string; country: string; status: GlobalStatus; mfa: boolean; since: string };
/* ---------------- memberships ---------------- */
export type MStatus = 'Active' | 'Pending' | 'Suspended';
export type Member = { id: string; orgId: string; userId: string; roleId: string; status: MStatus; joined: string; lastActive: string | null; title: string; note?: string };
/* ---------------- invitations ---------------- */
export type InvStatus = 'Pending' | 'Accepted' | 'Expired' | 'Revoked';
export type Invite = { id: string; orgId: string; email: string; first?: string; last?: string; roleId: string; invitedBy: string; sent: string; expires: string; status: InvStatus; message?: string; existingUserId?: string; extra?: string[] };
/* ---------------- organizations ---------------- */
export type VStatus = 'Pending Verification' | 'Approved' | 'More Information Required' | 'Suspended';
export type OrgProfile = {
  id: string; name: string; legal: string; type: string; initials: string; tone: string; banner: string; website: string; desc: string;
  industry: string; category: string; subcategory: string | null; domains: string[];
  regNo: string; country: string; state: string; city: string; postal: string; address: string;
  contactName: string; contactEmail: string; contactPhone: string; supportEmail: string;
  publicDesc: string; specializations: string[]; experience: string; coverage: string[]; showPublicEmail: boolean;
  registered: string; marketAcademyId?: string; vstatus: VStatus; appId: string;
};
/* ---------------- verification records (Milestone 5 process) ---------------- */
export type VEvent = { at: string; text: string; who: string; kind: 'submitted' | 'review' | 'info' | 'response' | 'approved' | 'rejected' | 'suspended' };
export type Verification = { appId: string; submitted: string; reviewer: string | null; docs: AppDoc[]; feedback: string | null; missing: string[]; due: string | null; events: VEvent[] };
/* ---------------- activity & role history ---------------- */
export type ActKind = 'invite' | 'join' | 'role' | 'profile' | 'settings' | 'security' | 'membership' | 'expired' | 'suspended';
export type Activity = { id: string; orgId: string; at: string; actor: string; kind: ActKind; text: string; target?: string; detail?: string };
export type RoleEvent = { id: string; orgId: string; at: string; admin: string; kind: 'Role created' | 'Role updated' | 'Permission added' | 'Permission removed' | 'Role assigned' | 'Role revoked' | 'Role deactivated' | 'Role activated'; role: string; target?: string; detail?: string };
/* ---------------- personas (who is signed in) ---------------- */
export type Persona = 'oliver' | 'daniel' | 'amara' | 'nusrat' | 'priya' | 'lucia' | 'tomasz' | 'elena' | 'ben' | 'sophie';
/* ---------------- workspace settings defaults ---------------- */
export type WsSettings = { name: string; lang: string; tz: string; dateFmt: string; timeFmt: string; landing: string; widgets: string[]; notifyDigest: string; notifyAdmins: boolean; touched?: boolean };

/* ---------------- seed dataset shapes ---------------- */
/** `CATS` · vendor/organization/cats.json */
export type CatsSeed = { id: PermCat; label: string; short: string; icon: string; available: boolean }[];
/** `PERMS` · vendor/organization/perms.json */
export type PermsSeed = Perm[];
/** `PLATFORM_ONLY` · vendor/organization/platform-only.json */
export type PlatformOnlySeed = string[];
/** `SYSTEM_ROLES` · vendor/organization/system-roles.json */
export type SystemRolesSeed = Role[];
/** `GLOBAL_USERS` · vendor/organization/global-users.json */
export type GlobalUsersSeed = GUser[];
/** `MEMBERS0` · vendor/organization/members.json */
export type MembersSeed = Member[];
/** `CUSTOM_ROLES0` · vendor/organization/custom-roles.json */
export type CustomRolesSeed = Record<string, Role[]>;
/** `INVITES0` · vendor/organization/invites.json */
export type InvitesSeed = Invite[];
/** `ORGS0` · vendor/organization/orgs.json */
export type OrgsSeed = OrgProfile[];
/** `VERIFICATIONS` · vendor/organization/verifications.json */
export type VerificationsSeed = Record<string, Verification>;
/** `FUTURE_METRICS` · vendor/organization/future-metrics.json */
export type FutureMetricsSeed = Record<string, { published: number; drafts: number; products: number; candidates: number }>;
/** `ACTIVITY0` · vendor/organization/activity.json */
export type ActivitySeed = Activity[];
/** `ROLE_HISTORY0` · vendor/organization/role-history.json */
export type RoleHistorySeed = RoleEvent[];
/** `PERSONAS` · vendor/organization/personas.json */
export type PersonasSeed = { id: Persona; userId: string; label: string; hint: string }[];
