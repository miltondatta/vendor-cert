/* Authentication Audit, Part C/E — renders the real sign-in gate for any
   visitor without a valid Keycloak session, and only loads the
   application (data layer + VcsApp) once a real session exists. No
   application route or data is reachable before this resolves to
   'authenticated'. */
import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { AuthProvider, useRealAuth } from '@/services/auth/AuthProvider';
import { AccountDeniedScreen, AuthLoading, AuthUnavailableScreen, SignInScreen } from '@/services/auth/AuthGate';
import { ApplicantPortal } from '@/features/organization-applications/ApplicantPortal';
import { InvitationsPage } from '@/features/organization-members/InvitationsPage';
import { INVITATIONS_PATH, keepInvitationToken } from '@/features/organization-members/invitationLink';
import { CALLBACK_PATH } from '@/services/auth/oidc';
import { accessFor, type Access } from '@/services/auth/access';
import type { Me } from '@/services/auth/AuthProvider';
import type { VcsAppProps } from '@/app/App';

/** The former role screen. Its links now open Role & Permission Management. */
if (window.location.pathname === '/admin/real-roles') window.history.replaceState(null, '', '/admin/roles');
keepInvitationToken();
/** Applying for an organization, and following the application. */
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
  const onOrgApplicationPath = window.location.pathname === ORGANIZATION_APPLICATION_PATH;
  const onInvitationsPath = window.location.pathname === INVITATIONS_PATH;
  const hasNoOrganizationYet = (contexts?.academies.length ?? 0) === 0 && (contexts?.corporates.length ?? 0) === 0;
  const showOrgNudge =
    status === 'authenticated' &&
    me?.registrationType === 'company_academy' &&
    hasNoOrganizationYet &&
    !nudgeSkipped &&
    !onOrgApplicationPath &&
    !onInvitationsPath;
  const modules = useApplicationModules(
    status === 'authenticated' && !onOrgApplicationPath && !onInvitationsPath && !showOrgNudge,
    me,
    access,
  );

  if (status === 'loading' || status === 'callback') {
    return <AuthLoading label={window.location.pathname === CALLBACK_PATH ? 'Completing sign-in…' : 'Checking your session…'} />;
  }
  if (status === 'unavailable') return <AuthUnavailableScreen onRetry={retry} />;
  if (status === 'denied') return <AccountDeniedScreen />;
  if (status === 'unauthenticated') return <SignInScreen />;

  if (onInvitationsPath) return <InvitationsPage />;
  if (onOrgApplicationPath) return <ApplicantPortal leaveLabel="Back to VCS" onLeave={() => window.location.assign('/')} />;
  if (showOrgNudge) {
    return (
      <ApplicantPortal
        leaveLabel="Skip for now — continue as Candidate"
        onLeave={() => {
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
