/* Page 5 · Buttons & Form Components — variants, sizes, states, and a validating form */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Card, Checkbox, DatePicker, Field, FileUpload, IconButton, MultiSelect, RadioGroup, SearchField, Select, Tabs, TextInput, Textarea, Toggle, ToastViewport, cx, useToasts, type ButtonVariant } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'outline', 'ghost', 'destructive', 'link'];
const COUNTRIES = [{ value: 'bd', label: 'Bangladesh' }, { value: 'ae', label: 'United Arab Emirates' }, { value: 'fr', label: 'France' }, { value: 'es', label: 'Spain' }, { value: 'us', label: 'United States' }, { value: 'gb', label: 'United Kingdom' }];
const INDUSTRIES = [{ value: 'it', label: 'Information technology' }, { value: 'health', label: 'Healthcare' }, { value: 'finance', label: 'Finance & banking' }, { value: 'eng', label: 'Engineering' }, { value: 'edu', label: 'Education' }, { value: 'legal', label: 'Legal & compliance' }, { value: 'hosp', label: 'Hospitality' }];

type Form = { name: string; email: string; country: string | null; industries: string[]; bio: string; date: Date | null; level: string; terms: boolean; notify: boolean };
const empty: Form = { name: '', email: '', country: null, industries: [], bio: '', date: null, level: 'associate', terms: false, notify: true };

