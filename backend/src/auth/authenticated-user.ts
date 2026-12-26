/** The caller identity AuthGuard attaches to `request.user` after verifying the JWT and syncing the local User row. Never carries roles/permissions from the token itself — those are always resolved server-side per request. */
export interface AuthenticatedUser {
  id: string;
  authProviderId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  /** The signup choice recorded at `POST /me/registration-intent`, if any — business/onboarding-routing only, never an authorization source (see `docs/KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` §14.1). */
  registrationType?: 'candidate' | 'company_academy' | null;
}
