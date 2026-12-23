/* VCS · M10 · White-label portal — dashboard (25), setup wizard (26), identity (27), theme (28), features (29), portal preview (30),
   legal & support (36), publication checklist (37), publish confirmation (38) and version history (39).
   White-label settings can never override platform security, checkout or mandatory legal disclosures. */
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { PageHead, Panel, fmtDT } from '@/features/vendor/organization/kit';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { DEFAULT_URL, DISCLOSURES, NOW, WL_FEATURES, type Brand, type Legal, type WlConfig, type WlFeature, type WlVersion } from '@/data/domain/vendorCommerce';
import { DBadge, PROTO_M, SimNote, ViewportSwitch, WlOff, WlTabs, brandWarnings, frameWidth, useMk } from '@/features/vendor/commerce/kit';
import { BrandForm, BrandRules, NavEditor, StorefrontView, type ViewModel } from '@/features/vendor/commerce/storefront';
import { ILLUSTRATIVE } from '@/features/vendor/commerce/domains';

const W_STEPS = [
  { id: 'identity', label: 'Identity', view: 'wl-identity', icon: 'building' },
  { id: 'branding', label: 'Branding', view: 'wl-theme', icon: 'palette' },
  { id: 'navigation', label: 'Navigation', view: 'wl-features', icon: 'menu' },
  { id: 'domain', label: 'Domain', view: 'wl-domain', icon: 'globe' },
  { id: 'legal', label: 'Legal & support', view: 'wl-legal', icon: 'scale' },
  { id: 'preview', label: 'Preview', view: 'wl-preview', icon: 'eye' },
  { id: 'publish', label: 'Publish', view: 'wl-checklist', icon: 'badge-check' },
] as const;
const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);
const urlOk = (u: string) => /^https:\/\/[^\s/]+\.[^\s]+$/.test(u);
const IMPERSONATE = ['microsoft', 'amazon', 'aws', 'google', 'cisco', 'comptia', 'isc2', 'pmi', 'oracle', 'vcs official', 'official'];

