import { RoleScope } from '@prisma/client';

/**
 * The permission catalogue from docs/backend/RBAC_DESIGN.md §2, one entry
 * per permission string. `scope` fixes which tenant level a permission
 * belongs to (enforced in the database by `role_permissions`' scope-match
 * trigger — a role can never be granted a permission whose scope differs
 * from the role's own scope).
 *
 * Two entries (`certification.view`, `certification.create`) are described
 * in RBAC_DESIGN.md as usable at both Academy and platform level, but this
 * milestone's `permissions` table keys a permission's scope singly by its
 * id string (DATABASE_DESIGN.md §1) — no later milestone's role in scope
 * here needs the platform variant, so both are seeded as `academy`-scope
 * only. This is a known, documented limitation (see MILESTONE_03_REPORT.md)
 * for whichever later milestone first needs a genuinely dual-scope
 * permission; it is not a defect in Milestone 03's own role set.
 *
 * Milestone 06 resolution of the above: rather than introduce a redundant
 * new platform-scope permission, `certification.manage` — already platform
 * scope, originally labeled for the separate `certification_templates`
 * family only — is broadened (label/category only, id and existing grants
 * unchanged) to also gate platform-owned `certifications` catalog writes,
 * matching DATABASE_DESIGN.md §2.A's own design note ("Only
 * certification.manage (platform-level) can write these rows"). General
 * catalog *browsing* (`GET /certifications`, `/certification-authorities`,
 * `/certification-categories`, `/certification-levels`) needs no permission
 * at all beyond authentication — see MILESTONE_06_REPORT.md §1. The
 * Academy-owned certification and association domain (Milestone 06 §9/§10)
 * reuses `certification.view`/`certification.create` as-is (RBAC_DESIGN.md
 * §2 already scopes exactly that domain to these two strings; `.create` is
 * treated as this domain's one write permission — covering
 * create/update/activate/deactivate/archive of an Academy's own
 * certifications and every association write — not only the initial
 * create action, the same broad-verb convention already used for
 * `academy.manage`).
 *
 * Milestone 07: the brief requires platform-owned question banks/questions
 * (RBAC_DESIGN.md never anticipated this — `qb.*`/`question.*` are seeded
 * academy-scope only, with no existing platform-scope sibling to broaden
 * the way `certification.manage` was). Two new platform-scope permissions
 * are added instead: `question_bank.manage` (bank CRUD/lifecycle) and
 * `question.manage` (question create/update/review/publish/archive, one
 * broad verb — same convention as `certification.manage`). Distinct id
 * strings from the academy `qb.*`/`question.*` family, so no scope
 * collision; see MILESTONE_07_REPORT.md §1.
 *
 * Milestone 11: `plan.manage` (platform scope) was already seeded in
 * Milestone 03, anticipating exactly this milestone — it gates every
 * platform-admin write surface this brief adds (plan/plan-version/
 * feature-entitlement CRUD, administrative subscription lifecycle
 * actions, entitlement-override create/revoke), the same one-broad-verb-
 * per-domain convention `certification.manage`/`question_bank.manage`
 * already use; no new platform-scope permission is introduced. Two new
 * tenant-scope permissions ARE added, since no existing one covers
 * "view my own subscription/entitlements/usage" at either tenant level:
 * `subscription.view` (academy) and `corp.subscription.view` (corporate,
 * keeping the established `corp.` prefix convention) — both read-only;
 * every subscription/entitlement *write* for a tenant is a platform-admin
 * action (`plan.manage`), never a tenant-scope permission, per brief §12
 * ("Academy/Corporate APIs" are explicitly view-only). See
 * MILESTONE_11_REPORT.md §1.
 *
 * Milestone 12: `mkt.view`/`mkt.manage` (academy), `fin.view`/`fin.manage`
 * (academy), `financial.view`/`financial.manage` (platform),
 * `corp.fin.view`/`corp.fin.manage` (corporate) and `corp.buy` (corporate)
 * were ALL already seeded in Milestone 03, anticipating exactly this
 * milestone's commerce/payment/refund/payout/commission/invoice surface —
 * the same "already seeded, anticipating this milestone" precedent
 * `plan.manage` set for Milestone 11. Only one permission is genuinely new:
 * `candidate.purchase.manage` (candidate scope) — no existing candidate-
 * scope permission covers checkout/own-order/own-invoice access, and
 * every route in this codebase states a required permission even for
 * "self" access (see `CANDIDATE_ROLE`'s own note). See
 * MILESTONE_12_REPORT.md §1.
 */
