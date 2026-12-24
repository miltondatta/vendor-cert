/* VCS application shell — one structure, configurable per portal.
   Sidebar nav groups come from PORTALS; the top bar carries global search,
   organization switcher (multi-org users), notifications, help and profile. */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Avatar, Badge, Breadcrumb, IconButton, Menu, SearchField, Tooltip, cx, focusRing, useClickOutside } from '@/components/ui';

/* ---------- i18n (shell chrome) ---------- */
export type Lang = 'en' | 'bn' | 'ar' | 'fr' | 'es';
export const LANGS: { code: Lang; label: string; native: string; dir: 'ltr' | 'rtl' }[] = [
  { code: 'en', label: 'English', native: 'English', dir: 'ltr' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', dir: 'ltr' },
  { code: 'ar', label: 'Arabic', native: 'العربية', dir: 'rtl' },
  { code: 'fr', label: 'French', native: 'Français', dir: 'ltr' },
  { code: 'es', label: 'Spanish', native: 'Español', dir: 'ltr' },
];
const T: Record<string, Record<Lang, string>> = {
  search: { en: 'Search VCS…', bn: 'VCS-এ খুঁজুন…', ar: 'ابحث في VCS…', fr: 'Rechercher dans VCS…', es: 'Buscar en VCS…' },
  home: { en: 'Home', bn: 'হোম', ar: 'الرئيسية', fr: 'Accueil', es: 'Inicio' },
  notifications: { en: 'Notifications', bn: 'বিজ্ঞপ্তি', ar: 'الإشعارات', fr: 'Notifications', es: 'Notificaciones' },
  help: { en: 'Help & resources', bn: 'সহায়তা', ar: 'المساعدة', fr: 'Aide et ressources', es: 'Ayuda y recursos' },
  switchOrg: { en: 'Switch organization', bn: 'প্রতিষ্ঠান পরিবর্তন', ar: 'تبديل المؤسسة', fr: 'Changer d’organisation', es: 'Cambiar organización' },
  profile: { en: 'My profile', bn: 'আমার প্রোফাইল', ar: 'ملفي الشخصي', fr: 'Mon profil', es: 'Mi perfil' },
  account: { en: 'Account settings', bn: 'অ্যাকাউন্ট সেটিংস', ar: 'إعدادات الحساب', fr: 'Paramètres du compte', es: 'Configuración de cuenta' },
  signOut: { en: 'Sign out', bn: 'সাইন আউট', ar: 'تسجيل الخروج', fr: 'Se déconnecter', es: 'Cerrar sesión' },
  language: { en: 'Language', bn: 'ভাষা', ar: 'اللغة', fr: 'Langue', es: 'Idioma' },
  collapse: { en: 'Collapse sidebar', bn: 'সাইডবার সংকুচিত', ar: 'طي الشريط الجانبي', fr: 'Réduire le menu', es: 'Contraer menú' },
  expand: { en: 'Expand sidebar', bn: 'সাইডবার প্রসারিত', ar: 'توسيع الشريط الجانبي', fr: 'Développer le menu', es: 'Expandir menú' },
  dashboard: { en: 'Dashboard', bn: 'ড্যাশবোর্ড', ar: 'لوحة التحكم', fr: 'Tableau de bord', es: 'Panel' },
  activeOrg: { en: 'Active organization', bn: 'সক্রিয় প্রতিষ্ঠান', ar: 'المؤسسة النشطة', fr: 'Organisation active', es: 'Organización activa' },
};
export const t = (k: keyof typeof T | string, l: Lang) => T[k]?.[l] ?? k;

/* ---------- Portal navigation configuration ---------- */
export type NavItem = { id: string; label: string; icon: IconName; badge?: number; /** Shown but not navigable (e.g. a later milestone). */ disabled?: boolean; hint?: string };
export type NavGroup = { id: string; label?: string; items: NavItem[] };
export type PortalKey = 'admin' | 'academy' | 'candidate' | 'corporate';
export const PORTALS: Record<PortalKey, { name: string; role: string; groups: NavGroup[] }> = {
  admin: { name: 'Platform Administration', role: 'Platform Admin', groups: [
    { id: 'g0', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }] },
    { id: 'g1', label: 'Platform', items: [{ id: 'orgs', label: 'Organizations', icon: 'building' }, { id: 'users', label: 'Users & roles', icon: 'users' }, { id: 'academies', label: 'Academies', icon: 'store', badge: 4 }, { id: 'taxonomy', label: 'Taxonomy', icon: 'tags' }] },
    { id: 'g2', label: 'Commerce', items: [{ id: 'catalog', label: 'Marketplace', icon: 'cart' }, { id: 'finance', label: 'Finance', icon: 'wallet' }, { id: 'reports', label: 'Reports', icon: 'chart' }] },
    { id: 'g3', label: 'System', items: [{ id: 'audit', label: 'Audit log', icon: 'shield' }, { id: 'settings', label: 'Settings', icon: 'settings' }] },
  ] },
  academy: { name: 'Academy Portal', role: 'Academy Admin', groups: [
    { id: 'g0', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }] },
    { id: 'g1', label: 'Content', items: [{ id: 'certs', label: 'Certifications', icon: 'award' }, { id: 'bank', label: 'Question bank', icon: 'book' }, { id: 'exams', label: 'Exam builder', icon: 'clipboard' }] },
    { id: 'g2', label: 'Business', items: [{ id: 'listings', label: 'Listings', icon: 'store' }, { id: 'candidates', label: 'Candidates', icon: 'users' }, { id: 'revenue', label: 'Revenue', icon: 'wallet' }, { id: 'analytics', label: 'Analytics', icon: 'chart' }] },
    { id: 'g3', label: 'Brand', items: [{ id: 'whitelabel', label: 'White-label', icon: 'palette' }, { id: 'settings', label: 'Settings', icon: 'settings' }] },
  ] },
  candidate: { name: 'Candidate Portal', role: 'Candidate', groups: [
    { id: 'g0', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }] },
    { id: 'g1', label: 'Learning', items: [{ id: 'mycerts', label: 'My certifications', icon: 'award' }, { id: 'practice', label: 'Practice exams', icon: 'clipboard', badge: 2 }, { id: 'results', label: 'Results', icon: 'chart' }] },
    { id: 'g2', label: 'Discover', items: [{ id: 'market', label: 'Marketplace', icon: 'cart' }, { id: 'schedule', label: 'Schedule', icon: 'calendar' }] },
    { id: 'g3', label: 'Account', items: [{ id: 'orders', label: 'Orders', icon: 'file' }, { id: 'settings', label: 'Settings', icon: 'settings' }] },
  ] },
  corporate: { name: 'Corporate Portal', role: 'Learning Manager', groups: [
    { id: 'g0', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }] },
    { id: 'g1', label: 'Workforce', items: [{ id: 'teams', label: 'Teams', icon: 'users' }, { id: 'assign', label: 'Assignments', icon: 'clipboard' }, { id: 'progress', label: 'Progress', icon: 'chart' }] },
    { id: 'g2', label: 'Procurement', items: [{ id: 'licenses', label: 'Licenses', icon: 'briefcase' }, { id: 'billing', label: 'Billing', icon: 'wallet' }] },
    { id: 'g3', label: 'Admin', items: [{ id: 'settings', label: 'Settings', icon: 'settings' }] },
  ] },
};

