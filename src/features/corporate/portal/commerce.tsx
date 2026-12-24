/* VCS · M14 · Corporate marketplace (reuses the marketplace catalogue), cart & simulated checkout, purchases, entitlement inventory and
   details, finance & billing with invoices. USD only; VAT shown separately; no Academy earnings or commission are exposed. */
import { useState } from 'react';
import { corporateSale, recordCorporatePurchase } from '@/services/workflows';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Modal, RadioGroup, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { TabStrip } from '@/features/admin/core/kit';
import { CERTS, PRODUCTS, ACADEMIES, categoryOf, certOf, industryOf, mins, sectionsOf, versionOf } from '@/data/domain/candidate';
import { ASSIGN_WINDOW_NOTE, NOW, ORDERS0, TODAY, VAT, VAT_NOTE, addDays, fmtD, nameOf, productOf, usd0, academyOf, type COrder, type Unit } from '@/data/domain/corporate';
import { availableValue, inventory, spend } from '@/features/corporate/portal/calc';
import { AssignBadge, Can, DList, Field2, Id, Kpi, NoAccess, Panel, PageHead, TableWrap, Td, Th, UnitBadge, useCo, usePerm, LoadError } from '@/features/corporate/portal/kit';

const QUOTE_OK = ['p-pdp', 'p-csa-bundle', 'p-ccn-ready'];
const REFUND = 'Unassigned units can be refunded within 14 days of purchase (VCS marketplace policy, sample). Units already assigned or used can’t be refunded.';
const corp = PRODUCTS.filter((p) => p.price > 0);
const short = (pid: string) => productOf(pid).title.split(' – ')[0];

/* ======================= 21 · Corporate marketplace ======================= */
export function Market() {
  const c = useCo(); const { can } = usePerm();
  const [q, setQ] = useState(''); const [f, setF] = useState({ cert: '', academy: '', industry: '', category: '', difficulty: '', lang: '', dur: '', price: '', type: '' });
  if (!can('buy') && !can('assign')) return <NoAccess what="The exam marketplace" />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const rows = corp.filter((p) => (!q || `${p.title} ${certOf(p.certId).name} ${certOf(p.certId).code}`.toLowerCase().includes(q.toLowerCase())) && (!f.cert || p.certId === f.cert) && (!f.academy || p.academyId === f.academy) && (!f.industry || industryOf(p) === f.industry) && (!f.category || categoryOf(p) === f.category) && (!f.difficulty || p.difficulty === f.difficulty) && (!f.lang || p.languages.includes(f.lang)) && (!f.type || p.type === f.type)
    && (!f.dur || (f.dur === 'short' ? p.duration > 0 && p.duration <= 120 : f.dur === 'long' ? p.duration > 120 : p.duration === 0)) && (!f.price || (f.price === 'lt30' ? p.price < 30 : f.price === '30-40' ? p.price >= 30 && p.price <= 40 : p.price > 40)));
  const filtered = !!q || Object.values(f).some(Boolean);
  const o = (xs: string[], all: string) => [{ value: '', label: all }, ...[...new Set(xs)].sort().map((x) => ({ value: x, label: x }))];
  const Card = ({ pid }: { pid: string }) => { const p = productOf(pid); return (
    <article className="flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-2"><Badge tone="neutral">{p.type}</Badge>{p.availability === 'Coming soon' && <Badge tone="warning">Coming soon</Badge>}</div>
      <button onClick={() => c.go({ page: 'product', id: p.id })} className={cx('mt-2 text-start text-[15px] font-semibold leading-5 hover:underline cursor-pointer', focusRing)}>{p.title}</button>
      <p className="mt-1 text-[13px] text-ink-2">{academyOf(p.academyId).name}</p>
      <p className="mt-1 text-[12px] text-ink-3">{certOf(p.certId).code} · {p.questions} questions · {p.duration ? mins(p.duration) : 'Untimed'} · {p.difficulty}</p>
      <div className="mt-auto flex items-end justify-between gap-2 pt-3"><div><p className="text-[18px] font-semibold tabular">{usd0(p.price)}</p><p className="text-[11px] text-ink-3">per employee entitlement, excl. VAT</p></div><Button size="sm" variant="outline" onClick={() => c.go({ page: 'product', id: p.id })}>Details</Button></div>
    </article>); };
  return (
    <div>
      <PageHead title="Exam marketplace" description="Mock exams from verified marketplace Academies, bought per employee entitlement. Prices are the Academies’ published prices; no volume discounts are configured." actions={c.cart.length ? <Button leftIcon="cart" onClick={() => c.go({ page: 'cart' })}>Cart ({c.cart.reduce((a, l) => a + l.qty, 0)})</Button> : undefined} />
      {!filtered && <>
        <h2 className="mb-2 text-[15px] font-semibold">Featured certification exams</h2>
        <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2 xl:grid-cols-4">{corp.filter((p) => p.featured).slice(0, 4).map((p) => <Card key={p.id} pid={p.id} />)}</div>
        <div className="mt-5 grid gap-4 [&>*]:min-w-0 lg:grid-cols-3">
          <Panel title="Popular with corporate buyers"><ul className="space-y-2.5 text-[14px]">{['p-pdp', 'p-cma', 'p-ohs', 'p-hrp'].map((pid) => <li key={pid} className="flex items-center justify-between gap-2"><button onClick={() => c.go({ page: 'product', id: pid })} className={cx('truncate text-start hover:underline cursor-pointer', focusRing)}>{productOf(pid).title}</button><span className="shrink-0 text-[12px] text-ink-3">{usd0(productOf(pid).price)}</span></li>)}</ul><p className="mt-3 text-[12px] text-ink-3">Based on Harbor’s own purchases and VCS marketplace popularity.</p></Panel>
          <Panel title="Recommended for Harbor"><ul className="space-y-2.5 text-[14px]">{['p-aml', 'p-asp', 'p-fsm'].map((pid) => <li key={pid}><button onClick={() => c.go({ page: 'product', id: pid })} className={cx('text-start hover:underline cursor-pointer', focusRing)}>{productOf(pid).title}</button><p className="text-[12px] text-ink-3">{pid === 'p-aml' ? 'Trade compliance team' : pid === 'p-asp' ? 'PMO agile delivery' : 'Canteen & food handling staff'}</p></li>)}</ul></Panel>
          <Panel title="Academies"><ul className="space-y-2 text-[14px]">{ACADEMIES.map((v) => <li key={v.id} className="flex items-center justify-between gap-2"><button onClick={() => set('academy')(v.id)} className={cx('truncate text-start hover:underline cursor-pointer', focusRing)}>{v.name}</button>{v.verified && <Badge tone="success">Verified</Badge>}</li>)}</ul></Panel>
        </div>
        <div className="mt-5 flex flex-wrap gap-2" aria-label="Industry categories">{[...new Set(corp.map((p) => industryOf(p)))].map((i) => <button key={i} onClick={() => set('industry')(i)} className={cx('rounded-full border border-line bg-surface px-3 py-1 text-[13px] hover:border-brand cursor-pointer', focusRing)}>{i}</button>)}</div>
      </>}
      <Panel className="mt-5" pad={false}>
        <div className="grid gap-2 border-b border-line p-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2"><SearchField value={q} onChange={setQ} placeholder="Search exam title or certification" /></div>
          <Select id="m-c" value={f.cert} onChange={set('cert')} placeholder="Certification" options={[{ value: '', label: 'All certifications' }, ...CERTS.filter((x) => corp.some((p) => p.certId === x.id)).map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))]} />
          <Select id="m-v" value={f.academy} onChange={set('academy')} placeholder="Academy" options={[{ value: '', label: 'All Academies' }, ...ACADEMIES.map((v) => ({ value: v.id, label: v.name }))]} />
          <Select id="m-i" value={f.industry} onChange={set('industry')} placeholder="Industry" options={o(corp.map(industryOf), 'All industries')} />
          <Select id="m-k" value={f.category} onChange={set('category')} placeholder="Category" options={o(corp.map(categoryOf), 'All categories')} />
          <Select id="m-d" value={f.difficulty} onChange={set('difficulty')} placeholder="Difficulty" options={o(corp.map((p) => p.difficulty), 'Any difficulty')} />
          <Select id="m-l" value={f.lang} onChange={set('lang')} placeholder="Language" options={o(corp.flatMap((p) => p.languages), 'Any language')} />
          <Select id="m-u" value={f.dur} onChange={set('dur')} placeholder="Duration" options={[{ value: '', label: 'Any duration' }, { value: 'short', label: 'Up to 2 hours' }, { value: 'long', label: 'Over 2 hours' }, { value: 'untimed', label: 'Untimed' }]} />
          <Select id="m-p" value={f.price} onChange={set('price')} placeholder="Price range" options={[{ value: '', label: 'Any price' }, { value: 'lt30', label: 'Under $30' }, { value: '30-40', label: '$30 – $40' }, { value: 'gt40', label: 'Over $40' }]} />
          <Select id="m-t" value={f.type} onChange={set('type')} placeholder="Product type" options={o(corp.map((p) => p.type), 'All product types')} />
        </div>
        <div className="flex items-center justify-between px-4 py-2 text-[13px] text-ink-3"><span aria-live="polite">{rows.length} exams</span>{filtered && <button onClick={() => { setQ(''); setF({ cert: '', academy: '', industry: '', category: '', difficulty: '', lang: '', dur: '', price: '', type: '' }); }} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Clear filters</button>}</div>
        <div className="grid gap-3 p-4 pt-0 [&>*]:min-w-0 sm:grid-cols-2 xl:grid-cols-3">{rows.map((p) => <Card key={p.id} pid={p.id} />)}</div>
        {!rows.length && <div className="p-6"><EmptyState compact icon="search" title="No exams match" body="Try fewer filters." /></div>}
      </Panel>
    </div>
  );
}

