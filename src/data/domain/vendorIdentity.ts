/* VCS · Milestone 7 · Academy Portal — illustrative sample data.
   People, memberships and organizations continue the Milestone 3/4/5 records (USR-/ORG- ids, Brightpath application VAP-SAMPLE-1042).
   A user has ONE global identity (USR-…) and a separate membership (MBR-…) with its own role and status in each organization.
   In production the backend decides every permission; the UI never enforces access. */
/* Milestone 3: sample records are loaded from src/data/seed/vendor/organization/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Activity, GUser, Invite, Member, OrgProfile, Perm, PermCat, Persona, Role, RoleEvent, Verification, WsSettings } from '@/types/vendorIdentity';
export type * from '@/types/vendorIdentity';
import { TAX0, type TaxItem } from '@/data/domain/adminOperations';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
export const CATS: { id: PermCat; label: string; short: string; icon: string; available: boolean }[] = dataset('vendor/organization/cats');
export const PERMS: Perm[] = dataset('vendor/organization/perms');
export const permById = (id: string) => PERMS.find((x) => x.id === id)!;
/** Capabilities that exist only for VCS platform staff — shown locked, never grantable by an organization. */
export const PLATFORM_ONLY = dataset('vendor/organization/platform-only');
export const SYSTEM_ROLES: Role[] = dataset('vendor/organization/system-roles');
export const GLOBAL_USERS: GUser[] = dataset('vendor/organization/global-users');
export const userById = (id: string) => GLOBAL_USERS.find((u) => u.id === id)!;
export const fullName = (u: GUser) => `${u.first} ${u.last}`;
export const MEMBERS0: Member[] = dataset('vendor/organization/members');

/* ---------------- custom roles per organization ---------------- */
export const CUSTOM_ROLES0: Record<string, Role[]> = dataset('vendor/organization/custom-roles');
export const INVITES0: Invite[] = dataset('vendor/organization/invites');
export const ORGS0: OrgProfile[] = dataset('vendor/organization/orgs');
export const VERIFICATIONS: Record<string, Verification> = dataset('vendor/organization/verifications');

/* ---------------- taxonomy (Milestone 5, Platform Admin maintained) ---------------- */
/** The live taxonomy for the Academy screens. Starts from the sample data; services/bridge.ts syncTaxonomy() keeps it
    equal to what Platform Admin saved (a separate array, so the admin sample data TAX0 is never modified). */
export const TAX: TaxItem[] = [...TAX0];
export const taxName = (id: string | null) => (id ? TAX.find((t) => t.id === id)?.name ?? id : '—');
export const taxChildren = (parentId: string | null, kind: string) => TAX.filter((t) => t.parentId === parentId && t.kind === kind).sort((a, b) => a.order - b.order);
export const taxDomainsUnder = (ids: (string | null)[]) => TAX.filter((t) => t.kind === 'domain' && ids.includes(t.parentId));

/* ---------------- future-module sample metrics (clearly labelled) ---------------- */
export const FUTURE_METRICS: Record<string, { published: number; drafts: number; products: number; candidates: number }> = dataset('vendor/organization/future-metrics');
export const ACTIVITY0: Activity[] = dataset('vendor/organization/activity');
export const ROLE_HISTORY0: RoleEvent[] = dataset('vendor/organization/role-history');
export const PERSONAS: { id: Persona; userId: string; label: string; hint: string }[] = dataset('vendor/organization/personas');
export const WS_DEFAULT = (o: OrgProfile): WsSettings => ({ name: o.name, lang: 'English', tz: o.country === 'United Kingdom' ? 'Europe/London' : o.country === 'Bangladesh' ? 'Asia/Dhaka' : 'America/New_York', dateFmt: 'DD MMM YYYY', timeFmt: '24-hour', landing: 'dashboard', widgets: ['team', 'activity', 'checklist', 'future'], notifyDigest: 'daily', notifyAdmins: true });
