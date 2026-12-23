/* Page 8 · Shared Page Templates — structural layouts reused by every portal (no business content) */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, Card, Checkbox, Field, IconButton, Menu, PageHeader, Pagination, SearchField, Select, Skeleton, Stepper, Tabs, TextInput, Textarea, Toggle, ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import { AppShell, useShellState } from '@/layouts/AppShell';

type TKey = 'dashboard' | 'listing' | 'detail' | 'form' | 'wizard' | 'settings';
const TEMPLATES: { key: TKey; label: string; icon: IconName; crumb: string; note: string }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', crumb: 'Dashboard', note: 'Header · KPI row (4) · primary chart 2/3 + aside 1/3 · activity list' },
  { key: 'listing', label: 'Listing', icon: 'list', crumb: 'Records', note: 'Header + primary action · toolbar (search, filters, view) · table · pagination' },
  { key: 'detail', label: 'Detail', icon: 'file', crumb: 'Record detail', note: 'Header with status & actions · tabs · main column + metadata aside' },
  { key: 'form', label: 'Form', icon: 'edit', crumb: 'Edit record', note: 'Sectioned form: label column + fields · sticky save bar' },
  { key: 'wizard', label: 'Multi-step wizard', icon: 'layers', crumb: 'New record', note: 'Stepper · single focused step · footer: Cancel / Back / Save draft / Continue' },
  { key: 'settings', label: 'Settings', icon: 'settings', crumb: 'Settings', note: 'Settings sub-navigation + grouped panels with toggles' },
];

const Slot = ({ label, className, icon = 'layout' }: { label: string; className?: string; icon?: IconName }) => (
  <div className={cx('flex items-center justify-center rounded-control border-2 border-dashed border-line-strong/70 bg-surface-2/60 text-[12px] font-medium text-ink-3', className)}><Icon name={icon} size={14} className="me-1.5" />{label}</div>
);
const Lines = ({ n = 3 }: { n?: number }) => <div className="space-y-2">{Array.from({ length: n }).map((_, i) => <Skeleton key={i} className={cx('h-3', ['w-full', 'w-5/6', 'w-2/3', 'w-3/4'][i % 4])} />)}</div>;

export const GeneratedComponent = () => {
  const s = useShellState({ portal: 'academy' });
  const { toasts, push, dismiss } = useToasts();
  const [tpl, setTpl] = useState<TKey>('dashboard');
  const cur = TEMPLATES.find((t) => t.key === tpl)!;
  const crumbs = [{ label: 'Home' }, ...(tpl === 'detail' || tpl === 'form' ? [{ label: 'Records' }] : []), { label: cur.crumb }];
  return (
    <AppShell s={s} crumbs={crumbs}>
      <div className="mb-5 flex flex-col gap-2 rounded-card border border-brand-100 bg-brand-50/70 p-3 md:flex-row md:items-center">
        <span className="flex shrink-0 items-center gap-2 px-1 text-[12px] font-semibold uppercase tracking-wider text-brand-dark"><Icon name="layout" size={15} />Template</span>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Page template">
          {TEMPLATES.map((t) => (
            <button key={t.key} role="tab" aria-selected={tpl === t.key} onClick={() => setTpl(t.key)} className={cx('inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-[13px] font-medium cursor-pointer', focusRing, tpl === t.key ? 'bg-surface text-brand-dark shadow-card' : 'text-ink-2 hover:bg-surface/70')}>
              <Icon name={t.icon} size={15} />{t.label}
            </button>
          ))}
        </div>
        <p className="text-[12px] text-ink-3 md:ms-auto md:max-w-xs md:text-end">{cur.note}</p>
      </div>
      {tpl === 'dashboard' && <DashboardT />}
      {tpl === 'listing' && <ListingT onOpen={() => setTpl('detail')} />}
      {tpl === 'detail' && <DetailT onEdit={() => setTpl('form')} />}
      {tpl === 'form' && <FormT onSave={() => push({ tone: 'success', title: 'Saved' })} onCancel={() => setTpl('detail')} />}
      {tpl === 'wizard' && <WizardT onDone={() => { push({ tone: 'success', title: 'Created' }); setTpl('listing'); }} />}
      {tpl === 'settings' && <SettingsT onSave={() => push({ tone: 'success', title: 'Settings saved' })} />}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </AppShell>
  );
};

