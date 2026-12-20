/* VCS Marketplace components — built on the Milestone 1 library (vcs/ui, vcs/icons, vcs/shell). */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Avatar, Badge, Breadcrumb, Button, Checkbox, IconButton, Menu, RadioGroup, TextInput, cx, focusRing, useClickOutside, type MenuItem } from '@/components/ui';
import { BrandMark, LANGS, type Lang } from '@/layouts/AppShell';
import { CERTS, PRODUCTS, TAXONOMY, VENDORS, ALL_LANGS, certOf, vendorOf, categoryOfCert, industryOfCert, fmtPrice, fmtDuration, productCountUnder, certCountUnder, countNodes, type Cert, type Product, type TaxNode, type Vendor } from '@/data/domain/marketplace';

/* ---------------- Routing / app context ---------------- */
export type Route =
  | { name: 'home' } | { name: 'industries' } | { name: 'category'; id: string }
  | { name: 'search'; q?: string; industry?: string; type?: string; vendor?: string }
  | { name: 'vendors' } | { name: 'vendor'; id: string } | { name: 'product'; id: string }
  | { name: 'cart'; step?: 'details'; resumed?: boolean } | { name: 'confirmation'; status: PayStatus };
export type PayStatus = 'processing' | 'confirmed' | 'failed' | 'cancelled' | 'pending';
export type CartLine = { productId: string; qty: number };
export type Ctx = {
  route: Route; go: (r: Route) => void; lang: Lang; setLang: (l: Lang) => void; dir: 'ltr' | 'rtl';
  cart: CartLine[]; add: (id: string) => void; remove: (id: string) => void; setQty: (id: string, q: number) => void; clearCart: () => void;
  /** Unified prototype only: told when a simulated order is confirmed, so the purchase can reach the candidate workspace. */
  confirmed?: (lines: CartLine[]) => void;
  toast: (t: { tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string }) => void;
  lastOrder: CartLine[]; setLastOrder: (c: CartLine[]) => void;
  /* Optional identity hooks (provided by the Milestone 3 auth prototype; absent in the M2 prototype). */
  session?: { name: string; email: string } | null;
  requestAuth?: (mode: 'login' | 'register', returnTo: Route, reason?: 'checkout' | 'signin') => void;
  accountMenu?: MenuItem[];
  /** Opens the vendor registration journey (M3). */
  startVendor?: () => void;
};
export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

/* ---------------- i18n (marketplace chrome) ---------------- */
const T: Record<string, Record<Lang, string>> = {
  industries: { en: 'Browse industries', bn: 'শিল্পক্ষেত্র', ar: 'تصفح القطاعات', fr: 'Secteurs', es: 'Industrias' },
  certs: { en: 'Explore certifications', bn: 'সার্টিফিকেশন', ar: 'استكشف الشهادات', fr: 'Certifications', es: 'Certificaciones' },
  mocks: { en: 'Mock exams', bn: 'মক পরীক্ষা', ar: 'اختبارات تجريبية', fr: 'Examens blancs', es: 'Exámenes de práctica' },
  vendors: { en: 'Vendors', bn: 'প্রদানকারী', ar: 'المزوّدون', fr: 'Fournisseurs', es: 'Proveedores' },
  login: { en: 'Sign in', bn: 'সাইন ইন', ar: 'تسجيل الدخول', fr: 'Se connecter', es: 'Iniciar sesión' },
  signup: { en: 'Sign up', bn: 'সাইন আপ', ar: 'إنشاء حساب', fr: 'S’inscrire', es: 'Registrarse' },
  search: { en: 'Search certifications, mock exams or vendors', bn: 'সার্টিফিকেশন, মক পরীক্ষা বা প্রদানকারী খুঁজুন', ar: 'ابحث عن الشهادات أو الاختبارات أو المزوّدين', fr: 'Rechercher certifications, examens blancs, fournisseurs', es: 'Buscar certificaciones, exámenes o proveedores' },
  searchBtn: { en: 'Search', bn: 'খুঁজুন', ar: 'بحث', fr: 'Rechercher', es: 'Buscar' },
  heroTitle: { en: 'Prepare with Confidence. Practice with Purpose.', bn: 'আত্মবিশ্বাসের সাথে প্রস্তুতি নিন। উদ্দেশ্য নিয়ে অনুশীলন করুন।', ar: 'استعد بثقة. تدرّب بهدف.', fr: 'Préparez-vous en confiance. Pratiquez avec méthode.', es: 'Prepárese con confianza. Practique con propósito.' },
  heroBody: { en: 'Discover professional certification practice examinations and prepare for your next career milestone with industry-focused assessments.', bn: 'পেশাদার সার্টিফিকেশন অনুশীলন পরীক্ষা খুঁজুন এবং শিল্পভিত্তিক মূল্যায়নের মাধ্যমে আপনার পরবর্তী ক্যারিয়ার লক্ষ্যের জন্য প্রস্তুতি নিন।', ar: 'اكتشف اختبارات تدريبية للشهادات المهنية واستعد لمحطتك المهنية التالية من خلال تقييمات متخصصة حسب القطاع.', fr: 'Découvrez des examens d’entraînement aux certifications professionnelles et préparez votre prochaine étape de carrière avec des évaluations sectorielles.', es: 'Descubra exámenes de práctica para certificaciones profesionales y prepare su próximo hito profesional con evaluaciones por industria.' },
};
export const tr = (k: keyof typeof T, l: Lang) => T[k][l];

/* ---------------- Small shared pieces ---------------- */
export function SampleBadge({ className }: { className?: string }) {
  return <span title="Illustrative sample data — not connected to the marketplace API" className={cx('inline-flex items-center gap-1 rounded-full border border-dashed border-warning/50 bg-warning-50 px-2 py-0.5 text-[11px] font-medium text-warning-700', className)}><Icon name="info" size={11} />Sample data</span>;
}
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto w-full max-w-[1280px] px-4 md:px-6 lg:px-8 [&>*]:min-w-0', className)}>{children}</div>;
}
export function SectionHead({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div><h2 className="text-h2 font-semibold tracking-tight text-ink">{title}</h2>{body && <p className="mt-1 max-w-2xl text-[14px] text-ink-3">{body}</p>}</div>
      {action}
    </div>
  );
}
export function Thumb({ icon, size = 'md', tone = 'brand' }: { icon: IconName; size?: 'sm' | 'md' | 'lg'; tone?: 'brand' | 'solid' }) {
  const s = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-16 w-16' }[size];
  return <span className={cx('flex shrink-0 items-center justify-center rounded-card', s, tone === 'solid' ? 'bg-brand-dark text-white' : 'bg-brand-50 text-brand-dark ring-1 ring-inset ring-brand-100')}><Icon name={icon} size={size === 'lg' ? 28 : size === 'sm' ? 17 : 21} /></span>;
}
export function VendorLogo({ v, size = 40 }: { v: Vendor; size?: number }) {
  return <span style={{ width: size, height: size, fontSize: size * 0.34 }} className="flex shrink-0 items-center justify-center rounded-control border border-line bg-surface font-bold text-brand-dark shadow-card">{v.initials}</span>;
}
export const industryIcon = (n: TaxNode): IconName => n.icon ?? 'folder';
export const DisclaimerNote = ({ compact }: { compact?: boolean }) => (
  <p className={cx('flex items-start gap-2 text-ink-3', compact ? 'text-[12px]' : 'text-[13px]')}><Icon name="info" size={compact ? 13 : 15} className="mt-0.5 shrink-0" />Independent practice examination. VCS and its vendors do not issue official certifications and do not guarantee results in any official examination.</p>
);

