/* VCS · M10 · Marketplace & White-Label — sample data. Demonstration data only.
   Products are built from examinations that were published in Milestone 9 and pin an exact examination version.
   Prices, promotions, storefront, white-label and domain records are illustrative: nothing is sold, published, verified or provisioned.
   Platform commission and vendor earnings are NOT defined here — they come from the Milestone 6 commission rules. */
import type { IconName } from '@/components/icons';
import type { Cur } from '@/data/legacy/platformFinance';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T11:40';
export const CURRENCIES: Cur[] = ['USD', 'EUR', 'GBP'];

/* ---------------- products ---------------- */
export type ProdType = 'single' | 'bundle' | 'practice';
export const PROD_TYPES: { id: ProdType; label: string; icon: IconName; desc: string; rule: string }[] = [
  { id: 'single', label: 'Single Mock Examination', icon: 'clipboard', desc: 'One published examination sold on its own — the most common product.', rule: 'Exactly one examination.' },
  { id: 'bundle', label: 'Multiple Examination Bundle', icon: 'layers', desc: 'Two or more published examinations sold together at one price.', rule: 'Two to five examinations, each pinned to its own version.' },
  { id: 'practice', label: 'Practice Package', icon: 'target', desc: 'A practice-mode product built from a practice or untimed examination, for repeated study.', rule: 'One examination of type Practice or Randomized.' },
];
export const prodType = (t: ProdType) => PROD_TYPES.find((x) => x.id === t)!;
/** Listing lifecycle in the VCS marketplace review process (screen 17). */
export type LStatus = 'Not started' | 'Draft' | 'Submitted' | 'Under Review' | 'Changes Requested' | 'Rejected' | 'Approved' | 'Published' | 'Unpublished';
export const LSTATUSES: LStatus[] = ['Draft', 'Submitted', 'Under Review', 'Changes Requested', 'Rejected', 'Approved', 'Published', 'Unpublished'];
/** Product status is derived from its listing and archive flag, so the two never disagree. */
export type PStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Published' | 'Unpublished' | 'Archived';
export const PSTATUSES: PStatus[] = ['Draft', 'Pending Review', 'Approved', 'Published', 'Unpublished', 'Archived'];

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

/* cover images — preset artwork (no uploads leave the browser) */
export const COVERS: Record<string, { label: string; icon: IconName; cls: string; flagged?: string }> = {
  'cover-shield': { label: 'Shield · teal', icon: 'shield', cls: 'from-[#0F766E] to-[#14B8A6]' },
  'cover-key': { label: 'Key · deep teal', icon: 'key', cls: 'from-[#064E4B] to-[#0D9488]' },
  'cover-layers': { label: 'Layers · emerald', icon: 'layers', cls: 'from-[#047857] to-[#10B981]' },
  'cover-target': { label: 'Target · slate', icon: 'target', cls: 'from-[#0F172A] to-[#334155]' },
  'cover-lock': { label: 'Lock · ocean', icon: 'lock', cls: 'from-[#0369A1] to-[#0EA5E9]' },
  'cover-server': { label: 'Server · night', icon: 'server', cls: 'from-[#1E293B] to-[#0F766E]' },
  'cover-badge': { label: 'Badge · amber', icon: 'badge-check', cls: 'from-[#92400E] to-[#D97706]' },
  'cover-thirdparty': { label: 'Uploaded image · contains a certification body’s logo', icon: 'award', cls: 'from-[#7F1D1D] to-[#B91C1C]', flagged: 'Shows the Sample Cloud Security Council logo. Vendors can’t use another organization’s marks.' },
};

/* listing compliance checklist used by the VCS marketplace review (screen 17) */
export const LCHECKS: { id: string; label: string; hint: string }[] = [
  { id: 'accurate', label: 'Title and description match the examination', hint: 'Question count, duration and coverage agree with the pinned version.' },
  { id: 'claims', label: 'No pass guarantees or score promises', hint: '“Guaranteed pass” and similar claims aren’t allowed.' },
  { id: 'affiliation', label: 'No implied official affiliation', hint: 'Doesn’t suggest it is an official exam or endorsed by a certification body.' },
  { id: 'images', label: 'Images are owned or licensed', hint: 'No third-party logos or certification marks.' },
  { id: 'price', label: 'Price and discounts are valid', hint: 'A positive price or free; no discount below zero.' },
  { id: 'exam', label: 'Examination version is published', hint: 'Every pinned examination version is live in Examination Management.' },
  { id: 'faq', label: 'Support and refund information present', hint: 'FAQ or support details cover access and refunds.' },
  { id: 'lang', label: 'Language and category are correct', hint: 'Listing language matches the examination language.' },
];

const ev = (id: string, at: string, kind: LEventKind, by: string, note?: string): LEvent => ({ id, at, kind, by, note });
const pe = (id: string, at: string, kind: PEventKind, by: string, text: string): PEvent => ({ id, at, kind, by, text });
const pc = (id: string, at: string, from: number | null, to: number, currency: Cur, by: string, reason: string, kind: PriceChange['kind'] = 'base'): PriceChange => ({ id, at, from, to, currency, by, reason, effective: at.slice(0, 10), kind });
const allChecks = (ok = true) => Object.fromEntries(LCHECKS.map((c) => [c.id, ok]));
const PR = (base: number, currency: Cur, x: Partial<Pricing> = {}): Pricing => ({ free: base === 0, base, currency, sale: null, saleFrom: '', saleTo: '', tax: 'exclusive', validFrom: '2026-01-01', validTo: '', visibility: 'public', showCompare: true, ...x });
const FAQ: Faq[] = [
  { q: 'How long do I have access?', a: 'You can start the examination any time within 90 days of purchase.' },
  { q: 'Is this the official exam?', a: 'No. This is an independent practice examination written by Northwind Certification Co. It is not affiliated with any certification body.' },
  { q: 'Can I get a refund?', a: 'Refunds follow the VCS marketplace refund policy: within 14 days if you haven’t started an attempt.' },
];
type LSeed = Partial<Listing> & Pick<Listing, 'status'>;
type PSeed = Omit<Product, 'listing' | 'priceHistory' | 'events' | 'archived' | 'highlights' | 'outcomes' | 'audience' | 'tags' | 'industry' | 'category' | 'domain' | 'lang' | 'difficulty' | 'desc' | 'createdBy'> & Partial<Product> & { l: LSeed };
const NW = (s: PSeed): Product => {
  const { l, ...p } = s;
  const base: Product = {
    industry: 'it', category: 'it-cloud', domain: 'd-iam', lang: 'English', difficulty: 'Intermediate', archived: false, createdBy: 'Oliver Whitfield',
    desc: `${p.short} Written by working cloud architects at Northwind Certification Co. Independent practice material — not affiliated with any certification body.`,
    tags: ['cloud security'], outcomes: ['Identify gaps across the exam domains', 'Practise under realistic conditions', 'Review explanations for every answer'],
    audience: 'Cloud and security professionals preparing for an associate-level cloud security certification.', highlights: ['Detailed answer explanations', 'Domain-level results'],
    priceHistory: [], events: [], ...p,
    listing: { title: p.name, short: p.short, detail: '', images: [p.image], highlights: [], features: [], outcomes: [], audience: '', faq: FAQ, keywords: ['cloud security'], category: 'it-cloud-sec', lang: 'English', checks: allChecks(false), events: [], version: 1, ...l },
  };
  if (!base.listing.highlights.length) base.listing.highlights = base.highlights;
  if (!base.listing.outcomes.length) base.listing.outcomes = base.outcomes;
  if (!base.listing.audience) base.listing.audience = base.audience;
  if (!base.listing.detail) base.listing.detail = base.desc;
  if (!base.listing.features.length) base.listing.features = ['Timed, full-length simulation', 'Answer explanations after submission', 'Results by domain'];
  return base;
};