function DashboardT() {
  const [range, setRange] = useState('30d');
  return (
    <>
      <PageHeader title="Dashboard title" description="Short context line for this dashboard." actions={<><Tabs variant="pill" value={range} onChange={setRange} tabs={[{ value: '7d', label: '7d' }, { value: '30d', label: '30d' }, { value: '90d', label: '90d' }]} /><Button leftIcon="download" variant="outline">Export</Button></>} />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {['Metric A', 'Metric B', 'Metric C', 'Metric D'].map((m) => (
          <div key={m} className="rounded-card border border-line bg-surface p-5 shadow-card"><div className="flex items-center justify-between"><p className="text-[13px] font-medium text-ink-3">{m}</p><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name="chart" size={15} /></span></div><Skeleton className="mt-3 h-7 w-24" /><Skeleton className="mt-2 h-3 w-16" /></div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Primary chart" className="xl:col-span-2" actions={<IconButton icon="more" label="Chart options" size="sm" />}><Slot label={`Chart area · ${range}`} icon="chart" className="h-64" /></Card>
        <Card title="Aside list" bodyClass="p-0"><ul className="divide-y divide-line">{[1, 2, 3, 4, 5].map((i) => <li key={i} className="flex items-center gap-3 px-5 py-3"><Skeleton className="h-8 w-8 rounded-full" /><div className="flex-1"><Lines n={2} /></div></li>)}</ul></Card>
      </div>
      <Card title="Recent activity" className="mt-4"><Lines n={4} /></Card>
    </>
  );
}

function ListingT({ onOpen }: { onOpen: () => void }) {
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [f, setF] = useState<string | null>('all');
  return (
    <>
      <PageHeader title="Listing title" meta={<Badge tone="neutral">48 items</Badge>} description="Describe what this collection contains." actions={<><Button variant="outline" leftIcon="upload">Import</Button><Button leftIcon="plus">Create</Button></>} />
      <Card className="mt-6" bodyClass="p-0">
        <div className="flex flex-col gap-2 border-b border-line px-4 py-3 md:flex-row md:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search…" className="md:w-72" />
          <div className="md:w-44"><Select value={f} onChange={setF} options={[{ value: 'all', label: 'All statuses' }, { value: 'a', label: 'Status A' }, { value: 'b', label: 'Status B' }]} /></div>
          <Button variant="ghost" leftIcon="filter">More filters</Button>
          <div className="flex gap-1 md:ms-auto"><IconButton icon="list" label="Table view" variant="outline" /><IconButton icon="grid" label="Grid view" /></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead className="border-b border-line bg-surface-2"><tr>{['', 'Column 1', 'Column 2', 'Status', 'Column 4', ''].map((h, i) => <th key={i} className="px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">{i === 0 ? <Checkbox checked={false} onChange={() => {}} /> : h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {[1, 2, 3, 4, 5, 6].map((r) => (
                <tr key={r} onClick={onOpen} className="cursor-pointer hover:bg-surface-2">
                  <td className="w-10 px-4 py-3" onClick={(e) => e.stopPropagation()}><Checkbox checked={false} onChange={() => {}} /></td>
                  <td className="px-4 py-3"><p className="text-[14px] font-medium text-ink">Row item {(page - 1) * 6 + r}</p><p className="text-[12px] text-ink-3">Secondary line</p></td>
                  <td className="px-4 py-3"><Skeleton className="h-3 w-28" /></td>
                  <td className="px-4 py-3"><Badge tone={(['success', 'warning', 'info', 'neutral'] as const)[r % 4]} dot>{['Active', 'Pending', 'Draft', 'Archived'][r % 4]}</Badge></td>
                  <td className="px-4 py-3"><Skeleton className="h-3 w-16" /></td>
                  <td className="w-12 px-2" onClick={(e) => e.stopPropagation()}><Menu items={[{ label: 'Open', icon: 'eye', onSelect: onOpen }, { label: 'Edit', icon: 'edit' }, { divider: true, label: '' }, { label: 'Delete', icon: 'trash', danger: true }]} trigger={({ toggle }) => <IconButton icon="more-v" label="Row actions" size="sm" onClick={toggle} tooltip={false} />} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line"><Pagination page={page} pageCount={8} onPage={setPage} total={48} pageSize={6} /></div>
      </Card>
    </>
  );
}

function DetailT({ onEdit }: { onEdit: () => void }) {
  const [tab, setTab] = useState('overview');
  return (
    <>
      <PageHeader title="Record name" meta={<Badge tone="success" dot>Active</Badge>} description="ID-000123 · Created 12 Dec 2026 · Owner name"
        actions={<><Button variant="outline" leftIcon="copy">Duplicate</Button><Button leftIcon="edit" onClick={onEdit}>Edit</Button><Menu items={[{ label: 'Archive', icon: 'inbox' }, { label: 'Delete', icon: 'trash', danger: true }]} trigger={({ toggle }) => <IconButton icon="more" label="More actions" variant="outline" onClick={toggle} />} /></>} />
      <div className="mt-5"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview' }, { value: 'related', label: 'Related', count: 6 }, { value: 'history', label: 'History' }]} /></div>
      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card title={tab === 'overview' ? 'Section A' : tab === 'related' ? 'Related items' : 'Change history'}><Lines n={4} /></Card>
          <Card title="Section B"><div className="grid gap-4 sm:grid-cols-2">{[1, 2, 3, 4].map((i) => <div key={i}><p className="text-[12px] text-ink-3">Field label {i}</p><Skeleton className="mt-1.5 h-4 w-32" /></div>)}</div></Card>
        </div>
        <aside className="space-y-4">
          <Card title="Metadata"><dl className="space-y-3 text-[13px]">{['Status', 'Owner', 'Updated', 'Visibility'].map((k) => <div key={k} className="flex justify-between gap-3"><dt className="text-ink-3">{k}</dt><dd><Skeleton className="h-3 w-20" /></dd></div>)}</dl></Card>
          <Card title="Related people" bodyClass="p-4"><div className="flex -space-x-2 rtl:space-x-reverse">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-8 w-8 rounded-full ring-2 ring-surface" />)}</div></Card>
        </aside>
      </div>
    </>
  );
}

function Section({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return <div className="grid gap-4 border-b border-line py-6 last:border-0 md:grid-cols-[260px_1fr] md:gap-8"><div><h3 className="text-h3 font-semibold">{title}</h3><p className="mt-1 text-[13px] text-ink-3">{body}</p></div><div className="grid gap-4 sm:grid-cols-2">{children}</div></div>;
}

function FormT({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
  const [name, setName] = useState(''); const [err, setErr] = useState(false); const [desc, setDesc] = useState(''); const [vis, setVis] = useState(true);
  return (
    <>
      <PageHeader title="Edit record" description="Changes are saved when you select Save." />
      <div className="mt-4 rounded-card border border-line bg-surface px-6 shadow-card">
        <Section title="General" body="Basic identifying information.">
          <Field label="Name" required htmlFor="fn" error={err ? 'Name is required' : undefined} className="sm:col-span-2"><TextInput id="fn" value={name} onChange={(e) => { setName(e.target.value); setErr(false); }} invalid={err} placeholder="Record name" /></Field>
          <Field label="Description" optional htmlFor="fd" className="sm:col-span-2"><Textarea id="fd" value={desc} maxLength={300} onChange={(e) => setDesc(e.target.value)} /></Field>
        </Section>
        <Section title="Classification" body="How this record is grouped.">
          <Field label="Category"><Select value={null} onChange={() => {}} options={[{ value: 'a', label: 'Category A' }, { value: 'b', label: 'Category B' }]} /></Field>
          <Field label="Reference code" hint="Auto-generated if empty"><TextInput placeholder="REF-0000" /></Field>
        </Section>
        <Section title="Visibility" body="Control who can see this record.">
          <div className="sm:col-span-2"><Toggle checked={vis} onChange={setVis} label="Visible to all members" description="Turn off to restrict to administrators" /></div>
        </Section>
      </div>
      <div className="sticky bottom-0 -mx-4 mt-4 flex items-center justify-end gap-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
        <span className="me-auto text-[12px] text-ink-3">{name ? 'Unsaved changes' : 'No changes yet'}</span>
        <Button variant="outline" onClick={onCancel}>Cancel</Button><Button leftIcon="check" onClick={() => (name.trim() ? onSave() : setErr(true))}>Save</Button>
      </div>
    </>
  );
}

function WizardT({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const steps = [{ label: 'Step one' }, { label: 'Step two' }, { label: 'Step three' }, { label: 'Review' }];
  return (
    <>
      <PageHeader title="Create new record" description="Complete each step. Progress is saved as a draft." />
      <div className="mx-auto mt-6 max-w-3xl">
        <div className="rounded-card border border-line bg-surface p-5 shadow-card"><Stepper steps={steps} current={step} onStep={setStep} /></div>
        <Card className="mt-4" title={steps[step].label} description={`Step ${step + 1} of ${steps.length}`}
          footer={<div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center"><Button variant="ghost" className="sm:me-auto">Cancel</Button><Button variant="outline" leftIcon="arrow-left" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button><Button variant="outline">Save draft</Button><Button rightIcon={step === 3 ? 'check' : 'arrow-right'} onClick={() => (step === 3 ? onDone() : setStep(step + 1))}>{step === 3 ? 'Create' : 'Continue'}</Button></div>}>
          <div className="grid gap-4 sm:grid-cols-2">{[1, 2, 3, 4].map((i) => <Field key={i} label={`Field ${i}`}><Slot label="Input" className="h-9" icon="type" /></Field>)}</div>
        </Card>
      </div>
    </>
  );
}

function SettingsT({ onSave }: { onSave: () => void }) {
  const [sec, setSec] = useState('general');
  const [t1, setT1] = useState(true); const [t2, setT2] = useState(false); const [t3, setT3] = useState(true);
  const nav: [string, string, IconName][] = [['general', 'General', 'settings'], ['members', 'Members', 'users'], ['notifications', 'Notifications', 'bell'], ['security', 'Security', 'shield'], ['branding', 'Branding', 'palette'], ['billing', 'Billing', 'wallet']];
  return (
    <>
      <PageHeader title="Settings" description="Manage preferences for this organization." />
      <div className="mt-6 grid gap-6 md:grid-cols-[220px_1fr]">
        <nav aria-label="Settings sections"><ul className="flex gap-1 overflow-x-auto md:flex-col">{nav.map(([k, l, ic]) => <li key={k}><button onClick={() => setSec(k)} aria-current={sec === k ? 'page' : undefined} className={cx('flex w-full items-center gap-2.5 whitespace-nowrap rounded-control px-3 py-2 text-[14px] font-medium cursor-pointer', focusRing, sec === k ? 'bg-surface text-brand-dark shadow-card border border-line' : 'text-ink-2 hover:bg-surface/70')}><Icon name={ic} size={16} />{l}</button></li>)}</ul></nav>
        <div className="space-y-4">
          <Card title={nav.find((n) => n[0] === sec)![1]} description="Group description goes here." footer={<><Button variant="outline">Discard</Button><Button onClick={onSave}>Save changes</Button></>}>
            <div className="divide-y divide-line">
              {[[t1, setT1, 'Setting one'], [t2, setT2, 'Setting two'], [t3, setT3, 'Setting three']].map(([v, set, l]) => (
                <div key={l as string} className="flex items-center justify-between gap-6 py-3.5 first:pt-0 last:pb-0"><div><p className="text-[14px] font-medium">{l as string}</p><p className="text-[13px] text-ink-3">Explain what this setting changes.</p></div><Toggle checked={v as boolean} onChange={set as (b: boolean) => void} /></div>
              ))}
            </div>
          </Card>
          <Card title="Danger zone" className="border-error/30"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-[14px] font-medium">Irreversible action</p><p className="text-[13px] text-ink-3">Explain consequences clearly before confirming.</p></div><Button variant="destructive" leftIcon="trash">Delete</Button></div></Card>
        </div>
      </div>
    </>
  );
}
