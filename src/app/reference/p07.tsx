/* Page 7 · Dialogs & Navigation Components — confirmation & form dialogs, drawers, dropdowns, tabs, breadcrumbs, steppers, wizard nav, tooltips */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Breadcrumb, Button, Card, Checkbox, Drawer, Field, IconButton, Menu, Modal, MultiSelect, RadioGroup, Select, Stepper, Tabs, TextInput, Textarea, ToastViewport, Toggle, Tooltip, cx, focusRing, useClickOutside, useToasts } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';

const STEPS = [{ label: 'Basics', description: 'Name & language' }, { label: 'Audience', description: 'Who can access' }, { label: 'Settings', description: 'Rules & timing' }, { label: 'Review', description: 'Confirm & finish' }];

export const GeneratedComponent = () => {
  const { toasts, push, dismiss } = useToasts();
  const [dlg, setDlg] = useState<null | 'delete' | 'confirm' | 'form'>(null);
  const [drawer, setDrawer] = useState<null | 'filters' | 'details'>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [inv, setInv] = useState({ email: '', role: null as string | null, msg: '', touched: false });
  const [tab, setTab] = useState('overview');
  const [tab2, setTab2] = useState('all');
  const [step, setStep] = useState(1);
  const [wiz, setWiz] = useState(0);
  const [wizName, setWizName] = useState('');
  const [wizErr, setWizErr] = useState(false);
  const [crumbOpen, setCrumbOpen] = useState(false);
  const crumbRef = useClickOutside<HTMLLIElement>(crumbOpen, () => setCrumbOpen(false));
  const [fStatus, setFStatus] = useState<string[]>(['active']);
  const [fSort, setFSort] = useState('recent');
  const [sortSel, setSortSel] = useState('Newest first');

  const close = () => { setDlg(null); setTyped(''); setBusy(false); setInv({ email: '', role: null, msg: '', touched: false }); };
  const invErr = { email: !inv.email ? 'Email is required' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inv.email) ? 'Enter a valid email' : '', role: !inv.role ? 'Choose a role' : '' };
  const run = (msg: string) => { setBusy(true); setTimeout(() => { close(); push({ tone: 'success', title: msg }); }, 900); };
  const wizNext = () => { if (wiz === 0 && !wizName.trim()) { setWizErr(true); return; } setWizErr(false); if (wiz < STEPS.length - 1) setWiz(wiz + 1); else { push({ tone: 'success', title: 'Wizard completed', body: wizName }); setWiz(0); setWizName(''); } };

  return (
    <div className="min-h-screen w-full bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-4"><BrandMark onDark={false} /><span className="hidden h-8 w-px bg-line md:block" /><div className="min-w-0"><p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">Milestone 1 · Page 7</p><h1 className="text-h1 font-semibold tracking-tight">Dialogs & Navigation Components</h1></div></div>
          <Badge tone="brand" dot>Teal & Emerald · Light</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] space-y-6 px-6 py-8 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Dialogs" description="Radius 12px · scrim ink/40 · Esc and scrim click close · bottom sheet on mobile">
            <div className="grid gap-3 sm:grid-cols-3">
              {[['delete', 'trash', 'Destructive confirm', 'Type-to-confirm for irreversible actions'], ['confirm', 'check-circle', 'Standard confirm', 'Simple yes / cancel decision'], ['form', 'edit', 'Form dialog', 'Short forms with validation']].map(([k, ic, h, b]) => (
                <button key={k} onClick={() => setDlg(k as 'delete')} className={cx('flex flex-col items-start gap-2 rounded-card border border-line bg-surface p-4 text-start transition-colors hover:border-brand hover:bg-brand-50/40 cursor-pointer', focusRing)}>
                  <span className={cx('flex h-9 w-9 items-center justify-center rounded-full', k === 'delete' ? 'bg-error-50 text-error' : 'bg-brand-50 text-brand-dark')}><Icon name={ic as 'trash'} size={17} /></span>
                  <span className="text-[14px] font-semibold text-ink">{h}</span><span className="text-[12px] text-ink-3">{b}</span>
                </button>
              ))}
            </div>
          </Card>
          <Card title="Side drawers" description="Slide from the inline-end edge · 448px · full width on mobile">
            <div className="grid gap-3 sm:grid-cols-2">
              <Button variant="outline" leftIcon="filter" onClick={() => setDrawer('filters')}>Open filter drawer</Button>
              <Button variant="outline" leftIcon="eye" onClick={() => setDrawer('details')}>Open detail drawer</Button>
            </div>
            <p className="mt-3 text-[12px] text-ink-3">Use drawers for contextual detail or filters without leaving the page; use dialogs for decisions.</p>
          </Card>
        </div>

        <Card title="Dropdowns" description="Action menus, selection menus and split buttons share one menu surface">
          <div className="flex flex-wrap items-center gap-3">
            <Menu align="start" items={[{ label: 'Edit', icon: 'edit', shortcut: 'E' }, { label: 'Duplicate', icon: 'copy', shortcut: 'D' }, { label: 'Share link', icon: 'link' }, { label: 'Download', icon: 'download', disabled: true }, { divider: true, label: '' }, { label: 'Delete', icon: 'trash', danger: true, onSelect: () => setDlg('delete') }]}
              trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Actions</Button>} />
            <Menu align="start" items={['Newest first', 'Oldest first', 'Name A–Z', 'Most popular'].map((l) => ({ label: l, checked: sortSel === l, onSelect: () => setSortSel(l) }))}
              trigger={({ toggle, open }) => <Button variant="ghost" leftIcon="sliders" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Sort: {sortSel}</Button>} />
            <div className="inline-flex">
              <Button className="rounded-e-none" leftIcon="check" onClick={() => push({ tone: 'success', title: 'Saved' })}>Save</Button>
              <Menu items={[{ label: 'Save as draft', icon: 'file' }, { label: 'Save and publish', icon: 'upload' }, { label: 'Schedule…', icon: 'calendar' }]}
                trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label="More save options" className={cx('flex h-9 items-center rounded-e-control border-s border-white/25 bg-brand px-2 text-white hover:bg-brand-hover cursor-pointer', focusRing)}><Icon name="chevron-down" size={16} /></button>} />
            </div>
            <Menu items={[{ label: 'View profile', icon: 'user' }, { label: 'Message', icon: 'message' }, { divider: true, label: '' }, { label: 'Remove from team', icon: 'x-circle', danger: true }]}
              trigger={({ toggle, open }) => <IconButton icon="more" label="More options" variant="outline" onClick={toggle} aria-expanded={open} tooltip={!open} />} />
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Tabs" description="Line tabs for page sections · pill tabs for view switching · ← → keys move focus">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview' }, { value: 'activity', label: 'Activity', count: 12 }, { value: 'members', label: 'Members', count: 8 }, { value: 'settings', label: 'Settings' }]} />
            <div className="min-h-24 py-4 text-[14px] text-ink-2" role="tabpanel">
              {{ overview: 'Overview panel — summary content for the selected record.', activity: '12 recent events would be listed here in chronological order.', members: '8 members with roles and access levels.', settings: 'Configuration options scoped to this record.' }[tab]}
            </div>
            <Tabs variant="pill" value={tab2} onChange={setTab2} tabs={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open', count: 4 }, { value: 'closed', label: 'Closed' }]} />
          </Card>
          <Card title="Breadcrumbs" description="Last item is the current page · long trails collapse the middle">
            <div className="space-y-4">
              <Breadcrumb items={[{ label: 'Home' }, { label: 'Settings' }, { label: 'Organization' }]} />
              <nav aria-label="Breadcrumb (collapsed)">
                <ol className="flex flex-wrap items-center gap-1 text-[13px]">
                  <li className="flex items-center gap-1"><Icon name="home" size={14} className="text-ink-3" /><button className={cx('text-ink-3 hover:text-brand-dark cursor-pointer rounded', focusRing)}>Home</button><Icon name="chevron-right" size={14} className="text-line-strong rtl:-scale-x-100" /></li>
                  <li className="relative flex items-center gap-1" ref={crumbRef}>
                    <button aria-label="Show hidden levels" aria-expanded={crumbOpen} onClick={() => setCrumbOpen((o) => !o)} className={cx('inline-flex h-6 min-w-6 items-center justify-center rounded px-1 text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer', focusRing)}>…</button>
                    {crumbOpen && <ul className="absolute start-0 top-full z-20 mt-1 w-48 rounded-card border border-line bg-surface p-1 shadow-pop">{['Platform', 'Organizations', 'Northwind Certification'].map((l) => <li key={l}><button onClick={() => setCrumbOpen(false)} className="w-full rounded-md px-2.5 py-1.5 text-start text-[13px] text-ink-2 hover:bg-surface-2 cursor-pointer">{l}</button></li>)}</ul>}
                    <Icon name="chevron-right" size={14} className="text-line-strong rtl:-scale-x-100" />
                  </li>
                  <li className="flex items-center gap-1"><button className={cx('text-ink-3 hover:text-brand-dark cursor-pointer rounded', focusRing)}>Members</button><Icon name="chevron-right" size={14} className="text-line-strong rtl:-scale-x-100" /></li>
                  <li><span aria-current="page" className="font-medium text-ink">Access policy</span></li>
                </ol>
              </nav>
              <div dir="rtl"><Breadcrumb items={[{ label: 'الرئيسية' }, { label: 'الإعدادات' }, { label: 'المؤسسة' }]} /></div>
              <p className="text-[12px] text-ink-3">RTL example: separators mirror automatically.</p>
            </div>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card title="Stepper" description="Completed steps are clickable; future steps are locked">
            <Stepper steps={STEPS} current={step} onStep={setStep} />
            <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
              <Button variant="outline" leftIcon="arrow-left" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
              <span className="text-[13px] tabular text-ink-3">Step {step + 1} of {STEPS.length}</span>
              <Button rightIcon="arrow-right" disabled={step === STEPS.length - 1} onClick={() => setStep(step + 1)}>Next</Button>
            </div>
          </Card>
          <Card title="Vertical stepper">
            <Stepper orientation="vertical" steps={[{ label: 'Account created', description: '12 Dec 2026' }, { label: 'Identity verified', description: '14 Dec 2026' }, { label: 'Documents', description: 'One file was rejected', error: true }, { label: 'Approval', description: 'Waiting' }]} current={2} />
          </Card>
        </div>

        <Card title="Wizard navigation" description="Full wizard frame: progress header, step body, sticky footer with Back / Save draft / Continue">
          <div className="overflow-hidden rounded-card border border-line">
            <div className="flex flex-col gap-3 border-b border-line bg-surface-2 px-5 py-4 md:flex-row md:items-center md:justify-between">
              <div><p className="text-[12px] font-medium text-ink-3">Step {wiz + 1} of {STEPS.length}</p><p className="text-h3 font-semibold">{STEPS[wiz].label}</p></div>
              <div className="flex items-center gap-3 md:w-1/2"><div className="h-2 flex-1 rounded-full bg-line"><div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${((wiz + 1) / STEPS.length) * 100}%` }} /></div><span className="text-[12px] font-medium tabular text-ink-2">{Math.round(((wiz + 1) / STEPS.length) * 100)}%</span></div>
            </div>
            <div className="min-h-[140px] bg-surface px-5 py-5">
              {wiz === 0 && <Field label="Name" required htmlFor="wn" error={wizErr ? 'Enter a name to continue' : undefined} className="max-w-md"><TextInput id="wn" value={wizName} onChange={(e) => { setWizName(e.target.value); setWizErr(false); }} invalid={wizErr} placeholder="e.g. Q1 onboarding" /></Field>}
              {wiz === 1 && <RadioGroup name="aud" value="org" onChange={() => {}} options={[{ value: 'org', label: 'Everyone in the organization' }, { value: 'teams', label: 'Selected teams' }, { value: 'invite', label: 'Invite only' }]} />}
              {wiz === 2 && <div className="flex flex-col gap-3"><Toggle checked onChange={() => {}} label="Send reminders" /><Toggle checked={false} onChange={() => {}} label="Require approval" /></div>}
              {wiz === 3 && <Alert tone="info" title="Ready to finish">“{wizName || 'Untitled'}” will be created with the settings you chose.</Alert>}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-line bg-surface-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <Button variant="ghost" onClick={() => { setWiz(0); setWizName(''); push({ tone: 'info', title: 'Wizard cancelled' }); }}>Cancel</Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button variant="outline" leftIcon="arrow-left" disabled={wiz === 0} onClick={() => setWiz(wiz - 1)}>Back</Button>
                <Button variant="outline" onClick={() => push({ tone: 'success', title: 'Draft saved' })}>Save draft</Button>
                <Button rightIcon={wiz === STEPS.length - 1 ? 'check' : 'arrow-right'} onClick={wizNext}>{wiz === STEPS.length - 1 ? 'Finish' : 'Continue'}</Button>
              </div>
            </div>
          </div>
        </Card>

        <Card title="Tooltips" description="Dark ink surface, 12px text, 150ms delay · show on hover and keyboard focus · never hold essential information">
          <div className="flex flex-wrap items-center gap-6 py-6 justify-center">
            <Tooltip label="Tooltip on top" side="top"><Button variant="outline">Top</Button></Tooltip>
            <Tooltip label="Tooltip on bottom" side="bottom"><Button variant="outline">Bottom</Button></Tooltip>
            <Tooltip label="Start side (left in LTR)" side="start"><Button variant="outline">Start</Button></Tooltip>
            <Tooltip label="End side (right in LTR)" side="end"><Button variant="outline">End</Button></Tooltip>
            <Tooltip label="Passing score is 70%"><span tabIndex={0} className={cx('inline-flex items-center gap-1 rounded text-[14px] text-ink-2 cursor-help', focusRing)}>Passing score <Icon name="info" size={15} className="text-ink-3" /></span></Tooltip>
          </div>
        </Card>
      </main>

      {/* Dialogs */}
      <Modal open={dlg === 'delete'} onClose={close} size="sm" icon="trash" tone="error" title="Delete organization?"
        description={<>This permanently removes <b className="text-ink">Northwind Certification Co.</b>, its 240 members and all content. This cannot be undone.</>}
        footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button variant="destructive" loading={busy} disabled={typed !== 'DELETE'} onClick={() => run('Organization deleted (demo)')}>Delete organization</Button></>}>
        <Field label='Type "DELETE" to confirm' htmlFor="del"><TextInput id="del" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" autoComplete="off" /></Field>
      </Modal>
      <Modal open={dlg === 'confirm'} onClose={close} size="sm" icon="check-circle" title="Publish changes?" description="Your changes will become visible to all members immediately."
        footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button loading={busy} onClick={() => run('Changes published')}>Publish</Button></>} />
      <Modal open={dlg === 'form'} onClose={close} title="Invite member" description="They’ll receive an email invitation valid for 7 days."
        footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button loading={busy} leftIcon="message" onClick={() => { setInv({ ...inv, touched: true }); if (!invErr.email && !invErr.role) run(`Invitation sent to ${inv.email}`); }}>Send invite</Button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Email address" htmlFor="ie" required error={inv.touched ? invErr.email : undefined}><TextInput id="ie" type="email" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} invalid={inv.touched && !!invErr.email} placeholder="name@company.com" /></Field>
          <Field label="Role" htmlFor="ir" required error={inv.touched ? invErr.role : undefined}><Select id="ir" value={inv.role} onChange={(v) => setInv({ ...inv, role: v })} invalid={inv.touched && !!invErr.role} options={[{ value: 'admin', label: 'Administrator' }, { value: 'editor', label: 'Editor' }, { value: 'viewer', label: 'Viewer' }]} placeholder="Choose a role" /></Field>
          <Field label="Personal message" htmlFor="im" optional><Textarea id="im" value={inv.msg} maxLength={200} onChange={(e) => setInv({ ...inv, msg: e.target.value })} placeholder="Add a note…" /></Field>
        </div>
      </Modal>

      {/* Drawers */}
      <Drawer open={drawer === 'filters'} onClose={() => setDrawer(null)} title="Filters" description="Refine the list"
        footer={<><Button variant="outline" onClick={() => { setFStatus([]); setFSort('recent'); }}>Reset</Button><Button onClick={() => { setDrawer(null); push({ tone: 'info', title: 'Filters applied', body: `${fStatus.length} status filter(s)` }); }}>Apply filters</Button></>}>
        <div className="flex flex-col gap-5">
          <Field label="Status"><MultiSelect value={fStatus} onChange={setFStatus} options={[{ value: 'active', label: 'Active' }, { value: 'pending', label: 'Pending' }, { value: 'draft', label: 'Draft' }, { value: 'archived', label: 'Archived' }]} /></Field>
          <Field label="Sort by"><RadioGroup name="fs" value={fSort} onChange={setFSort} options={[{ value: 'recent', label: 'Recently updated' }, { value: 'name', label: 'Name' }, { value: 'popular', label: 'Most popular' }]} /></Field>
          <div className="flex flex-col gap-3"><p className="text-[13px] font-medium">Options</p><Checkbox checked onChange={() => {}} label="Include archived" /><Checkbox checked={false} onChange={() => {}} label="Only items I own" /></div>
        </div>
      </Drawer>
      <Drawer open={drawer === 'details'} onClose={() => setDrawer(null)} title="Amara Okafor" description="Academy Admin · Northwind Certification Co."
        footer={<><Button variant="outline" onClick={() => setDrawer(null)}>Close</Button><Button leftIcon="edit">Edit member</Button></>}>
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge tone="success" dot>Active</Badge><Badge tone="brand">2FA enabled</Badge></div>
          <dl className="grid grid-cols-2 gap-4 text-[13px]">{[['Email', 'amara.okafor@northwind.example'], ['Joined', '14 Mar 2025'], ['Last active', '2 hours ago'], ['Language', 'English']].map(([k, v]) => <div key={k}><dt className="text-ink-3">{k}</dt><dd className="mt-0.5 break-words font-medium">{v}</dd></div>)}</dl>
          <div><p className="mb-2 text-[13px] font-semibold">Recent activity</p><ul className="space-y-3 border-s-2 border-line ps-4">{['Updated organization settings', 'Invited 3 members', 'Signed in from Dhaka, BD'].map((a, i) => <li key={a} className="relative text-[13px]"><span className="absolute -start-[21px] top-1.5 h-2 w-2 rounded-full bg-brand" /><p className="text-ink">{a}</p><p className="text-[12px] text-ink-3">{['Today, 09:14', 'Yesterday', '15 Dec 2026'][i]}</p></li>)}</ul></div>
        </div>
      </Drawer>
      <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
    </div>
  );
};
