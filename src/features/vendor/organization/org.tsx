/* VCS · M7 · Organization profile (screens 3–6): overview, sectioned edit with public preview, verification status, profile completion. */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, Field, FileUpload, Modal, MultiSelect, Select, Skeleton, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { DL, TabStrip } from '@/features/admin/core/kit';
import { Timeline, type TimelineItem } from '@/features/admin/operations/kit';
import { AppCtx, AcademyHeader, type Ctx } from '@/features/marketplace/market/components';
import { ACADEMIES, type Academy } from '@/data/domain/marketplace';
import { TAX, VERIFICATIONS, taxChildren, taxDomainsUnder, taxName, type OrgProfile, type VStatus } from '@/data/domain/vendorIdentity';
import { Guarded, OrgMark, PageHead, Panel, PROTO, SuspendedNote, VBadge, V_ICON, VLoadError, fmtD, fmtDT, useLoading, useOrg } from '@/features/vendor/organization/kit';

/* ---------------- completion model (screen 6) ---------------- */
type Sec = 'basic' | 'industry' | 'business' | 'contact' | 'public';
export const SECTIONS: { id: Sec; label: string; icon: IconName; fields: [keyof OrgProfile, string][] }[] = [
  { id: 'basic', label: 'Basic information', icon: 'building', fields: [['name', 'Organization name'], ['legal', 'Legal name'], ['type', 'Organization type'], ['website', 'Website'], ['desc', 'Description']] },
  { id: 'industry', label: 'Industry & categories', icon: 'layers', fields: [['industry', 'Primary industry'], ['category', 'Category'], ['subcategory', 'Subcategory'], ['domains', 'Certification domains']] },
  { id: 'business', label: 'Business details', icon: 'briefcase', fields: [['regNo', 'Registration number'], ['country', 'Country'], ['city', 'City'], ['postal', 'Postal code'], ['address', 'Address']] },
  { id: 'contact', label: 'Contact information', icon: 'mail', fields: [['contactName', 'Primary contact'], ['contactEmail', 'Contact email'], ['contactPhone', 'Phone'], ['supportEmail', 'Support email']] },
  { id: 'public', label: 'Public Academy profile', icon: 'store', fields: [['publicDesc', 'Public description'], ['specializations', 'Specializations'], ['experience', 'Experience'], ['coverage', 'Service coverage']] },
];
const filled = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && String(v).trim() !== '');
export function completionOf(o: OrgProfile) {
  const per = SECTIONS.map((s) => { const missing = s.fields.filter(([k]) => !filled(o[k])).map(([, l]) => l); return { ...s, missing, done: s.fields.length - missing.length, total: s.fields.length }; });
  const total = per.reduce((a, s) => a + s.total, 0), done = per.reduce((a, s) => a + s.done, 0);
  return { per, pct: Math.round((done / total) * 100), missing: per.flatMap((s) => s.missing.map((m) => ({ sec: s.id, label: m }))) };
}

/* ---------------- shared bits ---------------- */
function OrgTabs() {
  const { route, go } = useOrg();
  const v = (route.view ?? 'overview') as string;
  return <div className="mb-5"><TabStrip label="Organization profile sections" value={v === 'edit' || v === 'preview' ? 'overview' : v}
    onChange={(x) => go({ page: 'org', view: x === 'overview' ? undefined : x })}
    tabs={[{ value: 'overview', label: 'Profile', icon: 'building' }, { value: 'verification', label: 'Verification', icon: 'badge-check' }, { value: 'completion', label: 'Profile completion', icon: 'check-circle' }]} /></div>;
}
const tags = (xs: string[]) => (xs.length ? <span className="flex flex-wrap gap-1.5">{xs.map((x) => <Badge key={x} tone="neutral">{x}</Badge>)}</span> : null);
const inactiveTax = (id: string | null) => !!id && TAX.find((t) => t.id === id)?.status === 'Inactive';