/* ---------------- shared ---------------- */
function useWl() {
  const m = useMk();
  const { wl, setWl, domains, org } = m;
  const own = wl.orgId === org.id;
  const d = wl.draft;
  const set = (f: Partial<WlConfig>) => setWl((w) => ({ ...w, status: w.status === 'Not started' ? 'In setup' : 'Draft changes', draft: { ...w.draft, ...f, previewed: f.previewed ?? false } }));
  const domain = domains.find((x) => x.id === d.domainId);
  return { ...m, own, d, set, domain };
}
export function wlChecks(d: WlConfig, domainStatus: string | undefined, liveProducts: number) {
  const nameBad = IMPERSONATE.some((w) => `${d.portalName} ${d.orgName}`.toLowerCase().includes(w));
  return [
    { id: 'identity', label: 'Portal identity complete', ok: !!d.portalName.trim() && !!d.desc.trim() && !nameBad, level: 'error' as const, msg: nameBad ? 'The portal name suggests another organization or an official body.' : !d.portalName.trim() ? 'Add a portal name.' : !d.desc.trim() ? 'Add a description.' : 'Name and description set.', view: 'wl-identity' },
    { id: 'logo', label: 'Logo uploaded', ok: d.logo, level: 'error' as const, msg: d.logo ? 'Logo set.' : 'Upload your organization logo.', view: 'wl-identity' },
    { id: 'contrast', label: 'Theme passes contrast checks', ok: !brandWarnings(d.brand).some((w) => w.level === 'error'), level: 'error' as const, msg: brandWarnings(d.brand).map((w) => w.msg).join(' ') || 'All pairs meet WCAG AA.', view: 'wl-theme' },
    { id: 'support', label: 'Support email valid', ok: emailOk(d.supportEmail) && emailOk(d.legal.supportEmail), level: 'error' as const, msg: emailOk(d.legal.supportEmail) ? d.legal.supportEmail : 'Enter a valid support email.', view: 'wl-legal' },
    { id: 'legal', label: 'Privacy policy and terms linked', ok: urlOk(d.legal.privacy) && urlOk(d.legal.terms), level: 'error' as const, msg: urlOk(d.legal.privacy) && urlOk(d.legal.terms) ? 'Both links use https.' : 'Add https links to your privacy policy and terms.', view: 'wl-legal' },
    { id: 'disclosures', label: 'Mandatory platform disclosures present', ok: DISCLOSURES.filter((x) => x.mandatory).every((x) => d.legal.disclosures[x.id]), level: 'error' as const, msg: 'Always shown — set by VCS policy.', view: 'wl-legal' },
    { id: 'domain', label: 'Custom domain active', ok: !d.domainId || domainStatus === 'Active', level: 'warning' as const, msg: !d.domainId ? `Uses the default address ${DEFAULT_URL}.` : domainStatus === 'Active' ? 'Verified with an active certificate.' : `Domain is ${domainStatus?.toLowerCase() ?? 'missing'} — the portal will use the default address until it’s active.`, view: 'wl-domain' },
    { id: 'products', label: 'At least one published product', ok: liveProducts > 0, level: 'warning' as const, msg: liveProducts ? `${liveProducts} product(s) will appear in the catalog.` : 'The catalog will be empty.', view: 'wl-features' },
    { id: 'preview', label: 'Portal preview reviewed', ok: d.previewed, level: 'error' as const, msg: d.previewed ? 'Reviewed after the latest change.' : 'Open the preview and confirm you’ve reviewed it.', view: 'wl-preview' },
  ];
}
function useChecks() {
  const w = useWl();
  const live = w.products.filter((p) => p.listing.status === 'Published' && !p.archived).length;
  return wlChecks(w.d, w.domain?.status, live);
}
function WlGate({ children, title }: { children: ReactNode; title: string }) {
  const { own, wl, can } = useWl();
  if (!can.wlView) return null;
  if (!own || !wl.enabled) return <><PageHead title={title} /><WlTabs value="wl-setup" /><WlOff /></>;
  return <>{children}</>;
}
function SetupFrame({ step, title, description, children, actions }: { step: (typeof W_STEPS)[number]['id']; title: string; description: string; children: ReactNode; actions?: ReactNode }) {
  const { go, why } = useWl();
  const checks = useChecks();
  const i = W_STEPS.findIndex((s) => s.id === step);
  const stepOk = (id: string) => checks.filter((c) => c.level === 'error' && W_STEPS.find((s) => s.id === id)?.view === c.view).every((c) => c.ok);
  return (
    <WlGate title={title}>
      <PageHead back={{ label: 'Portal setup', onClick: () => go({ page: 'wl', view: 'wl-setup' }) }} title={title} description={description} actions={actions} />
      <nav aria-label="Setup steps" className="mb-4 overflow-x-auto rounded-card border border-line bg-surface p-2 shadow-card"><ol className="flex min-w-max gap-1">{W_STEPS.map((s, k) => (
        <li key={s.id}><button onClick={() => go({ page: 'wl', view: s.view })} aria-current={k === i ? 'step' : undefined} className={cx('flex items-center gap-2 rounded-control px-3 py-2 text-[13px] font-medium cursor-pointer', focusRing, k === i ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>
          <span className={cx('flex h-5 w-5 items-center justify-center rounded-full text-[11px]', k === i ? 'bg-white/20' : stepOk(s.id) ? 'bg-success-50 text-success-700' : 'bg-error-50 text-error-700')}>{stepOk(s.id) && k !== i ? <Icon name="check" size={12} /> : k + 1}</span>{s.label}</button></li>))}</ol></nav>
      {why.wl && <div className="mb-4"><Alert tone="info" title="View only">{why.wl}</Alert></div>}
      <fieldset disabled={!!why.wl} className="min-w-0">{children}</fieldset>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <Button variant="outline" leftIcon="arrow-left" disabled={i === 0} onClick={() => go({ page: 'wl', view: W_STEPS[i - 1].view })}>Back</Button>
        {i < W_STEPS.length - 1 && <Button rightIcon="arrow-right" onClick={() => go({ page: 'wl', view: W_STEPS[i + 1].view })}>Continue to {W_STEPS[i + 1].label.toLowerCase()}</Button>}
      </div>
    </WlGate>
  );
}
export function usePortalModel(cfg?: WlConfig): ViewModel {
  const { wl, sf, org } = useMk();
  const d = cfg ?? wl.draft;
  return { name: d.portalName, sections: sf.sections.filter((s) => s.kind !== 'testimonials'), nav: d.nav, content: { ...sf.content, email: d.legal.supportEmail, phone: d.legal.supportPhone, about: sf.content.about }, brand: { ...d.brand, logo: d.logo }, featured: sf.featured, initials: org.initials, verified: true };
}

/* ======================= 25 · White-label dashboard ======================= */
export function WhiteLabelDashboard() {
  const { own, wl, sf, go, domain, why, can } = useWl();
  const checks = useChecks();
  if (!can.wlView) return null;
  const cur = wl.versions[0];
  const done = checks.filter((c) => c.ok).length;
  const brandPct = Math.round(([wl.draft.logo, wl.draft.favicon, !brandWarnings(wl.draft.brand).length, !!wl.draft.brand.banner].filter(Boolean).length / 4) * 100);
  return (
    <div>
      <PageHead title="White-Label" description="Run a branded candidate portal on your own address, powered by VCS." actions={own && wl.enabled ? <><Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'wl', view: 'wl-preview' })}>Preview portal</Button><GuardBtn reason={why.wl} leftIcon="settings" onClick={() => go({ page: 'wl', view: 'wl-setup' })}>Portal setup</GuardBtn></> : undefined} />
      <WlTabs value="wl-home" />
      <Panel title="Storefront or white-label portal?" className="mb-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-control border border-line p-4"><p className="flex items-center gap-2 font-semibold"><Icon name="store" size={16} className="text-brand-dark" />Marketplace storefront</p><ul className="mt-2 list-disc space-y-1 ps-5 text-[13px] text-ink-2"><li>Your Academy page inside the VCS marketplace.</li><li>VCS header, navigation and checkout around your branding.</li><li>Included with every Academy subscription.</li></ul></div>
          <div className="rounded-control border border-brand-200 bg-brand-50 p-4"><p className="flex items-center gap-2 font-semibold"><Icon name="globe" size={16} className="text-brand-dark" />White-label portal</p><ul className="mt-2 list-disc space-y-1 ps-5 text-[13px] text-ink-2"><li>A standalone portal under your name and domain.</li><li>Your theme throughout; “Powered by VCS” and the required disclosures stay.</li><li>Candidate sign-up, sign-in and checkout still run on VCS.</li><li>Add-on enabled by VCS.</li></ul></div>
        </div>
      </Panel>
      {!own || !wl.enabled ? <WlOff /> : <>
        {wl.status === 'Draft changes' && <div className="mb-4"><Alert tone="info" title="Unpublished changes" action={<Button size="sm" variant="outline" onClick={() => go({ page: 'wl', view: 'wl-checklist' })}>Review & publish</Button>}>The draft differs from published version v{cur?.v}. Candidates still see v{cur?.v}.</Alert></div>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile label="White-label feature" value="Enabled" icon="check-circle" tone="success" hint="Add-on by VCS" />
          <KpiTile label="Configuration" value={`${done}/${checks.length}`} icon="clipboard" tone={done === checks.length ? 'success' : 'info'} hint="Checklist items passing" onClick={() => go({ page: 'wl', view: 'wl-checklist' })} />
          <KpiTile label="Branding completion" value={`${brandPct}%`} icon="palette" tone="brand" onClick={() => go({ page: 'wl', view: 'wl-theme' })} />
          <KpiTile label="Last published" value={cur ? `v${cur.v}` : 'Never'} icon="clock" tone="neutral" hint={cur ? fmtDT(cur.at) : undefined} onClick={() => go({ page: 'wl', view: 'wl-versions' })} />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Panel title="Portal status"><DL cols={1} rows={[['Portal', wl.draft.portalName], ['Status', <Badge tone={wl.status === 'Published' ? 'success' : 'warning'} dot>{wl.status}</Badge>], ['Storefront', `${sf.status} · ${sf.sections.filter((s) => s.on).length} sections`], ['Address', domain ? <span className="inline-flex flex-wrap items-center gap-2 font-mono text-[13px]">{domain.host}<DBadge s={domain.status} /></span> : <span className="font-mono text-[13px]">{DEFAULT_URL}</span>], ['Certificate (sample)', domain?.ssl === 'Active' ? 'Active · managed by VCS (simulated)' : domain ? domain.ssl : 'Covered by the VCS address']]} /></Panel>
          <Panel title="Setup progress"><ul className="space-y-2">{W_STEPS.map((s) => <li key={s.id}><button onClick={() => go({ page: 'wl', view: s.view })} className={cx('flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-start text-[14px] hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name={s.icon} size={16} className="text-brand-dark" /><span className="flex-1">{s.label}</span><Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" /></button></li>)}</ul></Panel>
        </div>
      </>}
    </div>
  );
}

/* ======================= 26 · White-label portal setup ======================= */
export function WhiteLabelSetup() {
  const { go, wl } = useWl();
  const checks = useChecks();
  const pct = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
  return (
    <WlGate title="Portal setup">
      <PageHead back={{ label: 'White-Label', onClick: () => go({ page: 'wl', view: 'wl-home' }) }} title="White-label portal setup" description="Seven steps from identity to publishing. You can return to any step; changes stay in draft until you publish." />
      <WlTabs value="wl-setup" />
      <div className="mb-4 rounded-card border border-line bg-surface p-4 shadow-card"><div className="mb-2 flex items-center justify-between text-[14px]"><span className="font-medium">Setup progress</span><span className="tabular text-ink-2">{pct}%</span></div><div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div><p className="mt-2 text-[12px] text-ink-3">Status: {wl.status}</p></div>
      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{W_STEPS.map((s, i) => { const items = checks.filter((c) => c.view === s.view || (s.id === 'publish' && false)); const ok = items.every((c) => c.ok); return (
        <li key={s.id}><button onClick={() => go({ page: 'wl', view: s.view })} className={cx('flex h-full w-full flex-col rounded-card border border-line bg-surface p-4 text-start shadow-card hover:border-brand-200 cursor-pointer', focusRing)}>
          <span className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-[13px] font-semibold text-brand-dark">{i + 1}</span><span className="font-semibold">{s.label}</span>{items.length > 0 && <span className="ms-auto">{ok ? <Badge tone="success" dot>Complete</Badge> : <Badge tone={items.some((c) => !c.ok && c.level === 'error') ? 'error' : 'warning'} dot>Needs attention</Badge>}</span>}</span>
          <span className="mt-2 text-[13px] text-ink-3">{items.length ? items.map((c) => c.msg).join(' ') : s.id === 'publish' ? 'Run the publication checklist, then publish a new version.' : ''}</span></button></li>); })}</ol>
    </WlGate>
  );
}

/* ======================= 27 · Portal identity ======================= */
export function PortalIdentity() {
  const { d, set, org } = useWl();
  const bad = IMPERSONATE.some((w) => `${d.portalName} ${d.orgName}`.toLowerCase().includes(w));
  const m = usePortalModel();
  return (
    <SetupFrame step="identity" title="Portal identity" description="How the portal names and describes your organization.">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Identity"><div className="grid gap-4 md:grid-cols-2">
          <Field label="Portal name" htmlFor="pi-name" required hint={`${d.portalName.length}/40`} error={!d.portalName.trim() ? 'A portal name is required.' : bad ? 'Use your own name — the portal can’t suggest another organization or an official body.' : d.portalName.length > 40 ? 'Too long.' : ''}><TextInput id="pi-name" value={d.portalName} invalid={bad || !d.portalName.trim()} onChange={(e) => set({ portalName: e.target.value })} /></Field>
          <Field label="Organization name" htmlFor="pi-org" hint="From your verified organization profile (Milestone 7)."><TextInput id="pi-org" value={org.name} readOnly disabled /></Field>
          <Field label="Description" htmlFor="pi-desc" required hint={`${d.desc.length}/160`} className="md:col-span-2"><Textarea id="pi-desc" rows={2} value={d.desc} onChange={(e) => set({ desc: e.target.value })} /></Field>
          <Field label="Support email" htmlFor="pi-email" required error={!emailOk(d.supportEmail) ? 'Enter a valid email.' : ''}><TextInput id="pi-email" type="email" value={d.supportEmail} invalid={!emailOk(d.supportEmail)} onChange={(e) => set({ supportEmail: e.target.value })} /></Field>
          <Field label="Contact information" htmlFor="pi-contact" optional><TextInput id="pi-contact" value={d.contact} onChange={(e) => set({ contact: e.target.value })} /></Field>
          <div><p className="mb-1.5 text-[14px] font-medium">Logo</p><div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-control text-[14px] font-bold text-white" style={{ background: d.logo ? d.brand.primary : '#CBD5E1' }}>{d.logo ? org.initials : '—'}</span><Button type="button" size="sm" variant="outline" onClick={() => set({ logo: !d.logo })}>{d.logo ? 'Remove' : 'Upload (simulated)'}</Button></div></div>
          <div><p className="mb-1.5 text-[14px] font-medium">Favicon</p><div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: d.favicon ? d.brand.primary : '#CBD5E1' }}>{d.favicon ? org.initials[0] : '—'}</span><Button type="button" size="sm" variant="outline" onClick={() => set({ favicon: !d.favicon })}>{d.favicon ? 'Remove' : 'Upload (simulated)'}</Button></div></div>
        </div></Panel>
        <Panel title="Preview"><div className="mb-3 flex items-center gap-2 rounded-control bg-surface-2 px-3 py-2 text-[12px]"><span className="flex h-4 w-4 items-center justify-center rounded-sm text-[8px] font-bold text-white" style={{ background: d.favicon ? d.brand.primary : '#CBD5E1' }}>{d.favicon ? org.initials[0] : ''}</span><span className="truncate font-medium">{d.portalName || 'Portal name'}</span></div><StorefrontView m={{ ...m, sections: m.sections.filter((s) => s.kind === 'header' || s.kind === 'hero') }} products={[]} portal={{ features: d.features, legal: d.legal, domain: '' }} /></Panel>
      </div>
    </SetupFrame>
  );
}

/* ======================= 28 · Portal theme configuration ======================= */
export function PortalTheme() {
  const { d, set, products } = useWl();
  const [vp, setVp] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const m = usePortalModel();
  return (
    <SetupFrame step="branding" title="Portal theme" description="Colours, background, typography, buttons and cards. Presets and a reset to platform defaults are available.">
      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4"><BrandForm b={d.brand} set={(f: Partial<Brand>) => set({ brand: { ...d.brand, ...f } })} extended /><BrandRules /></div>
        <div className="min-w-0 2xl:sticky 2xl:top-4 2xl:self-start"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-medium text-ink-2">Live preview</p><ViewportSwitch value={vp} onChange={setVp} /></div><div className="rounded-card bg-surface-2 p-3"><div className={cx('mx-auto', frameWidth(vp))}><StorefrontView m={{ ...m, sections: m.sections.filter((s) => ['header', 'hero', 'featured', 'certs', 'footer'].includes(s.kind)) }} products={products} portal={{ features: d.features, legal: d.legal, domain: '' }} /></div></div></div>
      </div>
    </SetupFrame>
  );
}

/* ======================= 29 · Portal feature configuration ======================= */
export function PortalFeatures() {
  const { d, set } = useWl();
  const f = (id: WlFeature, v: boolean) => set({ features: { ...d.features, [id]: v } });
  return (
    <SetupFrame step="navigation" title="Portal features & navigation" description="Choose which pages the portal offers and how the menu is ordered.">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Features"><ul className="divide-y divide-line">{WL_FEATURES.map((x) => (
          <li key={x.id} className="flex items-start gap-3 py-3"><Icon name={x.icon} size={18} className={cx('mt-0.5 shrink-0', x.available ? 'text-brand-dark' : 'text-ink-3')} /><div className="min-w-0 flex-1"><p className={cx('text-[14px] font-medium', !x.available && 'text-ink-3')}>{x.label}{x.required && <Badge tone="neutral" className="ms-2">Always on</Badge>}{!x.available && <Badge tone="neutral" className="ms-2">Coming later</Badge>}</p><p className="text-[12px] text-ink-3">{x.available ? x.desc : x.needs}</p></div>
            <Toggle checked={x.available && d.features[x.id]} disabled={!x.available || x.required} onChange={(v) => f(x.id, v)} label={<span className="sr-only">{x.label}</span>} /></li>))}</ul>
          <p className="mt-2 text-[12px] text-ink-3">Registration and sign-in open the VCS candidate flows with your branding. This milestone doesn’t add candidate portal functionality.</p></Panel>
        <Panel title="Navigation menu"><NavEditor nav={d.nav} set={(n) => set({ nav: n })} /><p className="mt-2 text-[12px] text-ink-3">Links to features that are switched off are hidden automatically.</p></Panel>
      </div>
    </SetupFrame>
  );
}

