/* VCS · M14 · Corporate registration (existing or new VCS account), pending verification, corporate dashboard and the employee's own view. */
import { useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { GroupedBars, HBarList, SERIES } from '@/features/admin/core/charts';
import { ChartCard } from '@/features/admin/core/charts';
import { ACTS0, CORP_INDUSTRIES, KNOWN_ACCOUNTS, ORG_SIZES, ORG_TYPES, TODAY, fmtD, monthLabel, nameOf, productOf, vendorOf, type OrgInfo } from '@/data/domain/corporate';
import { assignStats, avg, domainPerf, inventory, memberStats, monthly, scopedAssignments, type Scope } from '@/features/corporate/portal/calc';
import { AssignBadge, Bar, DList, Field2, Kpi, Panel, PageHead, Person, PrivacyNote, Steps, ago, inputCls, useCo, useLoading, usePerm } from '@/features/corporate/portal/kit';
import { ORGS0 } from '@/data/domain/admin';

/* ======================= 1–4 · Corporate registration ======================= */
const STEPS = ['Account', 'Organization', 'Administrator', 'Terms', 'Review'];
export function Register() {
  const { go, createOrg, toast, me, route } = useCo(); const demo = !!route.filter?.demo;
  const [step, setStep] = useState(route.step ?? 0);
  const [acct, setAcct] = useState<'existing' | 'new'>('existing');
  const [na, setNa] = useState({ first: '', last: '', email: '' });
  const [o, setO] = useState(demo ? { name: 'Lagos Port Services Ltd', type: 'Company', industry: 'Logistics & Supply Chain', country: 'Nigeria', website: 'lagosport.example', email: 'training@lagosport.example', phone: '+234 1 555 0190', size: '250 – 999 employees', address: '14 Wharf Road, Apapa, Lagos', contact: 'Amara Okafor', designation: 'Head of Learning' } : { name: '', type: 'Company', industry: '', country: 'Nigeria', website: '', email: '', phone: '', size: '', address: '', contact: 'Amara Okafor', designation: '' });
  const [admin, setAdmin] = useState({ self: true, phone: '', other: '' });
  const [terms, setTerms] = useState([demo, demo, demo]);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const existing = KNOWN_ACCOUNTS.find((a) => a.email === na.email.trim().toLowerCase());
  const domain = (s: string) => s.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].toLowerCase();
  const verifiedDomain = !!o.website && !!o.email && o.email.toLowerCase().endsWith(`@${domain(o.website)}`) && o.type !== 'Government Organization';
  const who = acct === 'existing' ? 'Amara Okafor' : `${na.first} ${na.last}`.trim() || 'New user';
  const check = () => {
    const e: Record<string, string> = {};
    if (step === 0 && acct === 'new') { if (!na.first.trim()) e.first = 'Enter a first name.'; if (!na.last.trim()) e.last = 'Enter a last name.'; if (!/^\S+@\S+\.\S+$/.test(na.email)) e.naEmail = 'Enter a valid email address.'; else if (existing) e.naEmail = `This email already has a VCS account (${existing.name}). Sign in instead — VCS doesn’t create a second account.`; }
    if (step === 1) { if (!o.name.trim()) e.name = 'Enter the organization name.'; if (!o.industry) e.industry = 'Choose an industry.'; if (!o.size) e.size = 'Choose the organization size.'; if (!/^\S+@\S+\.\S+$/.test(o.email)) e.email = 'Enter a valid business email.'; if (!o.address.trim()) e.address = 'Enter the address.'; if (o.website && !/\./.test(o.website)) e.website = 'Enter a website such as example.com.'; }
    if (step === 2) { if (!o.designation.trim()) e.designation = 'Enter your designation.'; if (!admin.self && !/^\S+@\S+\.\S+$/.test(admin.other)) e.other = 'Enter the administrator’s email.'; }
    if (step === 3 && !terms.every(Boolean)) e.terms = 'Accept all three to continue.';
    setErr(e); return !Object.keys(e).length;
  };
  const next = () => { if (check()) setStep(step + 1); };
  const submit = () => { setBusy(true); setTimeout(() => { const org: OrgInfo = { id: 'ORG-2031', name: o.name.trim(), legal: o.name.trim(), type: o.type, industry: o.industry, country: o.country, website: o.website, email: o.email, phone: o.phone, size: o.size, address: o.address, regNo: 'Not provided', taxId: 'Not provided', contact: who, designation: o.designation, status: verifiedDomain ? 'New' : 'Pending verification', created: TODAY, initials: o.name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), logo: false, brandOnCertificates: false, brandInEmails: false }; createOrg(org, verifiedDomain); setBusy(false); toast({ tone: 'success', title: verifiedDomain ? 'Organization created' : 'Registration submitted', body: 'Prototype — no organization record was created on a server.' }); }, 900); };
  const set = (k: keyof typeof o) => (v: string) => setO({ ...o, [k]: v });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title="Register your organization" description="Set up a corporate workspace to buy mock exams for your employees, assign them and follow progress. You keep one VCS account for everything." back={me ? { label: 'Dashboard', onClick: () => go({ page: 'dashboard' }) } : undefined} />
      <Steps steps={STEPS} at={step} />
      <Panel>
        {step === 0 && <div className="space-y-4">
          <h2 className="text-[16px] font-semibold">Who is registering?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {([['existing', 'Continue with my VCS account', 'Signed in as Amara Okafor · amara.okafor@example.com. Your candidate and vendor workspaces stay as they are.', 'user'], ['new', 'Create a new VCS account', 'For someone who doesn’t have VCS yet. Uses the standard VCS sign-up; one account per person.', 'plus']] as const).map(([k, t, b, ic]) => (
              <label key={k} className={cx('flex cursor-pointer gap-3 rounded-card border p-4 focus-within:ring-2 focus-within:ring-brand/40', acct === k ? 'border-brand bg-brand-50' : 'border-line')}>
                <input type="radio" name="acct" className="sr-only" checked={acct === k} onChange={() => setAcct(k)} /><Icon name={ic as IconName} size={18} className="mt-0.5 text-brand-dark" />
                <span><span className="block text-[14px] font-semibold">{t}</span><span className="mt-0.5 block text-[13px] text-ink-2">{b}</span></span></label>))}
          </div>
          {acct === 'new' && <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2">
            <Field2 label="First name" htmlFor="na-f" required error={err.first}><TextInput id="na-f" value={na.first} onChange={(e) => setNa({ ...na, first: e.target.value })} invalid={!!err.first} /></Field2>
            <Field2 label="Last name" htmlFor="na-l" required error={err.last}><TextInput id="na-l" value={na.last} onChange={(e) => setNa({ ...na, last: e.target.value })} invalid={!!err.last} /></Field2>
            <div className="sm:col-span-2"><Field2 label="Email" htmlFor="na-e" required error={err.naEmail} hint="You’ll verify this email and set a password in the standard VCS sign-up."><TextInput id="na-e" type="email" value={na.email} onChange={(e) => setNa({ ...na, email: e.target.value })} invalid={!!err.naEmail} /></Field2></div>
          </div>}
          {acct === 'existing' && <Alert tone="info" title="No second account">Your organization membership is added to your existing VCS identity (USR-10004). Corporate roles are separate from your candidate and vendor access.</Alert>}
        </div>}
        {step === 1 && <div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <Field2 label="Organization name" htmlFor="o-n" required error={err.name}><TextInput id="o-n" value={o.name} onChange={(e) => set('name')(e.target.value)} invalid={!!err.name} placeholder="e.g. Delta Freight Partners" /></Field2>
          <Field2 label="Organization type" htmlFor="o-t" required><Select id="o-t" value={o.type} onChange={set('type')} options={ORG_TYPES.map((x) => ({ value: x, label: x }))} /></Field2>
          <Field2 label="Industry" htmlFor="o-i" required error={err.industry}><Select id="o-i" value={o.industry || null} onChange={set('industry')} options={CORP_INDUSTRIES.map((x) => ({ value: x, label: x }))} invalid={!!err.industry} /></Field2>
          <Field2 label="Country" htmlFor="o-c" required><Select id="o-c" value={o.country} onChange={set('country')} options={['Bangladesh', 'Ghana', 'Netherlands', 'Nigeria', 'Senegal', 'United Kingdom', 'United States'].map((x) => ({ value: x, label: x }))} /></Field2>
          <Field2 label="Website" htmlFor="o-w" error={err.website} hint="Used to confirm your business email domain."><TextInput id="o-w" value={o.website} onChange={(e) => set('website')(e.target.value)} placeholder="deltafreight.example" invalid={!!err.website} /></Field2>
          <Field2 label="Business email" htmlFor="o-e" required error={err.email}><TextInput id="o-e" type="email" value={o.email} onChange={(e) => set('email')(e.target.value)} placeholder="training@deltafreight.example" invalid={!!err.email} /></Field2>
          <Field2 label="Contact number" htmlFor="o-p"><TextInput id="o-p" value={o.phone} onChange={(e) => set('phone')(e.target.value)} placeholder="+234 …" /></Field2>
          <Field2 label="Organization size" htmlFor="o-s" required error={err.size}><Select id="o-s" value={o.size || null} onChange={set('size')} options={ORG_SIZES.map((x) => ({ value: x, label: x }))} invalid={!!err.size} /></Field2>
          <div className="sm:col-span-2"><Field2 label="Address" htmlFor="o-a" required error={err.address}><Textarea id="o-a" rows={2} value={o.address} onChange={(e) => set('address')(e.target.value)} invalid={!!err.address} /></Field2></div>
          <Field2 label="Primary contact person" htmlFor="o-cp"><TextInput id="o-cp" value={acct === 'existing' ? 'Amara Okafor' : who} disabled /></Field2>
          <Field2 label="Designation" htmlFor="o-d" required error={err.designation} hint="You can also enter this on the next step."><TextInput id="o-d" value={o.designation} onChange={(e) => set('designation')(e.target.value)} placeholder="e.g. Head of Learning" /></Field2>
        </div>}
        {step === 2 && <div className="space-y-4">
          <h2 className="text-[16px] font-semibold">Primary administrator</h2>
          <div className="flex items-center gap-3 rounded-control border border-line p-3"><Avatar name={who} size={36} /><div><p className="font-semibold">{who}</p><p className="text-[13px] text-ink-3">{acct === 'existing' ? 'amara.okafor@example.com · existing VCS account' : `${na.email} · new VCS account`}</p></div><Badge tone="brand" className="ms-auto">Corporate Owner</Badge></div>
          <div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2"><Field2 label="Designation" htmlFor="ad-d" required error={err.designation}><TextInput id="ad-d" value={o.designation} onChange={(e) => set('designation')(e.target.value)} invalid={!!err.designation} /></Field2><Field2 label="Direct phone" htmlFor="ad-p"><TextInput id="ad-p" value={admin.phone} onChange={(e) => setAdmin({ ...admin, phone: e.target.value })} /></Field2></div>
          <Checkbox checked={!admin.self} onChange={(v) => setAdmin({ ...admin, self: !v })} label="Also invite a second administrator" description="Recommended, so the organization is never left without an owner. They’ll join as Corporate Admin." />
          {!admin.self && <Field2 label="Second administrator’s email" htmlFor="ad-o" error={err.other}><TextInput id="ad-o" type="email" value={admin.other} onChange={(e) => setAdmin({ ...admin, other: e.target.value })} invalid={!!err.other} /></Field2>}
        </div>}
        {step === 3 && <div className="space-y-3">
          <h2 className="text-[16px] font-semibold">Terms and conditions</h2>
          <div className="max-h-40 overflow-y-auto rounded-control border border-line bg-surface-2 p-3 text-[13px] text-ink-2">Corporate customers buy mock-exam entitlements from independent marketplace vendors through VCS. VCS doesn’t award certifications and practice results don’t guarantee an official exam result. Organizations may see only the results of exams they assign. (Sample terms for the prototype.)</div>
          {['I accept the VCS Corporate Customer Terms (sample).', 'I accept the Data Processing Agreement for employee data (sample).', 'I confirm I’m authorized to register this organization and the details are accurate.'].map((l, i) => <Checkbox key={l} checked={terms[i]} onChange={(v) => setTerms(terms.map((t, j) => (j === i ? v : t)))} label={l} invalid={!!err.terms && !terms[i]} />)}
          {err.terms && <p role="alert" className="text-[12px] text-error-700">{err.terms}</p>}
        </div>}
        {step === 4 && <div className="space-y-4">
          <h2 className="text-[16px] font-semibold">Review</h2>
          <DList rows={[['Registering account', `${who} (${acct === 'existing' ? 'existing VCS account' : 'new VCS account'})`], ['Organization', o.name], ['Type', o.type], ['Industry', o.industry], ['Country', o.country], ['Size', o.size], ['Website', o.website || '—'], ['Business email', o.email], ['Address', o.address], ['Primary administrator', `${who} · ${o.designation}`], ['Second administrator', admin.self ? 'None' : admin.other]]} />
          {verifiedDomain ? <Alert tone="success" title="Business email matches your website">The workspace can be activated straight away. You can buy and assign exams once it’s active.</Alert> : <Alert tone="warning" title="Verification needed">{o.type === 'Government Organization' ? 'Government organizations are verified by VCS before purchasing is enabled.' : 'Your business email doesn’t match the website domain, so VCS will verify the organization first.'} You can set up departments and invite administrators meanwhile.</Alert>}
        </div>}
        <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
          {step < 4 ? <Button rightIcon="arrow-right" onClick={next}>Continue</Button> : <Button loading={busy} onClick={submit}>Submit registration</Button>}
        </div>
      </Panel>
    </div>
  );
}