/* ---------------- screen 3 · overview ---------------- */
export function OrgOverview() {
  const { org, go, can, dataMode, myRole } = useOrg();
  const loading = useLoading(`org-${org.id}`);
  const comp = completionOf(org);
  if (!can('org.view')) return null;
  if (dataMode === 'error') return <><PageHead title="Organization profile" /><VLoadError what="the organization profile" onRetry={() => go({ page: 'org' })} /></>;
  return (
    <>
      <PageHead title="Organization profile" description="How your organization is identified on VCS. Verified details are reviewed by VCS; your public profile is what candidates see in the marketplace."
        actions={<><Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'org', view: 'preview' })}>Public preview</Button><Guarded perm="org.edit" leftIcon="edit" onClick={() => go({ page: 'org', view: 'edit' })}>Edit profile</Guarded></>} />
      <OrgTabs />
      <SuspendedNote />
      {!can('org.edit') && <div className="mb-4"><Alert tone="info" title="View only">Your role ({myRole?.name}) can view the organization profile but not edit it.</Alert></div>}
      <section className="mb-5 overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className={cx('h-20', org.banner)} aria-hidden="true" />
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end">
          <div className="-mt-9 w-fit rounded-card bg-surface p-1.5 shadow-pop"><OrgMark o={org} size={64} /></div>
          <div className="min-w-0 flex-1">
            <h2 className="flex flex-wrap items-center gap-2 text-h2 font-semibold">{org.name}<VBadge s={org.vstatus} /></h2>
            <p className="text-[13px] text-ink-3">{org.legal} · <span className="font-mono">{org.id}</span> · Registered {fmtD(org.registered)}</p>
          </div>
          <div className="w-full sm:w-56"><div className="flex justify-between text-[13px]"><span className="text-ink-2">Profile completion</span><b>{comp.pct}%</b></div><div className="mt-1.5 h-2 rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${comp.pct}%` }} /></div></div>
        </div>
      </section>
      {loading ? <div className="grid gap-5 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-card" />)}</div> : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title="Basic information"><DL rows={[['Organization name', org.name], ['Legal name', org.legal], ['Organization type', org.type], ['Organization ID', <span className="font-mono">{org.id}</span>], ['Website', org.website && <span className="inline-flex items-center gap-1 text-brand-dark"><Icon name="external" size={13} />{org.website.replace('https://', '')}</span>], ['Verification', <VBadge s={org.vstatus} />]]} /><div className="mt-4"><DL cols={1} rows={[['Description', org.desc]]} /></div></Panel>
          <Panel title="Industry & categories" actions={<Badge tone="neutral">VCS taxonomy</Badge>}>
            <DL rows={[['Primary industry', taxName(org.industry)], ['Category', taxName(org.category)], ['Subcategory', org.subcategory ? taxName(org.subcategory) : ''], ['Certification domains', tags(org.domains.map(taxName))]]} />
            <p className="mt-4 text-[12px] text-ink-3">Industries and categories are maintained by VCS Platform Administration. Ask VCS support if yours is missing.</p>
          </Panel>
          <Panel title="Business details"><DL rows={[['Registration number', <span className="font-mono">{org.regNo}</span>], ['Country', org.country], ['State / region', org.state], ['City', org.city], ['Postal code', org.postal], ['Address', org.address]]} /></Panel>
          <Panel title="Primary contact"><DL rows={[['Primary contact', org.contactName], ['Contact email', org.contactEmail], ['Phone', org.contactPhone], ['Support email', org.supportEmail]]} /><p className="mt-4 text-[12px] text-ink-3">Contact details are private. They’re shown publicly only if you choose to in the public profile section.</p></Panel>
        </div>
      )}
    </>
  );
}

/* ---------------- screen 4 · edit ---------------- */
type Errors = Partial<Record<keyof OrgProfile, string>>;
const validate = (d: OrgProfile): Errors => {
  const e: Errors = {};
  if (d.name.trim().length < 3) e.name = 'Enter the organization name (at least 3 characters)';
  if (!d.legal.trim()) e.legal = 'Enter the legal name exactly as registered';
  if (d.website && !/^https?:\/\/[^\s.]+\.[^\s]+$/.test(d.website)) e.website = 'Enter a full web address starting with https://';
  if (d.desc.length > 400) e.desc = 'Keep the description to 400 characters';
  if (!d.industry) e.industry = 'Choose a primary industry';
  if (!d.category) e.category = 'Choose a category';
  if (!d.regNo.trim()) e.regNo = 'Enter the business registration number';
  if (!d.country) e.country = 'Choose a country';
  if (!d.city.trim()) e.city = 'Enter the city';
  if (!d.contactName.trim()) e.contactName = 'Enter a primary contact';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contactEmail)) e.contactEmail = 'Enter a valid email address, like name@company.com';
  if (d.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.supportEmail)) e.supportEmail = 'Enter a valid support email or leave it blank';
  if (d.contactPhone && !/^\+?[\d\s()-]{7,}$/.test(d.contactPhone)) e.contactPhone = 'Use digits, spaces and an optional leading +';
  if (d.publicDesc.length > 280) e.publicDesc = 'Keep the public description to 280 characters';
  return e;
};
const COUNTRIES = ['Bangladesh', 'India', 'Nepal', 'Singapore', 'United Kingdom', 'United States', 'European Union', 'Ghana', 'Nigeria', 'Kenya', 'Canada', 'Australia'];
const ORG_TYPES = ['Training company', 'Professional association', 'University or college', 'Independent author', 'Corporate academy'];
const SPECS = ['Cloud security', 'Identity & access', 'Zero Trust', 'Critical care nursing', 'Bengali-language practice', 'Structural engineering', 'Data protection', 'Exam readiness coaching'];
/** Fields VCS re-checks after a change on a verified organization. */
const REVIEWED: (keyof OrgProfile)[] = ['legal', 'regNo', 'country', 'industry', 'category'];

