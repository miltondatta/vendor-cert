/* VCS · Milestone 3 — entry flows: registration, login, email verification, password recovery, two-step security, role-aware redirect. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, Field, Spinner, TextInput, cx, focusRing } from '@/components/ui';
import { ME, MEMBERSHIPS, PERSONAS, maskEmail, type Persona } from '@/data/domain/authentication';
import { AccountShell, AuthHeading, AuthLayout, AuthSuccess, CANDIDATE_JOURNEY, CodeInput, JourneySteps, OrDivider, PasswordField, PasswordStrength, ProtoPanel, Seg, SocialButtons, ACADEMY_JOURNEY, at, passwordOk, useAuth, useCooldown, type Intent } from '@/features/authentication/kit';
import { Avatar } from '@/components/ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LinkBtn = ({ onClick, children, className }: { onClick: () => void; children: ReactNode; className?: string }) =>
  <button type="button" onClick={onClick} className={cx('rounded font-medium text-brand-dark hover:underline cursor-pointer', focusRing, className)}>{children}</button>;

function ReturnNotice() {
  const { returnTo } = useAuth();
  if (!returnTo) return null;
  const text = returnTo.reason === 'academy' ? 'Sign in with your existing VCS account to register your training organization. No second account is needed.' : returnTo.reason === 'checkout' ? 'Sign in or create an account to complete your purchase. Your cart is saved and you’ll return to checkout.' : returnTo.reason === 'invite' ? 'Sign in with the invited email to accept your organization invitation.' : 'You’ll return to the page you were on after signing in.';
  return <div className="mb-5 flex gap-2 rounded-control border border-brand-100 bg-brand-50 px-3 py-2.5 text-[13px] text-brand-dark"><Icon name={returnTo.reason === 'checkout' ? 'cart' : 'arrow-left'} size={16} className="mt-0.5 shrink-0 rtl:-scale-x-100" />{text}</div>;
}
function SocialToggle() {
  const { social, setSocial } = useAuth();
  return <label className="mt-2 flex items-center gap-2 text-[12px] text-warning-700"><input type="checkbox" checked={social} onChange={(e) => setSocial(e.target.checked)} className="accent-[var(--vcs-warning)]" />Show social sign-in (only when a provider is enabled in VCS configuration)</label>;
}

/* =============== PAGE 1 · REGISTRATION =============== */
export function RegisterPage({ intent = 'candidate' }: { intent?: Intent }) {
  const { go, lang, setPendingEmail, setPendingName, setReturnTo, returnTo, setIntent, session } = useAuth();
  const academy = intent === 'academy';
  const toLogin = () => { if (academy) setReturnTo({ r: { name: 'academy-apply' }, reason: 'academy' }); go({ name: 'login' }); };
  const [f, setF] = useState({ name: '', email: '', pw: '', terms: false });
  const [touched, setTouched] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'success'>('idle');
  const [sim, setSim] = useState<'success' | 'exists' | 'network'>('success');
  const [err, setErr] = useState<null | 'network'>(null);
  const e = { name: f.name.trim().length < 2 ? 'Enter your full name' : '', email: !EMAIL_RE.test(f.email) ? 'Enter a valid email address, like name@example.com' : '', pw: !passwordOk(f.pw) ? 'Choose a password that meets all the requirements' : '', terms: !f.terms ? 'Accept the Terms and Privacy Notice to continue' : '' };
  const valid = !e.name && !e.email && !e.pw && !e.terms;
  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setTouched(true); setErr(null);
    if (!valid) { document.getElementById(e.name ? 'r-name' : e.email ? 'r-email' : e.pw ? 'r-pw' : 'r-terms')?.focus(); return; }
    setPhase('loading'); await wait(1200);
    // Non-revealing: a new address and an already-registered address get the SAME response.
    // For an existing account the server emails the owner a sign-in / reset notice instead of a verification code.
    if (sim === 'network') { setErr('network'); setPhase('idle'); return; }
    setPendingEmail(f.email); setPendingName(f.name.trim()); setIntent(intent); setPhase('success');
  };
  if (phase === 'success') return (
    <AuthLayout>
      <AuthSuccess icon="mail" title="Check your email" body={<>We’ve sent a message to <b className="font-medium text-ink">{maskEmail(f.email)}</b>. Follow it to verify your email and finish creating your account.</>}>
        <Button size="lg" onClick={() => go({ name: 'verify' })}>Enter verification code</Button>
        <p className="mt-1 text-[13px] text-ink-3">Already have a VCS account with this email? The message will help you sign in or reset your password instead.</p>
        <Button variant="ghost" onClick={() => go({ name: 'login' })}>{at('signIn', lang)}</Button>
      </AuthSuccess>
      {sim === 'exists' && <ProtoPanel className="mt-8"><p className="text-[12px] text-warning-700">Simulated: this email already has an account. The screen is identical by design; the server emails the existing owner a sign-in / password-reset notice instead of a code.</p></ProtoPanel>}
    </AuthLayout>
  );
  return (
    <AuthLayout>
      <JourneySteps label={academy ? 'Academy registration progress' : 'Candidate sign-up progress'} steps={academy ? ACADEMY_JOURNEY : CANDIDATE_JOURNEY} current={0} />
      <AuthHeading icon={academy ? 'store' : undefined} title={academy ? 'Register your Academy' : 'Create Candidate Account'} body={academy
        ? <>First, create <b className="font-medium text-ink">your personal VCS account</b>. Next you’ll register your training organization and submit it for review. Academy features unlock only after VCS approves the application.</>
        : 'Discover certification preparation, buy mock examinations, practise and track your readiness. One account works everywhere on VCS.'} />
      {academy && session && (
        <div className="mb-5 rounded-card border border-brand-100 bg-brand-50 p-4">
          <div className="flex items-center gap-3"><Avatar name={session.name} size={36} /><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">You’re signed in as {session.name}</p><p className="truncate text-[12px] text-ink-3">{maskEmail(session.email)} · your organization will be linked to this account</p></div></div>
          <Button className="mt-3 w-full" rightIcon="arrow-right" onClick={() => go({ name: 'academy-apply' })}>Continue to organization details</Button>
        </div>
      )}
      <ReturnNotice />
      {err === 'network' && <div className="mb-4"><Alert tone="error" title="We couldn’t reach VCS" action={<Button size="sm" variant="outline" leftIcon="refresh" onClick={() => setSim('success')}>Try again</Button>}>Check your connection and try again. Your details are still filled in.</Alert></div>}
      <SocialButtons verb="Sign up" />
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label={at('fullName', lang)} htmlFor="r-name" required error={touched ? e.name : undefined}><TextInput id="r-name" className="h-11" autoComplete="name" value={f.name} invalid={touched && !!e.name} onChange={(x) => setF({ ...f, name: x.target.value })} /></Field>
        <Field label={at('email', lang)} htmlFor="r-email" required error={touched ? e.email || undefined : undefined}><TextInput id="r-email" className="h-11" type="email" autoComplete="email" value={f.email} invalid={touched && !!e.email} onChange={(x) => setF({ ...f, email: x.target.value })} /></Field>
        <Field label={at('password', lang)} htmlFor="r-pw" required error={touched ? e.pw : undefined}>
          <PasswordField id="r-pw" value={f.pw} onChange={(v) => setF({ ...f, pw: v })} invalid={touched && !!e.pw} autoComplete="new-password" describedBy="r-pw-req" />
          <PasswordStrength value={f.pw} id="r-pw-req" />
        </Field>
        <div id="r-terms" tabIndex={-1}>
          <Checkbox checked={f.terms} onChange={(v) => setF({ ...f, terms: v })} invalid={touched && !!e.terms} label={<>I agree to the <a href="#" onClick={(x) => x.preventDefault()} className="font-medium text-brand-dark hover:underline">Terms of Service</a> and <a href="#" onClick={(x) => x.preventDefault()} className="font-medium text-brand-dark hover:underline">Privacy Notice</a></>} />
          {touched && e.terms && <p role="alert" className="ms-6 mt-1 text-[12px] text-error-700">{e.terms}</p>}
        </div>
        <Button type="submit" size="lg" loading={phase === 'loading'} className="mt-1 w-full">{phase === 'loading' ? 'Creating your account…' : academy ? 'Create account and continue' : 'Sign Up as Candidate'}</Button>
      </form>
      <p className="mt-5 text-center text-[14px] text-ink-2">{academy ? 'Already have a VCS account? ' : 'Already have an account? '}<LinkBtn onClick={toLogin}>{academy ? 'Sign in to continue' : at('signIn', lang)}</LinkBtn></p>
      <p className="mt-2 text-center text-[13px] text-ink-3">{academy ? 'Here to practise instead? ' : 'Training provider? '}<LinkBtn onClick={() => go({ name: 'register', intent: academy ? 'candidate' : 'academy' })}>{academy ? 'Create a candidate account' : 'Register as an Academy'}</LinkBtn></p>
      <ProtoPanel className="mt-8">
        <p className="mb-1.5 text-[12px] text-warning-700">Simulated server response on submit</p>
        <Seg label="Registration response" value={sim} onChange={setSim} options={[{ value: 'success', label: 'Success' }, { value: 'exists', label: 'Email already registered (same screen)' }, { value: 'network', label: 'Network error' }]} />
        <SocialToggle />
        {returnTo && <button onClick={() => setReturnTo(null)} className="mt-2 text-[12px] text-warning-700 underline cursor-pointer">Clear return destination</button>}
      </ProtoPanel>
    </AuthLayout>
  );
}

