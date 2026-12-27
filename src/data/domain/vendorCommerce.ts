/* VCS · M10 · Marketplace & White-Label — sample data. Demonstration data only.
   Products are built from examinations that were published in Milestone 9 and pin an exact examination version.
   Prices, promotions, storefront, white-label and domain records are illustrative: nothing is sold, published, verified or provisioned.
   Platform commission and Academy earnings are NOT defined here — they come from the Milestone 6 commission rules. */
/* Milestone 3: sample records are loaded from src/data/seed/vendor/commerce/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Brand, DEvent, Domain, Eligib, Faq, LStatus, Legal, MAct, PStatus, ProdType, Product, Promo, PromoStatus, SfKind, SfSection, Storefront, WhiteLabel, WlConfig, WlFeature } from '@/types/vendorCommerce';
export type * from '@/types/vendorCommerce';
import type { IconName } from '@/components/icons';
import type { Cur } from '@/data/domain/platformFinance';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
export const CURRENCIES: Cur[] = dataset('vendor/commerce/currencies');
export const PROD_TYPES: { id: ProdType; label: string; icon: IconName; desc: string; rule: string }[] = dataset('vendor/commerce/prod-types');
export const prodType = (t: ProdType) => PROD_TYPES.find((x) => x.id === t)!;
export const LSTATUSES: LStatus[] = dataset('vendor/commerce/lstatuses');
export const PSTATUSES: PStatus[] = dataset('vendor/commerce/pstatuses');
/* cover images — preset artwork (no uploads leave the browser) */
export const COVERS: Record<string, { label: string; icon: IconName; cls: string; flagged?: string }> = dataset('vendor/commerce/covers');

/* listing compliance checklist used by the VCS marketplace review (screen 17) */
export const LCHECKS: { id: string; label: string; hint: string }[] = dataset('vendor/commerce/lchecks');

const allChecks = (ok = true) => Object.fromEntries(LCHECKS.map((c) => [c.id, ok]));
const FAQ: Faq[] = dataset('vendor/commerce/faq');
export const PRODUCTS0: Product[] = dataset('vendor/commerce/products');
export const ELIGIBILITY: { value: Eligib; label: string }[] = dataset('vendor/commerce/eligibility');
export const promoStatus = (p: Promo, today = TODAY): PromoStatus => (p.draft ? 'Draft' : p.expiredEarly || (p.end && p.end < today) ? 'Expired' : p.start > today ? 'Scheduled' : p.paused ? 'Paused' : 'Active');
export const PROMOS0: Promo[] = dataset('vendor/commerce/promos');
export const SF_KINDS: { kind: SfKind; label: string; icon: IconName; desc: string; required?: boolean; single?: boolean }[] = dataset('vendor/commerce/sf-kinds');
export const PLATFORM_BRAND: Brand = dataset('vendor/commerce/platform-brand');
export const PRESETS: { id: string; label: string; b: Partial<Brand> }[] = dataset('vendor/commerce/presets');
export const FONTS: { id: string; label: string; css: string }[] = dataset('vendor/commerce/fonts');
const S = (id: string, kind: SfKind, title: string, body = '', x: Partial<SfSection> = {}): SfSection => ({ id, kind, on: true, title, body, ...x });
export const STOREFRONT0: Storefront = {
  orgId: 'ORG-2001', status: 'Draft changes', slug: 'my-academy', lastPublished: '', publishedBy: '',
  sections: [
    S('sf-1', 'header', 'My academy'), S('sf-2', 'hero', 'Welcome', '', { cta: 'Browse practice exams' }), S('sf-3', 'featured', 'Featured'), S('sf-4', 'about', 'About us'),
    S('sf-5', 'categories', 'Browse by area'), S('sf-6', 'certs', 'What we prepare you for', '', { items: [] }), S('sf-8', 'contact', 'Contact us'), S('sf-9', 'footer', 'Footer'),
  ],
  nav: [
    { id: 'n1', label: 'Home', target: 'home', visible: true }, { id: 'n2', label: 'Practice exams', target: 'catalog', visible: true },
    { id: 'n4', label: 'About us', target: 'about', visible: true }, { id: 'n5', label: 'FAQ', target: 'faq', visible: false }, { id: 'n6', label: 'Contact', target: 'contact', visible: true },
  ],
  content: { intro: '', about: '', services: '', specializations: [], email: '', phone: '', hours: '', faq: FAQ, footer: '' },
  brand: { ...PLATFORM_BRAND },
  featured: [],
};
export const WL_FEATURES: { id: WlFeature; label: string; icon: IconName; desc: string; available: boolean; needs?: string; required?: boolean }[] = dataset('vendor/commerce/wl-features');
export const DISCLOSURES: { id: string; label: string; text: string; mandatory: boolean }[] = dataset('vendor/commerce/disclosures');
const LEGAL0: Legal = dataset('vendor/commerce/legal');
const WL_BASE: WlConfig = {
  portalName: 'My academy', orgName: 'My academy', desc: '', supportEmail: '', contact: '',
  logo: false, favicon: false, brand: { ...PLATFORM_BRAND },
  nav: STOREFRONT0.nav.map((n) => ({ ...n })), features: { home: true, catalog: true, about: true, contact: true, register: true, login: true, dashboard: false, support: true }, domainId: null, legal: LEGAL0, previewed: false,
};
export const WHITELABEL0: WhiteLabel = { orgId: 'ORG-2001', enabled: false, status: 'Not started', draft: WL_BASE, versions: [] };
export const DEFAULT_URL = 'my-academy.vcs-portal.example';
/** Illustrative placeholders only — the .example domain and 192.0.2.0/24 range are reserved for documentation and are not real VCS targets. */
export const EDGE = 'portal-edge.vcs-platform.example';
export const EDGE_IP = '192.0.2.44';
export const DOMAINS0: Domain[] = dataset('vendor/commerce/domains');
export const DOMAIN_EVENTS0: DEvent[] = dataset('vendor/commerce/domain-events');
export const MACT0: MAct[] = dataset('vendor/commerce/mact');

/** Illustrative product creation trend (sample). */
export const P_TREND = dataset('vendor/commerce/p-trend');
