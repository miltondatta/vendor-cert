/* VCS · M6 · Module D — Academy payouts (screens 10–14).
   Approval, processing and completion are separate statuses: approving never transfers funds.
   Only settled earnings (after the hold period) are available for payout. Bank details are always masked. */
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, Pagination, SearchField, Select, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, LoadError, NoResults, OrgLogo, Panel, TableSkeleton, orgById, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ChartCard, GroupedBars, HBarList, SERIES } from '@/features/admin/core/charts';
import { ADMIN } from '@/data/domain/admin';
import { ModuleTabs, SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { ADJUSTMENTS, CURS, FIN_ACADEMIES, IN_FLIGHT, MONTHS, TODAY, TXNS, finAcademy, fxUsd, monthLabel, money, productById, round2, settlementOf, academyLedger, type Payout, type PayoutStatus, type Settlement } from '@/data/domain/platformFinance';
import { CurrencySelect, Money, PAYOUT_ICON, PAYOUT_TONE, PERIODS, PROTO, PayoutBadge, ReportPreview, SampleBadge, payoutDone, payoutUsd, toRep, useFin, useFinNav, type PeriodKey, type ReportDoc } from '@/features/admin/finance/kit';

const STATUSES: PayoutStatus[] = ['Requested', 'Under review', 'Approved', 'Processing', 'Completed', 'Failed', 'On hold', 'Rejected'];
const STATUS_COLOR: Record<PayoutStatus, string> = { Requested: '#D97706', 'Under review': '#257DE0', Approved: '#0D9488', Processing: '#6A4CE2', Completed: '#16A34A', Failed: '#DC2626', 'On hold': '#64748B', Rejected: '#9F1239' };
const SETTLE_TONE: Record<Settlement, 'success' | 'warning' | 'error' | 'neutral' | 'info'> = { Settled: 'success', 'In hold period': 'warning', Disputed: 'error', Refunded: 'neutral', 'Not captured': 'neutral' };
const dd = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const nowStamp = () => `${TODAY}T${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;

function PayTabs({ value }: { value: 'home' | 'list' | 'accounts' }) {
  const { goFin } = useFinNav();
  const { payouts } = useFin();
  return <ModuleTabs label="Academy payouts" value={value} onChange={(v) => goFin('fin-payouts', v)} tabs={[{ value: 'home', label: 'Overview', icon: 'dashboard' }, { value: 'list', label: 'Payout requests', icon: 'banknote', count: payouts.filter((p) => p.status === 'Requested' || p.status === 'Under review').length }, { value: 'accounts', label: 'Academy accounts', icon: 'wallet' }]} />;
}
const Header = ({ actions }: { actions?: React.ReactNode }) => <AdminHeader title="Academy Payouts" meta={<SampleBadge />} description="Review and track payouts of Academy earnings. Approving a payout does not transfer money; processing and completion are recorded separately." actions={actions} />;

/* ================= Screen 10 — payout dashboard ================= */
export function PayoutsHome() {
  const { payouts, cur } = useFin();
  const { orgs, dataMode } = useAdmin();
  const { goFin } = useFinNav();
  const loading = useLoading('po-home');
  const ledgers = useMemo(() => FIN_ACADEMIES.map((v) => ({ v, l: academyLedger(v.orgId, payouts) })), [payouts]);
  const toUsd = (amt: number, c: string) => amt * fxUsd(c as 'USD', '2026-12');
  const payable = ledgers.reduce((s, { l }) => s + toUsd(l.available + l.inFlight + l.hold, l.currency), 0);
  const holdUsd = ledgers.reduce((s, { l }) => s + toUsd(l.hold, l.currency), 0);
  const n = (s: PayoutStatus) => payouts.filter((p) => p.status === s);
  const sumRep = (ps: Payout[]) => money(toRep(ps.reduce((s, p) => s + payoutUsd(p), 0), cur), cur);
  const monthly = MONTHS.slice(12).map((m) => ({ m, v: toRep(payouts.filter((p) => p.status === 'Completed' && payoutDone(p)?.slice(0, 7) === m).reduce((s, p) => s + payoutUsd(p), 0), cur) }));
  const byAcademy = FIN_ACADEMIES.map((v) => ({ k: orgById(orgs, v.orgId)?.name ?? v.orgId, v: toRep(payouts.filter((p) => p.academyId === v.orgId && p.status === 'Completed' && (payoutDone(p) ?? '') >= '2026-01-01').reduce((s, p) => s + payoutUsd(p), 0), cur) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const dist = STATUSES.map((s) => ({ k: s, v: n(s).length, color: STATUS_COLOR[s] })).filter((x) => x.v);
  if (dataMode === 'error') return <><Header /><PayTabs value="home" /><LoadError what="payouts" onRetry={() => goFin('fin-payouts')} /></>;
  if (dataMode === 'empty') return <><Header /><PayTabs value="home" /><EmptyState icon="banknote" title="No payouts yet" body="Academies can request a payout once they have settled earnings." /></>;
  const Tile = ({ label, value, sub, icon, tone, onClick }: { label: string; value: string; sub: string; icon: Parameters<typeof Icon>[0]['name']; tone: string; onClick: () => void }) => (
    <button onClick={onClick} aria-busy={loading || undefined} aria-label={loading ? `${label} (loading)` : undefined} className={cx('flex h-full flex-col rounded-card border border-line bg-surface p-4 text-start shadow-card hover:shadow-pop cursor-pointer', focusRing)}>
      {loading ? <div className="h-[86px] w-full animate-pulse rounded bg-surface-2" /> : <><span className="flex w-full items-center justify-between gap-2"><span className="text-[13px] font-medium text-ink-2">{label}</span><span className={cx('flex h-8 w-8 items-center justify-center rounded-control', tone)}><Icon name={icon} size={16} /></span></span>
        <span className="mt-2 text-[22px] font-semibold tabular">{value}</span><span className="mt-auto text-[12px] text-ink-3">{sub}</span></>}
    </button>);
  return (
    <>
      <Header actions={<div className="w-full sm:w-44"><CurrencySelect id="po-c" /></div>} />
      <PayTabs value="home" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Total payable to Academies" value={money(toRep(payable, cur), cur, { compact: true })} sub={`Incl. ${money(toRep(holdUsd, cur), cur, { compact: true })} in hold period`} icon="wallet" tone="bg-brand-50 text-brand-dark" onClick={() => goFin('fin-payouts', 'accounts')} />
        <Tile label="Pending payout requests" value={String(n('Requested').length)} sub={sumRep(n('Requested'))} icon="inbox" tone="bg-warning-50 text-warning-700" onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'Requested' } })} />
        <Tile label="Payouts under review" value={String(n('Under review').length + n('On hold').length)} sub={`${n('On hold').length} on hold`} icon="eye" tone="bg-info-50 text-info-700" onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'Under review' } })} />
        <Tile label="Approved payouts" value={String(n('Approved').length + n('Processing').length)} sub={`${n('Processing').length} processing · not yet paid`} icon="check" tone="bg-brand-50 text-brand-dark" onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'Approved' } })} />
        <Tile label="Completed payouts" value={String(n('Completed').length)} sub={`${sumRep(n('Completed').filter((p) => (payoutDone(p) ?? '') >= '2026-12-01'))} this month`} icon="check-circle" tone="bg-success-50 text-success-700" onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'Completed' } })} />
        <Tile label="Failed payouts" value={String(n('Failed').length)} sub="Funds returned to Academy balance" icon="x-circle" tone="bg-error-50 text-error-700" onClick={() => goFin('fin-payouts', 'list', { filter: { status: 'Failed' } })} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title="Payout trends" subtitle={`Completed payouts per month · 2026 · ${cur}`} table={{ head: ['Month', `Completed (${cur})`], rows: monthly.map((x) => [monthLabel(x.m), money(x.v, cur)]) }}>
          <GroupedBars labels={monthly.map((x) => monthLabel(x.m).slice(0, 3))} format={(v) => money(v, cur)} series={[{ name: 'Completed payouts', color: SERIES[0], values: monthly.map((x) => x.v) }]} height={180} />
        </ChartCard>
        <ChartCard title="Payout status distribution" subtitle="All payout requests" table={{ head: ['Status', 'Payouts'], rows: dist.map((x) => [x.k, x.v]) }}><HBarList items={dist.map((x) => ({ ...x, icon: <span className="h-2 w-2 rounded-full" style={{ background: x.color }} /> }))} /></ChartCard>
        <ChartCard className="xl:col-span-3" title="Payouts by Academy" subtitle={`Completed in 2026 · ${cur}`} table={{ head: ['Academy', `Completed (${cur})`], rows: byAcademy.map((x) => [x.k, money(x.v, cur)]) }}><HBarList items={byAcademy} color={SERIES[1]} format={(v) => money(v, cur)} /></ChartCard>
      </div>
      <p className="mt-3 text-[12px] text-ink-3">Payouts are made in each Academy’s settlement currency. Totals here are converted to {cur} for comparison only.</p>
    </>
  );
}

/* ================= Screen 11 — payout list ================= */
type F = { q: string; academy: string; status: string; currency: string; range: string; method: string };
const EMPTY: F = { q: '', academy: '', status: '', currency: '', range: 'all', method: '' };
type SK = 'id' | 'requestDate' | 'due' | 'payable';
export function PayoutListPage() {
  const { payouts } = useFin();
  const { orgs, dataMode } = useAdmin();
  const { goFin, rfilter } = useFinNav();
  const [f, setF] = useState<F>({ ...EMPTY, ...rfilter });
  const [showF, setShowF] = useState(!!rfilter);
  const [sort, setSort] = useState<Sort<SK>>({ k: 'requestDate', d: -1 });
  const [page, setPage] = useState(1);
  const [exp, setExp] = useState<ReportDoc | null>(null);
  const [retry, setRetry] = useState(0);
  const loading = useLoading(`po-list-${retry}`);
  useEffect(() => setPage(1), [f]);
  const name = (id: string) => orgById(orgs, id)?.name ?? id;
  const all = dataMode === 'empty' ? [] : payouts;
  const R = f.range === 'all' ? { from: '0', to: '9' } : PERIODS[f.range as PeriodKey];
  const rows = all.filter((p) => (!f.q.trim() || `${p.id} ${name(p.academyId)}`.toLowerCase().includes(f.q.trim().toLowerCase())) && (!f.academy || p.academyId === f.academy)
    && (!f.status || (f.status === 'open' ? IN_FLIGHT.includes(p.status) : p.status === f.status)) && (!f.currency || p.currency === f.currency) && p.requestDate >= R.from && p.requestDate <= R.to && (!f.method || p.method.type === f.method))
    .sort(cmp((p) => (sort.k === 'payable' ? payoutUsd(p) : p[sort.k]), sort.d));
  const fc = (['academy', 'status', 'currency', 'method'] as const).filter((k) => f[k]).length + (f.range !== 'all' ? 1 : 0);
  const exportIt = () => setExp({ title: 'Payout report', period: f.range === 'all' ? 'All requests' : PERIODS[f.range as PeriodKey].label, filters: [f.status && `Status: ${f.status === 'open' ? 'In progress' : f.status}`, f.academy && `Academy: ${name(f.academy)}`, f.currency && `Currency: ${f.currency}`].filter(Boolean) as string[],
    summary: [{ k: 'Payouts', v: String(rows.length) }, ...CURS.map((c) => ({ k: `Payable (${c})`, v: money(rows.filter((p) => p.currency === c).reduce((s, p) => s + p.payable, 0), c) }))],
    head: ['Payout', 'Academy', 'Requested', 'Payable', 'Currency', 'Status', 'Request date'], rows: rows.map((p) => [p.id, name(p.academyId), money(p.requested, p.currency), money(p.payable, p.currency), p.currency, p.status, dd(p.requestDate)]), note: 'Amounts are in each payout’s settlement currency; totals are kept per currency.' });
  return (
    <>
      <Header actions={<Button variant="outline" leftIcon="download" onClick={exportIt}>Export</Button>} />
      <PayTabs value="list" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search payout ID or Academy" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap gap-2 md:ms-auto"><Button size="sm" variant={f.status === 'open' ? 'secondary' : 'outline'} onClick={() => setF({ ...f, status: f.status === 'open' ? '' : 'open' })}>In progress</Button><Button variant={showF ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowF(!showF)} aria-expanded={showF}>Filters{fc > 0 && <Badge tone="brand" className="ms-1">{fc}</Badge>}</Button></div>
        </div>
        {showF && <div className="grid grid-cols-1 gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Field label="Academy" htmlFor="pl-v"><Select id="pl-v" value={f.academy} onChange={(academy) => setF({ ...f, academy })} options={[{ value: '', label: 'All Academies' }, ...FIN_ACADEMIES.map((v) => ({ value: v.orgId, label: name(v.orgId) }))]} /></Field>
          <Field label="Payout status" htmlFor="pl-s"><Select id="pl-s" value={f.status} onChange={(status) => setF({ ...f, status })} options={[{ value: '', label: 'All statuses' }, { value: 'open', label: 'In progress' }, ...STATUSES.map((s) => ({ value: s, label: s }))]} /></Field>
          <Field label="Currency" htmlFor="pl-c"><Select id="pl-c" value={f.currency} onChange={(currency) => setF({ ...f, currency })} options={[{ value: '', label: 'All currencies' }, ...CURS.map((c) => ({ value: c, label: c }))]} /></Field>
          <Field label="Request date" htmlFor="pl-d"><Select id="pl-d" value={f.range} onChange={(range) => setF({ ...f, range })} options={[{ value: 'all', label: 'Any date' }, ...(Object.keys(PERIODS) as PeriodKey[]).map((k) => ({ value: k, label: PERIODS[k].label }))]} /></Field>
          <Field label="Payout method" htmlFor="pl-m"><Select id="pl-m" value={f.method} onChange={(method) => setF({ ...f, method })} options={[{ value: '', label: 'All methods' }, { value: 'Bank transfer', label: 'Bank transfer' }, { value: 'PayPal', label: 'PayPal' }]} /></Field>
          <div className="flex items-end"><Button size="sm" variant="ghost" disabled={!fc} onClick={() => setF({ ...EMPTY, q: f.q })}>Clear filters</Button></div>
        </div>}
        {dataMode === 'error' ? <LoadError what="payouts" onRetry={() => setRetry(retry + 1)} /> : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="banknote" title="No payout requests" body="Requests appear here when Academies ask for their settled earnings." />
          : !rows.length ? <NoResults q={f.q} filtered={fc > 0} onClear={() => setF(fc ? { ...EMPTY, q: f.q } : { ...f, q: '' })} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1080px]">
                <thead className="border-b border-line bg-surface-2"><tr><SortTh k="id" label="Payout ID" sort={sort} setSort={setSort} /><SortTh label="Academy" sort={sort} setSort={setSort} /><SortTh k="payable" label="Payable amount" sort={sort} setSort={setSort} className="text-end" /><SortTh label="Currency" sort={sort} setSort={setSort} /><SortTh label="Payout method" sort={sort} setSort={setSort} /><SortTh k="requestDate" label="Request date" sort={sort} setSort={setSort} /><SortTh k="due" label="Due date" sort={sort} setSort={setSort} /><SortTh label="Status" sort={sort} setSort={setSort} /><th className="w-28"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody className="divide-y divide-line">{rows.slice((page - 1) * 12, page * 12).map((p) => (
                  <tr key={p.id} className="hover:bg-surface-2">
                    <td className="px-3 py-2.5"><button onClick={() => goFin('fin-payouts', 'payout', { id: p.id })} className={cx('font-mono text-[12px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.id}</button><span className="block text-[11px] text-ink-3">{monthLabel(p.period)} {p.period.slice(0, 4)} earnings</span></td>
                    <td className="whitespace-nowrap px-3 text-[13px]">{name(p.academyId)}</td>
                    <td className="px-3 text-end text-[13px]"><Money v={p.payable} cur={p.currency} strong /></td>
                    <td className="px-3 text-[13px]">{p.currency}</td>
                    <td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{p.method.type} · <span className="font-mono text-[12px]">{p.method.masked}</span></td>
                    <td className="whitespace-nowrap px-3 text-[13px] tabular">{dd(p.requestDate)}</td>
                    <td className={cx('whitespace-nowrap px-3 text-[13px] tabular', IN_FLIGHT.includes(p.status) && p.due < TODAY ? 'font-medium text-error-700' : 'text-ink-3')}>{dd(p.due)}{IN_FLIGHT.includes(p.status) && p.due < TODAY && ' · overdue'}</td>
                    <td className="px-3"><PayoutBadge s={p.status} /></td>
                    <td className="px-2"><Button size="sm" variant="ghost" onClick={() => goFin('fin-payouts', 'payout', { id: p.id, dialog: ['Requested', 'Under review'].includes(p.status) ? 'approve' : undefined })}>{['Requested', 'Under review'].includes(p.status) ? 'Review' : 'View'}</Button></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{rows.slice((page - 1) * 12, page * 12).map((p) => (
              <li key={p.id}><button onClick={() => goFin('fin-payouts', 'payout', { id: p.id })} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}><span className="flex items-center justify-between"><span className="font-mono text-[12px] text-ink-3">{p.id}</span><PayoutBadge s={p.status} /></span><span className="mt-1 flex items-center justify-between text-[14px]"><span className="truncate font-medium">{name(p.academyId)}</span><Money v={p.payable} cur={p.currency} strong /></span><span className="text-[12px] text-ink-3">Requested {dd(p.requestDate)} · due {dd(p.due)}</span></button></li>))}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 12))} onPage={setPage} total={rows.length} pageSize={12} /></div>
          </>}
      </section>
      {exp && <ReportPreview doc={exp} onClose={() => setExp(null)} />}
    </>
  );
}

/* ================= actions ================= */
type Act = 'review' | 'approve' | 'reject' | 'hold' | 'processing' | 'completed' | 'failed' | 'resume' | 'retry';
const ACT: Record<Act, { title: string; cta: string; next: PayoutStatus; reason?: boolean; tone: 'success' | 'error' | 'warning' | 'brand' | 'info'; icon: Parameters<typeof Icon>[0]['name']; body: string }> = {
  review: { title: 'Start payout review', cta: 'Start review', next: 'Under review', tone: 'info', icon: 'eye', body: 'Mark the request as under review while you check the balance and earnings.' },
  approve: { title: 'Approve payout', cta: 'Approve payout', next: 'Approved', tone: 'success', icon: 'check-circle', body: '' },
  reject: { title: 'Reject payout request', cta: 'Reject request', next: 'Rejected', reason: true, tone: 'error', icon: 'x-circle', body: 'The request is closed. The amount stays in the Academy’s available balance and the Academy can submit a new request.' },
  hold: { title: 'Place payout on hold', cta: 'Place on hold', next: 'On hold', reason: true, tone: 'warning', icon: 'lock', body: 'The payout is paused until you resume the review. The Academy sees that it is on hold.' },
  processing: { title: 'Mark as processing', cta: 'Mark processing', next: 'Processing', tone: 'brand', icon: 'refresh', body: 'Record that the payout was sent to the payout provider. In this prototype nothing is sent.' },
  completed: { title: 'Mark as completed', cta: 'Mark completed', next: 'Completed', tone: 'success', icon: 'check-circle', body: 'Record that the provider confirmed the Academy received the funds. In the live product this follows the provider’s confirmation.' },
  failed: { title: 'Mark as failed', cta: 'Mark failed', next: 'Failed', reason: true, tone: 'error', icon: 'x-circle', body: 'Record that the transfer failed. The amount returns to the Academy’s available balance.' },
  resume: { title: 'Resume review', cta: 'Resume review', next: 'Under review', tone: 'info', icon: 'eye', body: 'Take the payout off hold and continue the review.' },
  retry: { title: 'Re-approve failed payout', cta: 'Re-approve', next: 'Approved', reason: true, tone: 'brand', icon: 'refresh', body: 'Approve the payout again after the Academy corrects their payout details.' },
};
const NEXT: Partial<Record<PayoutStatus, Act[]>> = { Requested: ['review', 'approve', 'hold', 'reject'], 'Under review': ['approve', 'hold', 'reject'], Approved: ['processing', 'hold'], Processing: ['completed', 'failed'], 'On hold': ['resume', 'reject'], Failed: ['retry'] };
function usePayoutUpdate() {
  const { setPayouts, logAudit } = useFin();
  const { toast, orgs } = useAdmin();
  return (p: Payout, act: Act, reason: string, patch: Partial<Payout> = {}) => {
    const A = ACT[act];
    setPayouts((ps) => ps.map((x) => (x.id === p.id ? { ...x, ...patch, status: A.next, reviewer: x.reviewer ?? ADMIN.name, note: A.reason ? reason : x.note, history: [...x.history, { at: nowStamp(), by: ADMIN.name, status: A.next, text: `${A.next}${reason ? ` — ${reason}` : ''}${act === 'approve' ? ' (no funds transferred)' : ''}` }] } : x)));
    logAudit({ action: `${A.cta.replace(/payout|request/i, '').trim()} payout`, module: 'Payouts', target: `${p.id} ${orgById(orgs, p.academyId)?.name ?? ''}`, result: 'Success', desc: `Payout moved from ${p.status} to ${A.next}.`, before: p.status, after: A.next, reason: reason || undefined });
    toast({ tone: 'success', title: `${p.id}: ${A.next}`, body: act === 'approve' ? 'Approved. No funds were transferred — processing and completion are separate steps.' : PROTO });
  };
}
function ActionDialog({ p, act, onClose }: { p: Payout; act: Act; onClose: () => void }) {
  const update = usePayoutUpdate();
  const A = ACT[act];
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const err = A.reason && reason.trim().length < 10 ? 'Give a reason of at least 10 characters' : '';
  const go = async () => { if (err) { setTouched(true); return; } setBusy(true); await new Promise((r) => setTimeout(r, 650)); setBusy(false); update(p, act, reason.trim()); onClose(); };
  return (
    <Modal open onClose={onClose} title={A.title} icon={A.icon} tone={A.tone} description={`${p.id} · ${money(p.payable, p.currency)}`} footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={A.tone === 'error' ? 'destructive' : 'primary'} loading={busy} onClick={go}>{A.cta}</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2"><p>{A.body}</p>
        <Field label={A.reason ? 'Reason' : 'Note'} htmlFor="pa-r" required={A.reason} optional={!A.reason} hint="Recorded in the payout history and audit log." error={touched && err ? err : undefined}><Textarea id="pa-r" rows={3} value={reason} invalid={touched && !!err} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

/* ================= Screen 13 — payout review dialog ================= */
export function PayoutReviewDialog({ p, onClose }: { p: Payout; onClose: () => void }) {
  const { payouts } = useFin();
  const { orgs } = useAdmin();
  const update = usePayoutUpdate();
  const o = orgById(orgs, p.academyId); const v = finAcademy(p.academyId);
  const l = academyLedger(p.academyId, payouts);
  const availableFor = round2(l.available + (IN_FLIGHT.includes(p.status) ? p.payable : 0));
  const short = round2(p.payable - availableFor);
  const outstanding = ADJUSTMENTS.filter((a) => a.academyId === p.academyId && a.payoutMonth > p.period);
  const [amount, setAmount] = useState<'requested' | 'available'>('requested');
  const [notes, setNotes] = useState('');
  const [checks, setChecks] = useState({ balance: false, details: false, confirm: false });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const blocked = short > 0 && amount === 'requested';
  const err = blocked ? 'The requested amount is more than the available balance' : !checks.balance || !checks.details || !checks.confirm ? 'Complete all three confirmations' : '';
  const finalAmt = amount === 'available' && short > 0 ? availableFor : p.payable;
  const go = async () => { if (err) { setTouched(true); return; } setBusy(true); await new Promise((r) => setTimeout(r, 750)); setBusy(false); update(p, 'approve', notes.trim(), finalAmt !== p.payable ? { payable: finalAmt, fee: round2(Math.min(25, finalAmt * 0.005)) } : {}); onClose(); };
  return (
    <Modal open onClose={onClose} size="lg" icon="banknote" tone="success" title="Review and approve payout" description={`${p.id} · ${o?.name}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={go} disabled={blocked}>Approve {money(finalAmt, p.currency)}</Button></>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-card border border-line p-3">{o && <OrgLogo o={o} size={40} />}<div className="min-w-0"><p className="font-semibold">{o?.name}</p><p className="text-[12px] text-ink-3">{p.academyId} · {o?.country} · {v.contact.name}</p></div><Badge tone={o?.status === 'Active' ? 'success' : 'warning'} className="ms-auto">{o?.status}</Badge></div>
        {o?.status !== 'Active' && <Alert tone="warning" title={`Organization is ${o?.status?.toLowerCase()}`}>Check with the organization management team before approving a payout to a non-active Academy.</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DL cols={1} rows={[['Payout amount requested', <b>{money(p.requested, p.currency)}</b>], ['Settlement currency', p.currency], ['Payout method', `${p.method.type} · ${p.method.masked}`], ['Earnings period', `${monthLabel(p.period)} ${p.period.slice(0, 4)}`]]} />
          <DL cols={1} rows={[['Available Academy balance', <b className={short > 0 ? 'text-error-700' : 'text-success-700'}>{money(availableFor, p.currency)}</b>], ['In hold period (not available)', money(l.hold, p.currency)], ['Other payouts in progress', money(round2(l.inFlight - (IN_FLIGHT.includes(p.status) ? p.payable : 0)), p.currency)], ['Outstanding adjustments', outstanding.length ? outstanding.map((a) => `${a.id} ${money(a.amount, a.currency, { sign: true })}`).join(', ') : 'None']]} />
        </div>
        {short > 0 && <Alert tone="error" title="Insufficient payout balance">{`The request is ${money(short, p.currency)} more than the settled balance available today. Earnings in the ${7}-day hold period cannot be paid yet.`}</Alert>}
        {short > 0 && <fieldset><legend className="mb-1.5 text-[13px] font-medium">Amount to approve</legend><div className="flex flex-col gap-2 sm:flex-row">{(['requested', 'available'] as const).map((k) => <label key={k} className={cx('flex flex-1 cursor-pointer items-center gap-2 rounded-control border p-2.5 text-[13px]', amount === k ? 'border-brand bg-brand-50' : 'border-line')}><input type="radio" name="pr-amt" checked={amount === k} onChange={() => setAmount(k)} className="accent-[var(--color-brand,#0D9488)]" />{k === 'requested' ? `Requested amount (${money(p.payable, p.currency)}) — blocked` : `Available balance only (${money(availableFor, p.currency)})`}</label>)}</div></fieldset>}
        <Field label="Review notes" htmlFor="pr-n" optional hint="Visible to finance administrators."><Textarea id="pr-n" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="space-y-2 rounded-control border border-line p-3">
          <Checkbox checked={checks.balance} onChange={(c) => setChecks({ ...checks, balance: c })} label="Amount is within the settled available balance" />
          <Checkbox checked={checks.details} onChange={(c) => setChecks({ ...checks, details: c })} label="Payout method belongs to this verified Academy" description="Only the masked details are shown; full account numbers are never displayed." />
          <Checkbox checked={checks.confirm} onChange={(c) => setChecks({ ...checks, confirm: c })} label="I understand approval does not transfer funds" description="The payout moves to Approved. Processing and completion are recorded separately." />
          {touched && err && <p className="text-[13px] text-error-700" role="alert">{err}</p>}
        </div>
      </div>
    </Modal>
  );
}