export type Org = { id: string; name: string; type: string; role: string; initials: string };
export const ORGS: Org[] = [
  { id: 'o1', name: 'Northwind Certification Co.', type: 'Academy', role: 'Academy Admin', initials: 'NC' },
  { id: 'o2', name: 'Meridian Health Academy', type: 'Academy', role: 'Content Editor', initials: 'MH' },
  { id: 'o3', name: 'Atlas Engineering Group', type: 'Corporate', role: 'Learning Manager', initials: 'AE' },
  { id: 'o4', name: 'VCS Platform', type: 'Platform', role: 'Platform Admin', initials: 'VP' },
  { id: 'o5', name: 'Personal account', type: 'Individual', role: 'Candidate', initials: 'AO' },
];
const orgFor = (p: PortalKey) => ORGS[p === 'admin' ? 3 : p === 'corporate' ? 2 : p === 'candidate' ? 4 : 0];
export const USER = { name: 'Amara Okafor', email: 'amara.okafor@northwind.example' };

const NOTIFS = [
  { id: 1, icon: 'check-circle' as IconName, tone: 'text-success', title: 'Exam “Cloud Security Associate” published', time: '12 min ago', unread: true },
  { id: 2, icon: 'users' as IconName, tone: 'text-info', title: '38 candidates enrolled this week', time: '2 h ago', unread: true },
  { id: 3, icon: 'alert' as IconName, tone: 'text-warning', title: 'Payout account needs verification', time: 'Yesterday', unread: true },
  { id: 4, icon: 'message' as IconName, tone: 'text-ink-3', title: 'Reviewer left 3 comments on item Q-1182', time: '2 days ago', unread: false },
];

