/* VCS · M10 · Academy public storefront — dashboard (19), builder (20), branding (21), navigation (22), content (23) and preview (24).
   Customisation is limited to controlled, reusable sections (no free-form website builder). */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Modal, Select, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { PageHead, Panel, fmtDT } from '@/features/vendor/organization/kit';
import { TAX, taxName } from '@/data/domain/vendorIdentity';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { money } from '@/data/domain/platformFinance';
import { DISCLOSURES, FONTS, PLATFORM_BRAND, PRESETS, SF_KINDS, TODAY, type Brand, type Legal, type NavItem, type Product, type SfContent, type SfKind, type SfSection, type Storefront, type WlFeature } from '@/data/domain/vendorCommerce';
import { Cover, DBadge, PROTO_M, SimNote, ViewportSwitch, WlTabs, brandWarnings, btnRadius, cardStyle, contrast, frameWidth, listPrice, useMk, validHex } from '@/features/vendor/commerce/kit';
import { ChipInput } from '@/features/vendor/commerce/products';

/* ---------------- shared public view (storefront & white-label portal) ---------------- */
export type ViewModel = { name: string; tagline?: string; sections: SfSection[]; nav: NavItem[]; content: SfContent; brand: Brand; featured: string[]; initials: string; verified: boolean };
export function StorefrontView({ m, products, portal, onNav }: { m: ViewModel; products: Product[]; portal?: { features: Record<WlFeature, boolean>; legal: Legal; domain: string }; onNav?: (t: string) => void }) {
  const b = m.brand; const font = FONTS.find((f) => f.id === b.font)?.css ?? 'var(--font-body)';
  const btn: CSSProperties = { background: b.primary, color: '#fff', borderRadius: btnRadius(b) };
  const live = products.filter((p) => p.listing.status === 'Published' && !p.archived);
  const featured = m.featured.map((id) => live.find((p) => p.id === id)).filter(Boolean) as Product[];
  const cats = [...new Set(live.map((p) => p.listing.category))];
  const on = (k: SfKind) => m.sections.some((s) => s.kind === k && s.on);
  const nav = m.nav.filter((n) => n.visible && (!portal || ({ catalog: portal.features.catalog, about: portal.features.about, contact: portal.features.contact } as Record<string, boolean>)[n.target] !== false));
  const H = ({ children }: { children: ReactNode }) => <h3 className="text-[20px] font-semibold tracking-tight @3xl:text-[24px]" style={{ color: b.secondary }}>{children}</h3>;
  const sec = (s: SfSection): ReactNode => {
    if (!s.on) return null;
    switch (s.kind) {
      case 'header': return (
        <header key={s.id} className="sticky top-0 z-10 flex items-center gap-3 border-b border-black/5 bg-white/95 px-4 py-3 backdrop-blur @3xl:px-8">
          {b.logo ? <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-[13px] font-bold text-white" style={{ background: b.primary }}>{m.initials}</span> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-dashed border-line text-[11px] text-ink-3">Logo</span>}
          <span className="min-w-0 truncate text-[15px] font-semibold" style={{ color: b.secondary }}>{m.name}</span>
          <nav aria-label="Storefront navigation" className="ms-auto hidden items-center gap-1 @3xl:flex">{nav.map((n) => <button key={n.id} type="button" onClick={() => onNav?.(n.target)} className={cx('rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-2 hover:bg-black/5 cursor-pointer', focusRing)}>{n.label}</button>)}</nav>
          {portal && <div className="ms-auto flex items-center gap-2 @3xl:ms-2">{portal.features.login && <button type="button" className="hidden rounded-md px-2.5 py-1.5 text-[13px] font-medium @xl:inline-block" style={{ color: b.primary }}>Sign in</button>}{portal.features.register && <button type="button" className="px-3 py-1.5 text-[13px] font-semibold" style={btn}>Register</button>}</div>}
          <button type="button" aria-label="Menu" className={cx('rounded-md p-1.5 text-ink-2 @3xl:hidden', !portal && 'ms-auto')}><Icon name="menu" size={18} /></button>
        </header>);
      case 'hero': return (
        <section key={s.id} className="relative overflow-hidden px-4 py-10 text-white @3xl:px-8 @3xl:py-16" style={{ background: `linear-gradient(135deg, ${b.secondary}, ${b.primary})` }}>
          <div className="relative z-[1] max-w-2xl"><p className="text-[12px] font-semibold uppercase tracking-wider text-white/80">{portal ? 'Practice examinations' : 'Academy on the VCS marketplace'}</p><h2 className="mt-2 text-[26px] font-semibold leading-tight @3xl:text-[36px]">{s.title}</h2><p className="mt-3 text-[15px] text-white/90">{s.body}</p>
            {s.cta && <button type="button" onClick={() => onNav?.('catalog')} className="mt-5 px-4 py-2.5 text-[14px] font-semibold" style={{ background: '#fff', color: b.secondary, borderRadius: btnRadius(b) }}>{s.cta}</button>}</div>
          <Cover id={b.banner} className="absolute -end-10 -top-10 hidden h-64 w-64 rotate-12 opacity-30 @3xl:flex" />
        </section>);
      case 'about': return <section key={s.id} className="px-4 py-8 @3xl:px-8"><H>{s.title}</H><p className="mt-2 max-w-3xl text-[14px] leading-6 text-ink-2">{m.content.about || s.body}</p>{m.content.services && <p className="mt-2 max-w-3xl text-[14px] leading-6 text-ink-2">{m.content.services}</p>}</section>;
      case 'featured': return (
        <section key={s.id} className="px-4 py-8 @3xl:px-8"><H>{s.title}</H>
          {featured.length ? <ul className="mt-4 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">{featured.map((p) => { const lp = listPrice(p); return (
            <li key={p.id} className={cx('flex flex-col overflow-hidden rounded-card', cardStyle(b))}><Cover id={p.listing.images[0] ?? p.image} className="h-24 rounded-none" /><div className="flex flex-1 flex-col p-4"><p className="text-[14px] font-semibold leading-snug">{p.listing.title}</p><p className="mt-1 line-clamp-2 text-[12px] text-ink-3">{p.listing.short}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-3"><span className="text-[16px] font-semibold tabular">{lp.now === 0 ? 'Free' : money(lp.now, p.pricing.currency)}</span><button type="button" className="px-3 py-1.5 text-[12px] font-semibold" style={btn}>View</button></div></div></li>); })}</ul>
            : <p className="mt-3 rounded-card border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-3">No published products selected. Featured products appear once they’re published.</p>}
        </section>);
      case 'categories': return <section key={s.id} className="px-4 py-8 @3xl:px-8"><H>{s.title}</H><ul className="mt-3 flex flex-wrap gap-2">{(cats.length ? cats : ['it-cloud-sec']).map((c) => <li key={c}><button type="button" className="border px-3 py-1.5 text-[13px] font-medium" style={{ borderColor: b.primary, color: b.secondary, borderRadius: btnRadius(b) }}>{taxName(c)}</button></li>)}</ul></section>;
      case 'certs': return <section key={s.id} className="px-4 py-8 @3xl:px-8" style={{ background: b.background }}><H>{s.title}</H><ul className="mt-3 grid gap-2 @xl:grid-cols-3">{(m.content.specializations.length ? m.content.specializations : s.items ?? []).map((c) => <li key={c} className={cx('flex items-center gap-2 rounded-card px-3 py-2.5 text-[14px] font-medium', cardStyle(b))}><Icon name="award" size={16} style={{ color: b.primary }} />{c}</li>)}</ul></section>;
      case 'testimonials': return <section key={s.id} className="px-4 py-8 @3xl:px-8"><H>{s.title}</H><ul className="mt-3 grid gap-3 @xl:grid-cols-2">{(s.items ?? []).map((t) => <li key={t} className={cx('rounded-card p-4 text-[14px] italic text-ink-2', cardStyle(b))}>{t}</li>)}</ul></section>;
      case 'contact': return (
        <section key={s.id} className="px-4 py-8 @3xl:px-8"><H>{s.title}</H><ul className="mt-3 grid gap-2 text-[14px] @xl:grid-cols-3">{[['mail', m.content.email], ['message', m.content.phone], ['clock', m.content.hours]].filter(([, v]) => v).map(([i, v]) => <li key={v} className="flex items-center gap-2 text-ink-2"><Icon name={i as 'mail'} size={16} style={{ color: b.primary }} />{v}</li>)}</ul>
          {portal?.features.support && <button type="button" className="mt-4 px-4 py-2 text-[13px] font-semibold" style={btn}>Contact support</button>}</section>);
      case 'footer': return (
        <footer key={s.id} className="mt-4 px-4 py-6 text-[12px] text-white/85 @3xl:px-8" style={{ background: b.secondary }}>
          <p className="font-semibold text-white">{m.name}</p><p className="mt-1">{m.content.footer}</p>
          {portal ? <ul className="mt-3 space-y-1 border-t border-white/20 pt-3">{DISCLOSURES.filter((d) => d.mandatory || portal.legal.disclosures[d.id]).map((d) => <li key={d.id}>{d.text}</li>)}<li className="flex flex-wrap gap-3 pt-1"><span className="underline">Privacy policy</span><span className="underline">Terms of service</span><span className="underline">Refund policy</span></li></ul>
            : <p className="mt-3 border-t border-white/20 pt-3">Sold on the VCS marketplace. Independent practice material — not affiliated with or endorsed by any certification body. Payments are processed by VCS.</p>}
        </footer>);
    }
  };
  return <div className="@container overflow-hidden rounded-card border border-line bg-white text-ink" style={{ fontFamily: font }}>{m.sections.map(sec)}</div>;
}
export function useStoreModel(): ViewModel {
  const { sf, org } = useMk();
  return { name: org.name, sections: sf.sections, nav: sf.nav, content: sf.content, brand: sf.brand, featured: sf.featured, initials: org.initials, verified: org.vstatus === 'Approved' };
}
export const storeCompletion = (sf: Storefront, products: Product[]) => {
  const live = products.filter((p) => p.listing.status === 'Published' && !p.archived);
  const items = [
    { id: 'logo', label: 'Logo uploaded', ok: sf.brand.logo, req: true, to: 'sf-brand' }, { id: 'banner', label: 'Banner image chosen', ok: !!sf.brand.banner, req: false, to: 'sf-brand' },
    { id: 'colors', label: 'Brand colours pass contrast checks', ok: !brandWarnings(sf.brand).some((w) => w.level === 'error'), req: true, to: 'sf-brand' },
    { id: 'about', label: 'About text (80+ characters)', ok: sf.content.about.length >= 80, req: true, to: 'sf-content' }, { id: 'contact', label: 'Support email', ok: /^\S+@\S+\.\S+$/.test(sf.content.email), req: true, to: 'sf-content' },
    { id: 'featured', label: 'At least one featured product is published', ok: sf.featured.some((id) => live.some((p) => p.id === id)), req: false, to: 'sf-builder' },
    { id: 'nav', label: 'Navigation has a visible catalogue link', ok: sf.nav.some((n) => n.visible && n.target === 'catalog'), req: false, to: 'sf-nav' },
  ];
  return { items, pct: Math.round((items.filter((i) => i.ok).length / items.length) * 100), blocking: items.filter((i) => i.req && !i.ok) };
};

/* ======================= 19 · Storefront dashboard ======================= */
export function StorefrontDashboard() {
  const { sf, setSf, products, domains, go, why, can, toast, logM, myName, sfOrg, org, route } = useMk();
  const [confirm, setConfirm] = useState(route.dialog === 'publish-sf');
  if (!sfOrg) return <><PageHead title="Storefront" /><EmptyState icon="layout" title={`${org.name} hasn’t set up a storefront`} body="This prototype’s storefront sample belongs to Northwind Certification Co." /></>;
  const c = storeCompletion(sf, products);
  const primary = domains.find((d) => d.primary);
  const live = products.filter((p) => p.listing.status === 'Published' && !p.archived).length;
  const pendingL = products.filter((p) => ['Submitted', 'Under Review'].includes(p.listing.status)).length;
  const publish = () => { setSf((s) => ({ ...s, status: 'Published', lastPublished: `${TODAY}T11:40`, publishedBy: myName })); logM({ kind: 'storefront', text: 'published storefront changes (simulated)' }); setConfirm(false); toast({ tone: 'success', title: 'Storefront changes published (simulated)', body: 'Your public Academy page wasn’t changed — this is a prototype.' }); };
  return (
    <div>
      <PageHead title="Storefront" description="Your Academy page inside the VCS marketplace, built from controlled sections. Products appear here once their listing is published."
        actions={<><Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'wl', view: 'sf-preview' })}>Preview storefront</Button><GuardBtn reason={!can.publish ? why.publish : c.blocking.length ? `${c.blocking.length} required item(s) incomplete.` : sf.status === 'Published' ? 'No unpublished changes.' : null} leftIcon="badge-check" onClick={() => setConfirm(true)}>Publish changes</GuardBtn></>} />
      <WlTabs value="sf-builder" />
      {c.blocking.length > 0 && <div className="mb-4"><Alert tone="warning" title="Storefront incomplete">Complete {c.blocking.map((b) => b.label.toLowerCase()).join(', ')} before publishing changes.</Alert></div>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Storefront status" value={sf.status} icon="layout" tone={sf.status === 'Published' ? 'success' : 'warning'} hint={sf.lastPublished ? `Last published ${fmtDT(sf.lastPublished)}` : 'Never published'} />
        <KpiTile label="Brand completion" value={`${c.pct}%`} icon="palette" tone={c.pct === 100 ? 'success' : 'info'} onClick={() => go({ page: 'wl', view: 'sf-brand' })} />
        <KpiTile label="Published products" value={live} icon="badge-check" tone="brand" onClick={() => go({ page: 'mk', view: 'list', filter: { status: 'Published' } })} />
        <KpiTile label="Pending listings" value={pendingL} icon="eye" tone="info" onClick={() => go({ page: 'mk', view: 'listing-list', filter: { status: 'Under Review' } })} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Storefront details"><DL cols={1} rows={[['Storefront URL (preview)', <span className="break-all font-mono text-[13px]">vcs-marketplace.example/Academies/{sf.slug}</span>], ['Domain status', primary ? <span className="inline-flex flex-wrap items-center gap-2">{primary.host}<DBadge s={primary.status} /></span> : 'Default VCS address only'], ['Last published', sf.lastPublished ? `${fmtDT(sf.lastPublished)} · ${sf.publishedBy}` : 'Never'], ['Changes', sf.status === 'Draft changes' ? 'Unpublished changes to branding and sections' : 'Up to date']]} /></Panel>
        <Panel title="Completion">
          <ul className="space-y-2">{c.items.map((i) => <li key={i.id} className="flex items-center justify-between gap-2 text-[14px]"><span className="flex items-center gap-2"><Icon name={i.ok ? 'check-circle' : i.req ? 'x-circle' : 'alert'} size={16} className={i.ok ? 'text-success' : i.req ? 'text-error' : 'text-warning'} />{i.label}{!i.ok && i.req && <span className="text-[12px] font-semibold text-error-700">Required</span>}</span>{!i.ok && <Button size="sm" variant="ghost" onClick={() => go({ page: 'wl', view: i.to })}>Fix</Button>}</li>)}</ul>
        </Panel>
      </div>
      <Panel title="Quick actions" className="mt-4"><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{([['layout', 'Customize storefront', 'sf-builder'], ['eye', 'Preview storefront', 'sf-preview'], ['palette', 'Manage branding', 'sf-brand'], ['globe', 'Configure domain', 'domains']] as const).map(([i, l, v]) => <Button key={v} variant="outline" leftIcon={i} onClick={() => go({ page: 'wl', view: v })}>{l}</Button>)}</div></Panel>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Publish storefront changes?" icon="badge-check" tone="brand" footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={publish}>Publish changes</Button></>}>
        <p className="text-[14px] text-ink-2">Your branding, sections, navigation and content changes replace the current storefront. Only products with a published listing are shown. The previous version stays in history.</p><p className="mt-3 text-[12px] text-ink-3">{PROTO_M}</p>
      </Modal>
    </div>
  );
}

/* ======================= 20 · Storefront builder ======================= */
export function StorefrontBuilder() {
  const { sf, setSf, products, why, sfOrg, go, toast } = useMk();
  const [sel, setSel] = useState(sf.sections[1]?.id ?? '');
  const [vp, setVp] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [add, setAdd] = useState(false);
  const [rm, setRm] = useState<SfSection | null>(null);
  const m = useStoreModel();
  if (!sfOrg) return <StorefrontDashboard />;
  const lock = why.edit;
  const S = sf.sections; const cur = S.find((s) => s.id === sel);
  const setS = (f: (s: SfSection[]) => SfSection[]) => setSf((x) => ({ ...x, sections: f(x.sections), status: 'Draft changes' }));
  const patch = (id: string, f: Partial<SfSection>) => setS((xs) => xs.map((s) => (s.id === id ? { ...s, ...f } : s)));
  const move = (i: number, d: -1 | 1) => setS((xs) => { const j = i + d; if (j < 1 || j > xs.length - 2) return xs; const c = [...xs]; [c[i], c[j]] = [c[j], c[i]]; return c; });
  const live = products.filter((p) => p.listing.status === 'Published' && !p.archived);
  const missing = SF_KINDS.filter((k) => !k.required && !S.some((s) => s.kind === k.kind));
  return (
    <div>
      <PageHead back={{ label: 'Storefront', onClick: () => go({ page: 'wl', view: 'sf-home' }) }} title="Storefront builder" description="Add, remove, reorder and edit controlled sections. The header and footer are required and stay first and last." actions={<Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'wl', view: 'sf-preview' })}>Full preview</Button>} />
      {lock && <div className="mb-4"><Alert tone="info" title="View only">{lock}</Alert></div>}
      <div className="grid gap-4 2xl:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
        <fieldset disabled={!!lock} className="min-w-0 space-y-4">
          <Panel title={`Sections (${S.length})`} pad={false} actions={<Button size="sm" variant="outline" leftIcon="plus" disabled={!missing.length} onClick={() => setAdd(true)}>Add section</Button>}>
            <ol className="divide-y divide-line">{S.map((s, i) => { const k = SF_KINDS.find((x) => x.kind === s.kind)!; const fixed = k.required; return (
              <li key={s.id} className={cx('flex items-center gap-2 px-3 py-2', sel === s.id && 'bg-brand-50')}>
                <button type="button" onClick={() => setSel(s.id)} className={cx('flex min-w-0 flex-1 items-center gap-2 rounded text-start cursor-pointer', focusRing)}><Icon name={k.icon} size={16} className={s.on ? 'text-brand-dark' : 'text-ink-3'} /><span className={cx('min-w-0 truncate text-[14px]', !s.on && 'text-ink-3 line-through')}>{k.label}</span>{fixed && <Badge tone="neutral">Required</Badge>}</button>
                {!fixed && <><Button type="button" size="sm" variant="ghost" aria-label={`Move ${k.label} up`} disabled={i <= 1} onClick={() => move(i, -1)}><Icon name="arrow-up" size={14} /></Button><Button type="button" size="sm" variant="ghost" aria-label={`Move ${k.label} down`} disabled={i >= S.length - 2} onClick={() => move(i, 1)}><Icon name="arrow-down" size={14} /></Button>
                  <Toggle size="sm" checked={s.on} onChange={(v) => patch(s.id, { on: v })} label={<span className="sr-only">Show {k.label}</span>} /><Button type="button" size="sm" variant="ghost" aria-label={`Remove ${k.label}`} onClick={() => setRm(s)}><Icon name="trash" size={14} /></Button></>}
              </li>); })}</ol>
          </Panel>
          {cur && <Panel title={`Edit · ${SF_KINDS.find((x) => x.kind === cur.kind)!.label}`}>
            <div className="space-y-3">
              {cur.kind !== 'footer' && cur.kind !== 'header' && <Field label="Heading" htmlFor="sb-title" hint={`${cur.title.length}/70`} error={!cur.title.trim() ? 'A heading is required.' : cur.title.length > 70 ? 'Too long.' : ''}><TextInput id="sb-title" value={cur.title} onChange={(e) => patch(cur.id, { title: e.target.value })} /></Field>}
              {cur.kind === 'hero' && <><Field label="Introduction" htmlFor="sb-body" hint={`${cur.body.length}/220`}><Textarea id="sb-body" rows={3} value={cur.body} onChange={(e) => patch(cur.id, { body: e.target.value })} /></Field><Field label="Button label" htmlFor="sb-cta"><TextInput id="sb-cta" value={cur.cta ?? ''} onChange={(e) => patch(cur.id, { cta: e.target.value })} /></Field></>}
              {cur.kind === 'featured' && <Field label="Featured products (up to 4)" hint="Only products with a published listing are shown publicly."><ul className="space-y-1.5">{products.filter((p) => !p.archived).map((p) => { const onF = sf.featured.includes(p.id); const pub = live.includes(p); return <li key={p.id}><label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={onF} disabled={!onF && sf.featured.length >= 4} onChange={() => setSf((x) => ({ ...x, status: 'Draft changes', featured: onF ? x.featured.filter((i) => i !== p.id) : [...x.featured, p.id] }))} /><span className="min-w-0 truncate">{p.id} · {p.name}</span>{!pub && <Badge tone="neutral">Not published</Badge>}</label></li>; })}</ul></Field>}
              {(cur.kind === 'certs' || cur.kind === 'testimonials') && <Field label={cur.kind === 'certs' ? 'Items (from Content › Specializations)' : 'Quotes'} hint={cur.kind === 'testimonials' ? 'Only use quotes you have permission to publish.' : undefined}>{cur.kind === 'certs' ? <p className="text-[13px] text-ink-2">{sf.content.specializations.join(', ')} <Button type="button" size="sm" variant="ghost" onClick={() => go({ page: 'wl', view: 'sf-content' })}>Edit</Button></p> : <Textarea rows={3} value={(cur.items ?? []).join('\n')} onChange={(e) => patch(cur.id, { items: e.target.value.split('\n').filter(Boolean) })} />}</Field>}
              {(cur.kind === 'about' || cur.kind === 'contact' || cur.kind === 'footer' || cur.kind === 'header') && <p className="text-[13px] text-ink-2">{cur.kind === 'header' ? 'Uses your logo, organization name and navigation.' : 'Text comes from Content management.'} <Button type="button" size="sm" variant="ghost" onClick={() => go({ page: 'wl', view: cur.kind === 'header' ? 'sf-nav' : 'sf-content' })}>Open</Button></p>}
              {cur.kind === 'categories' && <p className="text-[13px] text-ink-2">Shows the marketplace categories of your published products automatically.</p>}
            </div>
          </Panel>}
          <SimNote>Changes are kept in this prototype session only. Use Publish changes on the storefront overview.</SimNote>
        </fieldset>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-medium text-ink-2">Live preview</p><ViewportSwitch value={vp} onChange={setVp} /></div>
          <div className="rounded-card bg-surface-2 p-3"><div className={cx('mx-auto transition-all', frameWidth(vp))}><StorefrontView m={m} products={products} onNav={() => toast({ tone: 'info', title: 'Preview only', body: 'Navigation is inactive in the preview.' })} /></div></div>
        </div>
      </div>
      <Modal open={add} onClose={() => setAdd(false)} title="Add a section" icon="plus" tone="brand" footer={<Button variant="outline" onClick={() => setAdd(false)}>Close</Button>}>
        <ul className="grid gap-2 sm:grid-cols-2">{missing.map((k) => <li key={k.kind}><button type="button" onClick={() => { const id = `sf-${Date.now() % 10000}`; setS((xs) => [...xs.slice(0, -1), { id, kind: k.kind, on: true, title: k.label, body: '', items: [] }, xs[xs.length - 1]]); setSel(id); setAdd(false); }} className={cx('flex w-full items-start gap-3 rounded-control border border-line p-3 text-start hover:border-brand-200 hover:bg-brand-50 cursor-pointer', focusRing)}><Icon name={k.icon} size={18} className="mt-0.5 text-brand-dark" /><span><b className="block text-[14px]">{k.label}</b><span className="text-[12px] text-ink-3">{k.desc}</span></span></button></li>)}</ul>
      </Modal>
      <Modal open={!!rm} onClose={() => setRm(null)} title="Remove this section?" icon="trash" tone="warning" footer={<><Button variant="outline" onClick={() => setRm(null)}>Cancel</Button><Button variant="destructive" onClick={() => { if (rm) setS((xs) => xs.filter((s) => s.id !== rm.id)); setRm(null); }}>Remove</Button></>}>
        <p className="text-[14px] text-ink-2">You can add it again later from the section library. To hide it temporarily, switch it off instead.</p>
      </Modal>
    </div>
  );
}

