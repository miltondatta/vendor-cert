/* VCS · Milestone 3 — shared authentication & onboarding components. Built on the Milestone 1 kit (vcs/ui, vcs/shell). */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Menu, Select, Toggle, cx, focusRing, controlBase, controlState, type MenuItem } from '@/components/ui';
import { BrandMark, LANGS, type Lang } from '@/layouts/AppShell';
import type { Route } from '@/features/marketplace/market/components';
import { TIMEZONES, type Invitation, type Membership, type Persona, type AcademyApp } from '@/data/domain/authentication';

/* ---------------- routing & context ---------------- */
export type StateKind = 'session-expired' | 'unauthorized' | 'suspended' | 'deactivated' | 'verification-required' | 'invite-expired' | 'offline' | 'unavailable' | 'profile-incomplete' | 'org-denied';
export type AuthRoute =
  | { name: 'signup' } | { name: 'register'; intent?: Intent } | { name: 'login' }
  | { name: 'academy-apply'; step?: number } | { name: 'academy-status'; sim?: 'pending' | 'approved' } | { name: 'onboarded' } | { name: 'verify' } | { name: 'forgot' } | { name: 'reset' }
  | { name: 'mfa'; mode: 'setup' | 'challenge' } | { name: 'redirect' } | { name: 'profile' } | { name: 'orgs' }
  | { name: 'invite' } | { name: 'prefs'; tab?: string } | { name: 'state'; kind: StateKind } | { name: 'handoff' };
