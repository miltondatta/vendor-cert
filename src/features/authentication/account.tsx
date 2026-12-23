/* VCS · Milestone 3 — signed-in onboarding: profile wizard, workspace selection, invitation acceptance, account preferences, account states. */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, Field, Modal, MultiSelect, RadioGroup, Select, Spinner, Stepper, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { LANGS, type Lang } from '@/layouts/AppShell';
import { CERTS, TAXONOMY } from '@/data/domain/marketplace';
import { COUNTRIES, ME, OBJECTIVES, PERSONAS, PROFESSIONS, SAMPLE_INVITE, SESSIONS, TIMEZONES, maskEmail, type Membership, type Persona } from '@/data/domain/authentication';
import { AccountShell, AuthHeading, AuthLayout, AuthSuccess, CANDIDATE_JOURNEY, JourneySteps, InvitationCard, LanguageSelect, NotificationPrefs, OrgCard, OrgLogo, PasswordField, PasswordStrength, ProtoPanel, STATES, Seg, StatePanel, TimezoneSelect, at, passwordOk, useAuth, workspaceLabel, type NotifState, type StateKind } from '@/features/authentication/kit';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const INDUSTRY_OPTS = TAXONOMY.map((t) => ({ value: t.id, label: t.name }));
const CERT_OPTS = CERTS.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));
const langLabel = (l: string) => LANGS.find((x) => x.code === l)?.native ?? l;

function Chips({ options, value, onChange, label }: { options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => { const on = value.includes(o.value); return (
        <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
          className={cx('inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium cursor-pointer transition-colors', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line bg-surface text-ink-2 hover:border-line-strong')}>
          {on && <Icon name="check" size={13} strokeWidth={2.5} />}{o.label}
        </button>); })}
    </div>
  );
}
function SectionCard({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <div className="border-b border-line px-5 py-4"><h2 className="text-h3 font-semibold">{title}</h2>{description && <p className="mt-0.5 text-[13px] text-ink-3">{description}</p>}</div>
      <div className="p-5">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3 rounded-b-card">{footer}</div>}
    </section>
  );
}