/* ======================= 21 · Storefront branding ======================= */
export function ColorField({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <Field label={label} htmlFor={id} hint={hint} error={!validHex(value) ? 'Use a hex value like #0F766E.' : ''}>
      <div className="flex items-center gap-2"><input type="color" aria-label={`${label} picker`} value={validHex(value) && value.length === 7 ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-10 w-12 shrink-0 cursor-pointer rounded-control border border-line bg-surface p-1" /><TextInput id={id} value={value} onChange={(e) => onChange(e.target.value)} invalid={!validHex(value)} className="font-mono" /></div>
    </Field>
  );
}
export function BrandForm({ b, set, extended }: { b: Brand; set: (f: Partial<Brand>) => void; extended?: boolean }) {
  const ws = brandWarnings(b);
  return (
    <div className="space-y-4">
      <Panel title="Logo, favicon & banner">
        <div className="grid gap-4 md:grid-cols-3">
          <div><p className="mb-1.5 text-[14px] font-medium">Organization logo</p><div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-control text-[14px] font-bold text-white" style={{ background: b.logo ? b.primary : '#CBD5E1' }}>{b.logo ? 'NC' : '—'}</span><Button type="button" size="sm" variant="outline" onClick={() => set({ logo: !b.logo })}>{b.logo ? 'Remove' : 'Upload (simulated)'}</Button></div><p className="mt-1 text-[12px] text-ink-3">PNG or SVG you own. Uses your verified organization name.</p></div>
          <div><p className="mb-1.5 text-[14px] font-medium">Favicon</p><div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: b.favicon ? b.primary : '#CBD5E1' }}>{b.favicon ? 'N' : '—'}</span><Button type="button" size="sm" variant="outline" onClick={() => set({ favicon: !b.favicon })}>{b.favicon ? 'Remove' : 'Upload (simulated)'}</Button></div></div>
          <div><p className="mb-1.5 text-[14px] font-medium">Banner image</p><div className="flex flex-wrap gap-1.5">{['cover-key', 'cover-shield', 'cover-layers', 'cover-lock', 'cover-server'].map((c) => <button type="button" key={c} aria-label={c} aria-pressed={b.banner === c} onClick={() => set({ banner: c })} className={cx('rounded p-0.5 cursor-pointer', focusRing, b.banner === c ? 'ring-2 ring-brand' : 'ring-1 ring-line')}><Cover id={c} className="h-8 w-10" compact /></button>)}</div></div>
        </div>
      </Panel>
      <Panel title="Colours" actions={<Button type="button" size="sm" variant="ghost" leftIcon="refresh" onClick={() => set({ ...PLATFORM_BRAND, logo: b.logo, favicon: b.favicon })}>Reset to platform defaults</Button>}>
        <div className="mb-4 flex flex-wrap gap-2">{PRESETS.map((p) => <button type="button" key={p.id} onClick={() => set({ ...p.b, preset: p.id })} aria-pressed={b.preset === p.id} className={cx('flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] cursor-pointer', focusRing, b.preset === p.id ? 'border-brand bg-brand-50' : 'border-line')}><span className="flex">{[p.b.primary, p.b.secondary, p.b.accent].map((c) => <span key={c} className="-ms-1 h-4 w-4 rounded-full border-2 border-white first:ms-0" style={{ background: c }} />)}</span>{p.label}</button>)}</div>
        <div className="grid gap-4 md:grid-cols-2">
          <ColorField id="br-pri" label="Primary colour" value={b.primary} onChange={(v) => set({ primary: v, preset: 'custom' })} hint={`Buttons · ${contrast(b.primary, '#FFFFFF')}:1 with white text`} />
          <ColorField id="br-sec" label="Secondary colour" value={b.secondary} onChange={(v) => set({ secondary: v, preset: 'custom' })} hint="Headings, hero and footer" />
          <ColorField id="br-acc" label="Accent colour" value={b.accent} onChange={(v) => set({ accent: v, preset: 'custom' })} hint="Decoration and highlights" />
          {extended && <ColorField id="br-bg" label="Background" value={b.background} onChange={(v) => set({ background: v, preset: 'custom' })} hint="Section backgrounds" />}
        </div>
      </Panel>
      <Panel title="Buttons & typography">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Button style"><div role="radiogroup" aria-label="Button style" className="flex flex-wrap gap-2">{(['rounded', 'pill', 'square'] as const).map((s) => <button type="button" key={s} role="radio" aria-checked={b.button === s} onClick={() => set({ button: s })} className={cx('border px-3 py-1.5 text-[13px] font-semibold capitalize cursor-pointer', focusRing, b.button === s ? 'ring-2 ring-brand ring-offset-1' : '')} style={{ background: b.primary, color: '#fff', borderRadius: btnRadius({ ...b, button: s }) }}>{s}</button>)}</div></Field>
          <Field label="Typography" htmlFor="br-font" hint="Supported fonts only. The preview uses the closest installed font."><Select id="br-font" value={b.font} onChange={(v) => set({ font: v })} options={FONTS.map((f) => ({ value: f.id, label: f.label }))} /></Field>
          {extended && <Field label="Card style"><div role="radiogroup" aria-label="Card style" className="flex flex-wrap gap-2">{(['elevated', 'outlined', 'flat'] as const).map((s) => <button type="button" key={s} role="radio" aria-checked={b.card === s} onClick={() => set({ card: s })} className={cx('rounded-card px-3 py-2 text-[13px] capitalize cursor-pointer', focusRing, cardStyle({ ...b, card: s }), b.card === s && 'ring-2 ring-brand')}>{s}</button>)}</div></Field>}
        </div>
      </Panel>
      <Panel title="Accessibility & contrast">
        {ws.length ? <ul className="space-y-2">{ws.map((w) => <li key={w.msg} className="flex gap-2 text-[13px]"><Icon name={w.level === 'error' ? 'x-circle' : 'alert'} size={16} className={cx('mt-0.5 shrink-0', w.level === 'error' ? 'text-error' : 'text-warning')} /><span>{w.msg}{w.level === 'error' && <b className="ms-1 text-error-700">Blocks publishing.</b>}</span></li>)}</ul> : <p className="flex items-center gap-2 text-[14px] text-success-700"><Icon name="check-circle" size={16} />All colour pairs meet WCAG AA.</p>}
      </Panel>
    </div>
  );
}
export const BrandRules = () => (
  <Panel title="Branding rules">
    <ul className="space-y-2 text-[13px] text-ink-2">
      <li className="flex gap-2"><Icon name="shield" size={15} className="mt-0.5 shrink-0 text-brand-dark" />Branding can’t hide or override VCS security, checkout or legal notices.</li>
      <li className="flex gap-2"><Icon name="lock" size={15} className="mt-0.5 shrink-0 text-brand-dark" />Required platform disclosures always appear in the footer.</li>
      <li className="flex gap-2"><Icon name="badge-check" size={15} className="mt-0.5 shrink-0 text-brand-dark" />Use only your own name, logo and marks. Imitating another organization or a certification body isn’t allowed.</li>
      <li className="flex gap-2"><Icon name="layout" size={15} className="mt-0.5 shrink-0 text-brand-dark" />Layout, navigation patterns and accessibility stay consistent with VCS.</li>
    </ul>
  </Panel>
);
export function StorefrontBranding() {
  const { sf, setSf, why, sfOrg, go, org } = useMk();
  const [vp, setVp] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const m = useStoreModel();
  if (!sfOrg) return <StorefrontDashboard />;
  const set = (f: Partial<Brand>) => setSf((x) => ({ ...x, status: 'Draft changes', brand: { ...x.brand, ...f } }));
  return (
    <div>
      <PageHead back={{ label: 'Storefront', onClick: () => go({ page: 'wl', view: 'sf-home' }) }} title="Storefront branding" description={`Logo, colours, buttons and typography for ${org.name.replace(/\.$/, '')}’s storefront.`} />
      <WlTabs value="sf-brand" />
      {why.edit && <div className="mb-4"><Alert tone="info" title="View only">{why.edit}</Alert></div>}
      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <fieldset disabled={!!why.edit} className="min-w-0 space-y-4"><BrandForm b={sf.brand} set={set} /><BrandRules /></fieldset>
        <div className="min-w-0 2xl:sticky 2xl:top-4 2xl:self-start"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-medium text-ink-2">Preview</p><ViewportSwitch value={vp} onChange={setVp} /></div><div className="rounded-card bg-surface-2 p-3"><div className={cx('mx-auto', frameWidth(vp))}><StorefrontView m={{ ...m, sections: m.sections.filter((s) => ['header', 'hero', 'featured', 'footer'].includes(s.kind)) }} products={useMk().products} /></div></div></div>
      </div>
    </div>
  );
}

