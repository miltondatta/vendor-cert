/* VCS · M10 · Pricing & discounts overview, product pricing (8), pricing history (9), discount configuration (10),
   promotion management (11), create promotion wizard (12) and promotion performance preview (13). */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, RadioGroup, SearchField, Select, Stepper, TextInput, Toggle, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { ChartCard, HBarList, SERIES } from '@/features/admin/core/charts';
import { KpiTile, SortTh, cmp, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, SampleTag, fmtD, useLoading } from '@/features/vendor/organization/kit';
import { FSel } from '@/features/vendor/examinations/home';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { PLANS0, money, type Cur } from '@/data/domain/platformFinance';
import { CURRENCIES, ELIGIBILITY, TODAY, promoStatus, type Eligib, type PriceChange, type Pricing, type Product, type Promo, type PromoStatus } from '@/data/domain/vendorCommerce';
import { Cover, MkTabs, PBadge, PROTO_M, PromoBadge, SimNote, commissionRef, discounted, fmtM, listPrice, pricingErrors, promoErrors, pstatus, useMk } from '@/features/vendor/commerce/kit';
import { ProductFrame } from '@/features/vendor/commerce/products';

const NumField = ({ id, value, onChange, step = 0.01, min = 0, invalid, prefix }: { id: string; value: number | null; onChange: (v: number | null) => void; step?: number; min?: number; invalid?: boolean; prefix?: string }) => (
  <TextInput id={id} type="number" inputMode="decimal" step={step} min={min} invalid={invalid} value={value == null ? '' : String(value)} leftIcon={undefined}
    rightSlot={prefix ? <span className="pe-1 text-[12px] text-ink-3">{prefix}</span> : undefined} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
);
const pid = () => `PH-${Date.now() % 100000}`;

/* ======================= Pricing & discounts (module page) ======================= */
export function PricingHome() {
  const { products, promos, go, why } = useMk();
  const loading = useLoading('mk-pricing');
  const [q, setQ] = useState('');
  const rows = products.filter((p) => !p.archived && (!q || `${p.id} ${p.name}`.toLowerCase().includes(q.toLowerCase())));
  const discounts = promos.filter((x) => x.kind === 'discount');
  const invalid = rows.filter((p) => pricingErrors(p.pricing).length);
  return (
    <div>
      <PageHead title="Pricing & Discounts" description="Set what candidates pay for each product. Product prices are separate from your VCS subscription, and platform commission is set by VCS." actions={<><Button variant="outline" leftIcon="clock" onClick={() => go({ page: 'mk', view: 'price-history' })}>Pricing history</Button><GuardBtn reason={why.pricing} leftIcon="percent" onClick={() => go({ page: 'mk', view: 'discount' })}>Configure discount</GuardBtn></>} />
      <MkTabs value="pricing" />
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="rounded-card border border-brand-200 bg-brand-50 p-4 lg:col-span-2"><p className="flex items-center gap-2 text-[14px] font-semibold text-brand-dark"><Icon name="info" size={16} />Product price vs subscription fee</p>
          <ul className="mt-2 space-y-1 text-[13px] text-ink-2"><li><b>Product price</b> — what a candidate pays for one product, in its currency. Set here.</li><li><b>Subscription fee</b> — what your organization pays VCS for its plan (sample: {PLANS0[1].name}, {money(PLANS0[1].price, 'USD')}/month). Billed separately and never added to product prices.</li><li><b>Platform commission</b> — set by VCS commission rules (Finance, Milestone 6). Not configured or calculated here.</li></ul></div>
        <div className="grid grid-cols-2 gap-3"><KpiTile label="Invalid pricing" value={invalid.length} icon="alert" tone={invalid.length ? 'error' : 'success'} loading={loading} /><KpiTile label="Automatic discounts" value={discounts.filter((x) => promoStatus(x) === 'Active').length} icon="percent" tone="info" hint={`${discounts.length} configured`} loading={loading} /></div>
      </div>
      <div className="mb-3 flex flex-wrap gap-2"><SearchField value={q} onChange={setQ} placeholder="Search products" className="w-full sm:w-72" /></div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={6} cols={6} /> : !rows.length ? <EmptyState icon="tags" title="No products to price" /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-[14px]">
            <thead><tr className="border-b border-line bg-surface-2 text-start text-[12px] text-ink-3">{['Product', 'Base price', 'Shown today', 'Discount', 'Visibility', 'Status', ''].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>{rows.map((p) => { const lp = listPrice(p, promos); const err = pricingErrors(p.pricing); return (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2.5"><div className="flex items-center gap-3"><Cover id={p.image} className="h-9 w-9 shrink-0" compact /><div className="min-w-0"><p className="max-w-[300px] truncate font-medium">{p.name}</p><p className="font-mono text-[11px] text-ink-3">{p.id}</p></div></div></td>
                <td className="px-3 py-2.5 tabular">{p.pricing.free ? 'Free' : money(p.pricing.base, p.pricing.currency)}</td>
                <td className="px-3 py-2.5 tabular">{err.length ? <Badge tone="error" dot>Invalid pricing</Badge> : fmtM(lp.now, p.pricing.currency)}</td>
                <td className="px-3 py-2.5 text-ink-2">{lp.reason || '—'}</td>
                <td className="px-3 py-2.5 text-ink-2">{{ public: 'Public', unlisted: 'Unlisted', 'signed-in': 'Signed-in only' }[p.pricing.visibility]}</td>
                <td className="px-3 py-2.5"><PBadge s={pstatus(p)} /></td>
                <td className="px-3 py-2.5 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => go({ page: 'mk', view: 'price-history', id: p.id })}>History</Button><Button size="sm" variant="outline" onClick={() => go({ page: 'mk', view: 'edit', id: p.id, filter: { step: 'pricing' } })}>{why.pricing ? 'View' : 'Edit'} pricing</Button></div></td>
              </tr>); })}</tbody></table></div>)}
      </div>
      {discounts.length > 0 && <Panel title="Automatic discounts" className="mt-4" pad={false} actions={<GuardBtn reason={why.pricing} size="sm" variant="outline" leftIcon="plus" onClick={() => go({ page: 'mk', view: 'discount' })}>New discount</GuardBtn>}>
        <ul className="divide-y divide-line">{discounts.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><div><p className="font-medium">{x.name}</p><p className="text-[13px] text-ink-3">{x.type === 'percent' ? `${x.value}%` : money(x.value, x.currency)} off · {x.products.join(', ')} · {fmtD(x.start)} – {fmtD(x.end)}</p></div><div className="flex items-center gap-2"><PromoBadge p={x} /><Button size="sm" variant="ghost" onClick={() => go({ page: 'mk', view: 'discount', id: x.id })}>Open</Button></div></li>)}</ul>
      </Panel>}
    </div>
  );
}

