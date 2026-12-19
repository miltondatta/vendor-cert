/* VCS · Milestone 2 · Public Marketplace — interactive prototype containing all eight marketplace pages.
   Pages: 1 Home · 2 Industries · 3 Category · 4 Search · 5 Vendor · 6 Product · 7 Cart & checkout · 8 Confirmation. */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import { LANGS, type Lang } from './vcs/shell';
import { AppCtx, MarketFooter, MarketHeader, type CartLine, type Route } from './market/components';
import { CartPage, CategoryPage, ConfirmationPage, HomePage, IndustriesPage, ProductPage, SearchPage, VendorPage, VendorsPage } from './market/pages';

const JUMP: { label: string; route: Route }[] = [
  { label: '1 · Homepage', route: { name: 'home' } },
  { label: '2 · Industry listing', route: { name: 'industries' } },
  { label: '3 · Category & subcategories', route: { name: 'category', id: 'h-nursing' } },
  { label: '4 · Search results', route: { name: 'search', q: 'Cloud' } },
  { label: '5 · Vendor profile', route: { name: 'vendor', id: 'v-meridian' } },
  { label: '6 · Product details', route: { name: 'product', id: 'p-csa-mock' } },
  { label: '7 · Cart & checkout', route: { name: 'cart' } },
  { label: '8 · Purchase confirmation', route: { name: 'confirmation', status: 'confirmed' } },
];
const keyOf = (r: Route) => JSON.stringify(r);

export const GeneratedComponent = ({ initialRoute }: { initialRoute?: Route }) => {
  const [route, setRoute] = useState<Route>(initialRoute ?? { name: 'home' });
  const [lang, setLang] = useState<Lang>('en');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [lastOrder, setLastOrder] = useState<CartLine[]>([]);
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const dir = LANGS.find((l) => l.code === lang)!.dir;
  const go = (r: Route) => { setRoute(r); top.current?.scrollIntoView({ block: 'start' }); };
  useEffect(() => { if (route.name === 'cart' && cart.length === 0 && jumped.current) { setCart([{ productId: 'p-csa-mock', qty: 1 }, { productId: 'p-ccn-ready', qty: 1 }]); } jumped.current = false; }, [route]);
  const jumped = useRef(false);
  const add = (id: string) => { setCart((c) => (c.some((l) => l.productId === id) ? c : [...c, { productId: id, qty: 1 }])); push({ tone: 'success', title: 'Added to cart', body: 'Review your cart when you’re ready to check out.' }); };
  const ctx = {
    route, go, lang, setLang, dir, cart, add, toast: push, lastOrder, setLastOrder,
    remove: (id: string) => setCart((c) => c.filter((l) => l.productId !== id)),
    setQty: (id: string, q: number) => setCart((c) => c.map((l) => (l.productId === id ? { ...l, qty: Math.max(1, Math.min(10, q)) } : l))),
    clearCart: () => setCart([]),
  };
  const current = JUMP.find((j) => j.route.name === route.name)?.label;
  return (
    <AppCtx.Provider value={ctx}>
      <div ref={top} dir={dir} lang={lang} className="flex min-h-screen w-full flex-col overflow-x-clip bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
        {/* Prototype bar — clearly separates sample data and page jumping from the real UI */}
        <div className="bg-ink text-white">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-[12px] md:px-6 lg:px-8">
            <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="layers" size={13} />VCS Marketplace prototype</span>
            <span className="hidden text-white/60 sm:inline">Milestone 2 · illustrative sample data · no real transactions</span>
            <label className="ms-auto flex items-center gap-2"><span className="text-white/70">Jump to</span>
              <select aria-label="Jump to prototype page" value={current ? keyOf(JUMP.find((j) => j.label === current)!.route) : ''} onChange={(e) => { const j = JUMP.find((x) => keyOf(x.route) === e.target.value); if (j) { jumped.current = true; go(j.route); } }}
                className={cx('h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&>option]:text-ink', focusRing)}>
                {!current && <option value="">Vendor directory</option>}
                {JUMP.map((j) => <option key={j.label} value={keyOf(j.route)}>{j.label}</option>)}
              </select>
            </label>
          </div>
        </div>
        <MarketHeader />
        <main className="flex-1" key={keyOf(route)}>
          {route.name === 'home' && <HomePage />}
          {route.name === 'industries' && <IndustriesPage />}
          {route.name === 'category' && <CategoryPage id={route.id} />}
          {route.name === 'search' && <SearchPage q={route.q} industry={route.industry} type={route.type} vendor={route.vendor} />}
          {route.name === 'vendors' && <VendorsPage />}
          {route.name === 'vendor' && <VendorPage id={route.id} />}
          {route.name === 'product' && <ProductPage id={route.id} />}
          {route.name === 'cart' && <CartPage />}
          {route.name === 'confirmation' && <ConfirmationPage status={route.status} />}
        </main>
        <MarketFooter />
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </AppCtx.Provider>
  );
};