/* ======================= 22 · Storefront navigation ======================= */
export function NavEditor({ nav, set }: { nav: NavItem[]; set: (n: NavItem[]) => void }) {
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= nav.length) return; const c = [...nav]; [c[i], c[j]] = [c[j], c[i]]; set(c); };
  const cats = TAX.filter((t) => t.kind === 'subcategory' || t.kind === 'category').map((t) => ({ value: t.id, label: t.name }));
  return (
    <div className="space-y-2">
      {nav.map((n, i) => (
        <div key={n.id} className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface p-2">
          <span className="w-6 text-center text-[12px] font-semibold text-ink-3">{i + 1}</span>
          <div className="min-w-[140px] flex-1"><TextInput aria-label={`Menu label ${i + 1}`} value={n.label} invalid={!n.label.trim() || n.label.length > 24} onChange={(e) => set(nav.map((x) => (x.id === n.id ? { ...x, label: e.target.value } : x)))} /></div>
          <div className="w-[170px] max-w-full"><Select value={n.target} onChange={(v) => set(nav.map((x) => (x.id === n.id ? { ...x, target: v as NavItem['target'] } : x)))} options={[{ value: 'home', label: 'Home' }, { value: 'catalog', label: 'Product catalogue' }, { value: 'category', label: 'Product category' }, { value: 'about', label: 'About page' }, { value: 'contact', label: 'Contact page' }, { value: 'faq', label: 'FAQ' }]} /></div>
          {n.target === 'category' && <div className="w-[170px] max-w-full"><Select value={n.category ?? null} onChange={(v) => set(nav.map((x) => (x.id === n.id ? { ...x, category: v } : x)))} options={cats} placeholder="Category…" /></div>}
          <Toggle size="sm" checked={n.visible} onChange={(v) => set(nav.map((x) => (x.id === n.id ? { ...x, visible: v } : x)))} label={<span className="text-[12px]">{n.visible ? 'Visible' : 'Hidden'}</span>} />
          <div className="ms-auto flex"><Button type="button" size="sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="arrow-up" size={14} /></Button><Button type="button" size="sm" variant="ghost" aria-label="Move down" disabled={i === nav.length - 1} onClick={() => move(i, 1)}><Icon name="arrow-down" size={14} /></Button><Button type="button" size="sm" variant="ghost" aria-label={`Remove ${n.label}`} disabled={n.target === 'home'} onClick={() => set(nav.filter((x) => x.id !== n.id))}><Icon name="trash" size={14} /></Button></div>
        </div>))}
      {nav.length < 8 && <Button type="button" size="sm" variant="outline" leftIcon="plus" onClick={() => set([...nav, { id: `n${Date.now() % 10000}`, label: 'New link', target: 'catalog', visible: true }])}>Add menu item</Button>}
      {nav.some((n) => !n.label.trim() || n.label.length > 24) && <p className="text-[12px] text-error-700">Menu labels need 1–24 characters.</p>}
    </div>
  );
}
export function StorefrontNavigation() {
  const { sf, setSf, why, sfOrg, go, products } = useMk();
  const m = useStoreModel();
  if (!sfOrg) return <StorefrontDashboard />;
  return (
    <div>
      <PageHead back={{ label: 'Storefront', onClick: () => go({ page: 'wl', view: 'sf-home' }) }} title="Storefront navigation" description="Menu items, labels, order and visibility. Up to eight items; Home can’t be removed." />
      {why.edit && <div className="mb-4"><Alert tone="info" title="View only">{why.edit}</Alert></div>}
      <fieldset disabled={!!why.edit} className="min-w-0"><Panel title="Menu items"><NavEditor nav={sf.nav} set={(n) => setSf((x) => ({ ...x, nav: n, status: 'Draft changes' }))} /></Panel></fieldset>
      <Panel title="Navigation preview" className="mt-4"><div className="max-w-full overflow-hidden"><StorefrontView m={{ ...m, sections: m.sections.filter((s) => s.kind === 'header') }} products={products} /></div><p className="mt-2 text-[12px] text-ink-3">On small screens the menu collapses behind the menu button.</p></Panel>
    </div>
  );
}

