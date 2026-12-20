/* VCS · M10 · Marketplace & White-Label — sample data. Demonstration data only.
   Products are built from examinations that were published in Milestone 9 and pin an exact examination version.
   Prices, promotions, storefront, white-label and domain records are illustrative: nothing is sold, published, verified or provisioned.
   Platform commission and vendor earnings are NOT defined here — they come from the Milestone 6 commission rules. */
/* Milestone 3: sample records are loaded from src/data/seed/vendor/commerce/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Brand, DEvent, DStatus, DnsRecord, Domain, Eligib, ExamRef, Faq, LEvent, LEventKind, LSeed, LStatus, Legal, Listing, MAct, NavItem, PEvent, PEventKind, PSeed, PStatus, PriceChange, Pricing, ProdType, Product, Promo, PromoKind, PromoStatus, RecState, SfContent, SfKind, SfSection, Storefront, Visibility, WhiteLabel, WlConfig, WlFeature, WlVersion } from '@/types/vendorCommerce';
export type * from '@/types/vendorCommerce';
import type { IconName } from '@/components/icons';
import type { Cur } from '@/data/domain/platformFinance';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
export const CURRENCIES: Cur[] = dataset('vendor/commerce/currencies');export const PROD_TYPES: { id: ProdType; label: string; icon: IconName; desc: string; rule: string }[] = dataset('vendor/commerce/prod-types');
export const prodType = (t: ProdType) => PROD_TYPES.find((x) => x.id === t)!;export const LSTATUSES: LStatus[] = dataset('vendor/commerce/lstatuses');export const PSTATUSES: PStatus[] = dataset('vendor/commerce/pstatuses');
/* cover images — preset artwork (no uploads leave the browser) */
export const COVERS: Record<string, { label: string; icon: IconName; cls: string; flagged?: string }> = dataset('vendor/commerce/covers');

/* listing compliance checklist used by the VCS marketplace review (screen 17) */
export const LCHECKS: { id: string; label: string; hint: string }[] = dataset('vendor/commerce/lchecks');

