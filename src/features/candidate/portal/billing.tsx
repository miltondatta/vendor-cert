/* VCS · M12 · Purchase history, purchase details, invoices and subscription & billing. The candidate's own orders only. No real payments. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, SearchField, Select, cx, type Tone } from '@/components/ui';
import { ConfirmDialog, TabStrip } from '@/features/admin/core/kit';
import { PLANS, REFUND_NOTE, SUB_INVOICES, SUBSCRIPTION, TODAY, fmtD, fmtDT, productOf, statusOf, usd0, academyOf, type Order } from '@/data/domain/candidate';
import { Bar, DList, LoadError, PageHead, Panel, SampleTag, useCp, useLoading } from '@/features/candidate/portal/kit';

const PAY_TONE: Record<Order['status'], Tone> = { Paid: 'success', Free: 'brand', Refunded: 'neutral', Pending: 'warning', Failed: 'error' };
function accessOf(o: Order, ents: ReturnType<typeof useCp>['ents']) {
  if (o.status === 'Refunded' || o.status === 'Failed') return { label: 'No access', tone: 'neutral' as Tone };
  const e = ents.find((x) => x.orderId === o.id); if (!e) return { label: 'No access', tone: 'neutral' as Tone };
  const s = statusOf(e); return s === 'Expired' ? { label: 'Expired', tone: 'error' as Tone } : { label: 'Active', tone: 'success' as Tone };
}

/* ======================= 31 · Purchase history ======================= */
export function PurchaseHistory() {
  const { orders, ents, go, dataMode, cid } = useCp();
  const loading = useLoading('ph');
  const [tab, setTab] = useState<'orders' | 'invoices'>('orders');
  const [q, setQ] = useState(''); const [st, setSt] = useState('');
  if (dataMode === 'error') return <><PageHead title="Purchase History" /><LoadError what="your purchases" /></>;
  const list = orders.filter((o) => (!st || o.status === st) && (!q || `${o.id} ${o.lines.map((l) => productOf(l.productId).title).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const subInv = dataMode === 'empty' ? [] : SUB_INVOICES[cid];
  const invoices = [...orders.filter((o) => o.invoice).map((o) => ({ id: o.invoice!, at: o.at.slice(0, 10), what: productOf(o.lines[0].productId).title, amount: o.total, status: o.status, go: () => go({ page: 'invoice', id: o.invoice }) })), ...subInv.map((i) => ({ id: i.id, at: i.at, what: `Practice Plus subscription · ${i.period}`, amount: i.amount, status: i.status as Order['status'], go: () => go({ page: 'invoice', id: i.id }) }))].sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <div>
      <PageHead title="Purchase History" meta={<SampleTag />} description="Your own orders, access and invoices. Amounts are in USD, the currency you paid in." />
      <div className="mb-4"><TabStrip label="Purchase views" value={tab} onChange={setTab} tabs={[{ value: 'orders', label: 'Orders', count: orders.length, icon: 'receipt' }, { value: 'invoices', label: 'Invoices', count: invoices.length, icon: 'file' }]} /></div>
      {tab === 'orders' && (!orders.length ? <EmptyState icon="receipt" title="No purchases yet" body="Exams you buy appear here with their invoice and access status." action={<Button onClick={() => go({ page: 'explore' })}>Explore Exams</Button>} /> : <>
        <div className="mb-3 flex flex-wrap gap-2"><SearchField value={q} onChange={setQ} placeholder="Search order ID or product" className="w-full sm:w-72" /><div className="w-full sm:w-48"><label htmlFor="ph-st" className="sr-only">Payment status</label><Select id="ph-st" value={st} onChange={setSt} options={[{ value: '', label: 'All payment statuses' }, ...(['Paid', 'Free', 'Refunded'] as const).map((x) => ({ value: x, label: x }))]} /></div></div>
        <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><table className="w-full min-w-[960px] text-[14px]"><caption className="sr-only">Orders</caption><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Order ID', 'Date', 'Product', 'Academy', 'Amount', 'Currency', 'Payment status', 'Access status'].map((h) => <th key={h} scope="col" className={cx('px-4 py-2.5 font-semibold', h === 'Amount' ? 'text-end' : 'text-start')}>{h}</th>)}<th scope="col" className="px-4 py-2.5 text-end font-semibold">Action</th></tr></thead>
          <tbody>{loading ? <tr><td colSpan={9} className="px-4 py-6 text-center text-ink-3">Loading orders…</td></tr> : list.length ? list.map((o) => { const p = productOf(o.lines[0].productId); const acc = accessOf(o, ents); return <tr key={o.id} className="border-b border-line/70 last:border-0 hover:bg-surface-2/60"><td className="px-4 py-2.5 font-mono text-[13px]">{o.id}</td><td className="px-4 py-2.5">{fmtD(o.at)}</td><td className="px-4 py-2.5 font-medium">{p.title}</td><td className="px-4 py-2.5 text-ink-2">{academyOf(p.academyId).name}</td><td className="px-4 py-2.5 text-end tabular">{o.total.toFixed(2)}</td><td className="px-4 py-2.5">USD</td><td className="px-4 py-2.5"><Badge tone={PAY_TONE[o.status]} dot>{o.status}</Badge></td><td className="px-4 py-2.5"><Badge tone={acc.tone}>{acc.label}</Badge></td><td className="px-4 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'purchase', id: o.id })}>View</Button></td></tr>; })
            : <tr><td colSpan={9}><EmptyState compact icon="search" title="No orders match" action={<Button size="sm" variant="outline" onClick={() => { setQ(''); setSt(''); }}>Clear filters</Button>} /></td></tr>}</tbody></table></div>
        <p className="mt-2 text-[12px] text-ink-3">Exams included in a subscription allowance don’t create an order. They’re listed under Subscription & Billing.</p>
      </>)}
      {tab === 'invoices' && (!invoices.length ? <EmptyState icon="file" title="No invoices yet" /> : <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><table className="w-full min-w-[720px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Invoice', 'Date', 'For', 'Amount (USD)', 'Status'].map((h) => <th key={h} scope="col" className={cx('px-4 py-2.5 font-semibold', h.startsWith('Amount') ? 'text-end' : 'text-start')}>{h}</th>)}<th scope="col" className="px-4 py-2.5 text-end font-semibold">Action</th></tr></thead>
        <tbody>{invoices.map((i) => <tr key={i.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2.5 font-mono text-[13px]">{i.id}</td><td className="px-4 py-2.5">{fmtD(i.at)}</td><td className="px-4 py-2.5">{i.what}</td><td className="px-4 py-2.5 text-end tabular">{i.amount.toFixed(2)}</td><td className="px-4 py-2.5"><Badge tone={PAY_TONE[i.status]}>{i.status}</Badge></td><td className="px-4 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={i.go}>Preview</Button></td></tr>)}</tbody></table></div>)}
    </div>
  );
}

/* ======================= 32 · Purchase details ======================= */
export function PurchaseDetails({ id }: { id?: string }) {
  const { orders, ents, go, toast } = useCp();
  const o = orders.find((x) => x.id === id);
  const [refund, setRefund] = useState(false);
  if (!o) return <><PageHead title="Order not found" back={{ label: 'Purchase History', onClick: () => go({ page: 'purchases' }) }} /><EmptyState icon="receipt" title="This order isn’t in your account" body="You can only see your own orders." action={<Button onClick={() => go({ page: 'purchases' })}>Back to purchases</Button>} /></>;
  const p = productOf(o.lines[0].productId); const e = ents.find((x) => x.orderId === o.id); const acc = accessOf(o, ents);
  const refundable = o.status === 'Paid' && e && !e.history.length && (Date.parse(TODAY) - Date.parse(o.at.slice(0, 10))) / 864e5 <= 14;
  return (
    <div>
      <PageHead back={{ label: 'Purchase History', onClick: () => go({ page: 'purchases' }) }} title={`Order ${o.id}`} meta={<Badge tone={PAY_TONE[o.status]} dot>{o.status}</Badge>} description={`Placed ${fmtDT(o.at)}`}
        actions={<>{o.invoice && <Button variant="outline" leftIcon="file" onClick={() => go({ page: 'invoice', id: o.invoice })}>Invoice</Button>}{refundable && <Button variant="ghost" onClick={() => setRefund(true)}>Request refund</Button>}</>} />
      {REFUND_NOTE[o.id] && <div className="mb-4"><Alert tone="info" title="Refunded">{REFUND_NOTE[o.id]}</Alert></div>}
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Panel title="Product"><DList rows={[['Product', <button key="p" className="text-start text-brand-dark hover:underline cursor-pointer" onClick={() => go({ page: 'product', id: p.id })}>{p.title}</button>], ['Academy', academyOf(p.academyId).name], ['Type', p.type], ['Quantity', o.lines[0].qty]]} /></Panel>
          <Panel title="Entitlement">{e ? <DList rows={[['Entitlement', <button key="e" className="text-brand-dark hover:underline cursor-pointer" onClick={() => go({ page: 'exam', id: e.id })}>{e.id}</button>], ['Access status', <Badge key="a" tone={acc.tone}>{acc.label}</Badge>], ['Exam version', `${e.version.id} v${e.version.v} (kept for this purchase)`], ['Access period', `${fmtD(e.purchased)} – ${fmtD(e.expires)}`], ['Attempts', `${e.attempts} · ${e.history.length} used`]]} /> : <p className="text-[14px] text-ink-2">No active entitlement — {o.status === 'Refunded' ? 'access was removed when this order was refunded.' : 'access hasn’t been granted.'}</p>}</Panel>
        </div>
        <aside className="space-y-4">
          <Panel title="Payment">
            <dl className="space-y-1.5 text-[14px]"><div className="flex justify-between"><dt>Price</dt><dd className="tabular">{usd0(o.subtotal)}</dd></div>{o.discount > 0 && <div className="flex justify-between gap-3 text-success-700"><dt>Discount <span className="block text-[12px] text-ink-3">{o.discountNote}</span></dt><dd className="tabular">−{usd0(o.discount)}</dd></div>}<div className="flex justify-between gap-3"><dt>Tax <span className="block text-[12px] text-ink-3">{o.taxNote}</span></dt><dd className="tabular">{usd0(o.tax)}</dd></div><div className="flex justify-between border-t border-line pt-1.5 font-semibold"><dt>Total</dt><dd className="tabular">{usd0(o.total)}</dd></div></dl>
            <dl className="mt-3 space-y-1 border-t border-line pt-3 text-[13px]"><div className="flex justify-between gap-2"><dt className="text-ink-3">Currency</dt><dd>USD</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Method</dt><dd>{o.method}</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Transaction reference</dt><dd className="font-mono text-[12px]">{o.ref}</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Payment date</dt><dd>{fmtD(o.at)}</dd></div></dl>
            <p className="mt-3 text-[12px] text-ink-3">Card details are held by the payment provider. VCS only stores the last digits.</p>
          </Panel>
        </aside>
      </div>
      <ConfirmDialog open={refund} onClose={() => setRefund(false)} title="Request a refund?" icon="refresh" tone="warning" confirmLabel="Submit request" reason="required" reasonLabel="Why are you requesting a refund?" reasonHint="At least 10 characters."
        body={<>VCS reviews refund requests for <b>{p.title}</b>.</>} consequences={['If approved, access is removed and the attempts can’t be used.', 'Refunds go back to the original payment method.', 'This prototype doesn’t submit a real request or move any money.']}
        onConfirm={() => { setRefund(false); toast({ tone: 'success', title: 'Refund request recorded (simulated)', body: 'In the live service, support would reply within 2 business days.' }); }} />
    </div>
  );
}

/* ======================= 33 · Invoice preview ======================= */
export function InvoicePreview({ id }: { id?: string }) {
  const { orders, go, toast, profile, cid, dataMode } = useCp();
  const o = orders.find((x) => x.invoice === id); const sub = dataMode === 'empty' ? undefined : SUB_INVOICES[cid].find((x) => x.id === id);
  if (!o && !sub) return <><PageHead title="Invoice not found" back={{ label: 'Purchase History', onClick: () => go({ page: 'purchases' }) }} /><EmptyState icon="file" title="This invoice isn’t in your account" /></>;
  const lines = o ? o.lines.map((l) => ({ d: productOf(l.productId).title, v: academyOf(productOf(l.productId).academyId).name, amt: l.price })) : [{ d: `Practice Plus subscription — ${sub!.period}`, v: 'VCS platform', amt: sub!.amount }];
  const total = o ? o.total : sub!.amount;
  return (
    <div>
      <PageHead back={{ label: o ? `Order ${o.id}` : 'Purchase History', onClick: () => go(o ? { page: 'purchase', id: o.id } : { page: 'purchases' }) }} title={`Invoice ${id}`} meta={<SampleTag label="Preview — not a tax document" />}
        actions={<><Button variant="outline" leftIcon="file" onClick={() => toast({ tone: 'info', title: 'Print simulated', body: 'Your browser’s print dialog would open here.' })}>Print</Button><Button leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Download simulated', body: `${id}.pdf — no file was generated in this prototype.` })}>Download PDF</Button></>} />
      <div className="mx-auto max-w-3xl rounded-card border border-line bg-white p-6 shadow-card md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5"><div><p className="flex items-center gap-2 text-[18px] font-semibold"><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white"><Icon name="badge-check" size={16} /></span>VCS Marketplace</p><p className="mt-1 text-[12px] text-ink-3">Vendor Certification Simulator · sample billing address</p></div><div className="text-end text-[13px]"><p className="text-[20px] font-semibold">Invoice</p><p className="font-mono">{id}</p><p className="text-ink-3">Issued {fmtD(o ? o.at : sub!.at)}</p></div></div>
        <div className="grid gap-4 py-5 text-[13px] sm:grid-cols-2"><div><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Billed to</p><p className="mt-1 font-medium">{profile.first} {profile.last}</p><p>{profile.email}</p><p>{profile.country}</p></div><div className="sm:text-end"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Details</p>{o && <p className="mt-1">Order {o.id}</p>}<p>Status: {o ? o.status : sub!.status}</p><p>Currency: USD</p>{o && <p>Reference: <span className="font-mono">{o.ref}</span></p>}</div></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[440px] text-[14px]"><thead><tr className="border-b border-line text-[12px] text-ink-3"><th scope="col" className="py-2 text-start font-semibold">Description</th><th scope="col" className="py-2 text-start font-semibold">Seller</th><th scope="col" className="py-2 text-end font-semibold">Amount</th></tr></thead><tbody>{lines.map((l) => <tr key={l.d} className="border-b border-line/70"><td className="py-2.5 pe-3">{l.d}</td><td className="py-2.5 pe-3 text-ink-2">{l.v}</td><td className="py-2.5 text-end tabular">{usd0(l.amt)}</td></tr>)}</tbody></table></div>
        <dl className="ms-auto mt-4 max-w-xs space-y-1 text-[14px]">{o && o.discount > 0 && <div className="flex justify-between text-success-700"><dt>Discount</dt><dd className="tabular">−{usd0(o.discount)}</dd></div>}<div className="flex justify-between"><dt>Tax</dt><dd className="tabular">{usd0(o ? o.tax : 0)}</dd></div><div className="flex justify-between border-t border-line pt-1 text-[16px] font-semibold"><dt>Total</dt><dd className="tabular">{usd0(total)}</dd></div></dl>
        <p className="mt-6 border-t border-line pt-4 text-[12px] text-ink-3">Prototype preview. VCS doesn’t generate real invoices in this milestone. Tax shown: {o ? o.taxNote : 'No tax applies (Nigeria)'}.</p>
      </div>
    </div>
  );
}

/* ======================= 34 · Subscription & billing ======================= */
export function SubscriptionBilling() {
  const { plan, setPlan, ents, go, toast, cid, dataMode, orders } = useCp();
  const [change, setChange] = useState<null | (typeof PLANS)[number]>(null);
  const [cancel, setCancel] = useState(false);
  const cur = PLANS.find((p) => p.id === plan)!;
  const used = plan === 'free' ? 0 : SUBSCRIPTION.used; const included = ents.filter((e) => e.source === 'Subscription');
  const hist = dataMode === 'empty' ? [] : SUB_INVOICES[cid];
  return (
    <div>
      <PageHead title="Subscription & Billing" meta={<SampleTag />} description="Your VCS platform plan. You don’t need a subscription to buy exams." />
      <div className="mb-4 grid gap-3 md:grid-cols-3">{[['credit-card', 'Platform subscription', 'Optional plan for analytics and included question sets. Billed monthly by VCS.'], ['cart', 'Individual purchases', 'Exams you buy once from an Academy. Yours for their access period, with or without a plan.'], ['key', 'Academy-specific access', 'Access codes issued by an Academy (for example for a workshop). Not linked to your plan.']].map(([icon, t, b]) => <div key={t} className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="flex items-center gap-2 text-[14px] font-semibold"><Icon name={icon as 'key'} size={16} className="text-brand-dark" />{t}</p><p className="mt-1 text-[13px] text-ink-2">{b}</p></div>)}</div>
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Current plan" actions={<Badge tone={plan === 'free' ? 'neutral' : 'success'} dot>{plan === 'free' ? 'No subscription' : SUBSCRIPTION.status}</Badge>}>
          <p className="text-[22px] font-semibold">{cur.name} <span className="text-[14px] font-normal text-ink-2">{cur.price ? `${usd0(cur.price)} / month` : 'Free'}</span></p>
          <p className="text-[13px] text-ink-2">{cur.blurb}</p>
          {plan !== 'free' && <DList rows={[['Member since', fmtD(SUBSCRIPTION.since)], ['Renews on', fmtD(SUBSCRIPTION.renews)], ['Payment method', SUBSCRIPTION.method], ['Billing currency', 'USD']]} />}
          <ul className="mt-4 space-y-1.5 text-[14px]">{cur.benefits.map((b) => <li key={b} className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 text-success-700" />{b}</li>)}</ul>
          {plan !== 'free' && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => toast({ tone: 'info', title: 'Payment method is managed by the provider', body: 'In the live service this opens the provider’s secure page.' })}>Update payment method</Button><Button variant="ghost" onClick={() => setCancel(true)}>Cancel subscription</Button></div>}
        </Panel>
        <Panel title="Usage this month">
          <ul className="space-y-4 text-[14px]">
            <li><div className="flex justify-between"><span>Included question sets</span><span className="tabular">{used} of {cur.allowance} used · {Math.max(0, cur.allowance - used)} left</span></div><div className="mt-1"><Bar value={cur.allowance ? (used / cur.allowance) * 100 : 0} label="Question set allowance" /></div></li>
            {cur.limits.slice(0, 2).map(([k, v]) => <li key={k} className="flex justify-between gap-2"><span>{k}</span><span className="text-ink-2">{v}</span></li>)}
          </ul>
          {included.length > 0 && <div className="mt-4 border-t border-line pt-3"><p className="text-[13px] font-semibold">Included through your plan</p><ul className="mt-1 space-y-1 text-[13px]">{included.map((e) => <li key={e.id} className="flex justify-between gap-2"><button className="text-start text-brand-dark hover:underline cursor-pointer" onClick={() => go({ page: 'exam', id: e.id })}>{productOf(e.productId).title}</button><span className="text-ink-3">until {fmtD(e.expires)}</span></li>)}</ul><p className="mt-1 text-[12px] text-ink-3">Included sets stay available while your plan is active.</p></div>}
          <p className="mt-3 text-[12px] text-ink-3">{ents.filter((e) => e.source === 'Purchase').length} purchased exam{ents.filter((e) => e.source === 'Purchase').length === 1 ? '' : 's'} and {ents.filter((e) => e.source === 'Academy access code').length} Academy access code{ents.filter((e) => e.source === 'Academy access code').length === 1 ? '' : 's'} don’t depend on your plan.</p>
        </Panel>
      </div>
      <div className="mt-4"><Panel title="Compare plans"><div className="grid gap-3 md:grid-cols-3">{PLANS.map((p) => <div key={p.id} className={cx('flex flex-col rounded-card border p-4', p.id === plan ? 'border-brand bg-brand-50/40' : 'border-line')}>
        <p className="text-[16px] font-semibold">{p.name}</p><p className="text-[22px] font-semibold tabular">{p.price ? usd0(p.price) : 'Free'}<span className="text-[13px] font-normal text-ink-3">{p.price ? ' / month' : ''}</span></p><p className="mt-1 text-[13px] text-ink-2">{p.blurb}</p>
        <ul className="mt-3 space-y-1 text-[13px]">{p.limits.map(([k, v]) => <li key={k} className="flex justify-between gap-2"><span className="text-ink-3">{k}</span><span className="text-end">{v}</span></li>)}</ul>
        <div className="mt-auto pt-4">{p.id === plan ? <Badge tone="brand">Current plan</Badge> : <Button size="sm" variant={p.price > cur.price ? 'primary' : 'outline'} onClick={() => setChange(p)}>{p.price > cur.price ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}</Button>}</div></div>)}</div></Panel></div>
      <div className="mt-4"><Panel title="Billing history" pad={false}>{hist.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-4 py-2 text-start font-semibold">Invoice</th><th scope="col" className="px-4 py-2 text-start font-semibold">Period</th><th scope="col" className="px-4 py-2 text-start font-semibold">Date</th><th scope="col" className="px-4 py-2 text-end font-semibold">Amount (USD)</th><th scope="col" className="px-4 py-2 text-start font-semibold">Status</th><th scope="col" className="px-4 py-2 text-end font-semibold"><span className="sr-only">Action</span></th></tr></thead><tbody>{hist.map((i) => <tr key={i.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2.5 font-mono text-[13px]">{i.id}</td><td className="px-4 py-2.5">{i.period}</td><td className="px-4 py-2.5">{fmtD(i.at)}</td><td className="px-4 py-2.5 text-end tabular">{i.amount.toFixed(2)}</td><td className="px-4 py-2.5"><Badge tone="success">{i.status}</Badge></td><td className="px-4 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'invoice', id: i.id })}>Preview</Button></td></tr>)}</tbody></table></div> : <EmptyState compact icon="file" title="No subscription invoices" body={orders.length ? 'Exam purchases are in Purchase History.' : undefined} />}</Panel></div>
      <ConfirmDialog open={!!change} onClose={() => setChange(null)} title={`Switch to ${change?.name}?`} icon="credit-card" tone="brand" confirmLabel="Confirm (prototype)"
        body={change ? <>{change.price > cur.price ? `Your plan would change to ${change.name} at ${usd0(change.price)} a month, starting today with a prorated charge.` : `Your plan would change to ${change.name} at your next renewal on ${fmtD(SUBSCRIPTION.renews)}.`}</> : ''}
        consequences={['Purchased exams and Academy access codes aren’t affected.', change?.allowance === 0 ? 'Included question sets end with the current period.' : `Allowance becomes ${change?.allowance ?? 0} question set(s) a month.`, 'Prototype only — no charge is made and no real plan changes.']}
        onConfirm={() => { setPlan(change!.id); setChange(null); toast({ tone: 'success', title: `Plan set to ${change!.name} in this prototype`, body: 'No payment was taken.' }); }} />
      <ConfirmDialog open={cancel} onClose={() => setCancel(false)} title="Cancel Practice Plus?" icon="x-circle" tone="warning" confirmLabel="Cancel at renewal (prototype)" body={<>Your plan stays active until {fmtD(SUBSCRIPTION.renews)}, then moves to Free.</>}
        consequences={['Included question sets end on the renewal date.', 'Purchased exams, results and reports are kept.', 'Prototype only — nothing is changed with the payment provider.']}
        onConfirm={() => { setCancel(false); toast({ tone: 'success', title: 'Cancellation recorded (simulated)', body: `Plan would end on ${fmtD(SUBSCRIPTION.renews)}.` }); }} />
    </div>
  );
}
