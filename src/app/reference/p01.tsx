/* Page 1 · Global Design System — VCS Theme C (Teal & Emerald), Balanced Enterprise, Light */
import { useMemo, useState } from 'react';
import { Icon, iconNames, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Card, SearchField, Tabs, cx, focusRing, useToasts, ToastViewport } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';

type Tok = { name: string; css: string; tw: string; hex: string; role: string };
const PALETTE: { group: string; items: Tok[] }[] = [
  { group: 'Brand', items: [
    { name: 'Primary', css: '--vcs-primary', tw: 'brand', hex: '#0D9488', role: 'Primary actions, active states, focus accents' },
    { name: 'Primary Hover', css: '--vcs-primary-hover', tw: 'brand-hover', hex: '#0F766E', role: 'Hover state of primary actions' },
    { name: 'Primary Dark', css: '--vcs-primary-dark', tw: 'brand-dark', hex: '#0F766E', role: 'Pressed state; teal text & links on white' },
    { name: 'Accent', css: '--vcs-accent', tw: 'brand-accent', hex: '#14B8A6', role: 'Focus rings, highlights, charts, indicators' },
  ] },
  { group: 'Status', items: [
    { name: 'Success', css: '--vcs-success', tw: 'success', hex: '#16A34A', role: 'Passed, published, active, verified' },
    { name: 'Warning', css: '--vcs-warning', tw: 'warning', hex: '#D97706', role: 'Pending, expiring, needs attention' },
    { name: 'Error', css: '--vcs-error', tw: 'error', hex: '#DC2626', role: 'Failed, rejected, destructive, validation' },
    { name: 'Information', css: '--vcs-info', tw: 'info', hex: '#0284C7', role: 'Neutral notices, in-progress, tips' },
  ] },
  { group: 'Surfaces', items: [
    { name: 'App Background', css: '--vcs-app-bg', tw: 'app', hex: '#F0FDFA', role: 'Canvas behind all pages' },
    { name: 'Main Surface', css: '--vcs-surface', tw: 'surface', hex: '#FFFFFF', role: 'Cards, tables, dialogs, top bar' },
    { name: 'Secondary Surface', css: '--vcs-surface-2', tw: 'surface-2', hex: '#F8FAFC', role: 'Table headers, footers, hover rows, wells' },
    { name: 'Border', css: '--vcs-border', tw: 'line', hex: '#E2E8F0', role: 'Dividers, card & input outlines' },
  ] },
  { group: 'Text', items: [
    { name: 'Primary Text', css: '--vcs-text', tw: 'ink', hex: '#0F172A', role: 'Headings, body, values' },
    { name: 'Secondary Text', css: '--vcs-text-2', tw: 'ink-2', hex: '#475569', role: 'Supporting copy, descriptions' },
    { name: 'Muted Text', css: '--vcs-text-muted', tw: 'ink-3', hex: '#64748B', role: 'Captions, placeholders, metadata' },
  ] },
  { group: 'Navigation', items: [
    { name: 'Sidebar Background', css: '--vcs-sidebar-bg', tw: 'nav', hex: '#064E4B', role: 'Deep teal sidebar in every portal' },
    { name: 'Sidebar Text', css: '--vcs-sidebar-text', tw: 'nav-text', hex: '#F0FDFA', role: 'Sidebar labels and icons' },
    { name: 'Sidebar Active', css: '--vcs-sidebar-active', tw: 'nav-active', hex: '#0F766E', role: 'Active navigation item fill (Primary Dark, AA with white text)' },
  ] },
];

/* WCAG relative-luminance contrast, computed rather than guessed */
const lum = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const isLight = (hex: string) => lum(hex) > 0.4;