/* ======================= 23 · Storefront content ======================= */
const LIM: Record<string, [number, number]> = { intro: [40, 220], about: [80, 900], services: [0, 400], footer: [10, 200] };
export function StorefrontContent() {
  const { sf, setSf, why, sfOrg, go, toast } = useMk();
  if (!sfOrg) return <StorefrontDashboard />;
  const c = sf.content;
  const set = (f: Partial<SfContent>) => setSf((x) => ({ ...x, content: { ...x.content, ...f }, status: 'Draft changes' }));
  const len = (k: keyof typeof LIM, v: string) => { const [a, b] = LIM[k]; return { hint: `${v.length}/${b}${a ? ` · at least ${a}` : ''}`, error: v.length > b ? `Keep it under ${b} characters.` : a && v.length < a ? `Add at least ${a - v.length} more characters.` : '' }; };
  const emailErr = !/^\S+@\S+\.\S+$/.test(c.email) ? 'Enter a valid email address.' : '';
  const errors = [...(['intro', 'about', 'services', 'footer'] as const).map((k) => len(k, c[k]).error), emailErr].filter(Boolean);
  return (
    <div>
      <PageHead back={{ label: 'Storefront', onClick: () => go({ page: 'wl', view: 'sf-home' }) }} title="Storefront content" description="Text used across your storefront sections. Some fields start from your organization profile (Milestone 7)." />
      {why.edit && <div className="mb-4"><Alert tone="info" title="View only">{why.edit}</Alert></div>}
      <fieldset disabled={!!why.edit} className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel title="Introduction & about">
          <div className="space-y-4">
            <Field label="Academy introduction" htmlFor="sc-intro" {...len('intro', c.intro)}><Textarea id="sc-intro" rows={2} value={c.intro} onChange={(e) => set({ intro: e.target.value })} /></Field>
            <Field label="About section" htmlFor="sc-about" {...len('about', c.about)}><Textarea id="sc-about" rows={5} value={c.about} onChange={(e) => set({ about: e.target.value })} /></Field>
            <Field label="Service description" htmlFor="sc-svc" optional {...len('services', c.services)}><Textarea id="sc-svc" rows={3} value={c.services} onChange={(e) => set({ services: e.target.value })} /></Field>
            <Field label="Specializations" htmlFor="sc-spec" hint="Up to 6."><ChipInput id="sc-spec" value={c.specializations} max={6} onChange={(v) => set({ specializations: v })} placeholder="Add a specialization" /></Field>
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Contact details"><div className="grid gap-4 md:grid-cols-2">
            <Field label="Support email" htmlFor="sc-email" required error={emailErr}><TextInput id="sc-email" type="email" value={c.email} invalid={!!emailErr} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="sc-phone" optional><TextInput id="sc-phone" value={c.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field label="Support hours" htmlFor="sc-hours" optional className="md:col-span-2"><TextInput id="sc-hours" value={c.hours} onChange={(e) => set({ hours: e.target.value })} /></Field></div></Panel>
          <Panel title="FAQ"><ul className="space-y-2">{c.faq.map((f, i) => <li key={i} className="grid gap-2 md:grid-cols-2"><TextInput aria-label={`FAQ question ${i + 1}`} value={f.q} onChange={(e) => set({ faq: c.faq.map((x, k) => (k === i ? { ...x, q: e.target.value } : x)) })} /><TextInput aria-label={`FAQ answer ${i + 1}`} value={f.a} onChange={(e) => set({ faq: c.faq.map((x, k) => (k === i ? { ...x, a: e.target.value } : x)) })} /></li>)}</ul>
            <Button type="button" size="sm" variant="outline" leftIcon="plus" className="mt-2" onClick={() => set({ faq: [...c.faq, { q: '', a: '' }] })}>Add question</Button></Panel>
          <Panel title="Footer"><Field label="Footer text" htmlFor="sc-foot" {...len('footer', c.footer)}><TextInput id="sc-foot" value={c.footer} onChange={(e) => set({ footer: e.target.value })} /></Field><p className="mt-2 text-[12px] text-ink-3">VCS adds the required marketplace disclosures after your footer text. They can’t be removed.</p></Panel>
          {errors.length ? <Alert tone="warning" title={`${errors.length} field${errors.length > 1 ? 's' : ''} need attention`}>{errors.join(' ')}</Alert> : <Alert tone="success" title="Content looks good">All fields are within the recommended lengths.</Alert>}
          <Button leftIcon="check" disabled={errors.length > 0} onClick={() => toast({ tone: 'success', title: 'Content saved (simulated)', body: `Publish changes from the storefront overview. ${PROTO_M}` })}>Save content</Button>
        </div>
      </fieldset>
    </div>
  );
}

/* ======================= 24 · Storefront preview ======================= */
export function StorefrontPreview() {
  const { sfOrg, products, go, toast, sf } = useMk();
  const [vp, setVp] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const m = useStoreModel();
  if (!sfOrg) return <StorefrontDashboard />;
  return (
    <div>
      <PageHead back={{ label: 'Storefront', onClick: () => go({ page: 'wl', view: 'sf-home' }) }} title="Storefront preview" meta={<Badge tone="warning">Preview · {sf.status === 'Published' ? 'matches published version' : 'includes unpublished changes'}</Badge>} description="How candidates see your Academy storefront in the VCS marketplace. Links and purchase buttons are inactive." actions={<ViewportSwitch value={vp} onChange={setVp} />} />
      <div className="rounded-card bg-surface-2 p-3 sm:p-5"><div className={cx('mx-auto transition-all', frameWidth(vp))}>
        <div className="mb-2 flex items-center gap-2 rounded-t-control bg-white px-3 py-1.5 text-[12px] text-ink-3 ring-1 ring-line"><Icon name="lock" size={12} /><span className="truncate font-mono">vcs-marketplace.example/Academies/{sf.slug}</span></div>
        <StorefrontView m={m} products={products} onNav={(t) => toast({ tone: 'info', title: `“${t}” link (preview)`, body: 'Navigation is inactive in the preview.' })} />
      </div></div>
    </div>
  );
}
