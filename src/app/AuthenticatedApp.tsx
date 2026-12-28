/* Authentication Audit, Part C/E — renders the real sign-in gate for any
   visitor without a valid Keycloak session, and only loads the
   application (data layer + VcsApp) once a real session exists. No
   application route or data is reachable before this resolves to
   'authenticated'. */
import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { AuthProvider, useRealAuth } from '@/services/auth/AuthProvider';
import { AccountDeniedScreen, AuthLoading, AuthUnavailableScreen, SignInScreen } from '@/services/auth/AuthGate';
import { SuperAdminRoles } from '@/services/auth/SuperAdminRoles';
import { OrganizationApplication } from '@/services/auth/OrganizationApplication';
import { CALLBACK_PATH } from '@/services/auth/oidc';
import { accessFor, type Access } from '@/services/auth/access';
import type { Me } from '@/services/auth/AuthProvider';
import type { VcsAppProps } from '@/app/App';

/** A real, backend-wired screen reached outside the workspaces' own routing — see SuperAdminRoles.tsx. */
const SUPER_ADMIN_ROLES_PATH = '/admin/real-roles';
/** Self-service organization application — see OrganizationApplication.tsx. */
const ORGANIZATION_APPLICATION_PATH = '/apply/organization';
const SKIPPED_ORG_NUDGE_KEY = 'vcs.signup.orgNudgeSkipped';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; VcsApp: ComponentType<VcsAppProps> }
  | { kind: 'error'; error: unknown };

/** Loads the data, puts the signed-in account into it, then loads the application (whose modules read the data once). */
function useApplicationModules(enabled: boolean, me: Me | null, access: Access | null): LoadState {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  useEffect(() => {
    if (!enabled || !me || !access) return;
    let cancelled = false;
    Promise.all([import('@/services/dataInitialization'), import('@/services/auth/identity')])
      .then(([{ initializeDemoData }, { applyIdentity }]) => initializeDemoData().then(() => applyIdentity(me, access)))
      .then(() => import('@/app/App'))
      .then(({ VcsApp }) => { if (!cancelled) setState({ kind: 'ready', VcsApp }); })
      .catch((error: unknown) => { if (!cancelled) setState({ kind: 'error', error }); });
    return () => { cancelled = true; };
  }, [enabled, me, access]);
  return state;
}

function Gate() {
  const { status, retry, me, contexts, logout } = useRealAuth();
  const access = useMemo(() => (contexts ? accessFor(contexts) : null), [contexts]);
  const [nudgeSkipped, setNudgeSkipped] = useState(() => sessionStorage.getItem(SKIPPED_ORG_NUDGE_KEY) === '1');
  const onRolesAdminPath = window.location.pathname === SUPER_ADMIN_ROLES_PATH;
  const onOrgApplicationPath = window.location.pathname === ORGANIZATION_APPLICATION_PATH;
  const hasNoOrganizationYet = (contexts?.academies.length ?? 0) === 0 && (contexts?.corporates.length ?? 0) === 0;
  const showOrgNudge =
    status === 'authenticated' &&
    me?.registrationType === 'company_academy' &&
    hasNoOrganizationYet &&
    !nudgeSkipped &&
    !onRolesAdminPath &&
    !onOrgApplicationPath;
  const modules = useApplicationModules(
    status === 'authenticated' && !onRolesAdminPath && !onOrgApplicationPath && !showOrgNudge,
    me,
    access,
  );

  if (status === 'loading' || status === 'callback') {
    return <AuthLoading label={window.location.pathname === CALLBACK_PATH ? 'Completing sign-in…' : 'Checking your session…'} />;
  }
  if (status === 'unavailable') return <AuthUnavailableScreen onRetry={retry} />;
  if (status === 'denied') return <AccountDeniedScreen />;
  if (status === 'unauthenticated') return <SignInScreen />;

  if (onRolesAdminPath) return <SuperAdminRoles />;
  if (onOrgApplicationPath) return <OrganizationApplication skipLabel="Back to my workspace" onSkip={() => window.location.assign('/')} />;
  if (showOrgNudge) {
    return (
      <OrganizationApplication
        onSkip={() => {
          sessionStorage.setItem(SKIPPED_ORG_NUDGE_KEY, '1');
          setNudgeSkipped(true);
        }}
      />
    );
  }

  if (modules.kind === 'loading' || !me || !access) return <AuthLoading label="Opening your workspace…" />;
  if (modules.kind === 'error') {
    const message = modules.error instanceof Error ? modules.error.message : 'Unknown error.';
    return <AuthLoading label={`The application could not be loaded: ${message}`} />;
  }
  const { VcsApp } = modules;
  return <VcsApp me={me} access={access} signOut={logout} />;
}

export function AuthenticatedApp() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