export type AnyRoute = Route | AuthRoute;
export type Intent = 'candidate' | 'academy';
export type Workspace = { kind: 'personal' } | { kind: 'org'; m: Membership } | { kind: 'admin' };
export type Toaster = (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void;

export type AuthCtxT = {
  route: AnyRoute; go: (r: AnyRoute) => void; lang: Lang; setLang: (l: Lang) => void; dir: 'ltr' | 'rtl'; toast: Toaster;
  persona: Persona; setPersona: (p: Persona) => void;
  session: { name: string; email: string } | null; signOut: () => void;
  /** Called once the identity provider reports success. Starts the server-driven, role-aware redirect. */
  completeSignIn: (opts?: { newAccount?: boolean }) => void;
  returnTo: { r: AnyRoute; reason: 'checkout' | 'signin' | 'invite' | 'academy' } | null; setReturnTo: (v: AuthCtxT['returnTo']) => void;
  pendingEmail: string; setPendingEmail: (e: string) => void;
  pendingName: string; setPendingName: (n: string) => void;
  profileDone: boolean; setProfileDone: (v: boolean) => void;
  workspace: Workspace | null; setWorkspace: (w: Workspace | null) => void;
  memberships: Membership[]; setMemberships: (m: Membership[]) => void;
  invites: Invitation[]; setInvites: (i: Invitation[]) => void;
  mfaOn: boolean; setMfaOn: (v: boolean) => void;
  social: boolean; setSocial: (v: boolean) => void;
  verifyMethod: 'link' | 'code'; setVerifyMethod: (v: 'link' | 'code') => void;
  /** Which sign-up journey the visitor chose. Not an account type — the identity stays global. */
  intent: Intent | null; setIntent: (i: Intent | null) => void;
  academyApp: AcademyApp; setAcademyApp: (a: AcademyApp) => void;
};
export const AuthCtx = createContext<AuthCtxT>(null as unknown as AuthCtxT);
export const useAuth = () => useContext(AuthCtx);

/* ---------------- i18n (core auth strings) ---------------- */
const AT: Record<string, Record<Lang, string>> = {
  signIn: { en: 'Sign in', bn: 'সাইন ইন', ar: 'تسجيل الدخول', fr: 'Se connecter', es: 'Iniciar sesión' },
  createAccount: { en: 'Create account', bn: 'অ্যাকাউন্ট তৈরি করুন', ar: 'إنشاء حساب', fr: 'Créer un compte', es: 'Crear cuenta' },
  email: { en: 'Email address', bn: 'ইমেইল ঠিকানা', ar: 'البريد الإلكتروني', fr: 'Adresse e-mail', es: 'Correo electrónico' },
  password: { en: 'Password', bn: 'পাসওয়ার্ড', ar: 'كلمة المرور', fr: 'Mot de passe', es: 'Contraseña' },
  fullName: { en: 'Full name', bn: 'পূর্ণ নাম', ar: 'الاسم الكامل', fr: 'Nom complet', es: 'Nombre completo' },
  forgot: { en: 'Forgot password?', bn: 'পাসওয়ার্ড ভুলে গেছেন?', ar: 'هل نسيت كلمة المرور؟', fr: 'Mot de passe oublié ?', es: '¿Olvidaste tu contraseña?' },
  continue: { en: 'Continue', bn: 'চালিয়ে যান', ar: 'متابعة', fr: 'Continuer', es: 'Continuar' },
  welcomeBack: { en: 'Welcome back', bn: 'আবার স্বাগতম', ar: 'مرحبًا بعودتك', fr: 'Bon retour parmi nous', es: 'Te damos la bienvenida de nuevo' },
  createTitle: { en: 'Create your VCS account', bn: 'আপনার VCS অ্যাকাউন্ট তৈরি করুন', ar: 'أنشئ حسابك في VCS', fr: 'Créez votre compte VCS', es: 'Crea tu cuenta de VCS' },
  verifyTitle: { en: 'Verify your email', bn: 'আপনার ইমেইল যাচাই করুন', ar: 'تحقّق من بريدك الإلكتروني', fr: 'Vérifiez votre adresse e-mail', es: 'Verifica tu correo electrónico' },
  backToSignIn: { en: 'Back to sign in', bn: 'সাইন ইনে ফিরে যান', ar: 'العودة إلى تسجيل الدخول', fr: 'Retour à la connexion', es: 'Volver a iniciar sesión' },
  workspaces: { en: 'Choose a workspace', bn: 'একটি ওয়ার্কস্পেস বেছে নিন', ar: 'اختر مساحة عمل', fr: 'Choisissez un espace de travail', es: 'Elige un espacio de trabajo' },
  prefs: { en: 'Account preferences', bn: 'অ্যাকাউন্ট পছন্দসমূহ', ar: 'تفضيلات الحساب', fr: 'Préférences du compte', es: 'Preferencias de la cuenta' },
};
export const at = (k: keyof typeof AT, l: Lang) => AT[k]?.[l] ?? AT[k].en;

/* ---------------- small pieces ---------------- */
export function ProtoPanel({ title = 'Prototype controls', children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-card border border-dashed border-warning/60 bg-warning-50/60 p-3', className)} role="group" aria-label={title}>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-warning-700"><Icon name="sliders" size={13} />{title}<span className="font-normal normal-case tracking-normal text-warning-700/80">· not part of the product UI</span></p>
      {children}
    </div>
  );
}
export function Seg<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={cx('rounded-full border px-2.5 py-1 text-[12px] font-medium cursor-pointer transition-colors', focusRing, o.value === value ? 'border-warning-700/40 bg-surface text-ink shadow-card' : 'border-transparent text-warning-700 hover:bg-surface/70')}>{o.label}</button>
      ))}
    </div>
  );
}
export const OrDivider = ({ label = 'or' }: { label?: string }) => <div className="my-5 flex items-center gap-3 text-[12px] text-ink-3"><span className="h-px flex-1 bg-line" />{label}<span className="h-px flex-1 bg-line" /></div>;

export function SocialButtons({ verb = 'Continue' }: { verb?: string }) {
  const { social, toast } = useAuth();
  if (!social) return null;
  const go = (p: string) => toast({ tone: 'info', title: `${p} sign-in`, body: 'Handled by the identity provider’s hosted flow. Shown only for providers enabled in VCS configuration.' });
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        {['Google', 'Microsoft'].map((p) => <Button key={p} type="button" variant="outline" className="w-full" onClick={() => go(p)}><span className="flex h-5 w-5 items-center justify-center rounded bg-surface-2 text-[11px] font-bold text-ink-2">{p[0]}</span>{verb} with {p}</Button>)}
      </div>
      <OrDivider />
    </>
  );
}

