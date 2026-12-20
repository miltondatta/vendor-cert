/* VCS Interactive Prototype — one application for all fifteen milestones.
   Routing, simulated identity, the reviewer toolbar and the cross-module demo flows live here; every screen is the approved
   milestone implementation running in embedded mode (shared design system, one shell per workspace, one toolbar).
   Frontend only: no backend, API, database, real authentication, payment, email, storage or DNS. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { PublicHost } from '@/features/marketplace/PublicWorkspace';
import { AdminHost } from '@/features/admin/AdminWorkspace';
import { VendorHost } from '@/features/vendor/VendorWorkspace';
import { CandidateHost } from '@/features/candidate/CandidateWorkspace';
import { CorporateHost } from '@/features/corporate/CorporateWorkspace';
import { PEOPLE, ROLES, WS_ICON, WS_LABEL, orgLabel, personByHost, personOf, workspacesOf, type PersonId, type WsId } from '@/data/domain/personas';
import { decode, encode, navigate, useLocationKey } from '@/app/router';
import { demo, readMeta, writeMeta, type Meta } from '@/services/demoStore';
import { prepareCandidate, recordCandidatePurchase, syncCorporateFromAttempts, syncVendorListings } from '@/services/bridge';
import { resetDemoData } from '@/services/dataInitialization';
import { journeyOf } from '@/app/journeys';
import { Toolbar, type JState } from '@/app/toolbar';
import { Landing, NoAccess, NotFound, ScreenBoundary } from '@/app/screens';

const RESET_NOTICE = 'vcs-demo:reset-notice';
const HOME: Record<WsId, string> = { public: '/marketplace', admin: '/admin/dashboard', vendor: '/vendor/dashboard', candidate: '/candidate/dashboard', corporate: '/corporate/dashboard' };
/** Persona-scoped host state that must start fresh when another person is simulated (shared business data stays). */
const PERSON_SCOPED = ['ven:orgId', 'ven:account', 'ven:dataMode', 'corp:dataMode'];

syncVendorListings();
demo.subscribe((k) => { if (k === 'ven:products' || k === 'ven:exams') syncVendorListings(); });