export interface PermissionDefinition {
  id: string;
  category: string;
  label: string;
  description?: string;
  scope: RoleScope;
}

export const PERMISSIONS: readonly PermissionDefinition[] = [
  // Users (platform)
  { id: 'user.view', category: 'Users', label: 'View users', scope: RoleScope.platform },
  { id: 'user.create', category: 'Users', label: 'Create users', scope: RoleScope.platform },
  { id: 'user.update', category: 'Users', label: 'Update users', scope: RoleScope.platform },
  { id: 'user.delete', category: 'Users', label: 'Delete users', scope: RoleScope.platform },

  // Roles (platform)
  {
    id: 'role.manage',
    category: 'Roles',
    label: 'Manage platform role assignments',
    scope: RoleScope.platform,
  },

  // Academies (platform governance over academies)
  { id: 'academy.view', category: 'Academies', label: 'View academies', scope: RoleScope.platform },
  {
    id: 'academy.manage',
    category: 'Academies',
    label: 'Register and manage academy applications',
    scope: RoleScope.platform,
  },
  {
    id: 'academy.approve',
    category: 'Academies',
    label: 'Approve, reject or request information on academy applications',
    scope: RoleScope.platform,
  },
  {
    id: 'academy.suspend',
    category: 'Academies',
    label: 'Suspend academies',
    scope: RoleScope.platform,
  },
  // Milestone 04 §9 — not in RBAC_DESIGN.md §2 (which only lists
  // academy.view/.manage/.approve/.suspend); "activate" and "terminate" are
  // distinct lifecycle transitions from "approve" and "suspend" and need
  // their own permission strings. Documented new additions, not an
  // oversight — see MILESTONE_04_REPORT.md.
  {
    id: 'academy.activate',
    category: 'Academies',
    label: 'Activate approved or suspended academies',
    scope: RoleScope.platform,
  },
  {
    id: 'academy.terminate',
    category: 'Academies',
    label: 'Terminate academies',
    scope: RoleScope.platform,
  },

  // Corporate workspaces (platform governance over Corporate accounts) —
  // Milestone 13 §4/§17. No platform-scope permission for Corporate
  // workspace administration existed before this milestone (confirmed by
  // inspection) — mirrors the academy.* set exactly, since Corporate
  // workspace registration/approval/activation/suspension/termination is
  // the same kind of platform-governance action Academy already has.
  {
    id: 'corporate.view',
    category: 'Corporate',
    label: 'View corporate workspaces',
    scope: RoleScope.platform,
  },
  {
    id: 'corporate.manage',
    category: 'Corporate',
    label: 'Register and manage corporate workspaces',
    scope: RoleScope.platform,
  },
  {
    id: 'corporate.approve',
    category: 'Corporate',
    label: 'Approve corporate workspace registrations',
    scope: RoleScope.platform,
  },
  {
    id: 'corporate.suspend',
    category: 'Corporate',
    label: 'Suspend corporate workspaces',
    scope: RoleScope.platform,
  },
  {
    id: 'corporate.activate',
    category: 'Corporate',
    label: 'Activate approved or suspended corporate workspaces',
    scope: RoleScope.platform,
  },
  {
    id: 'corporate.terminate',
    category: 'Corporate',
    label: 'Terminate corporate workspaces',
    scope: RoleScope.platform,
  },

  // Taxonomy / authorities (platform)
  {
    id: 'taxonomy.manage',
    category: 'Taxonomy',
    label: 'Manage taxonomy',
    scope: RoleScope.platform,
  },
  {
    id: 'authority.manage',
    category: 'Authorities',
    label: 'Manage certifying authorities',
    scope: RoleScope.platform,
  },

  // Certification templates (platform) + platform-owned certification
  // catalog (Milestone 06 — see file header note above)
  {
    id: 'certification.manage',
    category: 'Certifications',
    label: 'Manage platform-owned certifications and certification templates',
    scope: RoleScope.platform,
  },
  {
    id: 'certification.template.view',
    category: 'Certification templates',
    label: 'View certification templates, drafts included',
    scope: RoleScope.platform,
  },
  {
    id: 'certification.template.create',
    category: 'Certification templates',
    label: 'Create certification template drafts',
    scope: RoleScope.platform,
  },
  {
    id: 'certification.template.verify',
    category: 'Certification templates',
    label: 'Verify certification templates',
    scope: RoleScope.platform,
  },
  {
    id: 'certification.template.publish',
    category: 'Certification templates',
    label: 'Publish certification templates',
    scope: RoleScope.platform,
  },
  {
    id: 'certification.template.assign',
    category: 'Certification templates',
    label: 'Assign a template to a Template Reviewer and manage reassignment',
    scope: RoleScope.platform,
  },

  // Academy/platform certifications — seeded as academy-scope; see file header
  {
    id: 'certification.view',
    category: 'Certifications',
    label: 'View certifications',
    scope: RoleScope.academy,
  },
  {
    id: 'certification.create',
    category: 'Certifications',
    label: 'Create academy-owned certifications',
    scope: RoleScope.academy,
  },

  // Question banks / questions (academy)
  {
    id: 'qb.view',
    category: 'Question banks',
    label: 'View question banks',
    scope: RoleScope.academy,
  },
  {
    id: 'qb.manage',
    category: 'Question banks',
    label: 'Manage question banks',
    scope: RoleScope.academy,
  },
  { id: 'question.view', category: 'Questions', label: 'View questions', scope: RoleScope.academy },
  {
    id: 'question.create',
    category: 'Questions',
    label: 'Create questions',
    scope: RoleScope.academy,
  },
  {
    id: 'question.update',
    category: 'Questions',
    label: 'Update questions',
    scope: RoleScope.academy,
  },
  {
    id: 'question.review',
    category: 'Questions',
    label: 'Review questions',
    scope: RoleScope.academy,
  },

  // Question banks / questions (platform-owned, Milestone 07)
  {
    id: 'question_bank.manage',
    category: 'Question banks',
    label: 'Manage platform-owned question banks',
    scope: RoleScope.platform,
  },
  {
    id: 'question.manage',
    category: 'Questions',
    label: 'Manage and review platform-owned questions',
    scope: RoleScope.platform,
  },

  // Examinations (academy)
  {
    id: 'examination.view',
    category: 'Examinations',
    label: 'View examinations',
    scope: RoleScope.academy,
  },
  {
    id: 'examination.create',
    category: 'Examinations',
    label: 'Create examinations',
    scope: RoleScope.academy,
  },
  {
    id: 'exam.manage',
    category: 'Examinations',
    label: 'Manage examinations',
    scope: RoleScope.academy,
  },
  {
    id: 'examination.publish',
    category: 'Examinations',
    label: 'Publish examinations',
    scope: RoleScope.academy,
  },
  {
    id: 'exam.grade',
    category: 'Examinations',
    label: 'Grade examinations',
    scope: RoleScope.academy,
  },

  // Results (academy) — Milestone 10
  {
    id: 'result.view',
    category: 'Results',
    label: 'View candidate examination results',
    scope: RoleScope.academy,
  },
  {
    id: 'result.evaluate',
    category: 'Results',
    label: 'Enter manual evaluation marks and initiate re-evaluation',
    scope: RoleScope.academy,
  },
  {
    id: 'result.release',
    category: 'Results',
    label: 'Approve, release or withhold examination results',
    scope: RoleScope.academy,
  },

  // Team / org settings (academy)
  { id: 'team.view', category: 'Team', label: 'View academy team', scope: RoleScope.academy },
  { id: 'team.manage', category: 'Team', label: 'Manage academy team', scope: RoleScope.academy },
  // Milestone 05 §6/§7/§11/§13/§14 — not in RBAC_DESIGN.md §2, which only
  // lists `org.settings` (write). Every profile/workspace/settings/staff/
  // dashboard/audit *read* endpoint this milestone adds needs its own
  // permission, distinct from the write one, mirroring the existing
  // `team.view`/`team.manage` read/write split rather than reusing
  // `org.settings` for reads too.
  {
    id: 'org.view',
    category: 'Org settings',
    label: 'View academy profile, workspace, settings and staff',
    scope: RoleScope.academy,
  },
  {
    id: 'org.settings',
    category: 'Org settings',
    label: 'Manage academy org settings',
    scope: RoleScope.academy,
  },
  {
    id: 'subscription.view',
    category: 'Subscription',
    label: "View the academy's own subscription, entitlements and usage",
    scope: RoleScope.academy,
  },

  // Candidates (academy-assisted view)
  {
    id: 'candidate.manage',
    category: 'Candidates',
    label: 'Support/academy-assisted candidate view',
    scope: RoleScope.academy,
  },

  // Candidate self-service (Milestone 09 §6/§12 — the Candidate role's own
  // permissions, left unpopulated since Milestone 03 per that role's note).
  {
    id: 'candidate.profile.manage',
    category: 'Candidates',
    label: "Manage one's own Candidate profile",
    scope: RoleScope.candidate,
  },
  {
    id: 'exam.attempt',
    category: 'Candidates',
    label: 'Enroll in, take, and submit an examination as a Candidate',
    scope: RoleScope.candidate,
  },
  {
    id: 'candidate.purchase.manage',
    category: 'Candidates',
    label: "Check out and view one's own orders, payments and invoices",
    scope: RoleScope.candidate,
  },

  // Marketplace / finance (academy)
  {
    id: 'mkt.view',
    category: 'Marketplace',
    label: 'View marketplace listings',
    scope: RoleScope.academy,
  },
  {
    id: 'mkt.manage',
    category: 'Marketplace',
    label: 'Manage marketplace listings',
    scope: RoleScope.academy,
  },
  {
    id: 'fin.view',
    category: 'Finance (academy)',
    label: 'View academy finances',
    scope: RoleScope.academy,
  },
  {
    id: 'fin.manage',
    category: 'Finance (academy)',
    label: 'Manage academy finances',
    scope: RoleScope.academy,
  },

  // Finance (platform)
  {
    id: 'financial.view',
    category: 'Finance (platform)',
    label: 'View platform finances',
    scope: RoleScope.platform,
  },
  {
    id: 'financial.manage',
    category: 'Finance (platform)',
    label: 'Manage platform finances',
    scope: RoleScope.platform,
  },
  {
    id: 'plan.manage',
    category: 'Finance (platform)',
    label: 'Manage subscription plans',
    scope: RoleScope.platform,
  },

  // Analytics (academy)
  {
    id: 'an.view',
    category: 'Analytics',
    label: 'View academy analytics',
    scope: RoleScope.academy,
  },
  {
    id: 'reports.view',
    category: 'Analytics',
    label: 'View academy reports',
    scope: RoleScope.academy,
  },

  // Moderation (platform)
  {
    id: 'moderation.manage',
    category: 'Moderation',
    label: 'Manage moderation queue',
    scope: RoleScope.platform,
  },

  // Milestone 04 §7/§11 — global user management additions, also not in
  // RBAC_DESIGN.md §2 (predates this milestone's bulk-import and
  // dedicated audit-query capabilities).
  {
    id: 'user.bulk_import',
    category: 'Users',
    label: 'Bulk-create/invite users from a CSV import',
    scope: RoleScope.platform,
  },
  {
    id: 'audit.view',
    category: 'Audit',
    label: 'Query the platform-wide administrative audit trail',
    scope: RoleScope.platform,
  },

  // Corporate (14 permissions, carried forward from the frontend). Prefixed
  // `corp.` here, unlike RBAC_DESIGN.md §2's literal strings, because that
  // table reuses `org.settings` for both Academy and Corporate — impossible
  // under this schema, where `permissions.id` is the primary key and must
  // be globally unique with exactly one scope. A documented deviation, not
  // an oversight; see MILESTONE_03_REPORT.md.
  {
    id: 'corp.org.settings',
    category: 'Corporate',
    label: 'Manage corporate org settings',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.admins',
    category: 'Corporate',
    label: 'Manage corporate admins',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.emp.view',
    category: 'Corporate',
    label: 'View corporate employees',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.emp.manage',
    category: 'Corporate',
    label: 'Manage corporate employees',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.dept.manage',
    category: 'Corporate',
    label: 'Manage corporate departments',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.buy',
    category: 'Corporate',
    label: 'Purchase entitlements',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.assign',
    category: 'Corporate',
    label: 'Assign entitlements to employees',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.campaign',
    category: 'Corporate',
    label: 'Manage training campaigns',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.monitor',
    category: 'Corporate',
    label: 'Monitor training progress',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.analytics',
    category: 'Corporate',
    label: 'View corporate analytics',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.reports',
    category: 'Corporate',
    label: 'View corporate reports',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.fin.view',
    category: 'Corporate',
    label: 'View corporate finances',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.fin.manage',
    category: 'Corporate',
    label: 'Manage corporate finances',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.audit',
    category: 'Corporate',
    label: 'View corporate audit trail',
    scope: RoleScope.corporate,
  },
  {
    id: 'corp.subscription.view',
    category: 'Corporate',
    label: "View the corporate account's own subscription, entitlements and usage",
    scope: RoleScope.corporate,
  },

  // Milestone 14 — AI Blueprint Discovery and AI Integration. `ai.use`
  // gates every AI-feature-initiating action (create a blueprint
  // discovery request, upload a source document, request blueprint
  // analysis, request question generation, request quality review,
  // request evaluation assist, accept/modify/reject one's own evaluation
  // suggestion) — the same broad-verb convention as `academy.manage`/
  // `question.manage`. `ai.review` is the separate "authorized reviewer"
  // permission brief §5.4 requires for blueprint draft approve/reject and
  // analysis/quality-review finding decisions — kept distinct from
  // `ai.use` so an author/requester is not automatically an approver.
  {
    id: 'ai.use',
    category: 'AI',
    label:
      'Use AI-assisted blueprint discovery, question generation, quality review and evaluation assist',
    scope: RoleScope.academy,
  },
  {
    id: 'ai.review',
    category: 'AI',
    label: 'Approve/reject AI-generated blueprint drafts and review findings',
    scope: RoleScope.academy,
  },
  {
    id: 'ai.prompt_template.manage',
    category: 'AI',
    label: 'Manage AI prompt templates',
    scope: RoleScope.platform,
  },
  {
    id: 'ai.usage.view',
    category: 'AI',
    label: 'View AI usage, job and cost records across the platform',
    scope: RoleScope.platform,
  },

  // Milestone 15 Part A — Notifications. `an.view`/`corp.analytics`
  // (Analytics section above) were already seeded in Milestone 03,
  // anticipating this milestone's Academy/Corporate analytics exactly —
  // confirmed unused by any controller before this milestone; no new
  // academy/corporate-scope permission was needed for Part B. Candidate
  // analytics is self-service, gated by authentication alone (mirrors
  // `GET /me/notifications`), needing no permission at all.
  {
    id: 'notification.template.manage',
    category: 'Notifications',
    label: 'Manage centralized notification templates',
    scope: RoleScope.platform,
  },
  {
    id: 'analytics.view',
    category: 'Analytics',
    label: 'View platform-wide analytics',
    scope: RoleScope.platform,
  },

  // Milestone 15 Part C — External Integrations.
  {
    id: 'webhook.manage',
    category: 'Integrations',
    label: 'Manage academy outbound webhook subscriptions',
    scope: RoleScope.academy,
  },
  {
    id: 'corp.webhook.manage',
    category: 'Integrations',
    label: 'Manage corporate outbound webhook subscriptions',
    scope: RoleScope.corporate,
  },
  {
    id: 'integration.manage',
    category: 'Integrations',
    label: 'Manage platform-wide external integrations and outbound webhooks',
    scope: RoleScope.platform,
  },
] as const;
