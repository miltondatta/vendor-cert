/* What the backend reports about Keycloak after an account change. */
export type IdentityProviderOutcome = 'confirmed' | 'pending' | 'no_identity' | 'not_connected';

/** Success wording only for `confirmed`: nothing else may read as if Keycloak had done it. */
export const OUTCOME: Record<IdentityProviderOutcome, { tone: 'success' | 'warning' | 'info'; text: string }> = {
  confirmed: { tone: 'success', text: 'VCS applied it and Keycloak confirmed.' },
  pending: { tone: 'warning', text: 'VCS applied it. Keycloak has not confirmed yet; VCS keeps retrying.' },
  no_identity: { tone: 'info', text: 'VCS applied it. This person has never signed in, so Keycloak had nothing to change.' },
  not_connected: { tone: 'warning', text: 'VCS applied it, but it is not connected to Keycloak administration, so nothing changed in Keycloak.' },
};

export type AccountSession = { ipAddress: string | null; startedAt: string | null; lastAccessAt: string | null; applications: string[]; current: boolean };
/** `connected: false` means unknown, not "none". */
export type AccountSecurityInfo = { connected: boolean; sessions: AccountSession[] | null; passwordSetAt: string | null };

export const dateTime = (iso: string | null, none = 'Not recorded') =>
  iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : none;
