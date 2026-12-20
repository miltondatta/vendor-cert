/* Page 3 · Collapsed Sidebar — icon-only navigation, tooltips, active state, content reflow */
import { Icon } from '@/components/icons';
import { Badge, Button, PageHeader, Tabs, cx } from '@/components/ui';
import { AppShell, PORTALS, findNav, t, useShellState, type PortalKey } from '@/layouts/AppShell';

export const GeneratedComponent = () => {
  const s = useShellState({ portal: 'admin', collapsed: true });
  const nav = findNav(s.portal, s.active);
  const title = nav?.item.id === 'dashboard' ? t('dashboard', s.lang) : nav?.item.label ?? '';
  return (
    <AppShell s={s}>
      <PageHeader title={title} meta={<Badge tone={s.collapsed ? 'brand' : 'neutral'} dot>{s.collapsed ? 'Sidebar collapsed · 72px' : 'Sidebar expanded · 256px'}</Badge>}
        description="Hover or keyboard-focus any icon to reveal its tooltip. The active item keeps the teal fill; a dot marks items with pending counts. The content area expands to use the reclaimed width."
        actions={<Button variant={s.collapsed ? 'primary' : 'outline'} leftIcon={s.collapsed ? 'chevrons-right' : 'chevrons-left'} onClick={() => s.setCollapsed(!s.collapsed)}>{s.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</Button>} />

      <div className="mt-5">
        <p className="mb-2 text-[13px] font-medium text-ink-2">Preview the same collapsed rail for each portal configuration</p>
        <Tabs variant="pill" value={s.portal} onChange={(v) => s.setPortal(v as PortalKey)} tabs={(Object.keys(PORTALS) as PortalKey[]).map((p) => ({ value: p, label: PORTALS[p].role }))} />
      </div>

      <div className={cx('mt-5 grid gap-4 transition-all', s.collapsed ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-5' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4')}>
        {Array.from({ length: s.collapsed ? 5 : 4 }).map((_, i) => (
          <div key={i} className="flex h-28 items-center justify-center rounded-card border-2 border-dashed border-line-strong/70 bg-surface/60 text-[13px] font-medium text-ink-3"><Icon name="layout" size={15} className="me-2" />Column {i + 1}</div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Grid gains a fifth column at ≥ 1280px when the sidebar is collapsed (+184px usable width).</p>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {[
          ['Icon-only navigation', 'Group labels become short dividers; every item stays a 40×40 target with an accessible name.', 'grid'],
          ['Tooltips', 'Appear on hover and keyboard focus after 150ms, positioned on the inline-end side (mirrors in RTL).', 'message'],
          ['Active navigation', 'Teal #0D9488 fill on the active icon; aria-current="page" for assistive tech.', 'check-circle'],
          ['Main content adjustment', 'Width animates 200ms; grids reflow to extra columns instead of stretching.', 'layout'],
          ['Persistence', 'Collapsed state is remembered per user; laptops (1024–1279px) may default to collapsed.', 'lock'],
          ['Badges', 'Numeric counts collapse to an accent dot; the count is announced in the tooltip label.', 'bell'],
        ].map(([h, b, ic]) => (
          <div key={h} className="flex gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={ic as 'grid'} size={17} /></span>
            <div><p className="text-[14px] font-semibold text-ink">{h}</p><p className="mt-0.5 text-[13px] text-ink-3">{b}</p></div>
          </div>
        ))}
      </div>
    </AppShell>
  );
};