/* =============== PAGE 6 · PROFILE SETUP WIZARD =============== */
type Profile = { name: string; display: string; photo: boolean; country: string | null; lang: Lang; tz: string | null; profession: string | null; title: string; level: string; workIndustries: string[]; goals: string; prepIndustries: string[]; certs: string[]; examLang: string | null; objectives: string[] };
export function ProfileWizardPage() {
  const { go, setProfileDone, session, toast, intent } = useAuth();
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState<Profile>({ name: session?.name ?? ME.name, display: '', photo: false, country: null, lang: 'en', tz: 'Asia/Dhaka', profession: null, title: '', level: '', workIndustries: [], goals: '', prepIndustries: [], certs: [], examLang: 'en', objectives: [] });
  const set = (patch: Partial<Profile>) => setP({ ...p, ...patch });
  const err = { name: p.name.trim().length < 2 ? 'Enter your full name' : '', country: !p.country ? 'Select your country' : '', tz: !p.tz ? 'Select your timezone' : '' };
  const step1ok = !err.name && !err.country && !err.tz;
  const to = (i: number) => { setStep(i); setMaxStep(Math.max(maxStep, i)); setTouched(false); window.scrollTo?.({ top: 0 }); };
  const next = () => { if (step === 0 && !step1ok) { setTouched(true); return; } to(step + 1); };
  const finish = async () => { setBusy(true); await wait(1000); setBusy(false); setProfileDone(true); go({ name: 'onboarded' }); };
  const steps = [{ label: 'Personal', description: 'Required' }, { label: 'Professional', description: 'Optional' }, { label: 'Learning', description: 'Optional' }, { label: 'Review', description: 'Confirm' }];
  const Row = ({ k, v }: { k: string; v: ReactNode }) => <div className="grid grid-cols-[140px_1fr] gap-3 py-1.5 text-[14px]"><dt className="text-ink-3">{k}</dt><dd className="min-w-0 break-words">{v || <span className="text-ink-3">Not provided</span>}</dd></div>;
  return (
    <AccountShell>
      <div className="mx-auto max-w-2xl">
        {intent === 'candidate' && <JourneySteps label="Candidate sign-up progress" steps={CANDIDATE_JOURNEY} current={2} />}
        <p className="text-[13px] font-medium text-brand-dark">Welcome to VCS, {(p.display || p.name).split(' ')[0]}</p>
        <h1 className="mt-1 text-h1 font-semibold tracking-tight md:text-[28px]">Set up your profile</h1>
        <p className="mt-1 text-[14px] text-ink-2">Four short steps. Only the first is required — skip anything you’d rather not share.</p>
        <div className="mt-6"><Stepper steps={steps} current={step} onStep={(i) => i <= maxStep && to(i)} /></div>

        <section className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
          {step === 0 && (
            <div className="grid gap-5">
              <div className="flex items-center gap-4">
                {p.photo ? <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-brand-accent to-brand-dark text-[20px] font-semibold text-white" aria-label="Profile photo (sample)">{p.name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</span> : <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-line-strong bg-surface-2 text-ink-3" aria-label="No photo"><Icon name="user" size={26} /></span>}
                <div><p className="text-[14px] font-medium">Profile photo <span className="font-normal text-ink-3">(optional)</span></p><p className="text-[12px] text-ink-3">JPG or PNG, square, up to 5 MB.</p>
                  <div className="mt-2 flex gap-2"><Button size="sm" variant="outline" leftIcon="upload" onClick={() => { set({ photo: true }); toast({ tone: 'success', title: 'Photo uploaded', body: 'Sample image used in this prototype.' }); }}>{p.photo ? 'Replace' : 'Upload photo'}</Button>{p.photo && <Button size="sm" variant="ghost" onClick={() => set({ photo: false })}>Remove</Button>}</div></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="p-name" required error={touched ? err.name : undefined}><TextInput id="p-name" value={p.name} invalid={touched && !!err.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" /></Field>
                <Field label="Display name" htmlFor="p-display" optional hint="Shown to organizations you join"><TextInput id="p-display" value={p.display} placeholder={p.name.split(' ')[0]} onChange={(e) => set({ display: e.target.value })} /></Field>
                <Field label="Country" htmlFor="p-country" required error={touched ? err.country : undefined}><Select id="p-country" value={p.country} onChange={(v) => set({ country: v })} options={COUNTRIES} placeholder="Select country" invalid={touched && !!err.country} /></Field>
                <Field label="Preferred language" htmlFor="p-lang" required><LanguageSelect id="p-lang" value={p.lang} onChange={(l) => set({ lang: l })} /></Field>
                <Field label="Timezone" htmlFor="p-tz" required hint="Used for exam times and deadlines" error={touched ? err.tz : undefined} className="sm:col-span-2"><TimezoneSelect id="p-tz" value={p.tz} onChange={(v) => set({ tz: v })} invalid={touched && !!err.tz} /></Field>
              </div>
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-5">
              <Alert tone="info" title="Everything on this step is optional">It helps us suggest relevant preparation. Organizations only see it if you choose to share it.</Alert>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Profession" htmlFor="p-prof" optional><Select id="p-prof" value={p.profession} onChange={(v) => set({ profession: v })} options={PROFESSIONS} placeholder="Select profession" /></Field>
                <Field label="Job title" htmlFor="p-title" optional><TextInput id="p-title" value={p.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Senior Staff Nurse" /></Field>
              </div>
              <Field label="Experience level" optional><RadioGroup name="lvl" inline value={p.level} onChange={(v) => set({ level: v })} options={[{ value: 'student', label: 'Student' }, { value: 'entry', label: '0–2 years' }, { value: 'mid', label: '3–7 years' }, { value: 'senior', label: '8+ years' }]} /></Field>
              <Field label="Industries you work in" optional><Chips label="Industries you work in" options={INDUSTRY_OPTS} value={p.workIndustries} onChange={(v) => set({ workIndustries: v })} /></Field>
              <Field label="Professional goals" htmlFor="p-goals" optional><Textarea id="p-goals" rows={3} maxLength={300} value={p.goals} onChange={(e) => set({ goals: e.target.value })} placeholder="e.g. Move into a critical care role within a year" /></Field>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-5">
              <Field label="Industries you want to prepare for" optional><Chips label="Industries to prepare for" options={INDUSTRY_OPTS} value={p.prepIndustries} onChange={(v) => set({ prepIndustries: v })} /></Field>
              <Field label="Certifications you’re interested in" htmlFor="p-certs" optional hint="Up to 5"><MultiSelect id="p-certs" options={CERT_OPTS} value={p.certs} onChange={(v) => set({ certs: v })} placeholder="Search certifications" max={5} /></Field>
              <Field label="Preferred examination language" htmlFor="p-elang" optional><Select id="p-elang" value={p.examLang} onChange={(v) => set({ examLang: v })} options={LANGS.map((l) => ({ value: l.code, label: `${l.native} — ${l.label}` }))} /></Field>
              <fieldset><legend className="mb-2 text-[13px] font-medium">Learning objectives <span className="font-normal text-ink-3">(optional)</span></legend><div className="grid gap-2 sm:grid-cols-2">{OBJECTIVES.map((o) => <Checkbox key={o} checked={p.objectives.includes(o)} onChange={(v) => set({ objectives: v ? [...p.objectives, o] : p.objectives.filter((x) => x !== o) })} label={o} />)}</div></fieldset>
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-5">
              {([['Personal', 0, [['Full name', p.name], ['Display name', p.display], ['Country', COUNTRIES.find((c) => c.value === p.country)?.label], ['Language', langLabel(p.lang)], ['Timezone', TIMEZONES.find((t) => t.value === p.tz)?.label], ['Photo', p.photo ? 'Uploaded' : '']]],
                ['Professional', 1, [['Profession', p.profession], ['Job title', p.title], ['Experience', p.level && { student: 'Student', entry: '0–2 years', mid: '3–7 years', senior: '8+ years' }[p.level]], ['Works in', p.workIndustries.map((i) => INDUSTRY_OPTS.find((o) => o.value === i)!.label).join(', ')], ['Goals', p.goals]]],
                ['Learning', 2, [['Preparing for', p.prepIndustries.map((i) => INDUSTRY_OPTS.find((o) => o.value === i)!.label).join(', ')], ['Certifications', p.certs.map((c) => CERTS.find((x) => x.id === c)!.code).join(', ')], ['Exam language', p.examLang ? langLabel(p.examLang) : ''], ['Objectives', p.objectives.join('; ')]]]] as [string, number, [string, ReactNode][]][]).map(([h, i, rows]) => (
                <div key={h} className="rounded-card border border-line p-4">
                  <div className="mb-1 flex items-center justify-between"><h3 className="text-[14px] font-semibold">{h}</h3><Button size="sm" variant="ghost" leftIcon="edit" onClick={() => to(i)}>Edit</Button></div>
                  <dl>{rows.map(([k, v]) => <Row key={k} k={k} v={v} />)}</dl>
                </div>
              ))}
            </div>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center">
            {step > 0 && <Button variant="outline" leftIcon="arrow-left" onClick={() => to(step - 1)}>Back</Button>}
            <span className="sm:ms-auto" />
            {(step === 1 || step === 2) && <Button variant="ghost" onClick={() => to(step + 1)}>Skip this step</Button>}
            {step < 3 ? <Button rightIcon="arrow-right" onClick={next}>Continue</Button> : <Button loading={busy} leftIcon="check" onClick={finish}>Complete profile</Button>}
          </div>
        </section>
        <p className="mt-4 text-center text-[13px] text-ink-3"><button onClick={() => go({ name: 'state', kind: 'profile-incomplete' })} className={cx('rounded hover:text-ink hover:underline cursor-pointer', focusRing)}>Finish later</button></p>
      </div>
    </AccountShell>
  );
}

/* =============== PAGE 7 · ORGANIZATION / WORKSPACE SELECTION =============== */
export function OrgsPage() {
  const { go, lang, session, persona, setPersona, memberships, setMemberships, invites, setInvites, workspace, setWorkspace, toast } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [invBusy, setInvBusy] = useState<{ id: string; a: 'accept' | 'decline' } | null>(null);
  const [decline, setDecline] = useState<string | null>(null);
  const [deny, setDeny] = useState(false);
  const enter = async (id: string, w: Parameters<typeof setWorkspace>[0], m?: Membership) => {
    setBusy(id); await wait(900); setBusy(null);
    if (deny || (m && m.status !== 'Active')) return go({ name: 'state', kind: 'org-denied' });
    setWorkspace(w); go({ name: 'handoff' });
  };
  const accept = async (id: string) => {
    setInvBusy({ id, a: 'accept' }); await wait(1000); setInvBusy(null);
    const inv = invites.find((i) => i.id === id)!;
    setMemberships([...memberships, { id: 'm-' + id, org: inv.org, initials: inv.initials, kind: inv.kind, orgType: inv.orgType, role: inv.role, status: 'Active', since: 'Dec 2026', tone: inv.tone }]);
    setInvites(invites.filter((i) => i.id !== id));
    toast({ tone: 'success', title: `You joined ${inv.org}`, body: `Added to your existing account as ${inv.role}.` });
  };
  const doDecline = async () => { const id = decline!; setDecline(null); setInvBusy({ id, a: 'decline' }); await wait(700); setInvBusy(null); const inv = invites.find((i) => i.id === id)!; setInvites(invites.filter((i) => i.id !== id)); toast({ tone: 'info', title: 'Invitation declined', body: `${inv.inviter} will be notified.` }); };
  const academy = memberships.filter((m) => m.kind === 'academy'), corp = memberships.filter((m) => m.kind === 'corporate');
  const personalActive = workspace?.kind === 'personal';
  const group = (title: string, icon: IconName, list: Membership[], emptyT: string, emptyB: string, cta: string) => (
    <section className="mt-8">
      <h2 className="mb-3 flex items-center gap-2 text-h3 font-semibold"><Icon name={icon} size={18} className="text-ink-3" />{title}<span className="text-[13px] font-normal text-ink-3 tabular">{list.length}</span></h2>
      {list.length ? <div className="flex flex-col gap-3">{list.map((m) => <OrgCard key={m.id} m={m} active={workspace?.kind === 'org' && workspace.m.id === m.id} busy={busy === m.id} pendingAction={m.id === 'm-applicant' ? { label: 'View application', onClick: () => go({ name: 'academy-status' }) } : undefined} onEnter={() => (workspace?.kind === 'org' && workspace.m.id === m.id ? go({ name: 'handoff' }) : enter(m.id, { kind: 'org', m }, m))} />)}</div>
        : <div className="flex flex-col gap-3 rounded-card border border-dashed border-line-strong bg-surface p-5 sm:flex-row sm:items-center"><div className="flex-1"><p className="text-[14px] font-medium">{emptyT}</p><p className="text-[13px] text-ink-3">{emptyB}</p></div><Button variant="outline" size="sm" onClick={() => (cta === 'Register your Academy' ? go({ name: 'academy-apply' }) : toast({ tone: 'info', title: cta, body: 'Corporate registration is designed in a later milestone.' }))}>{cta}</Button></div>}
    </section>
  );
  return (
    <AccountShell wide>
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div><h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">{at('workspaces', lang)}</h1><p className="mt-1 text-[14px] text-ink-2">Signed in as <b className="font-medium text-ink">{session?.name ?? ME.name}</b> ({maskEmail(session?.email ?? ME.email)}). One account for all your organizations.</p></div>
        {workspace && <Badge tone="brand" dot className="w-fit">Current: {workspaceLabel(workspace)}</Badge>}
      </div>
      <div className="mt-4 flex gap-2 rounded-control border border-line bg-surface px-3 py-2.5 text-[13px] text-ink-2"><Icon name="shield" size={16} className="mt-0.5 shrink-0 text-brand" />Roles shown here come from each organization. VCS checks your membership and permissions every time you enter a workspace.</div>

      {invites.length > 0 && (
        <section className="mt-8" aria-labelledby="inv-h">
          <h2 id="inv-h" className="mb-3 flex items-center gap-2 text-h3 font-semibold"><Icon name="mail" size={18} className="text-ink-3" />Pending invitations<Badge tone="brand">{invites.length}</Badge></h2>
          <div className="grid gap-3 md:grid-cols-2">{invites.map((i) => <InvitationCard key={i.id} inv={i} busy={invBusy?.id === i.id ? invBusy.a : undefined} onAccept={() => accept(i.id)} onDecline={() => setDecline(i.id)} />)}</div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-h3 font-semibold"><Icon name="user" size={18} className="text-ink-3" />Personal workspace</h2>
        <article className={cx('flex flex-col gap-4 rounded-card border bg-surface p-4 shadow-card sm:flex-row sm:items-center', personalActive ? 'border-brand ring-2 ring-brand-accent/30' : 'border-line')}>
          <div className="flex flex-1 items-center gap-3"><Avatar name={session?.name ?? ME.name} size={44} /><div><p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">Candidate account{personalActive && <Badge tone="brand" dot>Active workspace</Badge>}</p><p className="text-[13px] text-ink-3">Your purchases, practice examinations, results and personal profile</p></div></div>
          <Button size="sm" variant={personalActive ? 'outline' : 'primary'} loading={busy === 'personal'} className="min-w-[132px]" onClick={() => (personalActive ? go({ name: 'handoff' }) : enter('personal', { kind: 'personal' }))}>{personalActive ? 'Open' : busy === 'personal' ? 'Checking access' : 'Enter workspace'}</Button>
        </article>
      </section>
      {group('Academies', 'store', academy, 'You’re not part of an Academy', 'Training providers publish practice examinations on VCS. Applications are reviewed before any Academy access is granted.', 'Register your Academy')}
      {group('Corporate organizations', 'building', corp, 'You’re not part of a corporate organization', 'Companies use VCS to prepare teams for certification.', 'Register your organization')}
      {(academy.length > 0 || corp.length > 0) && (
        <section className="mt-8 grid gap-3 md:grid-cols-2">
          {([['store', 'Publish practice examinations', 'Register another training organization. Applications are reviewed by VCS.', 'Register your Academy'], ['building', 'Prepare your team', 'Register a corporate organization, where available in your region.', 'Register an organization']] as [IconName, string, string, string][]).map(([ic, h, b, c]) => (
            <div key={h} className="flex gap-3 rounded-card border border-line bg-surface p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-2 text-ink-2"><Icon name={ic} size={20} /></span><div className="flex-1"><p className="text-[14px] font-semibold">{h}</p><p className="text-[13px] text-ink-3">{b}</p><Button variant="link" size="sm" className="mt-1 !px-0" onClick={() => (c === 'Register your Academy' ? go({ name: 'academy-apply' }) : toast({ tone: 'info', title: c, body: 'Designed in a later milestone.' }))}>{c}</Button></div></div>
          ))}
        </section>
      )}
      <ProtoPanel className="mt-10">
        <p className="mb-1.5 text-[12px] text-warning-700">Memberships returned by the server</p>
        <Seg<Persona> label="Account" value={persona} onChange={(v) => { setPersona(v); setWorkspace(null); }} options={PERSONAS.map((x) => ({ value: x.id, label: x.label }))} />
        <label className="mt-2 flex items-center gap-2 text-[12px] text-warning-700"><input type="checkbox" checked={deny} onChange={(e) => setDeny(e.target.checked)} className="accent-[var(--vcs-warning)]" />Server denies access on Enter (shows that selecting ≠ authorized)</label>
      </ProtoPanel>
      <Modal open={!!decline} onClose={() => setDecline(null)} title="Decline this invitation?" description={decline ? `You won’t join ${invites.find((i) => i.id === decline)?.org}. They can invite you again later.` : ''} footer={<><Button variant="outline" onClick={() => setDecline(null)}>Keep invitation</Button><Button variant="destructive" onClick={doDecline}>Decline</Button></>} />
    </AccountShell>
  );
}

/* =============== PAGE 8 · INVITATION ACCEPTANCE =============== */
type InvState = 'valid' | 'expired' | 'accepted' | 'revoked' | 'mismatch';
export function InvitePage() {
  const { go, session, setReturnTo, signOut, memberships, setMemberships, setWorkspace, setInvites, invites, toast } = useAuth();
  const inv = SAMPLE_INVITE;
  const [sim, setSim] = useState<InvState>('valid');
  const [phase, setPhase] = useState<'idle' | 'accepting' | 'accepted' | 'declined'>('idle');
  useEffect(() => setPhase('idle'), [sim]);
  const signedIn = !!session;
  const membership: Membership = { id: 'm-' + inv.id, org: inv.org, initials: inv.initials, kind: inv.kind, orgType: inv.orgType, role: inv.role, status: 'Active', since: 'Dec 2026', tone: inv.tone };
  const accept = async () => { setPhase('accepting'); await wait(1100); if (!memberships.some((m) => m.id === membership.id)) setMemberships([...memberships, membership]); setInvites(invites.filter((i) => i.id !== inv.id)); setPhase('accepted'); };
  const auth = (mode: 'login' | 'register') => { setReturnTo({ r: { name: 'invite' }, reason: 'invite' }); go({ name: mode }); };
  const header = (
    <div className="mb-5 flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-card">
      <OrgLogo initials={inv.initials} tone={inv.tone} size={56} />
      <div className="min-w-0"><p className="text-[12px] font-medium uppercase tracking-wider text-ink-3">{inv.kind === 'academy' ? 'Academy' : 'Corporate organization'}</p><p className="text-[18px] font-semibold leading-6">{inv.org}</p><p className="text-[13px] text-ink-3">Invited by {inv.inviter} · {maskEmail(inv.inviterEmail)}</p></div>
    </div>
  );
  const dead = (icon: IconName, title: string, body: string, actions: ReactNode) => <>{header}<AuthHeading icon={icon} tone="warning" title={title} body={body} /><div className="flex flex-col gap-2">{actions}</div></>;
  let content: ReactNode;
  if (phase === 'accepted') content = <AuthSuccess title={`You’ve joined ${inv.org}`} body={<>Membership added to your existing VCS account as <b className="font-medium text-ink">{inv.role}</b> — no new account was created.</>}><Button size="lg" onClick={() => { setWorkspace({ kind: 'org', m: membership }); go({ name: 'handoff' }); }}>Enter {inv.org}</Button><Button variant="outline" onClick={() => go({ name: 'orgs' })}>View all workspaces</Button></AuthSuccess>;
  else if (phase === 'declined') content = <AuthSuccess icon="x-circle" title="Invitation declined" body={`${inv.inviter} will be notified. Nothing changed on your account.`}><Button variant="outline" onClick={() => go(session ? { name: 'orgs' } : { name: 'home' })}>{session ? 'Go to my workspaces' : 'Back to marketplace'}</Button></AuthSuccess>;
  else if (sim === 'expired') content = dead('clock', 'This invitation has expired', `It expired on 11 Dec 2026. Ask ${inv.inviter} to send a new invitation.`, <><Button onClick={() => toast({ tone: 'success', title: 'Request sent', body: `${inv.inviter} has been asked to re-send the invitation.` })}>Ask for a new invitation</Button><Button variant="outline" onClick={() => go(session ? { name: 'orgs' } : { name: 'home' })}>{session ? 'Go to my workspaces' : 'Back to marketplace'}</Button></>);
  else if (sim === 'accepted') content = dead('check-circle', 'You’ve already accepted this invitation', `You’re a member of ${inv.org}. Open it from your workspaces.`, <Button onClick={() => go(session ? { name: 'orgs' } : { name: 'login' })}>{session ? 'Go to my workspaces' : at('signIn', 'en')}</Button>);
  else if (sim === 'revoked') content = dead('x-circle', 'This invitation was withdrawn', `${inv.org} cancelled this invitation. If you think this is a mistake, contact ${inv.inviter}.`, <Button variant="outline" onClick={() => go({ name: 'home' })}>Back to marketplace</Button>);
  else if (sim === 'mismatch' && signedIn) content = dead('mail', 'This invitation is for a different email', `It was sent to ${maskEmail('amara.o@harbor.example')}, but you’re signed in as ${maskEmail(session!.email)}. Sign in with the invited email, or ask for an invitation to your current address.`, <><Button onClick={() => { signOut(); auth('login'); }}>Sign in with a different account</Button><Button variant="outline" onClick={() => toast({ tone: 'success', title: 'Request sent', body: `${inv.inviter} has been asked to invite ${maskEmail(session!.email)}.` })}>Ask to invite my current email</Button></>);
  else content = (
    <>
      {header}
      <AuthHeading title={`Join ${inv.org}`} body={<>{inv.inviter} invited <b className="font-medium text-ink">{maskEmail(inv.sentTo)}</b> to join as <b className="font-medium text-ink">{inv.role}</b>.</>} />
      <dl className="mb-5 grid gap-3 rounded-card border border-line bg-surface p-4 text-[13px]">
        <div><dt className="text-ink-3">Role offered</dt><dd className="mt-0.5 font-medium">{inv.role}</dd><dd className="mt-0.5 text-ink-2">{inv.roleNote}</dd></div>
        <div className="flex justify-between gap-3 border-t border-line pt-3"><dt className="text-ink-3">Invitation expires</dt><dd className="font-medium">{inv.expires} <span className="font-normal text-ink-3">(in 5 days)</span></dd></div>
        <p className="border-t border-line pt-3 text-[12px] text-ink-3">Your final permissions are confirmed by VCS after you accept.</p>
      </dl>
      {signedIn ? (
        <><p className="mb-3 text-[13px] text-ink-2">Accepting adds this organization to your account <b className="font-medium text-ink">{maskEmail(session!.email)}</b>.</p>
          <div className="flex flex-col gap-2"><Button size="lg" loading={phase === 'accepting'} onClick={accept}>{phase === 'accepting' ? 'Accepting…' : 'Accept invitation'}</Button><Button variant="ghost" disabled={phase === 'accepting'} onClick={() => setPhase('declined')}>Decline</Button></div></>
      ) : (
        <><Alert tone="info" title="Sign in to accept">Use the account for {maskEmail(inv.sentTo)}. New to VCS? Create an account with that email — the invitation will be waiting.</Alert>
          <div className="mt-4 flex flex-col gap-2"><Button size="lg" onClick={() => auth('login')}>{at('signIn', 'en')}</Button><Button variant="outline" size="lg" onClick={() => auth('register')}>{at('createAccount', 'en')}</Button></div></>
      )}
    </>
  );
  return (
    <AuthLayout>
      {content}
      <ProtoPanel className="mt-8">
        <p className="mb-1.5 text-[12px] text-warning-700">Invitation state from the server</p>
        <Seg<InvState> label="Invitation state" value={sim} onChange={setSim} options={[{ value: 'valid', label: 'Valid' }, { value: 'expired', label: 'Expired' }, { value: 'accepted', label: 'Already accepted' }, { value: 'revoked', label: 'Revoked' }, { value: 'mismatch', label: 'Email mismatch' }]} />
        <p className="mt-2 text-[12px] text-warning-700">Visitor is currently <b>{signedIn ? 'signed in' : 'signed out'}</b>{sim === 'mismatch' && !signedIn ? ' — sign in to see the mismatch state' : ''}.</p>
      </ProtoPanel>
    </AuthLayout>
  );
}

/* =============== PAGE 9 · ACCOUNT PREFERENCES =============== */
const PREF_TABS: { value: string; label: string; icon: IconName }[] = [
  { value: 'profile', label: 'Personal profile', icon: 'user' }, { value: 'region', label: 'Language & region', icon: 'globe' }, { value: 'notifications', label: 'Notifications', icon: 'bell' },
  { value: 'security', label: 'Security', icon: 'shield' }, { value: 'account', label: 'Account', icon: 'settings' },
];
const DEFAULT_NOTIF: NotifState = { security: { email: true, app: true }, exam: { email: true, app: true }, purchase: { email: true, app: true }, learning: { email: false, app: true }, org: { email: true, app: true }, marketing: { email: false, app: false } };
export function PrefsPage({ tab: tab0 }: { tab?: string }) {
  const { go, lang, setLang, session, mfaOn, setMfaOn, toast } = useAuth();
  const [tab, setTab] = useState(tab0 ?? 'profile');
  useEffect(() => { if (tab0) setTab(tab0); }, [tab0]);
  useEffect(() => { document.getElementById(`pref-tab-${tab}`)?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [tab]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [prof, setProf] = useState({ name: session?.name ?? ME.name, display: ME.display, country: 'bd' as string | null, profession: 'Nurse / midwife' as string | null, title: 'Senior Staff Nurse' });
  const [region, setRegion] = useState({ tz: 'Asia/Dhaka' as string | null, date: 'dmy', num: 'comma' });
  const [notif, setNotif] = useState<NotifState>(DEFAULT_NOTIF);
  const [privacy, setPrivacy] = useState({ display: true, results: true, marketing: false, analytics: true, recs: true });
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ cur: '', next: '', touched: false });
  const [sessions, setSessions] = useState(SESSIONS);
  const [emailModal, setEmailModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [mfaOff, setMfaOff] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeTxt, setCloseTxt] = useState('');
  const [closing, setClosing] = useState(false);
  const mark = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setDirty(true); };
  const save = async () => { setSaving(true); await wait(900); setSaving(false); setDirty(false); toast({ tone: 'success', title: 'Preferences saved' }); };
  const switchTab = (t: string) => { if (dirty) { toast({ tone: 'warning', title: 'Unsaved changes discarded' }); setDirty(false); } setTab(t); };
  const saveBar = (
    <div className={cx('sticky bottom-0 z-10 mt-4 flex items-center justify-end gap-2 rounded-card border border-line bg-surface/95 p-3 shadow-pop backdrop-blur transition-opacity', dirty ? 'opacity-100' : 'pointer-events-none opacity-0')} aria-hidden={!dirty}>
      <span className="me-auto text-[13px] text-ink-2">You have unsaved changes</span><Button variant="ghost" onClick={() => setDirty(false)}>Discard</Button><Button loading={saving} onClick={save}>Save changes</Button>
    </div>
  );
  const datePreview: Record<string, string> = { dmy: '18 Dec 2026', 'dmy-num': '18/12/2026', mdy: '12/18/2026', iso: '2026-12-18' };
  return (
    <AccountShell wide>
      <h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">{at('prefs', lang)}</h1>
      <p className="mt-1 text-[14px] text-ink-2">Settings for your personal VCS account. They apply in every workspace.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Preference sections" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <ul className="flex gap-1 lg:flex-col">
            {PREF_TABS.map((t) => <li key={t.value} className="shrink-0"><button id={`pref-tab-${t.value}`} onClick={() => switchTab(t.value)} aria-current={tab === t.value ? 'page' : undefined}
              className={cx('flex h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-control px-3 text-[14px] font-medium cursor-pointer', focusRing, tab === t.value ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface hover:text-ink')}><Icon name={t.icon} size={17} />{t.label}</button></li>)}
          </ul>
        </nav>
        <div className="min-w-0">
          {tab === 'profile' && (<>
            <SectionCard title="Personal profile" description="Your display name is visible to organizations you belong to.">
              <div className="mb-5 flex items-center gap-4"><Avatar name={prof.name} size={56} /><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" leftIcon="upload" onClick={() => { setDirty(true); toast({ tone: 'info', title: 'Photo selected', body: 'Sample image in this prototype.' }); }}>Change photo</Button><Button size="sm" variant="ghost" onClick={() => setDirty(true)}>Remove</Button></div></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="pf-name" required><TextInput id="pf-name" value={prof.name} onChange={(e) => mark(setProf)({ ...prof, name: e.target.value })} /></Field>
                <Field label="Display name" htmlFor="pf-disp" optional><TextInput id="pf-disp" value={prof.display} onChange={(e) => mark(setProf)({ ...prof, display: e.target.value })} /></Field>
                <Field label="Email" htmlFor="pf-email" className="sm:col-span-2"><div className="flex flex-col gap-2 sm:flex-row"><TextInput id="pf-email" value={session?.email ?? ME.email} readOnly className="bg-surface-2" rightSlot={<Badge tone="success" dot>Verified</Badge>} /><Button variant="outline" onClick={() => setEmailModal(true)} className="shrink-0">Change email</Button></div></Field>
                <Field label="Country" htmlFor="pf-country"><Select id="pf-country" value={prof.country} onChange={(v) => mark(setProf)({ ...prof, country: v })} options={COUNTRIES} /></Field>
                <Field label="Profession" htmlFor="pf-prof" optional><Select id="pf-prof" value={prof.profession} onChange={(v) => mark(setProf)({ ...prof, profession: v })} options={PROFESSIONS} /></Field>
                <Field label="Job title" htmlFor="pf-title" optional className="sm:col-span-2"><TextInput id="pf-title" value={prof.title} onChange={(e) => mark(setProf)({ ...prof, title: e.target.value })} /></Field>
              </div>
            </SectionCard>{saveBar}</>)}
          {tab === 'region' && (<>
            <SectionCard title="Language & region" description="Controls how VCS shows text, dates, times and numbers.">
              <div className="grid gap-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Preferred language" htmlFor="rg-lang" hint="Applies immediately"><LanguageSelect id="rg-lang" value={lang} onChange={(l) => { setLang(l); toast({ tone: 'success', title: 'Language updated' }); }} /></Field>
                  <Field label="Timezone" htmlFor="rg-tz"><TimezoneSelect id="rg-tz" value={region.tz} onChange={(v) => mark(setRegion)({ ...region, tz: v })} /></Field>
                </div>
                <Field label="Date format"><RadioGroup name="datefmt" value={region.date} onChange={(v) => mark(setRegion)({ ...region, date: v })} options={Object.entries(datePreview).map(([k, v]) => ({ value: k, label: v, hint: { dmy: 'Day month year', 'dmy-num': 'DD/MM/YYYY', mdy: 'MM/DD/YYYY', iso: 'ISO 8601' }[k] }))} /></Field>
                <Field label="Number format"><RadioGroup name="numfmt" value={region.num} onChange={(v) => mark(setRegion)({ ...region, num: v })} options={[{ value: 'comma', label: '1,234.56', hint: 'Comma thousands, point decimal' }, { value: 'point', label: '1.234,56', hint: 'Point thousands, comma decimal' }, { value: 'space', label: '1 234,56', hint: 'Space thousands, comma decimal' }]} /></Field>
                <p className="rounded-control bg-surface-2 px-3 py-2 text-[13px] text-ink-2">Preview: exam on <b className="font-medium">{datePreview[region.date]}</b> at <b className="font-medium">14:30 {TIMEZONES.find((t) => t.value === region.tz)?.label.split(') ')[1]}</b> · fee <b className="font-medium tabular">{region.num === 'comma' ? '1,234.56' : region.num === 'point' ? '1.234,56' : '1 234,56'}</b> USD</p>
              </div>
            </SectionCard>{saveBar}</>)}
          {tab === 'notifications' && (<>
            <SectionCard title="Notifications" description="Choose how we contact you. Security alerts can’t be turned off."><NotificationPrefs value={notif} onChange={mark(setNotif)} /></SectionCard>{saveBar}</>)}
          {tab === 'security' && (
            <div className="grid gap-5">
              <SectionCard title="Password" description="Last changed 4 months ago.">
                {!pwOpen ? <Button variant="outline" leftIcon="lock" onClick={() => setPwOpen(true)}>Change password</Button> : (
                  <div className="grid max-w-md gap-4">
                    <Field label="Current password" htmlFor="sp-cur" required error={pw.touched && !pw.cur ? 'Enter your current password' : undefined}><PasswordField id="sp-cur" value={pw.cur} onChange={(v) => setPw({ ...pw, cur: v })} invalid={pw.touched && !pw.cur} /></Field>
                    <Field label="New password" htmlFor="sp-new" required error={pw.touched && !passwordOk(pw.next) ? 'Meet all the requirements' : undefined}><PasswordField id="sp-new" value={pw.next} onChange={(v) => setPw({ ...pw, next: v })} autoComplete="new-password" invalid={pw.touched && !passwordOk(pw.next)} /><PasswordStrength value={pw.next} /></Field>
                    <div className="flex gap-2"><Button variant="outline" onClick={() => { setPwOpen(false); setPw({ cur: '', next: '', touched: false }); }}>Cancel</Button><Button loading={saving} onClick={async () => { setPw({ ...pw, touched: true }); if (!pw.cur || !passwordOk(pw.next)) return; setSaving(true); await wait(900); setSaving(false); setPwOpen(false); setPw({ cur: '', next: '', touched: false }); toast({ tone: 'success', title: 'Password changed', body: 'Other sessions were signed out.' }); }}>Update password</Button></div>
                  </div>)}
              </SectionCard>
              <SectionCard title="Two-step verification" description="Adds a code after your password when you sign in.">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex flex-1 items-center gap-3"><span className={cx('flex h-10 w-10 items-center justify-center rounded-control', mfaOn ? 'bg-success-50 text-success' : 'bg-surface-2 text-ink-3')}><Icon name="shield" size={20} /></span><div><p className="flex items-center gap-2 text-[14px] font-medium">Authenticator app <Badge tone={mfaOn ? 'success' : 'neutral'} dot>{mfaOn ? 'On' : 'Off'}</Badge></p><p className="text-[12px] text-ink-3">{mfaOn ? 'Added 18 Dec 2026 · 10 backup codes remaining' : 'Recommended for everyone; required for administrators.'}</p></div></div>
                  {mfaOn ? <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => toast({ tone: 'info', title: 'Confirm your password', body: 'Backup codes are shown only after re-authentication.' })}>Backup codes</Button><Button size="sm" variant="ghost" className="text-error-700" onClick={() => setMfaOff(true)}>Turn off</Button></div> : <Button size="sm" onClick={() => go({ name: 'mfa', mode: 'setup' })}>Set up</Button>}
                </div>
              </SectionCard>
              <SectionCard title="Active sessions" description="Devices currently signed in to your account." footer={sessions.length > 1 ? <Button variant="outline" size="sm" leftIcon="logout" onClick={() => { setSessions(sessions.filter((s) => s.current)); toast({ tone: 'success', title: 'Signed out of other sessions' }); }}>Sign out of all other sessions</Button> : undefined}>
                <ul className="divide-y divide-line">{sessions.map((s) => <li key={s.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><span className="flex h-9 w-9 items-center justify-center rounded-control bg-surface-2 text-ink-2"><Icon name={s.icon} size={18} /></span><div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 text-[14px] font-medium">{s.device}{s.current && <Badge tone="brand">This device</Badge>}</p><p className="text-[12px] text-ink-3">{s.place} · {s.when}</p></div>{!s.current && <Button size="sm" variant="ghost" onClick={() => { setSessions(sessions.filter((x) => x.id !== s.id)); toast({ tone: 'success', title: `Signed out ${s.device}` }); }}>Sign out</Button>}</li>)}</ul>
              </SectionCard>
              <SectionCard title="Security information">
                <dl className="grid gap-3 text-[13px] sm:grid-cols-3"><div><dt className="text-ink-3">Last sign-in</dt><dd className="font-medium">Today, 09:12 · Dhaka</dd></div><div><dt className="text-ink-3">Sign-in method</dt><dd className="font-medium">Email and password</dd></div><div><dt className="text-ink-3">Account created</dt><dd className="font-medium">March 2025</dd></div></dl>
                <p className="mt-4 flex gap-2 text-[12px] text-ink-3"><Icon name="info" size={14} className="mt-0.5 shrink-0" />Notice something you don’t recognise? Change your password and sign out of other sessions, then contact support.</p>
              </SectionCard>
            </div>)}
          {tab === 'account' && (
            <div className="grid gap-5">
              <SectionCard title="Account status"><div className="flex flex-wrap items-center gap-3"><Badge tone={closing ? 'warning' : 'success'} dot>{closing ? 'Closure requested' : 'Active'}</Badge><span className="text-[13px] text-ink-2">{closing ? 'Your account will close on 17 Jan 2027. Cancel any time before then.' : 'Email verified · in good standing'}</span>{closing && <Button size="sm" variant="outline" onClick={() => { setClosing(false); toast({ tone: 'success', title: 'Closure request cancelled' }); }}>Cancel request</Button>}</div></SectionCard>
              <SectionCard title="Privacy" description="Control what organizations you belong to can see." footer={<Button size="sm" loading={saving} onClick={save}>Save privacy settings</Button>}>
                <div className="grid gap-4">
                  <Toggle checked={privacy.display} onChange={(v) => setPrivacy({ ...privacy, display: v })} label="Show my display name and photo to organizations I join" />
                  <Toggle checked={privacy.results} onChange={(v) => setPrivacy({ ...privacy, results: v })} label="Share results of exams an organization assigns me" description="Only assigned exams. Practice you buy yourself stays private." />
                </div>
              </SectionCard>
              <SectionCard title="Consent preferences" description="You can change these at any time." footer={<Button size="sm" loading={saving} onClick={save}>Save consent preferences</Button>}>
                <div className="grid gap-4">
                  <Toggle checked={privacy.marketing} onChange={(v) => setPrivacy({ ...privacy, marketing: v })} label="Product news and offers by email" />
                  <Toggle checked={privacy.analytics} onChange={(v) => setPrivacy({ ...privacy, analytics: v })} label="Analytics cookies" description="Help us improve VCS. No advertising cookies are used." />
                  <Toggle checked={privacy.recs} onChange={(v) => setPrivacy({ ...privacy, recs: v })} label="Personalised recommendations" description="Uses your profile and learning preferences." />
                </div>
              </SectionCard>
              <SectionCard title="Your data"><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><p className="flex-1 text-[13px] text-ink-2">Request a copy of your profile, purchases and results. We’ll email a download link within 48 hours.</p><Button variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Data export requested', body: 'We’ll email you when it’s ready.' })}>Request my data</Button></div></SectionCard>
              <section className="rounded-card border border-error/30 bg-surface p-5">
                <h2 className="text-h3 font-semibold text-error-700">Close account</h2>
                <p className="mt-1 text-[13px] text-ink-2">Ends access to purchased products and removes you from all organizations. You can restore the account within 30 days.</p>
                <Button variant="destructive" className="mt-3" disabled={closing} onClick={() => setCloseOpen(true)}>Request account closure</Button>
              </section>
            </div>)}
        </div>
      </div>
      <Modal open={emailModal} onClose={() => setEmailModal(false)} title="Change email address" description="We’ll send a verification link to the new address. Your current email keeps working until the new one is verified."
        footer={<><Button variant="outline" onClick={() => setEmailModal(false)}>Cancel</Button><Button disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)} onClick={() => { setEmailModal(false); toast({ tone: 'success', title: 'Verification sent', body: `Check ${maskEmail(newEmail)} to confirm the change.` }); setNewEmail(''); }}>Send verification</Button></>}>
        <Field label="New email address" htmlFor="ce-new"><TextInput id="ce-new" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} /></Field>
      </Modal>
      <Modal open={mfaOff} onClose={() => setMfaOff(false)} tone="error" icon="alert" title="Turn off two-step verification?" description="Your account will be protected by your password only."
        footer={<><Button variant="outline" onClick={() => setMfaOff(false)}>Keep it on</Button><Button variant="destructive" onClick={() => { setMfaOn(false); setMfaOff(false); toast({ tone: 'warning', title: 'Two-step verification turned off' }); }}>Turn off</Button></>} />
      <Modal open={closeOpen} onClose={() => { setCloseOpen(false); setCloseTxt(''); }} tone="error" icon="alert" title="Request account closure?" description="This is a request — your account stays active for 30 days, and you can cancel during that time."
        footer={<><Button variant="outline" onClick={() => { setCloseOpen(false); setCloseTxt(''); }}>Keep my account</Button><Button variant="destructive" disabled={closeTxt !== 'CLOSE'} onClick={() => { setCloseOpen(false); setCloseTxt(''); setClosing(true); toast({ tone: 'warning', title: 'Closure requested', body: 'We emailed you a confirmation.' }); }}>Request closure</Button></>}>
        <ul className="mb-4 space-y-1.5 text-[13px] text-ink-2"><li className="flex gap-2"><Icon name="x" size={15} className="mt-0.5 text-error" />You’ll leave all Academy and corporate organizations</li><li className="flex gap-2"><Icon name="x" size={15} className="mt-0.5 text-error" />Access to purchased practice examinations ends</li><li className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 text-success" />Receipts are kept as required by law</li></ul>
        <Field label='Type "CLOSE" to confirm' htmlFor="cl-txt"><TextInput id="cl-txt" value={closeTxt} onChange={(e) => setCloseTxt(e.target.value)} autoComplete="off" /></Field>
      </Modal>
    </AccountShell>
  );
}

/* =============== PAGE 10 · ACCOUNT STATES & ERROR PAGES =============== */
const STATE_ORDER: StateKind[] = ['session-expired', 'unauthorized', 'suspended', 'deactivated', 'verification-required', 'invite-expired', 'offline', 'unavailable', 'profile-incomplete', 'org-denied'];
export function StatesPage({ kind }: { kind: StateKind }) {
  const { go, toast, setPendingEmail } = useAuth();
  const [k, setK] = useState<StateKind>(kind);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => setK(kind), [kind]);
  const retry = async () => { setRetrying(true); await wait(1200); setRetrying(false); toast({ tone: 'error', title: 'Still unavailable', body: 'We’ll keep trying. Your entries are kept.' }); };
  const actions: Record<StateKind, [() => void, (() => void)?]> = {
    'session-expired': [() => go({ name: 'login' }), () => go({ name: 'home' })],
    unauthorized: [() => go({ name: 'orgs' }), () => toast({ tone: 'info', title: 'Support', body: 'Opens a support request with reference AUTH-403.' })],
    suspended: [() => toast({ tone: 'info', title: 'Support', body: 'Opens a support request with reference ACC-SUSP.' }), () => toast({ tone: 'info', title: 'Account policies', body: 'Opens the account policy page.' })],
    deactivated: [() => toast({ tone: 'success', title: 'Reactivation requested', body: 'We’ll email you within 1 business day.' }), () => go({ name: 'register' })],
    'verification-required': [() => { setPendingEmail(ME.email); go({ name: 'verify' }); }, () => go({ name: 'verify' })],
    'invite-expired': [() => go({ name: 'orgs' }), () => go({ name: 'home' })],
    offline: [retry],
    unavailable: [retry, () => toast({ tone: 'info', title: 'Service status', body: 'Opens the public status page.' })],
    'profile-incomplete': [() => go({ name: 'profile' }), () => go({ name: 'home' })],
    'org-denied': [() => go({ name: 'orgs' }), () => toast({ tone: 'info', title: 'Contact the organization', body: 'We’ll notify the organization’s administrators.' })],
  };
  return (
    <AccountShell wide>
      <h1 className="text-h1 font-semibold tracking-tight md:text-[28px]">Account states & error pages</h1>
      <p className="mt-1 text-[14px] text-ink-2">Reusable full-page states. Each explains what happened in plain language and offers a way forward — no technical details or stack traces.</p>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <section aria-label="Selected state preview" className="relative rounded-card border border-line bg-surface shadow-card">
          {retrying && <div className="absolute inset-0 z-10 flex items-center justify-center rounded-card bg-surface/80"><Spinner size={24} className="text-brand" /></div>}
          <StatePanel kind={k} onPrimary={actions[k][0]} onSecondary={actions[k][1]} />
        </section>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1" aria-label="All states">
          {STATE_ORDER.map((s, i) => (
            <li key={s}><button onClick={() => setK(s)} aria-pressed={k === s} className={cx('flex w-full items-center gap-3 rounded-control border px-3 py-2.5 text-start cursor-pointer transition-colors', focusRing, k === s ? 'border-brand bg-brand-50' : 'border-line bg-surface hover:border-line-strong')}>
              <span className="w-5 text-[12px] tabular text-ink-3">{i + 1}</span><Icon name={STATES[s].icon} size={17} className={STATES[s].tone === 'error' ? 'text-error' : STATES[s].tone === 'warning' ? 'text-warning' : 'text-brand'} /><span className="text-[14px] font-medium">{STATES[s].title}</span>
            </button></li>
          ))}
        </ul>
      </div>
    </AccountShell>
  );
}

/* =============== WORKSPACE HANDOFF (destination placeholder — portals are later milestones) =============== */
export function HandoffPage() {
  const { workspace, go, persona, memberships, academyApp } = useAuth();
  const noAcademy = !memberships.some((m) => m.kind === 'academy');
  const w = workspace ?? { kind: 'personal' as const };
  const portal = w.kind === 'personal' ? 'Candidate portal' : w.kind === 'admin' ? 'Platform administration' : w.m.kind === 'academy' ? 'Academy portal' : 'Corporate portal';
  const role = w.kind === 'personal' ? 'Candidate' : w.kind === 'admin' ? 'Platform administrator' : w.m.role;
  return (
    <AccountShell>
      <div className="mx-auto max-w-xl py-6">
        <div className="rounded-card border border-line bg-surface p-6 text-center shadow-card sm:p-8">
          {w.kind === 'org' ? <span className="mx-auto block w-fit"><OrgLogo initials={w.m.initials} tone={w.m.tone} size={64} /></span> : <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-card bg-brand-50 text-brand-dark"><Icon name={w.kind === 'admin' ? 'shield' : 'user'} size={30} /></span>}
          <p className="mt-4 text-[13px] font-medium text-brand-dark">{portal}</p>
          <h1 className="mt-1 text-h1 font-semibold tracking-tight">{workspaceLabel(w)}</h1>
          <div className="mt-3 flex flex-wrap justify-center gap-2"><Badge tone="success" dot>Access confirmed by server</Badge><Badge tone="neutral">Role: {role}</Badge></div>
          <p className="mx-auto mt-5 max-w-sm rounded-control border border-dashed border-line-strong bg-surface-2 px-4 py-3 text-[13px] text-ink-2">The {portal.toLowerCase()} is designed in a later milestone. This screen marks where the sign-in flow hands over.</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">{(persona === 'multi' || w.kind !== 'personal') && <Button variant="outline" leftIcon="layers" onClick={() => go({ name: 'orgs' })}>Switch workspace</Button>}<Button variant="outline" leftIcon="settings" onClick={() => go({ name: 'prefs' })}>Account preferences</Button><Button leftIcon="store" onClick={() => go({ name: 'home' })}>Marketplace</Button></div>
          {w.kind === 'personal' && noAcademy && academyApp.status === 'none' && (
            <div className="mt-6 flex flex-col items-start gap-3 rounded-card border border-line bg-surface-2 p-4 text-start sm:flex-row sm:items-center"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-nav text-nav-text"><Icon name="store" size={20} /></span><div className="flex-1"><p className="text-[14px] font-semibold">Are you a training provider?</p><p className="text-[13px] text-ink-3">Your account isn’t part of an Academy yet. Register one and submit it for review.</p></div><Button size="sm" variant="outline" onClick={() => go({ name: 'academy-apply' })}>Register your Academy</Button></div>
          )}
          {w.kind === 'personal' && academyApp.status === 'pending' && (
            <div className="mt-6 flex items-center gap-3 rounded-card border border-warning/40 bg-warning-50 p-4 text-start"><Icon name="clock" size={20} className="shrink-0 text-warning-700" /><p className="flex-1 text-[13px] text-warning-700">Your Academy application is under review. Academy tools unlock after approval.</p><Button size="sm" variant="outline" onClick={() => go({ name: 'academy-status' })}>View status</Button></div>
          )}
        </div>
      </div>
    </AccountShell>
  );
}


/* =============== CANDIDATE ONBOARDING COMPLETION =============== */
export function OnboardedPage() {
  const { go, returnTo, setReturnTo, setWorkspace, session, intent, setIntent } = useAuth();
  const checkout = returnTo?.reason === 'checkout';
  const done = [['Account created', 'One VCS identity for everything'], ['Email verified', maskEmail(session?.email ?? ME.email)], ['Profile set up', 'Name, country and photo'], ['Language & timezone', 'Used for exam times and content']];
  const portal = () => { setIntent(null); setWorkspace({ kind: 'personal' }); go({ name: 'handoff' }); };
  return (
    <AccountShell>
      <div className="mx-auto max-w-2xl">
        {intent === 'candidate' && <JourneySteps label="Candidate sign-up progress" steps={CANDIDATE_JOURNEY} current={3} />}
        <section className="rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
          <AuthSuccess title={`You’re all set, ${(session?.name ?? ME.name).split(' ')[0]}`} body="Your candidate account is ready. Find a mock examination for your next certification and track your readiness as you practise." />
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">{done.map(([h, b]) => <li key={h} className="flex items-start gap-2.5 rounded-control border border-line bg-surface-2 px-3 py-2.5"><Icon name="check-circle" size={17} className="mt-0.5 shrink-0 text-success" /><div className="min-w-0"><p className="text-[13px] font-semibold">{h}</p><p className="truncate text-[12px] text-ink-3">{b}</p></div></li>)}</ul>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            {checkout ? <Button size="lg" leftIcon="cart" onClick={() => { const r = returnTo!.r; setReturnTo(null); setIntent(null); go(r); }}>Continue to checkout</Button> : <Button size="lg" rightIcon="arrow-right" onClick={portal}>Go to Candidate Portal</Button>}
            <Button size="lg" variant="outline" leftIcon="store" onClick={() => { setIntent(null); go({ name: 'home' }); }}>Browse the marketplace</Button>
          </div>
        </section>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button onClick={() => go({ name: 'mfa', mode: 'setup' })} className={cx('flex items-start gap-3 rounded-card border border-line bg-surface p-4 text-start hover:border-line-strong cursor-pointer', focusRing)}><Icon name="shield" size={20} className="mt-0.5 text-brand" /><span><span className="block text-[14px] font-semibold">Protect your account</span><span className="text-[13px] text-ink-3">Turn on two-step verification (optional)</span></span></button>
          <button onClick={() => go({ name: 'academy-apply' })} className={cx('flex items-start gap-3 rounded-card border border-line bg-surface p-4 text-start hover:border-line-strong cursor-pointer', focusRing)}><Icon name="store" size={20} className="mt-0.5 text-brand" /><span><span className="block text-[14px] font-semibold">Training provider?</span><span className="text-[13px] text-ink-3">Register an organization with this same account</span></span></button>
        </div>
      </div>
    </AccountShell>
  );
}
