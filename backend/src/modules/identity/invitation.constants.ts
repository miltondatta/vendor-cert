const HOUR_MS = 60 * 60 * 1000;
export const DEFAULT_INVITATION_TTL_HOURS = 7 * 24;
/** Also the lifetime of the account-setup link Keycloak sends. */
export const INVITATION_TTL_MS = DEFAULT_INVITATION_TTL_HOURS * HOUR_MS;

/** ORGANIZATION_INVITATION_TTL_HOURS, checked at startup by env.validation.ts. */
export const invitationTtlMs = (): number =>
  Number(process.env.ORGANIZATION_INVITATION_TTL_HOURS || DEFAULT_INVITATION_TTL_HOURS) * HOUR_MS;

export const newInvitationExpiry = (): Date => new Date(Date.now() + invitationTtlMs());

/** Rows created before `invitation_expires_at` existed are measured from their creation. */
export function invitationExpired(row: {
  invitationExpiresAt: Date | null;
  createdAt: Date;
}): boolean {
  const expiresAt =
    row.invitationExpiresAt?.getTime() ?? row.createdAt.getTime() + INVITATION_TTL_MS;
  return expiresAt <= Date.now();
}