export function OrgEdit() {
  const { org, setOrgs, go, toast, log, can, frozen } = useOrg();
  const [d, setD] = useState<OrgProfile>(org);
  const [sec, setSec] = useState<Sec>('basic');
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => { setD(org); }, [org.id]);
  const errs = validate(d);
  const changed = (Object.keys(d) as (keyof OrgProfile)[]).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(org[k]));
  const reviewed = changed.filter((k) => REVIEWED.includes(k));
  const set = <K extends keyof OrgProfile>(k: K, v: OrgProfile[K]) => setD((x) => ({ ...x, [k]: v }));
  const err = (k: keyof OrgProfile) => (touched ? errs[k] : undefined);
  if (!can('org.edit')) return null;
  const save = () => {
    setTouched(true);
    if (Object.keys(errs).length) { const first = SECTIONS.find((s) => s.fields.some(([k]) => errs[k])); if (first) setSec(first.id); toast({ tone: 'error', title: 'Check the highlighted fields', body: `${Object.keys(errs).length} field${Object.keys(errs).length > 1 ? 's need' : ' needs'} attention.` }); return; }
    if (!changed.length) { toast({ tone: 'info', title: 'No changes to save' }); return; }
    setConfirm(true);
  };
  const commit = () => {
    setOrgs((os) => os.map((o) => (o.id === org.id ? d : o)));
    log({ kind: 'profile', text: `updated the organization profile (${changed.length} field${changed.length > 1 ? 's' : ''})`, target: 'Organization profile', detail: reviewed.length ? 'Includes details VCS re-checks' : undefined });
    setConfirm(false); go({ page: 'org' });
    toast({ tone: 'success', title: 'Profile changes saved in this prototype', body: `${PROTO.replace('nothing was sent and no access was changed', 'VCS records were not updated')}` });
  };
  const inds = TAX.filter((t) => t.kind === 'industry');
  const cats = taxChildren(d.industry, 'category');
  const subs = taxChildren(d.category, 'subcategory');
  const doms = taxDomainsUnder([d.category, d.subcategory]);
  const opt = (t: { id: string; name: string; status: string }) => ({ value: t.id, label: t.status === 'Inactive' ? `${t.name} (retired)` : t.name });
  return (
    <>
      <PageHead back={{ label: 'Organization profile', onClick: () => go({ page: 'org' }) }} title="Edit organization profile" description="Changes stay as a draft until you save. Legal and registration details on a verified organization are re-checked by VCS."
        actions={<><Button variant="outline" leftIcon="eye" onClick={() => setPreview(true)}>Preview public profile</Button><Button variant="outline" onClick={() => go({ page: 'org' })}>Cancel</Button><Button leftIcon="check" onClick={save} disabled={frozen}>Save changes</Button></>} />
      <SuspendedNote />
      {touched && Object.keys(errs).length > 0 && <div className="mb-4"><Alert tone="error" title={`${Object.keys(errs).length} field${Object.keys(errs).length > 1 ? 's need' : ' needs'} attention`}>Sections with problems are marked in the list.</Alert></div>}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Profile sections" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {SECTIONS.map((s, i) => { const bad = touched && s.fields.some(([k]) => errs[k]); return (
            <button key={s.id} onClick={() => setSec(s.id)} aria-current={sec === s.id ? 'step' : undefined} className={cx('flex shrink-0 items-center gap-2.5 rounded-control px-3 py-2.5 text-start text-[14px] font-medium cursor-pointer', focusRing, sec === s.id ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface-2')}>
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', bad ? 'bg-error-50 text-error-700' : sec === s.id ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-3')}>{bad ? '!' : String.fromCharCode(65 + i)}</span>{s.label}</button>); })}
          {changed.length > 0 && <p className="hidden px-3 pt-3 text-[12px] text-ink-3 lg:block"><Icon name="edit" size={12} className="me-1 inline" />{changed.length} unsaved change{changed.length > 1 ? 's' : ''}</p>}
        </nav>
        <Panel title={SECTIONS.find((s) => s.id === sec)!.label}>
          {sec === 'basic' && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organization name" htmlFor="o-name" required error={err('name')}><TextInput id="o-name" value={d.name} invalid={!!err('name')} onChange={(e) => set('name', e.target.value)} /></Field>
            <Field label="Legal name" htmlFor="o-legal" required error={err('legal')} hint={org.vstatus === 'Approved' ? 'Changing this asks VCS to re-check your registration.' : undefined}><TextInput id="o-legal" value={d.legal} invalid={!!err('legal')} onChange={(e) => set('legal', e.target.value)} /></Field>
            <Field label="Organization type" htmlFor="o-type" required><Select id="o-type" value={d.type} onChange={(v) => set('type', v)} options={ORG_TYPES.map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Website" htmlFor="o-web" optional error={err('website')}><TextInput id="o-web" value={d.website} invalid={!!err('website')} placeholder="https://" onChange={(e) => set('website', e.target.value)} /></Field>
            <Field label="Logo" className="sm:col-span-2" hint="Square PNG or SVG, at least 256 × 256 px. Prototype — files are not uploaded."><div className="flex items-center gap-4"><OrgMark o={d} size={56} /><div className="min-w-0 flex-1"><FileUpload accept=".png,.svg" maxMb={2} /></div></div></Field>
            <Field label="Description" htmlFor="o-desc" className="sm:col-span-2" error={err('desc')} hint="Internal summary used by VCS reviewers. Up to 400 characters."><Textarea id="o-desc" rows={4} maxLength={400} value={d.desc} invalid={!!err('desc')} onChange={(e) => set('desc', e.target.value)} /></Field>
          </div>}
          {sec === 'industry' && <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Alert tone="info" title="Uses the VCS taxonomy">Options come from the industry list maintained by VCS Platform Administration. Retired entries can stay on your profile but can’t be newly selected.</Alert></div>
            <Field label="Primary industry" htmlFor="o-ind" required error={err('industry')}><Select id="o-ind" value={d.industry} invalid={!!err('industry')} onChange={(v) => setD((x) => ({ ...x, industry: v, category: '', subcategory: null, domains: [] }))} options={inds.filter((t) => t.status === 'Active' || t.id === d.industry).map(opt)} /></Field>
            <Field label="Category" htmlFor="o-cat" required error={err('category')}><Select id="o-cat" value={d.category || null} invalid={!!err('category')} disabled={!d.industry} onChange={(v) => setD((x) => ({ ...x, category: v, subcategory: null, domains: [] }))} options={cats.filter((t) => t.status === 'Active' || t.id === d.category).map(opt)} placeholder={cats.length ? 'Select…' : 'No categories'} /></Field>
            <Field label="Subcategory" htmlFor="o-sub" optional hint={subs.length ? undefined : 'This category has no subcategories.'}><Select id="o-sub" value={d.subcategory} disabled={!subs.length} onChange={(v) => setD((x) => ({ ...x, subcategory: v, domains: x.domains.filter((id) => taxDomainsUnder([x.category, v]).some((t) => t.id === id)) }))} options={subs.filter((t) => t.status === 'Active').map(opt)} /></Field>
            <Field label="Certification domains" htmlFor="o-dom" optional hint={doms.length ? 'Up to 4.' : 'No domains are defined under this selection yet.'}><MultiSelect id="o-dom" value={d.domains} max={4} onChange={(v) => set('domains', v)} options={doms.filter((t) => t.status === 'Active').map(opt)} placeholder={doms.length ? 'Select domains…' : 'None available'} /></Field>
            {[d.industry, d.category, d.subcategory].some(inactiveTax) && <div className="sm:col-span-2"><Alert tone="warning" title="A selected entry has been retired">VCS retired one of your selections. Choose an active option so new products can be listed.</Alert></div>}
            {org.vstatus === 'Approved' && (d.industry !== org.industry || d.category !== org.category) && <div className="sm:col-span-2"><Alert tone="warning" title="VCS will re-check this change">Changing your industry or category on a verified organization is reviewed by VCS before it appears publicly.</Alert></div>}
          </div>}
          {sec === 'business' && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business registration number" htmlFor="o-reg" required error={err('regNo')}><TextInput id="o-reg" value={d.regNo} invalid={!!err('regNo')} onChange={(e) => set('regNo', e.target.value)} /></Field>
            <Field label="Country" htmlFor="o-country" required error={err('country')}><Select id="o-country" value={d.country} invalid={!!err('country')} onChange={(v) => set('country', v)} options={COUNTRIES.filter((c) => c !== 'European Union').map((c) => ({ value: c, label: c }))} /></Field>
            <Field label="State / region" htmlFor="o-state" optional><TextInput id="o-state" value={d.state} onChange={(e) => set('state', e.target.value)} /></Field>
            <Field label="City" htmlFor="o-city" required error={err('city')}><TextInput id="o-city" value={d.city} invalid={!!err('city')} onChange={(e) => set('city', e.target.value)} /></Field>
            <Field label="Postal code" htmlFor="o-postal" optional><TextInput id="o-postal" value={d.postal} onChange={(e) => set('postal', e.target.value)} /></Field>
            <Field label="Address" htmlFor="o-addr" optional><TextInput id="o-addr" value={d.address} onChange={(e) => set('address', e.target.value)} /></Field>
          </div>}
          {sec === 'contact' && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Primary contact" htmlFor="o-cn" required error={err('contactName')}><TextInput id="o-cn" value={d.contactName} invalid={!!err('contactName')} onChange={(e) => set('contactName', e.target.value)} /></Field>
            <Field label="Contact email" htmlFor="o-ce" required error={err('contactEmail')}><TextInput id="o-ce" type="email" value={d.contactEmail} invalid={!!err('contactEmail')} onChange={(e) => set('contactEmail', e.target.value)} /></Field>
            <Field label="Phone number" htmlFor="o-cp" optional error={err('contactPhone')}><TextInput id="o-cp" value={d.contactPhone} invalid={!!err('contactPhone')} onChange={(e) => set('contactPhone', e.target.value)} /></Field>
            <Field label="Support email" htmlFor="o-se" optional error={err('supportEmail')} hint="Used for candidate questions about your products."><TextInput id="o-se" type="email" value={d.supportEmail} invalid={!!err('supportEmail')} onChange={(e) => set('supportEmail', e.target.value)} /></Field>
            <Field label="Website" htmlFor="o-web2" optional error={err('website')}><TextInput id="o-web2" value={d.website} invalid={!!err('website')} onChange={(e) => set('website', e.target.value)} /></Field>
          </div>}
          {sec === 'public' && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Public description" htmlFor="o-pd" className="sm:col-span-2" error={err('publicDesc')} hint="Shown as the tagline on your marketplace profile. Up to 280 characters."><Textarea id="o-pd" rows={3} maxLength={280} value={d.publicDesc} invalid={!!err('publicDesc')} onChange={(e) => set('publicDesc', e.target.value)} /></Field>
            <Field label="Public logo" hint="Uses your organization logo unless you upload a different one."><FileUpload accept=".png,.svg" maxMb={2} /></Field>
            <Field label="Banner image" optional hint="1600 × 320 px recommended. Prototype — not uploaded."><FileUpload accept=".png,.jpg" maxMb={4} /></Field>
            <Field label="Specializations" htmlFor="o-spec" optional><MultiSelect id="o-spec" value={d.specializations} max={5} onChange={(v) => set('specializations', v)} options={SPECS.map((s) => ({ value: s, label: s }))} /></Field>
            <Field label="Experience" htmlFor="o-exp" optional hint="For example: 6 years · 3,400 learners"><TextInput id="o-exp" value={d.experience} onChange={(e) => set('experience', e.target.value)} /></Field>
            <Field label="Service coverage" htmlFor="o-cov" optional><MultiSelect id="o-cov" value={d.coverage} onChange={(v) => set('coverage', v)} options={COUNTRIES.map((c) => ({ value: c, label: c }))} /></Field>
            <div className="flex items-end"><Checkbox checked={d.showPublicEmail} onChange={(v) => set('showPublicEmail', v)} label="Show support email publicly" description="Otherwise candidates contact you through the VCS contact form." /></div>
            <div className="sm:col-span-2"><Button variant="outline" leftIcon="eye" onClick={() => setPreview(true)}>Preview public profile</Button></div>
          </div>}
          <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
            <Button variant="ghost" leftIcon="arrow-left" disabled={sec === 'basic'} onClick={() => setSec(SECTIONS[SECTIONS.findIndex((s) => s.id === sec) - 1].id)}>Previous</Button>
            {sec !== 'public' ? <Button variant="outline" rightIcon="arrow-right" onClick={() => setSec(SECTIONS[SECTIONS.findIndex((s) => s.id === sec) + 1].id)}>Next section</Button> : <Button leftIcon="check" onClick={save} disabled={frozen}>Save changes</Button>}
          </div>
        </Panel>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Save profile changes?" icon="building" tone="brand" size="md"
        footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Keep editing</Button><Button onClick={commit}>Save changes</Button></>}>
        <div className="space-y-3 text-[14px] text-ink-2">
          <p>{changed.length} field{changed.length > 1 ? 's' : ''} changed:</p>
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-control border border-line bg-surface-2 p-3 text-[13px]">{changed.map((k) => <li key={String(k)} className="flex gap-2"><Icon name="edit" size={13} className="mt-0.5 shrink-0 text-ink-3" /><span><b className="font-medium text-ink">{SECTIONS.flatMap((s) => s.fields).find(([f]) => f === k)?.[1] ?? String(k)}</b>{REVIEWED.includes(k) && org.vstatus === 'Approved' ? <span className="text-warning-700"> · re-checked by VCS</span> : null}</span></li>)}</ul>
          {reviewed.length > 0 && org.vstatus === 'Approved' && <Alert tone="warning" title="Some changes need VCS review">Your organization stays verified while VCS checks them. Public details update after review.</Alert>}
          <p className="text-[12px] text-ink-3">Prototype — this updates the on-screen sample only. VCS records are not changed.</p>
        </div>
      </Modal>
      <PublicPreview open={preview} onClose={() => setPreview(false)} o={d} />
    </>
  );
}

