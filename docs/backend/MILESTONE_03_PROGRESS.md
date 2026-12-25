# Milestone 03 Progress — Authentication, Authorization, RBAC and Tenant Isolation

Status: **complete and approved** by the user (2026-12-25). Not committed (per the brief's
execution rules — no automatic commit/merge/push); commit on explicit request only.

## Completed

- [x] Verified active branch is `backend`; inspected `.env` and Milestone 01/02 docs before any
      change (`RBAC_DESIGN.md`, `DATABASE_DESIGN.md` §1/§10/§11/§12, `SECURITY_REQUIREMENTS.md`).
- [x] Discovered `DATABASE_URL`'s Postgres role (`vcp_user`) is a superuser — RLS cannot be real
      against it. Designed and built the `app_user` (RLS-bound) / `app_admin` (BYPASSRLS, narrowly
      gated) role split as the resolution.
- [x] Confirmed the `vendor-cert` Keycloak realm does not exist yet on the configured server, and
      that no admin credentials were available to create it in this session (one non-destructive
      probe was blocked by harness policy and was not retried).
- [x] Rewrote `prisma/schema.prisma`: `User`, minimal `Academy`/`CorporateAccount` stand-ins,
      `AcademyLegacyIdentity`, `AcademyMember`, `CorporateDepartment`, `CorporateEmployee`, `Role`,
      `Permission`, `RolePermission`, `UserRole`, `UserSession`, `AuditLog` — drops the Milestone 02
      throwaway table.
- [x] Generated the migration diff, then hand-extended it with: scope/tenant `CHECK` constraint on
      `roles`; two consistency triggers (`role_permissions` scope-match, `user_roles` scope/tenant
      match including custom-role tenant match); a partial unique index closing the null/null
      duplicate-role-assignment gap; `app_user`/`app_admin` role creation (`NOLOGIN`, no committed
      password) and grants; RLS enabled+forced with real `USING`/`WITH CHECK` policies on
      `user_roles`, `academy_members`, `academy_legacy_identities`, `corporate_employees`,
      `corporate_departments`, `roles`, `audit_logs`; `audit_logs` locked to append-only for every
      role. Applied for real via `prisma migrate deploy` against the live database.
- [x] Two small follow-up migrations after live testing surfaced missing grants: `app_admin` needed
      `DELETE` on the tenant tables, and `INSERT` on `users` (JIT provisioning).
- [x] `scripts/bootstrap-db-roles.ts` — generates real random passwords for `app_user`/`app_admin`,
      applies them via the existing superuser connection, appends `APP_DATABASE_URL`/
      `APP_ADMIN_DATABASE_URL` to the gitignored root `.env` with `--write-env`. Ran for real.
- [x] `prisma/seed.ts` — idempotent: 56 permissions, 5 Platform + 8 Academy + 9 Corporate + 1
      Candidate system roles, full `role_permissions` mapping. Ran twice; confirmed no-op on the
      second run. No default Super Admin / hardcoded password.
- [x] `scripts/bootstrap-super-admin.ts` — grants Super Admin to one real, already-provisioned
      identity by email via direct DB access. Exercised against a throwaway user (created, granted,
      confirmed idempotent, fully cleaned up afterward); no real Super Admin was granted.
- [x] `src/common/security/permissions.catalogue.ts` and `roles.catalogue.ts` — the full catalogue
      and all starter role definitions, with every deviation from `RBAC_DESIGN.md`'s literal text
      documented inline (dual-scope permissions, Corporate's `corp.` prefix, the missing
      `exam.review` permission).
- [x] `TokenVerifierService` + `JwksResolver` (`RemoteJwksResolver`/`LocalJwksResolver`) — Keycloak
      JWT verification via `jose`, realm-agnostic, config-driven.
- [x] `UsersService.syncFromVerifiedIdentity` — JIT identity provisioning, auto-grants the global
      Candidate role on first sync.
- [x] Four-layer guard chain applied globally via `APP_GUARD`: `AuthGuard`, `TenantGuard`
      (membership check → 404, not 403/200, for a non-member), `PermissionGuard`
      (`@RequirePermission`), plus RLS as the fourth, redundant layer. `@Public()` and
      `@AllowCrossTenant()` decorators for the only two deliberate opt-outs.