export const GeneratedComponent = () => {
  const { toasts, push, dismiss } = useToasts();
  const [size, setSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [loadingBtn, setLoadingBtn] = useState(false);
  const [f, setF] = useState<Form>(empty);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [q, setQ] = useState('');
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const errors: Partial<Record<keyof Form, string>> = {};
  if (!f.name.trim()) errors.name = 'Enter your full name';
  else if (f.name.trim().length < 3) errors.name = 'Name must be at least 3 characters';
  if (!f.email) errors.email = 'Enter an email address';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) errors.email = 'Enter a valid email, e.g. name@company.com';
  if (!f.country) errors.country = 'Select a country';
  if (f.industries.length === 0) errors.industries = 'Choose at least one industry';
  if (!f.date) errors.date = 'Choose a preferred exam date';
  if (!f.terms) errors.terms = 'You must accept the candidate terms';
  const err = (k: keyof Form) => (touched ? errors[k] : undefined);
  const nErr = Object.keys(errors).length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true);
    if (nErr) { push({ tone: 'error', title: `Fix ${nErr} field${nErr > 1 ? 's' : ''} to continue` }); return; }
    setSubmitting(true);
    setTimeout(() => { setSubmitting(false); push({ tone: 'success', title: 'Profile saved', body: `${f.name} · ${COUNTRIES.find((c) => c.value === f.country)?.label}` }); }, 1100);
  };

  return (
    <div className="min-h-screen w-full bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-4"><BrandMark onDark={false} /><span className="hidden h-8 w-px bg-line md:block" /><div className="min-w-0"><p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">Milestone 1 · Page 5</p><h1 className="text-h1 font-semibold tracking-tight">Buttons & Form Components</h1></div></div>
          <Badge tone="brand" dot>Teal & Emerald · Light</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] space-y-8 px-6 py-8 lg:px-8">
        {/* Buttons */}
        <Card title="Buttons" description="Radius 8px · heights 32 / 36 / 44px · one primary action per view" actions={<Tabs variant="pill" value={size} onChange={(v) => setSize(v as 'sm')} tabs={[{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }]} />}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead><tr className="text-start text-[12px] font-semibold text-ink-3">{['Variant', 'Default', 'With icon', 'Loading', 'Disabled', 'Use'].map((h) => <th key={h} className="pb-3 pe-4 text-start font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {VARIANTS.map((v) => (
                  <tr key={v}>
                    <td className="py-3 pe-4 font-mono text-[12px] text-brand-dark">{v}</td>
                    <td className="py-3 pe-4"><Button size={size} variant={v} onClick={() => push({ tone: 'info', title: `${v} button clicked` })}>{v === 'destructive' ? 'Delete' : v === 'link' ? 'View details' : 'Continue'}</Button></td>
                    <td className="py-3 pe-4"><Button size={size} variant={v} leftIcon={v === 'destructive' ? 'trash' : 'plus'}>{v === 'destructive' ? 'Remove' : 'Add item'}</Button></td>
                    <td className="py-3 pe-4"><Button size={size} variant={v} loading>Saving</Button></td>
                    <td className="py-3 pe-4"><Button size={size} variant={v} disabled>Disabled</Button></td>
                    <td className="py-3 text-[12px] text-ink-3">{{ primary: 'Main action', secondary: 'Supporting action', outline: 'Neutral / cancel', ghost: 'Toolbar, low emphasis', destructive: 'Irreversible actions', link: 'Inline navigation' }[v]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 grid gap-6 border-t border-line pt-5 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[13px] font-semibold">Icon buttons <span className="font-normal text-ink-3">· always have an accessible label + tooltip</span></p>
              <div className="flex flex-wrap items-center gap-2">
                <IconButton icon="edit" label="Edit" /><IconButton icon="copy" label="Duplicate" /><IconButton icon="download" label="Download" variant="outline" /><IconButton icon="more" label="More actions" variant="outline" />
                <IconButton icon="plus" label="Add" variant="primary" /><IconButton icon="bell" label="Notifications" badge={3} /><IconButton icon="trash" label="Delete (disabled)" disabled /><IconButton icon="settings" label="Settings" size="sm" />
              </div>
            </div>
            <div>
              <p className="mb-2 text-[13px] font-semibold">Button group & async action</p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-control border border-line bg-surface shadow-card" role="group" aria-label="View">
                  {(['list', 'grid', 'layout'] as const).map((ic, i) => <button key={ic} aria-label={`${ic} view`} className={cx('flex h-9 w-10 items-center justify-center text-ink-2 hover:bg-surface-2 cursor-pointer', i > 0 && 'border-s border-line', i === 0 && 'bg-brand-50 text-brand-dark')}><Icon name={ic} size={16} /></button>)}
                </div>
                <Button loading={loadingBtn} leftIcon="upload" onClick={() => { setLoadingBtn(true); setTimeout(() => { setLoadingBtn(false); push({ tone: 'success', title: 'Upload complete' }); }, 1400); }}>{loadingBtn ? 'Publishing…' : 'Publish'}</Button>
                <Button variant="outline" className="w-full sm:w-auto" rightIcon="arrow-right">Full width on mobile</Button>
              </div>
            </div>
          </div>
        </Card>

        {/* Form */}
        <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
          <form onSubmit={submit} noValidate>
            <Card title="Form controls with validation" description="Submit with empty fields to see inline errors; valid fields show a success check."
              footer={<><Button type="button" variant="outline" onClick={() => { setF(empty); setTouched(false); }}>Reset</Button><Button type="submit" loading={submitting} leftIcon="check">Save profile</Button></>}>
              {touched && nErr > 0 && <div className="mb-5"><Alert tone="error" title={`${nErr} field${nErr > 1 ? 's need' : ' needs'} attention`}>Review the highlighted fields below.</Alert></div>}
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="Full name" htmlFor="name" required error={err('name')} hint="As it should appear on certificates">
                  <TextInput id="name" leftIcon="user" placeholder="e.g. Amara Okafor" value={f.name} onChange={(e) => set('name', e.target.value)} invalid={!!err('name')} valid={touched && !errors.name} />
                </Field>
                <Field label="Work email" htmlFor="email" required error={err('email')}>
                  <TextInput id="email" type="email" placeholder="name@company.com" value={f.email} onChange={(e) => set('email', e.target.value)} invalid={!!err('email')} valid={touched && !errors.email} />
                </Field>
                <Field label="Country" htmlFor="country" required error={err('country')}>
                  <Select id="country" options={COUNTRIES} value={f.country} onChange={(v) => set('country', v)} invalid={!!err('country')} placeholder="Select country" />
                </Field>
                <Field label="Industries" htmlFor="ind" required error={err('industries')} hint="Up to 3">
                  <MultiSelect id="ind" options={INDUSTRIES} value={f.industries} onChange={(v) => set('industries', v)} invalid={!!err('industries')} max={3} placeholder="Choose industries" />
                </Field>
                <Field label="Preferred exam date" htmlFor="date" required error={err('date')}>
                  <DatePicker id="date" value={f.date} onChange={(d) => set('date', d)} invalid={!!err('date')} minDate={new Date(2026, 11, 18)} />
                </Field>
                <Field label="Disabled input" htmlFor="ro" hint="Managed by your organization">
                  <TextInput id="ro" value="Northwind Certification Co." disabled leftIcon="lock" />
                </Field>
                <Field label="Professional summary" htmlFor="bio" optional className="md:col-span-2">
                  <Textarea id="bio" placeholder="Briefly describe your experience…" maxLength={280} value={f.bio} onChange={(e) => set('bio', e.target.value)} />
                </Field>
                <Field label="Target level" className="md:col-span-2">
                  <RadioGroup name="level" inline value={f.level} onChange={(v) => set('level', v)} options={[{ value: 'foundation', label: 'Foundation', hint: 'Entry level' }, { value: 'associate', label: 'Associate', hint: '1–3 years' }, { value: 'professional', label: 'Professional', hint: '3+ years' }, { value: 'expert', label: 'Expert', hint: 'Invite only', disabled: true }]} />
                </Field>
                <div className="flex flex-col gap-3 md:col-span-2">
                  <Toggle checked={f.notify} onChange={(v) => set('notify', v)} label="Email me exam reminders" description="Sent 7 days and 1 day before your exam" />
                  <Toggle checked={false} onChange={() => {}} disabled label="SMS reminders" description="Not available in your region" />
                  <div>
                    <Checkbox checked={f.terms} onChange={(v) => set('terms', v)} invalid={!!err('terms')} label={<>I accept the <a href="#" onClick={(e) => e.preventDefault()} className="font-medium text-brand-dark underline-offset-2 hover:underline">candidate terms</a></>} />
                    {err('terms') && <p className="ms-6 mt-1 text-[12px] text-error-700" role="alert">{err('terms')}</p>}
                  </div>
                </div>
              </div>
            </Card>
          </form>

          <div className="space-y-6">
            <Card title="Search field">
              <SearchField value={q} onChange={setQ} placeholder="Search candidates, exams…" shortcut="/" />
              <p className="mt-2 text-[12px] text-ink-3">{q ? <>Searching for “<b className="text-ink">{q}</b>” · clear with ×</> : 'Type to see the clear button replace the shortcut hint.'}</p>
            </Card>
            <Card title="File upload" description="Drag & drop, progress, size validation">
              <FileUpload maxMb={10} />
            </Card>
            <Card title="Checkbox states">
              <div className="flex flex-col gap-3">
                <Checkbox checked onChange={() => {}} label="Checked" />
                <Checkbox checked={false} onChange={() => {}} label="Unchecked" />
                <Checkbox checked={false} indeterminate onChange={() => {}} label="Indeterminate" description="Some items selected" />
                <Checkbox checked onChange={() => {}} disabled label="Disabled" />
              </div>
            </Card>
          </div>
        </div>

        {/* State matrix */}
        <Card title="Input state matrix" description="Every input shares the same five states">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[['Default', {}], ['Focus', { className: 'rounded-control ring-2 ring-brand-accent/25 [&_input]:border-brand' }], ['Valid', { valid: true }], ['Invalid', { invalid: true }], ['Disabled', { disabled: true }]].map(([l, p]) => (
              <Field key={l as string} label={l as string} error={l === 'Invalid' ? 'This field is required' : undefined} hint={l === 'Valid' ? 'Looks good' : l === 'Focus' ? '2px accent ring' : undefined}>
                <TextInput placeholder="Placeholder" defaultValue={l === 'Valid' ? 'amara@northwind.io' : ''} {...(p as object)} />
              </Field>
            ))}
          </div>
        </Card>
      </main>
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
};