const SEMANTIC = [
  ['color.action.primary', 'brand', '#0D9488', 'Primary button fill, selected tab, checkbox on'],
  ['color.action.primary.hover', 'brand-hover', '#0F766E', 'Hover on primary'],
  ['color.text.link', 'brand-dark', '#0F766E', 'Inline links, teal text on light surfaces (AA)'],
  ['color.focus.ring', 'brand-accent', '#14B8A6', '2px focus ring at 60% + 1px offset'],
  ['color.bg.app', 'app', '#F0FDFA', 'Page canvas'],
  ['color.bg.surface', 'surface', '#FFFFFF', 'Cards, panels, dialogs'],
  ['color.bg.subtle', 'surface-2', '#F8FAFC', 'Table head, footers, wells'],
  ['color.border.default', 'line', '#E2E8F0', 'All 1px borders'],
  ['color.border.strong', 'line-strong', '#CBD5E1', 'Hovered inputs, unchecked controls'],
  ['color.text.primary', 'ink', '#0F172A', 'Headings & body'],
  ['color.text.secondary', 'ink-2', '#475569', 'Descriptions'],
  ['color.text.muted', 'ink-3', '#64748B', 'Captions, placeholders'],
  ['color.status.success.bg / fg', 'success-50 / success-700', '#F0FDF4', 'Success badge & alert surfaces'],
  ['color.status.warning.bg / fg', 'warning-50 / warning-700', '#FFFBEB', 'Warning badge & alert surfaces'],
  ['color.status.error.bg / fg', 'error-50 / error-700', '#FEF2F2', 'Error badge & alert surfaces'],
  ['color.status.info.bg / fg', 'info-50 / info-700', '#F0F9FF', 'Info badge & alert surfaces'],
  ['color.nav.bg / text / active', 'nav / nav-text / nav-active', '#064E4B', 'Sidebar in all portals'],
];

const TYPE = [
  { token: 'display', px: '30 / 38', weight: 'Semibold 600', use: 'KPI values, hero numbers', cls: 'text-display font-semibold tracking-tight' },
  { token: 'h1', px: '24 / 32', weight: 'Semibold 600', use: 'Page titles', cls: 'text-h1 font-semibold tracking-tight' },
  { token: 'h2', px: '20 / 28', weight: 'Semibold 600', use: 'Section & dialog titles', cls: 'text-h2 font-semibold' },
  { token: 'h3', px: '16 / 24', weight: 'Semibold 600', use: 'Card titles, group headings', cls: 'text-h3 font-semibold' },
  { token: 'body', px: '14 / 22', weight: 'Regular 400 · Medium 500', use: 'Default UI & body text', cls: 'text-body' },
  { token: 'caption', px: '12 / 16', weight: 'Medium 500', use: 'Labels, metadata, badges', cls: 'text-caption font-medium' },
  { token: 'overline', px: '11 / 16 · +0.06em', weight: 'Semibold 600', use: 'Nav group labels only', cls: 'text-[11px] font-semibold uppercase tracking-wider' },
];

const LANG_SAMPLES = [
  { lang: 'English', dir: 'ltr', text: 'Prepare for your certification with confidence.', font: 'Inter' },
  { lang: 'বাংলা · Bengali', dir: 'ltr', text: 'আত্মবিশ্বাসের সাথে আপনার সার্টিফিকেশনের প্রস্তুতি নিন।', font: 'Noto Sans Bengali' },
  { lang: 'العربية · Arabic (RTL)', dir: 'rtl', text: 'استعد لشهادتك بثقة.', font: 'Noto Sans Arabic' },
  { lang: 'Français · French', dir: 'ltr', text: 'Préparez votre certification en toute confiance.', font: 'Inter' },
  { lang: 'Español · Spanish', dir: 'ltr', text: 'Prepárese para su certificación con confianza.', font: 'Inter' },
];

