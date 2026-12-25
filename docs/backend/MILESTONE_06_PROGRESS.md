# Milestone 06 Progress — Certification Authority and Certification Catalog Management

Status: **complete, pending the user's review and approval** (2026-12-25). Not committed (per the
brief's execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`. The preceding Milestone 05 brief was implemented, verified
      and documented in full; the user's act of sending this Milestone 06 brief (with no accompanying
      free-text words of its own) was treated as implicit approval of Milestone 05, per Auto Mode's
      "make the reasonable call and keep going" guidance — flagged explicitly to the user, not
      silently assumed.
- [x] Pre-implementation verification (brief §4): PostgreSQL reachable via `@prisma/client`
      (`APP_ADMIN_DATABASE_URL`), Redis reachable via `ioredis` ping, Keycloak's master realm
      reachable via the OIDC discovery endpoint. No infrastructure interruption occurred at any point
      in this milestone.
- [x] Reviewed `DATABASE_DESIGN.md` §2 in full, `permissions.catalogue.ts`, `roles.catalogue.ts`,
      `RBAC_DESIGN.md` §2, `permission.guard.ts`, `BACKEND_MILESTONE_PLAN.md`'s own "M04" scope, and
      grepped the whole schema and every `docs/backend/*.md` file for any existing Certification/
      Authority/taxonomy/"association" entity before writing any code — none existed, confirming a
      clean slate for this domain and the brief-vs-design-doc gap documented in
      `MILESTONE_06_REPORT.md` §1.
- [x] Resolved the two open design questions from the research phase: broadened `certification.manage`
      (platform scope, id/grants unchanged) to also cover platform-owned catalog writes; designed a
      new `AcademyCertificationAssociation` entity (no such entity existed to literally reuse).
- [x] `prisma/schema.prisma`: new enums (`CertificationAuthorityStatus`, `CertificationAuthorityType`,
      `CertificationOwnerType`, `CertificationStatus`, `AcademyCertificationAssociationStatus`); new
      models `CertificationAuthority`, `Industry`, `Category`, `CertificationLevel`, `Certification`,
      `AcademyCertificationAssociation`. `npx prisma validate` clean.
- [x] Migration `20261225050150_certification_management` generated, hand-edited to add the
      ownership `CHECK` constraint, the partial unique index on platform certification codes, the
      association-target trigger, RLS enable/force + policies for `certifications` and
      `academy_certification_associations`, and `app_user`/`app_admin` grants on every new table
      (both roles together, from the start — applying the lesson Milestone 05 learned the hard way).
      Applied via `prisma migrate deploy`.
- [x] `permissions.catalogue.ts`: broadened `certification.manage`'s label/category (id unchanged).
      `roles.catalogue.ts`: added `certification.view`/`.create` to Academy Manager's explicit list.
      Seed re-run and confirmed idempotent: 61 permissions unchanged; new taxonomy/authority seed data
      (1 industry, 9 certification categories, 6 certification levels, 7 certification authorities).
- [x] New `src/modules/platform-governance/` implementation, replacing the Milestone 02 placeholder:
      `CertificationAuthoritiesService`/`Controller`, `TaxonomyService`/`Controller`,
      `CertificationsService` (shared by the public `CertificationsController` and the
      `certification.manage`-gated `PlatformAdminCertificationsController`),
      `AcademyCertificationsService`/`Controller`, `AcademyCertificationAssociationsService`/
      `Controller`. No module-import change needed in `app.module.ts` beyond an updated comment
      (`PlatformGovernanceModule` was already imported since Milestone 02).
- [x] Full verification: `tsc --noEmit`, `lint`, `build` all clean on the first attempt;
      `format:check` clean after one `npm run format` pass.
- [x] `npm run test`: **65 passed, 1 skipped** (pre-existing Testcontainers spec, Docker not running —
      unrelated). New: `test/integration/certification-tenant-isolation.spec.ts` (11 tests) — real
      RLS proof for `certifications`/`academy_certification_associations`, the ownership `CHECK`
      constraint, the partial unique index, and the association-target trigger.
- [x] `npm run test:e2e`: **43 passed**. New: `test/e2e/certification-management.e2e-spec.ts`
      (13 tests) — public catalog browse (authenticated, no specific permission), Candidate-only
      rejection on writes, the full platform certification lifecycle including the draft-is-invisible-
      until-activated and archived-is-terminal checks, Academy-owned certification CRUD +
      cross-Academy 404, and the full association cycle including history surviving a removal.
- [x] Manual live boot smoke test (`npm run start:dev` against real Postgres/Redis): every new route
      mapped correctly (including literal-before-dynamic route ordering), app started cleanly,
      `/api/v1/health` returned 200, an unauthenticated request to `/api/v1/certification-authorities`
      returned 401 (proving public-browse routes are authenticated, not `@Public()`). Server
      processes identified via PowerShell and stopped afterward.
- [x] `docs/backend/MILESTONE_06_REPORT.md` written (full detail on every design decision and
      deviation, the database/migration changes, module architecture, endpoint inventory, security/
      tenant-isolation notes, and test results).
- [x] This progress file written.

## Pending

- [ ] Update `docs/backend/README.md`'s milestone index and `backend/README.md` to reference
      Milestone 06 — next action, see below.
- [ ] Present the final summary to the user and **stop for explicit review/approval** — per the
      brief's own closing instruction, Milestone 07 must not be auto-started.

## Known limitations (by design — see MILESTONE_06_REPORT.md §8 for full detail)

- `certification_templates`/AI Blueprint Discovery stays fully deferred to its own future milestone.
- No write API exists for `industries`/`categories`/`certification_levels` in this milestone;
  `taxonomy.manage` stays seeded but unused by any route.
- Certification search uses Prisma's ordinary `contains`/`ILIKE` filtering, not a dedicated full-text
  index — acceptable at this milestone's data volume.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed in this milestone (per standing instruction).
- PostgreSQL/Redis/Keycloak: all reachable, same shared dev infra used throughout M02–M05. No outage
  occurred during this milestone.
- Migrations applied through `20261225050150_certification_management` (10 total).

## EXACT RESUME INSTRUCTIONS

If a new session must resume this work with no other context:

1. Confirm branch: `git -C D:\vendor-cert branch --show-current` → must be `backend`.
2. Confirm infra: source `D:\vendor-cert\.env`, then check PostgreSQL (`npx prisma validate` in
   `backend/`, or `prisma migrate status`), Redis (`ioredis` ping), Keycloak (`curl
   $KEYCLOAK_URL/realms/master/.well-known/openid-configuration`).
3. All Milestone 06 implementation work described above is **finished and verified** — there is no
   half-done code to pick back up. The only remaining steps are the two "Pending" items above: update
   the two README milestone indexes, then give the user the final summary and stop.
4. Do **not** start Milestone 07 until the user explicitly approves Milestone 06 and sends that brief.
5. Do not commit anything unless the user explicitly asks.
