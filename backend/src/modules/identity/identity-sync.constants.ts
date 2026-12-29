import type { Tenant } from '../../common/security/keycloak-target';

export const IDENTITY_SYNC_QUEUE = 'identity-sync';
/** Repeating job in the same queue: continues unfinished account creations and memberships. */
export const PROVISIONING_SWEEP = 'provisioning-sweep';

/** Names what may differ, never the desired state: the job reads that from PostgreSQL when it runs, so a late retry cannot undo a newer change. */
export interface IdentitySyncJobData {
  userId: string;
  roles: (Tenant & { roleName: string })[];
  /** Organizations whose groups may differ, whichever roles are concerned. */
  organizations?: Tenant[];
  /** Also bring the account's enabled flag into line. */
  account?: boolean;
  /** Also bring first and last name into line. */
  name?: boolean;
  /** Also end the person's Keycloak sessions. */
  endSessions?: boolean;
}

/**
 * What Keycloak said about a change VCS has already committed. Shown to the
 * administrator, so nothing is reported as done in Keycloak before it is.
 * `pending` is being retried; `no_identity` means the person has never
 * signed in, so there is nothing to change yet.
 */
export type IdentityProviderOutcome = 'confirmed' | 'pending' | 'no_identity' | 'not_connected';
