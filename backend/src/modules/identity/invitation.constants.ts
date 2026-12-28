export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Rows created before `invitation_expires_at` existed are measured from their creation. */
export function invitationExpired(row: {
  invitationExpiresAt: Date | null;
  createdAt: Date;
}): boolean {
  const expiresAt =
    row.invitationExpiresAt?.getTime() ?? row.createdAt.getTime() + INVITATION_TTL_MS;
  return expiresAt <= Date.now();
}