/* ---------- Page width ---------- */
/** Side padding shared by every page container. Pages use the full width next to the sidebar; don't add a max-width per page. */
export const pageGutter = 'w-full px-4 md:px-6 lg:px-8';
/** Content area of every workspace shell. */
export const pageContainer = `${pageGutter} py-5 lg:py-6`;

/* ---------- Brand mark ---------- */
export function BrandMark({ collapsed, name = 'VCS', sub = 'Certification Simulator', onDark = true }: { collapsed?: boolean; name?: string; sub?: string; onDark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-control font-bold text-[13px]', onDark ? 'bg-brand-dark text-white ring-1 ring-white/15' : 'bg-brand-dark text-white')}>
        <Icon name="award" size={18} strokeWidth={2} />
      </span>
      {!collapsed && (
        <span className="flex flex-col min-w-0 leading-tight">
          <span className={cx('text-[15px] font-bold tracking-tight', onDark ? 'text-nav-text' : 'text-ink')}>{name}</span>
          <span className={cx('truncate text-[11px]', onDark ? 'text-nav-muted' : 'text-ink-3')}>{sub}</span>
        </span>
      )}
    </div>
  );
}

/* ---------- Sidebar ---------- */
export function Sidebar({ portal, active, onNavigate, collapsed, onToggle, lang = 'en', className, showToggle = true, groups, header, footer }: { portal: PortalKey; active: string; onNavigate: (id: string) => void; collapsed: boolean; onToggle?: () => void; lang?: Lang; className?: string; showToggle?: boolean; /** Optional override of the portal's nav groups. */ groups?: NavGroup[]; /** Optional area above the navigation (e.g. organization switcher). */ header?: ReactNode; /** Optional area above the collapse toggle (e.g. profile + sign out). */ footer?: ReactNode }) {
  const cfg = { ...PORTALS[portal], groups: groups ?? PORTALS[portal].groups };
  return (
    <aside aria-label={`${cfg.name} navigation`} className={cx('flex h-full flex-col bg-nav text-nav-text transition-[width] duration-200', collapsed ? 'w-[72px]' : 'w-64', className)}>
      <div className={cx('flex h-16 shrink-0 items-center border-b border-white/10', collapsed ? 'justify-center px-2' : 'px-4')}>
        <BrandMark collapsed={collapsed} />
      </div>
      {!collapsed && <p className="px-4 pt-4 text-[11px] font-semibold uppercase tracking-wider text-nav-muted">{cfg.name}</p>}
      {header}
      <nav className={cx('flex-1 overflow-y-auto py-3', collapsed ? 'px-3' : 'px-3')}>
        {cfg.groups.map((g, gi) => (
          <div key={g.id} className={cx(gi > 0 && 'mt-4')}>
            {g.label && (collapsed ? <div className="mx-auto mb-2 h-px w-6 bg-white/15" aria-hidden="true" /> : <p className="mb-1 px-3 text-[11px] font-medium uppercase tracking-wider text-nav-muted/80">{g.label}</p>)}
            <ul className="flex flex-col gap-0.5">
              {g.items.map((it) => {
                const on = it.id === active;
                const label = it.id === 'dashboard' ? t('dashboard', lang) : it.label;
                const link = it.disabled ? (
                  <span aria-disabled="true" aria-label={collapsed ? `${label} (${it.hint ?? 'unavailable'})` : undefined} className={cx('relative flex w-full items-center rounded-control text-[14px] font-medium text-nav-text/45 cursor-not-allowed', collapsed ? 'h-10 w-10 justify-center mx-auto' : 'h-11 gap-3 px-3 lg:h-9')}>
                    <Icon name={it.icon} size={18} className="shrink-0" />
                    {!collapsed && <span className="flex-1 truncate text-start">{label}</span>}
                    {!collapsed && it.hint && <span className="rounded-full border border-white/15 px-1.5 text-[11px] font-medium leading-[16px] text-nav-muted">{it.hint}</span>}
                  </span>
                ) : (
                  <button type="button" onClick={() => onNavigate(it.id)} aria-current={on ? 'page' : undefined} aria-label={collapsed ? label : undefined}
                    className={cx('group relative flex w-full items-center rounded-control text-[14px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent',
                      collapsed ? 'h-10 w-10 justify-center mx-auto' : 'h-11 gap-3 px-3 lg:h-9',
                      on ? 'bg-nav-active text-white shadow-card' : 'text-nav-text/80 hover:bg-nav-hover hover:text-nav-text')}>
                    {on && !collapsed && <span className="absolute -start-3 top-1.5 bottom-1.5 w-1 rounded-e bg-brand-accent" aria-hidden="true" />}
                    <Icon name={it.icon} size={18} className="shrink-0" />
                    {!collapsed && <span className="flex-1 truncate text-start">{label}</span>}
                    {it.badge != null && (collapsed
                      ? <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-brand-accent ring-2 ring-nav" aria-label={`${it.badge} new`} />
                      : <span className={cx('rounded-full px-1.5 text-[11px] font-semibold leading-[18px] tabular', on ? 'bg-white/20 text-white' : 'bg-brand-accent/20 text-brand-200')}>{it.badge}</span>)}
                  </button>
                );
                return <li key={it.id} className={collapsed ? 'flex justify-center' : ''}>{collapsed ? <Tooltip label={it.disabled ? `${label} · ${it.hint ?? 'unavailable'}` : label} side="end">{link}</Tooltip> : link}</li>;
              })}
            </ul>
          </div>
        ))}
      </nav>
      {footer}
      {showToggle && onToggle && (
        <div className={cx('border-t border-white/10 p-3', collapsed && 'flex justify-center')}>
          {collapsed
            ? <Tooltip label={t('expand', lang)} side="end"><button onClick={onToggle} aria-label={t('expand', lang)} aria-expanded={false} className="flex h-10 w-10 items-center justify-center rounded-control text-nav-text/80 hover:bg-nav-hover hover:text-nav-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"><Icon name="chevrons-right" size={18} className="rtl:-scale-x-100" /></button></Tooltip>
            : <button onClick={onToggle} aria-expanded={true} className="flex h-9 w-full items-center gap-3 rounded-control px-3 text-[13px] font-medium text-nav-text/80 hover:bg-nav-hover hover:text-nav-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"><Icon name="chevrons-left" size={18} className="rtl:-scale-x-100" />{t('collapse', lang)}</button>}
        </div>
      )}
    </aside>
  );
}