/* ======================= 4 · Pending verification ======================= */
export function PendingVerification() {
  const { org, activate, go } = useCo();
  const sahel = ORGS0.find((x) => x.id === 'ORG-2013')!;
  const steps: [string, string, 'done' | 'active' | 'todo'][] = [['Registration submitted', fmtD(org.created), 'done'], ['Document and domain check by VCS', 'Usually 2–3 business days (target, not a guarantee)', 'active'], ['Purchasing enabled', 'After approval', 'todo']];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title="Organization pending verification" meta={<Badge tone="warning" dot>Pending verification</Badge>} description={`${org.name} is registered. VCS is checking the details before purchasing is turned on.`} />
      <div className="grid gap-4 [&>*]:min-w-0 md:grid-cols-[minmax(0,1fr)_260px]">
        <Panel title="Verification progress"><ol className="space-y-4">{steps.map(([t, d, s]) => <li key={t} className="flex gap-3"><span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', s === 'done' ? 'bg-success-700 text-white' : s === 'active' ? 'bg-warning-50 text-warning-700' : 'bg-surface-2 text-ink-3')}><Icon name={s === 'done' ? 'check' : s === 'active' ? 'clock' : 'minus'} size={14} /></span><div><p className="font-medium">{t}<span className="sr-only"> — {s === 'done' ? 'complete' : s === 'active' ? 'in progress' : 'not started'}</span></p><p className="text-[13px] text-ink-3">{d}</p></div></li>)}</ol>
          <div className="mt-4 rounded-control bg-surface-2 p-3 text-[13px]"><p className="font-semibold">Available while you wait</p><ul className="mt-1 list-disc ps-5 text-ink-2"><li>Set up departments</li><li>Invite other administrators</li><li>Browse the exam marketplace</li></ul><p className="mt-2 font-semibold">Available after approval</p><ul className="mt-1 list-disc ps-5 text-ink-2"><li>Purchasing exams and assigning them to employees</li></ul></div>
          <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => go({ page: 'market' })}>Browse marketplace</Button><Button onClick={activate} className="h-auto! min-h-9 whitespace-normal! py-2! text-start">Prototype: VCS approves the organization</Button></div>
        </Panel>
        <Panel title="Example from VCS administration"><p className="text-[13px] text-ink-2">The same review applies to {sahel.name} ({sahel.id}), registered {fmtD(sahel.registered)} and shown as “In review” in Platform Administration.</p></Panel>
      </div>
    </div>
  );
}