/* =============== PAGE 2 · LOGIN =============== */
type LoginErr = null | 'invalid' | 'unverified' | 'locked' | 'network';
export function LoginPage() {
  const { go, lang, persona, setPersona, completeSignIn, setPendingEmail, toast } = useAuth();
  const [f, setF] = useState({ email: '', pw: '', remember: true });
  const [touched, setTouched] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'success'>('idle');
  const [sim, setSim] = useState<'success' | Exclude<LoginErr, null>>('success');
  const [err, setErr] = useState<LoginErr>(null);
  const e = { email: !EMAIL_RE.test(f.email) ? 'Enter the email address you registered with' : '', pw: !f.pw ? 'Enter your password' : '' };
  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setTouched(true); setErr(null);
    if (e.email || e.pw) return;
    setPhase('loading'); await wait(1100);
    if (sim === 'success') { setPhase('success'); await wait(900); completeSignIn(); } else { setErr(sim); setPhase('idle'); }
  };
  if (phase === 'success') return (
    <AuthLayout><AuthSuccess title="You’re signed in" body="Checking which workspaces your account can open…"><div className="flex justify-center"><Spinner size={22} className="text-brand" /></div></AuthSuccess></AuthLayout>
  );
  return (
    <AuthLayout>
      <AuthHeading title={at('welcomeBack', lang)} body="One sign-in for everyone on VCS — candidates, Academy owners and staff, corporate teams and administrators. We’ll take you to the right workspace." />
      <ReturnNotice />
      {err === 'invalid' && <div className="mb-4"><Alert tone="error" title="Email or password is incorrect">Check your details and try again. After 5 unsuccessful attempts, sign-in is paused for 15 minutes.</Alert></div>}
      {err === 'unverified' && <div className="mb-4"><Alert tone="warning" title="Verify your email to sign in" action={<Button size="sm" variant="outline" onClick={() => { setPendingEmail(f.email); go({ name: 'verify' }); }}>Verify email</Button>}>We sent a verification email to {maskEmail(f.email || ME.email)} when you registered. You can request a new one.</Alert></div>}
      {err === 'locked' && <div className="mb-4"><Alert tone="error" title="Sign-in temporarily locked" action={<Button size="sm" variant="outline" onClick={() => go({ name: 'forgot' })}>Reset password</Button>}>Too many unsuccessful attempts. Try again in 15 minutes, or reset your password to unlock now.</Alert></div>}
      {err === 'network' && <div className="mb-4"><Alert tone="error" title="We couldn’t reach VCS" action={<Button size="sm" variant="outline" leftIcon="refresh" onClick={() => { setSim('success'); setErr(null); }}>Try again</Button>}>Check your internet connection. Nothing was submitted.</Alert></div>}
      <SocialButtons />
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label={at('email', lang)} htmlFor="l-email" required error={touched ? e.email : undefined}><TextInput id="l-email" className="h-11" type="email" autoComplete="username" value={f.email} invalid={(touched && !!e.email) || err === 'invalid'} onChange={(x) => setF({ ...f, email: x.target.value })} /></Field>
        <div>
          <div className="mb-1.5 flex items-center justify-between"><label htmlFor="l-pw" className="text-[13px] font-medium text-ink">{at('password', lang)} <span className="text-error">*</span></label><LinkBtn onClick={() => go({ name: 'forgot' })} className="text-[13px]">{at('forgot', lang)}</LinkBtn></div>
          <PasswordField id="l-pw" value={f.pw} onChange={(v) => setF({ ...f, pw: v })} invalid={(touched && !!e.pw) || err === 'invalid'} />
          {touched && e.pw && <p role="alert" className="mt-1.5 flex items-center gap-1 text-[12px] text-error-700"><Icon name="alert" size={13} />{e.pw}</p>}
        </div>
        <Checkbox checked={f.remember} onChange={(v) => setF({ ...f, remember: v })} label="Keep me signed in on this device" description="Don’t use on shared or public computers." />
        <Button type="submit" size="lg" loading={phase === 'loading'} className="w-full">{phase === 'loading' ? 'Signing in…' : at('signIn', lang)}</Button>
      </form>
      <p className="mt-5 text-center text-[14px] text-ink-2">New to VCS? <LinkBtn onClick={() => go({ name: 'signup' })}>{at('createAccount', lang)}</LinkBtn></p>
      <p className="mt-2 text-center text-[13px] text-ink-3">Trouble signing in? <LinkBtn onClick={() => toast({ tone: 'info', title: 'Help Center', body: 'Account & sign-in help articles open in the Help Center.' })}>Get help</LinkBtn></p>
      <ProtoPanel className="mt-8">
        <p className="mb-1.5 text-[12px] text-warning-700">Simulated response on Sign in</p>
        <Seg label="Login response" value={sim} onChange={setSim} options={[{ value: 'success', label: 'Success' }, { value: 'invalid', label: 'Invalid credentials' }, { value: 'unverified', label: 'Not verified' }, { value: 'locked', label: 'Locked' }, { value: 'network', label: 'Network error' }]} />
        <p className="mb-1.5 mt-3 text-[12px] text-warning-700">Account returned by the server (drives the role-aware redirect)</p>
        <Seg<Persona> label="Signed-in account" value={persona} onChange={setPersona} options={PERSONAS.map((p) => ({ value: p.id, label: p.label }))} />
        <SocialToggle />
      </ProtoPanel>
    </AuthLayout>
  );
}

