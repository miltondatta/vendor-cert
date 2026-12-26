/* VCS · M12 · Account: profile, certification goals, preferences, notifications, security, help & support, workspace switching and "Register your Academy". */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Modal, MultiSelect, SearchField, Select, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { AccountSecurity } from '@/app/unified/AccountSecurity';
import { useUnified } from '@/app/unified/embed';
import { ConfirmDialog, TabStrip } from '@/features/admin/core/kit';
import { CERTS, FAQ, LOGINS, SESSIONS_SEC, ACADEMIES, fmtD, fmtDT, productOf, productOfEnt, academyWorkspacesOf, type Ticket } from '@/data/domain/candidate';
import { DList, PageHead, Panel, PROTO, SampleTag, useCp, type Prefs, type Profile } from '@/features/candidate/portal/kit';

const COUNTRIES = ['Nigeria', 'Bangladesh', 'Ghana', 'Kenya', 'United Kingdom', 'United Arab Emirates', 'India', 'United States'];
const TZS = ['Africa/Lagos (UTC+01:00)', 'Asia/Dhaka (UTC+06:00)', 'Europe/London (UTC+00:00)', 'Asia/Dubai (UTC+04:00)', 'America/New_York (UTC−05:00)'];
const LANGS = ['English', 'French', 'Spanish', 'Arabic', 'Bengali'];
const o = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));
const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Administrator', 'exam-mgr': 'Exam Manager', author: 'Question Author', reviewer: 'Reviewer', finance: 'Finance', analyst: 'Analyst' };

function AccountTabs({ value }: { value: 'profile' | 'cert-goals' }) {
  const { go } = useCp();
  return <div className="mb-4"><TabStrip label="Profile sections" value={value} onChange={(v) => go({ page: v })} tabs={[{ value: 'profile', label: 'Personal & professional', icon: 'user' }, { value: 'cert-goals', label: 'Certification goals', icon: 'target' }]} /></div>;
}