/* ---------------- Setup step 4 · Domain ---------------- */
export function PortalDomain() {
  const { d, set, domains, go } = useWl();
  return (
    <SetupFrame step="domain" title="Portal domain" description="Choose the address candidates use. The default VCS address always works.">
      <Panel title="Address"><ul className="space-y-2">
        <li><label className={cx('flex items-center gap-3 rounded-control border p-3 cursor-pointer', !d.domainId ? 'border-brand bg-brand-50' : 'border-line')}><input type="radio" name="wl-dom" className="h-4 w-4 accent-[var(--color-brand)]" checked={!d.domainId} onChange={() => set({ domainId: null })} /><span className="flex-1 font-mono text-[13px]">{DEFAULT_URL}</span><Badge tone="success" dot>Default</Badge></label></li>
        {domains.map((x) => <li key={x.id}><label className={cx('flex flex-wrap items-center gap-3 rounded-control border p-3 cursor-pointer', d.domainId === x.id ? 'border-brand bg-brand-50' : 'border-line')}><input type="radio" name="wl-dom" className="h-4 w-4 accent-[var(--color-brand)]" checked={d.domainId === x.id} onChange={() => set({ domainId: x.id })} /><span className="min-w-0 flex-1 break-all font-mono text-[13px]">{x.host}</span><DBadge s={x.status} /></label></li>)}
      </ul>
        {!domains.length && <EmptyState compact icon="globe" title="No custom domain configured" body="Add one in Custom domains, or publish on the default address." />}
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" size="sm" leftIcon="plus" onClick={() => go({ page: 'wl', view: 'domain-add' })}>Add domain</Button><Button variant="ghost" size="sm" onClick={() => go({ page: 'wl', view: 'domains' })}>Manage domains</Button></div>
        <p className="mt-3 text-[12px] text-ink-3">A domain that isn’t active yet can be selected; the portal stays on the default address until it’s active. {ILLUSTRATIVE}</p></Panel>
    </SetupFrame>
  );
}