/* ======================= 22 · Corporate product details ======================= */
export function ProductPage({ id }: { id?: string }) {
  const c = useCo(); const { can } = usePerm(); const p = PRODUCTS.find((x) => x.id === id); const [qty, setQty] = useState(10); const [quote, setQuote] = useState(false); const [qmsg, setQmsg] = useState('');
  if (!p) return <EmptyState icon="search" title="Product not found" action={<Button onClick={() => c.go({ page: 'market' })}>Marketplace</Button>} />;
  const v = academyOf(p.academyId); const pending = c.orgMode === 'pending'; const owned = inventory(c.units, p.id);
  const add = () => { c.setCart((cs) => cs.some((l) => l.productId === p.id) ? cs.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + qty } : l)) : [...cs, { productId: p.id, qty }]); c.toast({ tone: 'success', title: `${qty} × ${short(p.id)} added to cart` }); };
  const blockReason = pending ? 'Purchasing is enabled once VCS verifies your organization.' : !can('buy') ? 'Your role can’t purchase. A Corporate Owner or Training Manager can.' : p.availability !== 'Available' ? 'This product isn’t available yet.' : null;
  return (
    <div>
      <PageHead back={{ label: 'Exam marketplace', onClick: () => c.go({ page: 'market' }) }} title={p.title} meta={<Badge tone="neutral">{p.type}</Badge>} description={`${v.name} · ${certOf(p.certId).name} (${certOf(p.certId).code})`} />
      <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="Description"><p className="text-[14px] text-ink-2">{v.tagline} Practice for {certOf(p.certId).name}: {p.questions} questions{p.duration ? ` in ${mins(p.duration)}` : ', untimed'}, {p.difficulty.toLowerCase()} level, in {p.languages.join(', ')}.</p><ul className="mt-3 list-disc ps-5 text-[14px] text-ink-2">{p.includes.map((x) => <li key={x}>{x}</li>)}</ul></Panel>
          <Panel title="Included exams"><DList rows={[['Exam', p.title], ['Sections', sectionsOf(p).map((s) => `${s.name} (${s.weight}%)`).join(' · ')], ['Question types', p.questionTypes.join(', ')], ['Pass mark', p.passMark ? `${p.passMark}%` : 'None']]} /></Panel>
          <Panel title="Corporate usage conditions"><ul className="space-y-2 text-[14px] text-ink-2"><li className="flex gap-2"><Icon name="user" size={15} className="mt-0.5 text-brand-dark" />One entitlement = one named employee. Entitlements can’t be shared between employees.</li><li className="flex gap-2"><Icon name="calendar" size={15} className="mt-0.5 text-brand-dark" />Employee access lasts {p.accessDays} days from assignment, with up to {p.attempts} attempts (Academy setting).</li><li className="flex gap-2"><Icon name="clock" size={15} className="mt-0.5 text-brand-dark" />{ASSIGN_WINDOW_NOTE}</li><li className="flex gap-2"><Icon name="lock" size={15} className="mt-0.5 text-brand-dark" />Each assignment is pinned to the exam version published at purchase.</li></ul></Panel>
          <Panel title="Academy"><p className="font-medium">{v.name} {v.verified && <Badge tone="success">Verified Academy</Badge>}</p><p className="mt-1 text-[14px] text-ink-2">{v.about}</p></Panel>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Panel title="Pricing">
            <p className="text-[26px] font-semibold tabular">{usd0(p.price)}<span className="text-[13px] font-normal text-ink-3"> per entitlement</span></p>
            <p className="text-[12px] text-ink-3">Excludes VAT. {VAT_NOTE} is added at checkout.</p>
            <p className="mt-2 rounded-control bg-surface-2 p-2.5 text-[12px] text-ink-2"><b>Volume pricing:</b> not configured by {v.name}. The same price applies to every unit.</p>
            <div className="mt-4"><Field2 label="Number of entitlements" htmlFor="qty"><TextInput id="qty" type="number" min={1} max={500} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} /></Field2></div>
            <p className="mt-2 flex justify-between text-[14px]"><span>Subtotal</span><b className="tabular">{usd0(qty * p.price)}</b></p>
            {blockReason && <p className="mt-2 text-[12px] text-warning-700">{blockReason}</p>}
            <div className="mt-3 grid gap-2"><Button disabled={!!blockReason} onClick={() => { add(); c.go({ page: 'cart' }); }}>Purchase</Button><Button variant="outline" disabled={!!blockReason} onClick={add}>Add to Cart</Button>{QUOTE_OK.includes(p.id) ? <Button variant="ghost" disabled={!can('buy')} onClick={() => setQuote(true)}>Request a Quote</Button> : <p className="text-center text-[12px] text-ink-3">This Academy doesn’t take quote requests for this product.</p>}</div>
            {owned.purchased > 0 && <p className="mt-3 text-[12px] text-ink-3">Harbor already owns {owned.purchased} · {owned.available} available to assign.</p>}
          </Panel>
          <Panel title="Refund policy"><p className="text-[13px] text-ink-2">{REFUND}</p></Panel>
        </aside>
      </div>
      <Modal open={quote} onClose={() => setQuote(false)} title="Request a quote" icon="message" footer={<><Button variant="outline" onClick={() => setQuote(false)}>Cancel</Button><Button onClick={() => { setQuote(false); c.log({ text: `requested a quote for ${qty} × ${short(p.id)}`, icon: 'message', tone: 'info', kind: 'other' }); c.toast({ tone: 'success', title: 'Quote request prepared', body: `Prototype — nothing was sent to ${v.name}.` }); }}>Send request</Button></>}>
        <p className="text-[14px] text-ink-2">{v.name} will reply with any terms it offers. VCS doesn’t set or promise Academy pricing.</p>
        <div className="mt-3 grid gap-3"><Field2 label="Quantity" htmlFor="qq"><TextInput id="qq" type="number" value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} /></Field2><Field2 label="Message" htmlFor="qm"><Textarea id="qm" rows={3} value={qmsg} onChange={(e) => setQmsg(e.target.value)} placeholder="Timeline, languages, invoicing needs…" /></Field2></div>
      </Modal>
    </div>
  );
}