/* ======================= 35 · My Profile ======================= */
export function MyProfile() {
  const { profile, setProfile, toast, cand } = useCp();
  const [f, setF] = useState<Profile>(profile); const [touched, setTouched] = useState(false); const [photo, setPhoto] = useState(false); const [email, setEmail] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(profile);
  const errs = { first: !f.first.trim() ? 'Enter your first name.' : '', last: !f.last.trim() ? 'Enter your last name.' : '', display: f.display.length > 30 ? 'Keep it under 30 characters.' : '', phone: f.phone && !/^[+\d\s•()-]{7,20}$/.test(f.phone) ? 'Enter a valid phone number.' : '' };
  const e = (k: keyof typeof errs) => (touched ? errs[k] || undefined : undefined);
  const name = `${f.first} ${f.last}`;
  return (
    <div>
      <PageHead title="My Profile" description="One VCS account for every workspace. Changes here apply to your candidate and Academy workspaces." meta={<SampleTag />} />
      <AccountTabs value="profile" />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[300px_minmax(0,1fr)]">
        <Panel><div className="flex flex-col items-center text-center"><Avatar name={name} size={88} /><p className="mt-3 text-[16px] font-semibold">{name}</p><p className="text-[13px] text-ink-3">{cand.user.id} · member since {fmtD(cand.user.since)}</p><Button size="sm" variant="outline" className="mt-3" leftIcon="upload" onClick={() => setPhoto(true)}>Change photo</Button></div>
          <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-[13px]"><div className="flex justify-between gap-2"><dt className="text-ink-3">Account status</dt><dd><Badge tone="success">{cand.user.status}</Badge></dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">2-step verification</dt><dd>{cand.user.mfa ? 'On' : 'Off'}</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Workspaces</dt><dd>{1 + academyWorkspacesOf(cand.user.id).length}</dd></div></dl></Panel>
        <Panel title="Personal & professional details">
          <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            <Field label="First name" htmlFor="pf-first" required error={e('first')}><TextInput id="pf-first" value={f.first} invalid={!!e('first')} onChange={(x) => setF({ ...f, first: x.target.value })} /></Field>
            <Field label="Last name" htmlFor="pf-last" required error={e('last')}><TextInput id="pf-last" value={f.last} invalid={!!e('last')} onChange={(x) => setF({ ...f, last: x.target.value })} /></Field>
            <Field label="Display name" htmlFor="pf-display" hint="Shown in greetings" error={e('display')}><TextInput id="pf-display" value={f.display} onChange={(x) => setF({ ...f, display: x.target.value })} /></Field>
            <Field label="Email" htmlFor="pf-email" hint="Used to sign in to every workspace"><div className="flex gap-2"><TextInput id="pf-email" value={f.email} disabled /><Button variant="outline" onClick={() => setEmail(true)}>Change</Button></div></Field>
            <Field label="Phone" htmlFor="pf-phone" hint="Optional" error={e('phone')}><TextInput id="pf-phone" value={f.phone} invalid={!!e('phone')} onChange={(x) => setF({ ...f, phone: x.target.value })} /></Field>
            <Field label="Country" htmlFor="pf-country"><Select id="pf-country" value={f.country} onChange={(v) => setF({ ...f, country: v })} options={o(COUNTRIES)} /></Field>
            <Field label="Time zone" htmlFor="pf-tz"><Select id="pf-tz" value={f.tz} onChange={(v) => setF({ ...f, tz: v })} options={o(TZS)} /></Field>
            <Field label="Preferred language" htmlFor="pf-lang"><Select id="pf-lang" value={f.lang} onChange={(v) => setF({ ...f, lang: v })} options={o(LANGS)} /></Field>
            <Field label="Professional title" htmlFor="pf-title" hint="Optional"><TextInput id="pf-title" value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} /></Field>
            <Field label="Organization" htmlFor="pf-org" hint="Optional"><TextInput id="pf-org" value={f.org} onChange={(x) => setF({ ...f, org: x.target.value })} /></Field>
            <Field label="Industry" htmlFor="pf-ind"><Select id="pf-ind" value={f.industry} onChange={(v) => setF({ ...f, industry: v })} options={[{ value: '', label: 'Not set' }, ...o(['Information Technology', 'Finance & Accounting', 'Healthcare', 'Engineering', 'Education', 'Human Resources', 'Hospitality'])]} /></Field>
            <Field label="Career level" htmlFor="pf-lvl"><Select id="pf-lvl" value={f.level} onChange={(v) => setF({ ...f, level: v })} options={[{ value: '', label: 'Not set' }, ...o(['Student', 'Early career', 'Mid-career', 'Senior', 'Executive'])]} /></Field>
            <div className="sm:col-span-2"><Field label="Areas of interest" htmlFor="pf-int"><MultiSelect id="pf-int" value={f.interests} onChange={(v) => setF({ ...f, interests: v })} options={o(['Management accounting', 'Instructional design', 'Compliance', 'Cloud security', 'Project delivery', 'Healthcare', 'Food safety', 'Engineering safety'])} max={6} /></Field></div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">{dirty && <span className="me-auto text-[12px] text-warning-700">Unsaved changes</span>}<Button variant="outline" disabled={!dirty} onClick={() => { setF(profile); setTouched(false); }}>Discard</Button><Button disabled={!dirty} onClick={() => { setTouched(true); if (Object.values(errs).some(Boolean)) return; setProfile(f); toast({ tone: 'success', title: 'Profile saved', body: 'Saved in this prototype only.' }); }}>Save changes</Button></div>
        </Panel>
      </div>
      <Modal open={photo} onClose={() => setPhoto(false)} size="sm" title="Profile photo" icon="upload" footer={<Button variant="outline" onClick={() => setPhoto(false)}>Close</Button>}><div className="rounded-control border-2 border-dashed border-line p-6 text-center text-[14px] text-ink-2"><Icon name="upload" size={22} className="mx-auto mb-2 text-ink-3" />Photo upload placeholder<p className="mt-1 text-[12px] text-ink-3">JPG or PNG, up to 2 MB. Uploads aren’t stored in this prototype.</p></div></Modal>
      <Modal open={email} onClose={() => setEmail(false)} size="sm" title="Change email" icon="mail" footer={<><Button variant="outline" onClick={() => setEmail(false)}>Cancel</Button><Button onClick={() => { setEmail(false); toast({ tone: 'info', title: 'Verification step simulated', body: 'No email was sent.' }); }}>Send verification (simulated)</Button></>}><p className="text-[14px] text-ink-2">Changing your email changes how you sign in to every workspace. We’d send a link to the new address and ask you to confirm your password. {PROTO}</p></Modal>
    </div>
  );
}

