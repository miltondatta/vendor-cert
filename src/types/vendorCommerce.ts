/* Types for the academyCommerce demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { Cur } from '@/types/platformFinance';
import type { IconName } from '@/components/icons';

/* ---------------- products ---------------- */
export type ProdType = 'single' | 'bundle' | 'practice';
/** Listing lifecycle in the VCS marketplace review process (screen 17). */
export type LStatus = 'Not started' | 'Draft' | 'Submitted' | 'Under Review' | 'Changes Requested' | 'Rejected' | 'Approved' | 'Published' | 'Unpublished';
/** Product status is derived from its listing and archive flag, so the two never disagree. */
export type PStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Published' | 'Unpublished' | 'Archived';
export type ExamRef = { examId: string; v: number };
export type Visibility = 'public' | 'unlisted' | 'signed-in';
export type Pricing = { free: boolean; base: number; currency: Cur; sale: number | null; saleFrom: string; saleTo: string; tax: 'exclusive' | 'inclusive'; validFrom: string; validTo: string; visibility: Visibility; showCompare: boolean };
export type PriceChange = { id: string; at: string; from: number | null; to: number; currency: Cur; by: string; reason: string; effective: string; kind: 'base' | 'sale' | 'free' | 'currency' };
export type Faq = { q: string; a: string };
export type LEventKind = 'created' | 'edited' | 'submitted' | 'review' | 'changes' | 'rejected' | 'approved' | 'published' | 'unpublished' | 'resubmitted' | 'note';
export type LEvent = { id: string; at: string; kind: LEventKind; by: string; note?: string };
export type Listing = {
  status: LStatus; title: string; short: string; detail: string; images: string[]; highlights: string[]; features: string[]; outcomes: string[]; audience: string;
  faq: Faq[]; keywords: string[]; category: string; lang: string; submitted?: string; reviewer?: string; reviewed?: string; published?: string; feedback?: string;
  checks: Record<string, boolean>; events: LEvent[]; version: number;
};
export type PEventKind = 'created' | 'updated' | 'submitted' | 'approved' | 'published' | 'unpublished' | 'price' | 'promotion' | 'archived' | 'exam';
export type PEvent = { id: string; at: string; kind: PEventKind; by: string; text: string };
export type Product = {
  id: string; orgId: string; name: string; short: string; desc: string; image: string; industry: string; category: string; domain: string; lang: string;
  tags: string[]; outcomes: string[]; audience: string; highlights: string[]; type: ProdType; exams: ExamRef[]; certId: string; difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  pricing: Pricing; priceHistory: PriceChange[]; listing: Listing; archived: boolean; created: string; updated: string; createdBy: string; events: PEvent[]; featured?: boolean;
};
export type LSeed = Partial<Listing> & Pick<Listing, 'status'>;
export type PSeed = Omit<Product, 'listing' | 'priceHistory' | 'events' | 'archived' | 'highlights' | 'outcomes' | 'audience' | 'tags' | 'industry' | 'category' | 'domain' | 'lang' | 'difficulty' | 'desc' | 'createdBy'> & Partial<Product> & { l: LSeed };
/* ---------------- promotions & discounts ---------------- */
export type PromoKind = 'promotion' | 'discount';
export type Eligib = 'all' | 'first' | 'returning' | 'signed-in';
export type Promo = {
  id: string; orgId: string; kind: PromoKind; name: string; code: string; type: 'percent' | 'fixed'; value: number; currency: Cur; products: string[]; start: string; end: string;
  usageLimit: number | null; perCustomer: number; maxDiscount: number | null; eligibility: Eligib; minPrice: number | null; paused: boolean; expiredEarly?: string; draft?: boolean; used: number; createdBy: string; created: string;
  perf?: { views: number; visits: number; purchases: number; discount: number; gross: number; earnings: number };
};
export type PromoStatus = 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Expired';
/* ---------------- storefront ---------------- */
export type SfKind = 'header' | 'hero' | 'about' | 'featured' | 'categories' | 'certs' | 'testimonials' | 'contact' | 'footer';
export type SfSection = { id: string; kind: SfKind; on: boolean; title: string; body: string; cta?: string; items?: string[] };
export type NavItem = { id: string; label: string; target: 'home' | 'catalog' | 'category' | 'about' | 'contact' | 'faq'; visible: boolean; category?: string };
export type SfContent = { intro: string; about: string; services: string; specializations: string[]; email: string; phone: string; hours: string; faq: Faq[]; footer: string };
export type Brand = { logo: boolean; favicon: boolean; banner: string; primary: string; secondary: string; accent: string; background: string; button: 'rounded' | 'pill' | 'square'; card: 'elevated' | 'outlined' | 'flat'; font: string; preset: string };
export type Storefront = { orgId: string; status: 'Not published' | 'Published' | 'Draft changes'; slug: string; lastPublished: string | null; publishedBy: string | null; sections: SfSection[]; nav: NavItem[]; content: SfContent; brand: Brand; featured: string[] };
/* ---------------- white-label ---------------- */
export type WlFeature = 'home' | 'catalog' | 'about' | 'contact' | 'register' | 'login' | 'dashboard' | 'support';
export type Legal = { privacy: string; terms: string; refund: string; supportEmail: string; supportPhone: string; address: string; disclosures: Record<string, boolean>; extra: string };
export type WlConfig = {
  portalName: string; orgName: string; desc: string; supportEmail: string; contact: string; logo: boolean; favicon: boolean;
  brand: Brand; nav: NavItem[]; features: Record<WlFeature, boolean>; domainId: string | null; legal: Legal; previewed: boolean;
};
export type WlVersion = { v: number; at: string; by: string; summary: string; domain: string; branding: string; cfg: WlConfig };
export type WhiteLabel = { orgId: string; enabled: boolean; status: 'Not started' | 'In setup' | 'Published' | 'Draft changes'; draft: WlConfig; versions: WlVersion[] };
/* ---------------- custom domains ---------------- */
export type DStatus = 'Not Configured' | 'Pending Verification' | 'DNS Misconfigured' | 'Verified' | 'SSL Pending' | 'Active' | 'Failed';
export type RecState = 'Found' | 'Not found' | 'Mismatch' | 'Waiting';
export type DnsRecord = { type: 'CNAME' | 'A' | 'TXT'; host: string; value: string; state: RecState; found?: string };
export type DEvent = { id: string; at: string; kind: 'added' | 'dns' | 'attempt' | 'verified' | 'ssl' | 'changed' | 'removed' | 'failed' | 'primary'; by: string; text: string };
export type Domain = { id: string; orgId: string; host: string; kind: 'root' | 'sub'; primary: boolean; redirect: 'www-to-root' | 'root-to-www' | 'none'; status: DStatus; ownership: 'Verified' | 'Pending' | 'Failed'; dns: 'Propagated' | 'Propagating' | 'Misconfigured' | 'Not checked'; ssl: 'Active' | 'Pending' | 'Not started' | 'Failed'; lastCheck: string | null; added: string; addedBy: string; records: DnsRecord[]; attempts: number; removed?: boolean };
/* ---------------- module activity ---------------- */
export type MAct = { id: string; orgId: string; at: string; who: string; kind: PEventKind | 'listing' | 'storefront' | 'domain' | 'whitelabel'; text: string; ref?: string };