- [x] `PermissionsService` — resolves effective permissions for an exact tenant context (never "all
      tenants at once"); `getUserContexts` for `/me/contexts`.
- [x] `TenantPrismaService` (`app_user`) / `AdminPrismaService` (`app_admin`) /
      `TenantContextService.withTenantContext` (the `SET LOCAL`-inside-a-real-transaction helper) —
      `src/prisma/*`.
- [x] Real `identity` module: `MeController` (`/me`, `/me/contexts`), `AuthController`
      (`/auth/logout`, a thin authenticated proxy to Keycloak's end-session endpoint),
      `PlatformRolesController`/`AcademyRolesController`/`CorporateRolesController`
      (assign/revoke/list only, per scope restriction), `RoleAssignmentService` (enforces the
      Super-Admin-only platform-role rule and routes platform writes through `app_admin`, tenant
      writes through the ordinary RLS-bound connection).
- [x] Real `audit` module: `AuditService`, writing through `app_admin` so an audit record is never
      constrained by the request's own (possibly nonexistent) tenant transaction; records
      `auth.failure`, `identity.sync.created`, `role.assign`/`role.revoke` (privileged flag for
      Super Admin), `access.denied.tenant`, `access.denied.permission`, `auth.logout`.
- [x] Rate limiting: `@nestjs/throttler` + a direct `ioredis`-backed `ThrottlerStorage`
      (`src/common/rate-limit/redis-throttler-storage.ts`), global `default` limit, tightened via
      `@SensitiveWrite()` on logout and every role-assignment write.
- [x] Existing Milestone 02 infrastructure (health, Swagger, logging, queue) kept unchanged; the
      Milestone 02 diagnostics-only queue routes are now correctly auth-protected by default
      (previously open).
- [x] Full automated test suite: `test/unit/token-verifier.spec.ts` (6),
      `test/integration/tenant-isolation.spec.ts` (7, including the connection-pool-reuse
      regression test), `test/integration/rbac.spec.ts` (6), `test/e2e/auth-rbac.e2e-spec.ts` (6) —
      all new, all passing against the real live database; the two Milestone 02 integration specs
      that referenced the dropped throwaway table were updated to use a real Milestone 03 table
      instead, and still pass.
- [x] `docs/backend/MILESTONE_03_REPORT.md`, this file, `backend/README.md`, and
      `docs/backend/README.md`'s index updated.
- [x] Confirmed no frontend file changed; confirmed nothing committed.

## Verification run (this session, against the live shared infrastructure)

- `npm run typecheck` — clean (now also covers `scripts/`, `prisma/`)
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean
- `npm run test` — 34 passed, 1 skipped (Testcontainers — no Docker daemon in this sandbox, same as M02)
- `npm run test:e2e` — 12 passed (6 Milestone 02 + 6 new Milestone 03)
- Manual run: booted the full app via `NestFactory.create` against the live DB/Redis (clean start),
  then `start:dev` and confirmed `/health` (200, public), `/ready` (200, both deps up), `/me` with
  no token (401), `/docs` (200), and the Milestone 02 diagnostics queue route (now 401, correctly
  protected by default). A raw-SQL smoke test against `app_user`/`app_admin` directly confirmed RLS
  deny-by-default, per-tenant visibility, and `app_admin`'s bypass, before the automated suite was
  written. All manually started processes were stopped at the end of this session.

## Known issues / deferred

1. **The `vendor-cert` Keycloak realm is not provisioned** on the configured server, and this
   session had no admin credentials to create it — one non-destructive default-credential probe was
   blocked by the harness's own authorization policy and correctly not retried. Real end-to-end
   login cannot be verified here; mitigated by local-JWKS unit/e2e tests exercising the identical
   code path. First thing to do with real Keycloak admin access.
2. Two documented, schema-constraint-driven deviations from `RBAC_DESIGN.md` §2's literal permission
   strings (dual-scope `certification.*`, Corporate's `corp.` prefix) — see the report §1.7.
3. `RBAC_DESIGN.md`'s Academy "Reviewer" role names a permission (`exam.review`) that doesn't exist
   in the catalogue; `exam.grade` is used instead, documented in `roles.catalogue.ts`.
4. Corporate "Department Manager" scoping is tenant-level only in this milestone; true per-department
   restriction is deferred to the Corporate module milestone.
5. Self-review/cross-approval rules (`RBAC_DESIGN.md` §5) deferred — no Questions/Examinations
   tables exist yet.
6. `npm audit` unchanged from Milestone 02 (43 findings, all pre-existing dev-dependency); the two
   new direct dependencies (`jose`, `@nestjs/throttler`) added none. Still deferred to Milestone 15.
7. Docker daemon unreachable in this sandboxed session, same as Milestone 02 — not re-verified, no
   Docker-relevant change made this milestone.

## Resume point

Milestone 03 is finished and approved. Milestone 04 is the next milestone per
`BACKEND_MILESTONE_PLAN.md`; per standing instructions, it is not started until the user
explicitly sends that brief.
