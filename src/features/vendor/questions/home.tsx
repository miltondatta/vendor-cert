/* VCS · M8 · Question bank dashboard (1), bank list (2), create/edit bank (3), bank details (4) and bank settings (5). */
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Menu, Pagination, SearchField, Select, Skeleton, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, TableSkeleton, NoResults, TabStrip } from '@/features/admin/core/kit';
import { ChartCard, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { KpiTile, SortTh, cmp, Timeline, type Sort, type TimelineItem } from '@/features/admin/operations/kit';
import { OrgSwitcherV, PageHead, Panel, SampleTag, VLoadError, fmtD, fmtDT, useLoading, nameOf } from '@/features/vendor/organization/kit';
import { TAX, taxChildren, taxName } from '@/data/domain/vendorIdentity';
import { useQuestionUses } from '@/features/vendor/questions/usage';
import { QTYPES, QSTATUSES, TODAY, addDays, cur, personName, qtype, type Bank, type Difficulty, type QStatus } from '@/data/domain/vendorQuestions';
import { BANK_TABS, PROTO_Q, QBadge, QmTabs, useQm } from '@/features/vendor/questions/kit';
import { QuestionTable } from '@/features/vendor/questions/questions';

export const fmtNum = (n: number) => n.toLocaleString();
const ACT_ICON: Record<string, IconName> = { created: 'plus', updated: 'edit', submitted: 'arrow-right', approved: 'check-circle', rejected: 'x-circle', archived: 'inbox', imported: 'upload', changes: 'refresh', published: 'badge-check' };
const ACT_TONE: Record<string, TimelineItem['tone']> = { created: 'brand', updated: 'info', submitted: 'info', approved: 'success', rejected: 'error', archived: 'neutral', imported: 'brand', changes: 'warning', published: 'success' };

/* ---------------- tag input ---------------- */
export function TagInput({ id, value, onChange, placeholder = 'Type and press Enter', max = 12 }: { id?: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim().toLowerCase().replace(/\s+/g, '-'); if (v && !value.includes(v) && value.length < max) onChange([...value, v]); setT(''); };
  const key = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1)); };
  return (
    <div className={cx('flex min-h-10 flex-wrap items-center gap-1.5 rounded-control border border-line bg-surface px-2 py-1.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20')}>
      {value.map((v) => <span key={v} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[12px]">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className={cx('-my-1 -me-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-line hover:text-ink cursor-pointer', focusRing)}><Icon name="x" size={12} /></button></span>)}
      <input id={id} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={key} onBlur={add} placeholder={value.length ? '' : placeholder} className="min-w-[120px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
    </div>
  );
}

/* ---------------- 1 · dashboard ---------------- */
const PERIODS = { daily: { n: 14, label: (i: number) => fmtD(addDays(TODAY, i - 13)).slice(0, 6) }, weekly: { n: 12, label: (i: number) => `W${(39 + i)}` }, monthly: { n: 12, label: (i: number) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i] } } as const;
const TREND: Record<keyof typeof PERIODS, { created: number[]; approved: number[] }> = {
  daily: { created: [2, 0, 1, 3, 4, 1, 0, 0, 2, 5, 3, 2, 1, 2], approved: [1, 0, 0, 1, 2, 2, 0, 0, 1, 1, 2, 1, 0, 1] },
  weekly: { created: [6, 9, 4, 11, 8, 7, 12, 10, 5, 9, 14, 13], approved: [4, 6, 5, 6, 7, 5, 8, 9, 6, 5, 8, 7] },
  monthly: { created: [18, 22, 15, 26, 30, 21, 19, 24, 33, 28, 36, 31], approved: [12, 17, 14, 19, 22, 18, 15, 20, 24, 23, 27, 25] },
};
export function QmDashboard() {
  const { org, questions, banks, imports, qact, can, go, dataMode, me } = useQm();
  const busy = useLoading('qm-home');
  const [period, setPeriod] = useState<keyof typeof PERIODS>('monthly');
  const [dist, setDist] = useState<'subject' | 'bank' | 'category'>('subject');
  if (dataMode === 'error') return <><PageHead title="Question Bank" /><VLoadError what="question bank data" onRetry={() => go({ page: 'qm', view: 'home' })} /></>;
  const n = (s: QStatus) => questions.filter((q) => q.status === s).length;
  const recent = questions.filter((q) => q.updated >= addDays(TODAY, -7)).length;
  const qv = (filter: Record<string, string>) => () => go({ page: 'qm', view: 'questions', filter });
  const P = PERIODS[period];
  const labels = Array.from({ length: P.n }, (_, i) => P.label(i));
  const group = (k: (q: (typeof questions)[number]) => string) => Object.entries(questions.reduce<Record<string, number>>((a, q) => ((a[k(q)] = (a[k(q)] ?? 0) + 1), a), {})).map(([k2, v]) => ({ k: k2, v })).sort((a, b) => b.v - a.v);
  const distItems = dist === 'subject' ? group((q) => cur(q).meta.subject) : dist === 'bank' ? group((q) => banks.find((b) => b.id === q.bankId)?.name ?? q.bankId) : group((q) => `${taxName(q.category)} › ${taxName(q.subcategory)}`);
  const byType = QTYPES.map((t) => ({ k: t.short, v: questions.filter((q) => q.type === t.id).length, icon: <Icon name={t.icon as IconName} size={13} className="text-ink-3" /> }));
  const byStatus = QSTATUSES.map((s) => ({ k: s, v: n(s) }));
  const act = qact.filter((a) => a.orgId === org.id).slice(0, 8);
  const empty = questions.length === 0;
  const hour = 11;
  return (
    <div className="space-y-6">
      <section className="rounded-card border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] text-ink-3">{hour < 12 ? 'Good morning' : 'Good afternoon'}, {me.first} · {new Date(`${TODAY}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="mt-0.5 text-h1 font-semibold tracking-tight">Question Bank</h1>
          <p className="mt-1 text-[14px] text-ink-2">Questions written by <b>{org.name}</b> for its certification practice exams.</p>
        </div>
          <div className="sm:w-72 sm:shrink-0"><OrgSwitcherV /></div>
        </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {can.create && <Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'new' })}>Create question</Button>}
            {can.io && <Button variant="outline" leftIcon="upload" onClick={() => go({ page: 'qm', view: 'import' })}>Import</Button>}
            {can.approve && <Button variant="outline" leftIcon="inbox" onClick={() => go({ page: 'qm', view: 'review-queue' })}>Review queue</Button>}
            <Button variant="ghost" leftIcon="search" onClick={() => go({ page: 'qm', view: 'questions' })}>Browse questions</Button>
          </div>
      </section>
      <QmTabs tabs={BANK_TABS.map((t) => ({ ...t, count: t.value === 'banks' ? banks.length : undefined }))} value="home" />
      {empty && !busy ? (
        <EmptyState icon="book" title="No questions yet" body={`${org.name} hasn’t added any questions. Start by creating a question bank, writing a question or importing a spreadsheet.`}
          action={<div className="flex flex-wrap justify-center gap-2">{can.banks && <Button leftIcon="folder" onClick={() => go({ page: 'qm', view: 'bank-new' })}>Create question bank</Button>}{can.create && <Button variant="outline" leftIcon="plus" onClick={() => go({ page: 'qm', view: 'new' })}>Create question</Button>}{can.io && <Button variant="outline" leftIcon="upload" onClick={() => go({ page: 'qm', view: 'import' })}>Import questions</Button>}</div>} />
      ) : (<>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiTile loading={busy} label="Total questions" value={questions.length} icon="book" hint={`${banks.filter((b) => b.status === 'Active').length} active banks`} onClick={qv({})} />
          <KpiTile loading={busy} label="Published" value={n('Published')} icon="badge-check" tone="success" hint="Ready for use in exams" onClick={qv({ status: 'Published' })} />
          <KpiTile loading={busy} label="Draft" value={n('Draft')} icon="edit" tone="neutral" onClick={qv({ status: 'Draft' })} />
          <KpiTile loading={busy} label="Pending review" value={n('In Review')} icon="eye" tone="info" hint={`${n('Changes Requested')} with changes requested`} onClick={qv({ status: 'In Review' })} />
          <KpiTile loading={busy} label="Approved" value={n('Approved')} icon="check-circle" tone="success" hint="Approved, not yet published" onClick={qv({ status: 'Approved' })} />
          <KpiTile loading={busy} label="Rejected" value={n('Rejected')} icon="x-circle" tone="error" onClick={qv({ status: 'Rejected' })} />
          <KpiTile loading={busy} label="Archived" value={n('Archived')} icon="inbox" tone="neutral" onClick={qv({ status: 'Archived' })} />
          <KpiTile loading={busy} label="Updated in last 7 days" value={recent} icon="clock" tone="brand" onClick={qv({ updated: '7' })} />
        </div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ChartCard title="Question creation trend" subtitle="New questions and approvals · illustrative sample figures" legend={[{ name: 'Created', color: SERIES[0] }, { name: 'Approved', color: SERIES[1] }]}
            controls={<div role="group" aria-label="Trend period" className="flex rounded-control border border-line p-0.5">{(['daily', 'weekly', 'monthly'] as const).map((p) => <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)} className={cx('h-7 rounded-[6px] px-2.5 text-[12px] font-medium capitalize cursor-pointer', focusRing, period === p ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface-2')}>{p}</button>)}</div>}
            table={{ head: ['Period', 'Created', 'Approved'], rows: labels.map((l, i) => [l, TREND[period].created[i], TREND[period].approved[i]]) }}>
            {busy ? <Skeleton className="h-[260px] w-full" /> : <LineMultiples labels={labels} panels={[{ name: 'Created', color: SERIES[0], values: TREND[period].created }, { name: 'Approved', color: SERIES[1], values: TREND[period].approved }]} height={120} />}
          </ChartCard>
          <ChartCard title="By status" subtitle="Current version of each question" table={{ head: ['Status', 'Questions'], rows: byStatus.map((s) => [s.k, s.v]) }}>
            {busy ? <Skeleton className="h-[260px] w-full" /> : <HBarList items={byStatus} />}
          </ChartCard>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="By question type" table={{ head: ['Type', 'Questions'], rows: byType.map((t) => [t.k, t.v]) }}>{busy ? <Skeleton className="h-[260px] w-full" /> : <HBarList items={byType} />}</ChartCard>
          <ChartCard title="Distribution" subtitle={`Industry: ${taxName(org.industry)}`} table={{ head: [dist === 'subject' ? 'Subject' : dist === 'bank' ? 'Bank' : 'Category', 'Questions'], rows: distItems.map((d) => [d.k, d.v]) }}
            controls={<select aria-label="Group distribution by" value={dist} onChange={(e) => setDist(e.target.value as typeof dist)} className={cx('h-8 rounded-control border border-line bg-surface px-2 text-[12px] cursor-pointer', focusRing)}><option value="subject">By subject</option><option value="bank">By bank</option><option value="category">By category</option></select>}>
            {busy ? <Skeleton className="h-[260px] w-full" /> : <HBarList items={distItems.slice(0, 7)} />}
          </ChartCard>
        </div>
        <Panel title="Recent activity" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'questions' })}>All questions</Button>}>
          {busy ? <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            : act.length ? <Timeline items={act.map((a) => ({ id: a.id, at: a.at, actor: a.who, text: a.text, icon: ACT_ICON[a.kind], tone: ACT_TONE[a.kind] }))} /> : <EmptyState compact icon="clock" title="No recent activity" />}
        </Panel>
      </>)}
    </div>
  );
}

/* ---------------- 2 · bank list ---------------- */
type BK = 'name' | 'total' | 'published' | 'updated';
export function BankList() {
  const { banks, questions, route, can, go, toast, setBanks, dataMode } = useQm();
  const busy = useLoading('qm-banks');
  const f = route.filter ?? {};
  const [q, setQ] = useState(f.q ?? '');
  const [ind, setInd] = useState(f.industry ?? '');
  const [cat, setCat] = useState(f.category ?? '');
  const [status, setStatus] = useState(f.status ?? 'Active');
  const [sort, setSort] = useState<Sort<BK>>({ k: 'updated', d: -1 });
  const [sel, setSel] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [archive, setArchive] = useState<Bank | null>(null);
  const count = (b: Bank, s?: QStatus) => questions.filter((x) => x.bankId === b.id && (!s || x.status === s)).length;
  const rows = banks.filter((b) => (!q || `${b.name} ${b.id} ${b.subjects.join(' ')}`.toLowerCase().includes(q.toLowerCase())) && (!ind || b.industry === ind) && (!cat || b.category === cat) && (!status || b.status === status))
    .sort(cmp((b: Bank) => (sort.k === 'name' ? b.name : sort.k === 'total' ? count(b) : sort.k === 'published' ? count(b, 'Published') : b.updated), sort.d));
  const per = 10, pages = Math.max(1, Math.ceil(rows.length / per)), shown = rows.slice((page - 1) * per, page * per);
  const clear = () => { setQ(''); setInd(''); setCat(''); setStatus(''); };
  if (dataMode === 'error') return <><PageHead title="Question banks" /><VLoadError what="question banks" onRetry={() => go({ page: 'qm', view: 'banks' })} /></>;
  return (
    <div>
      <PageHead title="Question banks" description="Group questions by programme, subject or certification domain. A bank can span several subjects."
        actions={can.banks ? <Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'bank-new' })}>Create bank</Button> : undefined} />
      <QmTabs tabs={BANK_TABS.map((t) => ({ ...t, count: t.value === 'banks' ? banks.length : undefined }))} value="banks" />
      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search banks by name, ID or subject" className="lg:max-w-sm lg:flex-1" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex">
          <select aria-label="Industry" value={ind} onChange={(e) => { setInd(e.target.value); setCat(''); }} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">All industries</option>{[...new Set(banks.map((b) => b.industry))].map((i) => <option key={i} value={i}>{taxName(i)}</option>)}</select>
          <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">All categories</option>{[...new Set(banks.filter((b) => !ind || b.industry === ind).map((b) => b.category))].map((i) => <option key={i} value={i}>{taxName(i)}</option>)}</select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">All statuses</option><option>Active</option><option>Archived</option></select>
        </div>
      </div>
      {sel.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-brand-200 bg-brand-50 px-3 py-2 text-[13px]"><b>{sel.length} selected</b><Button size="sm" variant="outline" leftIcon="download" disabled={!can.io} onClick={() => go({ page: 'qm', view: 'export', filter: { scope: 'bank', bank: sel[0] } })}>Export</Button><Button size="sm" variant="ghost" onClick={() => setSel([])}>Clear</Button></div>}
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {busy ? <TableSkeleton rows={6} cols={8} /> : !banks.length ? <EmptyState icon="folder" title="No question banks yet" body="Create a bank to start organizing questions." action={can.banks ? <Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'bank-new' })}>Create bank</Button> : undefined} />
          : !rows.length ? <NoResults q={q} filtered={!!(ind || cat || status)} onClear={clear} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-[14px]">
            <thead><tr className="border-b border-line bg-surface-2 text-start text-[12px] text-ink-3">
              <th className="w-10 px-3 py-2.5"><Checkbox checked={sel.length === shown.length} indeterminate={sel.length > 0 && sel.length < shown.length} onChange={(v) => setSel(v ? shown.map((b) => b.id) : [])} label={<span className="sr-only">Select all</span>} /></th>
              <SortTh k="name" label="Bank" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start font-semibold">Industry · category</th><th className="px-3 py-2.5 text-start font-semibold">Subjects</th>
              <SortTh k="total" label="Questions" sort={sort} setSort={setSort} className="text-end" /><SortTh k="published" label="Published" sort={sort} setSort={setSort} className="text-end" /><th className="px-3 py-2.5 text-start font-semibold">Status</th><SortTh k="updated" label="Updated" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-end font-semibold">Actions</th></tr></thead>
            <tbody>{shown.map((b) => (
              <tr key={b.id} className="border-b border-line/70 last:border-0 hover:bg-surface-2/60">
                <td className="px-3 py-3"><Checkbox checked={sel.includes(b.id)} onChange={(v) => setSel((s) => (v ? [...s, b.id] : s.filter((x) => x !== b.id)))} label={<span className="sr-only">Select {b.name}</span>} /></td>
                <td className="px-3 py-3"><button onClick={() => go({ page: 'qm', view: 'bank', id: b.id })} className={cx('text-start font-medium text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{b.name}</button><span className="block font-mono text-[11px] text-ink-3">{b.id}</span></td>
                <td className="px-3 py-3 text-[13px] text-ink-2">{taxName(b.industry)}<span className="block text-ink-3">{taxName(b.category)}</span></td>
                <td className="px-3 py-3 text-[13px] text-ink-2">{b.subjects.slice(0, 2).join(', ')}{b.subjects.length > 2 && <span className="text-ink-3"> +{b.subjects.length - 2}</span>}</td>
                <td className="px-3 py-3 text-end tabular">{count(b)}</td><td className="px-3 py-3 text-end tabular">{count(b, 'Published')}</td>
                <td className="px-3 py-3"><Badge tone={b.status === 'Active' ? 'success' : 'neutral'} dot>{b.status}</Badge></td>
                <td className="px-3 py-3 text-[13px] text-ink-2 whitespace-nowrap">{fmtD(b.updated)}</td>
                <td className="px-3 py-3 text-end"><div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'bank', id: b.id })}>View</Button>
                  <Menu trigger={({ toggle }) => <button aria-label={`More actions for ${b.name}`} onClick={toggle} className={cx('rounded-control p-1.5 text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={16} /></button>}
                    items={[{ label: 'Edit details', icon: 'edit', disabled: !can.banks || b.status === 'Archived', onSelect: () => go({ page: 'qm', view: 'bank-edit', id: b.id }) }, { label: 'Settings', icon: 'settings', onSelect: () => go({ page: 'qm', view: 'bank', id: b.id, filter: { tab: 'settings' } }) },
                      { label: b.status === 'Archived' ? 'Restore bank' : 'Archive bank', icon: 'inbox', danger: b.status === 'Active', disabled: !can.archive, onSelect: () => (b.status === 'Archived' ? (setBanks((bs) => bs.map((x) => (x.id === b.id ? { ...x, status: 'Active' } : x))), toast({ tone: 'success', title: `${b.name} restored`, body: PROTO_Q })) : setArchive(b)) }]} />
                </div></td>
              </tr>))}</tbody></table></div>)}
        {!busy && rows.length > per && <div className="border-t border-line p-3"><Pagination page={page} pageCount={pages} onPage={setPage} total={rows.length} pageSize={per} /></div>}
      </div>
      <ArchiveBankDialog bank={archive} onClose={() => setArchive(null)} />
    </div>
  );
}

export function ArchiveBankDialog({ bank, onClose, onDone }: { bank: Bank | null; onClose: () => void; onDone?: () => void }) {
  const { questions, setBanks, toast } = useQm(); const { publishedUses } = useQuestionUses();
  if (!bank) return null;
  const inBank = questions.filter((q) => q.bankId === bank.id);
  const used = inBank.filter((q) => publishedUses(q.id).length);
  const exams = [...new Set(used.flatMap((q) => publishedUses(q.id).map((u) => u.name)))];
  return <ConfirmDialog open onClose={onClose} title={`Archive “${bank.name}”?`} icon="inbox" tone="warning" destructive confirmLabel="Archive bank" reason="required" reasonLabel="Reason for archiving" reasonHint="Shown in the bank’s activity log."
    body={used.length ? <Alert tone="warning" title={`${used.length} of ${inBank.length} questions are used in published exams`}>{exams.join(' · ')}. Archiving the bank hides it from authors; those published exams keep the question versions they were built with.</Alert> : undefined}
    consequences={[`${inBank.length} questions become read-only and are hidden from new exam selection.`, 'Version history and review records are kept.', 'You can restore the bank later.']}
    onConfirm={() => { setBanks((bs) => bs.map((x) => (x.id === bank.id ? { ...x, status: 'Archived', updated: TODAY } : x))); toast({ tone: 'success', title: `${bank.name} archived`, body: PROTO_Q }); onClose(); onDone?.(); }} />;
}

/* ---------------- 3 · create / edit bank ---------------- */
const LANGS = ['English', 'French', 'Spanish', 'German', 'Arabic', 'Hindi', 'Japanese'].map((l) => ({ value: l, label: l }));
export function BankForm({ mode, id }: { mode: 'new' | 'edit'; id?: string }) {
  const { banks, org, can, go, toast, setBanks, logQ, meId } = useQm();
  const ex = mode === 'edit' ? banks.find((b) => b.id === id) : undefined;
  const [f, setF] = useState(() => ({ name: ex?.name ?? '', desc: ex?.desc ?? '', industry: ex?.industry ?? org.industry ?? '', category: ex?.category ?? org.category ?? '', subcategory: ex?.subcategory ?? '', domains: ex?.domains ?? [], subjects: ex?.subjects ?? [], lang: ex?.lang ?? 'English', difficulty: ex?.difficulty ?? (['Easy', 'Medium', 'Hard'] as Difficulty[]), tags: ex?.tags ?? [], status: ex?.status ?? 'Active' }));
  const [tried, setTried] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  if (!can.banks) return <><PageHead title={mode === 'new' ? 'Create question bank' : 'Edit question bank'} /><NoPermissionInline what="create or edit question banks" perm="qb.create" /></>;
  if (mode === 'edit' && !ex) return <EmptyState icon="folder" title="Bank not found" action={<Button onClick={() => go({ page: 'qm', view: 'banks' })}>Back to banks</Button>} />;
  const errs = { name: !f.name.trim() ? 'Enter a bank name.' : banks.some((b) => b.id !== id && b.name.toLowerCase() === f.name.trim().toLowerCase()) ? 'A bank with this name already exists.' : '', industry: !f.industry ? 'Choose an industry.' : '', category: !f.category ? 'Choose a category.' : '', subjects: !f.subjects.length ? 'Add at least one subject.' : '', difficulty: !f.difficulty.length ? 'Choose at least one difficulty level.' : '' };
  const bad = Object.values(errs).some(Boolean);
  const inds = taxChildren(null, 'industry'), cats = taxChildren(f.industry, 'category'), subs = taxChildren(f.category, 'subcategory');
  const doms = TAX.filter((t) => t.kind === 'domain' && (t.parentId === f.subcategory || t.parentId === f.category));
  const save = () => {
    setTried(true); if (bad) return;
    const nid = ex?.id ?? `QB-${108 + banks.length}`;
    const b: Bank = { ...(ex ?? { id: nid, orgId: org.id, createdBy: meId, created: TODAY, settings: { defaultDifficulty: 'Medium', contributors: 'all', reviewers: 1, selfReview: false, contributorIds: [] } }), ...f, subcategory: f.subcategory || null, name: f.name.trim(), updated: TODAY } as Bank;
    setBanks((bs) => (ex ? bs.map((x) => (x.id === ex.id ? b : x)) : [b, ...bs]));
    logQ({ kind: ex ? 'updated' : 'created', text: ex ? `edited the bank ${b.name}` : `created the bank ${b.name}`, ref: nid });
    toast({ tone: 'success', title: ex ? 'Bank details updated' : `${b.name} created`, body: PROTO_Q });
    go({ page: 'qm', view: 'bank', id: nid });
  };
  const E = (k: keyof typeof errs) => (tried ? errs[k] || undefined : undefined);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title={mode === 'new' ? 'Create question bank' : `Edit ${ex!.name}`} description="Classification uses the VCS platform taxonomy (managed by VCS administrators)." back={{ label: mode === 'new' ? 'Question banks' : ex!.name, onClick: () => go(mode === 'new' ? { page: 'qm', view: 'banks' } : { page: 'qm', view: 'bank', id }) }} />
      {tried && bad && <div className="mb-4"><Alert tone="error" title="Check the highlighted fields">{Object.values(errs).filter(Boolean).length} fields need attention.</Alert></div>}
      <div className="space-y-5">
        <Panel title="Basics"><div className="grid gap-4">
          <Field label="Bank name" htmlFor="bk-name" required error={E('name')}><TextInput id="bk-name" value={f.name} invalid={!!E('name')} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Cloud Security Associate – Core" maxLength={80} /></Field>
          <Field label="Description" htmlFor="bk-desc" optional hint="Help authors understand what belongs in this bank."><Textarea id="bk-desc" rows={3} maxLength={400} value={f.desc} onChange={(e) => set('desc', e.target.value)} /></Field>
        </div></Panel>
        <Panel title="Classification"><div className="grid gap-4 sm:grid-cols-2">
          <Field label="Industry" htmlFor="bk-ind" required error={E('industry')}><Select id="bk-ind" invalid={!!E('industry')} value={f.industry} onChange={(v) => setF((x) => ({ ...x, industry: v, category: '', subcategory: '', domains: [] }))} options={inds.map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Category" htmlFor="bk-cat" required error={E('category')}><Select id="bk-cat" invalid={!!E('category')} disabled={!f.industry} value={f.category} onChange={(v) => setF((x) => ({ ...x, category: v, subcategory: '', domains: [] }))} options={cats.map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Subcategory" htmlFor="bk-sub" optional><Select id="bk-sub" disabled={!subs.length} value={f.subcategory} onChange={(v) => setF((x) => ({ ...x, subcategory: v, domains: [] }))} options={subs.map((t) => ({ value: t.id, label: t.name }))} placeholder={subs.length ? 'Select…' : 'None for this category'} /></Field>
          <Field label="Certification domains" optional hint={doms.length ? undefined : 'No domains defined for this branch yet.'}><div className="flex flex-wrap gap-2 pt-1">{doms.map((d) => <Checkbox key={d.id} checked={f.domains.includes(d.id)} onChange={(v) => set('domains', v ? [...f.domains, d.id] : f.domains.filter((x) => x !== d.id))} label={d.name} />)}</div></Field>
          <Field label="Subjects" htmlFor="bk-subj" required error={E('subjects')} hint="A bank may cover several subjects. Press Enter after each." className="sm:col-span-2"><SubjectInput id="bk-subj" value={f.subjects} onChange={(v) => set('subjects', v)} /></Field>
        </div></Panel>
        <Panel title="Defaults"><div className="grid gap-4 sm:grid-cols-2">
          <Field label="Language" htmlFor="bk-lang" required><Select id="bk-lang" value={f.lang} onChange={(v) => set('lang', v)} options={LANGS} /></Field>
          <Field label="Status" htmlFor="bk-st"><Select id="bk-st" value={f.status} onChange={(v) => set('status', v as Bank['status'])} options={[{ value: 'Active', label: 'Active' }, { value: 'Archived', label: 'Archived' }]} /></Field>
          <Field label="Difficulty coverage" required error={E('difficulty')}><div className="flex flex-wrap gap-4 pt-1">{(['Easy', 'Medium', 'Hard'] as Difficulty[]).map((d) => <Checkbox key={d} checked={f.difficulty.includes(d)} onChange={(v) => set('difficulty', v ? [...f.difficulty, d] : f.difficulty.filter((x) => x !== d))} label={d} />)}</div></Field>
          <Field label="Tags" htmlFor="bk-tags" optional><TagInput id="bk-tags" value={f.tags} onChange={(v) => set('tags', v)} /></Field>
        </div></Panel>
      </div>
      <div className="sticky bottom-0 mt-6 flex justify-end gap-2 border-t border-line bg-app/95 py-3 backdrop-blur"><Button variant="outline" onClick={() => go(mode === 'new' ? { page: 'qm', view: 'banks' } : { page: 'qm', view: 'bank', id })}>Cancel</Button><Button leftIcon="check" onClick={save}>{mode === 'new' ? 'Create bank' : 'Save changes'}</Button></div>
    </div>
  );
}
function SubjectInput({ id, value, onChange }: { id: string; value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-control border border-line bg-surface px-2 py-1.5 focus-within:border-brand">{value.map((v) => <span key={v} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[12px] text-brand-dark">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className={cx('-my-1 -me-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-brand-100 cursor-pointer', focusRing)}><Icon name="x" size={12} /></button></span>)}
    <input id={id} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={add} placeholder={value.length ? 'Add another subject' : 'e.g. Identity & access'} className="min-w-[140px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" /></div>;
}
export function NoPermissionInline({ what, perm }: { what: string; perm: string }) {
  const { myRole } = useQm();
  return <EmptyState icon="lock" title={`You don’t have permission to ${what}`} body={`This needs the “${perm}” permission. Your role is ${myRole?.name ?? 'not assigned'}. Ask an organization administrator to change your role. Reference: VND-403`} />;
}

/* ---------------- 4 · bank details + 5 · settings ---------------- */
type BTab = 'overview' | 'questions' | 'contributors' | 'activity' | 'settings';
export function BankDetails({ id }: { id?: string }) {
  const { banks, questions, qact, go, can, route } = useQm();
  const b = banks.find((x) => x.id === id);
  const [tab, setTab] = useState<BTab>((route.filter?.tab as BTab) ?? 'overview');
  const [archive, setArchive] = useState(route.dialog === 'archive');
  const busy = useLoading(`bank-${id}`);
  const qs = useMemo(() => questions.filter((q) => q.bankId === id), [questions, id]);
  if (!b) return <EmptyState icon="folder" title="Bank not found" body="It may belong to another organization." action={<Button onClick={() => go({ page: 'qm', view: 'banks' })}>Back to banks</Button>} />;
  const by = (s: QStatus) => qs.filter((q) => q.status === s).length;
  const authors = [...new Set(qs.map((q) => q.authorId))];
  const reviewers = [...new Set(qs.flatMap((q) => q.versions.map((v) => v.reviewerId).filter(Boolean) as string[]))];
  const acts = qact.filter((a) => a.ref === b.id || qs.some((q) => q.id === a.ref));
  return (
    <div>
      <PageHead title={b.name} back={{ label: 'Question banks', onClick: () => go({ page: 'qm', view: 'banks' }) }}
        meta={<div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[12px] text-ink-3">{b.id}</span><Badge tone={b.status === 'Active' ? 'success' : 'neutral'} dot>{b.status}</Badge><span className="text-[13px] text-ink-3">{taxName(b.industry)} › {taxName(b.category)}{b.subcategory ? ` › ${taxName(b.subcategory)}` : ''}</span></div>}
        actions={<div className="flex flex-wrap gap-2">
          {can.create && b.status === 'Active' && <Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'new', filter: { bank: b.id } })}>Add question</Button>}
          <Menu trigger={({ toggle }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle}>Manage</Button>} items={[
            { label: 'Edit details', icon: 'edit', disabled: !can.banks || b.status === 'Archived', onSelect: () => go({ page: 'qm', view: 'bank-edit', id: b.id }) },
            { label: 'Import into this bank', icon: 'upload', disabled: !can.io || b.status === 'Archived', onSelect: () => go({ page: 'qm', view: 'import-upload', filter: { bank: b.id } }) },
            { label: 'Export questions', icon: 'download', disabled: !can.io, onSelect: () => go({ page: 'qm', view: 'export', filter: { scope: 'bank', bank: b.id } }) },
            { label: 'Bank settings', icon: 'settings', onSelect: () => setTab('settings') },
            { divider: true, label: '' }, { label: 'Archive bank', icon: 'inbox', danger: true, disabled: !can.archive || b.status === 'Archived', onSelect: () => setArchive(true) }]} />
        </div>} />
      {b.status === 'Archived' && <div className="mb-4"><Alert tone="info" title="This bank is archived">Its questions are read-only. Restore it from the bank list to add or edit questions.</Alert></div>}
      <div className="mb-5"><TabStrip label="Bank sections" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'dashboard' }, { value: 'questions', label: 'Questions', icon: 'list', count: qs.length }, { value: 'contributors', label: 'Contributors', icon: 'users', count: authors.length + reviewers.length }, { value: 'activity', label: 'Activity', icon: 'clock' }, { value: 'settings', label: 'Settings', icon: 'settings' }]} /></div>
      {tab === 'overview' && <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Details"><p className="mb-4 text-[14px] text-ink-2">{b.desc || 'No description.'}</p>
          <DL rows={[['Industry', taxName(b.industry)], ['Category', taxName(b.category)], ['Subcategory', taxName(b.subcategory)], ['Domains', b.domains.length ? b.domains.map(taxName).join(', ') : '—'], ['Subjects', b.subjects.join(', ')], ['Language', b.lang], ['Difficulty coverage', b.difficulty.join(', ')], ['Tags', b.tags.length ? b.tags.join(', ') : '—'], ['Created by', `${personName(b.createdBy)} · ${fmtD(b.created)}`], ['Last updated', fmtD(b.updated)]]} />
        </Panel>
        <Panel title="Status summary">{busy ? <Skeleton className="h-40 w-full" /> : <>
          <p className="text-[32px] font-semibold tabular leading-none">{qs.length}<span className="ms-2 text-[14px] font-normal text-ink-3">questions</span></p>
          <ul className="mt-4 space-y-2">{QSTATUSES.map((s) => <li key={s} className="flex items-center justify-between text-[14px]"><QBadge s={s} /><button onClick={() => go({ page: 'qm', view: 'questions', filter: { bank: b.id, status: s } })} aria-label={`View ${by(s)} ${s.toLowerCase()} questions`} className={cx('-my-1 inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 tabular font-medium hover:bg-surface-2 hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{by(s)}</button></li>)}</ul></>}
        </Panel>
      </div>}
      {tab === 'questions' && (qs.length ? <QuestionTable rows={qs} compact /> : <EmptyState icon="book" title="This bank is empty" body="Add a question or import a spreadsheet to get started." action={can.create && b.status === 'Active' ? <div className="flex gap-2"><Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'new', filter: { bank: b.id } })}>Add question</Button>{can.io && <Button variant="outline" leftIcon="upload" onClick={() => go({ page: 'qm', view: 'import-upload', filter: { bank: b.id } })}>Import</Button>}</div> : undefined} />)}
      {tab === 'contributors' && <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Authors">{authors.length ? <ul className="space-y-3">{authors.map((a) => <li key={a} className="flex items-center gap-3"><Avatar name={personName(a)} size={32} /><span className="flex-1 text-[14px]">{personName(a)}</span><span className="text-[13px] tabular text-ink-3">{qs.filter((q) => q.authorId === a).length} questions</span></li>)}</ul> : <EmptyState compact icon="users" title="No authors yet" />}</Panel>
        <Panel title="Reviewers">{reviewers.length ? <ul className="space-y-3">{reviewers.map((a) => <li key={a} className="flex items-center gap-3"><Avatar name={personName(a)} size={32} tone="light" /><span className="flex-1 text-[14px]">{personName(a)}</span><span className="text-[13px] tabular text-ink-3">{qs.filter((q) => q.versions.some((v) => v.reviewerId === a)).length} reviewed</span></li>)}</ul> : <EmptyState compact icon="eye" title="No reviews yet" />}
          <p className="mt-4 text-[12px] text-ink-3">Who may contribute is set in Settings. Approval rights come from each member’s organization role.</p></Panel>
      </div>}
      {tab === 'activity' && <Panel title="Bank activity">{acts.length ? <Timeline items={acts.map((a) => ({ id: a.id, at: a.at, actor: a.who, text: a.text, icon: ACT_ICON[a.kind], tone: ACT_TONE[a.kind] }))} /> : <EmptyState compact icon="clock" title="No activity recorded for this bank" />}</Panel>}
      {tab === 'settings' && <BankSettings bank={b} />}
      {archive && <ArchiveBankDialog bank={b} onClose={() => setArchive(false)} />}
    </div>
  );
}

export function BankSettings({ bank }: { bank: Bank }) {
  const { can, setBanks, toast, members, logQ } = useQm();
  const [s, setS] = useState({ name: bank.name, desc: bank.desc, lang: bank.lang, tags: bank.tags, ...bank.settings });
  const [archive, setArchive] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify({ name: bank.name, desc: bank.desc, lang: bank.lang, tags: bank.tags, ...bank.settings });
  const ro = !can.banks || bank.status === 'Archived';
  const contributorsPool = members.filter((m) => m.status === 'Active');
  const save = () => { const { name, desc, lang, tags, ...settings } = s; setBanks((bs) => bs.map((x) => (x.id === bank.id ? { ...x, name, desc, lang, tags, settings, updated: TODAY } : x))); logQ({ kind: 'updated', text: `changed settings of ${name}`, ref: bank.id }); toast({ tone: 'success', title: 'Bank settings saved', body: PROTO_Q }); };
  return (
    <div className="space-y-5">
      {ro && <Alert tone="info" title={bank.status === 'Archived' ? 'Archived banks are read-only' : 'View only'}>{bank.status === 'Archived' ? 'Restore the bank to change its settings.' : 'Your role can view bank settings but not change them.'}</Alert>}
      <fieldset disabled={ro} className="space-y-5">
        <Panel title="General"><div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bank name" htmlFor="bs-name" required error={!s.name.trim() ? 'Enter a bank name.' : undefined}><TextInput id="bs-name" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
          <Field label="Default language" htmlFor="bs-lang"><Select id="bs-lang" value={s.lang} onChange={(v) => setS({ ...s, lang: v })} options={LANGS} disabled={ro} /></Field>
          <Field label="Description" htmlFor="bs-desc" className="sm:col-span-2"><Textarea id="bs-desc" rows={2} value={s.desc} onChange={(e) => setS({ ...s, desc: e.target.value })} /></Field>
          <Field label="Default difficulty" htmlFor="bs-diff"><Select id="bs-diff" value={s.defaultDifficulty} onChange={(v) => setS({ ...s, defaultDifficulty: v as Difficulty })} options={['Easy', 'Medium', 'Hard'].map((d) => ({ value: d, label: d }))} disabled={ro} /></Field>
          <Field label="Default tags" htmlFor="bs-tags" optional><TagInput id="bs-tags" value={s.tags} onChange={(v) => setS({ ...s, tags: v })} /></Field>
        </div></Panel>
        <Panel title="Contributors and review"><div className="space-y-4">
          <Field label="Who can add questions"><div className="space-y-2 pt-1">
            {([['all', 'Every member whose role includes “Create questions”'], ['assigned', 'Only selected contributors (and whose role allows it)']] as const).map(([v, l]) => <label key={v} className="flex items-center gap-2 text-[14px]"><input type="radio" name="bs-contrib" checked={s.contributors === v} onChange={() => setS({ ...s, contributors: v })} className="accent-[var(--color-brand)]" />{l}</label>)}
          </div></Field>
          {s.contributors === 'assigned' && <div className="grid gap-2 rounded-control border border-line p-3 sm:grid-cols-2">{contributorsPool.map((m) => <Checkbox key={m.id} checked={s.contributorIds.includes(m.userId)} onChange={(v) => setS({ ...s, contributorIds: v ? [...s.contributorIds, m.userId] : s.contributorIds.filter((x) => x !== m.userId) })} label={nameOf(m.userId)} description={m.title} />)}</div>}
          <Field label="Review requirement" htmlFor="bs-rev"><Select id="bs-rev" value={String(s.reviewers)} onChange={(v) => setS({ ...s, reviewers: Number(v) as 1 | 2 })} disabled={ro} options={[{ value: '1', label: 'One approval before a question can be published' }, { value: '2', label: 'Two independent approvals' }]} /></Field>
          <p className="flex items-start gap-2 rounded-control bg-surface-2 p-3 text-[13px] text-ink-2"><Icon name="shield" size={15} className="mt-0.5 shrink-0 text-ink-3" />Authors can never approve their own questions. Approval rights come from the member’s organization role (“Approve questions”).</p>
        </div></Panel>
      </fieldset>
      {!ro && <div className="flex justify-end gap-2"><Button variant="outline" disabled={!dirty} onClick={() => setS({ name: bank.name, desc: bank.desc, lang: bank.lang, tags: bank.tags, ...bank.settings })}>Discard</Button><Button disabled={!dirty || !s.name.trim()} onClick={save}>Save settings</Button></div>}
      <Panel title="Archive bank" className="border-error/30"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-[14px] text-ink-2">Archived banks are hidden from authors and from new exams. Published exams keep their question versions.</p><Button variant="destructive" leftIcon="inbox" disabled={!can.archive || bank.status === 'Archived'} onClick={() => setArchive(true)}>Archive bank</Button></div></Panel>
      {archive && <ArchiveBankDialog bank={bank} onClose={() => setArchive(false)} />}
    </div>
  );
}
export { SampleTag, fmtDT, qtype };