/* ======================= 36 · Legal & support configuration ======================= */
export function LegalSupport() {
  const { d, set } = useWl();
  const L = d.legal; const setL = (f: Partial<Legal>) => set({ legal: { ...L, ...f } });
  return (
    <SetupFrame step="legal" title="Legal & support" description="Your policies and support details. Platform disclosures required by VCS are added automatically and can’t be removed.">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Your policies & support"><div className="grid gap-4 md:grid-cols-2">
          <Field label="Privacy policy URL" htmlFor="lg-priv" required error={!urlOk(L.privacy) ? 'Use a full https:// link.' : ''}><TextInput id="lg-priv" value={L.privacy} invalid={!urlOk(L.privacy)} onChange={(e) => setL({ privacy: e.target.value })} /></Field>
          <Field label="Terms of service URL" htmlFor="lg-terms" required error={!urlOk(L.terms) ? 'Use a full https:// link.' : ''}><TextInput id="lg-terms" value={L.terms} invalid={!urlOk(L.terms)} onChange={(e) => setL({ terms: e.target.value })} /></Field>
          <Field label="Refund policy" htmlFor="lg-ref" hint="Can’t be less generous than the VCS marketplace refund policy." className="md:col-span-2"><Textarea id="lg-ref" rows={2} value={L.refund} onChange={(e) => setL({ refund: e.target.value })} /></Field>
          <Field label="Support email" htmlFor="lg-email" required error={!emailOk(L.supportEmail) ? 'Enter a valid email.' : ''}><TextInput id="lg-email" type="email" value={L.supportEmail} invalid={!emailOk(L.supportEmail)} onChange={(e) => setL({ supportEmail: e.target.value })} /></Field>
          <Field label="Support phone" htmlFor="lg-phone" optional><TextInput id="lg-phone" value={L.supportPhone} onChange={(e) => setL({ supportPhone: e.target.value })} /></Field>
          <Field label="Business address" htmlFor="lg-addr" className="md:col-span-2"><TextInput id="lg-addr" value={L.address} onChange={(e) => setL({ address: e.target.value })} /></Field>
        </div></Panel>
        <Panel title="Platform disclosures"><ul className="space-y-3">{DISCLOSURES.map((x) => (
          <li key={x.id} className="rounded-control border border-line p-3"><div className="flex items-start gap-3"><div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 text-[14px] font-medium">{x.label}{x.mandatory && <Badge tone="neutral"><Icon name="lock" size={11} className="me-1" />Required by VCS</Badge>}</p><p className="mt-1 text-[12px] text-ink-3">{x.text}</p></div>
            <Toggle checked={x.mandatory || !!L.disclosures[x.id]} disabled={x.mandatory} onChange={(v) => setL({ disclosures: { ...L.disclosures, [x.id]: v } })} label={<span className="sr-only">Show {x.label}</span>} /></div></li>))}</ul>
          <p className="mt-3 text-[12px] text-ink-3">VCS sets which disclosures are required under platform policy. Your legal text can add to them but never replace them.</p></Panel>
      </div>
    </SetupFrame>
  );
}

