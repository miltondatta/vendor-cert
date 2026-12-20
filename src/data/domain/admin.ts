/* VCS · Milestone 4 · Platform Admin — illustrative demonstration data only.
   One global identity (AdminUser) can hold many organization memberships, each with its own role and status.
   Membership status is separate from the global account status. Candidates are users, never organizations. */
/* Milestone 3: sample records are loaded from src/data/seed/platform/admin/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { AccountStatus, Activity, AdminUser, MemberStatus, Membership, Note, Org, OrgStatus, OrgType, Seed, UserType } from '@/types/admin';
export type * from '@/types/admin';
export const TODAY = '2026-12-18';
export const ADMIN = dataset('platform/admin/admin');

/* ---------- formatting ---------- */
const MON = dataset('platform/admin/mon');
export const fmtD = (iso: string | null) => { if (!iso) return 'Never'; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${String(d).padStart(2, '0')} ${MON[m - 1]} ${y}`; };
export const fmtDT = (iso: string) => `${fmtD(iso)}, ${iso.slice(11, 16) || '09:00'}`;
export const daysAgo = (iso: string | null) => (iso ? Math.round((Date.parse(TODAY) - Date.parse(iso.slice(0, 10))) / 864e5) : Infinity);
export const relD = (iso: string | null) => { const d = daysAgo(iso); return d === Infinity ? 'Never' : d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : fmtD(iso); };
export const fullName = (u: AdminUser) => `${u.first} ${u.last}`;

/* ---------- organizations ---------- */
export const ORGS0: Org[] = dataset('platform/admin/orgs');export const USERS0: AdminUser[] = dataset('platform/admin/users');

/* ---------- activity ---------- */
export const ACTIVITY0: Activity[] = dataset('platform/admin/activity');

export const USER_NOTES: Record<string, Note[]> = dataset('platform/admin/user-notes');
export const ORG_NOTES: Record<string, Note[]> = dataset('platform/admin/org-notes');

/* ---------- dashboard series (demonstration) ---------- */
export const REG_SERIES = dataset('platform/admin/reg-series');
export const ORG_GROWTH = dataset('platform/admin/org-growth');
export const PLATFORM = dataset('platform/admin/platform');
export const USER_DIST = dataset('platform/admin/user-dist');
export const ORG_STATUS_DIST = dataset('platform/admin/org-status-dist');

export const ROLES: Record<OrgType, string[]> = dataset('platform/admin/roles');
export const COUNTRIES = dataset('platform/admin/countries');
export const INDUSTRIES: Record<string, string[]> = dataset('platform/admin/industries');