/* ---------------- public marketplace preview — reuses the Milestone 2 Academy profile header ---------------- */
function toAcademy(o: OrgProfile): Academy {
  const base = ACADEMIES.find((v) => v.id === o.marketAcademyId);
  return { id: base?.id ?? `v-preview-${o.id}`, name: o.name, initials: o.initials, tagline: o.publicDesc || o.desc, about: o.desc, industries: [o.industry], languages: base?.languages ?? ['English'], website: o.website.replace(/^https?:\/\//, ''), verified: o.vstatus === 'Approved', since: o.registered.slice(0, 4), expertise: o.specializations };
}
export function PublicPreview({ open, onClose, o }: { open: boolean; onClose: () => void; o: OrgProfile }) {
  const { toast } = useOrg();
  const v = toAcademy(o);
  const market = useMemo(() => ({ toast, go: () => toast({ tone: 'info', title: 'Preview only', body: 'Links are inactive in the preview.' }) }) as unknown as Ctx, [toast]);
  return (
    <Modal open={open} onClose={onClose} title="Public marketplace preview" description="How candidates will see your Academy profile in the marketplace. Draft changes are included; nothing is published." size="lg" icon="eye" tone="brand"
      footer={<Button onClick={onClose}>Close preview</Button>}>
      <AppCtx.Provider value={market}>
        <div className="-mx-1 space-y-4 rounded-card bg-app p-3 sm:p-4">
          <AcademyHeader v={v} />
          <div className="space-y-4 rounded-card border border-line bg-surface p-5">
            <div><h3 className="text-h3 font-semibold">Overview</h3><p className="mt-1 text-[14px] leading-6 text-ink-2">{o.publicDesc || <span className="text-ink-3">Add a public description to introduce your organization.</span>}</p></div>
            <div><h4 className="text-[13px] font-semibold">Areas of expertise</h4><ul className="mt-2 flex flex-wrap gap-2">{o.specializations.length ? o.specializations.map((e) => <li key={e}><Badge tone="brand">{e}</Badge></li>) : <li className="text-[13px] text-ink-3">None added</li>}</ul></div>
            <div><h4 className="text-[13px] font-semibold">Certification categories</h4><ul className="mt-2 flex flex-wrap gap-2">{[o.category, o.subcategory].filter(Boolean).map((e) => <li key={e!}><Badge tone="neutral">{taxName(e)}</Badge></li>)}</ul></div>
            <div className="grid gap-3 text-[13px] sm:grid-cols-2"><p><span className="text-ink-3">Experience: </span>{o.experience || '—'}</p><p><span className="text-ink-3">Serves: </span>{o.coverage.join(', ') || '—'}</p>{o.showPublicEmail && o.supportEmail && <p><span className="text-ink-3">Support: </span>{o.supportEmail}</p>}</div>
          </div>
          {o.vstatus !== 'Approved' && <Alert tone="warning" title="Not visible to candidates yet">Your profile is published in the marketplace only after VCS verifies your organization.</Alert>}
        </div>
      </AppCtx.Provider>
    </Modal>
  );
}
export function OrgPreviewPage() {
  const { org, go } = useOrg();
  return <><OrgOverview /><PublicPreview open onClose={() => go({ page: 'org' })} o={org} /></>;
}

/* ---------------- screen 5 · verification ---------------- */
const STEPS: { k: string; label: string }[] = [{ k: 'submitted', label: 'Submitted' }, { k: 'review', label: 'Under review' }, { k: 'info', label: 'More information requested' }, { k: 'decision', label: 'Decision' }];
export function VerificationPage() {
  const { org, go, toast, can, dataMode } = useOrg();
  const loading = useLoading(`ver-${org.id}`);
  const base = VERIFICATIONS[org.id] ?? { appId: org.appId, submitted: org.registered, reviewer: null, docs: [], feedback: null, missing: [], due: null, events: [] };
  const s: VStatus = org.vstatus;
  const rec = useMemo(() => {
    const r = { ...base, events: [...base.events] };
    if (s === 'More Information Required') {
      r.events.push({ at: '2026-12-18T11:05', text: 'Review started', who: 'Aisha Karim', kind: 'review' }, { at: '2026-12-18T11:20', text: 'Additional information requested', who: 'Aisha Karim', kind: 'info' });
      r.feedback = 'Thanks for your application. We can’t confirm who may sign on behalf of your organization. Please upload an authorization letter signed by a director, and confirm the registered address matches your certificate.';
      r.missing = ['Authorization letter signed by a director', 'Confirmation that the registered address matches the certificate'];
      r.reviewer = 'Aisha Karim';
    }
    if (s === 'Suspended') { r.events.push({ at: '2026-12-17T09:00', text: 'Organization suspended by VCS', who: 'VCS Trust & Safety', kind: 'suspended' }); r.feedback = 'Suspended while VCS investigates a content complaint (reference TS-2291). You’ll be contacted by email.'; }
    if (s === 'Approved' && !r.events.some((e) => e.kind === 'approved')) r.events.push({ at: '2026-12-18T11:30', text: 'Organization approved', who: 'VCS', kind: 'approved' });
    return r;
  }, [base, s]);
  const stage = s === 'Approved' || s === 'Suspended' ? 3 : s === 'More Information Required' ? 2 : rec.events.some((e) => e.kind === 'review') ? 1 : 0;
  const [resp, setResp] = useState(false);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const icon: Record<string, IconName> = { submitted: 'upload', review: 'eye', info: 'alert', response: 'mail', approved: 'badge-check', rejected: 'x-circle', suspended: 'lock' };
  const tone: Record<string, TimelineItem['tone']> = { submitted: 'info', review: 'brand', info: 'warning', response: 'info', approved: 'success', rejected: 'error', suspended: 'error' };
  if (dataMode === 'error') return <><PageHead title="Verification status" /><VLoadError what="verification status" onRetry={() => go({ page: 'org', view: 'verification' })} /></>;
  return (
    <>
      <PageHead title="Organization profile" description="Verification is carried out by VCS. You can see its progress and respond to requests, but you can’t change the status yourself." />
      <OrgTabs />
      <section className={cx('mb-5 flex flex-col gap-4 rounded-card border p-5 sm:flex-row sm:items-center', s === 'Approved' ? 'border-success/30 bg-success-50' : s === 'Suspended' ? 'border-error/30 bg-error-50' : s === 'More Information Required' ? 'border-info/30 bg-info-50' : 'border-warning/30 bg-warning-50')}>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface shadow-card"><Icon name={V_ICON[s]} size={24} /></span>
        <div className="min-w-0 flex-1"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-2">Current status</p><h2 className="text-h2 font-semibold">{s === 'Approved' ? 'Verified by VCS' : s}</h2>
          <p className="text-[14px] text-ink-2">{s === 'Approved' ? 'Your organization can publish products once those modules are available.' : s === 'Pending Verification' ? 'VCS usually completes reviews within 3 working days.' : s === 'More Information Required' ? `Respond by ${fmtD(rec.due)} to keep your application active.` : 'Publishing and changes are paused. Your team can still sign in.'}</p></div>
        <div className="text-[13px] text-ink-2"><p>Application <span className="font-mono font-medium text-ink">{rec.appId}</span></p><p>Submitted {fmtD(rec.submitted)}</p></div>
      </section>
      <ol className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Verification progress">
        {STEPS.map((st, i) => { const done = i < stage || (i === stage && (s === 'Approved')); const cur = i === stage && s !== 'Approved'; const skipped = i === 2 && stage === 3 && !rec.events.some((e) => e.kind === 'info');
          return <li key={st.k} className={cx('rounded-control border p-3 text-[13px]', cur ? 'border-brand bg-brand-50' : 'border-line bg-surface')}><span className={cx('mb-1 flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold', done ? 'bg-brand-dark text-white' : cur ? 'bg-surface text-brand-dark ring-2 ring-brand' : 'bg-surface-2 text-ink-3')}>{done ? <Icon name="check" size={13} /> : i + 1}</span><b className="font-medium">{i === 3 ? (s === 'Approved' ? 'Approved' : s === 'Suspended' ? 'Suspended' : 'Approved / rejected') : st.label}</b>{skipped && <span className="block text-[12px] text-ink-3">Not needed</span>}{cur && <span className="block text-[12px] text-brand-dark">Current step</span>}</li>; })}
      </ol>
      {loading ? <Skeleton className="h-64 rounded-card" /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            {s === 'More Information Required' && <Panel title="What VCS needs from you" actions={<Badge tone="info">Due {fmtD(rec.due)}</Badge>}>
              <p className="text-[14px] text-ink-2">{rec.feedback}</p>
              <ul className="mt-3 space-y-2">{rec.missing.map((m) => <li key={m} className="flex gap-2 text-[14px]"><Icon name="alert" size={16} className="mt-0.5 shrink-0 text-info-700" />{m}</li>)}</ul>
              <div className="mt-4 rounded-control border border-line bg-surface-2 p-3 text-[13px] text-ink-2"><b className="font-medium text-ink">Resubmission requirements:</b> upload the missing documents below, add an optional note, then resubmit. The review continues from where it stopped.</div>
              <div className="mt-4">{sent ? <Alert tone="success" title="Response saved in this prototype">Nothing was sent to VCS. In the product the status returns to Under review.</Alert> : <Guarded perm="org.edit" leftIcon="upload" onClick={() => setResp(true)}>Respond and resubmit</Guarded>}</div>
            </Panel>}
            {s !== 'More Information Required' && rec.feedback && <Panel title="Reviewer feedback"><p className="text-[14px] text-ink-2">{rec.feedback}</p>{rec.reviewer && <p className="mt-2 text-[12px] text-ink-3">From {rec.reviewer}</p>}</Panel>}
            {s === 'Pending Verification' && rec.missing.length > 0 && <Alert tone="warning" title="A document is still missing">{rec.missing.join(', ')} hasn’t been uploaded. VCS can start the review, but will likely ask for it.</Alert>}
            <Panel title="Required documents" pad={false}>
              <ul className="divide-y divide-line">{rec.docs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="flex h-9 w-9 items-center justify-center rounded-control bg-surface-2 text-ink-2"><Icon name="file" size={17} /></span>
                  <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{d.name}</p><p className="text-[12px] text-ink-3">{d.category}{d.uploaded ? ` · uploaded ${fmtD(d.uploaded)}` : ''}</p></div>
                  <Badge tone={d.status === 'Verified' ? 'success' : d.status === 'Missing' || d.status === 'Needs replacement' ? 'error' : 'warning'} dot>{d.status}</Badge>
                  {(d.status === 'Missing' || d.status === 'Needs replacement') && s !== 'Suspended' && <Guarded perm="org.edit" size="sm" variant="outline" leftIcon="upload" onClick={() => setResp(true)}>Upload</Guarded>}</li>))}</ul>
            </Panel>
            <Panel title="Submitted information"><DL rows={[['Legal name', org.legal], ['Registration number', <span className="font-mono">{org.regNo}</span>], ['Country', org.country], ['Industry', `${taxName(org.industry)} › ${taxName(org.category)}`], ['Primary contact', org.contactName], ['Website', org.website]]} /></Panel>
          </div>
          <aside className="space-y-5">
            <Panel title="Review status"><DL cols={1} rows={[['Status', <VBadge s={s} />], ['Reviewer', rec.reviewer ?? 'Not yet assigned'], ['Last update', fmtDT(rec.events[rec.events.length - 1]?.at)]]} /></Panel>
            <Panel title="Timeline"><Timeline items={[...rec.events].reverse().map((e, i) => ({ id: String(i), at: e.at, actor: e.who, text: e.text.charAt(0).toLowerCase() + e.text.slice(1), icon: icon[e.kind], tone: tone[e.kind] }))} /></Panel>
            <p className="flex gap-2 text-[12px] text-ink-3"><Icon name="lock" size={13} className="mt-0.5 shrink-0" />Only VCS Platform Administration can change verification status. Questions? <button className="font-medium text-brand-dark underline cursor-pointer" onClick={() => toast({ tone: 'info', title: 'VCS support', body: 'Opens a support request in the product.' })}>Contact VCS support</button></p>
          </aside>
        </div>
      )}
      <Modal open={resp} onClose={() => setResp(false)} title="Respond to VCS" icon="upload" tone="brand" size="md" footer={<><Button variant="outline" onClick={() => setResp(false)}>Cancel</Button><Button onClick={() => { setResp(false); setSent(true); toast({ tone: 'success', title: 'Response recorded in this prototype', body: 'Nothing was sent to VCS.' }); }}>Resubmit for review</Button></>}>
        <div className="space-y-4"><Field label="Missing documents"><FileUpload accept=".pdf,.png,.jpg" maxMb={10} /></Field><Field label="Note for the reviewer" htmlFor="v-note" optional><Textarea id="v-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
      </Modal>
      {!can('org.view') && null}
    </>
  );
}

