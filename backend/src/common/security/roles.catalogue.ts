import { RoleScope } from '@prisma/client';

export interface SystemRoleDefinition {
  name: string;
  /**
   * The exact Keycloak name this role is assigned under: a realm role for
   * platform/candidate scope, or the last segment of
   * `/academies/{id}/{keycloakName}` or `/corporates/{id}/{keycloakName}`.
   * Explicit rather than derived from `name`, because a display name can
   * contain `/` ("Instructor / Question Author"), which would corrupt a
   * group path. See docs/KEYCLOAK_ROLE_GROUP_MAPPING.md.
   */
  keycloakName: string;
  scope: RoleScope;
  /** Shown in Role & Permission Management, for platform and candidate roles. */
  category?: string;
  description?: string;
  permissions: readonly string[];
  /** A short note on how this role's permission set was derived, for the seed script's own documentation and the milestone report — not stored in the database. */
  note?: string;
}

const ACADEMY_ALL = [
  'team.view',
  'team.manage',
  'org.view',
  'org.settings',
  'subscription.view',
  'qb.view',
  'qb.manage',
  'question.view',
  'question.create',
  'question.update',
  'question.review',
  'examination.view',
  'examination.create',
  'exam.manage',
  'examination.publish',
  'exam.grade',
  'result.view',
  'result.evaluate',
  'result.release',
  'fin.view',
  'fin.manage',
  'an.view',
  'reports.view',
  'mkt.view',
  'mkt.manage',
  'certification.view',
  'certification.create',
  'candidate.manage',
  'ai.use',
  'ai.review',
  'webhook.manage',
];

const CORPORATE_ALL = [
  'corp.org.settings',
  'corp.admins',
  'corp.emp.view',
  'corp.emp.manage',
  'corp.dept.manage',
  'corp.buy',
  'corp.assign',
  'corp.campaign',
  'corp.monitor',
  'corp.analytics',
  'corp.reports',
  'corp.fin.view',
  'corp.fin.manage',
  'corp.audit',
  'corp.subscription.view',
  'corp.webhook.manage',
];

/**
 * Starter system roles seeded by prisma/seed.ts, matching
 * docs/backend/RBAC_DESIGN.md §1. All are `type: 'system'` (academyId /
 * corporateId null — they are templates; a concrete tenant assignment lives
 * on the `user_roles` row, never on the role itself). See that file's §1.1
 * table for the exclusions each platform role note cites.
 */
