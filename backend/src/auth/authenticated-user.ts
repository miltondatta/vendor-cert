/** The caller identity AuthGuard attaches to `request.user` after verifying the JWT and syncing the local User row. Never carries roles/permissions from the token itself — those are always resolved server-side per request. */
export interface AuthenticatedUser {
  id: string;
  authProviderId: string;
  email: string;
  firstName?: string;
  lastName?: string;
}