/* =============== PAGE 3 · EMAIL VERIFICATION =============== */
export function VerifyPage() {
  const { go, lang, pendingEmail, setPendingEmail, verifyMethod, setVerifyMethod, completeSignIn, toast, intent } = useAuth();
  const email = pendingEmail || ME.email;
  const [sim, setSim] = useState<'waiting' | 'expired' | 'delivery'>('waiting');
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [tries, setTries] = useState(5);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [changing, setChanging] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const cd = useCooldown(30);
  const resend = async () => { setBusy(true); await wait(700); setBusy(false); cd.start(); if (sim === 'delivery') return; if (sim === 'expired') setSim('waiting'); setCode(''); setCodeErr(''); toast({ tone: 'success', title: 'Verification email sent', body: `Sent to ${maskEmail(email)}` }); };
  const check = async () => {
    setBusy(true); await wait(900); setBusy(false);
    if (verifyMethod === 'code' && code !== '123456') { const n = tries - 1; setTries(n); setCodeErr(n ? `That code isn’t right. ${n} attempt${n > 1 ? 's' : ''} left.` : 'Too many attempts. Request a new code.'); return; }
    setDone(true);
  };
  if (done) return (
    <AuthLayout>
      <AuthSuccess title="Email verified" body={<>Thanks — <b className="font-medium text-ink">{maskEmail(email)}</b> is confirmed. {intent === 'academy' ? 'Next, tell us about your training organization.' : 'Let’s set up your profile; it takes about a minute.'}</>}>
        <Button size="lg" onClick={() => completeSignIn({ newAccount: true })}>Continue</Button>
      </AuthSuccess>
    </AuthLayout>
  );
  return (
    <AuthLayout>
      {intent && <JourneySteps label="Sign-up progress" steps={intent === 'academy' ? ACADEMY_JOURNEY : CANDIDATE_JOURNEY} current={intent === 'academy' ? 0 : 1} />}
      {sim === 'expired' ? (
        <AuthHeading icon="clock" tone="warning" title="This verification link has expired" body={<>Links are valid for 24 hours. Request a new one and we’ll send it to <b className="font-medium text-ink">{maskEmail(email)}</b>.</>} />
      ) : (
        <AuthHeading icon="mail" title={at('verifyTitle', lang)} body={<>We sent {verifyMethod === 'code' ? 'a 6-digit code' : 'a verification link'} to <b className="font-medium text-ink">{maskEmail(email)}</b>. {verifyMethod === 'code' ? 'Enter it below.' : 'Open it on any device — this page updates once you’re verified.'}</>} />
      )}
      {sim === 'delivery' && <div className="mb-4"><Alert tone="error" title="We couldn’t deliver the email">The address may be misspelled or the mailbox may be full. Check the address or use a different one.</Alert></div>}

      {sim !== 'expired' && verifyMethod === 'code' && (
        <div className="mb-4">
          <CodeInput value={code} onChange={(v) => { setCode(v); setCodeErr(''); }} invalid={!!codeErr} disabled={!tries} />
          {codeErr && <p role="alert" className="mt-2 flex items-center gap-1 text-[13px] text-error-700"><Icon name="alert" size={14} />{codeErr}</p>}
          <Button size="lg" className="mt-4 w-full" disabled={code.length < 6 || !tries} loading={busy} onClick={check}>Verify email</Button>
        </div>
      )}
      {sim !== 'expired' && verifyMethod === 'link' && (
        <div className="mb-4 rounded-card border border-line bg-surface p-4">
          <div className="flex items-center gap-3"><Spinner size={18} className="text-brand" /><p className="text-[14px] text-ink-2">Waiting for you to open the link…</p></div>
          <Button variant="outline" className="mt-3 w-full" loading={busy} onClick={check}>I’ve opened the link</Button>
        </div>
      )}
      {sim === 'expired' && <Button size="lg" className="mb-4 w-full" leftIcon="refresh" loading={busy} onClick={resend}>Send a new link</Button>}

      {sim !== 'expired' && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="text-ink-3">Didn’t get it? Check spam, or</span>
          {cd.left ? <span className="tabular text-ink-3" aria-live="polite">Resend available in 0:{String(cd.left).padStart(2, '0')}</span> : <LinkBtn onClick={resend}>{busy ? 'Sending…' : 'Resend email'}</LinkBtn>}
        </div>
      )}
      <div className="mt-5 border-t border-line pt-4">
        {changing ? (
          <div className="flex flex-col gap-2">
            <Field label="New email address" htmlFor="v-new" error={newEmail && !EMAIL_RE.test(newEmail) ? 'Enter a valid email address' : undefined}><TextInput id="v-new" type="email" value={newEmail} onChange={(x) => setNewEmail(x.target.value)} /></Field>
            <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setChanging(false)}>Cancel</Button><Button size="sm" disabled={!EMAIL_RE.test(newEmail)} onClick={() => { setPendingEmail(newEmail); setChanging(false); setSim('waiting'); cd.start(); toast({ tone: 'success', title: 'Email updated', body: `We sent a new message to ${maskEmail(newEmail)}` }); }}>Update and resend</Button></div>
          </div>
        ) : <div className="flex flex-wrap justify-between gap-2 text-[13px]"><LinkBtn onClick={() => setChanging(true)}>Change email address</LinkBtn><LinkBtn onClick={() => go({ name: 'login' })}>{at('backToSignIn', lang)}</LinkBtn></div>}
      </div>
      <ProtoPanel className="mt-8">
        <p className="mb-1.5 text-[12px] text-warning-700">Verification method (set by the identity provider)</p>
        <Seg label="Verification method" value={verifyMethod} onChange={(v) => { setVerifyMethod(v); setCode(''); setCodeErr(''); }} options={[{ value: 'link', label: 'Email link' }, { value: 'code', label: '6-digit code' }]} />
        <p className="mb-1.5 mt-3 text-[12px] text-warning-700">Server state</p>
        <Seg label="Verification state" value={sim} onChange={setSim} options={[{ value: 'waiting', label: 'Waiting' }, { value: 'expired', label: 'Link expired' }, { value: 'delivery', label: 'Delivery error' }]} />
        <p className="mt-2 text-[12px] text-warning-700">Code mode: <b>123456</b> verifies; any other code shows the invalid-code state.</p>
      </ProtoPanel>
    </AuthLayout>
  );
}