export const PRODUCTS0: Product[] = [
  NW({ id: 'PRD-NW-001', orgId: 'ORG-2001', name: 'Cloud Security Associate – Full Mock Examination', short: 'A full-length, timed mock across three cloud security domains.', image: 'cover-shield', type: 'single',
    exams: [{ examId: 'EX-NW-01', v: 2 }], certId: 'c-csa', featured: true, tags: ['cloud security', 'mock exam', 'CSA'], created: '2026-09-10', updated: '2026-12-02',
    highlights: ['Three domains, section-based', 'Domain-level results', 'Answer explanations', '3 attempts · 90-day access'],
    pricing: PR(34, 'USD'), priceHistory: [pc('PH-1001', '2026-11-14T09:00', 29, 34, 'USD', 'Oliver Whitfield', 'Exam v2 adds a third domain and section timing.'), pc('PH-1000', '2026-09-10T10:00', null, 29, 'USD', 'Oliver Whitfield', 'Launch price.')],
    events: [pe('PE-1006', '2026-12-02T10:15', 'promotion', 'Elena Petrova', 'added to promotion PROMO-201 Winter Exam Prep'), pe('PE-1005', '2026-11-14T09:05', 'exam', 'Oliver Whitfield', 'moved to EX-NW-01 v2 (new product version, listing re-reviewed)'), pe('PE-1004', '2026-11-14T09:00', 'price', 'Oliver Whitfield', 'changed the price from USD 29.00 to USD 34.00'), pe('PE-1003', '2026-09-14T08:00', 'published', 'Oliver Whitfield', 'published the marketplace listing'), pe('PE-1002', '2026-09-13T16:20', 'approved', 'VCS Marketplace Review', 'approved the listing'), pe('PE-1001', '2026-09-10T10:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-01 v1')],
    l: { status: 'Published', submitted: '2026-11-14', reviewer: 'VCS Marketplace Review · Grace Liu', reviewed: '2026-11-15', published: '2026-11-15', checks: allChecks(), version: 2, keywords: ['cloud security', 'CSA-200 practice', 'mock exam', 'IAM'],
      features: ['Section-based, 2 h 10 min', 'Answer explanations after submission', 'Results by domain', 'Three attempts within 90 days'],
      events: [ev('LE-1006', '2026-11-15T10:20', 'published', 'Oliver Whitfield'), ev('LE-1005', '2026-11-15T09:40', 'approved', 'Grace Liu (VCS)', 'Listing updated for exam v2 — approved.'), ev('LE-1004', '2026-11-14T09:10', 'submitted', 'Oliver Whitfield', 'Updated for examination v2.'), ev('LE-1003', '2026-09-14T08:00', 'published', 'Oliver Whitfield'), ev('LE-1002', '2026-09-13T16:20', 'approved', 'Grace Liu (VCS)'), ev('LE-1001', '2026-09-11T11:00', 'submitted', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-002', orgId: 'ORG-2001', name: 'Cloud Security Associate – Mock & Practice Bundle', short: 'The full mock examination plus an untimed practice exam, at one price.', image: 'cover-layers', type: 'bundle',
    exams: [{ examId: 'EX-NW-01', v: 2 }, { examId: 'EX-NW-02', v: 1 }], certId: 'c-csa', tags: ['bundle', 'cloud security'], created: '2026-10-18', updated: '2026-12-02',
    highlights: ['2 examinations', 'Timed mock + untimed practice', 'Progress across attempts'],
    pricing: PR(79, 'USD', { showCompare: true }), priceHistory: [pc('PH-1010', '2026-10-18T14:00', null, 79, 'USD', 'Oliver Whitfield', 'Launch price (bundle saving vs separate purchase).')],
    events: [pe('PE-1013', '2026-12-02T10:15', 'promotion', 'Elena Petrova', 'added to promotion PROMO-201 Winter Exam Prep'), pe('PE-1012', '2026-10-20T09:00', 'published', 'Oliver Whitfield', 'published the marketplace listing'), pe('PE-1011', '2026-10-18T14:00', 'created', 'Oliver Whitfield', 'created the bundle from EX-NW-01 v2 and EX-NW-02 v1')],
    l: { status: 'Published', submitted: '2026-10-18', reviewer: 'VCS Marketplace Review · Grace Liu', reviewed: '2026-10-19', published: '2026-10-20', checks: allChecks(), keywords: ['bundle', 'cloud security practice'],
      events: [ev('LE-1012', '2026-10-20T09:00', 'published', 'Oliver Whitfield'), ev('LE-1011', '2026-10-19T15:00', 'approved', 'Grace Liu (VCS)'), ev('LE-1010', '2026-10-18T14:20', 'submitted', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-003', orgId: 'ORG-2001', name: 'Cloud Security Associate – Practice Exam 2', short: 'Untimed practice with explanations after each answer.', image: 'cover-key', type: 'practice',
    exams: [{ examId: 'EX-NW-02', v: 1 }], certId: 'c-csa', tags: ['practice'], created: '2026-09-28', updated: '2026-12-02', difficulty: 'Beginner', lang: 'English',
    pricing: PR(19, 'EUR'), priceHistory: [pc('PH-1021', '2026-10-09T00:00', 16.15, 19, 'EUR', 'System', 'Launch-week discount PROMO-204 ended.', 'sale'), pc('PH-1020', '2026-09-28T12:00', null, 19, 'EUR', 'Elena Petrova', 'Launch price for EU candidates.')],
    events: [pe('PE-1022', '2026-12-02T10:15', 'promotion', 'Elena Petrova', 'added to promotion PROMO-201 Winter Exam Prep'), pe('PE-1021', '2026-10-01T08:00', 'published', 'Oliver Whitfield', 'published the marketplace listing'), pe('PE-1020', '2026-09-28T12:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-02 v1')],
    l: { status: 'Published', submitted: '2026-09-28', reviewer: 'VCS Marketplace Review · Omar Haddad', reviewed: '2026-09-30', published: '2026-10-01', checks: allChecks(), features: ['Untimed practice', 'Explanation after each answer', 'Unlimited attempts within 90 days'],
      events: [ev('LE-1022', '2026-10-01T08:00', 'published', 'Oliver Whitfield'), ev('LE-1021', '2026-09-30T13:00', 'approved', 'Omar Haddad (VCS)'), ev('LE-1020', '2026-09-28T12:30', 'submitted', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-004', orgId: 'ORG-2001', name: 'Identity & Access – Quick Practice', short: 'A fifteen-minute identity and access practice set — free.', image: 'cover-lock', type: 'practice',
    exams: [{ examId: 'EX-NW-06', v: 1 }], certId: 'c-csa', tags: ['iam', 'free'], created: '2026-12-12', updated: '2026-12-15', difficulty: 'Beginner',
    pricing: PR(0, 'USD', { free: true }), priceHistory: [pc('PH-1030', '2026-12-12T09:00', null, 0, 'USD', 'Oliver Whitfield', 'Free lead-in product.', 'free')],
    events: [pe('PE-1031', '2026-12-15T16:00', 'submitted', 'Oliver Whitfield', 'submitted the listing for marketplace review'), pe('PE-1030', '2026-12-12T09:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-06 v1 (scheduled from 10 Jan 2027)')],
    l: { status: 'Under Review', submitted: '2026-12-15', reviewer: 'VCS Marketplace Review · Grace Liu', checks: { ...allChecks(), faq: false }, features: ['15-minute practice', 'Free with a VCS account'],
      events: [ev('LE-1031', '2026-12-16T09:30', 'review', 'Grace Liu (VCS)', 'Review started.'), ev('LE-1030', '2026-12-15T16:00', 'submitted', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-005', orgId: 'ORG-2001', name: 'Cloud Security Associate – Exam Day Simulation (2025 edition)', short: 'The original two-domain mock, kept for candidates who bought it in 2025.', image: 'cover-server', type: 'single',
    exams: [{ examId: 'EX-NW-01', v: 1 }], certId: 'c-csa', tags: ['legacy'], created: '2025-11-02', updated: '2026-11-14',
    pricing: PR(29, 'GBP'), priceHistory: [pc('PH-1040', '2025-11-02T10:00', null, 29, 'GBP', 'Oliver Whitfield', 'Launch price.')],
    events: [pe('PE-1042', '2026-11-14T09:30', 'unpublished', 'Oliver Whitfield', 'unpublished the listing — EX-NW-01 v1 was superseded by v2'), pe('PE-1041', '2025-11-06T09:00', 'published', 'Oliver Whitfield', 'published the marketplace listing'), pe('PE-1040', '2025-11-02T10:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-01 v1')],
    l: { status: 'Unpublished', submitted: '2025-11-03', reviewer: 'VCS Marketplace Review · Omar Haddad', reviewed: '2025-11-05', published: '2025-11-06', checks: allChecks(),
      events: [ev('LE-1042', '2026-11-14T09:30', 'unpublished', 'Oliver Whitfield', 'Superseded by PRD-NW-001 on exam v2. Past purchasers keep access.'), ev('LE-1041', '2025-11-06T09:00', 'published', 'Oliver Whitfield'), ev('LE-1040', '2025-11-05T11:00', 'approved', 'Omar Haddad (VCS)')] } }),
  NW({ id: 'PRD-NW-006', orgId: 'ORG-2001', name: 'Cloud Security Associate – Weekend Sprint Pack', short: 'A focused practice pack for the weekend before your exam.', image: 'cover-target', type: 'practice',
    exams: [{ examId: 'EX-NW-02', v: 1 }], certId: 'c-csa', tags: ['practice', 'sprint'], created: '2026-12-14', updated: '2026-12-17', createdBy: 'Oliver Whitfield',
    pricing: PR(24, 'USD', { sale: 30, saleFrom: '2026-12-20', saleTo: '2026-12-31' }), priceHistory: [pc('PH-1050', '2026-12-14T15:00', null, 24, 'USD', 'Oliver Whitfield', 'Draft price.')],
    events: [pe('PE-1051', '2026-12-17T11:00', 'price', 'Elena Petrova', 'set a discounted price of USD 30.00 (higher than the base price)'), pe('PE-1050', '2026-12-14T15:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-02 v1')],
    l: { status: 'Draft', events: [ev('LE-1050', '2026-12-14T15:00', 'created', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-007', orgId: 'ORG-2001', name: 'Cloud Compliance Practitioner – Mock Exam', short: 'Shared responsibility, audit evidence and data residency.', image: 'cover-badge', type: 'single',
    exams: [{ examId: 'EX-NW-05', v: 1 }], certId: 'c-csa', domain: 'd-cc', tags: ['compliance'], created: '2026-12-09', updated: '2026-12-09', createdBy: 'Oliver Whitfield',
    pricing: PR(29, 'GBP'), priceHistory: [pc('PH-1060', '2026-12-09T10:00', null, 29, 'GBP', 'Oliver Whitfield', 'Draft price.')],
    events: [pe('PE-1060', '2026-12-09T10:00', 'created', 'Oliver Whitfield', 'created a draft for EX-NW-05 v1 (approved, not yet published)')],
    l: { status: 'Draft', events: [ev('LE-1060', '2026-12-09T10:00', 'created', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-008', orgId: 'ORG-2001', name: 'Network Security Final – 2019 Programme', short: 'Retired final examination from the 2019 programme.', image: 'cover-server', type: 'single',
    exams: [{ examId: 'EX-NW-08', v: 1 }], certId: 'c-csa', category: 'it-net', tags: ['legacy'], created: '2019-06-01', updated: '2024-03-01', archived: true,
    pricing: PR(25, 'GBP'), priceHistory: [pc('PH-1070', '2019-06-01T09:00', null, 25, 'GBP', 'Oliver Whitfield', 'Launch price.')],
    events: [pe('PE-1072', '2024-03-01T09:00', 'archived', 'Oliver Whitfield', 'archived the product'), pe('PE-1071', '2024-02-28T09:00', 'unpublished', 'Oliver Whitfield', 'unpublished the listing'), pe('PE-1070', '2019-06-01T09:00', 'created', 'Oliver Whitfield', 'created the product')],
    l: { status: 'Unpublished', published: '2019-06-03', checks: allChecks(), events: [ev('LE-1071', '2024-02-28T09:00', 'unpublished', 'Oliver Whitfield', 'Programme retired.')] } }),
  NW({ id: 'PRD-NW-009', orgId: 'ORG-2001', name: 'Zero Trust Starter Bundle', short: 'The full mock plus a quick identity practice set.', image: 'cover-thirdparty', type: 'bundle',
    exams: [{ examId: 'EX-NW-01', v: 2 }, { examId: 'EX-NW-06', v: 1 }], certId: 'c-csa', tags: ['bundle', 'zero trust'], created: '2026-12-05', updated: '2026-12-16',
    pricing: PR(45, 'USD'), priceHistory: [pc('PH-1080', '2026-12-05T12:00', null, 45, 'USD', 'Oliver Whitfield', 'Draft price.')],
    events: [pe('PE-1082', '2026-12-16T14:00', 'updated', 'VCS Marketplace Review', 'requested changes to the listing'), pe('PE-1081', '2026-12-10T09:00', 'submitted', 'Oliver Whitfield', 'submitted the listing for review'), pe('PE-1080', '2026-12-05T12:00', 'created', 'Oliver Whitfield', 'created the bundle')],
    l: { status: 'Changes Requested', submitted: '2026-12-10', reviewer: 'VCS Marketplace Review · Omar Haddad', reviewed: '2026-12-16', checks: { ...allChecks(), images: false, faq: false },
      feedback: 'The cover image shows the Sample Cloud Security Council logo, and the FAQ has no refund or access information. Replace the image with your own artwork and add support details, then resubmit.',
      events: [ev('LE-1082', '2026-12-16T14:00', 'changes', 'Omar Haddad (VCS)', 'Third-party logo in the cover image; FAQ missing refund information.'), ev('LE-1081', '2026-12-12T10:00', 'review', 'Omar Haddad (VCS)', 'Review started.'), ev('LE-1080', '2026-12-10T09:00', 'submitted', 'Oliver Whitfield')], faq: [] } }),
  NW({ id: 'PRD-NW-010', orgId: 'ORG-2001', name: 'Cloud Security Associate – Guaranteed Pass Pack', short: 'Pass first time, guaranteed — the real exam questions you will see.', image: 'cover-key', type: 'practice',
    exams: [{ examId: 'EX-NW-02', v: 1 }], certId: 'c-csa', tags: ['practice'], created: '2026-11-20', updated: '2026-11-27', createdBy: 'Oliver Whitfield',
    pricing: PR(39, 'USD'), priceHistory: [pc('PH-1090', '2026-11-20T12:00', null, 39, 'USD', 'Oliver Whitfield', 'Draft price.')],
    events: [pe('PE-1091', '2026-11-27T11:00', 'updated', 'VCS Marketplace Review', 'rejected the listing'), pe('PE-1090', '2026-11-20T12:00', 'created', 'Oliver Whitfield', 'created the product')],
    l: { status: 'Rejected', submitted: '2026-11-21', reviewer: 'VCS Marketplace Review · Grace Liu', reviewed: '2026-11-27', checks: { ...allChecks(), claims: false, affiliation: false, accurate: false },
      feedback: 'The listing promises a guaranteed pass and claims to contain the real examination questions. VCS products are independent practice material and can’t imply official content or guaranteed results. Create a new listing with accurate claims.',
      events: [ev('LE-1091', '2026-11-27T11:00', 'rejected', 'Grace Liu (VCS)', 'Guaranteed-pass claim and implied official exam content.'), ev('LE-1090', '2026-11-21T09:00', 'submitted', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-011', orgId: 'ORG-2001', name: 'Cloud Security Associate – Final Review Mock', short: 'A second full-length mock for the final week of preparation.', image: 'cover-shield', type: 'single',
    exams: [{ examId: 'EX-NW-01', v: 2 }], certId: 'c-csa', tags: ['mock exam'], created: '2026-12-08', updated: '2026-12-17',
    pricing: PR(27, 'GBP'), priceHistory: [pc('PH-1100', '2026-12-08T10:00', null, 27, 'GBP', 'Oliver Whitfield', 'Launch price for UK candidates.')],
    events: [pe('PE-1102', '2026-12-17T15:00', 'approved', 'VCS Marketplace Review', 'approved the listing — ready to publish'), pe('PE-1101', '2026-12-09T09:00', 'submitted', 'Oliver Whitfield', 'submitted the listing for review'), pe('PE-1100', '2026-12-08T10:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-01 v2')],
    l: { status: 'Approved', submitted: '2026-12-09', reviewer: 'VCS Marketplace Review · Grace Liu', reviewed: '2026-12-17', checks: allChecks(), keywords: ['final review', 'cloud security mock'],
      events: [ev('LE-1102', '2026-12-17T15:00', 'approved', 'Grace Liu (VCS)', 'Approved. You can publish when ready.'), ev('LE-1101', '2026-12-12T10:00', 'review', 'Grace Liu (VCS)', 'Review started.'), ev('LE-1100', '2026-12-09T09:00', 'submitted', 'Oliver Whitfield')] } }),
  NW({ id: 'PRD-NW-012', orgId: 'ORG-2001', name: 'Cloud Security Associate – Practice Exam 2 (Team Edition)', short: 'Practice Exam 2 with a team-oriented description for corporate buyers.', image: 'cover-layers', type: 'practice',
    exams: [{ examId: 'EX-NW-02', v: 1 }], certId: 'c-csa', tags: ['practice', 'teams'], created: '2026-12-11', updated: '2026-12-11', createdBy: 'Oliver Whitfield',
    pricing: PR(22, 'GBP', { visibility: 'signed-in' }), priceHistory: [pc('PH-1110', '2026-12-11T10:00', null, 22, 'GBP', 'Oliver Whitfield', 'Draft price.')],
    events: [pe('PE-1111', '2026-12-11T10:00', 'submitted', 'Oliver Whitfield', 'submitted the listing for review'), pe('PE-1110', '2026-12-11T09:00', 'created', 'Oliver Whitfield', 'created the product from EX-NW-02 v1')],
    l: { status: 'Submitted', submitted: '2026-12-11', checks: allChecks(), events: [ev('LE-1110', '2026-12-11T10:00', 'submitted', 'Oliver Whitfield')] } }),
  { ...NW({ id: 'PRD-AT-001', orgId: 'ORG-2003', name: 'Structural Engineering – Practice Examination', short: 'Practice examination on beams, supports and materials.', image: 'cover-badge', type: 'practice',
    exams: [{ examId: 'EX-AT-01', v: 1 }], certId: 'c-sef', industry: 'eng', category: 'e-struct', domain: '', tags: ['structural'], created: '2026-06-03', updated: '2026-06-05', createdBy: 'Hannah Kowalski',
    pricing: PR(39, 'USD'), priceHistory: [pc('PH-2000', '2026-06-03T10:00', null, 39, 'USD', 'Hannah Kowalski', 'Launch price.')],
    events: [pe('PE-2001', '2026-06-05T09:00', 'published', 'Hannah Kowalski', 'published the marketplace listing'), pe('PE-2000', '2026-06-03T10:00', 'created', 'Hannah Kowalski', 'created the product from EX-AT-01 v1')],
    l: { status: 'Published', published: '2026-06-05', checks: allChecks(), category: 'e-struct', keywords: ['structural engineering'] } }) },
];

/* ---------------- promotions & discounts ---------------- */
export type PromoKind = 'promotion' | 'discount';
export type Eligib = 'all' | 'first' | 'returning' | 'signed-in';
export const ELIGIBILITY: { value: Eligib; label: string }[] = [
  { value: 'all', label: 'All candidates' }, { value: 'first', label: 'First purchase from this vendor only' }, { value: 'returning', label: 'Returning customers only' }, { value: 'signed-in', label: 'Signed-in candidates with a verified email' },
];
export type Promo = {
  id: string; orgId: string; kind: PromoKind; name: string; code: string; type: 'percent' | 'fixed'; value: number; currency: Cur; products: string[]; start: string; end: string;
  usageLimit: number | null; perCustomer: number; maxDiscount: number | null; eligibility: Eligib; minPrice: number | null; paused: boolean; expiredEarly?: string; draft?: boolean; used: number; createdBy: string; created: string;
  perf?: { views: number; visits: number; purchases: number; discount: number; gross: number; earnings: number };
};
export type PromoStatus = 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Expired';
export const promoStatus = (p: Promo, today = TODAY): PromoStatus => (p.draft ? 'Draft' : p.expiredEarly || (p.end && p.end < today) ? 'Expired' : p.start > today ? 'Scheduled' : p.paused ? 'Paused' : 'Active');
const PM = (o: Partial<Promo> & Pick<Promo, 'id' | 'name' | 'type' | 'value' | 'products' | 'start' | 'end'>): Promo => ({ orgId: 'ORG-2001', kind: 'promotion', code: '', currency: 'USD', usageLimit: null, perCustomer: 1, maxDiscount: null, eligibility: 'all', minPrice: null, paused: false, used: 0, createdBy: 'Elena Petrova', created: '2026-11-20', ...o });
export const PROMOS0: Promo[] = [
  PM({ id: 'PROMO-201', name: 'Winter Exam Prep', code: 'WINTER20', type: 'percent', value: 20, products: ['PRD-NW-001', 'PRD-NW-002', 'PRD-NW-003'], start: '2026-12-01', end: '2027-01-15', usageLimit: 500, used: 138, maxDiscount: 20, created: '2026-11-28',
    perf: { views: 9420, visits: 2311, purchases: 138, discount: 1026.4, gross: 5132, earnings: 3610.2 } }),
  PM({ id: 'PROMO-202', name: 'New Year Kick-off', code: 'NEWYEAR10', type: 'fixed', value: 10, products: ['PRD-NW-002'], start: '2027-01-01', end: '2027-01-31', usageLimit: 300, eligibility: 'first', created: '2026-12-14' }),
  PM({ id: 'PROMO-203', name: 'Black Friday 2026', code: 'BF30', type: 'percent', value: 30, products: ['PRD-NW-001', 'PRD-NW-002', 'PRD-NW-003', 'PRD-NW-005'], start: '2026-11-25', end: '2026-11-30', usageLimit: 1000, used: 412, created: '2026-11-10', createdBy: 'Oliver Whitfield',
    perf: { views: 18200, visits: 5104, purchases: 412, discount: 4820.5, gross: 11248, earnings: 7918.3 } }),
  PM({ id: 'PROMO-204', kind: 'discount', name: 'Launch week – Practice Exam 2', type: 'percent', value: 15, currency: 'EUR', products: ['PRD-NW-003'], start: '2026-10-01', end: '2026-10-08', used: 96, perCustomer: 1, created: '2026-09-28',
    perf: { views: 3100, visits: 940, purchases: 96, discount: 273.6, gross: 1550.4, earnings: 1364.4 } }),
  PM({ id: 'PROMO-205', name: 'Student offer', code: 'STUDENT15', type: 'percent', value: 15, currency: 'EUR', products: ['PRD-NW-003'], start: '2026-09-01', end: '2027-06-30', usageLimit: 200, used: 37, eligibility: 'signed-in', paused: true, created: '2026-08-25',
    perf: { views: 1240, visits: 388, purchases: 37, discount: 105.5, gross: 597.5, earnings: 525.8 } }),
  PM({ id: 'PROMO-206', kind: 'discount', name: 'Exam-week saver (UK)', type: 'fixed', value: 5, currency: 'GBP', products: ['PRD-NW-011'], start: '2027-02-01', end: '2027-02-14', draft: true, created: '2026-12-17' }),
];

/* ---------------- storefront ---------------- */
export type SfKind = 'header' | 'hero' | 'about' | 'featured' | 'categories' | 'certs' | 'testimonials' | 'contact' | 'footer';
export const SF_KINDS: { kind: SfKind; label: string; icon: IconName; desc: string; required?: boolean; single?: boolean }[] = [
  { kind: 'header', label: 'Header', icon: 'layout', desc: 'Logo, organization name and navigation.', required: true },
  { kind: 'hero', label: 'Hero banner', icon: 'sparkle', desc: 'Headline, short introduction and a call to action.' },
  { kind: 'about', label: 'About the vendor', icon: 'building', desc: 'Who you are and how you write your examinations.' },
  { kind: 'featured', label: 'Featured products', icon: 'star', desc: 'Up to four published products you choose.' },
  { kind: 'categories', label: 'Product categories', icon: 'grid', desc: 'Category chips that filter your catalogue.' },
  { kind: 'certs', label: 'Certifications & specializations', icon: 'award', desc: 'The certification areas you prepare candidates for.' },
  { kind: 'testimonials', label: 'Testimonials', icon: 'message', desc: 'Candidate quotes you have permission to use.' },
  { kind: 'contact', label: 'Contact information', icon: 'mail', desc: 'Support email, phone and hours.' },
  { kind: 'footer', label: 'Footer', icon: 'layout', desc: 'Footer text and the required VCS disclosures.', required: true },
];
export type SfSection = { id: string; kind: SfKind; on: boolean; title: string; body: string; cta?: string; items?: string[] };
export type NavItem = { id: string; label: string; target: 'home' | 'catalog' | 'category' | 'about' | 'contact' | 'faq'; visible: boolean; category?: string };
export type SfContent = { intro: string; about: string; services: string; specializations: string[]; email: string; phone: string; hours: string; faq: Faq[]; footer: string };
export type Brand = { logo: boolean; favicon: boolean; banner: string; primary: string; secondary: string; accent: string; background: string; button: 'rounded' | 'pill' | 'square'; card: 'elevated' | 'outlined' | 'flat'; font: string; preset: string };
export const PLATFORM_BRAND: Brand = { logo: false, favicon: false, banner: 'cover-shield', primary: '#0D9488', secondary: '#0F766E', accent: '#14B8A6', background: '#F0FDFA', button: 'rounded', card: 'elevated', font: 'Inter', preset: 'vcs' };
export const PRESETS: { id: string; label: string; b: Partial<Brand> }[] = [
  { id: 'vcs', label: 'VCS Teal & Emerald (default)', b: { primary: '#0D9488', secondary: '#0F766E', accent: '#14B8A6', background: '#F0FDFA' } },
  { id: 'ocean', label: 'Ocean', b: { primary: '#0369A1', secondary: '#0C4A6E', accent: '#0EA5E9', background: '#F0F9FF' } },
  { id: 'forest', label: 'Forest', b: { primary: '#15803D', secondary: '#14532D', accent: '#22C55E', background: '#F0FDF4' } },
  { id: 'slate', label: 'Graphite', b: { primary: '#334155', secondary: '#0F172A', accent: '#0D9488', background: '#F8FAFC' } },
];
export const FONTS: { id: string; label: string; css: string }[] = [
  { id: 'Inter', label: 'Inter (platform default)', css: 'var(--font-body)' },
  { id: 'Source Sans', label: 'Source Sans 3', css: '"Source Sans 3", "Segoe UI", system-ui, sans-serif' },
  { id: 'IBM Plex', label: 'IBM Plex Sans', css: '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif' },
  { id: 'Merriweather', label: 'Merriweather headings', css: 'Merriweather, Georgia, serif' },
];
export type Storefront = { orgId: string; status: 'Not published' | 'Published' | 'Draft changes'; slug: string; lastPublished: string | null; publishedBy: string | null; sections: SfSection[]; nav: NavItem[]; content: SfContent; brand: Brand; featured: string[] };
const S = (id: string, kind: SfKind, title: string, body = '', x: Partial<SfSection> = {}): SfSection => ({ id, kind, on: true, title, body, ...x });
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
};

/* ---------------- white-label ---------------- */
export type WlFeature = 'home' | 'catalog' | 'about' | 'contact' | 'register' | 'login' | 'dashboard' | 'support';
export const WL_FEATURES: { id: WlFeature; label: string; icon: IconName; desc: string; available: boolean; needs?: string; required?: boolean }[] = [
  { id: 'home', label: 'Home', icon: 'home', desc: 'Branded landing page.', available: true, required: true },
  { id: 'catalog', label: 'Product catalog', icon: 'grid', desc: 'Your published products, filtered from the VCS marketplace.', available: true },
  { id: 'about', label: 'About', icon: 'building', desc: 'Organization story and specializations.', available: true },
  { id: 'contact', label: 'Contact', icon: 'mail', desc: 'Support email, phone and hours.', available: true },
  { id: 'register', label: 'Candidate registration', icon: 'user', desc: 'Entry point to the VCS candidate sign-up (Milestone 3 flow, branded).', available: true },
  { id: 'login', label: 'Candidate login', icon: 'key', desc: 'Entry point to VCS sign-in.', available: true },
  { id: 'dashboard', label: 'Candidate dashboard', icon: 'dashboard', desc: 'Candidates’ exams and results.', available: false, needs: 'Available when the candidate portal is released in a later milestone.' },
  { id: 'support', label: 'Support', icon: 'help', desc: 'Help centre and contact form.', available: true },
];
export type Legal = { privacy: string; terms: string; refund: string; supportEmail: string; supportPhone: string; address: string; disclosures: Record<string, boolean>; extra: string };
export const DISCLOSURES: { id: string; label: string; text: string; mandatory: boolean }[] = [
  { id: 'powered', label: 'Powered by VCS', text: 'Practice examinations delivered by the Vendor Certification Simulator (VCS) platform.', mandatory: true },
  { id: 'independent', label: 'Independent practice material', text: 'Products are independent practice material and are not affiliated with or endorsed by any certification body.', mandatory: true },
  { id: 'payments', label: 'Payments processed by VCS', text: 'Payments are processed by VCS through its payment provider. Card details are never shared with the vendor.', mandatory: true },
  { id: 'vcsTerms', label: 'VCS candidate terms & privacy', text: 'Use of this portal is also subject to the VCS Candidate Terms and Privacy Notice.', mandatory: true },
  { id: 'cookies', label: 'Cookie notice', text: 'This portal uses essential cookies. Optional analytics cookies are off unless you allow them.', mandatory: false },
];
export type WlConfig = {
  portalName: string; orgName: string; desc: string; supportEmail: string; contact: string; logo: boolean; favicon: boolean;
  brand: Brand; nav: NavItem[]; features: Record<WlFeature, boolean>; domainId: string | null; legal: Legal; previewed: boolean;
};
export type WlVersion = { v: number; at: string; by: string; summary: string; domain: string; branding: string; cfg: WlConfig };
export type WhiteLabel = { orgId: string; enabled: boolean; status: 'Not started' | 'In setup' | 'Published' | 'Draft changes'; draft: WlConfig; versions: WlVersion[] };
const LEGAL0: Legal = { privacy: 'https://northwind-cert.example/privacy', terms: 'https://northwind-cert.example/terms', refund: 'Refunds within 14 days of purchase if no attempt has been started, under the VCS marketplace refund policy.', supportEmail: 'support@northwind-cert.example', supportPhone: '+44 20 7946 0811', address: '18 Finsbury Square, London EC2A 1AH, United Kingdom', disclosures: { powered: true, independent: true, payments: true, vcsTerms: true, cookies: true }, extra: '' };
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
};

/* ---------------- custom domains ---------------- */
export type DStatus = 'Not Configured' | 'Pending Verification' | 'DNS Misconfigured' | 'Verified' | 'SSL Pending' | 'Active' | 'Failed';
export type RecState = 'Found' | 'Not found' | 'Mismatch' | 'Waiting';
export type DnsRecord = { type: 'CNAME' | 'A' | 'TXT'; host: string; value: string; state: RecState; found?: string };
export type DEvent = { id: string; at: string; kind: 'added' | 'dns' | 'attempt' | 'verified' | 'ssl' | 'changed' | 'removed' | 'failed' | 'primary'; by: string; text: string };
export type Domain = { id: string; orgId: string; host: string; kind: 'root' | 'sub'; primary: boolean; redirect: 'www-to-root' | 'root-to-www' | 'none'; status: DStatus; ownership: 'Verified' | 'Pending' | 'Failed'; dns: 'Propagated' | 'Propagating' | 'Misconfigured' | 'Not checked'; ssl: 'Active' | 'Pending' | 'Not started' | 'Failed'; lastCheck: string | null; added: string; addedBy: string; records: DnsRecord[]; attempts: number; removed?: boolean };
export const DEFAULT_URL = 'northwind.vcs-portal.example';
/** Illustrative placeholders only — the .example domain and 192.0.2.0/24 range are reserved for documentation and are not real VCS targets. */
export const EDGE = 'portal-edge.vcs-platform.example';
export const EDGE_IP = '192.0.2.44';
const tok = (s: string) => `vcs-verify=SAMPLE-${s}`;
const recs = (host: string, kind: 'root' | 'sub', t: string, st: [RecState, RecState], found?: string): DnsRecord[] => [
  kind === 'sub' ? { type: 'CNAME', host: host.split('.')[0], value: EDGE, state: st[0], found } : { type: 'A', host: '@', value: EDGE_IP, state: st[0], found },
  { type: 'TXT', host: kind === 'sub' ? `_vcs-verify.${host.split('.')[0]}` : '_vcs-verify', value: tok(t), state: st[1] },
];
const D = (o: Omit<Domain, 'orgId' | 'records' | 'addedBy' | 'attempts' | 'primary' | 'redirect'> & Partial<Domain> & { t: string; st: [RecState, RecState]; found?: string }): Domain => {
  const { t, st, found, ...d } = o;
  return { orgId: 'ORG-2001', primary: false, redirect: 'none', addedBy: 'Oliver Whitfield', attempts: 1, records: recs(d.host, d.kind, t, st, found), ...d };
};
export const DOMAINS0: Domain[] = [
  D({ id: 'DOM-301', host: 'exams.northwind-cert.example', kind: 'sub', primary: true, status: 'Active', ownership: 'Verified', dns: 'Propagated', ssl: 'Active', lastCheck: '2026-12-18T06:00', added: '2026-11-12', t: '7f3a91', st: ['Found', 'Found'], attempts: 3 }),
  D({ id: 'DOM-302', host: 'learn.northwind-cert.example', kind: 'sub', status: 'SSL Pending', ownership: 'Verified', dns: 'Propagated', ssl: 'Pending', lastCheck: '2026-12-18T09:12', added: '2026-12-16', t: 'c2e804', st: ['Found', 'Found'], addedBy: 'Sophie Laurent' }),
  D({ id: 'DOM-303', host: 'practice.northwind-cert.example', kind: 'sub', status: 'Pending Verification', ownership: 'Pending', dns: 'Propagating', ssl: 'Not started', lastCheck: '2026-12-18T08:40', added: '2026-12-17', t: '19bd56', st: ['Waiting', 'Not found'] }),
  D({ id: 'DOM-304', host: 'northwind-cert.example', kind: 'root', redirect: 'root-to-www', status: 'DNS Misconfigured', ownership: 'Verified', dns: 'Misconfigured', ssl: 'Not started', lastCheck: '2026-12-17T17:05', added: '2026-12-10', t: 'a4471e', st: ['Mismatch', 'Found'], found: '203.0.113.18 (your current web host)', attempts: 4 }),
  D({ id: 'DOM-305', host: 'nw-exams.example', kind: 'root', status: 'Failed', ownership: 'Failed', dns: 'Not checked', ssl: 'Not started', lastCheck: '2026-12-08T10:00', added: '2026-12-01', t: '55d0c3', st: ['Not found', 'Not found'], attempts: 7 }),
];
export const DOMAIN_EVENTS0: DEvent[] = [
  { id: 'DE-418', at: '2026-12-18T09:12', kind: 'verified', by: 'System (simulated)', text: 'learn.northwind-cert.example ownership verified — certificate requested' },
  { id: 'DE-417', at: '2026-12-18T08:40', kind: 'attempt', by: 'Oliver Whitfield', text: 'verification attempted for practice.northwind-cert.example — TXT record not found yet' },
  { id: 'DE-416', at: '2026-12-17T17:05', kind: 'attempt', by: 'Oliver Whitfield', text: 'verification attempted for northwind-cert.example — A record points to 203.0.113.18' },
  { id: 'DE-415', at: '2026-12-17T10:20', kind: 'added', by: 'Oliver Whitfield', text: 'added practice.northwind-cert.example (subdomain)' },
  { id: 'DE-414', at: '2026-12-16T15:00', kind: 'added', by: 'Sophie Laurent', text: 'added learn.northwind-cert.example (subdomain)' },
  { id: 'DE-413', at: '2026-12-10T11:30', kind: 'dns', by: 'Oliver Whitfield', text: 'updated the DNS instructions for northwind-cert.example (root domain, redirect to www)' },
  { id: 'DE-412', at: '2026-12-08T10:00', kind: 'failed', by: 'System (simulated)', text: 'nw-exams.example verification failed after 7 days without a TXT record' },
  { id: 'DE-411', at: '2026-11-20T14:00', kind: 'primary', by: 'Oliver Whitfield', text: 'made exams.northwind-cert.example the primary white-label domain' },
  { id: 'DE-410', at: '2026-11-13T08:15', kind: 'ssl', by: 'System (simulated)', text: 'certificate active for exams.northwind-cert.example' },
  { id: 'DE-409', at: '2026-11-12T16:40', kind: 'verified', by: 'System (simulated)', text: 'exams.northwind-cert.example ownership verified' },
  { id: 'DE-408', at: '2026-11-12T09:00', kind: 'added', by: 'Oliver Whitfield', text: 'added exams.northwind-cert.example (subdomain)' },
  { id: 'DE-407', at: '2026-10-02T10:00', kind: 'removed', by: 'Sophie Laurent', text: 'removed portal.northwind-training.example — the domain was not renewed' },
  { id: 'DE-406', at: '2026-09-02T09:30', kind: 'changed', by: 'Sophie Laurent', text: 'white-label portal published on the default address northwind.vcs-portal.example' },
];

/* ---------------- module activity ---------------- */
export type MAct = { id: string; orgId: string; at: string; who: string; kind: PEventKind | 'listing' | 'storefront' | 'domain' | 'whitelabel'; text: string; ref?: string };
export const MACT0: MAct[] = [
  { id: 'MA-330', orgId: 'ORG-2001', at: '2026-12-17T15:00', who: 'VCS Marketplace Review', kind: 'approved', text: 'approved the listing for PRD-NW-011 Final Review Mock', ref: 'PRD-NW-011' },
  { id: 'MA-329', orgId: 'ORG-2001', at: '2026-12-17T11:00', who: 'Elena Petrova', kind: 'price', text: 'updated the discounted price on PRD-NW-006', ref: 'PRD-NW-006' },
  { id: 'MA-328', orgId: 'ORG-2001', at: '2026-12-16T14:00', who: 'VCS Marketplace Review', kind: 'listing', text: 'requested changes to the PRD-NW-009 listing', ref: 'PRD-NW-009' },
  { id: 'MA-327', orgId: 'ORG-2001', at: '2026-12-15T16:00', who: 'Oliver Whitfield', kind: 'submitted', text: 'submitted PRD-NW-004 Identity & Access – Quick Practice for review', ref: 'PRD-NW-004' },
  { id: 'MA-326', orgId: 'ORG-2001', at: '2026-12-14T15:00', who: 'Oliver Whitfield', kind: 'created', text: 'created PRD-NW-006 Weekend Sprint Pack', ref: 'PRD-NW-006' },
  { id: 'MA-325', orgId: 'ORG-2001', at: '2026-12-14T10:00', who: 'Elena Petrova', kind: 'promotion', text: 'created promotion PROMO-202 New Year Kick-off', ref: 'PROMO-202' },
  { id: 'MA-324', orgId: 'ORG-2001', at: '2026-12-02T10:15', who: 'Elena Petrova', kind: 'promotion', text: 'started promotion PROMO-201 Winter Exam Prep on 3 products', ref: 'PROMO-201' },
  { id: 'MA-323', orgId: 'ORG-2001', at: '2026-11-27T11:00', who: 'VCS Marketplace Review', kind: 'listing', text: 'rejected the PRD-NW-010 listing (guaranteed-pass claim)', ref: 'PRD-NW-010' },
  { id: 'MA-322', orgId: 'ORG-2001', at: '2026-11-15T10:20', who: 'Oliver Whitfield', kind: 'published', text: 'published PRD-NW-001 on examination EX-NW-01 v2', ref: 'PRD-NW-001' },
  { id: 'MA-321', orgId: 'ORG-2001', at: '2026-11-14T09:30', who: 'Oliver Whitfield', kind: 'unpublished', text: 'unpublished PRD-NW-005 (exam v1 superseded)', ref: 'PRD-NW-005' },
  { id: 'MA-320', orgId: 'ORG-2001', at: '2026-11-14T09:00', who: 'Oliver Whitfield', kind: 'price', text: 'changed the PRD-NW-001 price from USD 29.00 to USD 34.00', ref: 'PRD-NW-001' },
  { id: 'MA-319', orgId: 'ORG-2001', at: '2026-10-20T09:00', who: 'Oliver Whitfield', kind: 'published', text: 'published PRD-NW-002 Mock & Practice Bundle', ref: 'PRD-NW-002' },
];

/** Illustrative product creation trend (sample). */
export const P_TREND = {
  daily: { labels: ['12 Dec', '13 Dec', '14 Dec', '15 Dec', '16 Dec', '17 Dec', '18 Dec'], created: [1, 0, 1, 0, 0, 0, 0], published: [0, 0, 0, 0, 0, 0, 0] },
  weekly: { labels: ['W45', 'W46', 'W47', 'W48', 'W49', 'W50', 'W51'], created: [0, 1, 1, 0, 3, 2, 0], published: [0, 1, 0, 0, 0, 0, 0] },
  monthly: { labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], created: [0, 0, 2, 1, 1, 6], published: [0, 0, 1, 2, 1, 0] },
};