const SPACING = [[1, 4, 'Icon-to-text in badges'], [2, 8, 'Inline gaps, icon + label'], [3, 12, 'Control groups, list rows'], [4, 16, 'Card inner gaps, form rows'], [5, 20, 'Card padding'], [6, 24, 'Section gaps, page gutters (laptop)'], [8, 32, 'Page gutters (desktop), block separation'], [10, 40, 'Major page regions'], [12, 48, 'Empty-state padding']] as const;
const RADII = [['rounded-md', '6px', 'Menu items, tags, chips'], ['rounded-control', '8px', 'Buttons, inputs, selects'], ['rounded-card', '12px', 'Cards, popovers, panels'], ['rounded-modal', '12px', 'Dialogs & drawers'], ['rounded-full', '9999px', 'Avatars, badges, toggles']] as const;
const SHADOWS = [['shadow-card', 'Resting cards, primary buttons', '0 1px 2px / 4% · 0 1px 3px / 6%'], ['shadow-pop', 'Menus, popovers, date picker', '0 4px 6px −1px / 8% · 0 2px 4px −2px / 6%'], ['shadow-modal', 'Dialogs, drawers, toasts', '0 20px 25px −5px / 12% · 0 8px 10px −6px / 8%']] as const;

const SECTIONS = [
  { id: 'palette', label: 'Color palette', icon: 'palette' as IconName },
  { id: 'semantic', label: 'Semantic tokens', icon: 'layers' as IconName },
  { id: 'type', label: 'Typography', icon: 'type' as IconName },
  { id: 'spacing', label: 'Spacing', icon: 'sliders' as IconName },
  { id: 'radius', label: 'Radius & shadow', icon: 'layout' as IconName },
  { id: 'icons', label: 'Iconography', icon: 'grid' as IconName },
  { id: 'status', label: 'Status colors', icon: 'check-circle' as IconName },
  { id: 'appearance', label: 'Light mode & white-label', icon: 'eye' as IconName },
];

