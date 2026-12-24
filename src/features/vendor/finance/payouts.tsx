/* VCS · M11 · Payouts (overview, history, details, request form → confirmation → success), refunds (list, details) and disputes.
   Prototype only: no money moves. Destinations are always masked. Academies can't reverse VCS decisions. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, Drawer, EmptyState, Field, Modal, Pagination, SearchField, Select, Textarea, TextInput, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, TabStrip } from '@/features/admin/core/kit';
import { SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, SampleTag, fmtD, fmtDT } from '@/features/vendor/organization/kit';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { FSel } from '@/features/vendor/examinations/home';
import { money } from '@/data/domain/platformFinance';
import { DESTINATIONS, PAYOUT_MIN, addDays, balances, daysBetween, disputesOf, inFlight, nextPayoutDate, payoutFee, prodOf, r2, refundsOf, TODAY, type Dispute, type Refund, type VPayout, type VStatus } from '@/data/domain/vendorFinance';
import { DisputeBadge, FGate, FKpi, NoFinanceData, PROTO_F, PayoutBadge, RefundBadge, TxnDrawer, useFa } from '@/features/vendor/finance/kit';

const STATUS_HELP: [VStatus | 'Available', string][] = [['Available', 'Cleared earnings you can request'], ['Requested', 'Sent to VCS Finance, not yet reviewed'], ['Under review', 'VCS Finance is checking the request'], ['Approved', 'Approved — approval alone does not transfer funds'], ['Processing', 'Sent to the payout provider'], ['Completed', 'Paid — provider confirmed settlement'], ['On hold', 'Paused by VCS pending a check'], ['Rejected', 'Declined by VCS; amount returns to your balance'], ['Failed', 'Provider could not complete it; amount returns to your balance'], ['Cancelled', 'Withdrawn by your organization before review']];

/* ======================= 13–14 · Payout overview & history ======================= */
export function Payouts() {
  const { org, payouts, payoutsMine, M, cur, go, route, why, v, dataMode } = useFa();
  const [tab, setTab] = useState<string>(route.filter?.tab ?? 'overview');
  const [st, setSt] = useState(''); const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort<'req' | 'amt'>>({ k: 'req', d: -1 }); const [page, setPage] = useState(1);
  const b = balances(org.id, payouts);
  const mine = dataMode === 'empty' ? [] : payoutsMine;
  const open = mine.filter((p) => inFlight(p.status));
  const rows = mine.filter((p) => (!st || p.status === st) && (!q || `${p.id} ${p.period}`.toLowerCase().includes(q.toLowerCase()))).sort(cmp<VPayout>((p) => (sort.k === 'req' ? p.requestDate + p.id : p.payable), sort.d));
  const canReq = !why.payout && b.available >= PAYOUT_MIN && !open.length;
  const reqWhy = why.payout ?? (open.length ? `${open[0].id} is still ${open[0].status.toLowerCase()}. One open request at a time.` : b.available < PAYOUT_MIN ? `Available balance is below the ${money(PAYOUT_MIN, cur)} minimum.` : null);
  return (
    <FGate need={['earn']} what="view payouts" title="Payouts">
      <PageHead title="Payouts" meta={<SampleTag />} description={`Request and track transfers of your available balance. Payouts are made in ${cur}.`} actions={<GuardBtn reason={reqWhy} leftIcon="banknote" onClick={() => go({ page: 'fin', view: 'payout-request' })} disabled={!canReq}>Request payout</GuardBtn>} />
      <Alert tone="info" title="Prototype">{PROTO_F} Payout statuses come from sample data.</Alert>
      <div className="mt-4"><TabStrip label="Payout views" value={tab} onChange={(x) => setTab(x)} tabs={[{ value: 'overview', label: 'Overview', icon: 'dashboard' }, { value: 'history', label: 'Payout history', count: mine.length, icon: 'clock' }]} /></div>
      {tab === 'overview' ? <div className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <FKpi label="Available balance" value={M(b.available)} icon="banknote" tone="brand" hint="Cleared and ready to request" />
          <FKpi label="Pending" value={M(b.pending + b.inPayout)} icon="clock" tone="info" hint={`${M(b.pending)} in hold · ${M(b.inPayout)} requested`} />
          <FKpi label="Paid out" value={M(b.paid)} icon="check-circle" tone="success" hint="All time" />
          <FKpi label="Minimum payout" value={M(PAYOUT_MIN)} icon="scale" tone="neutral" hint="Set by VCS (sample policy)" />
          <FKpi label="Next expected payout" value={fmtD(nextPayoutDate())} icon="calendar" tone="neutral" hint="Monthly cycle · first business day" />
        </div>
        {b.available <= 0 ? <EmptyState icon="wallet" title="No available balance" body="Earnings become available 7 days after each sale, once refunds can no longer reverse them." /> : b.available < PAYOUT_MIN && <Alert tone="warning" title="Below the minimum">Your available balance ({M(b.available)}) is below the {M(PAYOUT_MIN)} minimum. It will roll into the next cycle.</Alert>}
        {open.map((p) => <Alert key={p.id} tone="info" title={`${p.id} · ${p.status === 'Completed' ? 'Paid' : p.status}`} action={<Button size="sm" variant="outline" onClick={() => go({ page: 'fin', view: 'payout', id: p.id })}>View</Button>}>{M(p.payable)} requested on {fmtD(p.requestDate)}. Pending approval by VCS Finance.</Alert>)}
        <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
          <Panel title="Payout destination" actions={<Badge tone="neutral">Masked</Badge>}>
            <ul className="space-y-2">{(DESTINATIONS[org.id] ?? []).map((d) => <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line px-3 py-2 text-[13px]"><span><Icon name={d.method.type === 'PayPal' ? 'wallet' : 'landmark'} size={14} className="me-1.5 inline text-ink-3" />{d.method.label} · <span className="font-mono">{d.method.masked}</span> · {d.currency}</span>{d.verified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Verification pending</Badge>}</li>)}</ul>
            <p className="mt-2 text-[12px] text-ink-3">Full account details are held by the payout provider and never shown. Destination changes are verified by VCS Finance.</p>
          </Panel>
          <Panel title="Payout statuses"><dl className="grid gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-[auto_1fr]">{STATUS_HELP.map(([s, d]) => <div key={s} className="contents"><dt>{s === 'Available' ? <Badge tone="brand">Available</Badge> : <PayoutBadge s={s} />}</dt><dd className="text-ink-2">{d}</dd></div>)}</dl></Panel>
        </div>
        {!v && <NoFinanceData />}
      </div> : <div className="mt-4">
        <div className="mb-3 flex flex-wrap gap-2"><SearchField value={q} onChange={(x) => { setQ(x); setPage(1); }} placeholder="Search payout ID or period" className="w-full sm:w-64" /><FSel label="Status" value={st} onChange={(x) => { setSt(x); setPage(1); }} all="All statuses" options={STATUS_HELP.filter(([s]) => s !== 'Available').map(([s]) => ({ value: s, label: s === 'Completed' ? 'Paid' : s }))} /></div>
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {!mine.length ? <EmptyState icon="banknote" title="No payout history" body="Your first payout appears here after you request it." /> : !rows.length ? <NoResults q={q} filtered={!!st} onClear={() => { setQ(''); setSt(''); }} /> : <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-[13px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-3 py-2.5 text-start font-semibold">Payout ID</th><SortTh k="req" label="Request date" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Earnings period</th><SortTh k="amt" label="Amount" sort={sort} setSort={setSort} className="text-end" />{['Currency', 'Method', 'Status', 'Processed', 'Reference'].map((h) => <th key={h} className="px-3 py-2.5 text-start font-semibold">{h}</th>)}<th className="px-3 py-2.5"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{b.available > 0 && <tr className="border-b border-line bg-brand-50/40"><td className="px-3 py-2.5 text-ink-3">—</td><td className="px-3 py-2.5 text-ink-3">Not requested</td><td className="px-3 py-2.5">Cleared to {fmtD(addDays(TODAY, -7))}</td><td className="px-3 py-2.5 text-end tabular">{M(b.available)}</td><td className="px-3 py-2.5">{cur}</td><td className="px-3 py-2.5">—</td><td className="px-3 py-2.5"><Badge tone="brand">Available</Badge></td><td className="px-3 py-2.5">—</td><td className="px-3 py-2.5">—</td><td /></tr>}
              {rows.slice((page - 1) * 10, page * 10).map((p) => { const done = p.history.find((h) => h.status === 'Completed' || h.status === 'Failed' || h.status === 'Rejected' || h.status === 'Cancelled'); return <tr key={p.id} className="border-b border-line last:border-0"><td className="px-3 py-2.5 font-mono text-[12px]">{p.id}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(p.requestDate)}</td><td className="px-3 py-2.5">{periodLabel(p.period)}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{money(p.payable, p.currency)}</td><td className="px-3 py-2.5">{p.currency}</td><td className="px-3 py-2.5"><span className="block">{p.method.type}</span><span className="font-mono text-[11px] text-ink-3">{p.method.masked}</span></td><td className="px-3 py-2.5"><PayoutBadge s={p.status} /></td><td className="whitespace-nowrap px-3 py-2.5">{done ? fmtD(done.at) : '—'}</td><td className="px-3 py-2.5 font-mono text-[11px]">{refOf(p)}</td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'fin', view: 'payout', id: p.id })}>View</Button></td></tr>; })}</tbody></table></div>}
          {rows.length > 10 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.ceil(rows.length / 10)} onPage={setPage} total={rows.length} pageSize={10} /></div>}
        </div>
      </div>}
    </FGate>
  );
}
const periodLabel = (m: string) => (m.length === 7 ? new Date(`${m}-01T00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : m);
const refOf = (p: VPayout) => (p.status === 'Completed' ? `PRV-${p.id.slice(3).replace(/-/g, '')}` : '—');

/* ======================= 15 · Payout details ======================= */
export function PayoutDetails({ id }: { id?: string }) {
  const { payoutsMine, setPayouts, go, why, toast, me } = useFa();
  const [cancel, setCancel] = useState(false);
  const p = payoutsMine.find((x) => x.id === id);
  if (!p) return <FGate need={['earn']} what="view payouts" title="Payout"><PageHead title="Payout not found" back={{ label: 'Payouts', onClick: () => go({ page: 'fin', view: 'payouts', filter: { tab: 'history' } }) }} /><EmptyState icon="search" title="This payout isn’t in your organization’s records" /></FGate>;
  const reason = p.status === 'Failed' || p.status === 'Rejected' || p.status === 'On hold' ? p.note ?? p.history[p.history.length - 1]?.text : null;
  const cancelWhy = why.payout ?? (p.status !== 'Requested' ? `Only a request that hasn’t been reviewed can be cancelled. This one is ${p.status === 'Completed' ? 'paid' : p.status.toLowerCase()}.` : null);
  return (
    <FGate need={['earn']} what="view payouts" title="Payout">
      <PageHead back={{ label: 'Payout history', onClick: () => go({ page: 'fin', view: 'payouts', filter: { tab: 'history' } }) }} title={`Payout ${p.id}`} meta={<><PayoutBadge s={p.status} /><SampleTag /></>} description={`${periodLabel(p.period)} earnings · requested ${fmtD(p.requestDate)}`}
        actions={p.status === 'Requested' || p.status === 'Under review' ? <GuardBtn reason={cancelWhy} variant="outline" leftIcon="x" disabled={!!cancelWhy} onClick={() => setCancel(true)}>Cancel request</GuardBtn> : undefined} />
      {reason && <Alert tone={p.status === 'On hold' ? 'warning' : 'error'} title={p.status === 'Failed' ? 'Payout failed' : p.status === 'Rejected' ? 'Payout rejected by VCS Finance' : 'Payout on hold'}>{reason} {p.status !== 'On hold' && 'The amount was returned to your available balance. You can’t reverse this decision here — contact VCS Finance if you disagree.'}</Alert>}
      {p.status === 'Approved' && <Alert tone="info" title="Approved, not yet sent">Approval doesn’t transfer funds. The payout moves to Processing when VCS sends it to the provider.</Alert>}
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Payout"><DL rows={[['Payout reference', p.id], ['Provider reference', refOf(p)], ['Amount', money(p.payable, p.currency)], ['Currency', p.currency], ['Earnings period', periodLabel(p.period)], ['Request date', fmtD(p.requestDate)], ['Expected by', fmtD(p.due)], ['Processed date', fmtD(p.history.find((h) => h.status === 'Completed')?.at)], ['Reviewed by', p.reviewer ? 'VCS Finance' : '—']]} /></Panel>
          <Panel title="Status history"><Timeline items={p.history.map((h, i) => ({ id: `${i}`, at: h.at, actor: h.by.includes('•') ? 'Your organization' : h.by === 'System' ? 'System' : h.by === `${me.first} ${me.last}` ? 'You' : /Rahman|Herrera|Weber|Karim/.test(h.by) ? 'VCS Finance' : 'Your organization', text: <><b>{h.status === 'Completed' ? 'Paid' : h.status}</b> — {h.text}</>, icon: h.status === 'Completed' ? 'check-circle' : h.status === 'Failed' || h.status === 'Rejected' ? 'x-circle' : h.status === 'Cancelled' ? 'x' : 'clock', tone: h.status === 'Completed' ? 'success' : h.status === 'Failed' || h.status === 'Rejected' ? 'error' : 'info' }))} /></Panel>
        </div>
        <aside className="space-y-4">
          <Panel title="Destination" actions={<Badge tone="neutral">Masked</Badge>}><DL cols={1} rows={[['Method', p.method.type], ['Account', p.method.label], ['Destination', <span className="font-mono">{p.method.masked}</span>]]} /></Panel>
          <Panel title="Amounts"><DL cols={1} rows={[['Requested', money(p.requested, p.currency)], ['Payable to you', money(p.payable, p.currency)], ['Provider fee', `${money(p.fee, p.currency)} · covered by VCS, not deducted`]]} /></Panel>
        </aside>
      </div>
      <ConfirmDialog open={cancel} onClose={() => setCancel(false)} icon="x" tone="warning" title={`Cancel ${p.id}?`} confirmLabel="Cancel request" body={`${money(p.payable, p.currency)} returns to your available balance.`} consequences={['VCS Finance stops reviewing this request.', 'You can submit a new request afterwards.', 'The cancelled record stays in your history.']}
        onConfirm={() => { setPayouts((ps) => ps.map((x) => (x.id === p.id ? { ...x, status: 'Cancelled', history: [...x.history, { at: `${TODAY}T12:00`, by: `${me.first} ${me.last}`, status: 'Cancelled', text: 'Cancelled by the Academy before review' }] } : x))); setCancel(false); toast({ tone: 'success', title: `${p.id} cancelled`, body: 'The amount is back in your available balance.' }); }} />
    </FGate>
  );
}

/* ======================= 16–17 · Payout request → confirmation → success ======================= */
export function PayoutRequest() {
  const { org, payouts, payoutsMine, setPayouts, cur, M, go, why, me, toast, route } = useFa();
  const b = balances(org.id, payouts);
  const dests = DESTINATIONS[org.id] ?? [];
  const [amt, setAmt] = useState(b.available.toFixed(2));
  const [dest, setDest] = useState(dests[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [step, setStep] = useState<'form' | 'confirm' | 'done'>(route.dialog === 'confirm' ? 'confirm' : 'form');
  const [ack, setAck] = useState(false); const [busy, setBusy] = useState(false); const [touched, setTouched] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const d = dests.find((x) => x.id === dest);
  const n = Number(amt);
  const err = !amt.trim() ? 'Enter an amount.' : !/^\d+(\.\d{1,2})?$/.test(amt.trim()) ? 'Use a number with up to 2 decimal places.' : n < PAYOUT_MIN ? `The minimum payout is ${M(PAYOUT_MIN)}.` : n > b.available ? `You can request up to your available balance of ${M(b.available)}.` : null;
  const destErr = !d ? 'Choose a destination.' : !d.verified ? 'This destination is still being verified by VCS Finance. Choose a verified one.' : null;
  const open = payoutsMine.find((p) => inFlight(p.status));
  const fee = d ? payoutFee(d.method, n || 0) : 0;
  const back = () => go({ page: 'fin', view: 'payouts' });
  if (why.payout) return <><PageHead title="Request payout" back={{ label: 'Payouts', onClick: back }} /><Alert tone="warning" title="You can’t request payouts">{why.payout} Ask your Academy Owner or a finance manager.</Alert></>;
  if (step === 'done' && made) return (
    <div className="mx-auto max-w-xl py-6 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check-circle" size={28} /></span>
      <h1 className="mt-3 text-[22px] font-semibold">Payout requested</h1>
      <p className="mt-1 text-[14px] text-ink-2">{made} for {M(n)} is waiting for review by VCS Finance. Expected by {fmtD(addDays(TODAY, 7))} if approved.</p>
      <Alert tone="info" title="Nothing was transferred">{PROTO_F}</Alert>
      <div className="mt-4 flex flex-wrap justify-center gap-2"><Button onClick={() => go({ page: 'fin', view: 'payout', id: made })}>View payout</Button><Button variant="outline" onClick={back}>Back to payouts</Button></div>
    </div>
  );
  return (
    <FGate need={['earn']} what="view payouts" title="Request payout">
      <PageHead back={{ label: 'Payouts', onClick: back }} title={step === 'form' ? 'Request payout' : 'Confirm payout request'} meta={<SampleTag />} description={step === 'form' ? 'Transfer part or all of your available balance.' : 'Check the details. VCS Finance reviews every request before anything is sent.'} />
      {open ? <Alert tone="warning" title="You already have an open request">{open.id} ({open.status.toLowerCase()}) must be paid, rejected or cancelled before you request again. <button className={cx('font-medium underline cursor-pointer', focusRing)} onClick={() => go({ page: 'fin', view: 'payout', id: open.id })}>View {open.id}</button></Alert>
        : b.available < PAYOUT_MIN ? <EmptyState icon="wallet" title={b.available <= 0 ? 'No available balance' : 'Below the minimum payout'} body={`Available balance ${M(b.available)}. The minimum payout is ${M(PAYOUT_MIN)}.`} action={<Button variant="outline" onClick={back}>Back to payouts</Button>} />
        : step === 'form' ? (
          <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Panel className="min-w-0">
              <div className="space-y-4">
                <div className="rounded-control bg-brand-50 p-3"><p className="text-[12px] text-ink-2">Available balance</p><p className="text-[22px] font-semibold tabular">{M(b.available)}</p></div>
                <Field label="Amount" htmlFor="po-amt" required error={touched ? err ?? undefined : undefined} hint={`Between ${M(PAYOUT_MIN)} and ${M(b.available)}.`}>
                  <div className="flex gap-2"><TextInput id="po-amt" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={() => setTouched(true)} invalid={touched && !!err} className="max-w-[200px]" /><Button variant="outline" size="sm" onClick={() => setAmt(b.available.toFixed(2))}>Full balance</Button></div>
                </Field>
                <Field label="Currency" htmlFor="po-cur" hint={`Payouts are made in your settlement currency. Other currencies aren’t available.`}><Select id="po-cur" value={cur} onChange={() => undefined} options={[{ value: cur, label: cur }]} /></Field>
                <Field label="Payout method and destination" htmlFor="po-dest" required error={touched ? destErr ?? undefined : undefined}><Select id="po-dest" value={dest} onChange={setDest} options={dests.map((x) => ({ value: x.id, label: `${x.method.type} · ${x.method.masked}${x.verified ? '' : ' (verification pending)'}` }))} /></Field>
                <Field label="Notes for VCS Finance" htmlFor="po-notes" hint="Optional. Don’t include account numbers."><Textarea id="po-notes" rows={3} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={back}>Cancel</Button><Button onClick={() => { setTouched(true); if (!err && !destErr) setStep('confirm'); }}>Review request</Button></div>
              </div>
            </Panel>
            <aside className="space-y-4"><Panel title="Before you request"><ul className="list-disc space-y-1.5 ps-5 text-[13px] text-ink-2"><li>Only cleared earnings are available. Sales from the last 7 days are on hold.</li><li>One open request at a time.</li><li>VCS Finance reviews every request; approval doesn’t mean the money has been sent.</li><li>Provider fees are covered by VCS.</li></ul></Panel></aside>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-4">
            <Panel title="Request summary"><DL cols={1} rows={[['Amount', M(n)], ['Currency', cur], ['Method', d!.method.type], ['Destination', <span className="font-mono">{d!.method.masked}</span>], ['Provider fee', `${M(fee)} · covered by VCS`], ['You receive', M(n)], ['Remaining available balance', M(r2(b.available - n))], ['Expected by', `${fmtD(addDays(TODAY, 7))} if approved`], ...(notes ? [['Notes', notes] as [string, string]] : [])]} /></Panel>
            <Checkbox checked={ack} onChange={setAck} label="I confirm this request is for my organization’s available balance" description="VCS Finance reviews it before sending. This prototype doesn’t transfer money." />
            <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => setStep('form')}>Back</Button><Button disabled={!ack} loading={busy} onClick={() => { setBusy(true); setTimeout(() => { const nid = `PO-2612-${org.id.slice(-2)}R${payoutsMine.length}`; setPayouts((ps) => [{ id: nid, academyId: org.id, currency: cur, period: `Balance to ${fmtD(addDays(TODAY, -7))}`, requested: r2(n), payable: r2(n), fee, requestDate: TODAY, due: addDays(TODAY, 7), status: 'Requested', method: d!.method, history: [{ at: `${TODAY}T11:45`, by: `${me.first} ${me.last}`, status: 'Requested', text: `Requested ${money(n, cur)} to ${d!.method.masked}${notes ? ` · Note: ${notes}` : ''}` }] }, ...ps]); setBusy(false); setMade(nid); setStep('done'); toast({ tone: 'success', title: 'Payout requested', body: 'Simulated — nothing was transferred.' }); }, 700); }}>Submit request</Button></div>
          </div>
        )}
    </FGate>
  );
}

/* ======================= 18–19 · Refunds ======================= */
export function Refunds() {
  const { org, all, go, route } = useFa();
  const [tab, setTab] = useState(route.filter?.tab ?? 'refunds');
  const [st, setSt] = useState(''); const [q, setQ] = useState(''); const [page, setPage] = useState(1);
  const rf = all.length ? refundsOf(org.id) : [];
  const ds = all.length ? disputesOf(org.id) : [];
  const tx = (id: string) => all.find((t) => t.id === id)!;
  const rows = rf.filter((r) => (!st || r.status === st) && (!q || `${r.id} ${tx(r.txnId).order} ${tx(r.txnId).customer.name}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <FGate need={['tx']} what="view refunds and disputes" title="Refunds and disputes">
      <PageHead title="Refunds and disputes" meta={<SampleTag />} description="Refund requests and payment disputes on your sales. VCS decides refunds; card issuers decide disputes." />
      <Alert tone="info" title="Decisions are made by VCS and payment providers">You can follow progress and submit evidence for disputes. You can’t approve, reverse or override a decision here.</Alert>
      <div className="mt-4"><TabStrip label="Refunds and disputes" value={tab} onChange={setTab} tabs={[{ value: 'refunds', label: 'Refunds', count: rf.length, icon: 'refresh' }, { value: 'disputes', label: 'Disputes', count: ds.length, icon: 'flag' }]} /></div>
      {tab === 'refunds' ? <div className="mt-4">
        <div className="mb-3 flex flex-wrap gap-2"><SearchField value={q} onChange={(x) => { setQ(x); setPage(1); }} placeholder="Search refund, order or customer" className="w-full sm:w-64" /><FSel label="Status" value={st} onChange={(x) => { setSt(x); setPage(1); }} all="All statuses" options={['Requested', 'Under review', 'Approved', 'Rejected', 'Processed'].map((s) => ({ value: s, label: s }))} /></div>
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">{!rf.length ? <EmptyState icon="refresh" title="No refunds" body="Refund requests on your sales will appear here." /> : !rows.length ? <NoResults q={q} filtered={!!st} onClear={() => { setQ(''); setSt(''); }} /> : <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-[13px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Refund / order', 'Customer', 'Product', 'Original amount', 'Refund amount', 'Requested', 'Reason', 'Status', ''].map((h, i) => <th key={h || i} scope="col" className={cx('px-3 py-2.5 font-semibold', i === 3 || i === 4 ? 'text-end' : 'text-start')}>{h || <span className="sr-only">Action</span>}</th>)}</tr></thead>
          <tbody>{rows.slice((page - 1) * 10, page * 10).map((r) => { const t = tx(r.txnId); return <tr key={r.id} className="border-b border-line last:border-0"><td className="px-3 py-2.5 font-mono text-[12px]">{r.id}<button onClick={() => go({ page: 'fin', view: 'order', id: t.order })} className={cx('block text-[11px] text-ink-3 hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.order}</button></td><td className="px-3 py-2.5"><p className="max-w-[140px] truncate" title={t.customer.name}>{t.customer.name}</p></td><td className="px-3 py-2.5"><p className="max-w-[170px] truncate" title={prodOf(t.productId).title}>{prodOf(t.productId).title}</p></td><td className="px-3 py-2.5 text-end tabular">{money(r2(t.gross - t.discount), t.currency)}</td><td className="px-3 py-2.5 text-end font-semibold tabular">{money(r.amount, r.currency)}{r.partial && <span className="block text-[11px] font-normal text-ink-3">Partial</span>}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(r.requested)}</td><td className="px-3 py-2.5"><p className="max-w-[170px] truncate" title={r.reason}>{r.reason}</p></td><td className="px-3 py-2.5"><RefundBadge s={r.status} /></td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => go({ page: 'fin', view: 'refund', id: r.id })}>View</Button></td></tr>; })}</tbody></table></div>}
          {rows.length > 10 && <div className="border-t border-line px-3 py-2"><Pagination page={page} pageCount={Math.ceil(rows.length / 10)} onPage={setPage} total={rows.length} pageSize={10} /></div>}</div>
        <p className="mt-2 text-[12px] text-ink-3">Only processed refunds reduce your eligible sales and earnings. Requested, approved and rejected refunds don’t.</p>
      </div> : <Disputes list={ds} />}
    </FGate>
  );
}

export function RefundDetails({ id }: { id?: string }) {
  const { org, all, go } = useFa();
  const [drawer, setDrawer] = useState(false);
  const r = refundsOf(org.id).find((x) => x.id === id); const t = r && all.find((x) => x.id === r.txnId);
  if (!r || !t) return <FGate need={['tx']} what="view refunds" title="Refund"><PageHead title="Refund not found" back={{ label: 'Refunds', onClick: () => go({ page: 'fin', view: 'refunds' }) }} /><EmptyState icon="search" title="This refund isn’t in your organization’s records" /></FGate>;
  const decision: Record<Refund['status'], string> = { Requested: 'Awaiting review by VCS Finance. No decision yet.', 'Under review': 'VCS Finance is reviewing the request.', Approved: 'Approved by VCS Finance. Not yet processed — your earnings are unchanged until it is.', Rejected: `Rejected by VCS Finance${r.note ? `: ${r.note}` : ''}. Your earnings are unchanged.`, Processed: `Refunded to the customer’s original payment method${r.ref ? ` (reference ${r.ref})` : ''}. Your eligible sales and commission were reduced accordingly.` };
  const ev = [{ id: '1', at: t.at, actor: t.customer.name, text: `Purchased ${t.order}`, icon: 'cart' as const, tone: 'neutral' as const }, { id: '2', at: `${r.requested}T10:00`, actor: t.customer.name, text: `Requested a ${r.partial ? 'partial ' : ''}refund: ${r.reason}`, icon: 'refresh' as const, tone: 'info' as const },
    ...(r.decided ? [{ id: '3', at: `${r.decided}T12:00`, actor: 'VCS Finance', text: r.status === 'Rejected' ? 'Rejected' : r.status === 'Processed' ? 'Approved and processed (simulated)' : r.status, icon: (r.status === 'Rejected' ? 'x-circle' : 'check-circle') as 'x-circle', tone: (r.status === 'Rejected' ? 'error' : 'success') as 'error' }] : [])];
  return (
    <FGate need={['tx']} what="view refunds" title="Refund">
      <PageHead back={{ label: 'Refunds', onClick: () => go({ page: 'fin', view: 'refunds' }) }} title={`Refund ${r.id}`} meta={<><RefundBadge s={r.status} /><SampleTag /></>} description={`Requested ${fmtD(r.requested)} · ${money(r.amount, r.currency)}`} actions={<Button variant="outline" leftIcon="receipt" onClick={() => setDrawer(true)}>Transaction {t.id}</Button>} />
      <Alert tone={r.status === 'Rejected' ? 'warning' : r.status === 'Processed' ? 'success' : 'info'} title="Platform decision">{decision[r.status]} Academies can’t reverse this decision.</Alert>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <Panel title="Refund"><DL rows={[['Refund amount', `${money(r.amount, r.currency)}${r.partial ? ' (partial)' : ''}`], ['Reason', r.reason], ['Requested', fmtD(r.requested)], ['Decided', fmtD(r.decided)], ['Status', <RefundBadge s={r.status} />], ['Related transaction', t.id]]} /></Panel>
        <Panel title="Original purchase"><DL rows={[['Order', t.order], ['Date', `${fmtDT(t.at)} UTC`], ['Product', prodOf(t.productId).title], ['Amount paid', money(r2(t.gross - t.discount), t.currency)], ['Customer', t.customer.name], ['Customer email', t.customer.email]]} /></Panel>
      </div>
      <div className="mt-4"><Panel title="Timeline"><Timeline items={ev} /></Panel></div>
      <TxnDrawer t={drawer ? t : null} onClose={() => setDrawer(false)} />
    </FGate>
  );
}

/* ======================= 20 · Disputes ======================= */
function Disputes({ list }: { list: Dispute[] }) {
  const { all, evidence, setEvidence, toast, why, can } = useFa();
  const [sel, setSel] = useState<Dispute | null>(null);
  const [ev, setEv] = useState(''); const [conf, setConf] = useState(false);
  const tx = (id: string) => all.find((t) => t.id === id)!;
  const respondWhy = can.payout || can.earn ? null : 'Your role can view disputes but not submit evidence.';
  return (
    <div className="mt-4">
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">{!list.length ? <EmptyState icon="flag" title="No disputes" body="Payment disputes raised by card issuers will appear here." /> : <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-[13px]">
        <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Dispute ID', 'Transaction', 'Amount', 'Reason', 'Opened', 'Response deadline', 'Status', 'Resolution', ''].map((h, i) => <th key={h || i} scope="col" className={cx('px-3 py-2.5 font-semibold', i === 2 ? 'text-end' : 'text-start')}>{h || <span className="sr-only">Action</span>}</th>)}</tr></thead>
        <tbody>{list.map((d) => { const left = d.due ? daysBetween(TODAY, d.due) : null; return <tr key={d.id} className="border-b border-line last:border-0"><td className="px-3 py-2.5 font-mono text-[12px]">{d.id}</td><td className="px-3 py-2.5 font-mono text-[12px]">{d.txnId}</td><td className="px-3 py-2.5 text-end tabular">{money(d.amount, d.currency)}</td><td className="px-3 py-2.5"><p className="max-w-[170px] truncate" title={d.reason}>{d.reason}</p></td><td className="whitespace-nowrap px-3 py-2.5">{fmtD(d.opened)}</td><td className="whitespace-nowrap px-3 py-2.5">{d.due ? <>{fmtD(d.due)}{left != null && d.status === 'Needs response' && <span className="block text-[11px] text-warning-700">{left} days left</span>}</> : '—'}</td><td className="px-3 py-2.5"><DisputeBadge s={evidence[d.id] && d.status === 'Needs response' ? 'Under review' : d.status} /></td><td className="px-3 py-2.5"><p className="max-w-[190px] truncate" title={d.resolution}>{d.resolution ?? (evidence[d.id] ? 'Evidence submitted — awaiting the card issuer' : 'Open')}</p></td><td className="px-3 py-2.5 text-end"><Button size="sm" variant="ghost" onClick={() => { setSel(d); setEv(evidence[d.id] ?? ''); }}>View</Button></td></tr>; })}</tbody></table></div>}</div>
      <p className="mt-2 text-[12px] text-ink-3">Disputes are decided by the card issuer. A lost dispute is recorded as a chargeback and reduces eligible sales.</p>
      <Drawer open={!!sel} onClose={() => setSel(null)} width="max-w-xl" title={sel?.id ?? ''} description={sel ? `${sel.reason} · opened ${fmtD(sel.opened)}` : ''} footer={<Button onClick={() => setSel(null)}>Close</Button>}>
        {sel && <div className="space-y-4">
          <DL cols={1} rows={[['Transaction', `${sel.txnId} · ${tx(sel.txnId).order}`], ['Product', prodOf(tx(sel.txnId).productId).title], ['Disputed amount', money(sel.amount, sel.currency)], ['Status', <DisputeBadge s={evidence[sel.id] && sel.status === 'Needs response' ? 'Under review' : sel.status} />], ['Response deadline', sel.due ? fmtD(sel.due) : '—'], ['Resolution', sel.resolution ?? 'Not resolved yet']]} />
          <Timeline items={[...sel.events, ...(evidence[sel.id] ? [{ at: `${TODAY}T11:30`, by: 'Your organization', text: 'Evidence submitted (simulated)' }] : [])].map((e, i) => ({ id: `${i}`, at: e.at, actor: e.by, text: e.text, icon: 'flag' as const, tone: 'neutral' as const }))} />
          {sel.status === 'Needs response' && (evidence[sel.id] ? <Alert tone="success" title="Evidence submitted">VCS forwards it to the card issuer. The issuer’s decision is final.</Alert> : <>
            <Field label="Evidence summary" htmlFor="dsp-ev" hint="Describe access records, completed attempts or correspondence. Don’t include card details."><Textarea id="dsp-ev" rows={4} maxLength={1000} value={ev} onChange={(e) => setEv(e.target.value)} disabled={!!respondWhy} /></Field>
            <GuardBtn reason={respondWhy ?? (ev.trim().length < 20 ? 'Write at least 20 characters.' : null)} disabled={!!respondWhy || ev.trim().length < 20} onClick={() => setConf(true)}>Submit evidence</GuardBtn></>)}
        </div>}
      </Drawer>
      <Modal open={conf} onClose={() => setConf(false)} title="Submit dispute evidence?" icon="flag" footer={<><Button variant="outline" onClick={() => setConf(false)}>Back</Button><Button onClick={() => { if (sel) setEvidence((e) => ({ ...e, [sel.id]: ev })); setConf(false); toast({ tone: 'success', title: 'Evidence submitted (simulated)', body: 'Nothing was sent to a card issuer in this prototype.' }); }}>Submit</Button></>}>
        <p className="text-[14px] text-ink-2">You can submit evidence once. The card issuer decides the outcome; VCS and your organization can’t overturn it.</p>
      </Modal>
    </div>
  );
}