export const VcsPrototype = () => {
  const lk = useLocationKey();
  const loc = useMemo(() => decode(location.pathname, location.search), [lk]);
  const [meta, setMetaRaw] = useState<Meta>(() => readMeta() ?? { role: 'visitor', person: 'visitor', toolbar: 'open', journey: null });
  const setMeta = (f: (m: Meta) => Meta) => setMetaRaw((m) => { const n = f(m); writeMeta(n); return n; });
  const [epoch, setEpoch] = useState(0);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const { toasts, push, dismiss } = useToasts();
  const person = personOf(meta.person as PersonId);
  const ws: WsId | null = loc.ws === 'landing' || loc.ws === 'notfound' ? null : loc.ws;
  const route = 'route' in loc ? loc.route : {};

  useEffect(() => { document.title = ws ? `${WS_LABEL[ws]} · VCS Interactive Prototype` : 'VCS Interactive Prototype'; }, [ws]);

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
  const corpRegister = ws === 'corporate' && route.page === 'register';
  const allowed = !ws || ws === 'public' || !!person.ws[ws] || (corpRegister && person.id === 'amara');
  const hostPersona = ws === 'corporate' ? (corpRegister && person.id === 'amara' ? 'amara' : person.ws.corporate) : ws && ws !== 'public' ? person.ws[ws] : undefined;

  // Reset restores every seed collection and clears saved screen state, then reloads so all modules start from the seed.
  // The simulated persona and the current page are kept. The confirmation toast is shown after the reload.
  const reset = () => {
    resetDemoData()
      .then(() => { try { sessionStorage.setItem(RESET_NOTICE, '1'); } catch { /* ignore */ } location.reload(); })
      .catch(() => push({ tone: 'error', title: 'Demo data was not reset', body: 'Browser storage could not be cleared. Try again, or clear this site\'s data in the browser.' }));
  };
  useEffect(() => {
    try { if (!sessionStorage.getItem(RESET_NOTICE)) return; sessionStorage.removeItem(RESET_NOTICE); } catch { return; }
    push({ tone: 'success', title: 'Demo data reset', body: 'All workspaces are back to the original sample data.' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const unified: UnifiedT = {
    who: person.name, signOut,
    workspaces: workspacesOf(person).map((w) => ({ id: w, label: w === 'public' ? 'Public marketplace' : `${WS_LABEL[w]}${orgLabel(w) && w !== 'admin' ? ` · ${orgLabel(w)}` : ''}`, icon: WS_ICON[w], current: ws === w, onSelect: () => chooseWs(w) })),
  };

  /* ---------- the current workspace ---------- */
  const ns = ws === 'public' ? 'pub' : ws === 'admin' ? 'adm' : ws === 'vendor' ? 'ven' : ws === 'corporate' ? 'corp' : `cand:${hostPersona}`;
  const keep = useMemo(() => ({ store: demo, ns }), [ns]);
  const hostKey = `${ws}:${ws === 'public' || ws === 'admin' ? '' : hostPersona}:${epoch}`;
  useMemo(() => { // bring linked records up to date before a workspace mounts
    if (!allowed) return;
    if (ws === 'candidate' && hostPersona) prepareCandidate(hostPersona as CandidateId);
    if (ws === 'corporate') syncCorporateFromAttempts();
  }, [hostKey, allowed]); // eslint-disable-line react-hooks/exhaustive-deps

  const setRouteIn = (w: WsId) => (r: object) => navigate(encode(w, r as Record<string, unknown>));
  let content: ReactNode;
  if (loc.ws === 'landing') content = <Landing onRole={(k) => chooseRole(k)} onJourney={(id) => setJourney({ id, step: 0 })} onMarket={() => navigate('/marketplace')} />;
  else if (loc.ws === 'notfound') content = <NotFound path={loc.path} onHome={() => navigate('/')} onMarket={() => navigate('/marketplace')} />;
  else if (!allowed || !ws) content = (
    <NoAccess ws={ws ?? 'public'} who={person.name} signedIn={person.id !== 'visitor'} options={ROLES.filter((r) => r.ws === ws && r.group === 'Main personas').concat(corpRegister ? ROLES.filter((r) => r.key === 'cand') : [])}
      onRole={(k) => { const r = ROLES.find((x) => x.key === k)!; become(r.person, k); if (!corpRegister) navigate(HOME[r.ws]); }} onHome={() => navigate(HOME[person.home])} onSignIn={() => navigate('/auth/sign-in')} />);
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
            const target: WsId = w.kind === 'personal' ? 'candidate' : w.m.kind === 'vendor' ? 'vendor' : 'corporate';
            if (person.ws[target as Exclude<WsId, 'public'>]) chooseWs(target);
            else { push({ tone: 'info', title: `${person.name} has no ${WS_LABEL[target]}`, body: 'In this prototype Amara holds a candidate and a Northwind vendor membership. Opening her candidate workspace.' }); chooseWs('candidate'); }
          },
          purchased: (lines: CartLine[]) => {
            const cid = person.ws.candidate as CandidateId | undefined;
            if (!cid) { push({ tone: 'info', title: 'Order confirmed (simulated)', body: `${person.name} has no candidate workspace, so no exam access was added.` }); return; }
            const res = recordCandidatePurchase(cid, lines);
            if (res) push({ tone: 'success', title: 'Added to My Exams', body: `${res.ents.length} exam${res.ents.length > 1 ? 's are' : ' is'} now in ${person.name.split(' ')[0]}’s Candidate workspace.` });
          },
        }} />}
        {ws === 'admin' && <AdminHost embed={{ ...base, route: route as unknown as AdminRoute, setRoute: setRouteIn('admin'), setPersona: () => undefined }} />}
        {ws === 'vendor' && <VendorHost embed={{ ...base, persona: hostPersona as VPersona, route: route as unknown as VRoute, setRoute: setRouteIn('vendor'), setPersona: (p) => fromHost('vendor', p) }} />}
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
        onRole={(k) => chooseRole(k)} onWs={chooseWs} onMinimize={(x) => setMeta((m) => ({ ...m, toolbar: x ? 'min' : 'open' }))} onReset={reset}
        onJourney={setJourney} onStep={(n) => { const j = { id: meta.journey!.id, step: n }; setMeta((m) => ({ ...m, journey: j })); applyStep(j); }} toolsRef={setTools} />
      <UnifiedCtx.Provider value={unified}><ScreenBoundary resetKey={`${lk}:${hostKey}`} onHome={() => navigate('/')}>{content}</ScreenBoundary></UnifiedCtx.Provider>
      <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
    </div>
  );
};
export { PEOPLE };