/* ======================= 30 · White-label portal preview ======================= */
export function PortalPreview() {
  const { d, set, products, domain, toast, why } = useWl();
  const [vp, setVp] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const m = usePortalModel();
  const host = domain?.status === 'Active' ? domain.host : DEFAULT_URL;
  return (
    <SetupFrame step="preview" title="Portal preview" description="The full portal with your draft configuration. Links, sign-in and purchases are inactive."
      actions={<><ViewportSwitch value={vp} onChange={setVp} /><GuardBtn reason={why.wl ?? (d.previewed ? 'Already marked as reviewed.' : null)} leftIcon="check" onClick={() => { set({ previewed: true }); toast({ tone: 'success', title: 'Preview marked as reviewed' }); }}>Mark as reviewed</GuardBtn></>}>
      <div className="rounded-card bg-surface-2 p-3 sm:p-5"><div className={cx('mx-auto transition-all', frameWidth(vp))}>
        <div className="mb-2 flex items-center gap-2 rounded-t-control bg-white px-3 py-1.5 text-[12px] text-ink-3 ring-1 ring-line"><Icon name="lock" size={12} /><span className="truncate font-mono">{host}</span><Badge tone="warning" className="ms-auto">Preview</Badge></div>
        <StorefrontView m={m} products={products} portal={{ features: d.features, legal: d.legal, domain: host }} onNav={(t) => toast({ tone: 'info', title: `“${t}” (preview)`, body: 'Links are inactive in the preview.' })} />
      </div></div>
    </SetupFrame>
  );
}

