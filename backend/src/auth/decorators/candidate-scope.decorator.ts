import { SetMetadata } from '@nestjs/common';

export const CANDIDATE_SCOPE_KEY = 'candidateScope';

/**
 * Milestone 09. The Candidate role (`roles.catalogue.ts`'s `CANDIDATE_ROLE`)
 * is auto-granted to every user at JIT provisioning (Milestone 03 §9) but,
 * until this milestone, had no permission strings and no way for
 * `PermissionGuard` to ever resolve it — `PermissionsService.scopeOf`
 * only ever produced `academy`/`corporate`/`platform`. Candidate-facing
 * routes are flat (`/examinations/:id/enroll`, `/sessions/:id`, ...), with
 * no `:academyId`/`:corporateId` path segment to resolve a tenant from, so
 * there is no implicit way to tell `PermissionGuard` "resolve this caller's
 * candidate-scope permissions instead." This decorator is that explicit
 * signal — mirrors `@AllowCrossTenant()`'s role for platform-scope routes.
 */
export const CandidateScope = (): MethodDecorator & ClassDecorator =>
  SetMetadata(CANDIDATE_SCOPE_KEY, true);