export const PLATFORM_ROLES: readonly SystemRoleDefinition[] = [
  {
    name: 'Super Admin',
    keycloakName: 'Super Admin',
    scope: RoleScope.platform,
    category: 'Administration',
    description: 'Full control of the platform, including who holds every other platform role.',
    permissions: [
      'user.view',
      'user.create',
      'user.update',
      'user.delete',
      'role.manage',
      'academy.view',
      'academy.manage',
      'academy.approve',
      'academy.suspend',
      'academy.activate',
      'academy.terminate',
      'corporate.view',
      'corporate.manage',
      'corporate.approve',
      'corporate.suspend',
      'corporate.activate',
      'corporate.terminate',
      'user.bulk_import',
      'audit.view',
      'taxonomy.manage',
      'authority.manage',
      'certification.manage',
      'question_bank.manage',
      'question.manage',
      'certification.template.view',
      'certification.template.create',
      'certification.template.verify',
      'certification.template.publish',
      'certification.template.assign',
      'financial.view',
      'financial.manage',
      'plan.manage',
      'moderation.manage',
      'ai.prompt_template.manage',
      'ai.usage.view',
      'notification.template.manage',
      'analytics.view',
      'integration.manage',
    ],
    note: 'The ceiling role — every platform permission. The only role that may assign/revoke another platform role (enforced in RolesService, not by a distinct permission string).',
  },
  {
    name: 'Platform Admin',
    keycloakName: 'Platform Admin',
    scope: RoleScope.platform,
    category: 'Administration',
    description: 'Runs the platform day to day: users, organizations, catalogue and moderation.',
    permissions: [
      'user.view',
      'user.create',
      'user.update',
      'user.delete',
      'role.manage',
      'academy.view',
      'academy.manage',
      'academy.approve',
      'academy.suspend',
      'academy.activate',
      'academy.terminate',
      'corporate.view',
      'corporate.manage',
      'corporate.approve',
      'corporate.suspend',
      'corporate.activate',
      'corporate.terminate',
      'user.bulk_import',
      'audit.view',
      'taxonomy.manage',
      'authority.manage',
      'certification.manage',
      'question_bank.manage',
      'question.manage',
      'certification.template.view',
      'certification.template.create',
      'certification.template.assign',
      'moderation.manage',
      'ai.prompt_template.manage',
      'ai.usage.view',
      'notification.template.manage',
      'analytics.view',
      'integration.manage',
    ],
    note: 'Drafts certification templates (certification.template.view/.create) but excludes .verify (Template Reviewer) and .publish. Also excludes financial.manage/plan.manage (Finance Administrator). Holds role.manage but RolesService rejects it assigning/reassigning Super Admin. Holds the full Milestone 04 Platform Administration toolset (academy lifecycle, bulk import, audit query) — nothing in that brief excludes Platform Admin from it. Milestone 13 adds the identical corporate.* set, mirroring academy.* exactly (the first platform-scope Corporate workspace-governance permissions — no such permission existed before this milestone). Milestone 14 adds ai.prompt_template.manage/ai.usage.view — the same full-toolset rationale. Milestone 15 adds notification.template.manage/analytics.view/integration.manage — the same full-toolset rationale. Milestone 01 (template assignment) adds certification.template.assign — Platform Admin assigns/reassigns which Template Reviewer a template belongs to, but this permission does not itself grant .verify: assigning someone who holds no Template Reviewer role is refused.',
  },
  {
    name: 'Template Reviewer',
    keycloakName: 'Template Reviewer',
    scope: RoleScope.platform,
    category: 'Review',
    description: 'Reviews and verifies certification templates, but cannot draft or publish them.',
    permissions: ['certification.template.view', 'certification.template.verify'],
    note: 'Deliberately excludes certification.template.create and .publish: author, verifier and publisher of a template are three different people (separation-of-duties.ts). Milestone 01: a reviewer who also lacks .create may only verify/reject/request-changes on a template currently assigned to them (TemplateAssignment) — Platform Admin and Super Admin, who hold .create, are exempt from this and may act on any template directly, per that milestone\'s brief §4/§7.',
  },
  {
    name: 'Template Publisher',
    keycloakName: 'Template Publisher',
    scope: RoleScope.platform,
    category: 'Publication',
    description:
      'Publishes, suspends, reinstates and retires certification templates, but cannot draft or verify them.',
    permissions: ['certification.template.view', 'certification.template.publish'],
    note: 'Phase 2 Task 2.9 — the third, previously-missing role the strict three-person rule needs: author (Platform Admin), verifier (Template Reviewer), publisher (this role), always three different people. Deliberately excludes .create and .verify for the same reason Template Reviewer excludes .create and .publish. Until someone is actually granted this role in Keycloak, only Super Admin can publish — and `assertMayPublishOfficialTemplate` still forbids a Super Admin who also authored or verified a version from publishing it, so publication stays blocked until a distinct third person is appointed. No override exists for this.',
  },
  {
    name: 'Platform Support',
    keycloakName: 'Platform Support',
    scope: RoleScope.platform,
    category: 'Support',
    description: 'Looks up users, organizations and audit history. Cannot change anything.',
    permissions: [
      'user.view',
      'academy.view',
      'corporate.view',
      'audit.view',
      'ai.usage.view',
      'analytics.view',
    ],
    note: "Read-only. The catalogue has no read-only moderation-queue permission yet (only the write moderation.manage) — deferred to whichever milestone implements the moderation queue. audit.view added in Milestone 04 as a natural extension of this role's read-only administrative-support purpose — no activate/terminate/bulk_import (those are write/creation actions outside its remit). corporate.view added in Milestone 13, mirroring academy.view. ai.usage.view added in Milestone 14 — read-only AI job/usage visibility fits this role's existing administrative-support remit exactly; it does not hold ai.prompt_template.manage (a write permission). Milestone 15 adds analytics.view — the same read-only administrative-support remit; it does not hold notification.template.manage/integration.manage (write permissions).",
  },
  {
    name: 'Finance Administrator',
    keycloakName: 'Finance Administrator',
    scope: RoleScope.platform,
    category: 'Finance',
    description: 'Views and manages platform finances and subscription plans.',
    permissions: ['financial.view', 'financial.manage', 'plan.manage'],
    note: 'No governance permissions outside finance.',
  },
];

