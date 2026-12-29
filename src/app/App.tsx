/* VCS application: routing, access and the current workspace.
   Reached only after a real Keycloak sign-in (src/app/AuthenticatedApp.tsx). Which workspaces open, and as what role,
   comes only from the backend's roles for the account (src/services/auth/access.ts); there is no other way in.
   Business data (exams, purchases, memberships, payouts…) is still sample data in browser storage, not the backend's. */
import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, ToastViewport, useToasts, type MenuItem } from '@/components/ui';
import { KeepCtx, UnifiedCtx, unifyMenu, type UnifiedT } from '@/app/unified/embed';
import type { CartLine } from '@/features/marketplace/market/components';
import type { AnyRoute, Workspace } from '@/features/authentication/kit';
import type { AdminRoute } from '@/features/admin/core/kit';
import type { VRoute } from '@/features/vendor/organization/kit';
import type { Persona as VPersona } from '@/data/domain/vendorIdentity';
import type { CRoute } from '@/features/candidate/portal/kit';
import type { CandidateId } from '@/data/domain/candidate';
import type { KRoute, PersonaId as CPersona } from '@/features/corporate/portal/kit';
import { WS_ICON, WS_LABEL, type WsId } from '@/data/domain/personas';
import { currentUrl, decode, encode, isAccountRoute, navigate, useLocationKey } from '@/app/router';
import { demo, storageIssues, type StorageIssue } from '@/services/demoStore';
import { prepareCandidate, recordCandidatePurchase, syncCorporateFromAttempts, syncPublishedExams, syncReviews, syncTaxonomy, syncAcademyListings } from '@/services/bridge';
import { ownsActive } from '@/services/workflows';
import { resetDemoData } from '@/services/dataInitialization';
import { NoAccess, NotFound, RecoveryBanner, ScreenBoundary, WorkspaceLoading } from '@/app/screens';
import { AccountSecurity } from '@/app/unified/AccountSecurity';
import { useRealAuth, type Me } from '@/services/auth/AuthProvider';
import { apiPost } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { INVITATIONS_PATH } from '@/features/organization-members/invitationLink';
import { takePasswordResult } from '@/services/auth/oidc';
import { nameParts, type Access } from '@/services/auth/access';

/* Each workspace is its own code chunk, loaded the first time it is opened (the shared data layer is already loaded). */
const PublicHost = lazy(() => import('@/features/marketplace/PublicWorkspace').then((m) => ({ default: m.PublicHost })));
const AdminHost = lazy(() => import('@/features/admin/AdminWorkspace').then((m) => ({ default: m.AdminHost })));
const AcademyHost = lazy(() => import('@/features/vendor/VendorWorkspace').then((m) => ({ default: m.AcademyHost })));
const CandidateHost = lazy(() => import('@/features/candidate/CandidateWorkspace').then((m) => ({ default: m.CandidateHost })));
const CorporateHost = lazy(() => import('@/features/corporate/CorporateWorkspace').then((m) => ({ default: m.CorporateHost })));

const RESET_NOTICE = 'vcs-demo:reset-notice';
const APPLY_PATH = '/apply/organization';

syncAcademyListings();
syncPublishedExams();
syncTaxonomy();
demo.subscribe((k) => { if (k === 'ven:products' || k === 'ven:exams') syncAcademyListings(); if (k === 'ven:exams') syncPublishedExams(); if (k === 'adm:tax') syncTaxonomy(); });

const adminSectionOf = (r: Record<string, unknown>) => {
  const name = String(r.name ?? '');
  // Creating a user needs the same authority as assigning a role.
  return name === 'ext' ? String(r.section) : name === 'user-new' ? 'roles' : name.startsWith('user') ? 'users' : name.startsWith('org') ? 'orgs' : 'dashboard';
};

export type VcsAppProps = { me: Me; access: Access; signOut: () => void };