/* ---------------- cart & simulated checkout ---------------- */
export function Cart() {
  const c = useCo(); const { can } = usePerm(); const [method, setMethod] = useState('card'); const [busy, setBusy] = useState(false); const [done, setDone] = useState<COrder[] | null>(null);
  if (!can('buy')) return <NoAccess what="Purchasing" need="Purchase exam products" />;
  const lines = c.cart.map((l) => ({ ...l, p: productOf(l.productId) })); const sub = Math.round(lines.reduce((a, l) => a + l.qty * l.p.price, 0) * 100) / 100; const tax = Math.round(sub * VAT * 100) / 100;
  if (done) return <div className="mx-auto max-w-2xl"><Panel><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check-circle" size={20} /></span><div><h1 className="text-[20px] font-semibold">{method === 'card' ? 'Order placed' : 'Order placed — awaiting payment'}</h1><p className="text-[13px] text-ink-3">Prototype — no payment was taken.</p></div></div>
    <ul className="mt-4 divide-y divide-line">{done.map((o) => <li key={o.id} className="flex justify-between gap-2 py-2"><span><Id>{o.id}</Id> · {o.qty} × {short(o.productId)}</span><b className="tabular">{usd0(o.total)}</b></li>)}</ul>
    <p className="mt-3 text-[13px] text-ink-2">{method === 'card' ? 'The entitlements are in your inventory and can be assigned now.' : 'The entitlements appear as “Awaiting payment” until the invoice is paid.'}</p>
    <div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => c.go({ page: 'entitlements' })}>View entitlements</Button>{method === 'card' && <Button variant="outline" onClick={() => c.go({ page: 'assign', step: 0 })}>Assign exams</Button>}</div></Panel></div>;
  const place = () => { setBusy(true); setTimeout(() => {
    const os: COrder[] = lines.map((l, i) => { const subtotal = Math.round(l.qty * l.p.price * 100) / 100; const t = Math.round(subtotal * VAT * 100) / 100; const n = 7160 + c.orders.length + i; return { id: `CO-ORD-${n}`, at: NOW, productId: l.productId, qty: l.qty, unit: l.p.price, subtotal, tax: t, total: Math.round((subtotal + t) * 100) / 100, status: method === 'card' ? 'Paid' : 'Pending', method: method === 'card' ? 'Company card ···· 4417' : 'Bank transfer (invoice)', txn: `TXN-HLG-${64300 + i}`, invoice: `INV-HLG-2026-12${18 + i}`, buyer: c.me ? nameOf(c.me) : '—', due: method === 'card' ? undefined : addDays(TODAY, 30), window: addDays(TODAY, 365) }; });
    const us: Unit[] = os.flatMap((o) => Array.from({ length: o.qty }, (_, k) => ({ id: `CE-${o.id.slice(7)}-${String(k + 1).padStart(2, '0')}`, orderId: o.id, productId: o.productId, version: { id: versionOf(o.productId).id, v: versionOf(o.productId).v }, status: o.status === 'Paid' ? 'Available' : 'Awaiting payment', assignmentId: null, expires: o.window } as Unit)));
    const sales = os.map((o) => corporateSale(o, c.org)); sales.forEach((t, i) => { if (t) os[i] = { ...os[i], txn: t.id }; });
    void recordCorporatePurchase(os, sales);
    c.setUnits((u) => [...u, ...us]);
    c.setOrders((o) => [...os, ...o]); c.setCart(() => []); os.forEach((o) => c.log({ text: `purchased ${o.qty} × ${short(o.productId)} (${o.id}${o.status === 'Pending' ? ', payment pending' : ''})`, icon: 'cart', tone: o.status === 'Paid' ? 'brand' : 'warning', kind: 'purchase' }, { action: 'Placed order', target: o.id }));
    setBusy(false); setDone(os); }, 900); };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHead back={{ label: 'Exam marketplace', onClick: () => c.go({ page: 'market' }) }} title="Cart & checkout" description="Simulated checkout — no payment is processed." />
      {!lines.length ? <EmptyState icon="cart" title="Your cart is empty" action={<Button onClick={() => c.go({ page: 'market' })}>Browse exams</Button>} /> :
        <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <Panel title="Items" pad={false}><ul className="divide-y divide-line">{lines.map((l) => <li key={l.productId} className="flex flex-wrap items-center gap-3 px-5 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{l.p.title}</p><p className="text-[12px] text-ink-3">{academyOf(l.p.academyId).name} · {usd0(l.p.price)} each</p></div><label className="sr-only" htmlFor={`q-${l.productId}`}>Quantity</label><TextInput id={`q-${l.productId}`} type="number" min={1} value={l.qty} onChange={(e) => c.setCart((cs) => cs.map((x) => (x.productId === l.productId ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} className="w-20" /><b className="w-20 text-end tabular">{usd0(l.qty * l.p.price)}</b><Button size="sm" variant="ghost" onClick={() => c.setCart((cs) => cs.filter((x) => x.productId !== l.productId))}>Remove</Button></li>)}</ul></Panel>
            <Panel title="Payment method"><RadioGroup name="pm" value={method} onChange={setMethod} options={[{ value: 'card', label: 'Company card on file ···· 4417 (simulated)' }, { value: 'invoice', label: 'Bank transfer — pay by invoice within 30 days' }]} /><p className="mt-2 text-[12px] text-ink-3">Card details are masked and never shown in full. Invoice orders are held as “Awaiting payment”.</p></Panel>
          </div>
          <Panel title="Summary"><dl className="space-y-1.5 text-[14px]"><div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular">{usd0(sub)}</dd></div><div className="flex justify-between"><dt>Discounts</dt><dd className="tabular">{usd0(0)}</dd></div><div className="flex justify-between"><dt>{VAT_NOTE}</dt><dd className="tabular">{usd0(tax)}</dd></div><div className="flex justify-between border-t border-line pt-2 text-[16px] font-semibold"><dt>Total (USD)</dt><dd className="tabular">{usd0(sub + tax)}</dd></div></dl>
            <p className="mt-2 text-[12px] text-ink-3">Billed to {c.org.legal} · VAT ID {c.org.taxId}</p><Button className="mt-4 w-full" loading={busy} disabled={c.orgMode === 'pending'} onClick={place}>Place order</Button>{c.orgMode === 'pending' && <p className="mt-2 text-[12px] text-warning-700">Available after verification.</p>}</Panel>
        </div>}
    </div>
  );
}

