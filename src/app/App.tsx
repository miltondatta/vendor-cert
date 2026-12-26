/* VCS Interactive Prototype — one application for all fifteen milestones.
   Routing, the reviewer toolbar and the cross-module demo flows live here; every screen is the approved milestone
   implementation running in embedded mode (shared design system, one shell per workspace, one toolbar).
   Authentication Audit (see docs/AUTHENTICATION_AUDIT_REPORT.md): this component is reached only after a real
   Keycloak sign-in (src/app/AuthenticatedApp.tsx) — `useRealAuth()` above holds that real identity. Business data
   (exams, purchases, memberships, payouts…) is still the prototype's own browser-storage seed data, not the real
   backend's database; the "Prototype Persona" picker below selects which of that seed data to view, and is
   unrelated to who is actually signed in. No payment, email or storage integration exists. */
import { Suspense, lazy, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ToastViewport, useToasts } from '@/components/ui';
import { KeepCtx, UnifiedCtx, type UnifiedT } from '@/app/unified/embed';
import type { CartLine } from '@/features/marketplace/market/components';
import type { AnyRoute, Workspace } from '@/features/authentication/kit';
import type { AdminRoute } from '@/features/admin/core/kit';
import type { VRoute } from '@/features/vendor/organization/kit';
import type { Persona as VPersona } from '@/data/domain/vendorIdentity';
import type { CRoute } from '@/features/candidate/portal/kit';
import type { CandidateId } from '@/data/domain/candidate';
import type { KRoute, PersonaId as CPersona } from '@/features/corporate/portal/kit';
import { PEOPLE, ROLES, WS_ICON, WS_LABEL, orgLabel, personByHost, personOf, workspacesOf, type PersonId, type WsId } from '@/data/domain/personas';
import { currentUrl, decode, encode, navigate, useLocationKey } from '@/app/router';
import { demo, readMeta, storageIssues, writeMeta, type Meta, type StorageIssue } from '@/services/demoStore';
import { resetWorkspace, workspaceResetPlan, type ResetPlan } from '@/services/dataRecovery';
import { prepareCandidate, recordCandidatePurchase, syncCorporateFromAttempts, syncPublishedExams, syncReviews, syncTaxonomy, syncAcademyListings } from '@/services/bridge';
import { ownsActive } from '@/services/workflows';
import { resetDemoData } from '@/services/dataInitialization';
import { journeyOf } from '@/app/journeys';
import { Toolbar, type JState } from '@/app/toolbar';
import { Landing, NoAccess, NotFound, RecoveryBanner, ScreenBoundary, WorkspaceLoading } from '@/app/screens';
import { useRealAuth } from '@/services/auth/AuthProvider';

/* Each workspace is its own code chunk, loaded the first time it is opened (the shared data layer is already loaded). */
const PublicHost = lazy(() => import('@/features/marketplace/PublicWorkspace').then((m) => ({ default: m.PublicHost })));
const AdminHost = lazy(() => import('@/features/admin/AdminWorkspace').then((m) => ({ default: m.AdminHost })));
const AcademyHost = lazy(() => import('@/features/vendor/VendorWorkspace').then((m) => ({ default: m.AcademyHost })));
const CandidateHost = lazy(() => import('@/features/candidate/CandidateWorkspace').then((m) => ({ default: m.CandidateHost })));
const CorporateHost = lazy(() => import('@/features/corporate/CorporateWorkspace').then((m) => ({ default: m.CorporateHost })));

const RESET_NOTICE = 'vcs-demo:reset-notice';
const HOME: Record<WsId, string> = { public: '/marketplace', admin: '/admin/dashboard', academy: '/academy/dashboard', candidate: '/candidate/dashboard', corporate: '/corporate/dashboard' };
/** Persona-scoped host state that must start fresh when another person is simulated (shared business data stays). */
const PERSON_SCOPED = ['ven:orgId', 'ven:account', 'ven:dataMode', 'corp:dataMode'];

syncAcademyListings();
syncPublishedExams();
syncTaxonomy();
demo.subscribe((k) => { if (k === 'ven:products' || k === 'ven:exams') syncAcademyListings(); if (k === 'ven:exams') syncPublishedExams(); if (k === 'adm:tax') syncTaxonomy(); });