/* ---------------- 1. Authentication page layout ---------------- */
export function AuthLayout({ children, aside = true, wide }: { children: ReactNode; aside?: boolean; wide?: boolean }) {
  const { go, lang } = useAuth();
  return (
    <div className="flex min-h-[calc(100vh-34px)] flex-col bg-app lg:flex-row">
      {aside && (
        <aside className="relative hidden w-[44%] max-w-[620px] flex-col justify-between overflow-hidden bg-nav p-10 text-nav-text lg:flex xl:p-14">
          <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-80 w-80 rounded-full bg-brand-accent/20 blur-3xl" />
          <button onClick={() => go({ name: 'home' })} className={cx('relative w-fit rounded-control', focusRing)} aria-label="Back to the VCS marketplace"><BrandMark sub="Certification Preparation Marketplace" /></button>
          <div className="relative">
            <h2 className="max-w-md text-[30px] font-semibold leading-[38px] tracking-tight">One account for every certification journey.</h2>
            <p className="mt-3 max-w-md text-[15px] leading-6 text-nav-muted">Practise as a candidate today. Join Academy or corporate teams by invitation whenever you need to — no second account required.</p>
            <ul className="mt-8 space-y-4">
              {([['user', 'One global identity', 'The same sign-in works across the marketplace and every portal.'], ['building', 'Many organizations', 'Belong to several Academy and corporate teams, each with its own role.'], ['shield', 'Protected by design', 'Optional two-step verification, session controls and private recovery.']] as [IconName, string, string][]).map(([ic, h, b]) => (
                <li key={h} className="flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-white/10"><Icon name={ic} size={18} /></span><div><p className="text-[14px] font-semibold">{h}</p><p className="text-[13px] text-nav-muted">{b}</p></div></li>
              ))}
            </ul>
          </div>
          <p className="relative text-[12px] text-nav-muted">Independent practice examinations · VCS does not issue official certifications.</p>
        </aside>
      )}
      <div className="flex flex-1 flex-col">
        <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-8">
          <button onClick={() => go({ name: 'home' })} className={cx('rounded-control', aside && 'lg:invisible', focusRing)} aria-label="Back to the VCS marketplace"><BrandMark onDark={false} sub="Marketplace" /></button>
          <div className="flex items-center gap-1">
            <LanguageSelect compact />
            <Button variant="ghost" size="sm" leftIcon="help" onClick={() => go({ name: 'state', kind: 'unavailable' })} className="hidden sm:inline-flex">Help</Button>
          </div>
        </div>
        <main className="flex flex-1 items-start justify-center px-4 pb-12 pt-2 sm:items-center sm:px-8">
          <div className={cx('w-full', wide ? 'max-w-[900px]' : 'max-w-[440px]')} lang={lang}>{children}</div>
        </main>
      </div>
    </div>
  );
}
export function AuthHeading({ icon, title, body, tone = 'brand' }: { icon?: IconName; title: string; body?: ReactNode; tone?: 'brand' | 'success' | 'warning' | 'error' }) {
  const toneCls = { brand: 'bg-brand-50 text-brand-dark', success: 'bg-success-50 text-success-700', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700' }[tone];
  return (
    <div className="mb-6">
      {icon && <span className={cx('mb-4 flex h-12 w-12 items-center justify-center rounded-card', toneCls)}><Icon name={icon} size={24} /></span>}
      <h1 className="text-[26px] font-semibold leading-8 tracking-tight text-ink">{title}</h1>
      {body && <p className="mt-2 text-[14px] leading-6 text-ink-2">{body}</p>}
    </div>
  );
}

/* ---------------- 2. Password field + strength ---------------- */
export function PasswordField({ id, value, onChange, invalid, autoComplete = 'current-password', placeholder, describedBy }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean; autoComplete?: string; placeholder?: string; describedBy?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={invalid || undefined} aria-describedby={describedBy}
        className={cx(controlBase, controlState(invalid), 'h-11 pe-11 ps-3')} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
        className={cx('absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer', focusRing)}>
        {show ? <span className="relative"><Icon name="eye" size={18} /><span className="absolute start-1/2 top-1/2 h-[2px] w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded bg-current" /></span> : <Icon name="eye" size={18} />}
      </button>
    </div>
  );
}
export const passwordChecks = (pw: string) => [
  { label: 'At least 10 characters', ok: pw.length >= 10 },
  { label: 'Upper and lower case letters', ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
  { label: 'At least one number', ok: /\d/.test(pw) },
  { label: 'At least one symbol', ok: /[^A-Za-z0-9]/.test(pw) },
];
export const passwordOk = (pw: string) => passwordChecks(pw).every((c) => c.ok);
export function PasswordStrength({ value, id }: { value: string; id?: string }) {
  const checks = passwordChecks(value);
  const score = checks.filter((c) => c.ok).length;
  const label = value ? ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score] : 'Enter a password';
  const bar = ['bg-error', 'bg-error', 'bg-warning', 'bg-brand-accent', 'bg-success'][score];
  return (
    <div id={id} className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full transition-colors', value && i < Math.max(1, score) ? bar : 'bg-line')} />)}</div>
      <p className="mt-1.5 text-[12px] text-ink-3">Strength: <b className="font-medium text-ink-2">{label}</b></p>
      <ul className="mt-1.5 grid gap-x-3 gap-y-1 sm:grid-cols-2">
        {checks.map((c) => <li key={c.label} className={cx('flex items-center gap-1.5 text-[12px]', c.ok ? 'text-success-700' : 'text-ink-3')}><Icon name={c.ok ? 'check-circle' : 'x-circle'} size={13} className={c.ok ? '' : 'opacity-50'} />{c.label}<span className="sr-only">{c.ok ? ' — met' : ' — not met'}</span></li>)}
      </ul>
    </div>
  );
}

