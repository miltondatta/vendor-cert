import type { Request } from 'express';
import type { AuthenticatedUser } from './authenticated-user';
import type { AuthorizationContext } from './authorization-context';

export interface RequestWithUser extends Request {
  user: AuthenticatedUser;
  /** Roles from the verified token, set by AuthGuard. Decides access only with AUTHORIZATION_SOURCE=keycloak — see PermissionsService. */
  authorization?: AuthorizationContext;
  /** Keycloak session the token belongs to (`sid`). */
  sessionId?: string;
}