export const ACADEMY_ROLES: readonly SystemRoleDefinition[] = [
  {
    name: 'Academy Owner',
    keycloakName: 'Owner',
    scope: RoleScope.academy,
    permissions: ACADEMY_ALL,
  },
  {
    name: 'Academy Administrator',
    keycloakName: 'Administrator',
    scope: RoleScope.academy,
    permissions: ACADEMY_ALL.filter((p) => p !== 'fin.manage'),
    note: 'Excludes fin.manage (billing/payout destination changes) — keeps fin.view.',
  },
  {
    name: 'Academy Manager',
    keycloakName: 'Manager',
    scope: RoleScope.academy,
    permissions: [
      'team.view',
      'team.manage',
      'org.view',
      'qb.view',
      'qb.manage',
      'question.view',
      'question.create',
      'question.update',
      'question.review',
      'examination.view',
      'examination.create',
      'exam.manage',
      'an.view',
      'reports.view',
      'result.view',
      'candidate.manage',
      'certification.view',
      'certification.create',
      'ai.use',
    ],
    note: "Team + content + org.view (Milestone 05) + certifications (Milestone 06) + result.view (Milestone 10, fits this role's existing reporting/candidate-support remit) + ai.use (Milestone 14 — this role already authors content, so it may also initiate AI-assisted discovery/generation/review/evaluation-assist; it does not hold ai.review, matching the existing Reviewer/Owner-only approval split) — no org.settings and no finance.",
  },
  {
    name: 'Question Manager',
    keycloakName: 'Question Manager',
    scope: RoleScope.academy,
    permissions: ['qb.view', 'qb.manage'],
  },
  {
    name: 'Examination Manager',
    keycloakName: 'Examination Manager',
    scope: RoleScope.academy,
    permissions: [
      'examination.view',
      'examination.create',
      'exam.manage',
      'examination.publish',
      'result.view',
    ],
    note: "result.view added Milestone 10 — the natural owner of an exam's own performance visibility; no evaluate/release (those stay with Reviewer/Owner). examination.create added in Phase 3A (Q8): this role creates examinations and publishes them once somebody else has approved them. It picks questions through the examination's own endpoints, so it needs no question permission.",
  },
  {
    name: 'Instructor / Question Author',
    keycloakName: 'Instructor',
    scope: RoleScope.academy,
    permissions: ['qb.view', 'question.view', 'question.create'],
    note: 'No publish/approve permissions.',
  },
  {
    name: 'Reviewer',
    keycloakName: 'Reviewer',
    scope: RoleScope.academy,
    permissions: [
      'question.view',
      'question.review',
      'examination.view',
      'exam.grade',
      'result.view',
      'result.evaluate',
      'ai.review',
    ],
    note: 'RBAC_DESIGN.md §1.2 names "exam.review", which does not exist as a distinct §2 catalogue entry — exam.grade is the nearest real permission, now used exactly that way by ExaminationsService\'s review-decision routes (Milestone 08 §15). The "cannot review own submissions" rule is enforced as a data-level check — actorId !== authorId — in both QuestionsService (Milestone 07 §11) and ExaminationsService (Milestone 08 §15), not by a distinct permission string. question.view/examination.view were added in Milestone 08: without them this role could review.*/exam.grade a submission but never GET it first (every read route is gated by the .view permission, not .review/exam.grade) — a pre-existing gap carried from this role\'s original Milestone 03 seed, found and fixed here (MILESTONE_08_REPORT.md §3). Milestone 10 adds result.view/result.evaluate — the same designated-human-grader persona now also grades candidates\' subjective exam answers and may initiate re-evaluation; result.release (publishing a result to the candidate) deliberately stays Owner/Administrator-only, the same split examination.publish already has relative to exam.grade. Milestone 14 adds ai.review — the same designated-reviewer persona is the natural approver of AI-generated blueprint drafts and AI analysis/quality-review findings; it does not hold ai.use, matching the existing split with content-authoring roles.',
  },
  {
    name: 'Finance Manager',
    keycloakName: 'Finance Manager',
    scope: RoleScope.academy,
    permissions: ['fin.view', 'fin.manage'],
  },
];

