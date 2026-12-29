/* The token of an emailed invitation link (/invitations#token=…). It is taken out of the address bar at once and
   kept for this tab only, so that it survives the trip to Keycloak and back. */
export const INVITATIONS_PATH = '/invitations';
const KEY = 'vcs:invitation-token';

export function keepInvitationToken(): void {
  if (window.location.pathname !== INVITATIONS_PATH) return;
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (!token) return;
  try { sessionStorage.setItem(KEY, token); } catch { return; }
  window.history.replaceState(null, '', INVITATIONS_PATH);
}
export const invitationToken = (): string | null => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const clearInvitationToken = (): void => { try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ } };
