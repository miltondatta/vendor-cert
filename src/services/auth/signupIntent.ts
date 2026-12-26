/* Authentication Audit, Keycloak-alignment follow-up — carries the user's
   Candidate / Company-Academy signup choice across the full-page redirect
   to Keycloak's hosted registration form and back. sessionStorage survives
   that same-tab round trip; it is read exactly once (take, not get) so a
   stale value can never be replayed on a later, unrelated sign-in. */
export type SignupIntentType = 'candidate' | 'company_academy';

const KEY = 'vcs.signup.intent';

export function setSignupIntent(type: SignupIntentType): void {
  sessionStorage.setItem(KEY, type);
}

export function takeSignupIntent(): SignupIntentType | null {
  const value = sessionStorage.getItem(KEY);
  if (value !== 'candidate' && value !== 'company_academy') return null;
  sessionStorage.removeItem(KEY);
  return value;
}
