/* VCS · Milestone 3 correction — Academy registration journey: organization application wizard and application status.
   Submitting an application never grants Academy permissions; access is created only when VCS approves it (simulated here). */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, Select, Spinner, Stepper, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { TAXONOMY } from '@/data/domain/marketplace';
import { CONTENT_LANGS, COUNTRIES, EMPTY_DRAFT, ME, SAMPLE_DRAFT as SAMPLE, ORG_SIZES, ORG_TYPES, maskEmail, type Membership, type AcademyDraft } from '@/data/domain/authentication';
import { AccountShell, AuthSuccess, JourneySteps, OrgLogo, ProtoPanel, Seg, ACADEMY_JOURNEY, useAuth } from '@/features/authentication/kit';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
const initialsOf = (n: string) => n.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'VO';
const APPLICANT_ID = 'm-applicant';

function Chips({ options, value, onChange, label, invalid }: { options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; label: string; invalid?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cx('flex flex-wrap gap-2', invalid && 'rounded-control ring-1 ring-error/40 p-1.5')}>
      {options.map((o) => { const on = value.includes(o.value); return (
        <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
          className={cx('inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium cursor-pointer transition-colors', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line bg-surface text-ink-2 hover:border-line-strong')}>
          {on && <Icon name="check" size={13} strokeWidth={2.5} />}{o.label}
        </button>); })}
    </div>
  );
}
const Err = ({ show, children }: { show: boolean; children: ReactNode }) => (show ? <p role="alert" className="mt-1.5 flex items-center gap-1 text-[12px] text-error-700"><Icon name="alert" size={13} />{children}</p> : null);

/* =============== ACADEMY ORGANIZATION APPLICATION (wizard) =============== */
const STEPS = [{ label: 'Organization', description: 'Business details' }, { label: 'Industries', description: 'What you teach' }, { label: 'Contact', description: 'Website & contacts' }, { label: 'Verification', description: 'Documents' }, { label: 'Review', description: 'Submit' }];
export function AcademyApplyPage({ step: step0 }: { step?: number }) {
  const { go, session, academyApp, setAcademyApp, memberships, setMemberships, toast } = useAuth();
  const [d, setD] = useState<AcademyDraft>(academyApp.draft ?? EMPTY_DRAFT);
  const [step, setStep] = useState(step0 ?? 0);
  const [maxStep, setMaxStep] = useState(step0 ?? 0);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState(false);
  useEffect(() => { if (step0 !== undefined) { setStep(step0); setMaxStep(step0); } }, [step0]);
  const set = (p: Partial<AcademyDraft>) => setD({ ...d, ...p });
  const e = [
    { legal: d.legal.trim().length < 2 ? 'Enter the registered legal name' : '', orgType: !d.orgType ? 'Choose an organization type' : '', country: !d.country ? 'Select the country of registration' : '', regNo: d.regNo.trim().length < 3 ? 'Enter the business registration number' : '', about: d.about.trim().length < 30 ? 'Describe your organization in at least 30 characters' : '' },
    { industries: !d.industries.length ? 'Choose at least one industry' : '', categories: !d.categories.length ? 'Choose at least one category' : '', languages: !d.languages.length ? 'Choose at least one content language' : '' },
    { website: !URL_RE.test(d.website.trim()) ? 'Enter a valid website, like https://example.com' : '', bizEmail: !EMAIL_RE.test(d.bizEmail) ? 'Enter a valid business email' : '', city: !d.city.trim() ? 'Enter the city of your main office' : '', supportEmail: d.supportEmail && !EMAIL_RE.test(d.supportEmail) ? 'Enter a valid email or leave it blank' : '' },
    { doc: !d.doc ? 'Upload proof of business registration' : '', authority: !d.authority ? 'Confirm you are authorized to apply' : '', decl: !(d.declOwn && d.declNoDumps && d.declTerms) ? 'Accept all three declarations' : '' },
    {},
  ] as Record<string, string>[];
  const stepOk = (i: number) => Object.values(e[i]).every((x) => !x);
  const to = (i: number) => { setStep(i); setMaxStep(Math.max(maxStep, i)); setTouched(false); window.scrollTo?.({ top: 0 }); };
  const next = () => { if (!stepOk(step)) { setTouched(true); return; } to(step + 1); };
  const t = (k: string) => (touched ? e[step][k] || '' : '');
  const submit = async () => {
    setBusy(true); await wait(1400); setBusy(false);
    const name = d.display.trim() || d.legal.trim();
    const m: Membership = { id: APPLICANT_ID, org: name, initials: initialsOf(name), kind: 'academy', orgType: d.orgType ?? 'Training provider', role: 'Owner (applicant)', status: 'Pending approval', since: 'Dec 2026', tone: 'bg-brand-dark text-white' };
    setMemberships([...memberships.filter((x) => x.id !== APPLICANT_ID), m]);
    setAcademyApp({ status: 'pending', draft: d, ref: 'VAP-SAMPLE-1042', submitted: '18 Dec 2026' });
    go({ name: 'academy-status' });
  };
  const ind = TAXONOMY.filter((x) => d.industries.includes(x.id));
  const catOpts = ind.flatMap((x) => (x.children ?? []).map((c) => ({ value: c.id, label: c.name })));
  const country = COUNTRIES.find((c) => c.value === d.country)?.label;
  if (academyApp.status !== 'none') return (
    <AccountShell><div className="mx-auto max-w-xl rounded-card border border-line bg-surface p-6 shadow-card"><EmptyState icon="clipboard" title="You already have an Academy application" body={`Application ${academyApp.ref} is ${academyApp.status === 'pending' ? 'under review' : 'approved'}. One application per organization.`} action={<Button onClick={() => go({ name: 'academy-status' })}>View application status</Button>} /></div></AccountShell>
  );
  const Row = ({ k, v }: { k: string; v: ReactNode }) => <div className="grid grid-cols-[150px_1fr] gap-3 py-1.5 text-[14px]"><dt className="text-ink-3">{k}</dt><dd className="min-w-0 break-words">{v || <span className="text-ink-3">Not provided</span>}</dd></div>;
  return (
    <AccountShell>
      <div className="mx-auto max-w-3xl">
        <JourneySteps label="Academy registration progress" steps={ACADEMY_JOURNEY} current={step < 3 ? 1 : step === 3 ? 2 : 3} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="text-[13px] font-medium text-brand-dark">Register your Academy</p><h1 className="mt-1 text-h1 font-semibold tracking-tight md:text-[28px]">Register your training organization</h1>
            <p className="mt-1 text-[14px] text-ink-2">Applying as <b className="font-medium text-ink">{session?.name ?? ME.name}</b> ({maskEmail(session?.email ?? ME.email)}). You’ll be the organization owner once it’s approved.</p></div>
          <Button variant="ghost" size="sm" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Draft saved', body: 'You can finish your application later.' })}>Save draft</Button>
        </div>
        <div className="mt-6 hidden sm:block"><Stepper steps={STEPS} current={step} onStep={(i) => i <= maxStep && to(i)} /></div>
        <p className="mt-6 text-[13px] font-medium text-ink-2 sm:hidden">Step {step + 1} of {STEPS.length} · {STEPS[step].label}</p>

        <section className="mt-4 rounded-card border border-line bg-surface p-5 shadow-card sm:mt-6 sm:p-6">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <h2 className="text-h3 font-semibold sm:col-span-2">Organization information</h2>
              <Field label="Registered legal name" htmlFor="v-legal" required error={t('legal') || undefined}><TextInput id="v-legal" value={d.legal} invalid={!!t('legal')} onChange={(x) => set({ legal: x.target.value })} autoComplete="organization" /></Field>
              <Field label="Public display name" htmlFor="v-disp" optional hint="Shown to candidates in the marketplace"><TextInput id="v-disp" value={d.display} placeholder={d.legal || 'e.g. Brightpath Learning'} onChange={(x) => set({ display: x.target.value })} /></Field>
              <Field label="Organization type" htmlFor="v-type" required error={t('orgType') || undefined}><Select id="v-type" value={d.orgType} onChange={(v) => set({ orgType: v })} options={ORG_TYPES} placeholder="Select type" invalid={!!t('orgType')} /></Field>
              <Field label="Country of registration" htmlFor="v-country" required error={t('country') || undefined}><Select id="v-country" value={d.country} onChange={(v) => set({ country: v })} options={COUNTRIES} placeholder="Select country" invalid={!!t('country')} /></Field>
              <Field label="Business registration number" htmlFor="v-reg" required hint="As shown on your registration certificate" error={t('regNo') || undefined}><TextInput id="v-reg" value={d.regNo} invalid={!!t('regNo')} onChange={(x) => set({ regNo: x.target.value })} /></Field>
              <Field label="Year founded" htmlFor="v-year" optional><TextInput id="v-year" inputMode="numeric" maxLength={4} value={d.founded} onChange={(x) => set({ founded: x.target.value.replace(/\D/g, '') })} /></Field>
              <fieldset className="sm:col-span-2"><legend className="mb-2 text-[13px] font-medium">Organization size <span className="font-normal text-ink-3">(optional)</span></legend><Chips label="Organization size" options={ORG_SIZES.map((v) => ({ value: v, label: v }))} value={d.size ? [d.size] : []} onChange={(v) => set({ size: v.filter((x) => x !== d.size)[0] ?? '' })} /></fieldset>
              <Field label="About your organization" htmlFor="v-about" required className="sm:col-span-2" hint="Shown on your public Academy profile" error={t('about') || undefined}><Textarea id="v-about" rows={4} maxLength={600} value={d.about} invalid={!!t('about')} onChange={(x) => set({ about: x.target.value })} placeholder="Who you train, which certifications you prepare candidates for, and your experience." /></Field>
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-5">
              <h2 className="text-h3 font-semibold">Industries and categories</h2>
              <div><p className="mb-2 text-[13px] font-medium">Industries you serve <span className="text-error">*</span></p><Chips label="Industries" invalid={!!t('industries')} options={TAXONOMY.map((x) => ({ value: x.id, label: x.name }))} value={d.industries} onChange={(v) => set({ industries: v, categories: d.categories.filter((c) => TAXONOMY.filter((x) => v.includes(x.id)).some((x) => x.children?.some((ch) => ch.id === c))) })} /><Err show={!!t('industries')}>{t('industries')}</Err></div>
              <div><p className="mb-2 text-[13px] font-medium">Categories <span className="text-error">*</span> <span className="font-normal text-ink-3">— from the VCS taxonomy</span></p>
                {catOpts.length ? <Chips label="Categories" invalid={!!t('categories')} options={catOpts} value={d.categories} onChange={(v) => set({ categories: v })} /> : <p className="rounded-control border border-dashed border-line-strong bg-surface-2 px-3 py-2.5 text-[13px] text-ink-3">Choose an industry first to see its categories.</p>}
                <Err show={!!t('categories')}>{t('categories')}</Err>
                <p className="mt-2 text-[12px] text-ink-3">Can’t find your category? Mention it in your application — VCS administrators maintain the taxonomy.</p></div>
              <div><p className="mb-2 text-[13px] font-medium">Content languages <span className="text-error">*</span></p><Chips label="Content languages" invalid={!!t('languages')} options={CONTENT_LANGS.map((v) => ({ value: v, label: v }))} value={d.languages} onChange={(v) => set({ languages: v })} /><Err show={!!t('languages')}>{t('languages')}</Err></div>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <h2 className="text-h3 font-semibold sm:col-span-2">Website and contact details</h2>
              <Field label="Website" htmlFor="v-web" required error={t('website') || undefined} className="sm:col-span-2"><TextInput id="v-web" type="url" dir="ltr" value={d.website} invalid={!!t('website')} onChange={(x) => set({ website: x.target.value })} placeholder="https://" /></Field>
              <Field label="Business email" htmlFor="v-bemail" required hint="We’ll send a confirmation link to this address" error={t('bizEmail') || undefined}><TextInput id="v-bemail" type="email" value={d.bizEmail} invalid={!!t('bizEmail')} onChange={(x) => set({ bizEmail: x.target.value })} /></Field>
              <Field label="Business phone" htmlFor="v-phone" optional><TextInput id="v-phone" type="tel" dir="ltr" value={d.phone} onChange={(x) => set({ phone: x.target.value })} /></Field>
              <Field label="City of main office" htmlFor="v-city" required error={t('city') || undefined}><TextInput id="v-city" value={d.city} invalid={!!t('city')} onChange={(x) => set({ city: x.target.value })} /></Field>
              <Field label="Candidate support email" htmlFor="v-semail" optional hint="Shown to candidates via VCS-relayed messages" error={t('supportEmail') || undefined}><TextInput id="v-semail" type="email" value={d.supportEmail} invalid={!!t('supportEmail')} onChange={(x) => set({ supportEmail: x.target.value })} /></Field>
              <div className="rounded-control border border-line bg-surface-2 p-3 text-[13px] sm:col-span-2"><p className="font-medium">Primary contact</p><p className="text-ink-2">{session?.name ?? ME.name} · {maskEmail(session?.email ?? ME.email)} · Owner</p><p className="mt-1 text-[12px] text-ink-3">You can invite colleagues after the organization is approved.</p></div>
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-5">
              <h2 className="text-h3 font-semibold">Verification</h2>
              <Alert tone="info" title="Why we ask">VCS checks every Academy before they can publish, to protect candidates. Documents are seen only by the VCS review team.</Alert>
              <div>
                <p className="mb-2 text-[13px] font-medium">Proof of business registration <span className="text-error">*</span></p>
                {d.doc ? (
                  <div className="flex items-center gap-3 rounded-control border border-line bg-surface p-3"><span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-50 text-brand-dark"><Icon name="clipboard" size={18} /></span><div className="min-w-0 flex-1"><p className="truncate text-[14px] font-medium">business-registration.pdf</p><p className="text-[12px] text-ink-3">240 KB · sample file</p></div><Button size="sm" variant="ghost" onClick={() => set({ doc: false })}>Remove</Button></div>
                ) : (
                  <button type="button" onClick={() => set({ doc: true })} className={cx('flex w-full flex-col items-center gap-1 rounded-card border-2 border-dashed px-4 py-6 text-center cursor-pointer hover:border-brand hover:bg-brand-50/40', focusRing, t('doc') ? 'border-error/60' : 'border-line-strong')}>
                    <Icon name="upload" size={22} className="text-ink-3" /><span className="text-[14px] font-medium">Upload registration certificate or registry extract</span><span className="text-[12px] text-ink-3">PDF, JPG or PNG · up to 10 MB</span>
                  </button>)}
                <Err show={!!t('doc')}>{t('doc')}</Err>
              </div>
              <div className="grid gap-3">
                <Checkbox checked={d.authority} invalid={!!t('authority')} onChange={(v) => set({ authority: v })} label="I am authorized to register this organization and act on its behalf" />
                <Checkbox checked={d.declOwn} invalid={!!t('decl') && !d.declOwn} onChange={(v) => set({ declOwn: v })} label="We own, or are licensed to publish, all content we upload" />
                <Checkbox checked={d.declNoDumps} invalid={!!t('decl') && !d.declNoDumps} onChange={(v) => set({ declNoDumps: v })} label="We will not publish real or leaked examination questions" />
                <Checkbox checked={d.declTerms} invalid={!!t('decl') && !d.declTerms} onChange={(v) => set({ declTerms: v })} label={<>I accept the <a href="#" onClick={(x) => x.preventDefault()} className="font-medium text-brand-dark hover:underline">Academy Terms</a> and <a href="#" onClick={(x) => x.preventDefault()} className="font-medium text-brand-dark hover:underline">Content Policy</a></>} />
                <Err show={!!(t('authority') || t('decl'))}>{t('authority') || t('decl')}</Err>
              </div>
            </div>
          )}
          {step === 4 && (
            <div className="grid gap-4">
              <h2 className="text-h3 font-semibold">Review and submit</h2>
              {([['Organization', 0, [['Legal name', d.legal], ['Display name', d.display || d.legal], ['Type', d.orgType], ['Country', country], ['Registration no.', d.regNo], ['Founded', d.founded], ['Size', d.size], ['About', d.about]]],
                ['Industries', 1, [['Industries', ind.map((x) => x.name).join(', ')], ['Categories', catOpts.filter((c) => d.categories.includes(c.value)).map((c) => c.label).join(', ')], ['Languages', d.languages.join(', ')]]],
                ['Contact', 2, [['Website', d.website], ['Business email', d.bizEmail], ['Phone', d.phone], ['City', d.city], ['Support email', d.supportEmail]]],
                ['Verification', 3, [['Registration proof', d.doc ? 'business-registration.pdf' : ''], ['Declarations', d.authority && d.declOwn && d.declNoDumps && d.declTerms ? 'All accepted' : '']]]] as [string, number, [string, ReactNode][]][]).map(([h, i, rows]) => (
                <div key={h} className="rounded-card border border-line p-4"><div className="mb-1 flex items-center justify-between"><h3 className="text-[14px] font-semibold">{h}</h3><Button size="sm" variant="ghost" leftIcon="edit" onClick={() => to(i)}>Edit</Button></div><dl>{rows.map(([k, v]) => <Row key={k} k={k} v={v} />)}</dl></div>
              ))}
              <Alert tone="warning" title="Submitting does not activate Academy features">VCS reviews applications within 3–5 business days. Your Academy workspace opens only after approval; you can keep using VCS as a candidate meanwhile.</Alert>
            </div>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center">
            {step > 0 ? <Button variant="outline" leftIcon="arrow-left" onClick={() => to(step - 1)}>Back</Button> : <Button variant="ghost" onClick={() => setLeave(true)}>Cancel</Button>}
            <span className="sm:ms-auto" />
            {step < 4 ? <Button rightIcon="arrow-right" onClick={next}>Continue</Button> : <Button loading={busy} leftIcon="check" onClick={submit}>{busy ? 'Submitting application…' : 'Submit application'}</Button>}
          </div>
        </section>
        <ProtoPanel className="mt-6"><button onClick={() => { setD({ ...(academyApp.draft ?? EMPTY_DRAFT), ...SAMPLE }); }} className="text-[12px] font-medium text-warning-700 underline cursor-pointer">Fill with sample organization data</button></ProtoPanel>
      </div>
      <Modal open={leave} onClose={() => setLeave(false)} title="Leave Academy registration?" description="Your personal account stays active. You can register an organization any time from Workspaces."
        footer={<><Button variant="outline" onClick={() => setLeave(false)}>Keep going</Button><Button onClick={() => { setLeave(false); go({ name: 'home' }); }}>Leave</Button></>} />
    </AccountShell>
  );
}

/* =============== ACADEMY APPLICATION STATUS (pending / approved) =============== */
export function AcademyStatusPage({ sim }: { sim?: 'pending' | 'approved' }) {
  const { go, academyApp, setAcademyApp, memberships, setMemberships, setWorkspace, toast } = useAuth();
  const [busy, setBusy] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const status = academyApp.status;
  useEffect(() => { if (sim && sim !== status && academyApp.draft) decide(sim, false); }, [sim]);
  function decide(s: 'pending' | 'approved', notify = true) {
    setAcademyApp({ ...academyApp, status: s });
    setMemberships(memberships.map((m) => (m.id === APPLICANT_ID ? { ...m, status: s === 'approved' ? 'Active' : 'Pending approval', role: s === 'approved' ? 'Owner' : 'Owner (applicant)' } : m)));
    if (notify && s === 'approved') toast({ tone: 'success', title: 'Academy application approved', body: `${name} is now an approved VCS Academy.` });
  }
  if (status === 'none' || !academyApp.draft) return (
    <AccountShell><div className="mx-auto max-w-xl rounded-card border border-line bg-surface shadow-card"><EmptyState icon="store" title="No Academy application yet" body="Register your training organization to start publishing practice examinations on VCS." action={<Button onClick={() => go({ name: 'academy-apply' })}>Register your Academy</Button>} /></div></AccountShell>
  );
  const d = academyApp.draft, name = d.display || d.legal;
  const approved = status === 'approved';
  const timeline = [
    { h: 'Application submitted', b: academyApp.submitted, s: 'done' },
    { h: 'Business and document checks', b: approved ? 'Completed 20 Dec 2026' : 'In progress', s: approved ? 'done' : 'active' },
    { h: 'Content policy review', b: approved ? 'Completed 22 Dec 2026' : 'Waiting', s: approved ? 'done' : 'wait' },
    { h: 'Decision', b: approved ? 'Approved 22 Dec 2026' : 'Expected by 23 Dec 2026', s: approved ? 'done' : 'wait' },
  ];
  const enter = async () => {
    setBusy(true); await wait(900); setBusy(false);
    const m = memberships.find((x) => x.id === APPLICANT_ID);
    if (!m || m.status !== 'Active') return go({ name: 'state', kind: 'org-denied' });
    setWorkspace({ kind: 'org', m }); go({ name: 'handoff' });
  };
  return (
    <AccountShell>
      <div className="mx-auto max-w-3xl">
        <JourneySteps label="Academy registration progress" steps={ACADEMY_JOURNEY} current={approved ? 5 : 4} />
        {approved && (
          <div className="mb-5 overflow-hidden rounded-card border border-line bg-surface shadow-card" aria-label="Approval notification">
            <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2 text-[12px] text-ink-3"><Icon name="mail" size={14} />Email notification · VCS Academy Team · 22 Dec 2026</div>
            <div className="p-4"><p className="text-[15px] font-semibold">Your Academy application is approved</p><p className="mt-1 text-[13px] text-ink-2">Good news — {name} has been approved as a VCS Academy. Sign in to open your Academy workspace and invite your team. (Illustrative email.)</p></div>
          </div>
        )}
        <section className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
          {approved && <AuthSuccess title="Academy application approved" body={<>{name} is approved. Your Academy workspace is ready, and you are its <b className="font-medium text-ink">Owner</b>.</>} />}
          <div className={cx('flex flex-col gap-4 sm:flex-row sm:items-center', approved && 'mt-6 border-t border-line pt-5')}>
            <OrgLogo initials={initialsOf(name)} tone="bg-brand-dark text-white" size={56} />
            <div className="min-w-0 flex-1"><p className="text-[12px] font-medium uppercase tracking-wider text-ink-3">Academy application · {academyApp.ref}</p><h1 className="text-h2 font-semibold">{name}</h1><p className="text-[13px] text-ink-3">{d.orgType} · {COUNTRIES.find((c) => c.value === d.country)?.label} · submitted {academyApp.submitted}</p></div>
            <Badge tone={approved ? 'success' : 'warning'} dot>{approved ? 'Approved' : 'Pending review'}</Badge>
          </div>
          <ol className="mt-6 space-y-0">
            {timeline.map((x, i) => (
              <li key={x.h} className="flex gap-3">
                <div className="flex flex-col items-center"><span className={cx('flex h-7 w-7 items-center justify-center rounded-full border-2', x.s === 'done' ? 'border-brand-dark bg-brand-dark text-white' : x.s === 'active' ? 'border-brand bg-surface text-brand' : 'border-line bg-surface text-ink-3')}>{x.s === 'done' ? <Icon name="check" size={14} strokeWidth={2.5} /> : x.s === 'active' ? <Spinner size={13} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}</span>{i < timeline.length - 1 && <span className={cx('my-1 w-0.5 flex-1 min-h-5', x.s === 'done' ? 'bg-brand' : 'bg-line')} />}</div>
                <div className="pb-4"><p className={cx('text-[14px] font-medium', x.s === 'wait' && 'text-ink-3')}>{x.h}</p><p className="text-[12px] text-ink-3">{x.b}</p></div>
              </li>
            ))}
          </ol>
          {approved ? (
            <div className="mt-2 flex flex-col gap-2 sm:flex-row"><Button size="lg" loading={busy} rightIcon="arrow-right" onClick={enter}>{busy ? 'Checking access…' : 'Enter Academy workspace'}</Button><Button size="lg" variant="outline" onClick={() => go({ name: 'orgs' })}>All workspaces</Button></div>
          ) : (
            <>
              <Alert tone="info" title="What happens now">We’re reviewing your organization. You’ll get an email and an in-app notification with the decision. Academy tools are not available until then — you can keep practising as a candidate.</Alert>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button variant="outline" disabled leftIcon="lock">Academy workspace · after approval</Button>
                <Button variant="outline" onClick={() => toast({ tone: 'info', title: 'Academy support', body: `Message sent with reference ${academyApp.ref}.` })}>Contact Academy support</Button>
                <Button variant="ghost" className="text-error-700" onClick={() => setWithdraw(true)}>Withdraw application</Button>
              </div>
            </>
          )}
        </section>
        <ProtoPanel className="mt-6"><p className="mb-1.5 text-[12px] text-warning-700">Simulate the VCS reviewer’s decision (no real approval takes place)</p><Seg label="Application decision" value={status === 'approved' ? 'approved' : 'pending'} onChange={(v) => decide(v as 'pending' | 'approved')} options={[{ value: 'pending', label: 'Pending review' }, { value: 'approved', label: 'Approved' }]} /></ProtoPanel>
      </div>
      <Modal open={withdraw} onClose={() => setWithdraw(false)} tone="error" icon="alert" title="Withdraw this application?" description="The application and uploaded documents will be deleted. Your personal account is not affected."
        footer={<><Button variant="outline" onClick={() => setWithdraw(false)}>Keep application</Button><Button variant="destructive" onClick={() => { setWithdraw(false); setAcademyApp({ status: 'none', draft: null, ref: '', submitted: '' }); setMemberships(memberships.filter((m) => m.id !== APPLICANT_ID)); toast({ tone: 'info', title: 'Application withdrawn' }); go({ name: 'orgs' }); }}>Withdraw</Button></>} />
    </AccountShell>
  );
}
