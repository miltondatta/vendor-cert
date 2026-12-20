/* Page 4 · Mobile Application Shell (< 768px) — header, drawer, profile, organization context, responsive content */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Skeleton, cx } from '@/components/ui';
import { MobileShell, PORTALS, findNav, t, useShellState } from '@/layouts/AppShell';

export const GeneratedComponent = () => {
  const s = useShellState({ portal: 'candidate' });
  const [loading, setLoading] = useState(false);
  const nav = findNav(s.portal, s.active);
  const title = nav?.item.id === 'dashboard' ? t('dashboard', s.lang) : nav?.item.label ?? '';
  const refresh = () => { setLoading(true); setTimeout(() => setLoading(false), 1200); };
  return (
    <MobileShell s={s} title={title} actions={<Button size="sm" variant="outline" leftIcon="refresh" onClick={refresh} loading={loading}>Refresh</Button>}>
      <div className="mb-3 flex flex-wrap items-center gap-2"><Badge tone="brand">{PORTALS[s.portal].name}</Badge><Badge tone="neutral">{s.org.type}</Badge></div>
      <p className="mb-4 text-[14px] text-ink-2">Content stacks to one column. Tap the menu to open the navigation drawer with your profile and organization context.</p>
      <div className="grid grid-cols-2 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-card border border-line bg-surface p-3 shadow-card">
            {loading ? <><Skeleton className="h-3 w-16" /><Skeleton className="mt-2 h-6 w-12" /></> : <><p className="text-[12px] text-ink-3">KPI slot {i}</p><p className="mt-1 text-h2 font-semibold tabular text-ink-3">—</p></>}
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-3">
        {['Primary content region', 'Secondary content region'].map((l) => (
          <div key={l} className={cx('flex h-36 items-center justify-center rounded-card border-2 border-dashed border-line-strong/70 bg-surface/60 text-[13px] font-medium text-ink-3')}><Icon name="layout" size={15} className="me-2" />{l}</div>
        ))}
      </div>
      <div className="mt-4 rounded-card border border-line bg-surface p-4 text-[13px] shadow-card">
        <p className="font-semibold text-ink">Mobile rules</p>
        <ul className="mt-2 space-y-1.5 text-ink-3">
          {['56px header: menu · brand · search · notifications · avatar', 'Organization bar is always visible under the header', 'Drawer: 300px, slides from the start edge, closes on scrim tap or Esc', '44px minimum touch targets in the drawer', 'Search expands inline over the header'].map((r) => <li key={r} className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 shrink-0 text-brand" />{r}</li>)}
        </ul>
      </div>
    </MobileShell>
  );
};