/* ======================= 37 · White-label publication checklist ======================= */
export function PublicationChecklist() {
  const { go, why } = useWl();
  const checks = useChecks();
  const blocking = checks.filter((c) => !c.ok && c.level === 'error'); const warnings = checks.filter((c) => !c.ok && c.level === 'warning');
  const Row = ({ c }: { c: (typeof checks)[number] }) => (
    <li className="flex flex-wrap items-start gap-3 py-3"><Icon name={c.ok ? 'check-circle' : c.level === 'error' ? 'x-circle' : 'alert'} size={18} className={cx('mt-0.5 shrink-0', c.ok ? 'text-success' : c.level === 'error' ? 'text-error' : 'text-warning')} /><div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{c.label}{!c.ok && <span className={cx('ms-2 text-[12px] font-semibold', c.level === 'error' ? 'text-error-700' : 'text-warning-700')}>{c.level === 'error' ? 'Blocking' : 'Warning'}</span>}</p><p className="text-[13px] text-ink-3">{c.msg}</p></div>{!c.ok && <Button size="sm" variant="outline" onClick={() => go({ page: 'wl', view: c.view })}>Fix</Button>}</li>);
  return (
    <SetupFrame step="publish" title="Publication checklist" description="Blocking errors must be fixed before publishing. Warnings can be published with."
      actions={<GuardBtn reason={why.wl ?? (blocking.length ? `${blocking.length} blocking error(s).` : null)} leftIcon="badge-check" onClick={() => go({ page: 'wl', view: 'wl-publish' })}>Continue to publish</GuardBtn>}>
      {blocking.length > 0 ? <Alert tone="error" title="Publishing blocked">{blocking.length} blocking error{blocking.length > 1 ? 's' : ''} to fix.{warnings.length ? ` ${warnings.length} warning(s).` : ''}</Alert> : <Alert tone={warnings.length ? 'warning' : 'success'} title={warnings.length ? 'Ready, with warnings' : 'Ready to publish'}>{warnings.length ? `${warnings.length} warning(s) — you can still publish.` : 'All nine checks pass.'}</Alert>}
      <Panel title={`Checks (${checks.filter((c) => c.ok).length}/${checks.length} passing)`} className="mt-4"><ul className="divide-y divide-line">{[...checks].sort((a, b) => Number(a.ok) - Number(b.ok) || (a.level === 'error' ? -1 : 1)).map((c) => <Row key={c.id} c={c} />)}</ul></Panel>
    </SetupFrame>
  );
}