/* ---------- Organization switcher ---------- */
export function OrgSwitcher({ org, onChange, lang = 'en', compact }: { org: Org; onChange: (o: Org) => void; lang?: Lang; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false));
  const list = ORGS.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className={cx('relative', !compact && 'min-w-0')} ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={`${t('activeOrg', lang)}: ${org.name}. ${t('switchOrg', lang)}`}
        className={cx('flex h-9 items-center gap-2 rounded-control border border-line bg-surface ps-1.5 pe-2.5 text-start hover:bg-surface-2 hover:border-line-strong cursor-pointer', focusRing, compact ? 'w-full' : 'w-full min-w-0 max-w-[260px]')}>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-dark text-[10px] font-bold text-white">{org.initials}</span>
        <span className="min-w-0 flex-1 flex flex-col leading-none">
          <span className="truncate text-[13px] font-semibold text-ink">{org.name}</span>
          <span className="truncate text-[11px] text-ink-3 mt-0.5">{org.type} · {org.role}</span>
        </span>
        <Icon name="chevrons-up-down" size={15} className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className={cx('absolute top-full z-50 mt-1.5 rounded-card border border-line bg-surface shadow-pop', compact ? 'start-0 end-0' : 'start-0 w-80')}>
          <div className="border-b border-line p-2"><SearchField value={q} onChange={setQ} placeholder="Find organization" /></div>
          <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{t('switchOrg', lang)}</p>
          <ul role="listbox" className="max-h-64 overflow-auto p-1">
            {list.map((o) => {
              const on = o.id === org.id;
              return (
                <li key={o.id} role="option" aria-selected={on}>
                  <button type="button" onClick={() => { onChange(o); setOpen(false); setQ(''); }} className={cx('flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-start cursor-pointer', focusRing, on ? 'bg-brand-50' : 'hover:bg-surface-2')}>
                    <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[11px] font-bold', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2 border border-line')}>{o.initials}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium text-ink">{o.name}</span><span className="block text-[12px] text-ink-3">{o.type} · {o.role}</span></span>
                    {on && <Icon name="check" size={16} className="text-brand-dark" />}
                  </button>
                </li>
              );
            })}
            {list.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-ink-3">No organizations match “{q}”.</li>}
          </ul>
          <div className="border-t border-line p-1"><button className={cx('flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium text-brand-dark hover:bg-brand-50 cursor-pointer', focusRing)} onClick={() => setOpen(false)}><Icon name="plus" size={15} />Join or create organization</button></div>
        </div>
      )}
    </div>
  );
}