export const GeneratedComponent = () => {
  const { toasts, push, dismiss } = useToasts();
  const [active, setActive] = useState('palette');
  const [iq, setIq] = useState('');
  const [typeView, setTypeView] = useState('scale');
  const [wl, setWl] = useState<'vcs' | 'academy'>('vcs');
  const icons = useMemo(() => iconNames.filter((n) => n.includes(iq.toLowerCase())), [iq]);
  const copy = (v: string) => { navigator.clipboard?.writeText(v).catch(() => {}); push({ tone: 'success', title: 'Copied to clipboard', body: v }); };
  const go = (id: string) => { setActive(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  return (
    <div className="min-h-screen w-full bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-4 px-6 py-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex items-center gap-4">
            <BrandMark onDark={false} />
            <span className="hidden h-8 w-px bg-line md:block" />
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">Milestone 1 · Page 1</p>
              <h1 className="text-h1 font-semibold tracking-tight">Global Design System</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand" dot>Theme C · Teal & Emerald</Badge>
            <Badge tone="neutral">Balanced Enterprise</Badge>
            <Badge tone="success" dot>Light mode (default)</Badge>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1280px] gap-8 px-6 py-8 lg:px-8">
        <nav aria-label="Design system sections" className="sticky top-6 hidden h-fit w-56 shrink-0 lg:block">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Foundations</p>
          <ul className="flex flex-col gap-0.5">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button onClick={() => go(s.id)} aria-current={active === s.id ? 'true' : undefined}
                  className={cx('flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-[14px] font-medium cursor-pointer', focusRing, active === s.id ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface hover:text-ink')}>
                  <Icon name={s.icon} size={16} />{s.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-card border border-line bg-surface p-4">
            <p className="text-[13px] font-semibold">Font stack</p>
            <p className="mt-1 font-mono text-[11px] leading-5 text-ink-3">Inter, Noto Sans Bengali, Noto Sans Arabic, system-ui, sans-serif</p>
          </div>
        </nav>

        <main className="min-w-0 flex-1 space-y-12">
          {/* 1 Palette */}
          <section id="palette" className="scroll-mt-6">
            <SecHead n="01" title="Approved color palette" body="Every color in VCS comes from these 18 approved tokens. Click a swatch to copy its hex. Contrast is computed against the surface it sits on." />
            <div className="space-y-6">
              {PALETTE.map((g) => (
                <div key={g.group}>
                  <p className="mb-2 text-[13px] font-semibold text-ink-2">{g.group}</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {g.items.map((c) => {
                      const onWhite = ratio(c.hex, '#FFFFFF');
                      const fg = isLight(c.hex) ? '#0F172A' : '#FFFFFF';
                      const r = ratio(c.hex, fg);
                      return (
                        <button key={c.name} onClick={() => copy(c.hex)} className={cx('group overflow-hidden rounded-card border border-line bg-surface text-start shadow-card transition-shadow hover:shadow-pop cursor-pointer', focusRing)}>
                          <div className="flex h-20 items-end justify-between p-3" style={{ background: c.hex, color: fg }}>
                            <span className="text-[12px] font-semibold">Aa {r.toFixed(1)}:1</span>
                            <Icon name="copy" size={14} className="opacity-0 transition-opacity group-hover:opacity-100" />
                          </div>
                          <div className="p-3">
                            <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{c.name}</p><p className="font-mono text-[12px] text-ink-2">{c.hex}</p></div>
                            <p className="mt-0.5 font-mono text-[11px] text-ink-3">{c.css} · {c.tw}</p>
                            <p className="mt-1.5 text-[12px] leading-4 text-ink-3">{c.role}</p>
                            {g.group !== 'Surfaces' && g.group !== 'Navigation' && <p className="mt-2 text-[11px] tabular text-ink-3">On white: <b className={onWhite >= 4.5 ? 'text-success-700' : onWhite >= 3 ? 'text-warning-700' : 'text-error-700'}>{onWhite.toFixed(2)}:1 {onWhite >= 4.5 ? 'AA' : onWhite >= 3 ? 'AA large' : '—'}</b></p>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4"><Alert tone="warning" title="Contrast note for the approved Primary">White text on Primary #0D9488 measures {ratio('#0D9488', '#FFFFFF').toFixed(2)}:1 — AA for large/bold text (≥ 3:1) but below 4.5:1 for 14px labels. Teal text on white therefore uses Primary Dark #0F766E ({ratio('#0F766E', '#FFFFFF').toFixed(2)}:1). Approved values are unchanged; flagged for review.</Alert></div>
          </section>

          {/* 2 Semantic */}
          <section id="semantic" className="scroll-mt-6">
            <SecHead n="02" title="Semantic color tokens" body="Components never reference raw hex. They use role-based tokens, exposed both as CSS variables and Tailwind theme colors, so white-label overrides cascade everywhere." />
            <Card bodyClass="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-[13px]">
                  <thead className="bg-surface-2 text-start text-[12px] font-semibold text-ink-3"><tr><th className="px-4 py-2.5 text-start">Semantic token</th><th className="px-4 py-2.5 text-start">Utility</th><th className="px-4 py-2.5 text-start">Value</th><th className="px-4 py-2.5 text-start">Usage</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {SEMANTIC.map(([tk, tw, hex, use]) => (
                      <tr key={tk} className="hover:bg-surface-2/60">
                        <td className="px-4 py-2.5 font-mono text-[12px] text-ink">{tk}</td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-brand-dark">{tw}</td>
                        <td className="px-4 py-2.5"><span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded border border-line" style={{ background: hex }} /><span className="font-mono text-[12px] text-ink-2">{hex}</span></span></td>
                        <td className="px-4 py-2.5 text-ink-2">{use}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </section>

          {/* 3 Typography */}
          <section id="type" className="scroll-mt-6">
            <SecHead n="03" title="Typography hierarchy" body="Inter for Latin scripts; Noto Sans Bengali and Noto Sans Arabic as script fallbacks with matching x-height. Five working levels plus caption keep hierarchy clear without over-styling." />
            <div className="mb-4"><Tabs variant="pill" value={typeView} onChange={setTypeView} tabs={[{ value: 'scale', label: 'Type scale' }, { value: 'multi', label: 'Multilingual & RTL' }]} /></div>
            {typeView === 'scale' ? (
              <Card bodyClass="p-0">
                <ul className="divide-y divide-line">
                  {TYPE.map((ty) => (
                    <li key={ty.token} className="grid grid-cols-1 gap-2 px-5 py-4 md:grid-cols-[140px_1fr_200px] md:items-center">
                      <div><p className="font-mono text-[12px] font-semibold text-brand-dark">text-{ty.token}</p><p className="text-[12px] text-ink-3 tabular">{ty.px} px</p></div>
                      <p className={cx('truncate text-ink', ty.cls)}>Cloud Security Associate</p>
                      <div className="text-[12px] text-ink-3"><p className="text-ink-2">{ty.weight}</p><p>{ty.use}</p></div>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {LANG_SAMPLES.map((l) => (
                  <div key={l.lang} dir={l.dir} className="rounded-card border border-line bg-surface p-4 shadow-card">
                    <div className="flex items-center justify-between gap-2"><p className="text-[12px] font-semibold text-brand-dark">{l.lang}</p><Badge tone={l.dir === 'rtl' ? 'info' : 'neutral'}>{l.dir.toUpperCase()} · {l.font}</Badge></div>
                    <p className="mt-2 text-h2 font-semibold" style={{ fontFamily: l.dir === 'rtl' ? "'Noto Sans Arabic', Inter, sans-serif" : undefined }}>{l.text}</p>
                    <div className="mt-3 flex items-center gap-2"><Button size="sm" rightIcon="arrow-right">{l.dir === 'rtl' ? 'ابدأ' : 'Start'}</Button><span className="text-[12px] text-ink-3">Arrow mirrors in RTL</span></div>
                  </div>
                ))}
                <div className="rounded-card border border-dashed border-line-strong bg-surface-2 p-4 text-[13px] text-ink-2">
                  <p className="font-semibold text-ink">RTL readiness rules</p>
                  <ul className="mt-2 list-disc space-y-1 ps-5">
                    <li>Layout uses logical properties (start/end, ms/me, ps/pe) — never left/right.</li>
                    <li>Directional icons (chevrons, arrows) flip with <code className="font-mono text-[12px]">rtl:-scale-x-100</code>.</li>
                    <li>Sidebar moves to the right edge; drawers slide from the start side.</li>
                    <li>Numbers stay LTR and tabular inside RTL text.</li>
                  </ul>
                </div>
              </div>
            )}
          </section>

          {/* 4 Spacing */}
          <section id="spacing" className="scroll-mt-6">
            <SecHead n="04" title="Spacing system" body="4px base unit. Tighter spacing inside a group, a visibly larger interval between groups — balanced, never cramped or sprawling." />
            <Card bodyClass="p-0">
              <ul className="divide-y divide-line">
                {SPACING.map(([k, px, use]) => (
                  <li key={k} className="grid grid-cols-[64px_64px_1fr] items-center gap-4 px-5 py-2.5 md:grid-cols-[80px_80px_220px_1fr]">
                    <span className="font-mono text-[12px] font-semibold text-brand-dark">space-{k}</span>
                    <span className="text-[13px] tabular text-ink-2">{px}px</span>
                    <span className="hidden md:block"><span className="block h-3 rounded-sm bg-brand-accent/70" style={{ width: px * 4 }} /></span>
                    <span className="text-[13px] text-ink-3">{use}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[['Desktop', '≥ 1440px', '32px gutters · 1280 max content · sidebar 256'], ['Laptop', '1024 – 1439px', '24–32px gutters · sidebar 256 or 72'], ['Tablet', '768 – 1023px', '24px gutters · sidebar becomes drawer'], ['Mobile', '< 768px', '16px gutters · mobile header + drawer']].map(([n, r, d]) => (
                <div key={n} className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="text-[14px] font-semibold">{n}</p><p className="font-mono text-[12px] text-brand-dark">{r}</p><p className="mt-1 text-[12px] text-ink-3">{d}</p></div>
              ))}
            </div>
          </section>

          {/* 5 Radius & shadow */}
          <section id="radius" className="scroll-mt-6">
            <SecHead n="05" title="Border radius & elevation" body="Moderate radii and restrained shadows. Elevation signals layering only — resting content relies on borders first." />
            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Radius">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {RADII.map(([c, px, u]) => (
                    <div key={c} className="flex flex-col items-start gap-2">
                      <div className={cx('h-16 w-full border-2 border-brand bg-brand-50', c)} />
                      <p className="font-mono text-[12px] font-semibold text-brand-dark">{c}</p>
                      <p className="text-[12px] text-ink-3"><span className="tabular text-ink-2">{px}</span> · {u}</p>
                    </div>
                  ))}
                </div>
              </Card>
              <Card title="Shadows">
                <div className="grid gap-4 sm:grid-cols-3">
                  {SHADOWS.map(([c, u, v]) => (
                    <div key={c} className="flex flex-col gap-2">
                      <div className={cx('flex h-20 items-center justify-center rounded-card border border-line bg-surface', c)}><span className="font-mono text-[12px] text-ink-2">{c}</span></div>
                      <p className="text-[12px] text-ink-2">{u}</p>
                      <p className="font-mono text-[10px] leading-4 text-ink-3">{v}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </section>

          {/* 6 Icons */}
          <section id="icons" className="scroll-mt-6">
            <SecHead n="06" title="Iconography" body="One outline family on a 24px grid with 1.75px stroke and round joins. Default sizes: 16px in controls, 18px in navigation, 20–22px in empty states. Icons inherit text color." />
            <Card actions={<SearchField value={iq} onChange={setIq} placeholder="Filter icons" className="w-56" />} title={`${icons.length} icons`}>
              {icons.length ? (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
                  {icons.map((n) => (
                    <li key={n}><button onClick={() => copy(`<Icon name="${n}" />`)} className={cx('flex w-full flex-col items-center gap-2 rounded-control border border-transparent px-1 py-3 text-ink-2 hover:border-line hover:bg-surface-2 hover:text-brand-dark cursor-pointer', focusRing)}><Icon name={n} size={20} /><span className="w-full truncate text-center text-[11px] text-ink-3">{n}</span></button></li>
                  ))}
                </ul>
              ) : <p className="py-8 text-center text-[14px] text-ink-3">No icons match “{iq}”.</p>}
            </Card>
          </section>

          {/* 7 Status */}
          <section id="status" className="scroll-mt-6">
            <SecHead n="07" title="Status colors" body="Status is never color-only: every badge pairs a dot or icon with a text label. Tinted backgrounds use -50, text uses -700 for ≥ 4.5:1 contrast." />
            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Badges">
                <div className="space-y-3">
                  {([['success', ['Passed', 'Published', 'Active', 'Verified']], ['warning', ['Pending review', 'Expiring soon', 'Draft']], ['error', ['Failed', 'Rejected', 'Suspended']], ['info', ['In progress', 'Scheduled', 'New']], ['brand', ['Featured', 'Certified']], ['neutral', ['Archived', 'Inactive']]] as const).map(([tone, ls]) => (
                    <div key={tone} className="flex flex-wrap items-center gap-2"><span className="w-16 font-mono text-[12px] text-ink-3">{tone}</span>{ls.map((l) => <Badge key={l} tone={tone} dot>{l}</Badge>)}</div>
                  ))}
                </div>
              </Card>
              <div className="space-y-3">
                <Alert tone="success" title="Exam published">“Cloud Security Associate” is now live in the marketplace.</Alert>
                <Alert tone="warning" title="Certificate expires in 14 days">Renew before 01 Jan 2027 to keep your credential active.</Alert>
                <Alert tone="error" title="Payment could not be processed">Update the billing method and try again.</Alert>
                <Alert tone="info" title="Scheduled maintenance">The platform will be read-only on 21 Dec, 02:00–03:00 UTC.</Alert>
              </div>
            </div>
          </section>

          {/* 8 Appearance */}
          <section id="appearance" className="scroll-mt-6">
            <SecHead n="08" title="Light-mode appearance & white-label overrides" body="Light mode is the default for every portal. White-label Academies may override logo, brand name and approved brand colors; component structure, spacing and status semantics stay fixed." />
            <div className="mb-4"><Tabs variant="pill" value={wl} onChange={(v) => setWl(v as 'vcs' | 'academy')} tabs={[{ value: 'vcs', label: 'VCS default' }, { value: 'academy', label: 'White-label example' }]} /></div>
            <div style={wl === 'academy' ? ({ '--vcs-primary': '#1D4ED8', '--vcs-primary-hover': '#1E40AF', '--vcs-primary-dark': '#1E40AF', '--vcs-accent': '#3B82F6', '--vcs-sidebar-bg': '#172554', '--vcs-sidebar-active': '#1D4ED8', '--vcs-primary-50': '#EFF6FF', '--vcs-primary-100': '#DBEAFE', '--vcs-primary-200': '#BFDBFE', '--vcs-sidebar-hover': '#1E3A8A', '--vcs-sidebar-muted': '#BFDBFE' } as React.CSSProperties) : undefined}
              className="overflow-hidden rounded-card border border-line bg-app shadow-card">
              <div className="flex min-h-[260px]">
                <div className="hidden w-52 shrink-0 flex-col bg-nav p-3 text-nav-text sm:flex">
                  <div className="mb-4 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand text-white"><Icon name={wl === 'vcs' ? 'award' : 'shield'} size={15} /></span><span className="text-[14px] font-bold">{wl === 'vcs' ? 'VCS' : 'Meridian Health'}</span></div>
                  {['Dashboard', 'Certifications', 'Candidates', 'Settings'].map((l, i) => <div key={l} className={cx('mb-0.5 rounded-control px-3 py-2 text-[13px] font-medium', i === 0 ? 'bg-nav-active text-white' : 'text-nav-text/80')}>{l}</div>)}
                </div>
                <div className="flex-1 p-5">
                  <div className="mb-4 flex items-center justify-between"><p className="text-h2 font-semibold">Dashboard</p><Button size="sm" leftIcon="plus">New exam</Button></div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {['Active candidates', 'Pass rate', 'Revenue'].map((k, i) => <div key={k} className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="text-[12px] text-ink-3">{k}</p><p className="mt-1 text-h1 font-semibold tabular">{['1,284', '78%', '$42.9k'][i]}</p><Badge tone="success" dot className="mt-2">+{[12, 4, 9][i]}%</Badge></div>)}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary">Secondary</Button><Button size="sm" variant="outline">Outline</Button><Badge tone="brand">Brand badge</Badge><Badge tone="error" dot>Status stays fixed</Badge></div>
                </div>
              </div>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3 text-[13px]">
              {[['Overridable', 'Logo, brand name, Primary / Hover / Accent, Sidebar Background & Active'], ['Locked', 'Status colors, text & border neutrals, spacing, radii, typography scale'], ['Guardrail', 'Academy colors must pass 4.5:1 for text and 3:1 for UI against white before approval']].map(([h, b]) => (
                <div key={h} className="rounded-card border border-line bg-surface p-4"><p className="font-semibold text-ink">{h}</p><p className="mt-1 text-ink-3">{b}</p></div>
              ))}
            </div>
          </section>
        </main>
      </div>
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
};

function SecHead({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="mb-5 flex gap-4">
      <span className="mt-0.5 font-mono text-[13px] font-semibold text-brand-dark">{n}</span>
      <div><h2 className="text-h2 font-semibold text-ink">{title}</h2><p className="mt-1 max-w-3xl text-[14px] text-ink-3">{body}</p></div>
    </div>
  );
}