/* ======================= 36 · Certification goals ======================= */
export function CertGoals() {
  const { certGoals, setCertGoals, toast } = useCp();
  const [f, setF] = useState(certGoals);
  return (
    <div>
      <PageHead title="My Profile" description="Your certification goals help us suggest relevant mock exams. They’re never shared with Academies." meta={<SampleTag />} />
      <AccountTabs value="cert-goals" />
      <Panel title="Certification goals">
        <Alert tone="info" title="About your goals">VCS offers practice exams only. Official certifications are awarded by each certification body, not by VCS.</Alert>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Target certifications" htmlFor="cg-certs"><MultiSelect id="cg-certs" value={f.certs} onChange={(v) => setF({ ...f, certs: v })} options={CERTS.filter((c) => c.code).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))} max={5} /></Field></div>
          <Field label="Target date" htmlFor="cg-date" hint="When you plan to sit the official exam"><TextInput id="cg-date" type="date" value={f.date} onChange={(x) => setF({ ...f, date: x.target.value })} /></Field>
          <Field label="Preferred Academies" htmlFor="cg-academies"><MultiSelect id="cg-academies" value={f.academies} onChange={(v) => setF({ ...f, academies: v })} options={ACADEMIES.map((v) => ({ value: v.id, label: v.name }))} /></Field>
          <div className="sm:col-span-2"><Field label="Learning priorities" htmlFor="cg-pri"><TextInput id="cg-pri" value={f.priorities} onChange={(x) => setF({ ...f, priorities: x.target.value })} placeholder="e.g. Cost management, timed practice" /></Field></div>
          <div className="sm:col-span-2"><Field label="Career goals" htmlFor="cg-career" hint={`${f.career.length}/300`}><Textarea id="cg-career" rows={3} maxLength={300} value={f.career} onChange={(x) => setF({ ...f, career: x.target.value })} /></Field></div>
        </div>
        <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => setF(certGoals)}>Discard</Button><Button onClick={() => { setCertGoals(f); toast({ tone: 'success', title: 'Certification goals saved', body: 'Saved in this prototype only.' }); }}>Save goals</Button></div>
      </Panel>
    </div>
  );
}

/* ======================= 37 · Preferences ======================= */
export function Preferences() {
  const { prefs, setPrefs, toast } = useCp();
  const [f, setF] = useState<Prefs>(prefs);
  return (
    <div>
      <PageHead title="Preferences" description="How VCS looks and formats information for you." />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Regional"><div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <Field label="Language" htmlFor="pr-lang"><Select id="pr-lang" value={f.lang} onChange={(v) => setF({ ...f, lang: v })} options={o(LANGS)} /></Field>
          <Field label="Display currency" htmlFor="pr-cur" hint="Prices are charged in the Academy’s currency (USD)"><Select id="pr-cur" value={f.currency} onChange={(v) => setF({ ...f, currency: v })} options={o(['USD', 'GBP', 'EUR', 'NGN', 'BDT'])} /></Field>
          <Field label="Time zone" htmlFor="pr-tz"><Select id="pr-tz" value={f.tz} onChange={(v) => setF({ ...f, tz: v })} options={o(TZS)} /></Field>
          <Field label="Date format" htmlFor="pr-df"><Select id="pr-df" value={f.dateFmt} onChange={(v) => setF({ ...f, dateFmt: v })} options={[{ value: 'DD MMM YYYY', label: '18 Dec 2026' }, { value: 'DD/MM/YYYY', label: '18/12/2026' }, { value: 'MM/DD/YYYY', label: '12/18/2026' }, { value: 'YYYY-MM-DD', label: '2026-12-18' }]} /></Field>
        </div>{f.currency !== 'USD' && <p className="mt-3 text-[12px] text-ink-3">Converted prices would be shown as estimates with the exchange-rate date. You’re always charged in USD.</p>}</Panel>
        <Panel title="Appearance & accessibility"><div className="space-y-4">
          <Field label="Theme" htmlFor="pr-theme"><Select id="pr-theme" value={f.theme} onChange={(v) => setF({ ...f, theme: v })} options={o(['Light', 'Dark', 'Match my device'])} /></Field>
          <Toggle checked={f.reduceMotion} onChange={(v) => setF({ ...f, reduceMotion: v })} label="Reduce motion" description="Turn off non-essential animation." />
          <Toggle checked={f.largeText} onChange={(v) => setF({ ...f, largeText: v })} label="Larger text" description="Increase base text size by 12.5%." />
          <Toggle checked={f.highContrast} onChange={(v) => setF({ ...f, highContrast: v })} label="High-contrast mode" description="Stronger borders and text contrast." />
          <Toggle checked={f.captions} onChange={(v) => setF({ ...f, captions: v })} label="Show captions for media" description="Where Academies provide them." />
        </div></Panel>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setF(prefs)}>Discard</Button><Button disabled={JSON.stringify(f) === JSON.stringify(prefs)} onClick={() => { setPrefs(f); toast({ tone: 'success', title: 'Preferences saved', body: 'Saved in this prototype only; display isn’t changed in the preview.' }); }}>Save preferences</Button></div>
    </div>
  );
}

