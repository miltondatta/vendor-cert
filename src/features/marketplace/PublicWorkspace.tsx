/* VCS · Public marketplace, sign-in and onboarding.
   Reached before any session exists (see src/app/App.tsx) and embedded there once signed in. Real
   sign-in, sign-up and the Academy application go through Keycloak and the real backend (see
   src/services/auth and src/features/organization/OrganizationApplication.tsx) — the entry pages
   bundled here (sign-up choice, MFA, invitations, account preferences and the rest) are its sample
   fictional routing, unreachable in the real, signed-in app (see src/main.tsx). The marketplace
   pages (home, search, product, cart…) are real screens; their catalogue is still sample data. */
import { useEffect, useRef, useState } from 'react';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, useToasts, type MenuItem } from '@/components/ui';
import { LANGS, type Lang } from '@/layouts/AppShell';
import { AppCtx, MarketFooter, MarketHeader, type CartLine, type PayStatus, type Route } from '@/features/marketplace/market/components';
import { CartPage, CategoryPage, ConfirmationPage, HomePage, IndustriesPage, MarketNotFound, ProductPage, SearchPage, AcademyPage, AcademiesPage } from '@/features/marketplace/market/pages';
import { ACADEMIES, PRODUCTS } from '@/data/domain/marketplace';
import { AuthCtx, type AnyRoute, type AuthCtxT, type AuthRoute, type Intent, type Workspace } from '@/features/authentication/kit';
import { ForgotPage, LoginPage, MfaChallengePage, MfaSetupPage, RedirectPage, RegisterPage, ResetPage, SignUpChoicePage, VerifyPage } from '@/features/authentication/entry';
import { HandoffPage, InvitePage, OnboardedPage, OrgsPage, PrefsPage, ProfileWizardPage, StatesPage } from '@/features/authentication/account';
import { AcademyApplyPage, AcademyStatusPage } from '@/features/authentication/vendor';
import { INVITES, ME, MEMBERSHIPS, type Persona, type AcademyApp } from '@/data/domain/authentication';

const AUTH_NAMES = ['signup', 'academy-apply', 'academy-status', 'onboarded', 'register', 'login', 'verify', 'forgot', 'reset', 'mfa', 'redirect', 'profile', 'orgs', 'invite', 'prefs', 'state', 'handoff'];
const isAuth = (r: AnyRoute): r is AuthRoute => AUTH_NAMES.includes(r.name);
/** Checkout outcomes the confirmation page can show; any other value in the address bar is not a page. */
const PAY_STATUSES: PayStatus[] = ['processing', 'confirmed', 'failed', 'cancelled', 'pending'];
const NO_APP: AcademyApp = { status: 'none', draft: null, ref: '', submitted: '' };

const keyOf = (r: AnyRoute) => JSON.stringify(r);

/** Real, embedded hooks: the signed-in session, and workspace hand-off and confirmed orders, come from and are reported back to the real app (src/app/App.tsx) — not from the sample sign-in pages below. */
export type PublicEmbed = Embed<AnyRoute, string> & {
  session: AuthCtxT['session']; signIn: (s: NonNullable<AuthCtxT['session']>) => void; signOut: () => void;
  handoff: (w: Workspace) => void; purchased: (lines: CartLine[]) => Promise<{ id: string; at: string } | undefined> | void;
  /** True when the signed-in candidate already has active access to the product (no second purchase). */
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
  // The hand-off page opens the real workspace once embedded.
  useEffect(() => { if (embed && route.name === 'handoff' && workspace) embed.handoff(workspace); }, [route, workspace]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPersona = (p: Persona) => { setPersonaRaw(p); setMemberships(MEMBERSHIPS[p]); setInvites(INVITES[p]); setAcademyApp(NO_APP); };
  const signOut = () => { setSession(null); setWorkspace(null); setReturnTo(null); setIntent(null); go({ name: 'home' }); push({ tone: 'info', title: 'You’re signed out' }); };
  const completeSignIn: AuthCtxT['completeSignIn'] = (opts) => {
    if (opts?.newAccount) { setPersona('candidate'); setProfileDone(false); }
    setSession(opts?.newAccount ? { name: pendingName || ME.name, email: pendingEmail || ME.email } : { name: ME.name, email: ME.email });
    go({ name: 'redirect' });
  };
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
  const r = route;
  return (
    <AppCtx.Provider value={marketCtx}>
      <AuthCtx.Provider value={authCtx}>
        <div ref={top} dir={dir} lang={lang} className={cx('flex w-full flex-col overflow-x-clip bg-app text-ink', embed ? 'min-h-0 flex-1 overflow-y-auto' : 'min-h-screen')} style={{ fontFamily: 'var(--font-body)' }}>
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
