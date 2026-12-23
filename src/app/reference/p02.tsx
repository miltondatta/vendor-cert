/* Page 2 · Desktop Application Shell — reusable across Admin, Academy, Candidate, Corporate portals */
import { Icon } from '@/components/icons';
import { Badge, Button, Menu, PageHeader, cx } from '@/components/ui';
import { AppShell, PORTALS, findNav, t, useShellState } from '@/layouts/AppShell';

function Placeholder({ label, h = 'h-32', className }: { label: string; h?: string; className?: string }) {
  return (
    <div className={cx('flex items-center justify-center rounded-card border-2 border-dashed border-line-strong/70 bg-surface/60 text-[13px] font-medium text-ink-3', h, className)}>
      <span className="flex items-center gap-2"><Icon name="layout" size={15} />{label}</span>
    </div>
  );
}

export const GeneratedComponent = () => {
  const s = useShellState({ portal: 'academy' });
  const nav = findNav(s.portal, s.active);
  const title = nav?.item.id === 'dashboard' ? t('dashboard', s.lang) : nav?.item.label ?? '';
  return (
    <AppShell s={s}>
      <PageHeader
        title={title}
        meta={<Badge tone="brand">{PORTALS[s.portal].name}</Badge>}
        description={`Page title, description and action area. Content below is a structural placeholder — business screens arrive in later milestones. Active organization: ${s.org.name}`}
        actions={<>
          <Menu align="end" items={[{ label: 'Export CSV', icon: 'download' }, { label: 'Copy link', icon: 'link' }, { divider: true, label: '' }, { label: 'Page settings', icon: 'settings' }]}
            trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>More</Button>} />
          <Button variant="outline" leftIcon="filter">Filters</Button>
          <Button leftIcon="plus">Primary action</Button>
        </>}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {['KPI slot', 'KPI slot', 'KPI slot', 'KPI slot'].map((l, i) => <Placeholder key={i} label={`${l} ${i + 1}`} h="h-28" />)}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Placeholder label="Primary content region" h="h-80" className="xl:col-span-2" />
        <Placeholder label="Secondary / aside region" h="h-80" />
      </div>
      <Placeholder label="Full-width content region" h="h-40" className="mt-4" />

      <section className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card">
        <h2 className="text-h3 font-semibold">Shell anatomy</h2>
        <p className="mt-1 text-[13px] text-ink-3">Try it: collapse the sidebar, switch organization, open notifications or help, and use the profile menu to change portal view or language (Arabic switches to RTL).</p>
        <ul className="mt-4 grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Sidebar', 'Deep teal #064E4B · 256px expanded / 72px collapsed · nav groups configured per portal'],
            ['Organization switcher', 'Always shows the active organization, its type and your role; searchable list for multi-org users'],
            ['Global search', 'Centered, Ctrl K shortcut; collapses to an icon below 768px'],
            ['Notifications', 'Unread count badge, mark-as-read, view all'],
            ['Help', 'Help center, shortcuts, support, status'],
            ['Profile menu', 'Profile, account, portal view, language (5 languages, RTL), sign out'],
            ['Breadcrumb', 'Home › Nav group › Current page, generated from navigation config'],
            ['Page header', 'Title, context badge, description, action area (wraps on small screens)'],
            ['Content', 'Max 1280px, 32px gutters desktop · 24px tablet · 16px mobile'],
          ].map(([h, b]) => (
            <li key={h} className="flex gap-2.5"><Icon name="check-circle" size={16} className="mt-0.5 shrink-0 text-brand" /><span><b className="font-semibold text-ink">{h}</b><span className="block text-ink-3">{b}</span></span></li>
          ))}
        </ul>
      </section>
    </AppShell>
  );
};
