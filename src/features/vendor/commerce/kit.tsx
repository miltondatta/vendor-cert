/* VCS · M10 · Marketplace & White-Label kit — context, permissions (Milestone 7 RBAC), examination references (Milestone 9),
   pricing and discount validation, badges, cover art and the marketplace card/detail previews (Milestone 2 layout). */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, cx, focusRing, type Tone } from '@/components/ui';
import { TabStrip } from '@/features/admin/core/kit';
import { NoPermission, PageHead, useOrg } from '@/features/vendor/organization/kit';
import { taxName } from '@/data/domain/vendorIdentity';
import { EmCtx, totals, fmtMin } from '@/features/vendor/examinations/kit';
import { ecur, examType, type Exam, type EVersion } from '@/data/domain/vendorExaminations';
import { AppCtx, DisclaimerNote, SampleBadge, SpecList, Thumb, type Ctx } from '@/features/marketplace/market/components';
import { CERTS, ACADEMIES } from '@/data/domain/marketplace';
import { RULES0, money, resolveRule, ruleSummary, type Cur } from '@/data/domain/platformFinance';
import { COVERS, TODAY, NOW, prodType, promoStatus, type Brand, type DEvent, type Domain, type LStatus, type MAct, type PStatus, type Pricing, type Product, type Promo, type Storefront, type WhiteLabel } from '@/data/domain/vendorCommerce';

/* ---------------- context ---------------- */
export type MkCtxT = {
  products: Product[]; setProducts: (f: (p: Product[]) => Product[]) => void;
  promos: Promo[]; setPromos: (f: (p: Promo[]) => Promo[]) => void;
  sf: Storefront; setSf: (f: (s: Storefront) => Storefront) => void;
  wl: WhiteLabel; setWl: (f: (w: WhiteLabel) => WhiteLabel) => void;
  domains: Domain[]; setDomains: (f: (d: Domain[]) => Domain[]) => void;
  devents: DEvent[]; logD: (e: Omit<DEvent, 'id' | 'at' | 'by'> & { by?: string }) => void;
  mact: MAct[]; logM: (a: Omit<MAct, 'id' | 'at' | 'orgId' | 'who'> & { who?: string }) => void;
};
export const MkCtx = createContext<MkCtxT | null>(null);
export const PROTO_M = 'Prototype — nothing was saved, sent or published.';

export function useMk() {
  const o = useOrg();
  const m = useContext(MkCtx)!;
  const allExams = useContext(EmCtx)?.exams ?? [];
  const empty = o.dataMode === 'empty';
  const products = empty ? [] : m.products.filter((p) => p.orgId === o.org.id);
  const promos = empty ? [] : m.promos.filter((p) => p.orgId === o.org.id);
  const domains = empty ? [] : m.domains.filter((d) => d.orgId === o.org.id && !d.removed);
  const can = {
    view: o.can('mkt.view'), create: o.can('mkt.create'), edit: o.can('mkt.edit'), publish: o.can('mkt.publish'), pricing: o.can('mkt.pricing'),
    /* White-label and custom domains change how the organization appears on the web, so they need “Manage organization settings”. */
    wlView: o.can('mkt.view') || o.can('org.settings'), wlManage: o.can('org.settings'),
  };
  const role = o.myRole?.name ?? 'no role';
  const why = {
    create: can.create ? null : `Your role (${role}) doesn’t include “Create products”.`,
    edit: can.edit ? null : `Your role (${role}) doesn’t include “Edit products”.`,
    publish: can.publish ? null : `Your role (${role}) doesn’t include “Publish products”.`,
    pricing: can.pricing ? null : `Your role (${role}) doesn’t include “Manage pricing”.`,
    wl: can.wlManage ? null : `Your role (${role}) doesn’t include “Manage organization settings”, which white-label and domain changes need.`,
  };
  const productById = (id?: string) => m.products.find((p) => p.id === id);
  const update = (id: string, f: (p: Product) => Product) => m.setProducts((xs) => xs.map((p) => (p.id === id ? { ...f(p), updated: TODAY } : p)));
  const myName = `${o.account.first} ${o.account.last}`;
  const examById = (id: string) => allExams.find((e) => e.id === id);
  const sfOrg = o.org.id === m.sf.orgId;
  return { ...o, ...m, products, promos, domains, can, why, productById, update, myName, allExams, examById, sfOrg, allProducts: m.products };
}