/* ======================= 23–24 · Purchases ======================= */
export function Purchases() {
  const c = useCo(); const { can } = usePerm();
  if (!can('buy') && !can('fin.view')) return <NoAccess what="Purchase history" />;
  if (c.dataMode === 'error') return <LoadError what="purchases" />;
  const os = c.orders; const s = spend(os);
  const ent = (o: COrder) => { const i = inventory(c.units.filter((u) => u.orderId === o.id)); return o.status === 'Pending' ? 'Awaiting payment' : i.available === 0 && i.expired === 0 ? 'Fully assigned' : i.expired && !i.available ? 'Partly expired' : `${i.available} of ${o.qty} available`; };
  return (
    <div>
      <PageHead title="Purchase history" description="All amounts in USD. No currency conversion is applied." actions={<Can perm="buy" leftIcon="cart" onClick={() => c.go({ page: 'market' })}>Buy exams</Can>} />
      {!os.length ? <EmptyState icon="receipt" title="No purchases yet" body="Exams you buy for employees appear here." action={can('buy') ? <Button onClick={() => c.go({ page: 'market' })}>Browse the marketplace</Button> : undefined} /> : <>
        <div className="mb-4 grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4"><Kpi label="Orders" value={s.orders} icon="receipt" /><Kpi label="Paid (incl. VAT)" value={usd0(s.paidTotal)} icon="check-circle" tone="success" hint={`${s.paidCount} orders`} /><Kpi label="Pending payment" value={usd0(s.pendingTotal)} icon="clock" tone="warning" hint={`${s.pendingCount} order`} /><Kpi label="Units purchased" value={os.reduce((a, o) => a + o.qty, 0)} icon="layers" tone="neutral" /></div>
        <Panel pad={false}><div className="hidden md:block"><TableWrap label="Purchase history"><thead><tr><Th>Order ID</Th><Th>Date</Th><Th>Academy</Th><Th>Product</Th><Th className="text-end">Qty</Th><Th className="text-end">Unit price</Th><Th className="text-end">Total</Th><Th>Currency</Th><Th>Payment</Th><Th>Entitlements</Th><Th><span className="sr-only">Action</span></Th></tr></thead>
          <tbody>{os.map((o) => <tr key={o.id}><Td><Id>{o.id}</Id></Td><Td className="whitespace-nowrap">{fmtD(o.at)}</Td><Td>{academyOf(productOf(o.productId).academyId).name}</Td><Td>{short(o.productId)}</Td><Td className="text-end tabular">{o.qty}</Td><Td className="text-end tabular">{usd0(o.unit)}</Td><Td className="text-end tabular">{usd0(o.total)}</Td><Td>USD</Td><Td><Badge tone={o.status === 'Paid' ? 'success' : o.status === 'Pending' ? 'warning' : 'error'} dot>{o.status}</Badge></Td><Td className="whitespace-nowrap text-[13px]">{ent(o)}</Td><Td className="text-end"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'purchase', id: o.id })}>View</Button></Td></tr>)}</tbody>
          <tfoot><tr><Td className="font-semibold">Totals</Td><Td /><Td /><Td /><Td className="text-end font-semibold tabular">{os.reduce((a, o) => a + o.qty, 0)}</Td><Td /><Td className="text-end font-semibold tabular">{usd0(s.all)}</Td><Td>USD</Td><Td colSpan={3} className="text-[12px] text-ink-3">{usd0(s.paidTotal)} paid + {usd0(s.pendingTotal)} pending</Td></tr></tfoot></TableWrap></div>
          <ul className="divide-y divide-line md:hidden">{os.map((o) => <li key={o.id} className="p-4"><div className="flex items-start justify-between gap-2"><button onClick={() => c.go({ page: 'purchase', id: o.id })} className={cx('text-start font-medium hover:underline cursor-pointer', focusRing)}>{o.qty} × {short(o.productId)}</button><Badge tone={o.status === 'Paid' ? 'success' : 'warning'} dot>{o.status}</Badge></div><p className="mt-1 text-[12px] text-ink-3"><Id>{o.id}</Id> · {fmtD(o.at)} · {usd0(o.total)} USD · {ent(o)}</p></li>)}</ul></Panel>
      </>}
    </div>
  );
}
export function PurchaseDetails({ id }: { id?: string }) {
  const c = useCo(); const { can } = usePerm(); const o = c.orders.find((x) => x.id === id);
  if (!can('buy') && !can('fin.view')) return <NoAccess what="Purchase details" />;
  if (!o) return <EmptyState icon="receipt" title="Order not found" action={<Button onClick={() => c.go({ page: 'purchases' })}>Purchases</Button>} />;
  const p = productOf(o.productId); const v = academyOf(p.academyId); const i = inventory(c.units.filter((u) => u.orderId === o.id));
  const tl = [{ at: o.at, t: `Order placed by ${o.buyer}`, ic: 'cart' as const }, ...(o.status === 'Paid' ? [{ at: o.at, t: `Payment confirmed · ${o.txn}`, ic: 'check-circle' as const }, { at: o.at, t: `${o.qty} entitlements added to the inventory`, ic: 'layers' as const }] : [{ at: o.at, t: `Invoice ${o.invoice} issued · due ${fmtD(o.due)}`, ic: 'file' as const }, { at: o.at, t: 'Entitlements held until payment is received', ic: 'clock' as const }])];
  return (
    <div>
      <PageHead back={{ label: 'Purchases', onClick: () => c.go({ page: 'purchases' }) }} title={`Order ${o.id}`} meta={<Badge tone={o.status === 'Paid' ? 'success' : 'warning'} dot>{o.status}</Badge>} description={`${fmtD(o.at)} · ${p.title}`} actions={can('fin.view') ? <Button variant="outline" leftIcon="file" onClick={() => c.go({ page: 'invoice', id: o.invoice })}>Invoice {o.invoice}</Button> : undefined} />
      <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Panel title="Order information"><DList rows={[['Order ID', o.id], ['Placed', fmtD(o.at)], ['Buyer', o.buyer], ['Payment method', o.method], ['Payment status', o.status], ['Transaction reference', o.txn], ['Invoice reference', o.invoice], ['Assignment window ends', fmtD(o.window)]]} /></Panel>
          <Panel title="Product and Academy"><DList rows={[['Product', p.title], ['Academy', v.name], ['Included exam', `${c.units.find((u) => u.orderId === o.id)?.version.id ?? '—'} v${c.units.find((u) => u.orderId === o.id)?.version.v ?? 1} (pinned at purchase)`], ['Employee access', `${p.accessDays} days from assignment · ${p.attempts} attempts`]]} /></Panel>
          <Panel title="Purchase timeline"><ol className="space-y-3">{tl.map((x, k) => <li key={k} className="flex gap-3"><Icon name={x.ic} size={16} className="mt-0.5 text-brand-dark" /><div><p className="text-[14px]">{x.t}</p><p className="text-[12px] text-ink-3">{fmtD(x.at)} · {x.at.slice(11, 16)}</p></div></li>)}</ol></Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Pricing breakdown"><dl className="space-y-1.5 text-[14px]"><div className="flex justify-between"><dt>{o.qty} × {usd0(o.unit)}</dt><dd className="tabular">{usd0(o.subtotal)}</dd></div><div className="flex justify-between"><dt>Discounts</dt><dd className="tabular">{usd0(0)}</dd></div><div className="flex justify-between"><dt>{VAT_NOTE}</dt><dd className="tabular">{usd0(o.tax)}</dd></div><div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Total (USD)</dt><dd className="tabular">{usd0(o.total)}</dd></div></dl></Panel>
          <Panel title="Entitlement availability" actions={<Button size="sm" variant="ghost" onClick={() => c.go({ page: 'entitlements', filter: { order: o.id } })}>View units</Button>}><DList cols={1} rows={[['Purchased', String(i.purchased)], ['Assigned', `${i.assigned} (${i.used} started or finished)`], ['Available', String(i.available)], ['Expired unassigned', String(i.expired)], ...(i.awaiting ? [['Awaiting payment', String(i.awaiting)] as [string, string]] : [])]} /></Panel>
        </div>
      </div>
    </div>
  );
}