/* ======================= 5–6 · Corporate dashboard ======================= */
export function useScoped() {
  const c = useCo(); const { scope } = usePerm();
  const members = scope ? c.members.filter((m) => scope.includes(m.deptId)) : c.members;
  const assignments = scopedAssignments(c.assignments, c.members, scope as Scope);
  return { members, assignments, scope };
}
export function Dashboard() {
  const c = useCo(); const { can, role } = usePerm(); const { members, assignments, scope } = useScoped(); const loading = useLoading('dash');
  if (c.me?.roleId === 'employee') return <MyAssignments />;
  if (c.orgMode === 'pending') return <PendingVerification />;
  const ms = memberStats(members); const as = assignStats(assignments); const inv = inventory(c.units); const series = monthly(assignments, members); const dom = domainPerf(assignments);
  const newOrg = c.orgMode === 'new' || (c.dataMode === 'empty');
  const quick: [string, IconName, () => void, boolean][] = [['Add Employees', 'plus', () => c.go({ page: 'employee-new' }), can('emp.manage')], ['Purchase Exams', 'cart', () => c.go({ page: 'market' }), can('buy')], ['Assign Exams', 'clipboard', () => c.go({ page: 'assign', step: 0 }), can('assign')], ['View Reports', 'file', () => c.go({ page: 'reports' }), can('reports')], ['Invite Administrators', 'shield', () => c.go({ page: 'roles', dialog: 'invite-admin' }), can('admins')]];
  const welcome = (
    <section className="mb-5 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-gradient-to-br from-brand to-brand-dark text-[18px] font-bold text-white" aria-label={`${c.org.name} logo`}>{c.org.initials}</span>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h1 className="text-[22px] font-semibold leading-7">{c.org.name}</h1><Badge tone={c.org.status === 'Active' ? 'success' : 'info'} dot>{c.org.status === 'New' ? 'Active · new' : c.org.status}</Badge></div>
          <p className="mt-0.5 text-[13px] text-ink-2">Signed in as <b>{c.me ? nameOf(c.me) : '—'}</b> · {role?.name}{scope ? ` · ${c.depts.filter((d) => scope.includes(d.id)).map((d) => d.name).join(', ')} only` : ''}</p></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">{quick.filter((q) => q[3]).map(([l, ic, f]) => <Button key={l} size="sm" variant="outline" leftIcon={ic} onClick={f}>{l}</Button>)}</div>
    </section>
  );
  if (newOrg) {
    const tasks: [string, string, boolean, () => void][] = [['Add your organization details', 'Logo, address and billing contact', c.org.logo, () => c.go({ page: 'settings' })], ['Create departments', 'Group employees for assignments and reports', c.depts.length > 0, () => c.go({ page: 'dept-new' })], ['Invite employees', 'One at a time or by CSV import', c.members.length > 1, () => c.go({ page: 'employee-new' })], ['Purchase exams', 'From the exam marketplace', c.orders.length > 0, () => c.go({ page: 'market' })], ['Assign your first exam', 'After a purchase', c.assignments.length > 0, () => c.go({ page: 'assign', step: 0 })]];
    return <div>{welcome}
      <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Set up your workspace" actions={<span className="text-[13px] text-ink-3">{tasks.filter((t) => t[2]).length} of {tasks.length} done</span>}><ul className="divide-y divide-line">{tasks.map(([t, d, done, f]) => <li key={t} className="flex items-center gap-3 py-3"><span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', done ? 'bg-success-700 text-white' : 'border-2 border-line')}>{done && <Icon name="check" size={13} />}</span><div className="min-w-0 flex-1"><p className="font-medium">{t}<span className="sr-only">{done ? ' — done' : ' — to do'}</span></p><p className="text-[13px] text-ink-3">{d}</p></div>{!done && <Button size="sm" variant="ghost" onClick={f}>Start</Button>}</li>)}</ul></Panel>
        <Panel title="No activity yet"><EmptyState compact icon="chart" title="Your dashboard fills up as you go" body="Employee, purchase and exam figures appear here once you invite people and assign exams." /></Panel>
      </div></div>;
  }
  return (
    <div>
      {welcome}
      <h2 className="sr-only">Summary</h2>
      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4">
        <Kpi loading={loading} label="Total employees" value={ms.total} icon="users" hint={`${ms.deactivated} deactivated not counted`} onClick={can('emp.view') ? () => c.go({ page: 'employees' }) : undefined} />
        <Kpi loading={loading} label="Active employees" value={ms.active} icon="check-circle" tone="success" />
        <Kpi loading={loading} label="Invited employees" value={ms.invited} icon="mail" tone="info" hint="Invitation pending" onClick={can('emp.view') ? () => c.go({ page: 'employees', filter: { status: 'Invited' } }) : undefined} />
        <Kpi loading={loading} label="Purchased entitlements" value={scope ? '—' : inv.purchased} icon="layers" tone="neutral" hint={scope ? 'Organization-wide figure' : `${inv.available} available to assign`} />
        <Kpi loading={loading} label="Assigned exams" value={as.total} icon="clipboard" hint="Includes not started" />
        <Kpi loading={loading} label="Completed exams" value={as.completed} icon="badge-check" tone="success" hint={`${as.completionRate}% of assigned`} />
        <Kpi loading={loading} label="Pending exams" value={as.pending} icon="clock" tone="warning" hint={`${as.notStarted} not started · ${as.inProgress} in progress`} />
        <Kpi loading={loading} label="Average employee score" value={as.avgScore != null ? `${as.avgScore}%` : '—'} icon="target" hint={`Across ${as.completed} completed exams`} />
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Employee activity">
          <div className="grid gap-5 sm:grid-cols-2">
            <Mini title="Recently active" rows={[...members].filter((m) => m.lastActive && m.status === 'Active').sort((a, b) => (b.lastActive! > a.lastActive! ? 1 : -1)).slice(0, 4).map((m) => [m.id, <Person key={m.id} m={m} sub={ago(m.lastActive)} />])} />
            <Mini title="New invitations" rows={members.filter((m) => m.status === 'Invited').map((m) => [m.id, <Person key={m.id} m={m} sub={`Invited ${fmtD(m.invited)}`} />])} empty="No pending invitations" />
            <Mini title="Pending assignments" rows={assignments.filter((a) => a.status === 'Not started').slice(0, 4).map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return [a.id, <Person key={a.id} m={m} sub={`${productOf(a.productId).title.split(' – ')[0]} · due ${fmtD(a.deadline)}`} />]; })} empty="Nothing pending" />
            <Mini title="Recently completed" rows={assignments.filter((a) => a.status === 'Completed').sort((a, b) => (b.completed! > a.completed! ? 1 : -1)).slice(0, 4).map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return [a.id, <Person key={a.id} m={m} sub={`${productOf(a.productId).title.split(' – ')[0]} · ${fmtD(a.completed)}`} />]; })} />
          </div>
        </Panel>
        <Panel title="Exam utilization" actions={can('buy') || can('assign') || can('fin.view') ? <Button size="sm" variant="ghost" onClick={() => c.go({ page: 'entitlements' })}>Inventory</Button> : undefined}>
          {scope ? <p className="text-[13px] text-ink-2">Entitlement inventory is organization-wide and isn’t shown to department managers. Your department has {as.total} assignments.</p> : <>
            <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">{[['Purchased', inv.purchased], ['Assigned', inv.assigned], ['Used', inv.used], ['Available', inv.available], ['Expired', inv.expired]].map(([l, v]) => <div key={l as string} className="rounded-control bg-surface-2 py-2"><b className="block text-[18px] tabular">{v}</b><span className="text-[12px] text-ink-3">{l}</span></div>)}</div>
            <div className="mt-4 space-y-2.5">{['p-cma', 'p-pdp', 'p-ohs', 'p-hrp', 'p-aml'].map((pid) => { const i = inventory(c.units, pid); if (!i.purchased) return null; return <div key={pid}><div className="mb-1 flex justify-between gap-2 text-[13px]"><span className="truncate">{productOf(pid).title.split(' – ')[0]}</span><span className="shrink-0 text-ink-3">{i.awaiting ? `${i.awaiting} awaiting payment` : `${i.assigned}/${i.purchased} assigned · ${i.available} left`}</span></div><Bar value={(i.assigned / i.purchased) * 100} tone={i.awaiting ? 'warning' : 'brand'} label={`${productOf(pid).title} assigned`} /></div>; })}</div>
            <p className="mt-3 text-[12px] text-ink-3">Purchased = assigned + available + expired + awaiting payment. “Used” = attempt started or finished.</p></>}
        </Panel>
      </div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <ChartCard title="Performance overview" subtitle={`Average ${as.avgScore ?? '—'}% · completion ${as.completionRate}% · pass rate ${as.passRate != null ? `${as.passRate}% (${as.passBase} exams with a pass mark)` : 'n/a'}`} legend={[{ name: 'Assigned', color: SERIES[0] }, { name: 'Completed', color: SERIES[1] }]}
          table={{ head: ['Month', 'Assigned', 'Completed', 'Average score'], rows: series.map((s) => [monthLabel(s.ym), String(s.assigned), String(s.completed), s.avgScore != null ? `${s.avgScore}%` : '—']) }}>
          <GroupedBars labels={series.map((s) => monthLabel(s.ym))} series={[{ name: 'Assigned', color: SERIES[0], values: series.map((s) => s.assigned) }, { name: 'Completed', color: SERIES[1], values: series.map((s) => s.completed) }]} />
        </ChartCard>
        <ChartCard title="Domain-level performance" subtitle="Average across completed assigned exams" table={{ head: ['Exam', 'Domain', 'Average', 'Exams'], rows: dom.map((d) => [productOf(d.productId).title.split(' – ')[0], d.domain, `${d.avg}%`, String(d.n)]) }}>
          <HBarList items={dom.sort((a, b) => a.avg - b.avg).slice(0, 6).map((d) => ({ k: `${d.domain} (${productOf(d.productId).title.split(' – ')[0].split(' ').slice(0, 2).join(' ')})`, v: d.avg }))} format={(v) => `${v}%`} />
        </ChartCard>
      </div>
      <div className="mt-4"><Panel title="Recent activities"><ul className="divide-y divide-line">{c.acts.filter((a) => !scope || !a.memberId || scope.includes(c.members.find((m) => m.id === a.memberId)?.deptId ?? '')).slice(0, 8).map((a) => <li key={a.id} className="flex items-start gap-3 py-2.5"><span className={cx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', { brand: 'bg-brand-50 text-brand-dark', success: 'bg-success-50 text-success-700', warning: 'bg-warning-50 text-warning-700', error: 'bg-error-50 text-error-700', info: 'bg-info-50 text-info-700', neutral: 'bg-surface-2 text-ink-2' }[a.tone])}><Icon name={a.icon} size={14} /></span><p className="min-w-0 flex-1 text-[14px]"><b>{a.actor}</b> {a.text}</p><span className="shrink-0 text-[12px] text-ink-3">{ago(a.at)}</span></li>)}</ul></Panel></div>
      <PrivacyNote className="mt-4" />
    </div>
  );
}
function Mini({ title, rows, empty = 'Nothing yet' }: { title: string; rows: [string, React.ReactNode][]; empty?: string }) {
  return <div className="min-w-0"><h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3">{title}</h3>{rows.length ? <ul className="space-y-2.5">{rows.map(([k, n]) => <li key={k}>{n}</li>)}</ul> : <p className="text-[13px] text-ink-3">{empty}</p>}</div>;
}

/* ======================= Employee: own assigned exams ======================= */
export function MyAssignments() {
  const c = useCo(); const mine = c.assignments.filter((a) => a.memberId === c.me?.id && a.status !== 'Revoked');
  return (
    <div>
      <PageHead title="My assigned exams" description={`Exams ${c.org.name} has assigned to you. You take them in the Candidate Portal with your own VCS account; your other candidate activity stays private.`} actions={<Button leftIcon="user" onClick={c.toCandidate}>Open Candidate workspace</Button>} />
      {mine.length ? <div className="grid gap-3 [&>*]:min-w-0 md:grid-cols-2">{mine.map((a) => { const p = productOf(a.productId); return (
        <Panel key={a.id}><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold">{p.title}</p><p className="text-[13px] text-ink-3">{vendorOf(p.vendorId).name} · {a.version.id} v{a.version.v}</p></div><AssignBadge s={a.status} /></div>
          <DList rows={[['Assigned', fmtD(a.assigned)], ['Deadline', fmtD(a.deadline)], ['Access', `${fmtD(a.accessStart)} – ${fmtD(a.accessEnd)}`], ['Attempts allowed', String(a.attempts)]]} />
          {a.instructions && <p className="mt-3 rounded-control bg-surface-2 p-3 text-[13px]"><b>From your organization:</b> {a.instructions}</p>}
          <Button className="mt-3" size="sm" onClick={c.toCandidate}>Go to My Exams</Button></Panel>); })}</div>
        : <EmptyState icon="clipboard" title="No exams assigned" body="When your organization assigns an exam, it appears here and in My Exams." />}
      <p className="mt-4 text-[12px] text-ink-3">Your organization sees the status, score and domain summary of these assigned exams only — not your answers or anything you bought yourself.</p>
    </div>
  );
}
export { avg };