/* =============== PAGE 4a · FORGOT PASSWORD =============== */
export function ForgotPage() {
  const { go, lang } = useAuth();
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'sent'>('idle');
  const cd = useCooldown(30);
  const bad = !EMAIL_RE.test(email);
  const send = async (ev?: FormEvent) => { ev?.preventDefault(); setTouched(true); if (bad) return; setPhase('loading'); await wait(1000); setPhase('sent'); cd.start(); };
  return (
    <AuthLayout>
      {phase === 'sent' ? (
        <>
          <AuthHeading icon="mail" title="Check your email" body={<>If an account exists for <b className="font-medium text-ink">{maskEmail(email)}</b>, we’ve sent instructions to reset your password. The link expires in 30 minutes.</>} />
          <ul className="mb-5 space-y-2 rounded-card border border-line bg-surface p-4 text-[13px] text-ink-2">
            <li className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-success" />Open the email and select <b className="font-medium">Reset password</b>.</li>
            <li className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-success" />VCS will never ask for your password by email or phone.</li>
          </ul>
          <Button variant="outline" size="lg" className="w-full" disabled={!!cd.left} onClick={() => send()}>{cd.left ? `Send again in 0:${String(cd.left).padStart(2, '0')}` : 'Send again'}</Button>
          <p className="mt-3 text-center text-[12px] text-ink-3">Prototype: <LinkBtn onClick={() => go({ name: 'reset' })}>open the reset link</LinkBtn></p>
        </>
      ) : (
        <>
          <AuthHeading icon="lock" title="Reset your password" body="Enter the email address you use for VCS. If it matches an account, we’ll email you a secure link to choose a new password." />
          <form onSubmit={send} noValidate className="flex flex-col gap-4">
            <Field label={at('email', lang)} htmlFor="f-email" required error={touched && bad ? 'Enter a valid email address' : undefined}><TextInput id="f-email" type="email" className="h-11" autoComplete="email" value={email} invalid={touched && bad} onChange={(x) => setEmail(x.target.value)} /></Field>
            <Button type="submit" size="lg" loading={phase === 'loading'} className="w-full">{phase === 'loading' ? 'Sending…' : 'Send reset instructions'}</Button>
          </form>
        </>
      )}
      <div className="mt-6 text-center text-[14px]"><LinkBtn onClick={() => go({ name: 'login' })}><span className="inline-flex items-center gap-1"><Icon name="arrow-left" size={15} className="rtl:-scale-x-100" />{at('backToSignIn', lang)}</span></LinkBtn></div>
    </AuthLayout>
  );
}