export const CORPORATE_ROLES: readonly SystemRoleDefinition[] = [
  { name: 'Owner', keycloakName: 'Owner', scope: RoleScope.corporate, permissions: CORPORATE_ALL },
  {
    name: 'Admin',
    keycloakName: 'Admin',
    scope: RoleScope.corporate,
    permissions: CORPORATE_ALL.filter((p) => p !== 'corp.fin.manage'),
    note: 'Excludes corp.fin.manage (billing destination changes) — keeps corp.fin.view.',
  },
  {
    name: 'HR',
    keycloakName: 'HR',
    scope: RoleScope.corporate,
    permissions: ['corp.emp.view', 'corp.emp.manage', 'corp.dept.manage'],
  },
  {
    name: 'Training Manager',
    keycloakName: 'Training Manager',
    scope: RoleScope.corporate,
    permissions: ['corp.assign', 'corp.campaign', 'corp.monitor'],
  },
  {
    name: 'Finance',
    keycloakName: 'Finance',
    scope: RoleScope.corporate,
    permissions: ['corp.fin.view', 'corp.fin.manage'],
  },
  {
    name: 'Department Manager',
    keycloakName: 'Department Manager',
    scope: RoleScope.corporate,
    permissions: ['corp.emp.view', 'corp.dept.manage'],
    note: 'RBAC_DESIGN.md marks this "scoped: true" (own department only) — enforced at the tenant (academy/corporate) level by RLS in M03; per-department scoping within a corporate account is deferred to the Corporate module milestone.',
  },
  {
    name: 'Analyst',
    keycloakName: 'Analyst',
    scope: RoleScope.corporate,
    permissions: ['corp.analytics', 'corp.reports'],
  },
  {
    name: 'Employee',
    keycloakName: 'Employee',
    scope: RoleScope.corporate,
    permissions: [],
    note: "Self only — no org-wide corporate permissions; a corporate_employees row plus the identity itself is what grants visibility into one's own assignments.",
  },
  {
    name: 'Read-only',
    keycloakName: 'Read-only',
    scope: RoleScope.corporate,
    permissions: ['corp.emp.view', 'corp.fin.view', 'corp.analytics', 'corp.reports'],
  },
];

export const CANDIDATE_ROLE: SystemRoleDefinition = {
  name: 'Candidate',
  keycloakName: 'Candidate',
  scope: RoleScope.candidate,
  category: 'Personal',
  description: 'Takes exams and buys products. Given at sign-up; nobody assigns it.',
  permissions: ['candidate.profile.manage', 'exam.attempt', 'candidate.purchase.manage'],
  note: 'Milestone 09 populates the permission set RBAC_DESIGN.md §1.3 reserved for "self" (previously empty — see Milestone 03\'s original note on this role). Auto-granted to every user on JIT provisioning (Milestone 03 §9) so the identity is globally unique without waiting for a purchase/entitlement event; in practice every authenticated user already holds this role, so these permissions are declared for architectural consistency with RBAC_DESIGN.md §4 (every route states its required permission) rather than to exclude anyone today — a future milestone may revoke it from a deactivated Candidate profile. Milestone 12 adds candidate.purchase.manage (checkout, own orders/payments/invoices) — the one new permission that milestone needed.',
};
