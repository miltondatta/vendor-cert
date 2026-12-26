/* Authentication Audit, Part C/E — renders the real sign-in gate for any
   visitor without a valid Keycloak session, and only loads the
   application (data layer + VcsPrototype) once a real session exists. No
   application route or data is reachable before this resolves to
   'authenticated'. */
import { useEffect, useState, type ComponentType } from 'react';
import { AuthProvider, useRealAuth } from '@/services/auth/AuthProvider';
import { AuthLoading, AuthUnavailableScreen, SignInScreen } from '@/services/auth/AuthGate';
import { SuperAdminRoles } from '@/services/auth/SuperAdminRoles';
import { OrganizationApplication } from '@/services/auth/OrganizationApplication';
import { CALLBACK_PATH } from '@/services/auth/oidc';

/** A real, backend-wired screen reached outside the prototype's own fictional routing — see SuperAdminRoles.tsx. */
const SUPER_ADMIN_ROLES_PATH = '/admin/real-roles';
/** Self-service organization application — see OrganizationApplication.tsx. */
const ORGANIZATION_APPLICATION_PATH = '/apply/organization';
const SKIPPED_ORG_NUDGE_KEY = 'vcs.signup.orgNudgeSkipped';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; VcsPrototype: ComponentType }
  | { kind: 'error'; error: unknown };

/** Mirrors the data-then-app loading main.tsx used before this gate existed, now run only after a real session is confirmed. */
function useApplicationModules(enabled: boolean): LoadState {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    import('@/services/dataInitialization')
      .then(({ initializeDemoData }) => initializeDemoData())
      .then(() => import('@/app/App'))
      .then(({ VcsPrototype }) => { if (!cancelled) setState({ kind: 'ready', VcsPrototype }); })
      .catch((error: unknown) => { if (!cancelled) setState({ kind: 'error', error }); });
    return () => { cancelled = true; };
  }, [enabled]);
  return state;
}

function Gate() {
  const { status, retry, me, contexts } = useRealAuth();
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
  );

  if (status === 'loading' || status === 'callback') {
    return <AuthLoading label={window.location.pathname === CALLBACK_PATH ? 'Completing sign-in…' : 'Checking your session…'} />;
  }
  if (status === 'unavailable') return <AuthUnavailableScreen onRetry={retry} />;
  if (status === 'unauthenticated') return <SignInScreen />;

  if (onRolesAdminPath) return <SuperAdminRoles />;
  if (onOrgApplicationPath) return <OrganizationApplication />;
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

  if (modules.kind === 'loading') return <AuthLoading label="Preparing the sample data…" />;
  if (modules.kind === 'error') {
    const message = modules.error instanceof Error ? modules.error.message : 'Unknown error.';
    return <AuthLoading label={`The application could not be loaded: ${message}`} />;
  }
  const { VcsPrototype } = modules;
  return <VcsPrototype />;
}

export function AuthenticatedApp() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
