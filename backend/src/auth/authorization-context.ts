/**
 * What a *verified* Keycloak token says about its holder's roles, already
 * matched against the VCS role catalogue. Role values are catalogue names
 * (`SystemRoleDefinition.name`); anything the catalogue does not know has
 * been dropped. Holds assignments only — account, membership and
 * organization state live in PostgreSQL and are checked separately, and
 * can only restrict what is described here.
 */
export interface AuthorizationContext {
  readonly subject: string;
  readonly platformRoles: ReadonlySet<string>;
  readonly isCandidate: boolean;
  /** academyId → role names held in exactly that academy. */
  readonly academies: ReadonlyMap<string, ReadonlySet<string>>;
  /** corporateId → role names held in exactly that corporate. */
  readonly corporates: ReadonlyMap<string, ReadonlySet<string>>;
  readonly issues: readonly ClaimIssue[];
}

/** Why part of a token's role data was ignored. Codes only — never the offending value, which is untrusted input. */
export type ClaimIssue =
  | 'audience_not_granted'
  | 'realm_roles_missing'
  | 'realm_roles_malformed'
  | 'groups_missing'
  | 'groups_malformed'
  | 'group_path_malformed'
  | 'group_role_unknown';

/** The one organization (or platform/candidate scope) a request targets. */
export interface PermissionScope {
  academyId?: string;
  corporateId?: string;
  /** Milestone 09 — resolve the caller's candidate-scope role instead of platform scope. See `CandidateScope()`'s doc comment. */
  candidate?: boolean;
}