/* ======================= 38 · Notifications ======================= */
export function NotificationSettings() {
  const { notif, setNotif, toast } = useCp();
  const [f, setF] = useState(notif);
  return (
    <div>
      <PageHead title="Notifications" description="Choose what we tell you about and where. Live notifications aren’t sent in this prototype." />
      <Panel pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-5 py-2.5 text-start font-semibold">Notification</th><th scope="col" className="w-24 px-5 py-2.5 text-center font-semibold">Email</th><th scope="col" className="w-24 px-5 py-2.5 text-center font-semibold">In app</th></tr></thead>
          <tbody>{f.map((n, i) => <tr key={n.key} className="border-b border-line/70 last:border-0"><td className="px-5 py-3"><p className="font-medium">{n.label}{n.locked && <Badge tone="neutral" className="ms-2">Required</Badge>}</p><p className="text-[12px] text-ink-3">{n.desc}{n.locked ? ' — always sent by email for your records.' : ''}</p></td>
            <td className="px-5 py-3 text-center"><div className="inline-flex"><Toggle size="sm" checked={n.email} disabled={n.locked} onChange={(v) => setF(f.map((x, j) => (j === i ? { ...x, email: v } : x)))} ariaLabel={`${n.label} by email`} /></div></td>
            <td className="px-5 py-3 text-center"><div className="inline-flex"><Toggle size="sm" checked={n.inApp} onChange={(v) => setF(f.map((x, j) => (j === i ? { ...x, inApp: v } : x)))} ariaLabel={`${n.label} in app`} /></div></td></tr>)}</tbody></table></div>
      </Panel>
      <div className="mt-4 flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => setF(f.map((x) => (x.locked ? x : { ...x, email: false, inApp: false })))}>Turn off optional</Button><Button variant="outline" onClick={() => setF(notif)}>Discard</Button><Button disabled={JSON.stringify(f) === JSON.stringify(notif)} onClick={() => { setNotif(f); toast({ tone: 'success', title: 'Notification settings saved', body: 'Saved in this prototype only.' }); }}>Save</Button></div>
    </div>
  );
}