/* ======================= 38 · White-label publish confirmation ======================= */
export function PublishConfirm() {
  const { wl, setWl, d, domain, go, why, myName, logM, toast, route } = useWl();
  const checks = useChecks();
  const [open, setOpen] = useState(route.dialog === 'publish');
  const [ack, setAck] = useState(false);
  const [done, setDone] = useState<WlVersion | null>(null);
  const blocking = checks.filter((c) => !c.ok && c.level === 'error');
  const next = (wl.versions[0]?.v ?? 0) + 1;
  const host = domain?.status === 'Active' ? domain.host : DEFAULT_URL;
  const publish = () => {
    const v: WlVersion = { v: next, at: NOW, by: myName, summary: 'Theme, navigation and legal updates.', domain: host, branding: `${d.brand.primary} / ${d.brand.accent}, ${d.brand.button} buttons, ${d.brand.font}`, cfg: d };
    setWl((w) => ({ ...w, status: 'Published', versions: [v, ...w.versions] }));
    logM({ kind: 'whitelabel', text: `published white-label portal v${next} (simulated)` });
    setOpen(false); setDone(v); toast({ tone: 'success', title: `Portal v${next} published (simulated)`, body: 'Nothing went live — this is a prototype.' });
  };
  if (done) return (
    <WlGate title="Published">
      <div className="mx-auto max-w-xl rounded-card border border-line bg-surface p-8 text-center shadow-card">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-dark"><Icon name="badge-check" size={28} /></span>
        <h2 className="mt-4 text-[20px] font-semibold">Version v{done.v} recorded (simulated)</h2>
        <p className="mt-2 text-[14px] text-ink-2">In the platform, {done.domain} would now serve this configuration. No portal, domain or certificate was changed. Version v{done.v - 1} is kept in history.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2"><Button onClick={() => go({ page: 'wl', view: 'wl-versions' })}>Version history</Button><Button variant="outline" onClick={() => go({ page: 'wl', view: 'wl-home' })}>White-label overview</Button></div>
      </div>
    </WlGate>
  );
  return (
    <WlGate title="Publish white-label portal">
      <PageHead back={{ label: 'Checklist', onClick: () => go({ page: 'wl', view: 'wl-checklist' }) }} title="Publish white-label portal" description={`Publishing creates version v${next}. Earlier versions are kept and never overwritten.`} />
      {blocking.length > 0 && <div className="mb-4"><Alert tone="error" title="Publishing blocked" action={<Button size="sm" variant="outline" onClick={() => go({ page: 'wl', view: 'wl-checklist' })}>Open checklist</Button>}>{blocking.map((c) => c.label).join(' · ')}</Alert></div>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Summary"><DL rows={[['Portal name', d.portalName], ['Organization', d.orgName], ['Address', host], ['Theme', `${d.brand.primary} · ${d.brand.secondary} · ${d.brand.accent}`], ['Buttons & cards', `${d.brand.button} · ${d.brand.card}`], ['Features', WL_FEATURES.filter((f) => f.available && d.features[f.id]).map((f) => f.label).join(', ')], ['Support', d.legal.supportEmail], ['Disclosures', `${DISCLOSURES.filter((x) => x.mandatory || d.legal.disclosures[x.id]).length} shown (${DISCLOSURES.filter((x) => x.mandatory).length} required by VCS)`], ['New version', `v${next} — replaces v${next - 1} for candidates; v${next - 1} stays in history`]]} /></Panel>
        <Panel title="Publish"><p className="text-[13px] text-ink-2">Candidates would see the new configuration at {host}. Security, checkout and legal notices remain VCS-controlled.</p><div className="mt-4"><GuardBtn reason={why.wl ?? (blocking.length ? 'Fix the blocking checklist items first.' : null)} className="w-full" leftIcon="badge-check" onClick={() => setOpen(true)}>Publish v{next}</GuardBtn></div></Panel>
      </div>
      <Modal open={open && !blocking.length} onClose={() => setOpen(false)} title={`Publish portal v${next}?`} icon="badge-check" tone="brand" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!ack} onClick={publish}>Publish</Button></>}>
        <p className="text-[14px] text-ink-2">Version v{next} becomes the live configuration. v{next - 1} is kept and can be viewed at any time.</p>
        <div className="mt-4"><Checkbox checked={ack} onChange={setAck} label="I confirm this portal uses only my organization’s own name, logo and marks." /></div>
        <p className="mt-3 text-[12px] text-ink-3">{PROTO_M}</p>
      </Modal>
    </WlGate>
  );
}