/** Full-page permission gate for the module. */
export function MGate({ need, what, children }: { need: keyof ReturnType<typeof useMk>['can']; what: string; children: ReactNode }) {
  const { can } = useMk();
  const perm = { view: 'mkt.view', create: 'mkt.create', edit: 'mkt.edit', publish: 'mkt.publish', pricing: 'mkt.pricing', wlView: 'mkt.view', wlManage: 'org.settings' }[need];
  if (!can[need]) return <><PageHead title={need.startsWith('wl') ? 'White-Label' : 'Marketplace'} /><NoPermission perm={perm} what={what} /></>;
  return <>{children}</>;
}

/* ---------------- examination references (Milestone 9) ---------------- */
export type ExamState = 'ok' | 'scheduled' | 'outdated' | 'not-published' | 'withdrawn' | 'missing';
export type ExamInfo = { ref: { examId: string; v: number }; exam?: Exam; ver?: EVersion; live?: EVersion; state: ExamState; name: string; questions: number; duration: number; lang: string; difficulty: string; typeLabel: string; note: string };
export function examInfo(allExams: Exam[], ref: { examId: string; v: number }): ExamInfo {
  const exam = allExams.find((e) => e.id === ref.examId);
  const ver = exam?.versions.find((v) => v.v === ref.v);
  const live = exam ? [...exam.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Scheduled') : undefined;
  const c = ver?.cfg ?? (exam ? ecur(exam).cfg : undefined);
  const t = c ? totals(c) : { questions: 0, duration: 0 };
  const state: ExamState = !exam || !ver ? 'missing' : exam.status === 'Archived' || ver.status === 'Archived' ? 'withdrawn' : ver.status === 'Superseded' ? 'outdated' : ver.status === 'Scheduled' ? 'scheduled' : ver.status === 'Published' ? 'ok' : 'not-published';
  const note = { ok: 'Published', scheduled: `Published · available from ${c?.availability.start ? c.availability.start.slice(0, 10) : 'its start date'}`, outdated: `Superseded by v${live?.v ?? '?'}`, 'not-published': `Version ${ref.v} is ${ver?.status.toLowerCase() ?? 'not published'} — not published`, withdrawn: 'Examination archived', missing: 'Examination not found' }[state];
  return { ref, exam, ver, live, state, name: c?.basic.name ?? ref.examId, questions: t.questions, duration: t.duration, lang: c?.basic.lang ?? '—', difficulty: c?.basic.difficulty ?? '—', typeLabel: c ? examType(c.basic.type).label : '—', note };
}
export const EXAM_STATE_TONE: Record<ExamState, Tone> = { ok: 'success', scheduled: 'info', outdated: 'warning', 'not-published': 'error', withdrawn: 'error', missing: 'error' };
export const ExamStateBadge = ({ s, note }: { s: ExamState; note: string }) => <Badge tone={EXAM_STATE_TONE[s]} dot className="max-w-full whitespace-normal!">{note}</Badge>;
/** Examinations that can back a new product: a live (published or scheduled) version in this organization. */
export const eligibleExams = (allExams: Exam[], orgId: string) => allExams.filter((e) => e.orgId === orgId && e.status !== 'Archived' && e.versions.some((v) => v.status === 'Published' || v.status === 'Scheduled'));
export const liveOf = (e: Exam) => [...e.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Scheduled')!;

/* ---------------- status ---------------- */
export const pstatus = (p: Product): PStatus => (p.archived ? 'Archived' : ({ 'Not started': 'Draft', Draft: 'Draft', 'Changes Requested': 'Draft', Rejected: 'Draft', Submitted: 'Pending Review', 'Under Review': 'Pending Review', Approved: 'Approved', Published: 'Published', Unpublished: 'Unpublished' } as Record<LStatus, PStatus>)[p.listing.status]);
const P_TONE: Record<PStatus, Tone> = { Draft: 'neutral', 'Pending Review': 'info', Approved: 'success', Published: 'brand', Unpublished: 'warning', Archived: 'neutral' };
export const PBadge = ({ s }: { s: PStatus }) => (s === 'Published' ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-brand-dark px-2 py-0.5 text-[12px] font-medium text-white"><Icon name="badge-check" size={12} />Published</span>
  : s === 'Archived' ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-3 ring-1 ring-inset ring-line"><Icon name="inbox" size={12} />Archived</span>
  : <Badge tone={P_TONE[s]} dot>{s}</Badge>);
const L_TONE: Record<LStatus, Tone> = { 'Not started': 'neutral', Draft: 'neutral', Submitted: 'info', 'Under Review': 'info', 'Changes Requested': 'warning', Rejected: 'error', Approved: 'success', Published: 'brand', Unpublished: 'warning' };
export const LBadge = ({ s }: { s: LStatus }) => <Badge tone={L_TONE[s]} dot>{s === 'Published' ? 'Listed' : s}</Badge>;
const PR_TONE = { Draft: 'neutral', Scheduled: 'info', Active: 'success', Paused: 'warning', Expired: 'neutral' } as const;
export const PromoBadge = ({ p }: { p: Promo }) => { const s = promoStatus(p); return <Badge tone={PR_TONE[s]} dot>{s}</Badge>; };
export const D_TONE: Record<Domain['status'], Tone> = { 'Not Configured': 'neutral', 'Pending Verification': 'info', 'DNS Misconfigured': 'error', Verified: 'success', 'SSL Pending': 'warning', Active: 'brand', Failed: 'error' };
export const DBadge = ({ s }: { s: Domain['status'] }) => (s === 'Active' ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-brand-dark px-2 py-0.5 text-[12px] font-medium text-white"><Icon name="lock" size={12} />Active</span> : <Badge tone={D_TONE[s]} dot>{s}</Badge>);
export const TypeTag = ({ t }: { t: Product['type'] }) => { const x = prodType(t); return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-2"><Icon name={x.icon} size={14} className="text-ink-3" />{x.label}</span>; };

/* ---------------- money & pricing ---------------- */
export const fmtM = (v: number, cur: Cur | string) => (v === 0 ? 'Free' : money(v, cur));
export const saleActive = (pr: Pricing, today = TODAY) => pr.sale != null && pr.sale < pr.base && (!pr.saleFrom || pr.saleFrom <= today) && (!pr.saleTo || pr.saleTo >= today);
/** Automatic discounts (no code) that apply today to this product. Promotion codes are entered by candidates at checkout, so they don’t change the listed price. */
export const autoDiscount = (p: Product, promos: Promo[], today = TODAY) => promos.filter((x) => x.kind === 'discount' && promoStatus(x, today) === 'Active' && x.products.includes(p.id) && (x.type === 'percent' || x.currency === p.pricing.currency))[0];
export function discounted(price: number, type: 'percent' | 'fixed', value: number, max: number | null = null) {
  let off = type === 'percent' ? (price * value) / 100 : value;
  if (max != null && max > 0) off = Math.min(off, max);
  const final = Math.round((price - off) * 100) / 100;
  return { off: Math.round(off * 100) / 100, final };
}
/** The price a candidate would see in the marketplace today (before any code they enter at checkout). */
export function listPrice(p: Product, promos: Promo[] = []) {
  const pr = p.pricing; if (pr.free) return { now: 0, was: null as number | null, reason: '' };
  const sale = saleActive(pr) ? pr.sale! : null;
  const d = autoDiscount(p, promos);
  const fromD = d ? discounted(pr.base, d.type, d.value, d.maxDiscount).final : null;
  const now = Math.min(...[pr.base, sale ?? Infinity, fromD ?? Infinity]);
  return { now, was: now < pr.base ? pr.base : null, reason: sale != null && now === sale ? 'Discounted price' : d ? d.name : '' };
}
export function pricingErrors(pr: Pricing): string[] {
  const m: string[] = [];
  if (!pr.free && !(pr.base > 0)) m.push('Enter a base price above zero, or make the product free.');
  if (!pr.free && pr.base > 5000) m.push('Base price looks too high for a practice product (over 5,000).');
  if (!pr.free && pr.sale != null) {
    if (pr.sale < 0) m.push('The discounted price can’t be negative.');
    else if (pr.sale >= pr.base) m.push(`The discounted price (${money(pr.sale, pr.currency)}) must be lower than the base price (${money(pr.base, pr.currency)}).`);
    if (pr.saleFrom && pr.saleTo && pr.saleTo < pr.saleFrom) m.push('The discount end date is before its start date.');
  }
  if (pr.validFrom && pr.validTo && pr.validTo < pr.validFrom) m.push('The price validity end date is before its start date.');
  return m;
}
export function promoErrors(x: Promo, products: Product[]): string[] {
  const m: string[] = [];
  if (!x.name.trim()) m.push('Give the promotion a name.');
  if (x.kind === 'promotion' && x.code && !/^[A-Z0-9-]{4,16}$/.test(x.code)) m.push('Promotion codes use 4–16 capital letters, digits or hyphens.');
  if (!(x.value > 0)) m.push('Enter a discount value above zero.');
  if (x.type === 'percent' && x.value >= 100) m.push('A percentage discount must be below 100% — it can’t make the price zero or negative.');
  if (!x.products.length) m.push('Choose at least one product.');
  if (!x.start || !x.end) m.push('Set a start and end date.');
  else if (x.end < x.start) m.push('The end date is before the start date.');
  const ps = products.filter((p) => x.products.includes(p.id));
  if (x.type === 'fixed') {
    const other = ps.filter((p) => p.pricing.currency !== x.currency); if (other.length) m.push(`A fixed ${x.currency} discount can’t apply to ${other.map((p) => p.id).join(', ')} (priced in another currency).`);
    const neg = ps.filter((p) => p.pricing.currency === x.currency && !p.pricing.free && discounted(p.pricing.base, 'fixed', x.value).final <= 0); if (neg.length) m.push(`The discount would make ${neg.map((p) => p.id).join(', ')} free or negative. Lower the amount.`);
  }
  const free = ps.filter((p) => p.pricing.free); if (free.length) m.push(`${free.map((p) => p.id).join(', ')} is free — discounts don’t apply.`);
  if (x.usageLimit != null && x.usageLimit < 1) m.push('Usage limit must be at least 1, or unlimited.');
  if (x.perCustomer < 1) m.push('Allow at least one use per customer.');
  return m;
}
/** Commission is set by VCS (Milestone 6 rules) — shown for reference, never calculated or redefined here. */
export function commissionRef(orgId: string, industry: string, t: Product['type']) {
  const ind = industry === 'eng' ? 'Engineering' : industry === 'health' ? 'Healthcare' : 'Information Technology';
  const r = resolveRule(RULES0, orgId, ind, t === 'single' ? 'Mock examination' : 'Practice bundle', TODAY)?.rule;
  return r ? `${r.id} ${r.name} · ${ruleSummary(r)}` : 'Platform default rule';
}

/* ---------------- product checks (submission & publication) ---------------- */
export type PCheck = { id: string; label: string; level: 'error' | 'warning' | 'ok'; msg: string; fix?: string };
export function productChecks(p: Product, allExams: Exam[]): PCheck[] {
  const ex = p.exams.map((r) => examInfo(allExams, r));
  const c = (id: string, label: string, bad: string | null, warn: string | null, fix?: string, okMsg = 'Complete'): PCheck => ({ id, label, level: bad ? 'error' : warn ? 'warning' : 'ok', msg: bad ?? warn ?? okMsg, fix });
  const L = p.listing; const pe = pricingErrors(p.pricing);
  const badEx = ex.filter((x) => x.state === 'not-published' || x.state === 'withdrawn' || x.state === 'missing');
  const typeErr = p.type === 'bundle' ? (p.exams.length < 2 ? 'A bundle needs at least two examinations.' : p.exams.length > 5 ? 'A bundle can include up to five examinations.' : null) : p.exams.length !== 1 ? `${prodType(p.type).label} needs exactly one examination.` : null;
  const flagged = L.images.filter((i) => COVERS[i]?.flagged);
  return [
    c('basic', 'Product information', !p.name.trim() || !p.short.trim() ? 'Name and short description are required.' : null, p.desc.length < 80 ? 'The full description is short (under 80 characters).' : null, 'basic'),
    c('exam', 'Examination', typeErr ?? (badEx.length ? `${badEx.map((x) => `${x.ref.examId} v${x.ref.v}: ${x.note}`).join('; ')}. Only published examination versions can be sold.` : null),
      ex.some((x) => x.state === 'outdated') ? `${ex.filter((x) => x.state === 'outdated').map((x) => `${x.ref.examId} v${x.ref.v} has been superseded by v${x.live?.v}`).join('; ')}. Existing buyers keep their version; decide whether to move the product to the new version.` : ex.some((x) => x.state === 'scheduled') ? 'An examination is scheduled — candidates can buy now but start on its availability date.' : null, 'exam', ex.map((x) => `${x.ref.examId} v${x.ref.v}`).join(', ')),
    c('price', 'Pricing', pe.length ? pe.join(' ') : null, p.pricing.free ? 'Free product — no payment is taken.' : null, 'pricing', p.pricing.free ? 'Free' : money(p.pricing.base, p.pricing.currency)),
    c('listing', 'Listing content', !L.title.trim() || !L.short.trim() || !L.category ? 'Listing title, short description and category are required.' : null, L.keywords.length < 2 ? 'Add at least two search keywords.' : L.highlights.length < 2 ? 'Add at least two highlights.' : null, 'listing'),
    c('images', 'Images', !L.images.length ? 'Add at least one product image.' : flagged.length ? COVERS[flagged[0]].flagged! : null, null, 'listing'),
    c('faq', 'Support & refund information', null, !L.faq.some((f) => /refund/i.test(f.q + f.a)) ? 'No FAQ answer mentions refunds — reviewers usually ask for it.' : null, 'listing'),
    c('claims', 'Claims', /guarantee|real exam|official|actual exam questions/i.test(`${L.title} ${L.short} ${L.detail} ${p.name} ${p.short}`) ? 'Remove guaranteed-pass or official-content claims. Products are independent practice material.' : null, null, 'listing'),
  ];
}
export const blockers = (cs: PCheck[]) => cs.filter((x) => x.level === 'error');
export const warns = (cs: PCheck[]) => cs.filter((x) => x.level === 'warning');

/* ---------------- colour & contrast ---------------- */
const lum = (hex: string) => { const n = hex.replace('#', ''); const v = [0, 2, 4].map((i) => parseInt(n.length === 3 ? n[i / 2] + n[i / 2] : n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
export const validHex = (h: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h);
export const contrast = (a: string, b: string) => { if (!validHex(a) || !validHex(b)) return 1; const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
export function brandWarnings(b: Brand): { level: 'error' | 'warning'; msg: string }[] {
  const w: { level: 'error' | 'warning'; msg: string }[] = [];
  (['primary', 'secondary', 'accent', 'background'] as const).forEach((k) => { if (!validHex(b[k])) w.push({ level: 'error', msg: `${k[0].toUpperCase()}${k.slice(1)} colour isn’t a valid hex value.` }); });
  if (w.length) return w;
  const btn = contrast(b.primary, '#FFFFFF'); if (btn < 4.5) w.push({ level: btn < 3 ? 'error' : 'warning', msg: `White button text on the primary colour has a contrast of ${btn}:1 — WCAG AA needs 4.5:1.` });
  const head = contrast(b.secondary, b.background); if (head < 4.5) w.push({ level: 'warning', msg: `Headings in the secondary colour on the background have a contrast of ${head}:1 (needs 4.5:1).` });
  const acc = contrast(b.accent, b.background); if (acc < 3) w.push({ level: 'warning', msg: `The accent colour is hard to see on the background (${acc}:1). Use it only for decoration, not text or focus rings.` });
  if (contrast('#0F172A', b.background) < 7) w.push({ level: 'warning', msg: 'The background is dark enough to reduce body-text contrast.' });
  return w;
}
export const btnRadius = (b: Brand) => (b.button === 'pill' ? '9999px' : b.button === 'square' ? '4px' : '10px');
export const cardStyle = (b: Brand) => (b.card === 'flat' ? 'border border-transparent bg-white/70' : b.card === 'outlined' ? 'border border-line bg-white' : 'border border-line bg-white shadow-card');

/* ---------------- cover art ---------------- */
export function Cover({ id, className, label, compact }: { id: string; className?: string; label?: string; compact?: boolean }) {
  const c = COVERS[id] ?? COVERS['cover-shield'];
  return (
    <div className={cx('relative flex items-center justify-center overflow-hidden rounded-control bg-gradient-to-br text-white', c.cls, className)} role="img" aria-label={label ?? c.label}>
      <Icon name={c.icon} size={compact ? 18 : 34} className="opacity-90" />
      {!compact && <span aria-hidden className="absolute -bottom-6 -end-6 h-20 w-20 rounded-full bg-white/10" />}
      {c.flagged && !compact && <span className="absolute start-2 top-2 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-error-700">Third-party logo</span>}
    </div>
  );
}

/* ---------------- marketplace previews (Milestone 2 card & product page layout) ---------------- */
export function useMarketCtx(onClick?: () => void) {
  const { toast } = useOrg();
  return useMemo(() => ({ toast, cart: [], add: () => undefined, go: () => (onClick ? onClick() : toast({ tone: 'info', title: 'Preview only', body: 'Links and purchase buttons are inactive in the preview.' })), lang: 'en', dir: 'ltr' }) as unknown as Ctx, [toast]);
}
const academyFor = (orgId: string, name: string) => ACADEMIES.find((v) => (orgId === 'ORG-2001' ? v.id === 'v-northwind' : orgId === 'ORG-2003' ? v.id === 'v-atlas' : v.id === 'v-meridian')) ?? { id: 'v-x', name, initials: name.slice(0, 2), tagline: '', about: '', industries: [], languages: [], verified: false, since: '2026' } as never;
export function marketView(p: Product, allExams: Exam[], promos: Promo[] = []) {
  const ex = p.exams.map((r) => examInfo(allExams, r));
  const cert = CERTS.find((c) => c.id === p.certId);
  const price = listPrice(p, promos);
  return {
    title: p.listing.title || p.name, short: p.listing.short || p.short, cert, ex, price,
    questions: ex.reduce((a, x) => a + x.questions, 0), duration: ex.reduce((a, x) => a + x.duration, 0), langs: [p.lang],
    typeLabel: p.type === 'single' ? 'Mock examination' : p.type === 'bundle' ? 'Practice bundle' : 'Practice package', difficulty: p.difficulty,
  };
}
/** The Milestone 2 product card, rebuilt with currency support (the Milestone 2 card shows USD only). */
export function MarketCard({ p, academyName, layout = 'grid' }: { p: Product; academyName: string; layout?: 'grid' | 'row' }) {
  const { allExams, promos } = useMk();
  const v = marketView(p, allExams, promos);
  const meta = (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
      <li className="flex items-center gap-1"><Icon name="list" size={13} className="text-ink-3" /><span className="tabular">{v.questions}</span> questions</li>
      <li className="flex items-center gap-1"><Icon name="clock" size={13} className="text-ink-3" />{v.duration ? fmtMin(v.duration) : 'Untimed'}</li>
      <li className="flex items-center gap-1"><Icon name="globe" size={13} className="text-ink-3" />{v.langs.join(', ')}</li>
    </ul>
  );
  const priceEl = <div className="text-end"><p className="text-h2 font-semibold tabular text-ink">{fmtM(v.price.now, p.pricing.currency)}</p>{v.price.was != null && <p className="text-[12px] text-ink-3 line-through tabular">{money(v.price.was, p.pricing.currency)}</p>}</div>;
  const cta = <div className="flex items-center gap-2"><Button variant="outline" size="sm" tabIndex={-1}>View details</Button><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white" aria-hidden><Icon name="cart" size={15} /></span></div>;
  if (layout === 'row') return (
    <article className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:p-5">
      <Cover id={p.listing.images[0] ?? p.image} className="h-16 w-16 shrink-0" compact />
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-1.5"><Badge tone="brand">{v.typeLabel}</Badge><Badge tone="neutral">{v.difficulty}</Badge></div>
        <p className="mt-1.5 text-[16px] font-semibold leading-snug text-ink">{v.title}</p><p className="mt-0.5 text-[13px] text-ink-3">Prepares for {v.cert?.name ?? '—'} · by {academyName}</p><div className="mt-2">{meta}</div></div>
      <div className="flex items-center justify-between gap-4 border-t border-line pt-3 sm:flex-col sm:items-end sm:border-0 sm:pt-0">{priceEl}{cta}</div>
    </article>
  );
  return (
    <article className="flex h-full min-w-0 flex-col rounded-card border border-line bg-surface shadow-card">
      <Cover id={p.listing.images[0] ?? p.image} className="mx-5 mt-5 h-24" />
      <div className="flex items-start justify-between gap-3 px-5 pt-3"><Thumb icon="shield" size="sm" /><div className="flex flex-wrap justify-end gap-1.5"><Badge tone="brand">{v.typeLabel}</Badge>{v.price.was != null && <Badge tone="warning">Sale</Badge>}</div></div>
      <div className="flex flex-1 flex-col p-5 pt-3">
        <p className="text-[15px] font-semibold leading-snug text-ink">{v.title}</p>
        <p className="mt-1 text-[12px] text-ink-3">{v.cert?.name ?? 'Independent practice'} · {academyName}</p>
        <div className="mt-3">{meta}</div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 mt-4">{priceEl}{cta}</div>
      </div>
    </article>
  );
}
/** The Milestone 2 product detail layout (hero, specs, what’s included, purchase panel) with this product’s listing. */
export function MarketDetail({ p, academyName }: { p: Product; academyName: string }) {
  const { allExams, promos, org } = useMk();
  const v = marketView(p, allExams, promos); const L = p.listing;
  const market = useMarketCtx();
  return (
    <AppCtx.Provider value={market}>
      <div className="space-y-5 rounded-card bg-app p-3 sm:p-5">
        <nav aria-label="Breadcrumb (preview)" className="text-[12px] text-ink-3">Marketplace › {taxName(p.industry)} › {taxName(L.category || p.category)}</nav>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row">
              <Cover id={L.images[0] ?? p.image} className="h-28 w-full shrink-0 sm:w-40" />
              <div className="min-w-0">
                <div className="flex flex-wrap gap-1.5"><Badge tone="brand">{v.typeLabel}</Badge><Badge tone="neutral">{v.difficulty}</Badge>{L.lang && <Badge tone="neutral">{L.lang}</Badge>}</div>
                <h3 className="mt-2 text-h2 font-semibold leading-tight text-ink">{v.title}</h3>
                <p className="mt-1 text-[13px] text-ink-3">Prepares for {v.cert ? `${v.cert.name} (${v.cert.code})` : 'an independent certification area'} · by <b className="font-medium text-ink-2">{academyName}</b>{org.vstatus === 'Approved' && <Icon name="badge-check" size={13} className="ms-1 inline text-brand" />}</p>
                <p className="mt-2 text-[14px] leading-6 text-ink-2">{v.short}</p>
              </div>
            </div>
            <SpecList items={[
              { icon: 'list', label: 'Questions', value: `${v.questions}` }, { icon: 'clock', label: 'Duration', value: v.duration ? fmtMin(v.duration) : 'Untimed' },
              { icon: 'globe', label: 'Language', value: L.lang || p.lang }, { icon: 'target', label: 'Difficulty', value: v.difficulty },
              { icon: 'layers', label: p.type === 'bundle' ? 'Examinations included' : 'Examination', value: v.ex.map((x) => `${x.name} (v${x.ref.v})`).join(' · ') },
              { icon: 'grad-cap', label: 'Examination type', value: [...new Set(v.ex.map((x) => x.typeLabel))].join(', ') },
            ]} />
            <section><h4 className="text-[15px] font-semibold">About this product</h4><p className="mt-1 whitespace-pre-line text-[14px] leading-6 text-ink-2">{L.detail}</p></section>
            {L.highlights.length > 0 && <section><h4 className="text-[15px] font-semibold">Highlights</h4><ul className="mt-2 grid gap-2 sm:grid-cols-2">{L.highlights.map((h) => <li key={h} className="flex gap-2 text-[14px] text-ink-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-success" />{h}</li>)}</ul></section>}
            {L.outcomes.length > 0 && <section><h4 className="text-[15px] font-semibold">What you’ll practise</h4><ul className="mt-2 space-y-1">{L.outcomes.map((h) => <li key={h} className="flex gap-2 text-[14px] text-ink-2"><Icon name="target" size={15} className="mt-0.5 shrink-0 text-brand-dark" />{h}</li>)}</ul></section>}
            {L.audience && <section><h4 className="text-[15px] font-semibold">Who it’s for</h4><p className="mt-1 text-[14px] text-ink-2">{L.audience}</p></section>}
            {L.faq.length > 0 && <section><h4 className="text-[15px] font-semibold">Frequently asked questions</h4><dl className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">{L.faq.map((f) => <div key={f.q} className="px-4 py-3"><dt className="text-[14px] font-medium">{f.q}</dt><dd className="mt-0.5 text-[13px] text-ink-2">{f.a}</dd></div>)}</dl></section>}
            <DisclaimerNote compact />
          </div>
          <aside aria-label="Purchase (preview)" className="h-fit rounded-card border border-line bg-surface shadow-pop">
            <div className="p-5">
              <p className="text-[12px] font-medium uppercase tracking-wider text-ink-3">{v.typeLabel}</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-2"><p className="text-display font-semibold tabular text-ink">{fmtM(v.price.now, p.pricing.currency)}</p>{v.price.was != null && <span className="text-[14px] text-ink-3 line-through tabular">{money(v.price.was, p.pricing.currency)}</span>}</div>
              <p className="mt-1 text-[12px] text-ink-3">{p.pricing.free ? 'Free with a VCS account.' : p.pricing.tax === 'inclusive' ? 'Price includes applicable taxes.' : 'Taxes, if applicable, are calculated at checkout.'}</p>
              <ul className="mt-4 space-y-2 text-[13px] text-ink-2">{L.features.slice(0, 5).map((i) => <li key={i} className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-success" />{i}</li>)}</ul>
              <div className="mt-4 flex flex-col gap-2"><Button size="lg" leftIcon="cart" tabIndex={-1} onClick={() => market.go({ name: 'cart' })}>{p.pricing.free ? 'Add free product' : 'Add to cart'}</Button></div>
            </div>
            <div className="flex items-center gap-2 rounded-b-card border-t border-line bg-surface-2 px-5 py-3 text-[12px] text-ink-3"><Icon name="lock" size={14} className="text-success" />Checkout is handled by VCS. Purchasing is disabled in this preview.</div>
          </aside>
        </div>
      </div>
    </AppCtx.Provider>
  );
}

/* ---------------- tabs & small pieces ---------------- */
export const MK_TABS = [{ value: 'home', label: 'Dashboard', icon: 'dashboard' as IconName }, { value: 'list', label: 'All products', icon: 'list' as IconName }, { value: 'pricing', label: 'Pricing & discounts', icon: 'tags' as IconName }, { value: 'promotions', label: 'Promotions', icon: 'ticket' as IconName }, { value: 'listings', label: 'Listings', icon: 'store' as IconName }];
export function MkTabs({ value, counts = {} }: { value: string; counts?: Record<string, number> }) {
  const { go } = useOrg();
  return <div className="mb-5"><TabStrip label="Marketplace" tabs={MK_TABS.map((t) => ({ ...t, count: counts[t.value] }))} value={value} onChange={(v) => go({ page: 'mk', view: v })} /></div>;
}
export const WL_TABS = [{ value: 'wl-home', label: 'Overview', icon: 'dashboard' as IconName }, { value: 'sf-builder', label: 'Storefront', icon: 'layout' as IconName }, { value: 'sf-brand', label: 'Branding', icon: 'palette' as IconName }, { value: 'domains', label: 'Domains', icon: 'globe' as IconName }, { value: 'wl-setup', label: 'Portal settings', icon: 'settings' as IconName }];
export function WlTabs({ value }: { value: string }) {
  const { go } = useOrg();
  return <div className="mb-5"><TabStrip label="White-label" tabs={WL_TABS} value={value} onChange={(v) => go({ page: 'wl', view: v })} /></div>;
}
export function CheckList({ items, onFix }: { items: PCheck[]; onFix?: (fix: string) => void }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((c) => (
        <li key={c.id} className="flex items-start gap-3 py-3">
          <Icon name={c.level === 'ok' ? 'check-circle' : c.level === 'error' ? 'x-circle' : 'alert'} size={18} className={cx('mt-0.5 shrink-0', c.level === 'ok' ? 'text-success' : c.level === 'error' ? 'text-error' : 'text-warning')} />
          <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{c.label}{c.level === 'error' && <span className="ms-2 text-[12px] font-semibold text-error-700">Blocking</span>}{c.level === 'warning' && <span className="ms-2 text-[12px] font-semibold text-warning-700">Warning</span>}</p><p className="text-[13px] text-ink-2">{c.msg}</p></div>
          {c.level !== 'ok' && c.fix && onFix && <Button size="sm" variant="ghost" onClick={() => onFix(c.fix!)}>Fix</Button>}
        </li>))}
    </ul>
  );
}
export const SimNote = ({ children }: { children: ReactNode }) => <p className="flex items-start gap-2 rounded-control border border-dashed border-warning/50 bg-warning-50 px-3 py-2 text-[12px] text-warning-700"><Icon name="info" size={14} className="mt-0.5 shrink-0" />{children}</p>;
export const Demo = () => <SampleBadge />;
export const nowStamp = () => NOW;
export function ViewportSwitch({ value, onChange }: { value: 'desktop' | 'tablet' | 'mobile'; onChange: (v: 'desktop' | 'tablet' | 'mobile') => void }) {
  const opts: { v: 'desktop' | 'tablet' | 'mobile'; label: string; icon: IconName }[] = [{ v: 'desktop', label: 'Desktop', icon: 'layout' }, { v: 'tablet', label: 'Tablet', icon: 'grid' }, { v: 'mobile', label: 'Mobile', icon: 'menu' }];
  return (
    <div role="radiogroup" aria-label="Preview size" className="inline-flex rounded-control border border-line bg-surface p-0.5">
      {opts.map((o) => <button key={o.v} role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)} className={cx('inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium cursor-pointer', focusRing, value === o.v ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}><Icon name={o.icon} size={14} />{o.label}</button>)}
    </div>
  );
}
export const frameWidth = (v: 'desktop' | 'tablet' | 'mobile') => (v === 'mobile' ? 'max-w-[390px]' : v === 'tablet' ? 'max-w-[768px]' : 'max-w-full');
export const WlOff = () => {
  const { go } = useOrg();
  return <Alert tone="info" title="White-label isn’t enabled for this organization" action={<Button size="sm" variant="outline" onClick={() => go({ page: 'wl', view: 'wl-home' })}>What’s the difference?</Button>}>VCS enables the white-label portal as an add-on to an Academy subscription. Your standard marketplace storefront is unaffected. Ask VCS partner support to enable it — this prototype doesn’t request it.</Alert>;
};
export { academyFor };
