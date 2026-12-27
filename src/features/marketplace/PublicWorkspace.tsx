/* VCS · Milestone 3 · Authentication & Onboarding — interactive prototype.
   Contains the ten M3 pages plus the M2 marketplace (reused unchanged) so sign-in, purchase-intent return and role-aware redirects can be followed end to end.
   No real authentication: every server response is simulated and labelled as such. */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts, type MenuItem } from '@/components/ui';
import { LANGS, type Lang } from '@/layouts/AppShell';
import { AppCtx, MarketFooter, MarketHeader, type CartLine, type PayStatus, type Route } from '@/features/marketplace/market/components';
import { CartPage, CategoryPage, ConfirmationPage, HomePage, IndustriesPage, MarketNotFound, ProductPage, SearchPage, AcademyPage, AcademiesPage } from '@/features/marketplace/market/pages';
import { ACADEMIES, PRODUCTS } from '@/data/domain/marketplace';
import { AuthCtx, type AnyRoute, type AuthCtxT, type AuthRoute, type Intent, type Workspace } from '@/features/authentication/kit';
import { ForgotPage, LoginPage, MfaChallengePage, MfaSetupPage, RedirectPage, RegisterPage, ResetPage, SignUpChoicePage, VerifyPage } from '@/features/authentication/entry';
import { HandoffPage, InvitePage, OnboardedPage, OrgsPage, PrefsPage, ProfileWizardPage, StatesPage } from '@/features/authentication/account';
import { AcademyApplyPage, AcademyStatusPage } from '@/features/authentication/vendor';
import { INVITES, ME, MEMBERSHIPS, PERSONAS, SAMPLE_DRAFT, type Membership, type Persona, type AcademyApp } from '@/data/domain/authentication';

const AUTH_NAMES = ['signup', 'academy-apply', 'academy-status', 'onboarded', 'register', 'login', 'verify', 'forgot', 'reset', 'mfa', 'redirect', 'profile', 'orgs', 'invite', 'prefs', 'state', 'handoff'];
const isAuth = (r: AnyRoute): r is AuthRoute => AUTH_NAMES.includes(r.name);
const NEEDS_SESSION = ['profile', 'orgs', 'prefs', 'handoff', 'mfa', 'academy-apply', 'academy-status', 'onboarded'];
const SIGNED_OUT = ['signup', 'register', 'login', 'verify', 'forgot', 'reset'];
/** Checkout outcomes the confirmation page can show; any other value in the address bar is not a page. */
const PAY_STATUSES: PayStatus[] = ['processing', 'confirmed', 'failed', 'cancelled', 'pending'];
const NO_APP: AcademyApp = { status: 'none', draft: null, ref: '', submitted: '' };
const sampleApplicant = (status: 'Pending approval' | 'Active'): Membership => ({ id: 'm-applicant', org: 'Brightpath Learning', initials: 'BL', kind: 'academy', orgType: 'Training company', role: status === 'Active' ? 'Owner' : 'Owner (applicant)', status, since: 'Dec 2026', tone: 'bg-brand-dark text-white' });

const GROUPS = ['Marketplace entry points', 'Sign-up & sign-in journeys', 'Account pages'];
const JUMP: { group: string; label: string; route: AnyRoute }[] = [
  { group: 'Marketplace entry points', label: 'Marketplace · Sign in / Sign up in header', route: { name: 'home' } },
  { group: 'Sign-up & sign-in journeys', label: 'A · Sign Up choice', route: { name: 'signup' } },
  { group: 'Sign-up & sign-in journeys', label: 'B · Candidate registration', route: { name: 'register', intent: 'candidate' } },
  { group: 'Sign-up & sign-in journeys', label: 'C · Academy registration (Register your Academy)', route: { name: 'register', intent: 'academy' } },
  { group: 'Sign-up & sign-in journeys', label: 'D · Academy information', route: { name: 'academy-apply', step: 0 } },
  { group: 'Sign-up & sign-in journeys', label: 'E · Academy application submission', route: { name: 'academy-apply', step: 4 } },
  { group: 'Sign-up & sign-in journeys', label: 'F · Academy application pending', route: { name: 'academy-status', sim: 'pending' } },
  { group: 'Sign-up & sign-in journeys', label: 'G · Academy application approved', route: { name: 'academy-status', sim: 'approved' } },
  { group: 'Sign-up & sign-in journeys', label: 'H · Common sign-in', route: { name: 'login' } },
  { group: 'Sign-up & sign-in journeys', label: 'I · Organization selection', route: { name: 'orgs' } },
  { group: 'Sign-up & sign-in journeys', label: 'J · Candidate onboarding complete', route: { name: 'onboarded' } },
  { group: 'Marketplace entry points', label: 'Product · Buy now (keeps purchase intent)', route: { name: 'product', id: 'p-csa-mock' } },
  { group: 'Account pages', label: '3 · Email verification', route: { name: 'verify' } },
  { group: 'Account pages', label: '4a · Forgot password', route: { name: 'forgot' } },
  { group: 'Account pages', label: '4b · Reset password', route: { name: 'reset' } },
  { group: 'Account pages', label: '5a · Two-step setup', route: { name: 'mfa', mode: 'setup' } },
  { group: 'Account pages', label: '5b · Two-step sign-in challenge', route: { name: 'mfa', mode: 'challenge' } },
  { group: 'Account pages', label: '6 · Profile setup wizard', route: { name: 'profile' } },
  { group: 'Account pages', label: '8 · Invitation acceptance', route: { name: 'invite' } },
  { group: 'Account pages', label: '9 · Account preferences', route: { name: 'prefs' } },
  { group: 'Account pages', label: '10 · Account states & errors', route: { name: 'state', kind: 'session-expired' } },
];
const keyOf = (r: AnyRoute) => JSON.stringify(r);