/* ======================= 39 · White-label version history ======================= */
export function VersionHistory() {
  const { wl, go } = useWl();
  const [view, setView] = useState<WlVersion | null>(null);
  const [vp, setVp] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const m = usePortalModel(view?.cfg);
  return (
    <WlGate title="Version history">
      <PageHead back={{ label: 'White-Label', onClick: () => go({ page: 'wl', view: 'wl-home' }) }} title="White-label version history" description="Every published portal configuration. Versions are read-only and are never overwritten." />
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {!wl.versions.length ? <EmptyState icon="clock" title="Nothing published yet" /> : <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-[14px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Version', 'Published', 'By', 'Changes', 'Domain', 'Branding', ''].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{wl.versions.map((v, i) => <tr key={v.v} className="border-b border-line last:border-0"><td className="px-3 py-2.5 font-semibold">v{v.v}{i === 0 && <Badge tone="brand" className="ms-2">Current</Badge>}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtDT(v.at)}</td><td className="px-3 py-2.5">{v.by}</td><td className="px-3 py-2.5 text-ink-2">{v.summary}</td><td className="px-3 py-2.5 font-mono text-[12px]">{v.domain}</td><td className="px-3 py-2.5 text-[13px] text-ink-2">{v.branding}</td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="outline" leftIcon="eye" onClick={() => setView(v)}>View</Button></td></tr>)}</tbody></table></div>}
      </div>
      <p className="mt-3 text-[12px] text-ink-3">To change the portal, edit the draft and publish a new version.</p>
      <Modal open={!!view} onClose={() => setView(null)} size="lg" title={`Version v${view?.v ?? ''} · read-only`} icon="lock" description={view ? `Published ${fmtDT(view.at)} by ${view.by} · ${view.domain}` : undefined} footer={<Button onClick={() => setView(null)}>Close</Button>}>
        {view && <><div className="mb-3 flex justify-end"><ViewportSwitch value={vp} onChange={setVp} /></div><div className={cx('mx-auto', frameWidth(vp))}><StorefrontView m={m} products={[]} portal={{ features: view.cfg.features, legal: view.cfg.legal, domain: view.domain }} /></div><SimNote>Historical configuration — read-only. It can’t be edited or restored over a newer version.</SimNote></>}
      </Modal>
    </WlGate>
  );
}