/* ================= Screen 12 — payout details ================= */
export function PayoutPage() {
  const { payouts } = useFin();
  const { orgs, go } = useAdmin();
  const { goFin, rid, rdialog } = useFinNav();
  const p = payouts.find((x) => x.id === rid);
  const [dlg, setDlg] = useState<Act | null>(rdialog && rdialog !== 'approve' ? (rdialog as Act) : null);
  const [review, setReview] = useState(rdialog === 'approve');
  const loading = useLoading(`po-${rid}`);
  if (!p) return <EmptyState icon="banknote" title="Payout not found" action={<Button onClick={() => goFin('fin-payouts', 'list')}>Back to payouts</Button>} />;
  const o = orgById(orgs, p.academyId); const v = finAcademy(p.academyId);
  const txs = TXNS.filter((t) => t.academyId === p.academyId && t.month === p.period);
  const S = (f: (t: (typeof txs)[number]) => number) => round2(txs.reduce((s, t) => s + f(t) * t.fxSettle, 0));
  const adj = ADJUSTMENTS.filter((a) => a.academyId === p.academyId && a.payoutMonth === p.period);
  const gross = S((t) => (t.status === 'Pending' || t.status === 'Failed' ? 0 : t.gross - t.discount));
  const refunds = S((t) => t.refund); const cbs = S((t) => t.chargeback); const com = S((t) => t.commission); const adjSum = round2(adj.reduce((s, a) => s + a.amount, 0));
  const finalBal = round2(gross - refunds - cbs - com + adjSum);
  const actions = NEXT[p.status] ?? [];
  return (
    <>
      <AdminHeader back={{ label: 'Payout requests', onClick: () => goFin('fin-payouts', 'list') }} title={`Payout ${p.id}`} meta={<><PayoutBadge s={p.status} /><SampleBadge /></>} description={`${o?.name} · ${monthLabel(p.period)} ${p.period.slice(0, 4)} earnings · requested ${dd(p.requestDate)}`}
        actions={<Button variant="outline" leftIcon="wallet" onClick={() => goFin('fin-payouts', 'account', { id: p.academyId })}>Academy account</Button>} />
      {p.status === 'Approved' && <div className="mb-4"><Alert tone="info" title="Approved — funds not yet sent">Approval does not transfer funds. Mark the payout as processing when it is sent to the payout provider.</Alert></div>}
      {p.status === 'Failed' && <div className="mb-4"><Alert tone="error" title="Payout failed">{p.note} The amount has returned to the Academy’s available balance.</Alert></div>}
      {p.status === 'On hold' && <div className="mb-4"><Alert tone="warning" title="On hold">{p.note}</Alert></div>}
      {p.status === 'Rejected' && <div className="mb-4"><Alert tone="error" title="Rejected">{p.note}</Alert></div>}
      {p.replaces && <div className="mb-4"><Alert tone="info" title={`Re-issue of ${p.replaces}`}>This payout replaced a failed transfer for the same earnings period.</Alert></div>}
      {loading ? <TableSkeleton rows={6} /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Panel title="Academy information"><div className="mb-3 flex items-center gap-3">{o && <OrgLogo o={o} size={36} />}<button onClick={() => go({ name: 'org', id: p.academyId })} className={cx('text-[14px] font-semibold text-brand-dark hover:underline cursor-pointer', focusRing)}>{o?.name}</button></div>
                <DL cols={1} rows={[['Academy ID', p.academyId], ['Primary contact', `${v.contact.name} · ${v.contact.email}`], ['Country', o?.country ?? '—'], ['Organization status', o?.status ?? '—']]} /></Panel>
              <Panel title="Payout information"><DL cols={1} rows={[['Payout ID', <span className="font-mono text-[13px]">{p.id}</span>], ['Payout method', <span>{p.method.type} · {p.method.label}<br /><span className="font-mono text-[12px] text-ink-3">{p.method.masked}</span></span>], ['Currency', p.currency], ['Requested amount', money(p.requested, p.currency)], ['Payable amount', <b>{money(p.payable, p.currency)}</b>], ['Processing fee', money(-p.fee, p.currency)], ['Net payout amount', <b className="text-success-700">{money(round2(p.payable - p.fee), p.currency)}</b>], ['Due date', dd(p.due)]]} /></Panel>
            </div>
            <Panel title={`Earnings breakdown · ${monthLabel(p.period)} ${p.period.slice(0, 4)} · ${p.currency}`}>
              <dl className="divide-y divide-line text-[14px]">
                {([['Gross sales (after discounts)', gross], ['Refund deductions', -refunds], ['Chargebacks (disputed)', -cbs], ['Platform commission', -com], ['Adjustments', adjSum]] as [string, number][]).map(([k, x]) => <div key={k} className="flex justify-between gap-3 py-2"><dt>{k}</dt><dd><Money v={x} cur={p.currency} sign={k === 'Adjustments'} /></dd></div>)}
                <div className="-mx-3 flex justify-between gap-3 bg-surface-2 px-3 py-2 font-semibold"><dt>Final payable balance for the period</dt><dd><Money v={finalBal} cur={p.currency} /></dd></div>
              </dl>
              {Math.abs(finalBal - p.payable) > 0.01 && p.status !== 'Rejected' && <p className="mt-2 text-[12px] text-warning-700">The payable amount differs from the period balance by {money(round2(p.payable - finalBal), p.currency, { sign: true })} because the Academy requested a different amount.</p>}
              {adj.length > 0 && <ul className="mt-3 space-y-1 text-[12px] text-ink-2">{adj.map((a) => <li key={a.id}><b>{a.id}</b> {money(a.amount, a.currency, { sign: true })} — {a.reason} ({a.by})</li>)}</ul>}
              <h3 className="mb-2 mt-5 text-[13px] font-semibold">Related transactions ({txs.length})</h3>
              <div className="relative max-h-[320px] overflow-auto rounded-control border border-line">
                <table className="w-full min-w-[640px] text-[13px]"><thead className="sticky top-0 bg-surface-2"><tr>{['Transaction', 'Date', 'Product', 'Settlement', `Academy earnings (${p.currency})`].map((h, i) => <th key={h} scope="col" className={cx('whitespace-nowrap px-3 py-2 font-semibold text-ink-3', i === 4 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">{txs.map((t) => { const s = settlementOf(t); return <tr key={t.id}><td className="px-3 py-1.5"><button onClick={() => goFin('fin-tx', 'tx', { id: t.id })} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.id}</button></td><td className="whitespace-nowrap px-3 tabular text-ink-3">{dd(t.at)}</td><td className="max-w-[200px] truncate px-3">{productById(t.productId).title}</td><td className="px-3"><Badge tone={SETTLE_TONE[s]}>{s}</Badge></td><td className="px-3 text-end"><Money v={t.settleEarn} cur={p.currency} /></td></tr>; })}</tbody></table>
              </div>
            </Panel>
            <Panel title="Payout history"><Timeline items={[...p.history].reverse().map((h, i) => ({ id: `${p.id}-${i}`, at: h.at, actor: h.by, icon: h.status === 'Note' ? 'message' : PAYOUT_ICON[h.status], tone: h.status === 'Note' ? 'neutral' : (PAYOUT_TONE[h.status] as 'success'), text: h.status === 'Note' ? 'note' : h.status.toLowerCase(), detail: h.text }))} /><p className="mt-3 flex items-center gap-1.5 text-[12px] text-ink-3"><Icon name="lock" size={12} />Payout history is append-only.</p></Panel>
          </div>
          <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
            <Panel title="Administrative actions">
              {actions.length ? <div className="space-y-2">{actions.map((a) => <Button key={a} className="w-full justify-start" variant={a === 'approve' ? 'primary' : a === 'reject' || a === 'failed' ? 'destructive' : 'outline'} leftIcon={ACT[a].icon} onClick={() => (a === 'approve' ? setReview(true) : setDlg(a))}>{ACT[a].cta}</Button>)}</div>
                : <p className="text-[13px] text-ink-3">{p.status === 'Completed' ? 'This payout is complete. Completed payouts cannot be changed.' : 'This request is closed.'}</p>}
              <ol className="mt-4 flex flex-wrap items-center gap-1 text-[11px] text-ink-3" aria-label="Payout workflow">{(['Requested', 'Under review', 'Approved', 'Processing', 'Completed'] as PayoutStatus[]).map((s, i) => <li key={s} className="flex items-center gap-1"><span className={cx('rounded px-1.5 py-0.5', p.status === s ? 'bg-brand-50 font-semibold text-brand-dark' : '')}>{s}</span>{i < 4 && <Icon name="chevron-right" size={11} className="rtl:-scale-x-100" />}</li>)}</ol>
              <p className="mt-3 text-[12px] text-ink-3">Reject, hold and failure need a reason. Every action is recorded. {PROTO}</p>
            </Panel>
          </aside>
        </div>)}
      {dlg && <ActionDialog p={p} act={dlg} onClose={() => setDlg(null)} />}
      {review && <PayoutReviewDialog p={p} onClose={() => setReview(false)} />}
    </>
  );
}

/* ================= Academy accounts list ================= */
export function AccountsPage() {
  const { payouts } = useFin();
  const { orgs, dataMode } = useAdmin();
  const { goFin } = useFinNav();
  const loading = useLoading('accounts');
  const rows = FIN_ACADEMIES.map((v) => ({ v, l: academyLedger(v.orgId, payouts) }));
  return (
    <>
      <Header /><PayTabs value="accounts" />
      <section className="rounded-card border border-line bg-surface shadow-card">
        {dataMode === 'error' ? <LoadError what="Academy accounts" onRetry={() => goFin('fin-payouts', 'accounts')} /> : loading ? <TableSkeleton /> : dataMode === 'empty' ? <EmptyState icon="wallet" title="No Academy accounts" body="An account opens when an Academy makes its first sale." /> : (
          <div className="relative overflow-x-auto"><table className="w-full min-w-[900px]">
            <thead className="border-b border-line bg-surface-2"><tr>{['Academy', 'Currency', 'Academy earnings (all time)', 'In hold period', 'Completed payouts', 'Payouts in progress', 'Available balance', ''].map((h, i) => <th key={i} scope="col" className={cx('whitespace-nowrap px-3 py-2.5 text-[12px] font-semibold text-ink-3', i >= 2 && i <= 6 ? 'text-end' : 'text-start')}>{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{rows.map(({ v, l }) => (
              <tr key={v.orgId} className="hover:bg-surface-2">
                <td className="px-3 py-2.5"><button onClick={() => goFin('fin-payouts', 'account', { id: v.orgId })} className={cx('text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{orgById(orgs, v.orgId)?.name}</button><span className="block text-[12px] text-ink-3">{v.industry}</span></td>
                <td className="px-3 text-[13px]">{l.currency}</td>
                <td className="px-3 text-end text-[13px]"><Money v={l.earnings} cur={l.currency} /></td>
                <td className="px-3 text-end text-[13px]"><Money v={l.hold} cur={l.currency} /></td>
                <td className="px-3 text-end text-[13px]"><Money v={l.paid} cur={l.currency} /></td>
                <td className="px-3 text-end text-[13px]"><Money v={l.inFlight} cur={l.currency} /></td>
                <td className="px-3 text-end text-[13px]"><Money v={l.available} cur={l.currency} strong /></td>
                <td className="px-2"><Button size="sm" variant="ghost" onClick={() => goFin('fin-payouts', 'account', { id: v.orgId })}>Statement</Button></td>
              </tr>))}</tbody></table></div>)}
      </section>
      <p className="mt-2 text-[12px] text-ink-3">Each Academy is paid in its own settlement currency. Balances are not combined across currencies.</p>
    </>
  );
}

/* ================= Screen 14 — Academy financial account summary ================= */
export function AccountPage() {
  const { payouts } = useFin();
  const { orgs, go } = useAdmin();
  const { goFin, rid } = useFinNav();
  const [period, setPeriod] = useState<PeriodKey | 'all'>('ytd');
  const [settle, setSettle] = useState('');
  const [page, setPage] = useState(1);
  const loading = useLoading(`acct-${rid}`);
  useEffect(() => setPage(1), [period, settle]);
  const v = FIN_ACADEMIES.find((x) => x.orgId === rid);
  if (!v) return <EmptyState icon="wallet" title="Academy account not found" action={<Button onClick={() => goFin('fin-payouts', 'accounts')}>Back to Academy accounts</Button>} />;
  const o = orgById(orgs, v.orgId);
  const R = period === 'all' ? { from: '0000', to: '9999', label: 'All time' } : PERIODS[period];
  const l = academyLedger(v.orgId, payouts, R.from, R.to);
  const paidInPeriod = round2(payouts.filter((p) => p.academyId === v.orgId && p.status === 'Completed' && (payoutDone(p) ?? '') >= R.from && (payoutDone(p) ?? '') <= R.to).reduce((s, p) => s + p.payable, 0));
  const txs = l.txs.filter((t) => !settle || settlementOf(t) === settle);
  const C = l.currency;
  const cards: [string, number, string?][] = [['Total sales', l.sales, 'After discounts'], ['Total refunds', -l.refunds], ['Platform commission', -l.commission], ['Academy earnings', l.earnings, `Chargebacks ${money(-l.chargebacks, C)}`], ['Pending settlement', l.hold, 'In 7-day hold period'], ['Completed payouts', paidInPeriod, 'Paid in this period'], ['Adjustments', l.adjustments, 'With recorded reasons'], ['Available balance', l.available, 'As of today, after payouts in progress']];
  return (
    <>
      <AdminHeader back={{ label: 'Academy accounts', onClick: () => goFin('fin-payouts', 'accounts') }} title={`${o?.name} · financial account`} meta={<><Badge tone="neutral">{C} settlement</Badge><SampleBadge /></>}
        description={<span className="flex flex-wrap gap-x-3"><span>{v.orgId}</span><span>{v.industry}</span><span>{v.method.type} {v.method.masked}</span></span>}
        actions={<><div className="w-full sm:w-56"><Select id="ac-p" value={period} onChange={(x) => setPeriod(x as PeriodKey)} options={[{ value: 'all', label: 'All time' }, ...(Object.keys(PERIODS) as PeriodKey[]).map((k) => ({ value: k, label: PERIODS[k].label }))]} /></div><Button variant="outline" onClick={() => go({ name: 'org', id: v.orgId })}>Organization</Button></>} />
      {l.available < 0 && <div className="mb-4"><Alert tone="error" title="Insufficient balance for payouts in progress">{`Payouts in progress exceed the settled balance by ${money(-l.available, C)}. Review the open request before approving.`}</Alert></div>}
      {loading ? <TableSkeleton rows={3} /> : <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([k, x, hint]) => (
        <div key={k} className={cx('rounded-card border bg-surface p-4 shadow-card', k === 'Available balance' ? 'border-brand/40 bg-brand-50/50' : 'border-line')}><p className="text-[13px] text-ink-2">{k}</p><p className="mt-1 text-[20px] font-semibold"><Money v={x} cur={C} /></p>{hint && <p className="text-[12px] text-ink-3">{hint}</p>}</div>))}</div>}
      <p className="mt-2 text-[12px] text-ink-3">Statement period: {R.label}. Academy earnings = sales − refunds − chargebacks − commission. Only settled earnings are available for payout.</p>
      <section className="mt-5 rounded-card border border-line bg-surface shadow-card">
        <header className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center"><h2 className="text-h3 font-semibold">Transaction-level breakdown</h2>
          <div className="flex flex-wrap gap-1.5 sm:ms-auto">{(['', 'Settled', 'In hold period', 'Refunded', 'Disputed', 'Not captured'] as const).map((s) => <Button key={s || 'all'} size="sm" variant={settle === s ? 'secondary' : 'ghost'} onClick={() => setSettle(s)}>{s || 'All'}</Button>)}</div></header>
        {!txs.length ? <EmptyState compact icon="receipt" title="No transactions" body="Nothing matches this period and settlement state." /> : <>
          <div className="relative overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
            <thead className="border-b border-line bg-surface-2"><tr>{['Transaction', 'Date', 'Product', 'Status', 'Settlement', 'Sale', 'Refund', 'Commission', `Earnings (${C})`].map((h, i) => <th key={h} scope="col" className={cx('whitespace-nowrap px-3 py-2 font-semibold text-ink-3', i >= 5 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{txs.slice((page - 1) * 15, page * 15).map((t) => { const s = settlementOf(t); return (
              <tr key={t.id} className={cx(s !== 'Settled' && 'bg-surface-2/50')}>
                <td className="px-3 py-2"><button onClick={() => goFin('fin-tx', 'tx', { id: t.id })} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.id}</button></td>
                <td className="whitespace-nowrap px-3 tabular text-ink-3">{dd(t.at)}</td>
                <td className="max-w-[220px] truncate px-3">{productById(t.productId).title}</td>
                <td className="whitespace-nowrap px-3">{t.status}</td>
                <td className="px-3"><Badge tone={SETTLE_TONE[s]}>{s}</Badge></td>
                <td className="px-3 text-end"><Money v={t.status === 'Failed' || t.status === 'Pending' ? 0 : (t.gross - t.discount) * t.fxSettle} cur={C} /></td>
                <td className="px-3 text-end">{t.refund || t.chargeback ? <Money v={-(t.refund + t.chargeback) * t.fxSettle} cur={C} /> : '—'}</td>
                <td className="px-3 text-end"><Money v={-t.commission * t.fxSettle} cur={C} /></td>
                <td className="px-3 text-end font-medium"><Money v={t.settleEarn} cur={C} /></td>
              </tr>); })}</tbody></table></div>
          <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(txs.length / 15))} onPage={setPage} total={txs.length} pageSize={15} /></div>
        </>}
      </section>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Payouts"><ul className="divide-y divide-line">{payouts.filter((p) => p.academyId === v.orgId).slice(0, 8).map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 py-2 text-[13px]"><button onClick={() => goFin('fin-payouts', 'payout', { id: p.id })} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.id}</button><span className="text-ink-3">{monthLabel(p.period)} {p.period.slice(0, 4)}</span><PayoutBadge s={p.status} /><Money v={p.payable} cur={p.currency} className="ms-auto" /></li>)}</ul></Panel>
        <Panel title="Adjustments">{ADJUSTMENTS.filter((a) => a.academyId === v.orgId).length ? <ul className="divide-y divide-line">{ADJUSTMENTS.filter((a) => a.academyId === v.orgId).map((a) => <li key={a.id} className="py-2 text-[13px]"><span className="flex justify-between gap-2"><b className="font-medium">{a.id}</b><Money v={a.amount} cur={a.currency} sign /></span><span className="text-ink-2">{a.reason}</span><span className="block text-[12px] text-ink-3">{dd(a.at)} · {a.by}</span></li>)}</ul> : <EmptyState compact icon="sliders" title="No adjustments" />}</Panel>
      </div>
    </>
  );
}