/* =============== PAGE 4b · RESET PASSWORD =============== */
export function ResetPage() {
  const { go, lang } = useAuth();
  const [sim, setSim] = useState<'valid' | 'invalid' | 'expired'>('valid');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [touched, setTouched] = useState(false);
  const [phase, setPhase] = useState<'checking' | 'idle' | 'loading' | 'done'>('checking');
  useEffect(() => { setPhase('checking'); const t = setTimeout(() => setPhase('idle'), 700); return () => clearTimeout(t); }, [sim]);
  const e = { pw: !passwordOk(pw) ? 'Choose a password that meets all the requirements' : '', pw2: pw2 !== pw || !pw2 ? 'Passwords don’t match' : '' };
  const save = async (ev: FormEvent) => { ev.preventDefault(); setTouched(true); if (e.pw || e.pw2) return; setPhase('loading'); await wait(1100); setPhase('done'); };
  const proto = (
    <ProtoPanel className="mt-8"><p className="mb-1.5 text-[12px] text-warning-700">Reset link received from email</p><Seg label="Reset link state" value={sim} onChange={setSim} options={[{ value: 'valid', label: 'Valid link' }, { value: 'invalid', label: 'Invalid link' }, { value: 'expired', label: 'Expired link' }]} /></ProtoPanel>
  );
  if (phase === 'checking') return <AuthLayout><h1 className="sr-only">Reset password</h1><div className="flex flex-col items-center gap-3 py-16 text-[14px] text-ink-2" role="status"><Spinner size={24} className="text-brand" />Checking your reset link…</div>{proto}</AuthLayout>;
  if (phase === 'done') return <AuthLayout><AuthSuccess title="Password updated" body="Your new password is saved. For your security, other devices have been signed out."><Button size="lg" onClick={() => go({ name: 'login' })}>{at('signIn', lang)}</Button></AuthSuccess></AuthLayout>;
  if (sim !== 'valid') return (
    <AuthLayout>
      <AuthHeading icon={sim === 'expired' ? 'clock' : 'link'} tone={sim === 'expired' ? 'warning' : 'error'} title={sim === 'expired' ? 'This reset link has expired' : 'This reset link isn’t valid'} body={sim === 'expired' ? 'Reset links last 30 minutes and can be used once. Request a new link to continue.' : 'The link may be incomplete or already used. Copy the full link from the email, or request a new one.'} />
      <Button size="lg" className="w-full" onClick={() => go({ name: 'forgot' })}>Request a new link</Button>
      <div className="mt-4 text-center text-[14px]"><LinkBtn onClick={() => go({ name: 'login' })}>{at('backToSignIn', lang)}</LinkBtn></div>
      {proto}
    </AuthLayout>
  );
  return (
    <AuthLayout>
      <AuthHeading icon="lock" title="Choose a new password" body="Use a password you don’t use on other sites." />
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <Field label="New password" htmlFor="n-pw" required error={touched ? e.pw : undefined}><PasswordField id="n-pw" value={pw} onChange={setPw} autoComplete="new-password" invalid={touched && !!e.pw} describedBy="n-pw-req" /><PasswordStrength value={pw} id="n-pw-req" /></Field>
        <Field label="Confirm new password" htmlFor="n-pw2" required error={touched ? e.pw2 : undefined}><PasswordField id="n-pw2" value={pw2} onChange={setPw2} autoComplete="new-password" invalid={touched && !!e.pw2} /></Field>
        <Button type="submit" size="lg" loading={phase === 'loading'} className="w-full">{phase === 'loading' ? 'Saving…' : 'Save new password'}</Button>
      </form>
      {proto}
    </AuthLayout>
  );
}