/* ---------------- 3. Verification code input ---------------- */
export function CodeInput({ value, onChange, length = 6, invalid, disabled, label = 'Verification code' }: { value: string; onChange: (v: string) => void; length?: number; invalid?: boolean; disabled?: boolean; label?: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const set = (i: number, ch: string) => {
    const digits = ch.replace(/\D/g, '');
    if (!digits) return;
    const next = (value.slice(0, i) + digits + value.slice(i + digits.length)).slice(0, length);
    onChange(next);
    refs.current[Math.min(length - 1, i + digits.length)]?.focus();
  };
  return (
    <div role="group" aria-label={label} className="flex justify-between gap-2" dir="ltr">
      {Array.from({ length }).map((_, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={length} aria-label={`Digit ${i + 1} of ${length}`} disabled={disabled} aria-invalid={invalid || undefined}
          value={value[i] ?? ''} onChange={(e) => set(i, e.target.value)} onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') { e.preventDefault(); onChange(value.slice(0, i) + value.slice(i + 1)); if (!value[i]) refs.current[Math.max(0, i - 1)]?.focus(); }
            if (e.key === 'ArrowLeft') refs.current[Math.max(0, i - 1)]?.focus();
            if (e.key === 'ArrowRight') refs.current[Math.min(length - 1, i + 1)]?.focus();
          }}
          className={cx('h-14 w-full min-w-0 max-w-[56px] rounded-control border bg-surface text-center text-[22px] font-semibold tabular text-ink transition-colors focus:outline-none focus:ring-2 disabled:bg-surface-2',
            invalid ? 'border-error focus:ring-error/25' : value[i] ? 'border-brand-200 focus:border-brand focus:ring-brand-accent/25' : 'border-line focus:border-brand focus:ring-brand-accent/25')} />
      ))}
    </div>
  );
}
export function useCooldown(seconds = 30) {
  const [left, setLeft] = useState(0);
  useEffect(() => { if (!left) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return { left, start: () => setLeft(seconds) };
}

/* ---------------- 4. Authentication alert & success ---------------- */
export const AuthAlert = Alert;
export function AuthSuccess({ title, body, children, icon = 'check-circle' }: { title: string; body?: ReactNode; children?: ReactNode; icon?: IconName }) {
  useEffect(() => { window.scrollTo?.({ top: 0 }); }, []);
  return (
    <div className="text-center animate-in fade-in zoom-in-95 duration-300" role="status">
      <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-success-50 text-success ring-8 ring-success-50/50"><Icon name={icon} size={32} /></span>
      <h1 className="text-[24px] font-semibold tracking-tight">{title}</h1>
      {body && <p className="mx-auto mt-2 max-w-sm text-[14px] leading-6 text-ink-2">{body}</p>}
      {children && <div className="mt-6 flex flex-col gap-2">{children}</div>}
    </div>
  );
}

/* ---------------- 5. Language & timezone selectors ---------------- */
export function LanguageSelect({ compact, value, onChange, id }: { compact?: boolean; value?: Lang; onChange?: (l: Lang) => void; id?: string }) {
  const ctx = useAuth();
  const cur = value ?? ctx.lang, set = onChange ?? ctx.setLang;
  if (!compact) return <Select id={id} value={cur} onChange={(v) => set(v as Lang)} options={LANGS.map((l) => ({ value: l.code, label: `${l.native} — ${l.label}`, hint: l.dir === 'rtl' ? 'RTL' : undefined }))} />;
  const l = LANGS.find((x) => x.code === cur)!;
  return (
    <Menu width="w-52" items={LANGS.map((x) => ({ label: `${x.native}${x.dir === 'rtl' ? '  (RTL)' : ''}`, checked: x.code === cur, onSelect: () => set(x.code) }))}
      trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Language: ${l.label}`} className={cx('flex h-9 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="globe" size={17} />{l.native}<Icon name="chevron-down" size={14} /></button>} />
  );
}
export const TimezoneSelect = ({ value, onChange, id, invalid }: { value: string | null; onChange: (v: string) => void; id?: string; invalid?: boolean }) =>
  <Select id={id} value={value} onChange={onChange} options={TIMEZONES} placeholder="Select timezone" invalid={invalid} />;

/* ---------------- 6. Organization logo, card, invitation ---------------- */
export const OrgLogo = ({ initials, tone, size = 44 }: { initials: string; tone: string; size?: number }) =>
  <span style={{ width: size, height: size, fontSize: size * 0.34 }} className={cx('flex shrink-0 items-center justify-center rounded-control font-bold', tone)}>{initials}</span>;
const statusTone = { Active: 'success', 'Pending approval': 'warning', Suspended: 'error' } as const;

export function OrgCard({ m, active, busy, onEnter, pendingAction }: { m: Membership; active?: boolean; busy?: boolean; onEnter: () => void; pendingAction?: { label: string; onClick: () => void } }) {
  const can = m.status === 'Active';
  return (
    <article className={cx('flex flex-col gap-4 rounded-card border bg-surface p-4 shadow-card transition-colors sm:flex-row sm:items-center', active ? 'border-brand ring-2 ring-brand-accent/30' : 'border-line')}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <OrgLogo initials={m.initials} tone={m.tone} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{m.org}{active && <Badge tone="brand" dot>Active workspace</Badge>}</p>
          <p className="mt-0.5 text-[13px] text-ink-3">{m.orgType} · Role: <span className="font-medium text-ink-2">{m.role}</span> · Member since {m.since}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 sm:justify-end">
        <Badge tone={statusTone[m.status]} dot>{m.status}</Badge>
        {pendingAction && m.status === 'Pending approval' ? <Button size="sm" variant="outline" onClick={pendingAction.onClick} className="min-w-[132px]">{pendingAction.label}</Button>
          : active ? <Button variant="outline" size="sm" leftIcon="arrow-right" onClick={onEnter}>Open</Button>
          : <Button size="sm" variant={can ? 'primary' : 'outline'} disabled={!can || busy} loading={busy} onClick={onEnter} className="min-w-[132px]">{busy ? 'Checking access' : can ? 'Enter workspace' : m.status === 'Suspended' ? 'Access paused' : 'Awaiting approval'}</Button>}
      </div>
    </article>
  );
}
export function InvitationCard({ inv, busy, onAccept, onDecline }: { inv: Invitation; busy?: 'accept' | 'decline'; onAccept: () => void; onDecline: () => void }) {
  return (
    <article className="rounded-card border border-brand-100 bg-brand-50/40 p-4">
      <div className="flex items-start gap-3">
        <OrgLogo initials={inv.initials} tone={inv.tone} size={40} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{inv.org} <span className="text-[13px] font-normal text-ink-3">· {inv.kind === 'academy' ? 'Academy' : 'Corporate organization'}</span></p>
          <p className="mt-0.5 text-[13px] text-ink-2"><b className="font-medium">{inv.inviter}</b> invited you as <b className="font-medium">{inv.role}</b></p>
          <p className="mt-1 flex items-center gap-1 text-[12px] text-ink-3"><Icon name="clock" size={12} />Expires {inv.expires}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button size="sm" variant="ghost" disabled={!!busy} loading={busy === 'decline'} onClick={onDecline}>Decline</Button>
        <Button size="sm" disabled={!!busy} loading={busy === 'accept'} onClick={onAccept}>Accept invitation</Button>
      </div>
    </article>
  );
}

/* ---------------- 7. Organization (workspace) switcher + account shell ---------------- */
export const workspaceLabel = (w: Workspace | null) => (!w ? 'No workspace selected' : w.kind === 'personal' ? 'Personal · Candidate' : w.kind === 'admin' ? 'Platform administration' : w.m.org);
export function WorkspaceSwitcher() {
  const { workspace, memberships, go } = useAuth();
  const items: MenuItem[] = [
    { label: 'Personal · Candidate', icon: 'user', checked: workspace?.kind === 'personal', onSelect: () => go({ name: 'orgs' }) },
    ...memberships.filter((m) => m.status === 'Active').map((m) => ({ label: m.org, icon: (m.kind === 'academy' ? 'store' : 'building') as IconName, checked: workspace?.kind === 'org' && workspace.m.id === m.id, onSelect: () => go({ name: 'orgs' }) })),
    { label: '', divider: true },
    { label: 'All workspaces & invitations', icon: 'layers', onSelect: () => go({ name: 'orgs' }) },
  ];
  const w = workspace;
  return (
    <Menu width="w-72" align="start" items={items} header={<p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Switch workspace · access checked on entry</p>}
      trigger={({ toggle, open }) => (
        <button onClick={toggle} aria-expanded={open} aria-label={`Current workspace: ${workspaceLabel(w)}`} className={cx('flex h-10 max-w-[260px] items-center gap-2 rounded-control border border-line bg-surface ps-1.5 pe-2 text-start hover:border-line-strong cursor-pointer', focusRing)}>
          {w?.kind === 'org' ? <OrgLogo initials={w.m.initials} tone={w.m.tone} size={28} /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-dark"><Icon name={w?.kind === 'admin' ? 'shield' : 'user'} size={15} /></span>}
          <span className="hidden min-w-0 sm:block"><span className="block truncate text-[13px] font-semibold leading-4">{workspaceLabel(w)}</span><span className="block text-[11px] text-ink-3">{w?.kind === 'org' ? w.m.role : w ? 'Active' : 'Select to continue'}</span></span>
          <Icon name="chevrons-up-down" size={15} className="text-ink-3" />
        </button>
      )} />
  );
}
export function AccountShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const { session, go, signOut } = useAuth();
  const name = session?.name ?? 'Signed-out visitor';
  return (
    <div className="min-h-[calc(100vh-34px)] bg-app">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className={cx('mx-auto flex h-16 items-center gap-3 px-4 sm:px-6', wide ? 'max-w-[1200px]' : 'max-w-[1040px]')}>
          <button onClick={() => go({ name: 'home' })} className={cx('shrink-0 rounded-control', focusRing)} aria-label="VCS marketplace"><BrandMark onDark={false} sub="Account" collapsed /></button>
          {session && <WorkspaceSwitcher />}
          <div className="ms-auto flex items-center gap-1">
            <LanguageSelect compact />
            {session && <Menu width="w-60" items={[{ label: 'Workspaces', icon: 'layers', onSelect: () => go({ name: 'orgs' }) }, { label: 'Account preferences', icon: 'settings', onSelect: () => go({ name: 'prefs' }) }, { label: 'Back to marketplace', icon: 'store', onSelect: () => go({ name: 'home' }) }, { label: '', divider: true }, { label: 'Sign out', icon: 'logout', danger: true, onSelect: signOut }]}
              header={<div className="px-2.5 py-1.5"><p className="truncate text-[13px] font-semibold">{name}</p><p className="truncate text-[12px] text-ink-3">{session.email}</p></div>}
              trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Account menu for ${name}`} className={cx('rounded-full p-0.5 hover:bg-surface-2 cursor-pointer', focusRing)}><Avatar name={name} size={32} /></button>} />}
          </div>
        </div>
      </header>
      <main className={cx('mx-auto px-4 py-8 sm:px-6', wide ? 'max-w-[1200px]' : 'max-w-[1040px]')}>{children}</main>
    </div>
  );
}