/* ---------------- screen 6 · completion ---------------- */
export function CompletionPage() {
  const { org, go, can } = useOrg();
  const c = completionOf(org);
  const next: { label: string; body: string; icon: IconName; act: () => void }[] = [
    ...c.per.filter((s) => s.missing.length).map((s) => ({ label: `Complete ${s.label.toLowerCase()}`, body: `Add ${s.missing.slice(0, 3).join(', ').toLowerCase()}${s.missing.length > 3 ? '…' : ''}.`, icon: s.icon, act: () => go({ page: 'org', view: 'edit' }) })),
    ...(org.vstatus !== 'Approved' ? [{ label: 'Finish verification', body: 'Respond to any VCS request so your profile can be published.', icon: 'badge-check' as IconName, act: () => go({ page: 'org', view: 'verification' }) }] : []),
  ];
  return (
    <>
      <PageHead title="Organization profile" description="A complete profile helps VCS verify you faster and helps candidates trust your products." />
      <OrgTabs />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Panel>
          <div className="flex flex-col items-center text-center">
            <div className="relative h-36 w-36"><svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" aria-hidden="true"><circle cx="18" cy="18" r="15.9" fill="none" className="stroke-surface-2" strokeWidth="3" /><circle cx="18" cy="18" r="15.9" fill="none" className="stroke-brand" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${c.pct} 100`} /></svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center"><b className="text-[32px] font-semibold tabular" aria-label={`${c.pct} percent complete`}>{c.pct}%</b><span className="text-[12px] text-ink-3">complete</span></span></div>
            <p className="mt-3 text-[14px] text-ink-2">{c.pct === 100 ? 'Every section is complete.' : `${c.missing.length} item${c.missing.length > 1 ? 's' : ''} left to add.`}</p>
            {can('org.edit') && c.pct < 100 && <Button className="mt-4 w-full" onClick={() => go({ page: 'org', view: 'edit' })}>Complete profile</Button>}
          </div>
        </Panel>
        <div className="min-w-0 space-y-5">
          <Panel title="Sections" pad={false}><ul className="divide-y divide-line">{c.per.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-5 py-3"><span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', s.missing.length ? 'bg-warning-50 text-warning-700' : 'bg-success-50 text-success-700')}><Icon name={s.missing.length ? s.icon : 'check'} size={17} /></span>
              <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{s.label}</p><p className="truncate text-[12px] text-ink-3">{s.missing.length ? `Missing: ${s.missing.join(', ')}` : 'Complete'}</p></div>
              <span className="text-[13px] tabular text-ink-2">{s.done}/{s.total}</span></li>))}</ul></Panel>
          <Panel title="Recommended next steps">{next.length ? <ul className="space-y-2">{next.map((n) => (
            <li key={n.label}><button onClick={n.act} className={cx('flex w-full items-start gap-3 rounded-control border border-line p-3 text-start hover:border-brand-200 cursor-pointer', focusRing)}><Icon name={n.icon} size={18} className="mt-0.5 text-brand-dark" /><span className="flex-1"><b className="block text-[14px] font-medium">{n.label}</b><span className="text-[13px] text-ink-2">{n.body}</span></span><Icon name="chevron-right" size={16} className="mt-1 text-ink-3 rtl:-scale-x-100" /></button></li>))}</ul>
            : <p className="flex items-center gap-2 text-[14px] text-ink-2"><Icon name="check-circle" size={18} className="text-success-700" />Nothing left — your profile is complete and verified.</p>}</Panel>
        </div>
      </div>
    </>
  );
}