/* ======================= 25–26 · Entitlements ======================= */
export function Entitlements() {
  const c = useCo(); const { can } = usePerm(); const f0 = c.route.filter ?? {};
  const [prod, setProd] = useState(''); const [vend, setVend] = useState(''); const [st, setSt] = useState(f0.status ?? ''); const [order] = useState(f0.order ?? ''); const [pd, setPd] = useState(''); const [ex, setEx] = useState('');
  if (!can('buy') && !can('assign') && !can('fin.view')) return <NoAccess what="The entitlement inventory" />;
  const all = c.units.filter((u) => !order || u.orderId === order); const inv = inventory(all);
  const rows = all.filter((u) => { const o = c.orders.find((x) => x.id === u.orderId)!; return (!prod || u.productId === prod) && (!vend || productOf(u.productId).academyId === vend) && (!st || u.status === st) && (!pd || o.at.slice(0, 4) === pd) && (!ex || (ex === 'soon' ? u.expires <= addDays(TODAY, 90) && u.expires >= TODAY : ex === 'past' ? u.expires < TODAY : u.expires > addDays(TODAY, 90))); });
  const products = [...new Set(c.units.map((u) => u.productId))];
  return (
    <div>
      <PageHead title="Entitlement inventory" description="Each purchased unit is one employee’s access. Entitlements are separate from membership: removing an employee returns an unused unit, while started or finished units stay with the attempt." actions={<Can perm="assign" leftIcon="clipboard" onClick={() => c.go({ page: 'assign', step: 0 })}>Assign exams</Can>} />
      {!c.units.length ? <EmptyState icon="layers" title="No entitlements" body="Buy exams to add entitlements." /> : <>
        {inv.available === 0 && inv.purchased > 0 && <div className="mb-4"><Alert tone="warning" title="All entitlements are used up" action={can('buy') ? <Button size="sm" onClick={() => c.go({ page: 'market' })}>Buy more</Button> : undefined}>No units are available to assign. Buy more or wait for pending payments.</Alert></div>}
        <div className="mb-4 grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-3 xl:grid-cols-6"><Kpi label="Purchased" value={inv.purchased} icon="layers" /><Kpi label="Assigned" value={inv.assigned} icon="clipboard" tone="brand" /><Kpi label="Used" value={inv.used} icon="check-circle" tone="neutral" hint="Attempt started or done" /><Kpi label="Available" value={inv.available} icon="plus" tone="success" /><Kpi label="Expired" value={inv.expired} icon="x-circle" tone="error" hint="Never assigned" /><Kpi label="Awaiting payment" value={inv.awaiting} icon="clock" tone="warning" /></div>
        <Panel pad={false}>
          <div className="grid gap-2 border-b border-line p-4 [&>*]:min-w-0 sm:grid-cols-3 lg:grid-cols-6">
            <Select id="i-p" value={prod} onChange={setProd} placeholder="Product / exam" options={[{ value: '', label: 'All products' }, ...products.map((p) => ({ value: p, label: short(p) }))]} />
            <Select id="i-v" value={vend} onChange={setVend} placeholder="Academy" options={[{ value: '', label: 'All Academies' }, ...[...new Set(products.map((p) => productOf(p).academyId))].map((v) => ({ value: v, label: academyOf(v).name }))]} />
            <Select id="i-s" value={st} onChange={setSt} placeholder="Status" options={[{ value: '', label: 'Any status' }, ...['Available', 'Assigned', 'In use', 'Used', 'Expired', 'Awaiting payment'].map((x) => ({ value: x, label: x }))]} />
            <Select id="i-d" value={pd} onChange={setPd} placeholder="Purchase date" options={[{ value: '', label: 'Any purchase date' }, { value: '2026', label: 'Bought in 2026' }, { value: '2025', label: 'Bought in 2025' }]} />
            <Select id="i-e" value={ex} onChange={setEx} placeholder="Expiration" options={[{ value: '', label: 'Any expiration' }, { value: 'soon', label: 'Expires within 90 days' }, { value: 'later', label: 'Expires later' }, { value: 'past', label: 'Already expired' }]} />
            {order && <p className="self-center text-[13px] text-ink-3">Order {order}</p>}
          </div>
          <p className="px-4 py-2 text-[13px] text-ink-3" aria-live="polite">{rows.length} units</p>
          <div className="hidden md:block"><TableWrap label="Entitlement units"><thead><tr><Th>Entitlement</Th><Th>Product</Th><Th>Exam version</Th><Th>Order</Th><Th>Assigned to</Th><Th>Assign by</Th><Th>Status</Th><Th><span className="sr-only">Action</span></Th></tr></thead>
            <tbody>{rows.map((u) => { const a = c.assignments.find((x) => x.id === u.assignmentId); const m = a && c.members.find((x) => x.id === a.memberId); return <tr key={u.id}><Td><Id>{u.id}</Id></Td><Td>{short(u.productId)}</Td><Td className="whitespace-nowrap">{u.version.id} v{u.version.v}</Td><Td><Id>{u.orderId}</Id></Td><Td>{m ? nameOf(m) : '—'}</Td><Td className="whitespace-nowrap">{fmtD(u.expires)}</Td><Td><UnitBadge s={u.status} /></Td><Td className="text-end"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'entitlement', id: u.id })}>View</Button></Td></tr>; })}</tbody></TableWrap></div>
          <ul className="divide-y divide-line md:hidden">{rows.map((u) => <li key={u.id} className="flex items-center justify-between gap-2 p-4"><div><button onClick={() => c.go({ page: 'entitlement', id: u.id })} className={cx('text-start font-medium hover:underline cursor-pointer', focusRing)}>{short(u.productId)}</button><p className="text-[12px] text-ink-3"><Id>{u.id}</Id> · assign by {fmtD(u.expires)}</p></div><UnitBadge s={u.status} /></li>)}</ul>
        </Panel>
        <p className="mt-3 text-[12px] text-ink-3">{ASSIGN_WINDOW_NOTE}</p>
      </>}
    </div>
  );
}
export function EntitlementDetails({ id }: { id?: string }) {
  const c = useCo(); const u = c.units.find((x) => x.id === id);
  if (!u) return <EmptyState icon="layers" title="Entitlement not found" action={<Button onClick={() => c.go({ page: 'entitlements' })}>Inventory</Button>} />;
  const a = c.assignments.find((x) => x.id === u.assignmentId); const m = a && c.members.find((x) => x.id === a.memberId); const o = c.orders.find((x) => x.id === u.orderId)!;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead back={{ label: 'Entitlement inventory', onClick: () => c.go({ page: 'entitlements' }) }} title={u.id} meta={<UnitBadge s={u.status} />} description={productOf(u.productId).title} />
      <Panel><DList rows={[['Entitlement reference', u.id], ['Related purchase', <button key="o" className="text-brand-dark hover:underline cursor-pointer" onClick={() => c.go({ page: 'purchase', id: o.id })}>{o.id} · {fmtD(o.at)}</button>], ['Product', productOf(u.productId).title], ['Included published exam version', `${u.version.id} v${u.version.v}`], ['Assigned employee', m ? nameOf(m) : 'Not assigned'], ['Assignment', a ? <button key="a" className="text-brand-dark hover:underline cursor-pointer" onClick={() => c.go({ page: 'assignment', id: a.id })}>{a.id}</button> : '—'], ['Assignment date', a ? fmtD(a.assigned) : '—'], ['Expiration date', a ? `Access until ${fmtD(a.accessEnd)}` : `Assign by ${fmtD(u.expires)}`], ['Usage status', a ? <AssignBadge key="s" s={a.status} /> : u.status], ['Candidate entitlement', a?.entId ? `${a.entId} (in the employee’s Candidate Portal)` : '—']]} />
        <p className="mt-4 text-[12px] text-ink-3">{u.status === 'Awaiting payment' ? 'This unit becomes assignable when the invoice is paid.' : u.status === 'Expired' ? 'Expired units can’t be assigned again.' : u.status === 'Used' || u.status === 'In use' ? 'The attempt is linked to the employee and this unit; it can’t be transferred to someone else.' : 'An assigned unit that hasn’t been started can be revoked, which returns it to the pool.'}</p></Panel>
    </div>
  );
}