/* ---------- Notifications ---------- */
export type Notif = (typeof NOTIFS)[number];
export function NotificationsButton({ lang = 'en', initial }: { lang?: Lang; /** Optional portal-specific notifications. */ initial?: Notif[] }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(initial ?? NOTIFS);
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false));
  const unread = items.filter((n) => n.unread).length;
  return (
    <div className="relative" ref={ref}>
      <IconButton icon="bell" label={t('notifications', lang)} badge={unread} aria-expanded={open} onClick={() => setOpen((o) => !o)} tooltip={!open} />
      {open && (
        <div className="absolute end-0 top-full z-50 mt-1.5 w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-card border border-line bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[14px] font-semibold text-ink">{t('notifications', lang)} {unread > 0 && <Badge tone="brand" className="ms-1">{unread} new</Badge>}</p>
            <button disabled={!unread} onClick={() => setItems((ns) => ns.map((n) => ({ ...n, unread: false })))} className={cx('text-[12px] font-medium text-brand-dark hover:underline disabled:text-ink-3 disabled:no-underline cursor-pointer', focusRing)}>Mark all read</button>
          </div>
          <ul className="max-h-80 overflow-auto py-1">
            {items.map((n) => (
              <li key={n.id}>
                <button onClick={() => setItems((ns) => ns.map((x) => (x.id === n.id ? { ...x, unread: false } : x)))} className={cx('flex w-full gap-3 px-4 py-2.5 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
                  <Icon name={n.icon} size={18} className={cx('mt-0.5 shrink-0', n.tone)} />
                  <span className="min-w-0 flex-1"><span className={cx('block text-[13px]', n.unread ? 'font-semibold text-ink' : 'text-ink-2')}>{n.title}</span><span className="text-[12px] text-ink-3">{n.time}</span></span>
                  {n.unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-4 py-2.5 text-center"><button className={cx('text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)} onClick={() => setOpen(false)}>View all notifications</button></div>
        </div>
      )}
    </div>
  );
}

export function HelpMenu({ lang = 'en' }: { lang?: Lang }) {
  return (
    <Menu width="w-60" header={<p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{t('help', lang)}</p>}
      items={[{ label: 'Help center', icon: 'book' }, { label: 'Keyboard shortcuts', icon: 'type', shortcut: '?' }, { label: 'Contact support', icon: 'message' }, { divider: true, label: '' }, { label: 'What’s new', icon: 'star' }, { label: 'System status', icon: 'check-circle' }]}
      trigger={({ toggle, open }) => <IconButton icon="help" label={t('help', lang)} onClick={toggle} aria-expanded={open} tooltip={!open} />} />
  );
}

export function ProfileMenu({ lang, onLang, portal, onPortal, compactTrigger }: { lang: Lang; onLang: (l: Lang) => void; portal?: PortalKey; onPortal?: (p: PortalKey) => void; compactTrigger?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<'none' | 'lang' | 'portal'>('none');
  const ref = useClickOutside<HTMLDivElement>(open, () => { setOpen(false); setSub('none'); });
  const row = 'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-[14px] text-ink-2 hover:bg-surface-2 hover:text-ink cursor-pointer ' + focusRing;
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${USER.name}`}
        className={cx('flex items-center gap-2 rounded-control p-1 hover:bg-surface-2 cursor-pointer', focusRing, !compactTrigger && 'pe-2')}>
        <Avatar name={USER.name} size={30} />
        {!compactTrigger && <span className="hidden xl:flex flex-col items-start leading-tight"><span className="text-[13px] font-semibold text-ink">{USER.name}</span><span className="text-[11px] text-ink-3">{portal ? PORTALS[portal].role : 'Academy Admin'}</span></span>}
        {!compactTrigger && <Icon name="chevron-down" size={14} className="hidden xl:block text-ink-3" />}
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-50 mt-1.5 w-64 rounded-card border border-line bg-surface p-1 shadow-pop">
          {sub === 'none' && <>
            <div className="flex items-center gap-3 px-2.5 py-2.5"><Avatar name={USER.name} size={36} /><div className="min-w-0"><p className="truncate text-[14px] font-semibold text-ink">{USER.name}</p><p className="truncate text-[12px] text-ink-3">{USER.email}</p></div></div>
            <div className="my-1 h-px bg-line" />
            <button role="menuitem" className={row} onClick={() => setOpen(false)}><Icon name="user" size={16} className="text-ink-3" />{t('profile', lang)}</button>
            <button role="menuitem" className={row} onClick={() => setOpen(false)}><Icon name="settings" size={16} className="text-ink-3" />{t('account', lang)}</button>
            {onPortal && <button role="menuitem" className={row} onClick={() => setSub('portal')}><Icon name="layout" size={16} className="text-ink-3" /><span className="flex-1">Portal view</span><span className="text-[12px] text-ink-3">{PORTALS[portal!].role}</span><Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" /></button>}
            <button role="menuitem" className={row} onClick={() => setSub('lang')}><Icon name="globe" size={16} className="text-ink-3" /><span className="flex-1">{t('language', lang)}</span><span className="text-[12px] text-ink-3">{LANGS.find((l) => l.code === lang)?.native}</span><Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" /></button>
            <div className="my-1 h-px bg-line" />
            <button role="menuitem" className={cx(row, 'text-error-700 hover:bg-error-50 hover:text-error-700')} onClick={() => setOpen(false)}><Icon name="logout" size={16} />{t('signOut', lang)}</button>
          </>}
          {sub !== 'none' && <>
            <button className={cx(row, 'font-medium text-ink')} onClick={() => setSub('none')}><Icon name="chevron-left" size={16} className="rtl:-scale-x-100" />{sub === 'lang' ? t('language', lang) : 'Portal view'}</button>
            <div className="my-1 h-px bg-line" />
            {sub === 'lang' && LANGS.map((l) => (
              <button key={l.code} role="menuitemradio" aria-checked={l.code === lang} className={row} onClick={() => { onLang(l.code); setOpen(false); setSub('none'); }}>
                <span className="flex-1">{l.native}</span><span className="text-[12px] text-ink-3">{l.label}{l.dir === 'rtl' ? ' · RTL' : ''}</span>{l.code === lang && <Icon name="check" size={15} className="text-brand-dark" />}
              </button>
            ))}
            {sub === 'portal' && (Object.keys(PORTALS) as PortalKey[]).map((p) => (
              <button key={p} role="menuitemradio" aria-checked={p === portal} className={row} onClick={() => { onPortal?.(p); setOpen(false); setSub('none'); }}>
                <span className="flex-1">{PORTALS[p].name}</span>{p === portal && <Icon name="check" size={15} className="text-brand-dark" />}
              </button>
            ))}
          </>}
        </div>
      )}
    </div>
  );
}

/* ---------- Top bar ---------- */
export function TopBar({ lang, onLang, org, onOrg, portal, onPortal, leading }: { lang: Lang; onLang: (l: Lang) => void; org: Org; onOrg: (o: Org) => void; portal?: PortalKey; onPortal?: (p: PortalKey) => void; leading?: ReactNode }) {
  const [q, setQ] = useState('');
  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur lg:px-6">
      {leading}
      <OrgSwitcher org={org} onChange={onOrg} lang={lang} />
      <SearchField value={q} onChange={setQ} placeholder={t('search', lang)} shortcut="Ctrl K" className="hidden md:block flex-1 max-w-md mx-auto" />
      <div className="ms-auto md:ms-0 flex shrink-0 items-center gap-1">
        <IconButton icon="search" label={t('search', lang)} className="md:hidden" />
        <HelpMenu lang={lang} />
        <NotificationsButton lang={lang} />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
        <ProfileMenu lang={lang} onLang={onLang} portal={portal} onPortal={onPortal} />
      </div>
    </header>
  );
}

/* ---------- Full application shell ---------- */
export function useShellState(initial: { portal?: PortalKey; collapsed?: boolean; active?: string } = {}) {
  const [portal, setPortal] = useState<PortalKey>(initial.portal ?? 'academy');
  const [collapsed, setCollapsed] = useState(initial.collapsed ?? false);
  const [active, setActive] = useState(initial.active ?? 'dashboard');
  const [lang, setLang] = useState<Lang>('en');
  const [org, setOrg] = useState<Org>(orgFor(initial.portal ?? 'academy'));
  const dir = LANGS.find((l) => l.code === lang)!.dir;
  return { portal, setPortal: (p: PortalKey) => { setPortal(p); setActive('dashboard'); setOrg(orgFor(p)); }, collapsed, setCollapsed, active, setActive, lang, setLang, org, setOrg, dir };
}

export function findNav(portal: PortalKey, id: string) {
  for (const g of PORTALS[portal].groups) for (const i of g.items) if (i.id === id) return { group: g, item: i };
  return null;
}

export function AppShell({ s, children, crumbs }: { s: ReturnType<typeof useShellState>; children: ReactNode; crumbs?: { label: string }[] }) {
  const nav = findNav(s.portal, s.active);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setMobileOpen(false); }, [s.active]);
  const items = crumbs ?? [{ label: t('home', s.lang) }, ...(nav?.group.label ? [{ label: nav.group.label }] : []), { label: nav?.item.id === 'dashboard' ? t('dashboard', s.lang) : nav?.item.label ?? '' }];
  return (
    <div dir={s.dir} lang={s.lang} className="flex h-screen min-h-[640px] w-full overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      {/* Desktop & laptop: persistent sidebar. Laptop auto-collapses via breakpoint. */}
      <Sidebar portal={s.portal} active={s.active} onNavigate={s.setActive} collapsed={s.collapsed} onToggle={() => s.setCollapsed(!s.collapsed)} lang={s.lang} className="hidden lg:flex shrink-0" />
      {/* Tablet & mobile: off-canvas drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50 animate-in fade-in" onClick={() => setMobileOpen(false)} />
          <div className="relative h-full w-72 max-w-[85vw] animate-in slide-in-from-left rtl:slide-in-from-right duration-200">
            <Sidebar portal={s.portal} active={s.active} onNavigate={s.setActive} collapsed={false} lang={s.lang} className="w-full" showToggle={false} />
            <IconButton icon="x" label="Close navigation" variant="nav" onClick={() => setMobileOpen(false)} className="absolute top-3.5 end-3" tooltip={false} />
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar lang={s.lang} onLang={s.setLang} org={s.org} onOrg={s.setOrg} portal={s.portal} onPortal={s.setPortal}
          leading={<IconButton icon="menu" label="Open navigation" onClick={() => setMobileOpen(true)} className="lg:hidden" tooltip={false} />} />
        <main className="flex-1 overflow-y-auto">
          <div className={pageContainer}>
            <div className="mb-4"><Breadcrumb items={items} /></div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

/* ---------- Mobile shell (< 768px) ---------- */
export function MobileShell({ s, title, children, actions }: { s: ReturnType<typeof useShellState>; title: string; children: ReactNode; actions?: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const cfg = PORTALS[s.portal];
  useEffect(() => { setDrawer(false); }, [s.active, s.portal]);
  return (
    <div dir={s.dir} lang={s.lang} className="relative flex min-h-screen w-full flex-col bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        {searching ? (
          <div className="flex h-14 items-center gap-2 px-3">
            <SearchField value={q} onChange={setQ} placeholder={t('search', s.lang)} className="flex-1" />
            <button onClick={() => { setSearching(false); setQ(''); }} className={cx('px-2 text-[14px] font-medium text-brand-dark cursor-pointer', focusRing)}>Cancel</button>
          </div>
        ) : (
          <div className="flex h-14 items-center gap-1 px-2">
            <IconButton icon="menu" label="Open navigation" onClick={() => setDrawer(true)} aria-expanded={drawer} tooltip={false} />
            <div className="ms-1 min-w-0 flex-1"><BrandMark onDark={false} collapsed /></div>
            <IconButton icon="search" label={t('search', s.lang)} onClick={() => setSearching(true)} tooltip={false} />
            <NotificationsButton lang={s.lang} />
            <ProfileMenu lang={s.lang} onLang={s.setLang} portal={s.portal} onPortal={s.setPortal} compactTrigger />
          </div>
        )}
        {/* Organization context is always visible under the header */}
        <button onClick={() => setDrawer(true)} className={cx('flex w-full items-center gap-2 border-t border-line bg-brand-50/60 px-4 py-2 text-start cursor-pointer', focusRing)} aria-label={`${t('activeOrg', s.lang)}: ${s.org.name}`}>
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-brand-dark text-[9px] font-bold text-white">{s.org.initials}</span>
          <span className="min-w-0 flex-1 truncate text-[12px] text-ink-2"><b className="font-semibold text-ink">{s.org.name}</b> · {s.org.role}</span>
          <Icon name="chevrons-up-down" size={14} className="text-ink-3" />
        </button>
      </header>

      <main className="flex-1 px-4 py-4">
        <div className="mb-3 flex items-center gap-1 text-[12px] text-ink-3"><Icon name="home" size={13} />{t('home', s.lang)}<Icon name="chevron-right" size={12} className="rtl:-scale-x-100" /><span className="font-medium text-ink">{title}</span></div>
        <div className="mb-4 flex items-start justify-between gap-3"><h1 className="text-h1 font-semibold tracking-tight">{title}</h1>{actions}</div>
        {children}
      </main>

      {drawer && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-ink/50 animate-in fade-in" onClick={() => setDrawer(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-label="Navigation" className="absolute inset-y-0 start-0 flex w-[300px] max-w-[86vw] flex-col bg-nav text-nav-text shadow-modal animate-in slide-in-from-left rtl:slide-in-from-right duration-200">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
              <BrandMark />
              <IconButton icon="x" label="Close navigation" variant="nav" onClick={() => setDrawer(false)} tooltip={false} />
            </div>
            <div className="border-b border-white/10 px-4 py-4">
              <div className="flex items-center gap-3"><Avatar name={USER.name} size={40} tone="light" /><div className="min-w-0"><p className="truncate text-[14px] font-semibold">{USER.name}</p><p className="truncate text-[12px] text-nav-muted">{USER.email}</p></div></div>
              <p className="mt-4 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-nav-muted">{t('activeOrg', s.lang)}</p>
              <MobileOrgPicker s={s} />
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-nav-muted">{cfg.name}</p>
              {cfg.groups.map((g, gi) => (
                <div key={g.id} className={cx(gi > 0 && 'mt-3')}>
                  {g.label && <p className="mb-1 px-3 text-[11px] font-medium uppercase tracking-wider text-nav-muted/80">{g.label}</p>}
                  {g.items.map((it) => {
                    const on = it.id === s.active;
                    return (
                      <button key={it.id} onClick={() => s.setActive(it.id)} aria-current={on ? 'page' : undefined}
                        className={cx('flex h-11 w-full items-center gap-3 rounded-control px-3 text-[15px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent', on ? 'bg-nav-active text-white' : 'text-nav-text/85 hover:bg-nav-hover')}>
                        <Icon name={it.icon} size={19} /><span className="flex-1 text-start">{it.id === 'dashboard' ? t('dashboard', s.lang) : it.label}</span>
                        {it.badge != null && <span className="rounded-full bg-brand-accent/25 px-1.5 text-[11px] font-semibold leading-[18px] text-brand-200">{it.badge}</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="border-t border-white/10 p-3">
              <div className="mb-2 flex flex-wrap gap-1.5 px-1">
                {LANGS.map((l) => <button key={l.code} onClick={() => s.setLang(l.code)} aria-pressed={l.code === s.lang} className={cx('rounded-full px-2.5 py-1 text-[12px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent', l.code === s.lang ? 'bg-nav-text text-nav' : 'bg-white/10 text-nav-text/85 hover:bg-white/15')}>{l.native}</button>)}
              </div>
              <button onClick={() => setDrawer(false)} className="flex h-11 w-full items-center gap-3 rounded-control px-3 text-[15px] font-medium text-nav-text/85 hover:bg-nav-hover cursor-pointer"><Icon name="logout" size={19} />{t('signOut', s.lang)}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MobileOrgPicker({ s }: { s: ReturnType<typeof useShellState> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-control bg-white/8 ring-1 ring-white/15">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded-control">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-dark text-[11px] font-bold text-white">{s.org.initials}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{s.org.name}</span><span className="block text-[12px] text-nav-muted">{s.org.type} · {s.org.role}</span></span>
        <Icon name="chevron-down" size={16} className={cx('text-nav-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="border-t border-white/10 p-1">
          {ORGS.filter((o) => o.id !== s.org.id).map((o) => (
            <li key={o.id}><button onClick={() => { s.setOrg(o); setOpen(false); }} className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-start hover:bg-white/10 cursor-pointer">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white/10 text-[10px] font-bold">{o.initials}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{o.name}</span><span className="block text-[11px] text-nav-muted">{o.type} · {o.role}</span></span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