/** Unified prototype hooks: the signed-in person comes from the prototype persona; sign-in, workspace hand-off and confirmed orders are reported back. */
export type PublicEmbed = Embed<AnyRoute, string> & {
  session: AuthCtxT['session']; signIn: (s: NonNullable<AuthCtxT['session']>) => void; signOut: () => void;
  handoff: (w: Workspace) => void; purchased: (lines: CartLine[]) => Promise<{ id: string; at: string } | undefined> | void;
  /** Unified prototype: true when the signed-in candidate already has active access to the product (no second purchase). */
  owned?: (productId: string) => boolean;
  /** The signed-in account's menu, shared with the other workspaces. */
  accountMenu: MenuItem[];
};
export const PublicHost = ({ initialRoute, embed }: { initialRoute?: AnyRoute; embed?: PublicEmbed }) => {
  const [route0, setRoute0] = useState<AnyRoute>(initialRoute ?? { name: 'home' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [lang, setLang] = useKeep<Lang>('lang', 'en');
  const [cart, setCart] = useKeep<CartLine[]>('cart', []);
  const [lastOrder, setLastOrder] = useKeep<CartLine[]>('lastOrder', []);
  const [persona, setPersonaRaw] = useKeep<Persona>('persona', 'multi');
  const [session0, setSession0] = useState<AuthCtxT['session']>(null);
  const session = embed ? embed.session : session0;
  const setSession = (s: AuthCtxT['session']) => { if (!embed) setSession0(s); else if (s) embed.signIn(s); else embed.signOut(); };
  const [returnTo, setReturnTo] = useKeep<AuthCtxT['returnTo']>('returnTo', null);
  const [pendingEmail, setPendingEmail] = useState('');
  const [pendingName, setPendingName] = useState('');
  const [profileDone, setProfileDone] = useKeep('profileDone', true);
  const [workspace, setWorkspace] = useKeep<Workspace | null>('workspace', null);
  const [memberships, setMemberships] = useKeep('memberships', MEMBERSHIPS.multi);
  const [invites, setInvites] = useKeep('invites', INVITES.multi);
  const [mfaOn, setMfaOn] = useKeep('mfaOn', false);
  const [social, setSocial] = useKeep('social', false);
  const [verifyMethod, setVerifyMethod] = useKeep<'link' | 'code'>('verifyMethod', 'code');
  const [intent, setIntent] = useKeep<Intent | null>('intent', null);
  const [academyApp, setAcademyApp] = useKeep<AcademyApp>('vendorApp', NO_APP);
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const dir = LANGS.find((l) => l.code === lang)!.dir;

  const go = (r: AnyRoute) => { setRoute(r); top.current?.scrollIntoView({ block: 'start' }); if (embed) top.current?.scrollTo({ top: 0 }); };
  // Unified prototype: the M3 hand-off page opens the real workspace.
  useEffect(() => { if (embed && route.name === 'handoff' && workspace) embed.handoff(workspace); }, [route, workspace]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPersona = (p: Persona) => { setPersonaRaw(p); setMemberships(MEMBERSHIPS[p]); setInvites(INVITES[p]); setAcademyApp(NO_APP); };
  const signOut = () => { setSession(null); setWorkspace(null); setReturnTo(null); setIntent(null); go({ name: 'home' }); push({ tone: 'info', title: 'You’re signed out' }); };
  const completeSignIn: AuthCtxT['completeSignIn'] = (opts) => {
    if (opts?.newAccount) { setPersona('candidate'); setProfileDone(false); }
    setSession(opts?.newAccount ? { name: pendingName || ME.name, email: pendingEmail || ME.email } : { name: ME.name, email: ME.email });
    go({ name: 'redirect' });
  };
  const jump = (target: AnyRoute) => {
    let r = target;
    if (NEEDS_SESSION.includes(r.name) && !session) setSession({ name: ME.name, email: ME.email });
    if (SIGNED_OUT.includes(r.name) && session) { setSession(null); setWorkspace(null); }
    if (r.name === 'profile') setProfileDone(false);
    if (r.name === 'mfa' && r.mode === 'challenge') setPersona('admin');
    if (r.name === 'register') setIntent(r.intent ?? 'candidate');
    else if (r.name === 'onboarded') { setIntent('candidate'); setPersona('candidate'); }
    else if (r.name === 'signup' || r.name === 'login' || r.name === 'orgs') { setIntent(null); if (r.name === 'orgs') setPersona('multi'); }
    if (r.name === 'academy-apply') { setPersona('candidate'); setIntent('academy'); if (r.step) setAcademyApp({ ...NO_APP, draft: SAMPLE_DRAFT }); }
    if (r.name === 'academy-status') { // seed a submitted sample application so the status screens can be reviewed directly
      setPersonaRaw('candidate'); setInvites([]); setIntent('academy');
      setAcademyApp({ status: r.sim ?? 'pending', draft: SAMPLE_DRAFT, ref: 'VAP-SAMPLE-1042', submitted: '18 Dec 2026' });
      setMemberships([sampleApplicant(r.sim === 'approved' ? 'Active' : 'Pending approval')]);
      r = { name: 'academy-status' };
    }
    setReturnTo(null);
    go(r);
  };
  const reset = () => { setSession(null); setWorkspace(null); setReturnTo(null); setCart([]); setPersona('multi'); setProfileDone(true); setMfaOn(false); setIntent(null); setLang('en'); go({ name: 'home' }); };

  const authCtx: AuthCtxT = { route, go, lang, setLang, dir, toast: push, persona, setPersona, session, signOut, completeSignIn, returnTo, setReturnTo, pendingEmail, setPendingEmail, pendingName, setPendingName, profileDone, setProfileDone, workspace, setWorkspace, memberships, setMemberships, invites, setInvites, mfaOn, setMfaOn, social, setSocial, verifyMethod, setVerifyMethod, intent, setIntent, academyApp, setAcademyApp };
  const marketCtx = {
    route: (isAuth(route) ? { name: 'home' } : route) as Route, go, lang, setLang, dir, cart, toast: push, lastOrder, setLastOrder,
    add: (id: string) => {
      if (embed?.owned?.(id)) { push({ tone: 'info', title: 'Already in My Exams', body: 'You already have active access to this product, so it was not added to the cart.' }); return; }
      setCart((c) => (c.some((l) => l.productId === id) ? c : [...c, { productId: id, qty: 1 }])); push({ tone: 'success', title: 'Added to cart' });
    },
    remove: (id: string) => setCart((c) => c.filter((l) => l.productId !== id)),
    setQty: (id: string, q: number) => setCart((c) => c.map((l) => (l.productId === id ? { ...l, qty: Math.max(1, Math.min(10, q)) } : l))),
    clearCart: () => setCart([]),
    confirmed: embed?.purchased,
    session,
    requestAuth: (mode: 'login' | 'register', r: Route, reason?: 'checkout' | 'signin') => { if (mode === 'register' && reason !== 'checkout') { setReturnTo(null); go({ name: 'signup' }); return; } setReturnTo({ r, reason: reason ?? 'signin' }); go({ name: mode }); },
    openCandidate: embed && session ? () => embed.handoff({ kind: 'personal' }) : undefined,
    startAcademy: () => { setIntent('academy'); go(session ? { name: 'academy-apply' } : { name: 'register', intent: 'academy' }); },
    accountMenu: embed ? embed.accountMenu : [
      { label: 'Workspaces', icon: 'layers' as const, onSelect: () => go({ name: 'orgs' }) },
      { label: 'Account preferences', icon: 'settings' as const, onSelect: () => go({ name: 'prefs' }) },
      ...(academyApp.status !== 'none' ? [{ label: 'Academy application', icon: 'clipboard' as const, onSelect: () => go({ name: 'academy-status' }) }] : [{ label: 'Register your Academy', icon: 'store' as const, onSelect: () => { setIntent('academy'); go({ name: 'academy-apply' }); } }]),
      { label: '', divider: true },
      { label: 'Sign out', icon: 'logout' as const, danger: true, onSelect: signOut },
    ],
  };
  const current = JUMP.find((j) => keyOf(j.route) === keyOf(route));
  const r = route;
  return (
    <AppCtx.Provider value={marketCtx}>
      <AuthCtx.Provider value={authCtx}>
        <div ref={top} dir={dir} lang={lang} className={cx('flex w-full flex-col overflow-x-clip bg-app text-ink', embed ? 'min-h-0 flex-1 overflow-y-auto' : 'min-h-screen')} style={{ fontFamily: 'var(--font-body)' }}>
          {(() => { const bar = (<>
              {!embed && <><span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="shield" size={13} />VCS Auth & Onboarding prototype</span>
              <span className="hidden text-white/60 xl:inline">Simulated responses · no real authentication</span>
              <span className={cx('hidden rounded-full px-2 py-0.5 sm:inline', session ? 'bg-success/30' : 'bg-white/10')}>{session ? `Signed in · ${PERSONAS.find((p) => p.id === persona)!.label}` : 'Signed out'}</span></>}
              <label className="ms-auto flex items-center gap-2"><span className="hidden text-white/70 sm:inline">Jump to</span>
                <select value={current ? keyOf(current.route) : ''} onChange={(e) => { const j = JUMP.find((x) => keyOf(x.route) === e.target.value); if (j) jump(j.route); }} aria-label="Jump to prototype page"
                  className={cx('h-7 max-w-[220px] rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink', focusRing)}>
                  {!current && <option value="">Current flow step</option>}
                  {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.group === g).map((j) => <option key={j.label} value={keyOf(j.route)}>{j.label}</option>)}</optgroup>)}
                </select>
              </label>
              {!embed && <><button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)} title="Reset prototype">Reset</button></>}
          </>); return embed ? (embed.tools ? createPortal(<div className="flex flex-wrap items-center gap-2">{bar}</div>, embed.tools) : null) : <div className="bg-ink text-white"><div className="mx-auto flex min-h-[34px] max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6 lg:px-8">{bar}</div></div>; })()}
          {isAuth(r) ? (
            <div key={keyOf(r)} className="flex-1">
              {r.name === 'signup' && <SignUpChoicePage />}
              {r.name === 'register' && <RegisterPage intent={r.intent ?? intent ?? 'candidate'} />}
              {r.name === 'academy-apply' && <AcademyApplyPage step={r.step} />}
              {r.name === 'academy-status' && <AcademyStatusPage sim={r.sim} />}
              {r.name === 'onboarded' && <OnboardedPage />}
              {r.name === 'login' && <LoginPage />}
              {r.name === 'verify' && <VerifyPage />}
              {r.name === 'forgot' && <ForgotPage />}
              {r.name === 'reset' && <ResetPage />}
              {r.name === 'mfa' && (r.mode === 'setup' ? <MfaSetupPage /> : <MfaChallengePage />)}
              {r.name === 'redirect' && <RedirectPage />}
              {r.name === 'profile' && <ProfileWizardPage />}
              {r.name === 'orgs' && <OrgsPage />}
              {r.name === 'invite' && <InvitePage />}
              {r.name === 'prefs' && <PrefsPage tab={r.tab} />}
              {r.name === 'state' && <StatesPage kind={r.kind} />}
              {r.name === 'handoff' && <HandoffPage />}
            </div>
          ) : (
            <>
              <MarketHeader />
              <main className="flex-1" key={keyOf(r)}>
                {r.name === 'home' && <HomePage />}
                {r.name === 'industries' && <IndustriesPage />}
                {r.name === 'category' && <CategoryPage id={r.id} />}
                {r.name === 'search' && <SearchPage q={r.q} industry={r.industry} type={r.type} academy={r.academy} />}
                {r.name === 'academies' && <AcademiesPage />}
                {r.name === 'academy' && (ACADEMIES.some((v) => v.id === r.id) ? <AcademyPage id={r.id} /> : <MarketNotFound title="Academy not found" body="This Academy isn’t in the marketplace. The link may be mistyped or the Academy may no longer be listed." label="Browse Academies" to={{ name: 'academies' }} />)}
                {r.name === 'product' && (PRODUCTS.length ? <ProductPage id={r.id} /> : <MarketNotFound title="Product not found" body="This product isn’t in the marketplace." label="Browse Academies" to={{ name: 'academies' }} />)}
                {r.name === 'cart' && <CartPage />}
                {r.name === 'confirmation' && (PAY_STATUSES.includes(r.status) ? <ConfirmationPage status={r.status} /> : <MarketNotFound title="Order status not found" body="This checkout address doesn’t match an order step. Your cart is kept." label="Go to cart" to={{ name: 'cart' }} />)}
              </main>
              <MarketFooter />
            </>
          )}
          <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
        </div>
      </AuthCtx.Provider>
    </AppCtx.Provider>
  );
};