/* ---------------- 1. Marketplace header ---------------- */
export function MarketHeader() {
  const { go, lang, setLang, cart, route, toast, requestAuth, session, accountMenu } = useApp();
  const authAs = (m: 'login' | 'register') => (requestAuth ? requestAuth(m, route, 'signin') : toast({ tone: 'info', title: 'Sign-in & registration', body: 'Authentication flows are designed in a later milestone.' }));
  const auth = () => authAs('login');
  const [mobile, setMobile] = useState(false);
  const [q, setQ] = useState('');
  const count = cart.reduce((a, c) => a + c.qty, 0);
  const links: { label: string; r: Route; on: boolean }[] = [
    { label: tr('industries', lang), r: { name: 'industries' }, on: route.name === 'industries' || route.name === 'category' },
    { label: tr('certs', lang), r: { name: 'search' }, on: route.name === 'search' && !('type' in route && route.type) },
    { label: tr('mocks', lang), r: { name: 'search', type: 'Mock examination' }, on: route.name === 'search' && 'type' in route && !!route.type },
    { label: tr('vendors', lang), r: { name: 'vendors' }, on: route.name === 'vendors' || route.name === 'vendor' },
  ];
  return (
    <>
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
      <Container className="flex h-16 items-center gap-3">
        <IconButton icon="menu" label="Open menu" className="lg:hidden -ms-2" onClick={() => setMobile(true)} tooltip={false} />
        <button onClick={() => go({ name: 'home' })} className={cx('shrink-0 rounded-control', focusRing)} aria-label="VCS marketplace home"><span className="xl:hidden"><BrandMark onDark={false} sub="Marketplace" /></span><span className="hidden xl:block"><BrandMark onDark={false} sub="Certification Preparation Marketplace" /></span></button>
        <nav aria-label="Marketplace" className="ms-2 hidden items-center gap-0.5 lg:flex xl:ms-4 xl:gap-1">
          {links.map((l) => <button key={l.label} onClick={() => go(l.r)} aria-current={l.on ? 'page' : undefined} className={cx('rounded-control px-2 py-2 text-[13px] font-medium whitespace-nowrap cursor-pointer xl:px-3 xl:text-[14px]', focusRing, l.on ? 'text-brand-dark bg-brand-50' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>{l.label}</button>)}
        </nav>
        <form onSubmit={(e) => { e.preventDefault(); go({ name: 'search', q }); }} className="relative ms-auto hidden w-64 xl:block" role="search">
          <Icon name="search" size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('searchBtn', lang) + '…'} aria-label={tr('search', lang)} className="h-9 w-full rounded-control border border-line bg-surface-2 ps-9 pe-3 text-[14px] text-ink placeholder:text-ink-3 focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-accent/25" />
        </form>
        <div className="ms-auto flex items-center gap-1 xl:ms-2">
          <IconButton icon="search" label="Search" className="xl:hidden" onClick={() => go({ name: 'search' })} />
          <span className="hidden sm:inline-flex"><LangMenu /></span>
          <span className="relative">
            <IconButton icon="cart" label={`Cart, ${count} item${count === 1 ? '' : 's'}`} onClick={() => go({ name: 'cart' })} badge={count || undefined} />
          </span>
          <span className="mx-1 hidden h-6 w-px bg-line md:block" />
          {session ? (
            <Menu width="w-60" items={accountMenu ?? []} header={<div className="px-2.5 py-1.5"><p className="truncate text-[13px] font-semibold">{session.name}</p><p className="truncate text-[12px] text-ink-3">{session.email}</p></div>}
              trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Account menu for ${session.name}`} className={cx('ms-1 flex items-center gap-1.5 rounded-full p-0.5 pe-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Avatar name={session.name} size={30} /><Icon name="chevron-down" size={14} className="hidden text-ink-3 sm:block" /></button>} />
          ) : <span className="hidden items-center gap-1 md:flex"><Button variant="ghost" size="sm" onClick={auth}>{tr('login', lang)}</Button><Button size="sm" onClick={() => authAs('register')}>{tr('signup', lang)}</Button></span>}
        </div>
      </Container>
    </header>
      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50 animate-in fade-in" onClick={() => setMobile(false)} />
          <div role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 start-0 flex w-[300px] max-w-[86vw] flex-col bg-surface shadow-modal animate-in slide-in-from-left rtl:slide-in-from-right duration-200">
            <div className="flex h-16 items-center justify-between border-b border-line px-4"><BrandMark onDark={false} /><IconButton icon="x" label="Close menu" onClick={() => setMobile(false)} tooltip={false} /></div>
            <nav className="flex-1 overflow-y-auto p-3">
              {[{ label: 'Home', r: { name: 'home' } as Route, icon: 'home' as IconName }, ...links.map((l, i) => ({ ...l, icon: (['layers', 'award', 'clipboard', 'store'] as IconName[])[i] }))].map((l) => (
                <button key={l.label} onClick={() => { go(l.r); setMobile(false); }} className={cx('flex h-12 w-full items-center gap-3 rounded-control px-3 text-[15px] font-medium text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name={l.icon} size={19} className="text-ink-3" />{l.label}</button>
              ))}
              <div className="my-3 h-px bg-line" />
              <p className="px-3 pb-2 text-[12px] font-semibold uppercase tracking-wider text-ink-3">Language</p>
              <div className="flex flex-wrap gap-1.5 px-2">{LANGS.map((l) => <button key={l.code} onClick={() => setLang(l.code)} aria-pressed={l.code === lang} className={cx('inline-flex min-h-10 items-center rounded-full border px-3 py-1.5 text-[13px] font-medium cursor-pointer', focusRing, l.code === lang ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line text-ink-2')}>{l.native}</button>)}</div>
            </nav>
            {!session && <div className="grid grid-cols-2 gap-2 border-t border-line p-3"><Button variant="outline" onClick={() => { setMobile(false); auth(); }}>{tr('login', lang)}</Button><Button onClick={() => { setMobile(false); authAs('register'); }}>{tr('signup', lang)}</Button></div>}
          </div>
        </div>
      )}
    </>
  );
}

export function LangMenu({ onDark }: { onDark?: boolean }) {
  const { lang, setLang } = useApp();
  const cur = LANGS.find((l) => l.code === lang)!;
  return (
    <Menu width="w-52" items={LANGS.map((l) => ({ label: `${l.native}${l.dir === 'rtl' ? '  (RTL)' : ''}`, checked: l.code === lang, onSelect: () => setLang(l.code) }))}
      header={<p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Language</p>}
      trigger={({ toggle, open }) => (
        <button onClick={toggle} aria-expanded={open} aria-label={`Language: ${cur.label}`} className={cx('flex h-9 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium cursor-pointer', focusRing, onDark ? 'text-nav-text/85 hover:bg-white/10' : 'text-ink-2 hover:bg-surface-2')}>
          <Icon name="globe" size={17} /><span className="hidden sm:inline">{cur.code.toUpperCase()}</span>
        </button>
      )} />
  );
}

/* ---------------- 2. Search bar with suggestions ---------------- */
export function MarketSearch({ size = 'lg', initial = '', autoFocus }: { size?: 'md' | 'lg'; initial?: string; autoFocus?: boolean }) {
  const { go, lang } = useApp();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLFormElement>(open, () => setOpen(false));
  const ql = q.trim().toLowerCase();
  const certHits = ql ? CERTS.filter((c) => (c.name + c.code).toLowerCase().includes(ql)).slice(0, 4) : [];
  const vendHits = ql ? VENDORS.filter((v) => v.name.toLowerCase().includes(ql)).slice(0, 2) : [];
  const indHits = ql ? TAXONOMY.filter((n) => n.name.toLowerCase().includes(ql)).slice(0, 2) : [];
  const has = certHits.length + vendHits.length + indHits.length > 0;
  const big = size === 'lg';
  return (
    <form ref={ref} role="search" onSubmit={(e) => { e.preventDefault(); setOpen(false); go({ name: 'search', q }); }} className="relative w-full">
      <div className={cx('flex items-center gap-2 rounded-card border border-line bg-surface shadow-card focus-within:border-brand focus-within:ring-2 focus-within:ring-brand-accent/25', big ? 'p-1.5 ps-4' : 'p-1 ps-3')}>
        <Icon name="search" size={big ? 20 : 17} className="shrink-0 text-ink-3" />
        <input autoFocus={autoFocus} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={tr('search', lang)} aria-label={tr('search', lang)} aria-autocomplete="list" aria-expanded={open && has}
          className={cx('min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-3 focus:outline-none', big ? 'h-11 text-[16px]' : 'h-9 text-[14px]')} />
        {q && <IconButton icon="x" label="Clear search" size="sm" tooltip={false} type="button" onClick={() => setQ('')} />}
        <Button type="submit" aria-label={tr('searchBtn', lang)} size={big ? 'lg' : 'md'} className={big ? 'px-6' : ''}><span className="hidden sm:inline">{tr('searchBtn', lang)}</span><Icon name="search" size={16} className="sm:hidden" /></Button>
      </div>
      {open && has && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 rounded-card border border-line bg-surface p-1.5 text-start shadow-pop">
          {indHits.map((n) => <SuggestRow key={n.id} icon={industryIcon(n)} label={n.name} meta="Industry" onClick={() => go({ name: 'category', id: n.id })} />)}
          {certHits.map((c) => <SuggestRow key={c.id} icon="award" label={c.name} meta={`${c.code} · ${industryOfCert(c).name}`} onClick={() => go({ name: 'search', q: c.name })} />)}
          {vendHits.map((v) => <SuggestRow key={v.id} icon="store" label={v.name} meta="Vendor" onClick={() => go({ name: 'vendor', id: v.id })} />)}
          <button type="submit" className={cx('mt-1 flex w-full items-center gap-2 rounded-md border-t border-line px-3 py-2 text-[13px] font-medium text-brand-dark hover:bg-brand-50 cursor-pointer', focusRing)}><Icon name="search" size={14} />See all results for “{q}”</button>
        </div>
      )}
    </form>
  );
}
function SuggestRow({ icon, label, meta, onClick }: { icon: IconName; label: string; meta: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={cx('flex w-full items-center gap-3 rounded-md px-3 py-2 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name={icon} size={16} className="text-ink-3" /><span className="min-w-0 flex-1 truncate text-[14px] text-ink">{label}</span><span className="shrink-0 text-[12px] text-ink-3">{meta}</span></button>;
}

/* ---------------- 3. Industry card ---------------- */
export function IndustryCard({ n, variant = 'default' }: { n: TaxNode; variant?: 'default' | 'detailed' }) {
  const { go } = useApp();
  const certs = certCountUnder(n), cats = n.children?.length ?? 0;
  return (
    <article className="group flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-card transition-shadow hover:shadow-pop">
      <div className="flex items-start gap-3"><Thumb icon={industryIcon(n)} /><div className="min-w-0"><h3 className="text-h3 font-semibold text-ink">{n.name}</h3><p className="mt-0.5 text-[13px] text-ink-3">{n.desc}</p></div></div>
      {variant === 'detailed' && cats > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">{n.children!.slice(0, 4).map((c) => <li key={c.id}><button onClick={() => go({ name: 'category', id: c.id })} className={cx('rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] text-ink-2 hover:border-brand hover:text-brand-dark cursor-pointer', focusRing)}>{c.name}</button></li>)}{cats > 4 && <li className="px-1 py-1 text-[12px] text-ink-3">+{cats - 4} more</li>}</ul>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <p className="text-[12px] tabular text-ink-3"><b className="font-semibold text-ink">{certs}</b> certification{certs === 1 ? '' : 's'} · {cats} categories</p>
        <Button variant="link" size="sm" rightIcon="arrow-right" onClick={() => go({ name: 'category', id: n.id })} aria-label={`Explore ${n.name}`}>Explore</Button>
      </div>
    </article>
  );
}

/* ---------------- 4. Category card ---------------- */
export function CategoryCard({ n }: { n: TaxNode }) {
  const { go } = useApp();
  const subs = countNodes(n), prods = productCountUnder(n);
  return (
    <button onClick={() => go({ name: 'category', id: n.id })} className={cx('group flex h-full flex-col rounded-card border border-line bg-surface p-4 text-start shadow-card transition-all hover:border-brand-200 hover:shadow-pop cursor-pointer', focusRing)}>
      <div className="flex items-center gap-3"><Thumb icon={n.icon ?? 'folder'} size="sm" /><h3 className="min-w-0 flex-1 text-[15px] font-semibold text-ink">{n.name}</h3><Icon name="chevron-right" size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" /></div>
      <p className="mt-2 text-[13px] text-ink-3">{n.desc}</p>
      <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
        {subs > 0 && <Badge tone="neutral">{subs} subcategor{subs === 1 ? 'y' : 'ies'}</Badge>}
        <Badge tone={prods ? 'brand' : 'neutral'}>{prods} product{prods === 1 ? '' : 's'}</Badge>
      </div>
    </button>
  );
}

/* ---------------- 5. Certification card ---------------- */
export function CertificationCard({ c }: { c: Cert }) {
  const { go } = useApp();
  const ind = industryOfCert(c), cat = categoryOfCert(c);
  const prods = PRODUCTS.filter((p) => p.certId === c.id);
  const vendors = [...new Set(prods.map((p) => p.vendorId))].map(vendorOf);
  return (
    <article className="flex h-full min-w-0 flex-col rounded-card border border-line bg-surface p-5 shadow-card transition-shadow hover:shadow-pop">
      <div className="flex items-start gap-3"><Thumb icon={industryIcon(ind)} /><div className="min-w-0 flex-1"><p className="text-[12px] font-medium text-brand-dark">{ind.name} · {cat.name}</p><h3 className="mt-0.5 text-[15px] font-semibold leading-snug text-ink">{c.name}</h3><p className="mt-0.5 font-mono text-[11px] text-ink-3">{c.code} · {c.level}</p></div></div>
      <p className="mt-3 text-[12px] text-ink-3">Awarding body: {c.body}</p>
      <p className="text-[12px] text-ink-3">Preparation by: {vendors.map((v) => v.name).join(', ') || '—'}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
        <Badge tone={prods.length ? 'brand' : 'neutral'}>{prods.length} preparation product{prods.length === 1 ? '' : 's'}</Badge>
        <Button variant="link" size="sm" rightIcon="arrow-right" onClick={() => go({ name: 'search', q: c.name })}>View details</Button>
      </div>
    </article>
  );
}

/* ---------------- 6. Vendor card ---------------- */
export function VendorCard({ v }: { v: Vendor }) {
  const { go } = useApp();
  const n = PRODUCTS.filter((p) => p.vendorId === v.id && p.availability === 'Available').length;
  return (
    <article className="flex h-full min-w-0 flex-col rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex items-center gap-3"><VendorLogo v={v} size={44} /><div className="min-w-0"><h3 className="flex items-center gap-1.5 text-[15px] font-semibold text-ink"><span className="truncate">{v.name}</span>{v.verified && <Icon name="badge-check" size={16} className="shrink-0 text-brand" aria-label="Verified vendor" />}</h3><p className="text-[12px] text-ink-3">{n} published product{n === 1 ? '' : 's'}</p></div></div>
      <p className="mt-3 text-[13px] text-ink-2">{v.tagline}</p>
      <ul className="mt-3 flex flex-wrap gap-1.5">{v.industries.map((i) => <li key={i}><Badge tone="neutral">{TAXONOMY.find((t) => t.id === i)?.name}</Badge></li>)}</ul>
      <div className="mt-auto pt-4"><Button variant="outline" size="sm" className="w-full" onClick={() => go({ name: 'vendor', id: v.id })}>View vendor</Button></div>
    </article>
  );
}

/* ---------------- 7. Mock examination product card ---------------- */
export function ProductCard({ p, layout = 'grid' }: { p: Product; layout?: 'grid' | 'row' }) {
  const { go, add, cart } = useApp();
  const c = certOf(p.certId), v = vendorOf(p.vendorId), ind = industryOfCert(c);
  const inCart = cart.some((l) => l.productId === p.id);
  const soon = p.availability === 'Coming soon';
  const meta = (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
      <li className="flex items-center gap-1"><Icon name="list" size={13} className="text-ink-3" /><span className="tabular">{p.questions}</span> questions</li>
      <li className="flex items-center gap-1"><Icon name="clock" size={13} className="text-ink-3" />{fmtDuration(p.duration)}</li>
      <li className="flex items-center gap-1"><Icon name="globe" size={13} className="text-ink-3" />{p.languages.length > 2 ? `${p.languages[0]} +${p.languages.length - 1}` : p.languages.join(', ')}</li>
    </ul>
  );
  const rating = p.rating && <span className="inline-flex items-center gap-1 text-[12px] text-ink-2"><Icon name="star" size={13} className="text-warning" fill="currentColor" /><b className="font-semibold tabular">{p.rating.avg.toFixed(1)}</b><span className="text-ink-3">({p.rating.count})</span><SampleBadge className="ms-1" /></span>;
  const actions = (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => go({ name: 'product', id: p.id })}>View details</Button>
      <IconButton icon={inCart ? 'check' : 'cart'} label={soon ? 'Not yet available' : inCart ? 'In cart' : 'Add to cart'} variant={inCart ? 'outline' : 'primary'} size="sm" disabled={soon} onClick={() => !inCart && add(p.id)} />
    </div>
  );
  if (layout === 'row') return (
    <article className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:flex-row sm:items-center sm:p-5">
      <Thumb icon={industryIcon(ind)} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><Badge tone="brand">{p.type}</Badge><Badge tone="neutral">{p.difficulty}</Badge>{soon && <Badge tone="warning" dot>Coming soon</Badge>}</div>
        <button onClick={() => go({ name: 'product', id: p.id })} className={cx('mt-1.5 text-start text-[16px] font-semibold leading-snug text-ink hover:text-brand-dark cursor-pointer rounded', focusRing)}>{p.title}</button>
        <p className="mt-0.5 text-[13px] text-ink-3">Prepares for {c.name} ({c.code}) · by <button onClick={() => go({ name: 'vendor', id: v.id })} className="font-medium text-ink-2 hover:text-brand-dark hover:underline cursor-pointer">{v.name}</button></p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">{meta}{rating}</div>
      </div>
      <div className="flex items-center justify-between gap-4 border-t border-line pt-3 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
        <p className="text-h2 font-semibold tabular text-ink">{fmtPrice(p.price)}</p>{actions}
      </div>
    </article>
  );
  return (
    <article className="flex h-full flex-col rounded-card border border-line bg-surface shadow-card transition-shadow hover:shadow-pop">
      <div className="flex items-start justify-between gap-3 p-5 pb-0"><Thumb icon={industryIcon(ind)} /><div className="flex flex-wrap justify-end gap-1.5"><Badge tone="brand">{p.type}</Badge>{soon && <Badge tone="warning" dot>Coming soon</Badge>}</div></div>
      <div className="flex flex-1 flex-col p-5 pt-3">
        <button onClick={() => go({ name: 'product', id: p.id })} className={cx('text-start text-[15px] font-semibold leading-snug text-ink hover:text-brand-dark cursor-pointer rounded', focusRing)}>{p.title}</button>
        <p className="mt-1 text-[12px] text-ink-3">{c.name} · {v.name}</p>
        <div className="mt-3">{meta}</div>
        {rating && <div className="mt-2">{rating}</div>}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-4 mt-4"><p className="text-h2 font-semibold tabular text-ink">{fmtPrice(p.price)}</p>{actions}</div>
      </div>
    </article>
  );
}

/* ---------------- 8. Product pricing panel ---------------- */
export function PricingPanel({ p, sticky }: { p: Product; sticky?: boolean }) {
  const { add, cart, go, requestAuth, session } = useApp();
  const inCart = cart.some((l) => l.productId === p.id);
  const soon = p.availability === 'Coming soon';
  return (
    <aside aria-label="Purchase" className={cx('rounded-card border border-line bg-surface shadow-pop', sticky && 'lg:sticky lg:top-24')}>
      <div className="p-5">
        <p className="text-[12px] font-medium uppercase tracking-wider text-ink-3">{p.type}</p>
        <div className="mt-1 flex items-baseline gap-2"><p className="text-display font-semibold tabular text-ink">{fmtPrice(p.price)}</p>{p.price > 0 && <span className="text-[13px] text-ink-3">{p.currency} · one-time</span>}</div>
        <p className="mt-1 text-[12px] text-ink-3">Taxes, if applicable, are calculated at checkout.</p>
        <ul className="mt-4 space-y-2 text-[13px] text-ink-2">
          {p.includes.map((i) => <li key={i} className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-success" />{i}</li>)}
          <li className="flex gap-2"><Icon name="refresh" size={15} className="mt-0.5 shrink-0 text-success" />{p.attempts} attempt{p.attempts > 1 ? 's' : ''} · access for {p.accessDays} days</li>
        </ul>
        {p.couponEligible && p.price > 0 && <p className="mt-4 flex items-center gap-2 rounded-control bg-brand-50 px-3 py-2 text-[12px] font-medium text-brand-dark"><Icon name="ticket" size={15} />Coupon codes accepted at checkout</p>}
        <div className="mt-4 flex flex-col gap-2">
          {soon ? <Button size="lg" disabled>Not yet available</Button>
            : inCart ? <Button size="lg" leftIcon="cart" onClick={() => go({ name: 'cart' })}>Go to cart</Button>
            : <Button size="lg" leftIcon="cart" onClick={() => add(p.id)}>{p.price === 0 ? 'Add free product' : 'Add to cart'}</Button>}
          {!soon && !inCart && <Button size="lg" variant="outline" onClick={() => { add(p.id); if (requestAuth && !session) requestAuth('login', { name: 'cart', step: 'details', resumed: true }, 'checkout'); else go({ name: 'cart' }); }}>Buy now</Button>}
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-line bg-surface-2 px-5 py-3 text-[12px] text-ink-3 rounded-b-card"><Icon name="lock" size={14} className="text-success" />Secure checkout via an external payment provider. VCS never sees your card details.</div>
    </aside>
  );
}

/* ---------------- 9. Filter sidebar ---------------- */
export type Filters = { industries: string[]; categories: string[]; certs: string[]; vendors: string[]; price: [number, number]; langs: string[]; types: string[]; difficulty: string[]; availability: 'all' | 'Available' | 'Coming soon' };
export const emptyFilters: Filters = { industries: [], categories: [], certs: [], vendors: [], price: [0, 100], langs: [], types: [], difficulty: [], availability: 'all' };
export function FilterSidebar({ f, set, counts }: { f: Filters; set: (f: Filters) => void; counts: (key: keyof Filters, value: string) => number }) {
  const toggle = (k: 'industries' | 'categories' | 'certs' | 'vendors' | 'langs' | 'types' | 'difficulty', v: string) => set({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const cats = TAXONOMY.filter((t) => !f.industries.length || f.industries.includes(t.id)).flatMap((t) => t.children ?? []);
  const certs = CERTS.filter((c) => !f.industries.length || f.industries.includes(industryOfCert(c).id));
  return (
    <div className="flex flex-col divide-y divide-line">
      <FilterGroup title="Industry">{TAXONOMY.map((t) => <FCheck key={t.id} label={t.name} n={counts('industries', t.id)} on={f.industries.includes(t.id)} onChange={() => toggle('industries', t.id)} />)}</FilterGroup>
      <FilterGroup title="Category" collapsible initial={false}>{cats.map((c) => <FCheck key={c.id} label={c.name} n={counts('categories', c.id)} on={f.categories.includes(c.id)} onChange={() => toggle('categories', c.id)} />)}</FilterGroup>
      <FilterGroup title="Certification" collapsible initial={false}>{certs.map((c) => <FCheck key={c.id} label={c.name} n={counts('certs', c.id)} on={f.certs.includes(c.id)} onChange={() => toggle('certs', c.id)} />)}</FilterGroup>
      <FilterGroup title="Vendor">{VENDORS.map((v) => <FCheck key={v.id} label={v.name} n={counts('vendors', v.id)} on={f.vendors.includes(v.id)} onChange={() => toggle('vendors', v.id)} />)}</FilterGroup>
      <FilterGroup title="Price (USD)">
        <div className="flex items-center gap-2">
          <TextInput aria-label="Minimum price" type="number" min={0} value={f.price[0]} onChange={(e) => set({ ...f, price: [Math.max(0, Number(e.target.value)), f.price[1]] })} />
          <span className="text-ink-3">–</span>
          <TextInput aria-label="Maximum price" type="number" min={0} value={f.price[1]} onChange={(e) => set({ ...f, price: [f.price[0], Number(e.target.value)] })} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">{([[0, 0, 'Free'], [0, 30, 'Under $30'], [30, 50, '$30–50'], [50, 100, '$50+']] as const).map(([a, b, l]) => <button key={l} onClick={() => set({ ...f, price: [a, b] })} className={cx('rounded-full border px-2.5 py-1 text-[12px] cursor-pointer', focusRing, f.price[0] === a && f.price[1] === b ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line text-ink-2 hover:border-line-strong')}>{l}</button>)}</div>
      </FilterGroup>
      <FilterGroup title="Language">{ALL_LANGS.map((l) => <FCheck key={l} label={l} n={counts('langs', l)} on={f.langs.includes(l)} onChange={() => toggle('langs', l)} />)}</FilterGroup>
      <FilterGroup title="Product type">{(['Mock examination', 'Practice bundle', 'Readiness assessment', 'Question set'] as const).map((t) => <FCheck key={t} label={t} n={counts('types', t)} on={f.types.includes(t)} onChange={() => toggle('types', t)} />)}</FilterGroup>
      <FilterGroup title="Difficulty">{(['Beginner', 'Intermediate', 'Advanced'] as const).map((t) => <FCheck key={t} label={t} n={counts('difficulty', t)} on={f.difficulty.includes(t)} onChange={() => toggle('difficulty', t)} />)}</FilterGroup>
      <FilterGroup title="Availability"><RadioGroup name="avail" value={f.availability} onChange={(v) => set({ ...f, availability: v as Filters['availability'] })} options={[{ value: 'all', label: 'All' }, { value: 'Available', label: 'Available now' }, { value: 'Coming soon', label: 'Coming soon' }]} /></FilterGroup>
    </div>
  );
}
function FilterGroup({ title, children, collapsible, initial = true }: { title: string; children: ReactNode; collapsible?: boolean; initial?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <fieldset className="py-4 first:pt-0">
      <legend className="w-full">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cx('flex w-full items-center justify-between text-[13px] font-semibold text-ink cursor-pointer rounded', focusRing)}>{title}<Icon name="chevron-down" size={15} className={cx('text-ink-3 transition-transform', open && 'rotate-180')} /></button>
      </legend>
      {open && <div className={cx('mt-3 flex flex-col gap-2.5', collapsible && 'max-h-56 overflow-y-auto pe-1')}>{children}</div>}
    </fieldset>
  );
}
function FCheck({ label, n, on, onChange }: { label: string; n: number; on: boolean; onChange: () => void }) {
  return <div className="flex items-start justify-between gap-2"><Checkbox checked={on} onChange={onChange} label={<span className={cx(n === 0 && !on && 'text-ink-3')}>{label}</span>} /><span className="pt-0.5 text-[12px] tabular text-ink-3">{n}</span></div>;
}

/* ---------------- 10. Sort dropdown ---------------- */
export type SortKey = 'relevance' | 'newest' | 'price-asc' | 'price-desc' | 'popular';
export const SORTS: { key: SortKey; label: string }[] = [{ key: 'relevance', label: 'Relevance' }, { key: 'newest', label: 'Newest' }, { key: 'price-asc', label: 'Price: low to high' }, { key: 'price-desc', label: 'Price: high to low' }, { key: 'popular', label: 'Most popular' }];
export function SortDropdown({ value, onChange }: { value: SortKey; onChange: (s: SortKey) => void }) {
  return (
    <Menu width="w-56" items={SORTS.map((s) => ({ label: s.label, checked: s.key === value, onSelect: () => onChange(s.key) }))}
      header={<p className="px-2.5 py-1 text-[11px] text-ink-3">“Most popular” uses enrolment counts from the API.</p>}
      trigger={({ toggle, open }) => <Button variant="outline" size="md" rightIcon="chevron-down" onClick={toggle} aria-expanded={open} aria-label={`Sort by: ${SORTS.find((s) => s.key === value)?.label}`}><span className="text-ink-3 font-normal">Sort:</span> {SORTS.find((s) => s.key === value)?.label}</Button>} />
  );
}

/* ---------------- 11. Product specification list ---------------- */
export function SpecList({ items }: { items: { icon: IconName; label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2">
      {items.map((s) => (
        <div key={s.label} className="flex items-start gap-3 bg-surface px-4 py-3">
          <Icon name={s.icon} size={17} className="mt-0.5 shrink-0 text-brand-dark" />
          <div className="min-w-0"><dt className="text-[12px] text-ink-3">{s.label}</dt><dd className="text-[14px] font-medium text-ink">{s.value}</dd></div>
        </div>
      ))}
    </dl>
  );
}

/* ---------------- 12. Vendor profile header ---------------- */
export function VendorHeader({ v }: { v: Vendor }) {
  const { toast } = useApp();
  const n = PRODUCTS.filter((p) => p.vendorId === v.id && p.availability === 'Available').length;
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <div className="h-20 rounded-t-card bg-nav sm:h-24" aria-hidden="true" />
      <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-6">
        <div className="-mt-10 rounded-card bg-surface p-1.5 shadow-pop w-fit"><VendorLogo v={v} size={72} /></div>
        <div className="min-w-0 flex-1 sm:pb-1">
          <h1 className="flex flex-wrap items-center gap-2 text-h1 font-semibold tracking-tight text-ink">{v.name}{v.verified ? <Badge tone="success" dot>Verified vendor</Badge> : <Badge tone="neutral">Verification pending</Badge>}</h1>
          <p className="mt-1 text-[14px] text-ink-2">{v.tagline}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
            <span className="flex items-center gap-1"><Icon name="clipboard" size={14} /><b className="font-semibold text-ink tabular">{n}</b> published products</span>
            <span className="flex items-center gap-1"><Icon name="calendar" size={14} />On VCS since {v.since}</span>
            {v.website && <a href="#" onClick={(e) => e.preventDefault()} className="flex items-center gap-1 font-medium text-brand-dark hover:underline"><Icon name="external" size={14} />{v.website}</a>}
          </div>
        </div>
        <div className="flex gap-2 sm:pb-1"><Button variant="outline" leftIcon="mail" onClick={() => toast({ tone: 'info', title: 'Contact form', body: 'Messages are relayed through VCS support; vendor emails are never shown.' })}>Contact vendor</Button></div>
      </div>
    </section>
  );
}

/* ---------------- 13. Breadcrumb (marketplace) ---------------- */
export function MarketBreadcrumb({ items }: { items: { label: string; route?: Route }[] }) {
  const { go } = useApp();
  return <Breadcrumb items={items.map((i) => ({ label: i.label, onClick: i.route ? () => go(i.route!) : undefined }))} />;
}

/* ---------------- 14. Coupon input ---------------- */
export type Coupon = { code: string; pct: number } | null;
export function CouponInput({ value, onApply, eligible }: { value: Coupon; onApply: (c: Coupon) => void; eligible: boolean }) {
  const [code, setCode] = useState('');
  const [state, setState] = useState<'idle' | 'checking' | 'error'>('idle');
  const [err, setErr] = useState('');
  const apply = () => {
    if (!code.trim()) { setState('error'); setErr('Enter a coupon code'); return; }
    setState('checking');
    setTimeout(() => {
      if (!eligible) { setState('error'); setErr('No items in your cart are eligible for coupons'); return; }
      if (code.trim().toUpperCase() === 'SAMPLE10') { onApply({ code: 'SAMPLE10', pct: 10 }); setState('idle'); setCode(''); }
      else { setState('error'); setErr('This code is not valid or has expired'); }
    }, 700);
  };
  if (value) return (
    <div className="flex items-center justify-between gap-2 rounded-control border border-success/30 bg-success-50 px-3 py-2">
      <span className="flex items-center gap-2 text-[13px] text-success-700"><Icon name="ticket" size={15} /><b className="font-mono">{value.code}</b> applied · {value.pct}% off eligible items</span>
      <button onClick={() => onApply(null)} className={cx('text-[12px] font-medium text-ink-2 hover:text-error-700 cursor-pointer rounded', focusRing)}>Remove</button>
    </div>
  );
  return (
    <div>
      <label htmlFor="coupon" className="text-[13px] font-medium text-ink">Coupon code</label>
      <div className="mt-1.5 flex gap-2">
        <TextInput id="coupon" className="flex-1" value={code} onChange={(e) => { setCode(e.target.value); setState('idle'); }} onKeyDown={(e) => e.key === 'Enter' && apply()} placeholder="e.g. SAMPLE10" invalid={state === 'error'} />
        <Button variant="outline" loading={state === 'checking'} onClick={apply}>Apply</Button>
      </div>
      {state === 'error' ? <p role="alert" className="mt-1.5 text-[12px] text-error-700">{err}</p> : <p className="mt-1.5 text-[12px] text-ink-3">Codes are validated by the server. Try <span className="font-mono">SAMPLE10</span> in this prototype.</p>}
    </div>
  );
}

/* ---------------- 15. Cart item ---------------- */
export function CartItem({ line, onRemove, onQty }: { line: { productId: string; qty: number }; onRemove: () => void; onQty: (q: number) => void }) {
  const { go } = useApp();
  const p = PRODUCTS.find((x) => x.id === line.productId)!; const v = vendorOf(p.vendorId); const c = certOf(p.certId);
  return (
    <li className="flex gap-4 py-4 first:pt-0 last:pb-0">
      <Thumb icon={industryIcon(industryOfCert(c))} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <button onClick={() => go({ name: 'product', id: p.id })} className={cx('text-start text-[15px] font-semibold leading-snug text-ink hover:text-brand-dark cursor-pointer rounded', focusRing)}>{p.title}</button>
            <p className="mt-0.5 text-[12px] text-ink-3">{p.type} · Sold by <b className="font-medium text-ink-2">{v.name}</b></p>
            <p className="text-[12px] text-ink-3">{p.attempts} attempts · {p.accessDays}-day access{!p.couponEligible && ' · Not coupon-eligible'}</p>
          </div>
          <p className="shrink-0 text-[15px] font-semibold tabular text-ink sm:text-end">{fmtPrice(p.price * line.qty)}{line.qty > 1 && <span className="block text-[12px] font-normal text-ink-3">{fmtPrice(p.price)} each</span>}</p>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-control border border-line" role="group" aria-label="Licenses">
            <button aria-label="Decrease licenses" disabled={line.qty <= 1} onClick={() => onQty(line.qty - 1)} className={cx('flex h-8 w-8 items-center justify-center text-ink-2 hover:bg-surface-2 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed', focusRing)}><Icon name="minus" size={14} /></button>
            <span className="w-8 text-center text-[13px] font-medium tabular" aria-live="polite">{line.qty}</span>
            <button aria-label="Increase licenses" disabled={line.qty >= 10} onClick={() => onQty(line.qty + 1)} className={cx('flex h-8 w-8 items-center justify-center text-ink-2 hover:bg-surface-2 disabled:opacity-40 cursor-pointer', focusRing)}><Icon name="plus" size={14} /></button>
          </div>
          <span className="text-[12px] text-ink-3">license{line.qty > 1 ? 's' : ''}</span>
          <button onClick={onRemove} className={cx('ms-auto flex items-center gap-1 text-[13px] font-medium text-ink-3 hover:text-error-700 cursor-pointer rounded', focusRing)}><Icon name="trash" size={14} />Remove</button>
        </div>
      </div>
    </li>
  );
}

/* ---------------- 16. Checkout summary ---------------- */
export type Quote = { subtotal: number; discount: number; tax: number; total: number; taxNote: string };
export function quoteFor(lines: { productId: string; qty: number }[], coupon: Coupon, country: string | null): Quote {
  const items = lines.map((l) => ({ p: PRODUCTS.find((x) => x.id === l.productId)!, q: l.qty }));
  const subtotal = items.reduce((a, i) => a + i.p.price * i.q, 0);
  const discount = coupon ? Math.round(items.filter((i) => i.p.couponEligible).reduce((a, i) => a + i.p.price * i.q, 0) * coupon.pct) / 100 : 0;
  const rate = country === 'gb' || country === 'fr' || country === 'es' ? 0.2 : country === 'bd' ? 0.15 : country === 'ae' ? 0.05 : 0;
  const tax = Math.round((subtotal - discount) * rate * 100) / 100;
  return { subtotal, discount, tax, total: Math.round((subtotal - discount + tax) * 100) / 100, taxNote: country ? (rate ? `${Math.round(rate * 100)}% digital services tax` : 'No tax applies') : 'Calculated after billing country' };
}
export function CheckoutSummary({ q, count, children, confirmedByServer }: { q: Quote; count: number; children?: ReactNode; confirmedByServer?: boolean }) {
  return (
    <section aria-label="Order summary" className="rounded-card border border-line bg-surface shadow-card">
      <div className="border-b border-line px-5 py-4"><h2 className="text-h3 font-semibold">Order summary</h2><p className="text-[12px] text-ink-3">{count} item{count === 1 ? '' : 's'} · USD</p></div>
      <dl className="space-y-2.5 px-5 py-4 text-[14px]">
        <div className="flex justify-between"><dt className="text-ink-2">Products</dt><dd className="tabular">{fmtPrice(q.subtotal)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-2">Discount</dt><dd className={cx('tabular', q.discount ? 'text-success-700' : 'text-ink-3')}>{q.discount ? `−${fmtPrice(q.discount)}` : '—'}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-2">Tax <span className="block text-[12px] text-ink-3">{q.taxNote}</span></dt><dd className="tabular">{q.tax ? fmtPrice(q.tax) : '—'}</dd></div>
        <div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold text-ink">Total</dt><dd className="text-h2 font-semibold tabular">{q.total === 0 && q.subtotal === 0 ? '$0.00' : fmtPrice(q.total)} <span className="text-[12px] font-normal text-ink-3">USD</span></dd></div>
      </dl>
      <p className={cx('mx-5 mb-4 flex items-start gap-2 rounded-control px-3 py-2 text-[12px]', confirmedByServer ? 'bg-success-50 text-success-700' : 'bg-info-50 text-info-700')}>
        <Icon name={confirmedByServer ? 'check-circle' : 'info'} size={14} className="mt-0.5 shrink-0" />
        {confirmedByServer ? 'Amounts confirmed by the VCS pricing service (quote Q-SAMPLE-7781, valid 15 min).' : 'Estimate only. The VCS server calculates the final amount, discounts and tax before payment.'}
      </p>
      {children && <div className="border-t border-line px-5 py-4">{children}</div>}
    </section>
  );
}

/* ---------------- 17. Purchase confirmation panel ---------------- */
const STATUS_UI: Record<PayStatus, { icon: IconName; tone: string; ring: string; title: string; body: string; badge: { tone: 'success' | 'warning' | 'error' | 'info' | 'neutral'; label: string }; ent: { tone: 'success' | 'warning' | 'error' | 'info' | 'neutral'; label: string } }> = {
  processing: { icon: 'clock', tone: 'text-info', ring: 'bg-info-50', title: 'Confirming your payment…', body: 'We are waiting for the payment provider to notify VCS. This usually takes a few seconds — you can safely leave this page.', badge: { tone: 'info', label: 'Processing' }, ent: { tone: 'neutral', label: 'Not yet granted' } },
  confirmed: { icon: 'check-circle', tone: 'text-success', ring: 'bg-success-50', title: 'Purchase confirmed', body: 'Payment was confirmed by the VCS server and your access is active.', badge: { tone: 'success', label: 'Paid · server-confirmed' }, ent: { tone: 'success', label: 'Active' } },
  pending: { icon: 'alert', tone: 'text-warning', ring: 'bg-warning-50', title: 'Payment pending verification', body: 'Your payment provider has not confirmed the payment yet (for example, a bank transfer or additional review). Access is granted automatically once it is confirmed; we will email you.', badge: { tone: 'warning', label: 'Pending verification' }, ent: { tone: 'warning', label: 'Waiting for payment' } },
  failed: { icon: 'x-circle', tone: 'text-error', ring: 'bg-error-50', title: 'Payment failed', body: 'The payment provider declined the payment. You have not been charged. Try again or use a different payment method.', badge: { tone: 'error', label: 'Failed' }, ent: { tone: 'neutral', label: 'Not granted' } },
  cancelled: { icon: 'x', tone: 'text-ink-2', ring: 'bg-surface-2', title: 'Payment cancelled', body: 'You cancelled the payment at the provider. Your cart has been kept so you can complete checkout later.', badge: { tone: 'neutral', label: 'Cancelled' }, ent: { tone: 'neutral', label: 'Not granted' } },
};
export function ConfirmationPanel({ status, lines, amount, onRetry, onStart, onDashboard, onHistory, onCart }: { status: PayStatus; lines: { productId: string; qty: number }[]; amount?: Quote; onRetry: () => void; onStart: () => void; onDashboard: () => void; onHistory: () => void; onCart: () => void }) {
  const s = STATUS_UI[status];
  const q = amount ?? quoteFor(lines, null, null);
  return (
    <section className="rounded-card border border-line bg-surface shadow-pop" aria-live="polite">
      <div className="flex flex-col items-center px-6 pt-8 pb-6 text-center">
        <span className={cx('flex h-16 w-16 items-center justify-center rounded-full', s.ring, s.tone)}>{status === 'processing' ? <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-info/25 border-t-info" /> : <Icon name={s.icon} size={32} />}</span>
        <h1 className="mt-4 text-h1 font-semibold tracking-tight">{s.title}</h1>
        <p className="mt-2 max-w-lg text-[14px] text-ink-2">{s.body}</p>
      </div>
      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line text-[13px] sm:grid-cols-4">
        {[['Order reference', <span key="o" className="font-mono">ORD-SAMPLE-0001</span>], ['Order date', '18 Dec 2026, 14:32 UTC'], ['Payment status', <Badge key="p" tone={s.badge.tone} dot>{s.badge.label}</Badge>], ['Access', <Badge key="e" tone={s.ent.tone} dot>{s.ent.label}</Badge>]].map(([k, v]) => <div key={k as string} className="bg-surface px-5 py-3"><dt className="text-ink-3">{k}</dt><dd className="mt-1 font-medium text-ink">{v}</dd></div>)}
      </dl>
      <div className="px-5 py-4 sm:px-6">
        <p className="mb-2 text-[13px] font-semibold">Products</p>
        <ul className="divide-y divide-line">
          {lines.map((l) => { const p = PRODUCTS.find((x) => x.id === l.productId)!; return (
            <li key={l.productId} className="flex items-center justify-between gap-3 py-2.5 text-[14px]"><span className="min-w-0"><span className="block truncate font-medium">{p.title}</span><span className="text-[12px] text-ink-3">{vendorOf(p.vendorId).name} · {l.qty} license{l.qty > 1 ? 's' : ''} · {p.accessDays}-day access{status === 'confirmed' ? ' · expires 18 Mar 2027' : ''}</span></span><span className="tabular">{fmtPrice(p.price * l.qty)}</span></li>
          ); })}
        </ul>
        <dl className="mt-2 space-y-1 border-t border-line pt-3 text-[13px]">
          {q.discount > 0 && <div className="flex justify-between text-ink-2"><dt>Discount</dt><dd className="tabular text-success-700">−{fmtPrice(q.discount)}</dd></div>}
          {q.tax > 0 && <div className="flex justify-between text-ink-2"><dt>Tax</dt><dd className="tabular">{fmtPrice(q.tax)}</dd></div>}
          <div className="flex justify-between pt-1 text-[14px] font-semibold"><dt>Amount {status === 'confirmed' ? 'charged' : status === 'failed' || status === 'cancelled' ? 'not charged' : 'due'}</dt><dd className="tabular">{fmtPrice(q.total)} USD</dd></div>
        </dl>
      </div>
      <div className="flex flex-col gap-2 border-t border-line bg-surface-2 px-5 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:px-6 rounded-b-card">
        {status === 'confirmed' && <><Button leftIcon="clipboard" onClick={onStart}>Start practice exam</Button><Button variant="outline" leftIcon="dashboard" onClick={onDashboard}>Go to candidate dashboard</Button></>}
        {(status === 'pending' || status === 'processing') && <><Button variant="outline" leftIcon="dashboard" onClick={onDashboard}>Go to candidate dashboard</Button><Button variant="ghost" leftIcon="refresh" onClick={onRetry}>Check status again</Button></>}
        {status === 'failed' && <><Button leftIcon="refresh" onClick={onRetry}>Try payment again</Button><Button variant="outline" onClick={onCart}>Back to cart</Button></>}
        {status === 'cancelled' && <><Button leftIcon="cart" onClick={onCart}>Return to cart</Button><Button variant="outline" onClick={onRetry}>Continue to payment</Button></>}
        <Button variant="link" className="sm:ms-auto" onClick={onHistory}>Purchase history</Button>
      </div>
    </section>
  );
}

/* ---------------- 18. Marketplace footer ---------------- */
export function MarketFooter() {
  const { go, toast, startVendor } = useApp();
  const soon = (what: string) => toast({ tone: 'info', title: what, body: 'Static content page — outside this milestone.' });
  const cols: { h: string; links: [string, () => void][] }[] = [
    { h: 'Marketplace', links: [['Browse industries', () => go({ name: 'industries' })], ['Explore certifications', () => go({ name: 'search' })], ['Mock exams', () => go({ name: 'search', type: 'Mock examination' })], ['Vendors', () => go({ name: 'vendors' })]] },
    { h: 'Company', links: [['About VCS', () => soon('About')], ['Contact', () => soon('Contact')], ['Help & support', () => soon('Help & support')]] },
    { h: 'For vendors', links: [['Vendor registration', () => (startVendor ? startVendor() : soon('Vendor registration'))], ['Publishing guidelines', () => soon('Publishing guidelines')]] },
    { h: 'Legal', links: [['Privacy Policy', () => soon('Privacy Policy')], ['Terms of Service', () => soon('Terms of Service')], ['Refund policy', () => soon('Refund policy')]] },
  ];
  return (
    <footer className="mt-16 bg-nav text-nav-text">
      <Container className="py-12">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_2fr]">
          <div><BrandMark sub="Certification Preparation Marketplace" /><p className="mt-4 max-w-sm text-[13px] text-nav-muted">Independent practice examinations and readiness assessments from verified preparation providers across professional industries.</p><div className="mt-4"><LangMenu onDark /></div></div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {cols.map((c) => <div key={c.h}><p className="text-[12px] font-semibold uppercase tracking-wider text-nav-muted">{c.h}</p><ul className="mt-3 space-y-2">{c.links.map(([l, fn]) => <li key={l}><button onClick={fn} className="text-start text-[13px] text-nav-text/85 hover:text-white hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded">{l}</button></li>)}</ul></div>)}
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 text-[12px] text-nav-muted md:flex-row md:items-center md:justify-between">
          <p>© 2026 Vendor Certification Simulator. Certification names and marks belong to their respective owners; VCS is not affiliated with any certifying body.</p>
          <p className="flex items-center gap-1.5"><Icon name="lock" size={13} />Payments handled by an external PCI-compliant provider</p>
        </div>
      </Container>
    </footer>
  );
}