/* =============== PAGE 5 · TWO-STEP VERIFICATION (setup + sign-in challenge) =============== */
const BACKUP = ['7KQ4-M2XD', 'P9VW-38RT', 'H2NC-6YJF', 'Q8LE-T4MZ', 'B3RX-W7KD', 'Z6FN-2HQP', 'M4TG-9CVB', 'R7JD-5LWX', 'C2YK-8PNE', 'W5HM-3TQA'];
function FakeQr() {
  const cells = Array.from({ length: 21 * 21 }, (_, i) => { const x = i % 21, y = Math.floor(i / 21); const finder = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x >= a + 2 && x <= a + 4 && y >= b + 2 && y <= b + 4)); if (finder(0, 0) || finder(14, 0) || finder(0, 14)) return true; if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) return false; return ((x * 7 + y * 13 + x * y) % 5) < 2; });
  return <svg viewBox="0 0 21 21" className="h-40 w-40 rounded-control border border-line bg-white p-2" role="img" aria-label="Setup QR code (illustrative)"><title>Illustrative QR code</title>{cells.map((on, i) => on ? <rect key={i} x={i % 21} y={Math.floor(i / 21)} width="1" height="1" fill="#0F172A" /> : null)}</svg>;
}
export function MfaSetupPage() {
  const { go, setMfaOn, toast, persona } = useAuth();
  const [step, setStep] = useState(0);
  const [method, setMethod] = useState<'app' | 'email'>('app');
  const [reveal, setReveal] = useState(false);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const verify = async () => { setBusy(true); await wait(900); setBusy(false); if (code !== '123456') { setCodeErr('That code didn’t match. Codes change every 30 seconds — enter the current one.'); return; } setStep(2); };
  const steps = ['Choose method', 'Connect & verify', 'Save backup codes'];
  return (
    <AccountShell>
      <div className="mx-auto max-w-2xl">
        <button onClick={() => go({ name: 'prefs', tab: 'security' })} className={cx('mb-4 inline-flex items-center gap-1 rounded text-[13px] font-medium text-ink-2 hover:text-ink cursor-pointer', focusRing)}><Icon name="arrow-left" size={15} className="rtl:-scale-x-100" />Security settings</button>
        <h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">Set up two-step verification</h1>
        <p className="mt-1 text-[14px] text-ink-2">Add a second step when you sign in. {persona === 'admin' ? <b className="font-medium text-ink">Required for platform administrators by VCS policy.</b> : 'Optional, but strongly recommended — especially if you manage an organization.'}</p>
        {step < 3 && <ol className="mt-6 flex gap-2" aria-label="Setup progress">{steps.map((s, i) => <li key={s} className="min-w-0 flex-1"><span className={cx('block h-1.5 rounded-full', i <= step ? 'bg-brand' : 'bg-line')} /><span className={cx('mt-1.5 block truncate text-[12px]', i === step ? 'font-semibold text-ink' : 'text-ink-3')}>{i + 1}. {s}</span></li>)}</ol>}
        <section className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
          {step === 0 && (
            <div>
              <h2 className="text-h3 font-semibold">How do you want to receive codes?</h2>
              <div role="radiogroup" aria-label="Verification method" className="mt-4 grid gap-3">
                {([['app', 'grid', 'Authenticator app', 'Use an app such as an authenticator on your phone. Works offline.', 'Recommended'], ['email', 'mail', 'Email code', 'We email a code each time you sign in. Less secure than an app.', ''], ['key', 'shield', 'Passkey or security key', 'Available when enabled for your account by VCS.', 'Not available']] as const).map(([v, ic, h, b, tag]) => {
                  const dis = v === 'key', on = method === v;
                  return (
                    <button key={v} role="radio" aria-checked={on} disabled={dis} onClick={() => !dis && setMethod(v as 'app' | 'email')}
                      className={cx('flex items-start gap-3 rounded-card border p-4 text-start transition-colors', focusRing, dis ? 'cursor-not-allowed border-line bg-surface-2 opacity-60' : on ? 'cursor-pointer border-brand bg-brand-50/50 ring-1 ring-brand' : 'cursor-pointer border-line hover:border-line-strong')}>
                      <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-control', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2')}><Icon name={ic} size={20} /></span>
                      <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">{h}{tag && <Badge tone={dis ? 'neutral' : 'brand'}>{tag}</Badge>}</span><span className="mt-0.5 block text-[13px] text-ink-3">{b}</span></span>
                      <span className={cx('mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-brand' : 'border-line-strong')}>{on && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">{persona !== 'admin' ? <Button variant="ghost" onClick={() => go({ name: 'prefs', tab: 'security' })}>Not now</Button> : <span />}<Button rightIcon="arrow-right" onClick={() => setStep(1)}>Continue</Button></div>
            </div>
          )}
          {step === 1 && (
            <div>
              {method === 'app' ? (
                <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
                  <FakeQr />
                  <div>
                    <h2 className="text-h3 font-semibold">Scan with your authenticator app</h2>
                    <ol className="mt-2 list-decimal space-y-1 ps-5 text-[13px] text-ink-2"><li>Open your authenticator app and add an account.</li><li>Scan the QR code, or enter the setup key below.</li><li>Enter the 6-digit code the app shows.</li></ol>
                    <div className="mt-3 rounded-control border border-line bg-surface-2 p-3">
                      <p className="text-[12px] text-ink-3">Setup key</p>
                      <div className="mt-1 flex items-center gap-2"><code className="flex-1 font-mono text-[14px] tracking-wider" dir="ltr">{reveal ? 'JBSW Y3DP EHPK 3PXP' : '•••• •••• •••• ••••'}</code>
                        <Button size="sm" variant="ghost" onClick={() => setReveal(!reveal)}>{reveal ? 'Hide' : 'Show'}</Button><Button size="sm" variant="ghost" leftIcon="copy" onClick={() => toast({ tone: 'success', title: 'Setup key copied' })}>Copy</Button></div>
                    </div>
                  </div>
                </div>
              ) : <div><h2 className="text-h3 font-semibold">Check your email</h2><p className="mt-1 text-[13px] text-ink-2">We sent a 6-digit code to {maskEmail(ME.email)}.</p></div>}
              <div className="mt-6 max-w-sm">
                <p className="mb-2 text-[13px] font-medium">Enter the 6-digit code</p>
                <CodeInput value={code} onChange={(v) => { setCode(v); setCodeErr(''); }} invalid={!!codeErr} />
                {codeErr && <p role="alert" className="mt-2 text-[13px] text-error-700">{codeErr}</p>}
              </div>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between"><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep(0)}>Back</Button><Button disabled={code.length < 6} loading={busy} onClick={verify}>Verify and continue</Button></div>
              <p className="mt-3 text-[12px] text-ink-3">Prototype: <b>123456</b> is accepted.</p>
            </div>
          )}
          {step === 2 && (
            <div>
              <h2 className="text-h3 font-semibold">Save your backup codes</h2>
              <p className="mt-1 text-[13px] text-ink-2">Use one of these if you lose access to your {method === 'app' ? 'authenticator app' : 'email'}. Each code works once. Store them somewhere safe — they won’t be shown again.</p>
              <ul className="mt-4 grid grid-cols-2 gap-2 rounded-card border border-line bg-surface-2 p-4 font-mono text-[14px] tabular sm:grid-cols-5" dir="ltr" aria-label="Backup codes (illustrative)">{BACKUP.map((c) => <li key={c} className="rounded bg-surface px-2 py-1.5 text-center">{c}</li>)}</ul>
              <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" leftIcon="copy" onClick={() => toast({ tone: 'success', title: 'Backup codes copied' })}>Copy</Button><Button size="sm" variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Download started', body: 'vcs-backup-codes.txt' })}>Download</Button></div>
              <div className="mt-5"><Checkbox checked={saved} onChange={setSaved} label="I’ve saved my backup codes in a safe place" /></div>
              <div className="mt-6 flex justify-end"><Button disabled={!saved} onClick={() => { setMfaOn(true); setStep(3); }}>Turn on two-step verification</Button></div>
            </div>
          )}
          {step === 3 && (
            <AuthSuccess title="Two-step verification is on" body="From now on you’ll enter a code after your password. You can manage methods and backup codes in Security settings.">
              <Button onClick={() => go({ name: 'prefs', tab: 'security' })}>Back to security settings</Button>
            </AuthSuccess>
          )}
        </section>
      </div>
    </AccountShell>
  );
}

export function MfaChallengePage() {
  const { go, persona, setWorkspace, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [bcode, setBcode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [trust, setTrust] = useState(false);
  const submit = async () => {
    setBusy(true); await wait(900); setBusy(false);
    const ok = backup ? bcode.trim().toUpperCase() === BACKUP[0] : code === '123456';
    if (!ok) { setErr(backup ? 'That backup code isn’t valid or was already used.' : 'That code isn’t right. Try the current code from your app.'); return; }
    if (persona === 'admin') { setWorkspace({ kind: 'admin' }); go({ name: 'handoff' }); } else go({ name: 'redirect' });
  };
  return (
    <AuthLayout>
      <AuthHeading icon="shield" title="Two-step verification" body={persona === 'admin' ? 'Platform administration requires a second step every time you sign in.' : 'Enter the 6-digit code from your authenticator app.'} />
      {backup ? (
        <Field label="Backup code" htmlFor="b-code" error={err || undefined}><TextInput id="b-code" className="h-11 font-mono tracking-wider" dir="ltr" placeholder="XXXX-XXXX" value={bcode} invalid={!!err} onChange={(x) => { setBcode(x.target.value); setErr(''); }} /></Field>
      ) : (<><CodeInput value={code} onChange={(v) => { setCode(v); setErr(''); }} invalid={!!err} />{err && <p role="alert" className="mt-2 text-[13px] text-error-700">{err}</p>}</>)}
      <div className="mt-4"><Checkbox checked={trust} onChange={setTrust} label="Don’t ask again on this device for 30 days" description={persona === 'admin' ? 'Not available for administrator accounts.' : undefined} disabled={persona === 'admin'} /></div>
      <Button size="lg" className="mt-5 w-full" loading={busy} disabled={backup ? !bcode : code.length < 6} onClick={submit}>Verify</Button>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-[13px]"><LinkBtn onClick={() => { setBackup(!backup); setErr(''); }}>{backup ? 'Use authenticator code' : 'Use a backup code instead'}</LinkBtn><LinkBtn onClick={signOut}>Cancel and sign out</LinkBtn></div>
      <OrDivider label="other states" />
      <div className="flex flex-wrap gap-2">{(['session-expired', 'unauthorized', 'suspended'] as const).map((k) => <Button key={k} size="sm" variant="outline" onClick={() => go({ name: 'state', kind: k })}>{k === 'session-expired' ? 'Session expired' : k === 'unauthorized' ? 'Unauthorized' : 'Locked / suspended'}</Button>)}</div>
      <ProtoPanel className="mt-8"><p className="text-[12px] text-warning-700">Code <b>123456</b> or backup code <b>{BACKUP[0]}</b> passes. Signed-in account: <b>{PERSONAS.find((p) => p.id === persona)!.label}</b>.</p></ProtoPanel>
    </AuthLayout>
  );
}

/* =============== ROLE-AWARE REDIRECT =============== */
export function RedirectPage() {
  const { persona, returnTo, setReturnTo, profileDone, go, setWorkspace, toast, intent } = useAuth();
  const [stage, setStage] = useState(0);
  const memberships = MEMBERSHIPS[persona];
  const decision = intent === 'academy' && !returnTo ? 'Continuing your Academy registration'
    : !profileDone ? 'Finish your profile first'
    : returnTo ? (returnTo.reason === 'checkout' ? 'Returning you to checkout' : 'Returning you to where you were')
    : persona === 'candidate' ? 'Opening your candidate workspace'
    : persona === 'vendor1' || persona === 'corporate1' ? `Opening ${memberships[0].org}`
    : persona === 'admin' ? 'Administrator role found — second step required'
    : 'You have several workspaces — choose one';
  useEffect(() => { const ts = [setTimeout(() => setStage(1), 600), setTimeout(() => setStage(2), 1300), setTimeout(() => setStage(3), 2000)]; return () => ts.forEach(clearTimeout); }, []);
  useEffect(() => {
    if (stage < 3) return;
    const t = setTimeout(() => {
      if (intent === 'academy' && !returnTo) return go({ name: 'academy-apply' });
      if (!profileDone) return go({ name: 'profile' });
      if (returnTo) { const r = returnTo.r; setReturnTo(null); toast({ tone: 'success', title: `Welcome back, ${ME.display}` }); return go(r); }
      if (persona === 'candidate') { setWorkspace({ kind: 'personal' }); return go({ name: 'handoff' }); }
      if (persona === 'vendor1' || persona === 'corporate1') { setWorkspace({ kind: 'org', m: memberships[0] }); return go({ name: 'handoff' }); }
      if (persona === 'admin') return go({ name: 'mfa', mode: 'challenge' });
      go({ name: 'orgs' });
    }, 700);
    return () => clearTimeout(t);
  }, [stage]);
  const items = ['Identity confirmed', 'Memberships and roles loaded from VCS', decision];
  return (
    <AuthLayout aside={false}>
      <div className="rounded-card border border-line bg-surface p-6 shadow-card" role="status" aria-live="polite">
        <div className="flex items-center gap-3"><Spinner size={20} className="text-brand" /><h1 className="text-h2 font-semibold">Signing you in</h1></div>
        <ol className="mt-5 space-y-3">
          {items.map((t, i) => <li key={i} className={cx('flex items-center gap-3 text-[14px] transition-opacity', stage > i ? 'opacity-100' : 'opacity-40')}><span className={cx('flex h-6 w-6 items-center justify-center rounded-full', stage > i ? 'bg-success-50 text-success' : 'bg-surface-2 text-ink-3')}>{stage > i ? <Icon name="check" size={14} strokeWidth={2.5} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}</span>{t}</li>)}
        </ol>
        <p className="mt-5 border-t border-line pt-3 text-[12px] text-ink-3">Where you go is decided by the roles the server confirms for your account — not by this page.</p>
      </div>
    </AuthLayout>
  );
}

/* =============== SIGN UP CHOICE (public) =============== */
export function SignUpChoicePage() {
  const { go, setIntent, session } = useAuth();
  const choose = (i: Intent) => { setIntent(i); go(i === 'academy' && session ? { name: 'academy-apply' } : { name: 'register', intent: i }); };
  const cards: { i: Intent; icon: 'grad-cap' | 'store'; eyebrow: string; title: string; body: string; points: string[]; cta: string }[] = [
    { i: 'candidate', icon: 'grad-cap', eyebrow: 'For individuals', title: 'Create Candidate Account', body: 'Join VCS to discover certification preparation products, purchase mock examinations, practice, and monitor your professional readiness.', points: ['Free to join', 'Practise in 5 languages', 'Readiness reports after every attempt'], cta: 'Sign Up as Candidate' },
    { i: 'academy', icon: 'store', eyebrow: 'For training providers', title: 'Register your Academy', body: 'Register your training organization, publish certification preparation products, create mock examinations, and reach candidates worldwide.', points: ['Organization reviewed by VCS', 'Invite your team after approval', 'Sell across industries and regions'], cta: 'Register as Academy' },
  ];
  return (
    <AuthLayout aside={false} wide>
      <div>
        <div className="text-center"><h1 className="text-[28px] font-semibold tracking-tight">Join VCS</h1><p className="mx-auto mt-2 max-w-lg text-[15px] text-ink-2">Choose how you want to start. You’ll have one VCS account either way — candidates can register an organization later, and Academy staff can practise too.</p></div>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {cards.map((c) => (
            <article key={c.i} className="flex flex-col rounded-card border border-line bg-surface p-6 shadow-card transition-shadow hover:border-brand-200 hover:shadow-pop">
              <span className={cx('flex h-12 w-12 items-center justify-center rounded-card', c.i === 'academy' ? 'bg-nav text-nav-text' : 'bg-brand-50 text-brand-dark')}><Icon name={c.icon} size={24} /></span>
              <p className="mt-4 text-[12px] font-semibold uppercase tracking-wider text-ink-3">{c.eyebrow}</p>
              <h2 className="mt-1 text-[20px] font-semibold">{c.title}</h2>
              <p className="mt-2 text-[14px] leading-6 text-ink-2">{c.body}</p>
              <ul className="mt-4 space-y-1.5">{c.points.map((p) => <li key={p} className="flex gap-2 text-[13px] text-ink-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-success" />{p}</li>)}</ul>
              <Button size="lg" variant={c.i === 'candidate' ? 'primary' : 'outline'} className="mt-6 w-full" rightIcon="arrow-right" onClick={() => choose(c.i)}>{c.cta}</Button>
            </article>
          ))}
        </div>
        <p className="mt-6 text-center text-[14px] text-ink-2">Already have an account? <LinkBtn onClick={() => go({ name: 'login' })}>Sign in</LinkBtn> <span className="text-ink-3">— candidates, Academy teams, corporate users and administrators all use the same sign-in.</span></p>
      </div>
    </AuthLayout>
  );
}
