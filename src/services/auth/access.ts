/* What the signed-in account may open, derived only from the roles the backend returns (GET /me/contexts).
   This decides navigation; the backend still authorizes every request on its own. */
import type { Me, MeContexts } from '@/services/auth/AuthProvider';

export type WorkspaceId = 'admin' | 'academy' | 'corporate' | 'candidate';

/** Backend role → the workspace profile whose permissions match it, most privileged first. */
const ACADEMY_PROFILE: [role: string, profile: string][] = [
  ['Academy Owner', 'oliver'], ['Academy Administrator', 'sophie'], ['Academy Manager', 'amara'], ['Examination Manager', 'amara'],
  ['Finance Manager', 'elena'], ['Question Manager', 'lucia'], ['Instructor / Question Author', 'lucia'], ['Reviewer', 'daniel'],
];
const CORPORATE_PROFILE: [role: string, profile: string][] = [
  ['Owner', 'owner'], ['Admin', 'admin'], ['HR', 'hr'], ['Training Manager', 'training'], ['Finance', 'finance'],
  ['Department Manager', 'dept'], ['Analyst', 'analyst'], ['Read-only', 'readonly'], ['Employee', 'employee'],
];
const PLATFORM_ORDER = ['Super Admin', 'Platform Admin', 'Finance Administrator', 'Template Reviewer', 'Template Publisher', 'Platform Support'];

/** Admin sections per platform role, following backend/src/common/security/roles.catalogue.ts. */
const FINANCE_SECTION = /^(fin-|set-payment$|set-pricing$)/;
const ADMIN_SECTIONS: Record<string, (section: string) => boolean> = {
  'Super Admin': () => true,
  'Platform Admin': (s) => !FINANCE_SECTION.test(s),
  'Finance Administrator': (s) => FINANCE_SECTION.test(s),
  'Template Reviewer': (s) => s === 'bp-templates' || s === 'tpl-library' || s === 'tpl-verify' || s === 'tpl-reviews' || s === 'tpl-reports' || s === 'tpl-sources',
  'Template Publisher': (s) => s === 'tpl-library' || s === 'tpl-verify' || s === 'tpl-reviews',
  'Platform Support': (s) => ['dashboard', 'users', 'orgs', 'set-audit'].includes(s),
};

export type Access = {
  /** Workspaces the account holds a role for → the profile each one opens with. */
  profiles: Partial<Record<WorkspaceId, string>>;
  /** Role name shown next to the account, per workspace. */
  roles: Partial<Record<WorkspaceId, string>>;
  /** Where the account lands after signing in. */
  home: string;
  canSeeAdminSection: (section: string) => boolean;
  isSuperAdmin: boolean;
};

const pick = (table: [string, string][], held: string[], fallback: string): [role: string, profile: string] =>
  table.find(([role]) => held.includes(role)) ?? [held[0], fallback];

export function accessFor(contexts: MeContexts): Access {
  const profiles: Access['profiles'] = {};
  const roles: Access['roles'] = {};
  const platform = contexts.platformRoles;
  const canSeeAdminSection = (s: string) => platform.some((r) => ADMIN_SECTIONS[r]?.(s) ?? false);

  if (platform.length) {
    profiles.admin = 'admin';
    roles.admin = PLATFORM_ORDER.find((r) => platform.includes(r)) ?? platform[0];
  }
  const academyRoles = contexts.academies.flatMap((a) => a.roleNames);
  // An unrecognized role opens with the narrowest profile, never a broader one.
  if (academyRoles.length) [roles.academy, profiles.academy] = pick(ACADEMY_PROFILE, academyRoles, 'daniel');
  const corporateRoles = contexts.corporates.flatMap((c) => c.roleNames);
  if (corporateRoles.length) [roles.corporate, profiles.corporate] = pick(CORPORATE_PROFILE, corporateRoles, 'employee');
  // 'farah' is the empty candidate profile: a real account must not start with someone else's exams and results.
  if (contexts.isCandidate) { profiles.candidate = 'farah'; roles.candidate = 'Candidate'; }

  const adminHome = canSeeAdminSection('dashboard') ? '/admin/dashboard' : canSeeAdminSection('fin-home') ? '/admin/finance'
    : canSeeAdminSection('bp-templates') ? '/admin/examination-templates' : '/admin/official-templates';
  const home = profiles.admin ? adminHome
    : profiles.academy ? '/academy/dashboard'
    : profiles.corporate ? '/corporate/dashboard'
    : profiles.candidate ? '/candidate/dashboard'
    : '/marketplace';
  return { profiles, roles, home, canSeeAdminSection, isSuperAdmin: platform.includes('Super Admin') };
}

/** First and last name as shown in the app; falls back to the email's local part when Keycloak has no name. */
export function nameParts(me: Me): { first: string; last: string; full: string } {
  const first = me.firstName?.trim() || (me.lastName?.trim() ? '' : me.email.split('@')[0]);
  const last = me.lastName?.trim() ?? '';
  return { first: first || last, last: first ? last : '', full: [first, last].filter(Boolean).join(' ') };
}