export const VcsPrototype = () => {
  const { me, logout, contexts } = useRealAuth();
  const isSuperAdmin = contexts?.platformRoles.includes('Super Admin') ?? false;
  const lk = useLocationKey();
  const loc = useMemo(() => decode(location.pathname, location.search), [lk]);
  // An old link (/vendor/…) opens the same screen; the address bar then shows the current address.
  useEffect(() => { const url = currentUrl(location.pathname, location.search); if (url) navigate(url + location.hash, true); }, [lk]);
  const [meta, setMetaRaw] = useState<Meta>(() => {
    const m = readMeta();
    // A saved persona or role that no longer exists (older prototype version, edited storage) falls back to the visitor.
    return m && PEOPLE.some((p) => p.id === m.person) && ROLES.some((r) => r.key === m.role) ? m : { role: 'visitor', person: 'visitor', toolbar: m?.toolbar ?? 'open', journey: null };
  });
  const setMeta = (f: (m: Meta) => Meta) => setMetaRaw((m) => { const n = f(m); writeMeta(n); return n; });
  const [epoch, setEpoch] = useState(0);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const { toasts, push, dismiss } = useToasts();
  const person = personOf(meta.person as PersonId);
  const ws: WsId | null = loc.ws === 'landing' || loc.ws === 'notfound' ? null : loc.ws;
  const route = 'route' in loc ? loc.route : {};

  useEffect(() => { document.title = ws ? `${WS_LABEL[ws]} · VCS` : 'VCS — Vendor Certification Simulator'; }, [ws]);

  /* ---------- persona & workspace ---------- */
  const become = (pid: PersonId, role?: string) => {
    if (pid !== person.id) PERSON_SCOPED.forEach((k) => demo.delete(k));
    const r = role ?? ROLES.find((x) => x.person === pid && x.ws === ws)?.key ?? ROLES.find((x) => x.person === pid)?.key ?? 'visitor';
    setMeta((m) => ({ ...m, person: pid, role: r }));
  };
  const chooseRole = (key: string, go = true) => {
    const r = ROLES.find((x) => x.key === key); if (!r) return;
    become(r.person, key);
    if (go) navigate(HOME[r.ws]);
  };
  const chooseWs = (w: WsId) => {
    const r = ROLES.find((x) => x.person === person.id && x.ws === w);
    if (r) setMeta((m) => ({ ...m, role: r.key }));
    navigate(HOME[w]);
  };
  const fromHost = (w: Exclude<WsId, 'public'>, hp: string) => { const pid = personByHost(w, hp); if (pid && pid !== person.id) become(pid, ROLES.find((x) => x.person === pid && x.ws === w)?.key); };
  const signOut = () => { become('visitor', 'visitor'); navigate('/marketplace'); push({ tone: 'info', title: 'Signed out (prototype)', body: 'You are browsing as a public visitor.' }); };

  /* ---------- journeys ---------- */
  const applyStep = (j: JState) => {
    const s = j && journeyOf(j.id)?.steps[j.step]; if (!s) return;
    const r = s.role ? ROLES.find((x) => x.key === s.role) : undefined;
    if (r) become(r.person, r.key);
    const url = typeof s.url === 'function' ? s.url() : s.url;
    if (url) navigate(url); else if (r) navigate(HOME[r.ws]);
  };
  const setJourney = (j: JState) => { setMeta((m) => ({ ...m, journey: j })); if (j) applyStep(j); };

  /* ---------- access ---------- */
  // Amara may open the corporate registration, and — once she has registered an organization in this demo
  // (corporate org mode 'new' or 'pending') — that organization's workspace as its owner.
  const corpOrgMode = useSyncExternalStore(demo.subscribe, () => demo.get('corp:orgMode'));
  const corpOwnOrg = corpOrgMode === 'new' || corpOrgMode === 'pending';
  const corpRegister = ws === 'corporate' && route.page === 'register';
  const amaraCorp = ws === 'corporate' && person.id === 'amara' && (corpRegister || corpOwnOrg);
  const allowed = !ws || ws === 'public' || !!person.ws[ws] || amaraCorp;
  const hostPersona = ws === 'corporate' ? (amaraCorp ? 'amara' : person.ws.corporate) : ws && ws !== 'public' ? person.ws[ws] : undefined;

  // Reset restores every seed collection and clears saved screen state, then reloads so all modules start from the seed.
  // A workspace reset removes only that workspace's saved screen data (see services/dataRecovery.ts).
  // The simulated persona and the current page are kept. The confirmation toast is shown after the reload.
  const reset = (plan: ResetPlan | null) => {
    const done = (label: string) => { try { sessionStorage.setItem(RESET_NOTICE, label); } catch { /* ignore */ } location.reload(); };
    if (plan) {
      try { resetWorkspace(plan); done(plan.label); } catch (e) { push({ tone: 'error', title: `${plan.label} was not reset`, body: e instanceof Error ? e.message : 'Try again.' }); }
      return;
    }
    resetDemoData()
      .then(() => done('all'))
      .catch(() => push({ tone: 'error', title: 'Demo data was not reset', body: 'Browser storage could not be cleared. Try again, or clear this site\'s data in the browser.' }));
  };
  const planWorkspace = () => (ws && allowed ? workspaceResetPlan(ws, ws === 'candidate' ? `${WS_LABEL[ws]} (${person.name})` : WS_LABEL[ws], ws === 'candidate' ? hostPersona : undefined) : null);
  useEffect(() => {
    let what: string | null = null;
    try { what = sessionStorage.getItem(RESET_NOTICE); if (!what) return; sessionStorage.removeItem(RESET_NOTICE); } catch { return; }
    push(what === 'all' || what === '1'
      ? { tone: 'success', title: 'Demo data reset', body: 'All workspaces are back to the original sample data.' }
      : { tone: 'success', title: `${what} reset`, body: 'This workspace is back to the original sample data. Other workspaces were not changed.' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- storage problems ---------- */
  const [recovery, setRecovery] = useState<StorageIssue[]>(() => storageIssues().filter((i) => i.kind !== 'migrated'));
  useEffect(() => demo.onSaveError(() => push({ tone: 'warning', title: 'Changes can’t be saved in this browser', body: 'Browser storage is full or blocked. Your changes stay until the page is closed.' })), []); // eslint-disable-line react-hooks/exhaustive-deps

  const unified: UnifiedT = {
    who: person.name, signOut,
    workspaces: workspacesOf(person).map((w) => ({ id: w, label: w === 'public' ? 'Public marketplace' : `${WS_LABEL[w]}${orgLabel(w) && w !== 'admin' ? ` · ${orgLabel(w)}` : ''}`, icon: WS_ICON[w], current: ws === w, onSelect: () => chooseWs(w) })),
  };

  /* ---------- the current workspace ---------- */
  const ns = ws === 'public' ? 'pub' : ws === 'admin' ? 'adm' : ws === 'academy' ? 'ven' : ws === 'corporate' ? 'corp' : `cand:${hostPersona}`;
  const keep = useMemo(() => ({ store: demo, ns }), [ns]);
  const hostKey = `${ws}:${ws === 'public' || ws === 'admin' ? '' : hostPersona}:${epoch}`;
  const notices = useMemo(() => { // bring linked records up to date before a workspace mounts
    if (!allowed || !ws) return [];
    if (ws === 'candidate' && hostPersona) prepareCandidate(hostPersona as CandidateId);
    if (ws === 'corporate') syncCorporateFromAttempts();
    return syncReviews(ws);
  }, [hostKey, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { notices.forEach((n) => push(n)); }, [notices]); // eslint-disable-line react-hooks/exhaustive-deps

  const setRouteIn = (w: WsId) => (r: object) => navigate(encode(w, r as Record<string, unknown>));
  let content: ReactNode;
  if (loc.ws === 'landing') content = <Landing onRole={(k) => chooseRole(k)} onJourney={(id) => setJourney({ id, step: 0 })} onMarket={() => navigate('/marketplace')} />;
  else if (loc.ws === 'notfound') content = <NotFound path={loc.path} onHome={() => navigate('/')} onMarket={() => navigate('/marketplace')} />;
  else if (!allowed || !ws) content = (
    <NoAccess ws={ws ?? 'public'} who={person.name} signedIn={person.id !== 'visitor'} options={ROLES.filter((r) => r.ws === ws && r.group === 'Main personas').concat(corpRegister ? ROLES.filter((r) => r.key === 'cand') : [])}
      onRole={(k) => { const r = ROLES.find((x) => x.key === k)!; become(r.person, k); if (!corpRegister) navigate(HOME[r.ws]); }} onHome={() => navigate(HOME[person.home])} onSignIn={() => navigate('/')} />);
  else {
    const base = { tools, persona: hostPersona ?? person.id };
    content = (
      <KeepCtx.Provider value={keep} key={hostKey}>
        {ws === 'public' && <PublicHost embed={{
          ...base, route: route as unknown as AnyRoute, setRoute: setRouteIn('public'), setPersona: () => undefined,
          session: person.id === 'visitor' ? null : { name: person.name, email: person.email },
          signIn: () => { if (person.id === 'visitor') become('amara', 'cand'); },
          signOut: () => become('visitor', 'visitor'),
          handoff: (w: Workspace) => {
            if (w.kind === 'admin') { become('farida', 'admin'); navigate(HOME.admin); return; }
            const target: WsId = w.kind === 'personal' ? 'candidate' : w.m.kind === 'academy' ? 'academy' : 'corporate';
            if (person.ws[target as Exclude<WsId, 'public'>]) chooseWs(target);
            else { push({ tone: 'info', title: `${person.name} has no ${WS_LABEL[target]}`, body: 'In this prototype Amara holds a candidate and a Northwind Academy membership. Opening her candidate workspace.' }); chooseWs('candidate'); }
          },
          purchased: (lines: CartLine[]) => {
            const cid = person.ws.candidate as CandidateId | undefined;
            if (!cid) { push({ tone: 'info', title: 'Order confirmed (simulated)', body: `${person.name} has no candidate workspace, so no exam access was added.` }); return; }
            const first = person.name.split(' ')[0];
            return recordCandidatePurchase(cid, lines).then((res) => {
              if (!res) return undefined;
              if (res.ents.length) push({ tone: 'success', title: 'Added to My Exams', body: `${res.ents.length} exam${res.ents.length > 1 ? 's are' : ' is'} now in ${first}’s Candidate workspace.` });
              if (res.skipped.length) push({ tone: 'info', title: 'Already in My Exams', body: `${res.skipped.map((x) => x.title).join(', ')} — ${first} already has active access, so it was not purchased again.` });
              return res.order ? { id: res.order.id, at: res.order.at } : undefined;
            }).catch(() => { push({ tone: 'error', title: 'The order could not be recorded', body: 'Browser storage may be full or blocked. No payment was taken.' }); return undefined; });
          },
          owned: (productId: string) => { const cid = person.ws.candidate as CandidateId | undefined; return !!cid && ownsActive(cid, productId); },
        }} />}
        {ws === 'admin' && <AdminHost embed={{ ...base, route: route as unknown as AdminRoute, setRoute: setRouteIn('admin'), setPersona: () => undefined }} />}
        {ws === 'academy' && <AcademyHost embed={{ ...base, persona: hostPersona as VPersona, route: route as unknown as VRoute, setRoute: setRouteIn('academy'), setPersona: (p) => fromHost('academy', p) }} />}
        {ws === 'candidate' && <CandidateHost embed={{ ...base, persona: hostPersona as CandidateId, route: route as unknown as CRoute, setRoute: setRouteIn('candidate'), setPersona: (p) => fromHost('candidate', p) }} />}
        {ws === 'corporate' && <CorporateHost embed={{
          ...base, persona: hostPersona as CPersona, route: route as unknown as KRoute, setRoute: setRouteIn('corporate'), setPersona: (p) => fromHost('corporate', p),
          openCandidate: (r: CRoute) => { become('farah', 'cand-new'); navigate(encode('candidate', r as unknown as Record<string, unknown>)); },
        }} />}
      </KeepCtx.Provider>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <Toolbar role={meta.role} person={person} ws={ws} minimized={meta.toolbar === 'min'} journey={meta.journey ?? null}
        onRole={(k) => chooseRole(k)} onWs={chooseWs} onMinimize={(x) => setMeta((m) => ({ ...m, toolbar: x ? 'min' : 'open' }))} onReset={reset} planWorkspace={planWorkspace}
        onJourney={setJourney} onStep={(n) => { const j = { id: meta.journey!.id, step: n }; setMeta((m) => ({ ...m, journey: j })); applyStep(j); }} toolsRef={setTools}
        account={me ? { email: me.email } : null} onSignOut={logout} isSuperAdmin={isSuperAdmin} />
      {recovery.length > 0 && <RecoveryBanner issues={recovery} onDismiss={() => setRecovery([])} onReset={() => { setRecovery([]); reset(null); }} />}
      <UnifiedCtx.Provider value={unified}><ScreenBoundary resetKey={`${lk}:${hostKey}`} onHome={() => navigate('/')} onReset={() => reset(null)}><Suspense fallback={<WorkspaceLoading label={ws ? WS_LABEL[ws] : 'VCS'} />}>{content}</Suspense></ScreenBoundary></UnifiedCtx.Provider>
      <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
    </div>
  );
};
export { PEOPLE };