/* ---------------- seed dataset shapes ---------------- */
/** `CURRENCIES` · vendor/commerce/currencies.json */
export type CurrenciesSeed = Cur[];
/** `PROD_TYPES` · vendor/commerce/prod-types.json */
export type ProdTypesSeed = { id: ProdType; label: string; icon: IconName; desc: string; rule: string }[];
/** `LSTATUSES` · vendor/commerce/lstatuses.json */
export type LstatusesSeed = LStatus[];
/** `PSTATUSES` · vendor/commerce/pstatuses.json */
export type PstatusesSeed = PStatus[];
/** `COVERS` · vendor/commerce/covers.json */
export type CoversSeed = Record<string, { label: string; icon: IconName; cls: string; flagged?: string }>;
/** `LCHECKS` · vendor/commerce/lchecks.json */
export type LchecksSeed = { id: string; label: string; hint: string }[];
/** `FAQ` · vendor/commerce/faq.json */
export type FaqSeed = Faq[];
/** `PRODUCTS0` · vendor/commerce/products.json */
export type ProductsSeed = Product[];
/** `ELIGIBILITY` · vendor/commerce/eligibility.json */
export type EligibilitySeed = { value: Eligib; label: string }[];
/** `PROMOS0` · vendor/commerce/promos.json */
export type PromosSeed = Promo[];
/** `SF_KINDS` · vendor/commerce/sf-kinds.json */
export type SfKindsSeed = { kind: SfKind; label: string; icon: IconName; desc: string; required?: boolean; single?: boolean }[];
/** `PLATFORM_BRAND` · vendor/commerce/platform-brand.json */
export type PlatformBrandSeed = Brand;
/** `PRESETS` · vendor/commerce/presets.json */
export type PresetsSeed = { id: string; label: string; b: Partial<Brand> }[];
/** `FONTS` · vendor/commerce/fonts.json */
export type FontsSeed = { id: string; label: string; css: string }[];
/** `WL_FEATURES` · vendor/commerce/wl-features.json */
export type WlFeaturesSeed = { id: WlFeature; label: string; icon: IconName; desc: string; available: boolean; needs?: string; required?: boolean }[];
/** `DISCLOSURES` · vendor/commerce/disclosures.json */
export type DisclosuresSeed = { id: string; label: string; text: string; mandatory: boolean }[];
/** `LEGAL0` · vendor/commerce/legal.json */
export type LegalSeed = Legal;
/** `DOMAINS0` · vendor/commerce/domains.json */
export type DomainsSeed = Domain[];
/** `DOMAIN_EVENTS0` · vendor/commerce/domain-events.json */
export type DomainEventsSeed = DEvent[];
/** `MACT0` · vendor/commerce/mact.json */
export type MactSeed = MAct[];
/** `P_TREND` · vendor/commerce/p-trend.json */
export type PTrendSeed = { daily: { labels: string[]; created: number[]; published: number[]; }; weekly: { labels: string[]; created: number[]; published: number[]; }; monthly: { labels: string[]; created: number[]; published: number[]; }; };