export const VcsApp = ({ me, access, signOut }: VcsAppProps) => {
  const { user } = useRealAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  const manageAccount = () => setAccountOpen(true);
  const lk = useLocationKey();
  const loc = useMemo(() => decode(location.pathname, location.search), [lk]);
  const { toasts, push, dismiss } = useToasts();
  const ws: WsId | null = loc.ws === 'landing' || loc.ws === 'notfound' ? null : loc.ws;
  const route: Record<string, unknown> = 'route' in loc ? loc.route : {};
  const name = nameParts(me);
  const homeOf = (w: WsId) => (w === 'public' ? '/marketplace' : w === 'admin' ? (access.profiles.admin ? access.home : '/admin/dashboard') : `/${w}/dashboard`);

  // The site root has no page of its own: it opens the account's own workspace. The sample sign-in, sign-up and
  // registration screens are replaced by Keycloak and the real organization application.
  const redirect = loc.ws === 'landing' ? access.home : isAccountRoute(loc) ? (/^(register|academy-apply|academy-status|become-academy)$/.test(String(route.name ?? route.page)) ? APPLY_PATH : access.home) : null;
  useEffect(() => {
    if (redirect === APPLY_PATH) location.replace(APPLY_PATH);
    else if (redirect) navigate(redirect, true);
    // An old link (/vendor/…) opens the same screen; the address bar then shows the current address.
    else { const url = currentUrl(location.pathname, location.search); if (url) navigate(url + location.hash, true); }
  }, [lk, redirect]);
  useEffect(() => { document.title = ws ? `${WS_LABEL[ws]} · VCS` : 'VCS — Vendor Certification Simulator'; }, [ws]);

  /* ---------- access ---------- */
  const profile = ws && ws !== 'public' ? access.profiles[ws] : undefined;
  const allowed = ws === 'public' || (!!profile && (ws !== 'admin' || access.canSeeAdminSection(adminSectionOf(route))));

  /* ---------- sample data recovery ---------- */
  const reset = () => {
    resetDemoData()
      .then(() => { try { sessionStorage.setItem(RESET_NOTICE, '1'); } catch { /* ignore */ } location.reload(); })
      .catch(() => push({ tone: 'error', title: 'Sample data was not reset', body: 'Browser storage could not be cleared. Try again, or clear this site\'s data in the browser.' }));
  };
  useEffect(() => {
    try { if (!sessionStorage.getItem(RESET_NOTICE)) return; sessionStorage.removeItem(RESET_NOTICE); } catch { return; }
    push({ tone: 'success', title: 'Sample data reset', body: 'All workspaces are back to the original sample data.' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [recovery, setRecovery] = useState<StorageIssue[]>(() => storageIssues().filter((i) => i.kind !== 'migrated'));
  useEffect(() => demo.onSaveError(() => push({ tone: 'warning', title: 'Changes can’t be saved in this browser', body: 'Browser storage is full or blocked. Your changes stay until the page is closed.' })), []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- back from Keycloak's password page ---------- */
  useEffect(() => {
    const result = takePasswordResult();
    if (result === 'success') {
      push({ tone: 'success', title: 'Password changed', body: 'Use the new password the next time you sign in.' });
      // Only for the audit history; the backend checks it with Keycloak.
      if (user) apiPost('/me/security/password-changed', user.access_token).catch((e: unknown) => console.error('Password change not recorded:', e));
    } else if (result === 'cancelled') push({ tone: 'info', title: 'Password not changed', body: 'You left the password page before finishing.' });
    else if (result) push({ tone: 'error', title: 'Password not changed', body: 'Keycloak could not complete the change. Try again.' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- invitations and ownership requests waiting for an answer ---------- */
  const invitations = useApi<unknown[]>('/me/invitations');
  const transfers = useApi<unknown[]>('/me/ownership-transfers');
  const waiting = (invitations.data?.length ?? 0) + (transfers.data?.length ?? 0);
  useEffect(() => { if (waiting) push({ tone: 'info', title: waiting === 1 ? 'An invitation is waiting for you' : `${waiting} invitations are waiting for you`, body: 'Open “Invitations” in the account menu to answer.' }); }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- account menu, the same in every workspace ---------- */
  const mine: WsId[] = [...(['admin', 'academy', 'corporate', 'candidate'] as const).filter((w) => access.profiles[w]), 'public'];
  const unified: UnifiedT = {
    who: name.full, email: me.email, role: ws && ws !== 'public' ? access.roles[ws] : undefined, signOut, manageAccount,
    workspaces: mine.map((w) => ({ id: w, label: WS_LABEL[w], icon: WS_ICON[w], current: ws === w, onSelect: () => navigate(homeOf(w)) })),
    extra: [{ label: waiting ? `Invitations (${waiting})` : 'Invitations', icon: 'mail', onSelect: () => location.assign(INVITATIONS_PATH) }],
  };
  const marketMenu: MenuItem[] = unifyMenu([
    { label: 'Account & security', icon: 'settings', onSelect: manageAccount },
    ...(access.profiles.admin ? [] : [{ label: 'Register an organization', icon: 'building' as const, onSelect: () => location.assign(APPLY_PATH) }]),
  ], unified);

  /* ---------- the current workspace ---------- */
  const cid = access.profiles.candidate as CandidateId | undefined;
  const ns = ws === 'public' ? 'pub' : ws === 'admin' ? 'adm' : ws === 'academy' ? 'ven' : ws === 'corporate' ? 'corp' : `cand:${profile}`;
  const keep = useMemo(() => ({ store: demo, ns }), [ns]);
  const hostKey = `${ws}:${profile ?? ''}`;
  const notices = useMemo(() => { // bring linked records up to date before a workspace mounts
    if (!allowed || !ws) return [];
    if (ws === 'candidate' && cid) prepareCandidate(cid, access.profiles.corporate === 'employee');
    if (ws === 'corporate') syncCorporateFromAttempts();
    return syncReviews(ws);
  }, [hostKey, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { notices.forEach((n) => push(n)); }, [notices]); // eslint-disable-line react-hooks/exhaustive-deps

  const setRouteIn = (w: WsId) => (r: object) => navigate(encode(w, r as Record<string, unknown>));
  const goHome = () => navigate(access.home);
  let content: ReactNode;
  if (redirect) content = <WorkspaceLoading label="workspace" />;
  else if (loc.ws === 'notfound') content = <NotFound path={loc.path} onHome={goHome} onMarket={() => navigate('/marketplace')} />;
  else if (!allowed || !ws) content = <NoAccess ws={ws ?? 'public'} email={me.email} partial={!!profile} onHome={goHome} onSignOut={signOut} />;
  else {
    // No tools slot: the workspaces' reviewer controls (screen jumps, simulated states) are not part of the application.
    const base = { tools: null, persona: profile ?? '', setPersona: () => undefined };
    content = (
      <KeepCtx.Provider value={keep} key={hostKey}>
        {ws === 'public' && <PublicHost embed={{
          ...base, route: route as unknown as AnyRoute, setRoute: setRouteIn('public'),
          session: { name: name.full, email: me.email }, signIn: () => undefined, signOut, accountMenu: marketMenu,
          handoff: (w: Workspace) => navigate(w.kind === 'personal' && cid ? homeOf('candidate') : access.home),
          purchased: (lines: CartLine[]) => {
            if (!cid) { push({ tone: 'info', title: 'No exam access was added', body: 'This account has no Candidate workspace.' }); return; }
            return recordCandidatePurchase(cid, lines).then((res) => {
              if (!res) return undefined;
              if (res.ents.length) push({ tone: 'success', title: 'Added to My Exams', body: `${res.ents.length} exam${res.ents.length > 1 ? 's are' : ' is'} now in your Candidate workspace.` });
              if (res.skipped.length) push({ tone: 'info', title: 'Already in My Exams', body: `${res.skipped.map((x) => x.title).join(', ')} — you already have active access, so it was not purchased again.` });
              return res.order ? { id: res.order.id, at: res.order.at } : undefined;
            }).catch(() => { push({ tone: 'error', title: 'The order could not be recorded', body: 'Browser storage may be full or blocked. No payment was taken.' }); return undefined; });
          },
          owned: (productId: string) => !!cid && ownsActive(cid, productId),
        }} />}
        {ws === 'admin' && <AdminHost embed={{ ...base, route: route as unknown as AdminRoute, setRoute: setRouteIn('admin'), canSee: access.canSeeAdminSection }} />}
        {ws === 'academy' && <AcademyHost embed={{ ...base, persona: profile as VPersona, route: route as unknown as VRoute, setRoute: setRouteIn('academy') }} />}
        {ws === 'candidate' && <CandidateHost embed={{ ...base, persona: profile as CandidateId, route: route as unknown as CRoute, setRoute: setRouteIn('candidate') }} />}
        {ws === 'corporate' && <CorporateHost embed={{
          ...base, persona: profile as CPersona, route: route as unknown as KRoute, setRoute: setRouteIn('corporate'),
          openCandidate: (r: CRoute) => navigate(encode('candidate', r as unknown as Record<string, unknown>)),
        }} />}
      </KeepCtx.Provider>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      {recovery.length > 0 && <RecoveryBanner issues={recovery} onDismiss={() => setRecovery([])} onReset={() => { setRecovery([]); reset(); }} />}
      <UnifiedCtx.Provider value={unified}><ScreenBoundary resetKey={`${lk}:${hostKey}`} onHome={goHome} onReset={reset}><Suspense fallback={<WorkspaceLoading label={ws ? WS_LABEL[ws] : 'workspace'} />}>{content}</Suspense></ScreenBoundary></UnifiedCtx.Provider>
      <Modal open={accountOpen} onClose={closeAccount} title="Account & security" size="lg">
        <div className="-mx-2 max-h-[70dvh] overflow-y-auto px-2 pb-1"><AccountSecurity account={unified} /></div>
      </Modal>
      <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
    </div>
  );
};