/* ======================= 45 · Finance & billing ======================= */
type FTab = 'overview' | 'transactions' | 'invoices' | 'billing';
export function Finance() {
  const c = useCo(); const { can } = usePerm(); const [tab, setTab] = useState<FTab>((c.route.tab as FTab) ?? 'overview'); const [b, setB] = useState({ contact: 'Sanne Visser · finance@harbor-logistics.example', address: c.org.address, tax: c.org.taxId, currency: 'USD', po: 'PO required for orders above $1,000' }); const [edit, setEdit] = useState(false);
  if (!can('fin.view')) return <NoAccess what="Finance & billing" need="View purchases & invoices" />;
  const s = spend(c.orders); const av = availableValue(c.units);
  return (
    <div>
      <PageHead title="Finance & billing" description="Harbor’s purchases, payments and invoices in USD. Academy earnings and VCS commission aren’t part of corporate billing and aren’t shown." />
      <TabStrip label="Finance sections" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'wallet' }, { value: 'transactions', label: 'Transactions', icon: 'receipt', count: c.orders.length }, { value: 'invoices', label: 'Invoices', icon: 'file', count: c.orders.length }, { value: 'billing', label: 'Billing settings', icon: 'settings' }]} />
      <div className="mt-4">
        {tab === 'overview' && <>
          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-3 xl:grid-cols-6"><Kpi label="Total purchases" value={s.orders} icon="receipt" /><Kpi label="Total spending (paid)" value={usd0(s.paidTotal)} icon="wallet" hint={`${usd0(s.paidNet)} + ${usd0(s.paidTax)} VAT`} /><Kpi label="Pending payments" value={usd0(s.pendingTotal)} icon="clock" tone="warning" hint={`${s.pendingCount} invoice`} /><Kpi label="Completed payments" value={s.paidCount} icon="check-circle" tone="success" /><Kpi label="Available entitlement value" value={usd0(av)} icon="layers" tone="neutral" hint="List price, excl. VAT" /><Kpi label="Currency" value="USD" icon="banknote" tone="neutral" hint="All orders in one currency" /></div>
          <Panel className="mt-4" title="Recent purchases" pad={false}><ul className="divide-y divide-line">{c.orders.slice(0, 4).map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><span><button className={cx('font-medium hover:underline cursor-pointer', focusRing)} onClick={() => c.go({ page: 'purchase', id: o.id })}>{o.qty} × {short(o.productId)}</button><span className="block text-[12px] text-ink-3">{o.id} · {fmtD(o.at)}</span></span><span className="flex items-center gap-3"><b className="tabular">{usd0(o.total)}</b><Badge tone={o.status === 'Paid' ? 'success' : 'warning'} dot>{o.status}</Badge></span></li>)}</ul></Panel>
          <p className="mt-3 text-[12px] text-ink-3">Reconciliation: total of all orders {usd0(s.all)} = paid {usd0(s.paidTotal)} + pending {usd0(s.pendingTotal)}.</p>
        </>}
        {tab === 'transactions' && <Panel pad={false}><TableWrap label="Transactions"><thead><tr><Th>Transaction</Th><Th>Order ID</Th><Th>Academy</Th><Th>Product</Th><Th className="text-end">Amount</Th><Th>Currency</Th><Th>Payment status</Th><Th>Date</Th></tr></thead><tbody>{c.orders.map((o) => <tr key={o.id}><Td><Id>{o.txn}</Id></Td><Td><Id>{o.id}</Id></Td><Td>{academyOf(productOf(o.productId).academyId).name}</Td><Td>{short(o.productId)}</Td><Td className="text-end tabular">{usd0(o.total)}</Td><Td>USD</Td><Td><Badge tone={o.status === 'Paid' ? 'success' : 'warning'} dot>{o.status}</Badge></Td><Td className="whitespace-nowrap">{fmtD(o.at)}</Td></tr>)}</tbody></TableWrap></Panel>}
        {tab === 'invoices' && <Panel pad={false}><ul className="divide-y divide-line">{c.orders.map((o) => <li key={o.invoice} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><span><span className="font-medium">{o.invoice}</span><span className="block text-[12px] text-ink-3">{fmtD(o.at)} · {o.id} · {o.status === 'Pending' ? `due ${fmtD(o.due)}` : 'paid'}</span></span><span className="flex items-center gap-2"><b className="tabular">{usd0(o.total)}</b><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'invoice', id: o.invoice })}>Preview</Button><Button size="sm" variant="ghost" leftIcon="download" onClick={() => c.toast({ tone: 'info', title: `${o.invoice}.pdf download simulated`, body: 'Prototype — no file was created.' })}>PDF</Button></span></li>)}</ul></Panel>}
        {tab === 'billing' && <Panel title="Billing settings" actions={can('fin.manage') ? <Button size="sm" variant="outline" onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</Button> : undefined}>
          {edit ? <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2"><Field2 label="Billing contact" htmlFor="b-c"><TextInput id="b-c" value={b.contact} onChange={(e) => setB({ ...b, contact: e.target.value })} /></Field2><Field2 label="Tax / VAT ID" htmlFor="b-t"><TextInput id="b-t" value={b.tax} onChange={(e) => setB({ ...b, tax: e.target.value })} /></Field2><div className="sm:col-span-2"><Field2 label="Billing address" htmlFor="b-a"><Textarea id="b-a" rows={2} value={b.address} onChange={(e) => setB({ ...b, address: e.target.value })} /></Field2></div><Field2 label="Preferred currency" htmlFor="b-cur" hint="The marketplace currently sells in USD only."><Select id="b-cur" value={b.currency} onChange={(x) => setB({ ...b, currency: x })} options={[{ value: 'USD', label: 'USD — US dollar' }]} /></Field2><Field2 label="Purchase order rule" htmlFor="b-po"><TextInput id="b-po" value={b.po} onChange={(e) => setB({ ...b, po: e.target.value })} /></Field2></div>
            : <DList rows={[['Organization', c.org.legal], ['Billing contact', b.contact], ['Billing address', b.address], ['Tax information', `VAT ID ${b.tax}`], ['Preferred currency', `${b.currency} (only supported currency)`], ['Payment methods', 'Company card ···· 4417 · Bank transfer'], ['Purchase order rule', b.po]]} />}
          <p className="mt-3 text-[12px] text-ink-3">Bank and card details are masked. The prototype doesn’t process payments or bank transactions.</p></Panel>}
      </div>
    </div>
  );
}
export function InvoicePreview({ id }: { id?: string }) {
  const c = useCo(); const { can } = usePerm(); const o = c.orders.find((x) => x.invoice === id);
  if (!can('fin.view')) return <NoAccess what="Invoices" />;
  if (!o) return <EmptyState icon="file" title="Invoice not found" action={<Button onClick={() => c.go({ page: 'finance', tab: 'invoices' })}>Invoices</Button>} />;
  const p = productOf(o.productId);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead back={{ label: 'Invoices', onClick: () => c.go({ page: 'finance', tab: 'invoices' }) }} title={`Invoice ${o.invoice}`} meta={<Badge tone={o.status === 'Paid' ? 'success' : 'warning'} dot>{o.status === 'Paid' ? 'Paid' : 'Due'}</Badge>} actions={<Button leftIcon="download" onClick={() => c.toast({ tone: 'info', title: 'PDF download simulated', body: 'Prototype — no file was created.' })}>Download PDF</Button>} />
      <article className="rounded-card border border-line bg-surface p-6 shadow-card md:p-8">
        <div className="flex flex-wrap justify-between gap-4"><div><p className="text-[18px] font-bold text-brand-dark">VCS</p><p className="text-[12px] text-ink-3">Vendor Certification Simulator · marketplace operator (sample)</p></div><div className="text-end text-[13px]"><p className="font-semibold">{o.invoice}</p><p>Issued {fmtD(o.at)}</p>{o.due && <p>Due {fmtD(o.due)}</p>}</div></div>
        <div className="mt-6 grid gap-4 text-[13px] sm:grid-cols-2"><div><p className="text-ink-3">Bill to</p><p className="font-semibold">{c.org.legal}</p><p>{c.org.address}</p><p>VAT ID {c.org.taxId}</p></div><div><p className="text-ink-3">Order</p><p>{o.id} · {o.method}</p><p>Seller of record for the exam content: {academyOf(p.academyId).name}</p></div></div>
        <div className="mt-6 overflow-x-auto"><table className="w-full min-w-[480px] text-[13px]"><thead><tr className="border-b border-line text-start text-ink-3"><th className="py-2 text-start font-medium">Description</th><th className="py-2 text-end font-medium">Qty</th><th className="py-2 text-end font-medium">Unit</th><th className="py-2 text-end font-medium">Amount</th></tr></thead><tbody><tr className="border-b border-line/70"><td className="py-2">{p.title} — employee entitlement</td><td className="py-2 text-end">{o.qty}</td><td className="py-2 text-end">{usd0(o.unit)}</td><td className="py-2 text-end">{usd0(o.subtotal)}</td></tr></tbody>
          <tfoot><tr><td colSpan={3} className="pt-3 text-end">Subtotal</td><td className="pt-3 text-end">{usd0(o.subtotal)}</td></tr><tr><td colSpan={3} className="text-end">{VAT_NOTE}</td><td className="text-end">{usd0(o.tax)}</td></tr><tr className="font-semibold"><td colSpan={3} className="pt-1 text-end">Total USD</td><td className="pt-1 text-end">{usd0(o.total)}</td></tr></tfoot></table></div>
        <p className="mt-6 text-[11px] text-ink-3">Sample invoice for the prototype. It isn’t a tax document and no payment was processed.</p>
      </article>
    </div>
  );
}
void ORDERS0;