/* ======================= 39 · Security ======================= */
export function Security() {
  const u = useUnified();
  return u ? <div><PageHead title="Security" description="Protect your VCS account. These settings apply to every workspace you use." /><AccountSecurity account={u} /></div> : <SampleSecurity />;
}
function SampleSecurity() {
  const { profile, toast, route, cand, cid } = useCp();
  const [sessions, setSessions] = useState(cid === 'farah' ? SESSIONS_SEC.slice(0, 1).map((s) => ({ ...s, where: 'Dhaka, Bangladesh' })) : SESSIONS_SEC);
  const [pw, setPw] = useState(false); const [out, setOut] = useState(route.dialog === 'signout'); const [outAll, setOutAll] = useState(false); const [revoke, setRevoke] = useState<string | null>(null);
  const logins = cid === 'farah' ? [{ at: '2026-12-17T09:10', device: 'Chrome on Windows', where: 'Dhaka, Bangladesh', result: 'Success' }] : LOGINS;
  const masked = profile.email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${'•'.repeat(Math.min(8, b.length))}${c}`);
  return (
    <div>
      <PageHead title="Security" description="Protect your single VCS account. These settings apply to every workspace you use." />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Sign-in"><DList cols={1} rows={[['Email', masked], ['Password', <span key="p" className="flex items-center gap-3">••••••••••<Button size="sm" variant="outline" onClick={() => setPw(true)}>Change password</Button></span>], ['2-step verification', cand.user.mfa ? <Badge key="m" tone="success">On · authenticator app</Badge> : <span key="m" className="flex items-center gap-2"><Badge tone="warning">Off</Badge><Button size="sm" variant="ghost" onClick={() => toast({ tone: 'info', title: 'Set-up simulated', body: 'In the live service you’d scan a QR code with an authenticator app.' })}>Turn on</Button></span>]]} /></Panel>
        <Panel title="Sign out"><p className="text-[14px] text-ink-2">Sign out here, or end every session on all devices if you think someone else has access.</p><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" leftIcon="logout" onClick={() => setOut(true)}>Sign out</Button><Button variant="destructive" onClick={() => setOutAll(true)}>Sign out of all sessions</Button></div></Panel>
      </div>
      <div className="mt-4"><Panel title="Active sessions" pad={false}><ul>{sessions.map((s) => <li key={s.id} className="flex flex-wrap items-center gap-3 border-b border-line/70 px-5 py-3 last:border-0"><span className="flex h-9 w-9 items-center justify-center rounded-control bg-surface-2"><Icon name={s.device.includes('phone') ? 'cpu' : 'globe'} size={16} /></span><div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{s.device}{s.current && <Badge tone="success" className="ms-2">This device</Badge>}</p><p className="text-[12px] text-ink-3">{s.where} · {s.last}</p></div>{!s.current && <Button size="sm" variant="ghost" onClick={() => setRevoke(s.id)}>Sign out</Button>}</li>)}</ul></Panel></div>
      <div className="mt-4"><Panel title="Login history" pad={false}><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-5 py-2 text-start font-semibold">Date</th><th scope="col" className="px-5 py-2 text-start font-semibold">Device</th><th scope="col" className="px-5 py-2 text-start font-semibold">Location (approx.)</th><th scope="col" className="px-5 py-2 text-start font-semibold">Result</th></tr></thead><tbody>{logins.map((l) => <tr key={l.at} className="border-b border-line/70 last:border-0"><td className="px-5 py-2.5">{fmtDT(l.at)}</td><td className="px-5 py-2.5">{l.device}</td><td className="px-5 py-2.5">{l.where}</td><td className="px-5 py-2.5">{l.result.startsWith('Blocked') ? <Badge tone="error">{l.result}</Badge> : <span className="text-success-700">{l.result}</span>}</td></tr>)}</tbody></table></div><p className="px-5 py-2 text-[12px] text-ink-3">Don’t recognise an attempt? Change your password and sign out of all sessions.</p></Panel></div>
      <Modal open={pw} onClose={() => setPw(false)} size="sm" title="Change password" icon="lock" footer={<><Button variant="outline" onClick={() => setPw(false)}>Cancel</Button><Button onClick={() => { setPw(false); toast({ tone: 'info', title: 'Password change simulated', body: 'No password was changed.' }); }}>Continue (prototype)</Button></>}><p className="text-[14px] text-ink-2">In the live service you’d confirm your current password and choose a new one on VCS’s secure sign-in page. Password fields aren’t collected in this prototype.</p></Modal>
      <ConfirmDialog open={out} onClose={() => setOut(false)} title="Sign out?" icon="logout" tone="brand" confirmLabel="Sign out (prototype)" body="You’ll be signed out of VCS on this device." consequences={['Unsaved changes on this device are lost.', 'Your Academy workspace session ends too — it’s the same account.']} onConfirm={() => { setOut(false); toast({ tone: 'info', title: 'Sign-out simulated', body: 'You stay in the prototype.' }); }} />
      <ConfirmDialog open={outAll} onClose={() => setOutAll(false)} title="Sign out of all sessions?" icon="shield" tone="error" destructive confirmLabel="Sign out everywhere (prototype)" body={`This ends ${sessions.length} session${sessions.length > 1 ? 's' : ''}, including this one.`} consequences={['Every device needs to sign in again.', 'Attempts in progress stay saved and can be continued after signing in.']} onConfirm={() => { setSessions((xs) => xs.filter((x) => x.current)); setOutAll(false); toast({ tone: 'success', title: 'Other sessions ended (simulated)', body: 'This device stays signed in for the prototype.' }); }} />
      <ConfirmDialog open={!!revoke} onClose={() => setRevoke(null)} title="Sign out this device?" icon="logout" tone="warning" confirmLabel="Sign out device" body={sessions.find((s) => s.id === revoke)?.device ?? ''} consequences={['That device will need to sign in again.']} onConfirm={() => { setSessions((xs) => xs.filter((x) => x.id !== revoke)); setRevoke(null); toast({ tone: 'success', title: 'Device signed out (simulated)' }); }} />
    </div>
  );
}

/* ======================= 40 · Help & support ======================= */
export function HelpSupport() {
  const { tickets, setTickets, orders, ents, toast, route } = useCp();
  const [tab, setTab] = useState<'help' | 'contact' | 'tickets'>((route.tab as 'help') ?? 'help');
  const [q, setQ] = useState(''); const [openQ, setOpenQ] = useState<number | null>(0);
  const [f, setF] = useState({ subject: '', category: '', related: '', desc: '' }); const [touched, setTouched] = useState(false); const [sent, setSent] = useState<string | null>(null);
  const [view, setView] = useState<Ticket | null>(null);
  const errs = { subject: f.subject.trim().length < 5 ? 'Enter a subject (at least 5 characters).' : '', category: !f.category ? 'Choose a category.' : '', desc: f.desc.trim().length < 20 ? 'Describe the issue in at least 20 characters.' : '' };
  const e = (k: keyof typeof errs) => (touched ? errs[k] || undefined : undefined);
  const faq = FAQ.filter((x) => !q || `${x.q} ${x.a}`.toLowerCase().includes(q.toLowerCase()));
  const related = [...orders.map((x) => ({ value: x.id, label: `${x.id} · ${productOf(x.lines[0].productId).title}` })), ...ents.map((x) => ({ value: x.id, label: `${x.id} · ${productOfEnt(x).title}` }))];
  const GUIDES: [string, string, string][] = [['clipboard', 'Taking an exam', 'Before you start, during the attempt, connection problems and submission.'], ['cart', 'Purchases & access', 'How access periods, attempts and coupons work.'], ['refresh', 'Refund policy', 'Refunds are reviewed within 14 days of purchase if no attempt has started. Academy access codes and subscription sets aren’t refundable.'], ['chart', 'Results & readiness', 'How scores, domain results and readiness estimates are calculated.']];
  return (
    <div>
      <PageHead title="Help & Support" description="Guides, answers and support for your candidate account." />
      <div className="mb-4"><TabStrip label="Help sections" value={tab} onChange={setTab} tabs={[{ value: 'help', label: 'Help centre', icon: 'help' }, { value: 'contact', label: 'Contact support', icon: 'message' }, { value: 'tickets', label: 'My tickets', count: tickets.length, icon: 'ticket' }]} /></div>
      {tab === 'help' && <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{GUIDES.map(([icon, t, b]) => <div key={t} className="rounded-card border border-line bg-surface p-4 shadow-card"><span className="flex h-9 w-9 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={icon as 'help'} size={17} /></span><p className="mt-2 text-[15px] font-semibold">{t}</p><p className="mt-1 text-[13px] text-ink-2">{b}</p></div>)}</div>
        <Panel title="Frequently asked questions" actions={<SearchField value={q} onChange={setQ} placeholder="Search help" className="w-56" />}>
          {faq.length ? <ul className="divide-y divide-line">{faq.map((x, i) => <li key={x.q}><button aria-expanded={openQ === i} onClick={() => setOpenQ(openQ === i ? null : i)} className={cx('flex w-full items-center justify-between gap-3 py-3 text-start text-[14px] font-medium cursor-pointer', focusRing)}><span><span className="me-2 text-[11px] font-semibold uppercase text-ink-3">{x.cat}</span>{x.q}</span><Icon name={openQ === i ? 'chevron-up' : 'chevron-down'} size={16} /></button>{openQ === i && <p className="pb-3 text-[14px] text-ink-2">{x.a}</p>}</li>)}</ul> : <EmptyState compact icon="search" title={`No answers for “${q}”`} action={<Button size="sm" variant="outline" onClick={() => setTab('contact')}>Contact support</Button>} />}
        </Panel>
      </div>}
      {tab === 'contact' && <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Send a support request">{sent ? <div className="text-center"><EmptyState icon="check-circle" title={`Request ${sent} recorded`} body="In the live service, support would reply by email within 2 business days. Nothing was sent from this prototype." action={<div className="flex justify-center gap-2"><Button variant="outline" onClick={() => setTab('tickets')}>View my tickets</Button><Button onClick={() => { setSent(null); setF({ subject: '', category: '', related: '', desc: '' }); setTouched(false); }}>New request</Button></div>} /></div> : <>
          <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            <div className="sm:col-span-2"><Field label="Subject" htmlFor="hs-sub" required error={e('subject')}><TextInput id="hs-sub" value={f.subject} invalid={!!e('subject')} onChange={(x) => setF({ ...f, subject: x.target.value })} /></Field></div>
            <Field label="Category" htmlFor="hs-cat" required error={e('category')}><Select id="hs-cat" value={f.category} onChange={(v) => setF({ ...f, category: v })} options={[{ value: '', label: 'Choose a category' }, ...o(['Taking an exam', 'Purchases & refunds', 'Results & reports', 'Subscription & billing', 'Account & security', 'Something else'])]} /></Field>
            <Field label="Related order or exam" htmlFor="hs-rel" hint="Optional"><Select id="hs-rel" value={f.related} onChange={(v) => setF({ ...f, related: v })} options={[{ value: '', label: 'None' }, ...related]} /></Field>
            <div className="sm:col-span-2"><Field label="Description" htmlFor="hs-desc" required error={e('desc')} hint={`${f.desc.length}/1000`}><Textarea id="hs-desc" rows={5} maxLength={1000} value={f.desc} onChange={(x) => setF({ ...f, desc: x.target.value })} /></Field></div>
            <div className="sm:col-span-2"><p className="mb-1 text-[13px] font-medium">Attachment</p><div className="rounded-control border-2 border-dashed border-line p-4 text-center text-[13px] text-ink-3"><Icon name="upload" size={18} className="mx-auto mb-1" />Attachment placeholder — screenshots up to 5 MB. Files aren’t uploaded in this prototype.</div></div>
          </div>
          <p className="mt-3 text-[12px] text-ink-3">Don’t include card numbers or passwords. Support will never ask for them.</p>
          <div className="mt-4 flex justify-end gap-2 border-t border-line pt-4"><Button onClick={() => { setTouched(true); if (Object.values(errs).some(Boolean)) return; const id = `SUP-${50100 + tickets.length}`; setTickets((t) => [{ id, subject: f.subject, category: f.category, related: f.related || '—', status: 'Open', opened: '2026-12-18', updated: '2026-12-18', desc: f.desc }, ...t]); setSent(id); toast({ tone: 'success', title: 'Support request recorded (simulated)' }); }}>Submit request</Button></div>
        </>}</Panel>
        <Panel title="Other ways to get help"><ul className="space-y-3 text-[14px]"><li className="flex gap-2"><Icon name="mail" size={16} className="mt-0.5 text-brand-dark" /><span>Email support (sample): support@vcs.example<br /><span className="text-[12px] text-ink-3">Replies within 2 business days</span></span></li><li className="flex gap-2"><Icon name="clock" size={16} className="mt-0.5 text-brand-dark" /><span>Exam-day issues are prioritised. Include the attempt ID if you have it.</span></li><li className="flex gap-2"><Icon name="building" size={16} className="mt-0.5 text-brand-dark" /><span>Questions about exam content go to the Academy through support.</span></li></ul></Panel>
      </div>}
      {tab === 'tickets' && (tickets.length ? <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><table className="w-full min-w-[720px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Ticket', 'Subject', 'Category', 'Status', 'Updated'].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-start font-semibold">{h}</th>)}<th scope="col" className="px-4 py-2.5 text-end font-semibold"><span className="sr-only">Action</span></th></tr></thead><tbody>{tickets.map((t) => <tr key={t.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2.5 font-mono text-[13px]">{t.id}</td><td className="px-4 py-2.5 font-medium">{t.subject}</td><td className="px-4 py-2.5">{t.category}</td><td className="px-4 py-2.5"><Badge tone={t.status === 'Resolved' ? 'success' : t.status === 'Open' ? 'info' : 'warning'} dot>{t.status}</Badge></td><td className="px-4 py-2.5">{fmtD(t.updated)}</td><td className="px-4 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => setView(t)}>View</Button></td></tr>)}</tbody></table></div> : <EmptyState icon="ticket" title="No support tickets" body="Requests you send appear here." action={<Button onClick={() => setTab('contact')}>Contact support</Button>} />)}
      <Modal open={!!view} onClose={() => setView(null)} title={view ? `${view.id} · ${view.subject}` : ''} icon="ticket" footer={<Button onClick={() => setView(null)}>Close</Button>}>{view && <div className="space-y-3"><DList rows={[['Status', view.status], ['Category', view.category], ['Related', view.related], ['Opened', fmtD(view.opened)]]} /><div className="rounded-control bg-surface-2 p-3 text-[14px]"><p className="text-[12px] text-ink-3">You wrote</p><p className="mt-1">{view.desc}</p></div>{view.status === 'Awaiting your reply' && <Alert tone="warning" title="Support replied">“Your saved answers are kept. Please confirm the time the connection dropped.” (sample)</Alert>}</div>}</Modal>
    </div>
  );
}

/* ---------------- workspace switching (same account, no new login) ---------------- */
export function WorkspaceSwitch({ id }: { id?: string }) {
  const { cand, go, profile } = useCp();
  const ws = academyWorkspacesOf(cand.user.id).find((w) => w.orgId === id);
  if (!ws) return <><PageHead title="Workspace not available" back={{ label: 'Dashboard', onClick: () => go({ page: 'dashboard' }) }} /><EmptyState icon="lock" title="You don’t have access to this workspace" body="Academy workspaces appear only for organizations you’re an active member of." action={<Button onClick={() => go({ page: 'dashboard' })}>Back to dashboard</Button>} /></>;
  return (
    <div>
      <PageHead back={{ label: 'Candidate workspace', onClick: () => go({ page: 'dashboard' }) }} title="Switch to Academy workspace" />
      <Panel>
        <div className="flex items-center gap-4"><Avatar name={`${profile.first} ${profile.last}`} size={48} /><div><p className="text-[15px] font-semibold">{profile.first} {profile.last}</p><p className="text-[13px] text-ink-3">{profile.email} · {cand.user.id}</p></div></div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-control border border-line p-3"><p className="text-[12px] text-ink-3">From</p><p className="font-semibold">Candidate workspace</p><p className="text-[12px] text-ink-3">Your exams, results and purchases</p></div><div className="rounded-control border border-brand bg-brand-50/50 p-3"><p className="text-[12px] text-ink-3">To</p><p className="font-semibold">{ws.org}</p><p className="text-[12px] text-ink-3">{ROLE_LABEL[ws.role] ?? ws.role} · {ws.title}</p></div></div>
        <ul className="mt-4 space-y-1.5 text-[14px] text-ink-2"><li className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 text-success-700" />Same account and sign-in — no new login or second account.</li><li className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 text-success-700" />The Academy portal shows only what your {ROLE_LABEL[ws.role] ?? ws.role} role allows.</li><li className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 text-success-700" />Your candidate results and purchases stay private to you; the Academy can’t see them from this switch.</li></ul>
        <Alert tone="info" title="Prototype hand-off">This page shows the hand-over between workspaces. Use the account menu to open an Academy workspace you belong to.</Alert>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => go({ page: 'dashboard' })}>Stay in candidate workspace</Button><Button rightIcon="arrow-right" onClick={() => go({ page: 'workspace-done', id: ws.orgId })}>Open Academy workspace</Button></div>
      </Panel>
    </div>
  );
}
export function WorkspaceDone({ id }: { id?: string }) {
  const { cand, go } = useCp();
  const ws = academyWorkspacesOf(cand.user.id).find((w) => w.orgId === id);
  return <div className="mx-auto max-w-2xl"><PageHead title="Academy workspace" /><Panel><EmptyState icon="building" title={`Opening ${ws?.org ?? 'Academy workspace'}`} body="In the product you’d now be in the Academy Portal as the same signed-in user. Use the account menu there to come back to your candidate workspace." action={<Button leftIcon="arrow-left" onClick={() => go({ page: 'dashboard' })}>Return to candidate workspace</Button>} /></Panel></div>;
}
export function BecomeAcademy() {
  const { cand, go, toast } = useCp();
  const [ok, setOk] = useState(false);
  const has = academyWorkspacesOf(cand.user.id).length > 0;
  return (
    <div>
      <PageHead back={{ label: 'Dashboard', onClick: () => go({ page: 'dashboard' }) }} title="Register your Academy" description="Publish your own mock exams on the VCS marketplace using the account you already have." />
      {has ? <Alert tone="info" title="You already belong to an Academy">Use the account menu to switch to your Academy workspace.</Alert> : <Panel>
        <ol className="space-y-3 text-[14px]">{[['Organization details', 'Name, country, website and what you’ll publish.'], ['Verification', 'VCS reviews your organization before you can publish.'], ['Set up your workspace', 'Invite your team and create your first exam.']].map(([t, b], i) => <li key={t} className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[13px] font-semibold text-brand-dark">{i + 1}</span><span><b>{t}</b><br /><span className="text-ink-2">{b}</span></span></li>)}</ol>
        <div className="mt-4 rounded-control bg-surface-2 p-3 text-[13px] text-ink-2">You’ll apply as <b>{cand.user.first} {cand.user.last}</b> ({cand.user.email}). No second account is created; you’ll get an Academy workspace alongside your candidate workspace.</div>
        <div className="mt-4"><Checkbox checked={ok} onChange={setOk} label="I’m authorised to register an organization" description="You’ll confirm the Academy terms in the next step." /></div>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => go({ page: 'dashboard' })}>Not now</Button><Button disabled={!ok} rightIcon="arrow-right" onClick={() => toast({ tone: 'info', title: 'Continues in Academy registration', body: 'The registration flow is a separate preview in this prototype. Nothing was submitted.' })}>Start Academy registration</Button></div>
      </Panel>}
    </div>
  );
}