const allChecks = (ok = true) => Object.fromEntries(LCHECKS.map((c) => [c.id, ok]));
const FAQ: Faq[] = dataset('vendor/commerce/faq');
export const PRODUCTS0: Product[] = dataset('vendor/commerce/products');export const ELIGIBILITY: { value: Eligib; label: string }[] = dataset('vendor/commerce/eligibility');export const promoStatus = (p: Promo, today = TODAY): PromoStatus => (p.draft ? 'Draft' : p.expiredEarly || (p.end && p.end < today) ? 'Expired' : p.start > today ? 'Scheduled' : p.paused ? 'Paused' : 'Active');
export const PROMOS0: Promo[] = dataset('vendor/commerce/promos');export const SF_KINDS: { kind: SfKind; label: string; icon: IconName; desc: string; required?: boolean; single?: boolean }[] = dataset('vendor/commerce/sf-kinds');export const PLATFORM_BRAND: Brand = dataset('vendor/commerce/platform-brand');
export const PRESETS: { id: string; label: string; b: Partial<Brand> }[] = dataset('vendor/commerce/presets');
export const FONTS: { id: string; label: string; css: string }[] = dataset('vendor/commerce/fonts');const S = (id: string, kind: SfKind, title: string, body = '', x: Partial<SfSection> = {}): SfSection => ({ id, kind, on: true, title, body, ...x });
export const STOREFRONT0: Storefront = {
  orgId: 'ORG-2001', status: 'Draft changes', slug: 'northwind-certification', lastPublished: '2026-11-15T10:30', publishedBy: 'Oliver Whitfield',
  sections: [
    S('sf-1', 'header', 'Northwind Certification Co.'),
    S('sf-2', 'hero', 'Practice for your cloud security exam with confidence', 'Scenario-based mock examinations written by working cloud architects, with explanations for every answer.', { cta: 'Browse practice exams' }),
    S('sf-3', 'featured', 'Most chosen by candidates'),
    S('sf-4', 'about', 'About Northwind', 'Northwind builds scenario-based practice examinations for cloud and security professionals. Every question is reviewed by a second specialist before it is published.'),
    S('sf-5', 'categories', 'Browse by area'),
    S('sf-6', 'certs', 'What we prepare you for', '', { items: ['Cloud security', 'Identity & access', 'Zero Trust'] }),
    S('sf-7', 'testimonials', 'What candidates say', '', { on: false, items: ['“The explanations helped more than the score.” — Candidate, United Kingdom (sample)'] }),
    S('sf-8', 'contact', 'Questions? We’re here to help'),
    S('sf-9', 'footer', 'Footer'),
  ],
  nav: [
    { id: 'n1', label: 'Home', target: 'home', visible: true }, { id: 'n2', label: 'Practice exams', target: 'catalog', visible: true }, { id: 'n3', label: 'Cloud security', target: 'category', category: 'it-cloud-sec', visible: true },
    { id: 'n4', label: 'About us', target: 'about', visible: true }, { id: 'n5', label: 'FAQ', target: 'faq', visible: false }, { id: 'n6', label: 'Contact', target: 'contact', visible: true },
  ],
  content: {
    intro: 'Practice examinations for cloud and security professionals, with detailed explanations written by working cloud architects.',
    about: 'Northwind Certification Co. has prepared more than 41,000 learners since 2018. Our authors hold current cloud architecture and security roles, and every question is peer-reviewed before it is published.',
    services: 'Full-length mock examinations, untimed practice exams and bundles for associate-level cloud security certifications.',
    specializations: ['Cloud security', 'Identity & access', 'Zero Trust'], email: 'support@northwind-cert.example', phone: '+44 20 7946 0811', hours: 'Monday–Friday, 09:00–17:30 UK time',
    faq: FAQ, footer: '© 2026 Northwind Certification Company Ltd. Independent practice material.',
  },
  brand: { ...PLATFORM_BRAND, logo: true, favicon: true, banner: 'cover-key', primary: '#0F766E', secondary: '#064E4B', accent: '#14B8A6', preset: 'custom' },
  featured: ['PRD-NW-001', 'PRD-NW-002', 'PRD-NW-003'],
};export const WL_FEATURES: { id: WlFeature; label: string; icon: IconName; desc: string; available: boolean; needs?: string; required?: boolean }[] = dataset('vendor/commerce/wl-features');export const DISCLOSURES: { id: string; label: string; text: string; mandatory: boolean }[] = dataset('vendor/commerce/disclosures');const LEGAL0: Legal = dataset('vendor/commerce/legal');
const WL_BASE: WlConfig = {
  portalName: 'Northwind Exam Centre', orgName: 'Northwind Certification Co.', desc: 'Cloud security practice examinations from Northwind, delivered on VCS.', supportEmail: 'support@northwind-cert.example', contact: '+44 20 7946 0811 · Mon–Fri 09:00–17:30 UK',
  logo: true, favicon: true, brand: { ...PLATFORM_BRAND, logo: true, favicon: true, primary: '#0F766E', secondary: '#064E4B', accent: '#14B8A6', banner: 'cover-key', preset: 'custom' },
  nav: STOREFRONT0.nav.map((n) => ({ ...n })), features: { home: true, catalog: true, about: true, contact: true, register: true, login: true, dashboard: false, support: true }, domainId: 'DOM-301', legal: LEGAL0, previewed: true,
};
export const WHITELABEL0: WhiteLabel = {
  orgId: 'ORG-2001', enabled: true, status: 'Draft changes',
  draft: { ...WL_BASE, brand: { ...WL_BASE.brand, accent: '#F59E0B', button: 'pill' }, features: { ...WL_BASE.features, support: true }, previewed: false },
  versions: [
    { v: 2, at: '2026-11-20T14:00', by: 'Oliver Whitfield', summary: 'Moved to exams.northwind-cert.example; added the Support page.', domain: 'exams.northwind-cert.example', branding: 'Deep teal, rounded buttons, Inter', cfg: WL_BASE },
    { v: 1, at: '2026-09-02T09:30', by: 'Sophie Laurent', summary: 'First white-label portal on the default VCS address.', domain: 'northwind.vcs-portal.example', branding: 'VCS Teal & Emerald, rounded buttons, Inter',
      cfg: { ...WL_BASE, portalName: 'Northwind Practice Portal', domainId: null, brand: { ...PLATFORM_BRAND, logo: true, favicon: false }, features: { ...WL_BASE.features, support: false } } },
  ],
};export const DEFAULT_URL = 'northwind.vcs-portal.example';
/** Illustrative placeholders only — the .example domain and 192.0.2.0/24 range are reserved for documentation and are not real VCS targets. */
export const EDGE = 'portal-edge.vcs-platform.example';
export const EDGE_IP = '192.0.2.44';
export const DOMAINS0: Domain[] = dataset('vendor/commerce/domains');
export const DOMAIN_EVENTS0: DEvent[] = dataset('vendor/commerce/domain-events');export const MACT0: MAct[] = dataset('vendor/commerce/mact');

/** Illustrative product creation trend (sample). */
export const P_TREND = dataset('vendor/commerce/p-trend');