/* ======================= 8 · Product pricing ======================= */
export function PricingStep({ p }: { p: Product }) {
  const { update, toast, logM, myName, promos, org, why } = useMk();
  const [d, setD] = useState<Pricing>(p.pricing);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const set = (x: Partial<Pricing>) => setD((o) => ({ ...o, ...x }));
  const errs = pricingErrors(d);
  const everPublished = !!p.listing.published;
  const changed = JSON.stringify(d) !== JSON.stringify(p.pricing);
  const baseChanged = d.base !== p.pricing.base || d.free !== p.pricing.free || d.currency !== p.pricing.currency;
  const needReason = everPublished && baseChanged;
  const lp = listPrice({ ...p, pricing: d }, promos);
  const save = () => {
    setTouched(true); if (errs.length || (needReason && reason.trim().length < 5)) return;
    const hist: PriceChange[] = [];
    if (baseChanged) hist.push({ id: pid(), at: `${TODAY}T11:40`, from: p.pricing.free ? 0 : p.pricing.base, to: d.free ? 0 : d.base, currency: d.currency, by: myName, reason: reason.trim() || 'Draft price set.', effective: d.validFrom || TODAY, kind: d.free ? 'free' : d.currency !== p.pricing.currency ? 'currency' : 'base' });
    if (d.sale !== p.pricing.sale) hist.push({ id: `${pid()}s`, at: `${TODAY}T11:40`, from: p.pricing.sale, to: d.sale ?? d.base, currency: d.currency, by: myName, reason: d.sale == null ? 'Discounted price removed.' : `Discounted price ${fmtD(d.saleFrom)} – ${fmtD(d.saleTo)}.`, effective: d.saleFrom || TODAY, kind: 'sale' });
    update(p.id, (x) => ({ ...x, pricing: d, priceHistory: [...hist, ...x.priceHistory], events: hist.length ? [{ id: `PE-${Date.now() % 100000}`, at: `${TODAY}T11:40`, kind: 'price', by: myName, text: hist.map((h) => h.kind === 'sale' ? 'updated the discounted price' : `changed the price ${h.from == null ? '' : `from ${fmtM(h.from, p.pricing.currency)} `}to ${fmtM(h.to, h.currency)}`).join('; ') }, ...x.events] : x.events }));
    if (hist.length) logM({ kind: 'price', text: `updated pricing on ${p.id}`, ref: p.id });
    setReason(''); setTouched(false);
    toast({ tone: 'success', title: 'Pricing saved (simulated)', body: `${everPublished ? 'Past purchases keep the price that was paid. ' : ''}${PROTO_M}` });
  };
  return (
    <ProductFrame p={p} step="pricing" lockFor="pricing" title="Product pricing" description="What candidates pay for this product. This is the product price — not your VCS subscription fee.">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="Price">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2"><Toggle checked={d.free} onChange={(v) => set({ free: v, sale: v ? null : d.sale })} label="Free access" description="Candidates add it to their account without paying. No discounts apply." /></div>
              <Field label="Base price" htmlFor="pp-base" required={!d.free} error={touched && !d.free && !(d.base > 0) ? 'Enter a base price above zero.' : ''}><NumField id="pp-base" value={d.free ? 0 : d.base} onChange={(v) => set({ base: v ?? 0 })} invalid={!d.free && !(d.base > 0)} prefix={d.currency} /></Field>
              <Field label="Currency" htmlFor="pp-cur" hint="Candidates pay in this currency. VCS converts for settlement."><Select id="pp-cur" value={d.currency} onChange={(v) => set({ currency: v as Cur })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Field>
              <Field label="Discounted price" htmlFor="pp-sale" optional hint="Leave empty for no discount." error={d.sale != null && !d.free && d.sale >= d.base ? 'Must be lower than the base price.' : d.sale != null && d.sale < 0 ? 'Can’t be negative.' : ''}><NumField id="pp-sale" value={d.free ? null : d.sale} onChange={(v) => set({ sale: v })} invalid={d.sale != null && (d.sale >= d.base || d.sale < 0)} prefix={d.currency} /></Field>
              <div className="grid grid-cols-2 gap-2"><Field label="Discount from" htmlFor="pp-sf"><TextInput id="pp-sf" type="date" value={d.saleFrom} onChange={(e) => set({ saleFrom: e.target.value })} /></Field><Field label="Discount until" htmlFor="pp-st" error={d.saleFrom && d.saleTo && d.saleTo < d.saleFrom ? 'Before the start date.' : ''}><TextInput id="pp-st" type="date" value={d.saleTo} onChange={(e) => set({ saleTo: e.target.value })} /></Field></div>
            </div>
          </Panel>
          <Panel title="Display & availability">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Tax display" htmlFor="pp-tax"><RadioGroup name="pp-tax" value={d.tax} onChange={(v) => set({ tax: v as Pricing['tax'] })} options={[{ value: 'exclusive', label: 'Tax added at checkout (where applicable)' }, { value: 'inclusive', label: 'Price includes applicable tax' }]} /></Field>
              <Field label="Price visibility" htmlFor="pp-vis"><RadioGroup name="pp-vis" value={d.visibility} onChange={(v) => set({ visibility: v as Pricing['visibility'] })} options={[{ value: 'public', label: 'Public — shown to everyone' }, { value: 'signed-in', label: 'Signed-in candidates only' }, { value: 'unlisted', label: 'Unlisted — direct link only' }]} /></Field>
              <Field label="Price valid from" htmlFor="pp-vf"><TextInput id="pp-vf" type="date" value={d.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></Field>
              <Field label="Price valid until" htmlFor="pp-vt" optional error={d.validFrom && d.validTo && d.validTo < d.validFrom ? 'Before the start date.' : ''}><TextInput id="pp-vt" type="date" value={d.validTo} onChange={(e) => set({ validTo: e.target.value })} /></Field>
              <div className="md:col-span-2"><Checkbox checked={d.showCompare} onChange={(v) => set({ showCompare: v })} label="Show the original price crossed out while a discount applies" /></div>
            </div>
          </Panel>
          {needReason && <Panel title="Reason for the price change"><Field label="Change reason" htmlFor="pp-why" required hint="Recorded in the pricing history. Past purchases keep the price that was paid." error={touched && reason.trim().length < 5 ? 'Give a reason (at least 5 characters).' : ''}><TextInput id="pp-why" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Exam v2 adds a third domain" /></Field></Panel>}
          {errs.length > 0 && <Alert tone="error" title="Invalid pricing">{errs.join(' ')}</Alert>}
          <div className="flex flex-wrap gap-2"><Button leftIcon="check" disabled={!changed || !!why.pricing} onClick={save}>Save pricing</Button><Button variant="ghost" disabled={!changed} onClick={() => { setD(p.pricing); setTouched(false); }}>Discard changes</Button></div>
        </div>
        <aside className="space-y-4">
          <Panel title="Candidates see">
            <p className="text-display font-semibold tabular">{errs.length ? '—' : fmtM(lp.now, d.currency)}</p>
            {lp.was != null && d.showCompare && <p className="text-[14px] text-ink-3 line-through tabular">{money(lp.was, d.currency)}</p>}
            <p className="mt-1 text-[12px] text-ink-3">{d.free ? 'Free with a VCS account.' : d.tax === 'inclusive' ? 'Includes applicable tax.' : 'Plus applicable tax at checkout.'} Promotion codes are applied by candidates at checkout.</p>
          </Panel>
          <Panel title="Platform commission"><p className="text-[13px] text-ink-2">Set by VCS. The rule that currently applies to {org.name.replace(/\.$/, '')}:</p><p className="mt-2 rounded-control bg-surface-2 px-3 py-2 text-[13px] font-medium">{commissionRef(org.id, p.industry, p.type)}</p><p className="mt-2 text-[12px] text-ink-3">Commission and vendor earnings are calculated per sale by Finance (Milestone 6). This screen doesn’t calculate or change them.</p></Panel>
          {everPublished && <SimNote>Changing the price creates a pricing-history entry. Historical purchases keep the price that was paid.</SimNote>}
        </aside>
      </div>
    </ProductFrame>
  );
}

/* ======================= 9 · Pricing history ======================= */
export function PricingHistory({ id }: { id?: string }) {
  const { products, productById, go } = useMk();
  const p = productById(id);
  const [prod, setProd] = useState(id ?? '');
  const rows = useMemo(() => (prod ? products.filter((x) => x.id === prod) : products).flatMap((x) => x.priceHistory.map((h) => ({ p: x, h }))).sort((a, b) => b.h.at.localeCompare(a.h.at)), [products, prod]);
  return (
    <div>
      <PageHead back={p ? { label: p.id, onClick: () => go({ page: 'mk', view: 'product', id: p.id }) } : { label: 'Pricing & discounts', onClick: () => go({ page: 'mk', view: 'pricing' }) }} title="Pricing history" description="Every price change, who made it and why. Updating a price never changes what past buyers paid." />
      <div className="mb-3 flex flex-wrap gap-2"><FSel label="Product" value={prod} onChange={setProd} all="All products" options={products.map((x) => ({ value: x.id, label: `${x.id} · ${x.name}` }))} /></div>
      <Alert tone="info" title="Historical purchase prices are kept">Each purchase records the price, currency and exchange rate at the time of payment (Milestone 6 transaction snapshot). Later price changes don’t alter them.</Alert>
      <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {!rows.length ? <EmptyState icon="clock" title="No price changes yet" /> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[14px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Product', 'Previous price', 'New price', 'Currency', 'Effective date', 'Updated by', 'Change reason'].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{rows.map(({ p: x, h }) => <tr key={h.id} className="border-b border-line last:border-0">
            <td className="px-3 py-2.5"><button onClick={() => go({ page: 'mk', view: 'product', id: x.id })} className={cx('text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{x.id}</button><p className="max-w-[240px] truncate text-[12px] text-ink-3">{x.name}</p></td>
            <td className="px-3 py-2.5 tabular text-ink-2">{h.from == null ? '— (first price)' : fmtM(h.from, h.currency)}</td>
            <td className="px-3 py-2.5 tabular font-medium">{fmtM(h.to, h.currency)}{h.kind === 'sale' && <Badge tone="info" className="ms-2">Discount</Badge>}</td>
            <td className="px-3 py-2.5">{h.currency}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(h.effective)}</td><td className="px-3 py-2.5">{h.by}</td><td className="px-3 py-2.5 text-ink-2">{h.reason}</td></tr>)}</tbody></table></div>}
      </div>
    </div>
  );
}

/* ======================= 10 · Discount configuration ======================= */
const blankPromo = (orgId: string, kind: Promo['kind'], by: string, product?: string): Promo => ({ id: '', orgId, kind, name: '', code: '', type: 'percent', value: 10, currency: 'USD', products: product ? [product] : [], start: TODAY, end: '2027-01-31', usageLimit: null, perCustomer: 1, maxDiscount: null, eligibility: 'all', minPrice: null, paused: false, draft: true, used: 0, createdBy: by, created: TODAY });
export function PriceImpact({ x, products }: { x: Promo; products: Product[] }) {
  const ps = products.filter((p) => x.products.includes(p.id));
  if (!ps.length) return <EmptyState compact icon="tags" title="Choose products to see the resulting prices" />;
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-[13px]">
      <thead><tr className="border-b border-line text-[12px] text-ink-3">{['Product', 'Base price', 'Discount', 'Final price'].map((h, i) => <th key={h} scope="col" className={cx('px-2 py-2 font-semibold', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
      <tbody>{ps.map((p) => { const cur = p.pricing.currency; const bad = x.type === 'fixed' && cur !== x.currency; const r = discounted(p.pricing.base, x.type, x.value, x.maxDiscount); const neg = !p.pricing.free && r.final <= 0; return (
        <tr key={p.id} className={cx('border-b border-line/60 last:border-0', (bad || neg || p.pricing.free) && 'bg-error-50/50')}>
          <td className="px-2 py-2"><span className="font-medium">{p.id}</span> <span className="text-ink-3">{p.name.slice(0, 40)}{p.name.length > 40 ? '…' : ''}</span></td>
          <td className="px-2 py-2 text-end tabular">{fmtM(p.pricing.base, cur)}</td>
          <td className="px-2 py-2 text-end tabular">{p.pricing.free ? '—' : bad ? <span className="text-error-700">Other currency</span> : `−${money(r.off, cur)}`}</td>
          <td className={cx('px-2 py-2 text-end font-semibold tabular', neg && 'text-error-700')}>{p.pricing.free ? 'Free (not discounted)' : bad ? '—' : neg ? `${money(r.final, cur)} · invalid` : money(r.final, cur)}</td>
        </tr>); })}</tbody></table></div>
  );
}
function PromoFields({ x, set, step, products }: { x: Promo; set: (f: Partial<Promo>) => void; step: 'details' | 'discount' | 'products' | 'limits' | 'dates' | 'all'; products: Product[] }) {
  const show = (s: string) => step === 'all' || step === s;
  const sellable = products.filter((p) => !p.archived);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {show('details') && <>
        <Field label={x.kind === 'discount' ? 'Discount name' : 'Promotion name'} htmlFor="pr-name" required error={!x.name.trim() ? 'A name is required.' : ''}><TextInput id="pr-name" value={x.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Spring exam prep" /></Field>
        {x.kind === 'promotion' && <Field label="Promotion code" htmlFor="pr-code" optional hint="Candidates enter it at checkout. Leave empty to apply automatically." error={x.code && !/^[A-Z0-9-]{4,16}$/.test(x.code) ? '4–16 capital letters, digits or hyphens.' : ''}><TextInput id="pr-code" value={x.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/\s/g, '') })} placeholder="SPRING15" /></Field>}
      </>}
      {show('discount') && <>
        <Field label="Discount type" htmlFor="pr-type"><RadioGroup name="pr-type" inline value={x.type} onChange={(v) => set({ type: v as Promo['type'] })} options={[{ value: 'percent', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount' }]} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={x.type === 'percent' ? 'Percentage' : 'Amount'} htmlFor="pr-val" required error={!(x.value > 0) ? 'Above zero.' : x.type === 'percent' && x.value >= 100 ? 'Below 100%.' : ''}><NumField id="pr-val" value={x.value} onChange={(v) => set({ value: v ?? 0 })} step={x.type === 'percent' ? 1 : 0.5} invalid={!(x.value > 0) || (x.type === 'percent' && x.value >= 100)} prefix={x.type === 'percent' ? '%' : x.currency} /></Field>
          {x.type === 'fixed' ? <Field label="Currency" htmlFor="pr-cur"><Select id="pr-cur" value={x.currency} onChange={(v) => set({ currency: v as Cur })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Field>
            : <Field label="Maximum discount per purchase" htmlFor="pr-max" optional><NumField id="pr-max" value={x.maxDiscount} onChange={(v) => set({ maxDiscount: v })} /></Field>}
        </div>
      </>}
      {show('products') && <div className="md:col-span-2"><Field label="Applicable products" required hint={`${x.products.length} selected · only non-archived products`}>
        <ul className="grid gap-2 sm:grid-cols-2">{sellable.map((p) => <li key={p.id} className="rounded-control border border-line px-3 py-2"><Checkbox checked={x.products.includes(p.id)} onChange={(v) => set({ products: v ? [...x.products, p.id] : x.products.filter((i) => i !== p.id) })} label={<span className="text-[13px]"><b>{p.id}</b> {p.name}</span>} description={`${fmtM(p.pricing.base, p.pricing.currency)} · ${pstatus(p)}`} /></li>)}</ul></Field></div>}
      {show('limits') && <>
        <Field label="Total usage limit" htmlFor="pr-lim" hint="Leave empty for unlimited."><NumField id="pr-lim" value={x.usageLimit} step={1} min={1} onChange={(v) => set({ usageLimit: v })} /></Field>
        <Field label="Uses per customer" htmlFor="pr-per"><NumField id="pr-per" value={x.perCustomer} step={1} min={1} onChange={(v) => set({ perCustomer: v ?? 1 })} invalid={x.perCustomer < 1} /></Field>
        {x.type === 'fixed' && <Field label="Maximum discount per customer" htmlFor="pr-max2" optional><NumField id="pr-max2" value={x.maxDiscount} onChange={(v) => set({ maxDiscount: v })} prefix={x.currency} /></Field>}
        <Field label="Eligibility" htmlFor="pr-elig"><Select id="pr-elig" value={x.eligibility} onChange={(v) => set({ eligibility: v as Eligib })} options={ELIGIBILITY} /></Field>
      </>}
      {show('dates') && <>
        <Field label="Start date" htmlFor="pr-start" required><TextInput id="pr-start" type="date" value={x.start} onChange={(e) => set({ start: e.target.value })} /></Field>
        <Field label="End date" htmlFor="pr-end" required error={x.end && x.start && x.end < x.start ? 'Before the start date.' : ''}><TextInput id="pr-end" type="date" value={x.end} onChange={(e) => set({ end: e.target.value })} /></Field>
      </>}
    </div>
  );
}
export function DiscountConfig({ id }: { id?: string }) {
  const { promos, products, setPromos, org, go, toast, logM, myName, why, route } = useMk();
  const existing = promos.find((x) => x.id === id);
  const [x, setX] = useState<Promo>(existing ?? blankPromo(org.id, 'discount', myName, route.filter?.product));
  const set = (f: Partial<Promo>) => setX((o) => ({ ...o, ...f }));
  const errs = promoErrors(x, products);
  const save = (draft: boolean) => {
    if (!draft && errs.length) return;
    const nid = existing?.id ?? `PROMO-${207 + promos.length}`;
    const rec = { ...x, id: nid, draft };
    setPromos((xs) => (existing ? xs.map((y) => (y.id === nid ? rec : y)) : [rec, ...xs]));
    logM({ kind: 'promotion', text: `${existing ? 'updated' : 'created'} discount ${nid} ${x.name}`, ref: nid });
    toast({ tone: 'success', title: `${draft ? 'Draft saved' : `Discount ${promoStatus(rec).toLowerCase()}`} (simulated)`, body: PROTO_M }); go({ page: 'mk', view: 'pricing' });
  };
  return (
    <div>
      <PageHead back={{ label: 'Pricing & discounts', onClick: () => go({ page: 'mk', view: 'pricing' }) }} title={existing ? `Discount ${existing.id}` : 'Discount configuration'} meta={existing && <PromoBadge p={existing} />} description="An automatic discount applies to the listed price without a code. For code-based campaigns, create a promotion." />
      {why.pricing && <div className="mb-4"><Alert tone="info" title="View only">{why.pricing}</Alert></div>}
      <fieldset disabled={!!why.pricing} className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <Panel title="Discount" className="min-w-0"><PromoFields x={x} set={set} step="all" products={products} /></Panel>
        <div className="min-w-0 space-y-4">
          <Panel title="Resulting final price"><PriceImpact x={x} products={products} /></Panel>
          {errs.length > 0 ? <Alert tone="error" title={`${errs.length} issue${errs.length > 1 ? 's' : ''} to fix`}><ul className="list-disc ps-4">{errs.map((e) => <li key={e}>{e}</li>)}</ul></Alert> : <Alert tone="success" title="Discount is valid">No product ends up free or below zero.</Alert>}
          <div className="flex flex-wrap gap-2"><Button disabled={errs.length > 0} leftIcon="check" onClick={() => save(false)}>{x.start > TODAY ? 'Schedule discount' : 'Activate discount'}</Button><Button variant="outline" onClick={() => save(true)}>Save as draft</Button></div>
        </div>
      </fieldset>
    </div>
  );
}

/* ======================= 11 · Promotion management ======================= */
type PK = 'name' | 'start' | 'end' | 'status';
export function PromotionsPage() {
  const { promos, products, setPromos, go, why, toast, logM, route } = useMk();
  const loading = useLoading('mk-promos');
  const [tab, setTab] = useState<PromoStatus | ''>((route.filter?.status as PromoStatus) ?? '');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort<PK>>({ k: 'start', d: -1 });
  const [act, setAct] = useState<{ p: Promo; a: 'expire' } | null>(null);
  const list = promos.filter((x) => x.kind === 'promotion' || x.code);
  const covered = new Set(list.filter((x) => promoStatus(x) === 'Active').flatMap((x) => x.products)).size;
  const rows = list.filter((x) => (!tab || promoStatus(x) === tab) && (!q || `${x.name} ${x.code} ${x.id}`.toLowerCase().includes(q.toLowerCase()))).sort(cmp<Promo>((x) => ({ name: x.name, start: x.start, end: x.end, status: promoStatus(x) }[sort.k]), sort.d));
  const n = (s: PromoStatus) => list.filter((x) => promoStatus(x) === s).length;
  const patch = (id: string, f: Partial<Promo>, msg: string) => { setPromos((xs) => xs.map((y) => (y.id === id ? { ...y, ...f } : y))); logM({ kind: 'promotion', text: msg, ref: id }); toast({ tone: 'success', title: `${msg[0].toUpperCase()}${msg.slice(1)} (simulated)`, body: PROTO_M }); };
  return (
    <div>
      <PageHead title="Promotions" meta={<SampleTag label="Sample usage" />} description="Code-based and automatic campaigns across your products. Actions here are simulated." actions={<GuardBtn reason={why.pricing} leftIcon="plus" onClick={() => go({ page: 'mk', view: 'promo-new' })}>Create promotion</GuardBtn>} />
      <MkTabs value="promotions" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Active promotions" value={n('Active')} icon="ticket" tone="success" loading={loading} onClick={() => setTab('Active')} />
        <KpiTile label="Scheduled promotions" value={n('Scheduled')} icon="calendar" tone="info" loading={loading} onClick={() => setTab('Scheduled')} />
        <KpiTile label="Expired promotions" value={n('Expired')} icon="clock" tone="neutral" loading={loading} onClick={() => setTab('Expired')} />
        <KpiTile label="Products covered" value={covered} icon="store" tone="brand" hint="By active promotions" loading={loading} />
      </div>
      <div className="mb-3 mt-5 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Status" className="flex flex-wrap gap-1">{(['', 'Active', 'Scheduled', 'Paused', 'Draft', 'Expired'] as const).map((s) => <button key={s || 'all'} role="tab" aria-selected={tab === s} onClick={() => setTab(s)} className={cx('rounded-full px-3 py-1 text-[13px] font-medium cursor-pointer', focusRing, tab === s ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2 hover:bg-brand-50')}>{s || 'All'}</button>)}</div>
        <SearchField value={q} onChange={setQ} placeholder="Search name or code" className="w-full sm:ms-auto sm:w-64" />
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={5} cols={8} /> : !rows.length ? (list.length ? <NoResults q={q} filtered={!!tab} onClear={() => { setQ(''); setTab(''); }} /> : <EmptyState icon="ticket" title="No promotions yet" body="Create a code-based or automatic promotion for your published products." />) : (
          <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-[14px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><SortTh k="name" label="Promotion" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Code</th><th className="px-3 py-2.5 text-start font-semibold">Discount</th><th className="px-3 py-2.5 text-start font-semibold">Products</th><SortTh k="start" label="Start" sort={sort} setSort={setSort} /><SortTh k="end" label="End" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Usage</th><SortTh k="status" label="Status" sort={sort} setSort={setSort} /><th className="px-3 py-2.5"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{rows.map((x) => { const s = promoStatus(x); return (
              <tr key={x.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2.5"><button onClick={() => go({ page: 'mk', view: 'promo', id: x.id })} className={cx('text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{x.name}</button><p className="font-mono text-[11px] text-ink-3">{x.id}{x.kind === 'discount' ? ' · automatic' : ''}</p></td>
                <td className="px-3 py-2.5">{x.code ? <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px]">{x.code}</span> : <span className="text-ink-3">Automatic</span>}</td>
                <td className="px-3 py-2.5">{x.type === 'percent' ? `${x.value}%` : money(x.value, x.currency)}</td>
                <td className="px-3 py-2.5 text-ink-2">{x.products.length} product{x.products.length === 1 ? '' : 's'}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{fmtD(x.start)}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(x.end)}</td>
                <td className="px-3 py-2.5 tabular">{x.used.toLocaleString()} / {x.usageLimit ?? '∞'}</td>
                <td className="px-3 py-2.5"><PromoBadge p={x} /></td>
                <td className="px-3 py-2.5 text-end"><Menu trigger={({ toggle, open }) => <Button size="sm" variant="ghost" aria-label={`Actions for ${x.id}`} aria-expanded={open} onClick={toggle}><Icon name="more" size={16} /></Button>}
                  items={[{ label: 'Performance', icon: 'chart', onSelect: () => go({ page: 'mk', view: 'promo', id: x.id }) }, { label: 'Edit', icon: 'edit', disabled: !!why.pricing || s === 'Expired', onSelect: () => go({ page: 'mk', view: 'promo-new', id: x.id }) },
                    s === 'Paused' ? { label: 'Resume', icon: 'refresh', disabled: !!why.pricing, onSelect: () => patch(x.id, { paused: false }, `resumed ${x.id}`) } : { label: 'Pause', icon: 'clock', disabled: !!why.pricing || s !== 'Active', onSelect: () => patch(x.id, { paused: true }, `paused ${x.id}`) },
                    { label: 'Expire now', icon: 'x-circle', danger: true, disabled: !!why.pricing || s === 'Expired' || s === 'Draft', onSelect: () => setAct({ p: x, a: 'expire' }) }]} /></td>
              </tr>); })}</tbody></table></div>)}
      </div>
      <p className="mt-3 text-[12px] text-ink-3">Covered products: {[...new Set(list.flatMap((x) => x.products))].filter((pid) => products.some((p) => p.id === pid)).length} of {products.length}. Promotion codes apply at checkout and never change a product’s listed price.</p>
      <ConfirmDialog open={!!act} onClose={() => setAct(null)} title={`Expire ${act?.p.id ?? ''}?`} icon="x-circle" tone="warning" confirmLabel="Expire promotion" destructive
        body={<>“{act?.p.name}” stops applying immediately.</>} consequences={['Candidates who already used the code keep their purchase and price.', 'An expired promotion can’t be resumed — create a new one instead.']}
        onConfirm={() => { if (act) patch(act.p.id, { expiredEarly: TODAY }, `expired ${act.p.id}`); setAct(null); }} />
    </div>
  );
}

/* ======================= 12 · Create promotion wizard ======================= */
const W_STEPS = [{ id: 'details', label: 'Promotion details' }, { id: 'discount', label: 'Discount' }, { id: 'products', label: 'Products' }, { id: 'limits', label: 'Eligibility & limits' }, { id: 'dates', label: 'Validity period' }, { id: 'review', label: 'Review' }] as const;
export function PromotionWizard({ id }: { id?: string }) {
  const { promos, products, setPromos, org, go, toast, logM, myName, why, route } = useMk();
  const existing = promos.find((x) => x.id === id);
  const [x, setX] = useState<Promo>(existing ?? blankPromo(org.id, 'promotion', myName, route.filter?.product));
  const [i, setI] = useState(Number(route.filter?.step ?? 0));
  const [status, setStatus] = useState<'activate' | 'draft'>('activate');
  const set = (f: Partial<Promo>) => setX((o) => ({ ...o, ...f }));
  const errs = promoErrors(x, products);
  const stepErr = (s: string) => errs.filter((e) => ({ details: /name|code/i, discount: /value|percentage|below 100/i, products: /product|currency|free/i, limits: /usage|per customer/i, dates: /date/i } as Record<string, RegExp>)[s]?.test(e));
  const cur = W_STEPS[i].id;
  const save = () => {
    const nid = existing?.id ?? `PROMO-${207 + promos.length}`; const rec = { ...x, id: nid, draft: status === 'draft' };
    setPromos((xs) => (existing ? xs.map((y) => (y.id === nid ? rec : y)) : [rec, ...xs]));
    logM({ kind: 'promotion', text: `${existing ? 'updated' : 'created'} promotion ${nid} ${x.name}`, ref: nid });
    toast({ tone: 'success', title: `${nid} ${status === 'draft' ? 'saved as draft' : promoStatus(rec).toLowerCase()} (simulated)`, body: `No code was activated at checkout. ${PROTO_M}` }); go({ page: 'mk', view: 'promotions' });
  };
  if (why.pricing) return <><PageHead title="Create promotion" back={{ label: 'Promotions', onClick: () => go({ page: 'mk', view: 'promotions' }) }} /><Alert tone="warning" title="You can’t create promotions">{why.pricing}</Alert></>;
  return (
    <div>
      <PageHead back={{ label: 'Promotions', onClick: () => go({ page: 'mk', view: 'promotions' }) }} title={existing ? `Edit ${existing.id}` : 'Create promotion'} description="Six steps. Nothing goes live — the promotion is simulated." />
      <div className="mb-5 overflow-x-auto rounded-card border border-line bg-surface p-4 shadow-card"><div className="min-w-[640px]"><Stepper steps={W_STEPS.map((s) => ({ label: s.label, error: s.id !== 'review' && stepErr(s.id).length > 0 && i > W_STEPS.findIndex((w) => w.id === s.id) }))} current={i} onStep={setI} /></div></div>
      <Panel title={`Step ${i + 1} · ${W_STEPS[i].label}`}>
        {cur === 'review' ? (
          <div className="space-y-4">
            <DL rows={[['Promotion name', x.name || '—'], ['Code', x.code || 'Automatic (no code)'], ['Discount', x.type === 'percent' ? `${x.value}%${x.maxDiscount ? ` (max ${x.maxDiscount})` : ''}` : money(x.value, x.currency)], ['Products', x.products.join(', ') || '—'], ['Eligibility', ELIGIBILITY.find((e) => e.value === x.eligibility)!.label], ['Usage', `${x.usageLimit ?? 'Unlimited'} total · ${x.perCustomer} per customer`], ['Valid', `${fmtD(x.start)} – ${fmtD(x.end)}`], ['Status after saving', status === 'draft' ? 'Draft' : x.start > TODAY ? 'Scheduled' : 'Active']]} />
            <PriceImpact x={x} products={products} />
            <Field label="Promotion status"><RadioGroup name="pw-status" value={status} onChange={(v) => setStatus(v as 'activate' | 'draft')} options={[{ value: 'activate', label: x.start > TODAY ? `Schedule — starts ${fmtD(x.start)}` : 'Activate now' }, { value: 'draft', label: 'Save as draft' }]} /></Field>
            {errs.length > 0 ? <Alert tone="error" title="Fix these before activating"><ul className="list-disc ps-4">{errs.map((e) => <li key={e}>{e}</li>)}</ul></Alert> : <Alert tone="success" title="Ready">No product ends up free or below zero.</Alert>}
          </div>
        ) : <>
          <PromoFields x={x} set={set} step={cur} products={products} />
          {cur === 'discount' && <div className="mt-4"><PriceImpact x={x} products={products} /></div>}
          {stepErr(cur).length > 0 && <div className="mt-4"><Alert tone="warning" title="Check this step">{stepErr(cur).join(' ')}</Alert></div>}
        </>}
      </Panel>
      <div className="mt-4 flex flex-wrap justify-between gap-2"><Button variant="outline" leftIcon="arrow-left" disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button>
        {cur === 'review' ? <Button leftIcon="check" disabled={status === 'activate' && errs.length > 0} onClick={save}>{status === 'draft' ? 'Save draft' : x.start > TODAY ? 'Schedule promotion' : 'Activate promotion'}</Button> : <Button rightIcon="arrow-right" onClick={() => setI(i + 1)}>Continue</Button>}</div>
    </div>
  );
}

/* ======================= 13 · Promotion performance preview ======================= */
export function PromotionPerformance({ id }: { id?: string }) {
  const { promos, products, go } = useMk();
  const x = promos.find((y) => y.id === id);
  if (!x) return <><PageHead title="Promotion not found" back={{ label: 'Promotions', onClick: () => go({ page: 'mk', view: 'promotions' }) }} /></>;
  const p = x.perf; const s = promoStatus(x);
  const cur = x.currency;
  const ps = products.filter((y) => x.products.includes(y.id));
  const split = ps.map((y, i) => ({ k: `${y.id} · ${y.name.slice(0, 28)}${y.name.length > 28 ? '…' : ''}`, v: p ? Math.round((p.purchases * [0.52, 0.31, 0.17, 0.1][i % 4]) / (ps.length > 3 ? 1.1 : 1)) : 0 }));
  return (
    <div>
      <PageHead back={{ label: 'Promotions', onClick: () => go({ page: 'mk', view: 'promotions' }) }} title={x.name} meta={<><PromoBadge p={x} /><SampleTag label="Demonstration data" /></>} description={`${x.code ? `Code ${x.code}` : 'Automatic discount'} · ${x.type === 'percent' ? `${x.value}%` : money(x.value, cur)} off · ${fmtD(x.start)} – ${fmtD(x.end)}`} />
      <Alert tone="warning" title="Demonstration data — not real sales">These figures are illustrative samples to show how promotion reporting will look. They aren’t actual candidate purchases. Vendor earnings would come from Finance (Milestone 6) commission rules.</Alert>
      {!p ? <div className="mt-4"><EmptyState icon="chart" title={s === 'Scheduled' ? `Starts ${fmtD(x.start)}` : 'No activity yet'} body="Performance appears here once the promotion has run. Nothing is shown for promotions that haven’t started." /></div> : <>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile label="Promotion views" value={p.views} icon="eye" tone="info" hint="Sample" />
          <KpiTile label="Product visits" value={p.visits} icon="store" tone="brand" hint="Sample" />
          <KpiTile label="Purchases attributed" value={p.purchases} icon="cart" tone="success" hint="Sample" />
          <KpiTile label="Discount value" value={money(p.discount, cur)} icon="percent" tone="warning" hint="Sample" />
          <KpiTile label="Gross sales" value={money(p.gross, cur)} icon="trending-up" tone="brand" hint="Sample" />
          <KpiTile label="Vendor earnings" value={money(p.earnings, cur)} icon="wallet" tone="success" hint="Sample · per M6 rules" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <ChartCard title="Conversion funnel" subtitle="Demonstration data" table={{ head: ['Stage', 'Count'], rows: [['Promotion views', p.views], ['Product visits', p.visits], ['Purchases', p.purchases]] }}><HBarList items={[{ k: 'Promotion views', v: p.views }, { k: 'Product visits', v: p.visits }, { k: 'Purchases attributed', v: p.purchases }]} color={SERIES[0]} /></ChartCard>
          <ChartCard title="Purchases by product" subtitle="Demonstration data" table={{ head: ['Product', 'Purchases'], rows: split.map((r) => [r.k, r.v]) }}><HBarList items={split} color={SERIES[1]} /></ChartCard>
        </div>
        <p className="mt-3 text-[12px] text-ink-3">Usage: {x.used.toLocaleString()} of {x.usageLimit ?? 'unlimited'} · {x.perCustomer} per customer · {ELIGIBILITY.find((e) => e.value === x.eligibility)!.label}.</p>
      </>}
    </div>
  );
}