/* ---------------- 8. Notification preferences ---------------- */
export type NotifKey = 'exam' | 'purchase' | 'learning' | 'org' | 'security' | 'marketing';
export const NOTIF_ROWS: { key: NotifKey; label: string; desc: string; locked?: boolean }[] = [
  { key: 'security', label: 'Security alerts', desc: 'New sign-ins, password and two-step changes', locked: true },
  { key: 'exam', label: 'Examination notifications', desc: 'Results ready, attempts expiring, scheduled exams' },
  { key: 'purchase', label: 'Purchase notifications', desc: 'Receipts, payment status and access changes' },
  { key: 'learning', label: 'Learning notifications', desc: 'Readiness tips and recommended practice' },
  { key: 'org', label: 'Organization activity', desc: 'Invitations, role changes and assignments' },
  { key: 'marketing', label: 'Product news & offers', desc: 'Occasional updates from VCS (optional)' },
];
export type NotifState = Record<NotifKey, { email: boolean; app: boolean }>;
export function NotificationPrefs({ value, onChange }: { value: NotifState; onChange: (v: NotifState) => void }) {
  const set = (k: NotifKey, ch: 'email' | 'app', v: boolean) => onChange({ ...value, [k]: { ...value[k], [ch]: v } });
  return (
    <div className="overflow-hidden rounded-card border border-line">
      <div className="hidden grid-cols-[1fr_88px_88px] gap-2 border-b border-line bg-surface-2 px-4 py-2 text-[12px] font-semibold text-ink-3 sm:grid"><span>Notification</span><span className="text-center">Email</span><span className="text-center">In-app</span></div>
      <ul className="divide-y divide-line">
        {NOTIF_ROWS.map((r) => (
          <li key={r.key} className="grid grid-cols-2 items-center gap-x-2 gap-y-2 px-4 py-3 sm:grid-cols-[1fr_88px_88px]">
            <div className="col-span-2 sm:col-span-1"><p className="flex items-center gap-1.5 text-[14px] font-medium">{r.label}{r.locked && <Badge tone="neutral"><Icon name="lock" size={11} />Required</Badge>}</p><p className="text-[12px] text-ink-3">{r.desc}</p></div>
            {(['email', 'app'] as const).map((ch) => (
              <div key={ch} className="flex items-center gap-2 sm:justify-center"><Toggle size="sm" checked={value[r.key][ch]} disabled={r.locked} onChange={(v) => set(r.key, ch, v)} label={<span className="sr-only">{r.label} by {ch === 'email' ? 'email' : 'in-app'}</span>} /><span className="text-[12px] text-ink-3 sm:hidden">{ch === 'email' ? 'Email' : 'In-app'}</span></div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- 9. Account state panel (reusable error / status pages) ---------------- */
export const STATES: Record<StateKind, { icon: IconName; tone: 'brand' | 'warning' | 'error'; title: string; body: string; primary: string; secondary?: string; ref?: string }> = {
  'session-expired': { icon: 'clock', tone: 'warning', title: 'Your session has expired', body: 'For your security you were signed out after a period of inactivity. Sign in again to continue where you left off.', primary: 'Sign in again', secondary: 'Back to marketplace' },
  unauthorized: { icon: 'lock', tone: 'error', title: 'You don’t have access to this page', body: 'Your account is signed in, but it does not have permission for this area. If you think this is a mistake, ask your organization administrator.', primary: 'Go to my workspaces', secondary: 'Contact support', ref: 'AUTH-403' },
  suspended: { icon: 'x-circle', tone: 'error', title: 'Your account is suspended', body: 'Access has been paused while our team reviews your account. Your purchases and results are kept safe. We’ve emailed you the details.', primary: 'Contact support', secondary: 'Read account policies', ref: 'ACC-SUSP' },
  deactivated: { icon: 'user', tone: 'warning', title: 'This account was deactivated', body: 'The account was closed at the owner’s request. It can be restored within 30 days of closure by contacting support.', primary: 'Request reactivation', secondary: 'Create a new account' },
  'verification-required': { icon: 'mail', tone: 'brand', title: 'Verify your email to continue', body: 'We need to confirm your email address before you can purchase products or join organizations.', primary: 'Verify email', secondary: 'Use a different email' },
  'invite-expired': { icon: 'ticket', tone: 'warning', title: 'This invitation has expired', body: 'Invitations are valid for 7 days. Ask the person who invited you to send a new one — your account is not affected.', primary: 'Go to my workspaces', secondary: 'Back to marketplace' },
  offline: { icon: 'wifi-off', tone: 'warning', title: 'You’re offline', body: 'We can’t reach VCS right now. Check your internet connection — anything you entered on this page is kept until you retry.', primary: 'Try again' },
  unavailable: { icon: 'alert', tone: 'warning', title: 'Service temporarily unavailable', body: 'Sign-in is briefly unavailable while we fix an issue. No action is needed from you. Please try again in a few minutes.', primary: 'Try again', secondary: 'View service status', ref: 'SVC-503' },
  'profile-incomplete': { icon: 'clipboard', tone: 'brand', title: 'Finish setting up your profile', body: 'A few details — your country, language and timezone — are needed so we can show exam times and prices correctly.', primary: 'Complete profile', secondary: 'Remind me later' },
  'org-denied': { icon: 'building', tone: 'error', title: 'Organization access denied', body: 'Your membership in this organization isn’t active, so its workspace can’t be opened. Your personal account is unaffected.', primary: 'Choose another workspace', secondary: 'Contact the organization', ref: 'ORG-403' },
};
export function StatePanel({ kind, onPrimary, onSecondary, compact }: { kind: StateKind; onPrimary: () => void; onSecondary?: () => void; compact?: boolean }) {
  const s = STATES[kind];
  const tone = { brand: 'bg-brand-50 text-brand-dark', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700' }[s.tone];
  return (
    <div className={cx('text-center', compact ? 'p-5' : 'px-6 py-10')} role={s.tone === 'error' ? 'alert' : 'status'}>
      <span className={cx('mx-auto flex items-center justify-center rounded-full', tone, compact ? 'h-11 w-11' : 'h-16 w-16')}><Icon name={s.icon} size={compact ? 22 : 30} /></span>
      <h2 className={cx('mt-4 font-semibold tracking-tight', compact ? 'text-[15px]' : 'text-[22px]')}>{s.title}</h2>
      <p className={cx('mx-auto mt-2 max-w-md text-ink-2', compact ? 'line-clamp-3 text-[12px]' : 'text-[14px] leading-6')}>{s.body}</p>
      {!compact && <div className="mt-6 flex flex-col-reverse justify-center gap-2 sm:flex-row">{s.secondary && <Button variant="outline" onClick={onSecondary}>{s.secondary}</Button>}<Button onClick={onPrimary}>{s.primary}</Button></div>}
      {!compact && s.ref && <p className="mt-5 text-[12px] text-ink-3">Reference <span className="font-mono">{s.ref}</span> · share this with support if you need help</p>}
    </div>
  );
}

/* ---------------- 10. Journey steps (shows where a sign-up journey is) ---------------- */
export function JourneySteps({ steps, current, label }: { steps: string[]; current: number; label: string }) {
  return (
    <ol aria-label={label} className="mb-6 flex items-center gap-1.5">
      {steps.map((s, i) => (
        <li key={s} className="flex min-w-0 flex-1 flex-col gap-1" aria-current={i === current ? 'step' : undefined}>
          <span className={cx('h-1 rounded-full', i < current ? 'bg-brand' : i === current ? 'bg-brand-accent' : 'bg-line')} />
          <span className={cx('truncate text-[11px]', i === current ? 'font-semibold text-ink' : i < current ? 'text-ink-2' : 'text-ink-3')}>{s}</span>
        </li>
      ))}
    </ol>
  );
}
export const CANDIDATE_JOURNEY = ['Account', 'Verify email', 'Profile', 'Done'];
export const ACADEMY_JOURNEY = ['Your account', 'Organization', 'Verification', 'Review', 'Approval'];
