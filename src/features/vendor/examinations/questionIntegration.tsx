/* Academy initiative · Milestone 6 · Standard Certification: question banks, pool versions and the selection summary.
   Reads the Academy's existing banks and question records; everything chosen here is stored in the existing examination
   Config. Questions are created, edited and approved only in Question Management. */
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, SearchField, cx, focusRing } from '@/components/ui';
import { Panel, fmtD } from '@/features/vendor/organization/kit';
import { taxName } from '@/data/domain/vendorIdentity';
import { QSTATUSES, QTYPES, qtype, type Question } from '@/data/domain/vendorQuestions';
import { ecur, type Config, type Exam } from '@/data/domain/vendorExaminations';
import { DiffTag, QBadge, TypeTag } from '@/features/vendor/questions/kit';
import { EditorFrame, useEm, vtext } from '@/features/vendor/examinations/kit';
import { useSet } from '@/features/vendor/examinations/wizard';
import { RandomSelect } from '@/features/vendor/examinations/randomSelect';
import {
  attachMapped, bankOverview, questionDomain, bankSources, domainLabel, filterQuestions, isEligibleFor, questionProblems, refreshPool, selectionSummary, shownVersion, templateFormats, type QuestionFilter, type SelectionSummary,
} from '@/services/examCreation';

/* ---------------- shared filters (bank view and selection workspace) ---------------- */
const selCls = cx('h-9 w-full min-w-0 rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing);
export function QuestionFilters({ c, orgId, value, onChange }: { c: Config; orgId: string; value: QuestionFilter; onChange: (f: QuestionFilter) => void }) {
  const { questions, banks } = useEm();
  const mine = questions.filter((q) => q.orgId === orgId);
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter(Boolean) as string[])].sort();
  const allowed = templateFormats(c).types;
  const rows: [string, keyof QuestionFilter, [string, string][], string][] = [
    ['Question bank', 'bank', banks.filter((b) => b.orgId === orgId).map((b) => [b.id, b.name]), value.banks?.length ? 'All chosen banks' : 'All banks'],
    ['Status', 'status', [['eligible', 'Eligible for this template'], ['not-eligible', 'Not eligible'], ...QSTATUSES.map((s) => [s, s] as [string, string])], 'Any status'],
    ['Question format', 'type', QTYPES.map((t) => [t.id, `${t.label}${allowed && !allowed.includes(t.id) ? ' (not in template)' : ''}`]), 'All formats'],
    ['Difficulty', 'diff', ['Easy', 'Medium', 'Hard'].map((d) => [d, d]), 'Any difficulty'],
    ['Certification category', 'category', uniq(mine.flatMap((q) => [q.category, q.subcategory])).map((t) => [t, taxName(t)]), 'All categories'],
    ['Taxonomy domain', 'taxDomain', uniq(mine.map((q) => q.domain)).map((t) => [t, taxName(t)]), 'All taxonomy domains'],
    ['Subject', 'subject', uniq(mine.map((q) => shownVersion(q).meta.subject)).map((s) => [s, s]), 'All subjects'],
    ['Tag', 'tag', uniq(mine.flatMap((q) => shownVersion(q).meta.tags)).map((s) => [s, `#${s}`]), 'All tags'],
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-2"><SearchField value={value.text ?? ''} onChange={(text) => onChange({ ...value, text })} placeholder="Search text, topic, tag or ID" className="sm:col-span-2" />
      {rows.map(([label, k, opts, all]) => <select key={k} aria-label={label} value={(value[k] as string) ?? ''} onChange={(x) => onChange({ ...value, [k]: x.target.value })} className={selCls}><option value="">{all}</option>{opts.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>)}</div>
  );
}
/** Official formats of the template and what Question Management offers for each. */
export function FormatNote({ c }: { c: Config }) {
  const f = templateFormats(c);
  if (!f.disclosed) return <Alert tone="warning" title="Official question formats aren’t confirmed">The template doesn’t state which formats the official examination uses, so no format is restricted here.</Alert>;
  const none = f.official.filter((x) => !x.types.length).map((x) => x.name);
  return <Alert tone="info" title="Formats the template accepts">{f.types ? f.types.map((t) => qtype(t).label).join(', ') : 'No official format has an equivalent question type, so none is restricted'}.{none.length > 0 && <> Official formats with no equivalent question type: {none.join(', ')}.</>}</Alert>;
}

/* ======================= Question banks (wizard step 3, Standard Certification only) ======================= */
export function BankStep({ e }: { e: Exam }) {
  const { questions, banks, go, can, toast } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg; const chosen = c.pool.banks;
  const rows = bankOverview(c, banks, questions, e.orgId);
  const [f, setF] = useState<QuestionFilter>({});
  const [all, setAll] = useState(false);
  const list = filterQuestions(c, questions, e.orgId, { ...f, banks: chosen });
  // Choosing a bank adds nothing by itself; its mapped questions can be added here in one step.
  const pool = chosen.length ? filterQuestions(c, questions, e.orgId, { banks: chosen }).filter((q) => isEligibleFor(c, q, e.orgId) && !c.items.some((i) => i.qid === q.id)) : [];
  const ready = attachMapped(c, pool, e.orgId).items.length - c.items.length;
  const unplaced = pool.filter((q) => !questionDomain(c, q).domainId).length;
  const openSelect = () => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'select' } });
  const addReady = () => { set((x) => attachMapped(x, pool, e.orgId)); toast({ tone: 'success', title: `${ready} question${ready === 1 ? '' : 's'} added to the examination`, body: 'Each one was added to the template domain it is mapped to.' }); };
  const toggle = (id: string, on: boolean) => set((x) => ({ ...x, pool: { ...x.pool, banks: on ? [...x.pool.banks, id] : x.pool.banks.filter((b) => b !== id) } }));
  return (
    <EditorFrame exam={e} sub="pool" title="Question banks" description="Choose which of your question banks to work from. Questions stay in Question Management; this examination only refers to them.">
      <div className="space-y-4">
        <FormatNote c={c} />
        {rows.length > 0 && <Alert tone="info" title={c.items.length ? `${c.items.length} question${c.items.length === 1 ? '' : 's'} in this examination` : 'No questions are in this examination yet'}
          action={ready > 0 ? <Button size="sm" leftIcon="plus" onClick={addReady}>{`Add ${ready} mapped question${ready === 1 ? '' : 's'}`}</Button> : unplaced > 0 ? <Button size="sm" variant="outline" onClick={openSelect}>Open selection workspace</Button> : undefined}>
          {!chosen.length ? 'Choose a bank below, then add its questions to the examination.' : !ready && !unplaced ? 'There is nothing more to add from the chosen banks.' : <>Choosing a bank only makes its questions available.{ready > 0 && ` ${ready} can be added to ${ready === 1 ? 'its template domain' : 'their template domains'} now.`}{unplaced > 0 && ` ${unplaced} eligible question${unplaced === 1 ? ' has' : 's have'} no template domain; place ${unplaced === 1 ? 'it' : 'them'} in the selection workspace.`}</>}</Alert>}
        <Panel title="Your question banks" pad={false} actions={<span className="text-[13px] text-ink-2">{chosen.length ? `${chosen.length} chosen` : 'None chosen: every bank is shown'}</span>}>
          {!rows.length ? <div className="p-5"><EmptyState compact icon="folder" title="No question banks yet" body="Create a bank and approve questions in Question Management first." action={can.view ? <Button size="sm" onClick={() => go({ page: 'qm', view: 'banks' })}>Open Question Management</Button> : undefined} /></div> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-[14px]">
              <thead className="bg-surface-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3"><tr><th className="px-4 py-2 text-start">Bank</th><th className="px-2 py-2 text-end">Questions</th><th className="px-2 py-2 text-end">Approved</th><th className="px-2 py-2 text-end">Eligible here</th><th className="px-2 py-2 text-end">Mapped</th><th className="px-3 py-2 text-start">Formats</th><th className="px-2 py-2 text-start">Certification category</th><th className="px-3 py-2 text-start">Updated</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.bank.id} className="border-t border-line align-middle">
                <td className="px-4 py-2.5"><Checkbox checked={chosen.includes(r.bank.id)} onChange={(v) => toggle(r.bank.id, v)} label={r.bank.name} description={`${r.bank.id}${r.bank.status === 'Archived' ? ' · archived' : ''}${r.selected ? ` · ${r.selected} in this examination` : ''}`} /></td>
                <td className="px-2 py-2.5 text-end tabular">{r.total}</td><td className="px-2 py-2.5 text-end tabular">{r.approved}</td><td className={cx('px-2 py-2.5 text-end font-medium tabular', !r.eligible && 'text-ink-3')}>{r.eligible}</td><td className="px-2 py-2.5 text-end tabular">{r.mapped}</td>
                <td className="px-3 py-2.5 text-[12px] text-ink-2">{r.types.length ? r.types.map((t) => `${qtype(t.type).short} ${t.n}`).join(' · ') : '—'}</td>
                <td className="px-2 py-2.5 text-[13px] text-ink-2">{taxName(r.bank.category)}{r.bank.domains.length > 0 && <span className="block text-[12px] text-ink-3">{r.bank.domains.map((d) => taxName(d)).join(', ')}</span>}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-ink-2">{fmtD(r.bank.updated)}</td></tr>)}</tbody></table></div>)}
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">“Eligible here” are approved questions in a format the template accepts. “Mapped” already belong to one template domain.</p>
        </Panel>
        {rows.length > 0 && <RandomSelect e={e} />}
        <Panel title={<>Questions in these banks <span className="text-[13px] font-normal text-ink-3">{list.length}</span></>} pad={false} actions={<Button size="sm" variant="outline" onClick={openSelect}>Open selection workspace</Button>}>
          <div className="border-b border-line p-4"><QuestionFilters c={c} orgId={e.orgId} value={{ ...f, banks: chosen }} onChange={setF} /></div>
          {list.length ? <ul>{(all ? list : list.slice(0, 8)).map((q) => <QuestionLine key={q.id} c={c} q={q} orgId={e.orgId} />)}</ul> : <div className="p-5"><EmptyState compact icon="search" title="No questions match" body="Clear a filter or choose another bank." /></div>}
          {list.length > 8 && <div className="border-t border-line px-5 py-2"><Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${list.length}`}</Button></div>}
        </Panel>
      </div>
    </EditorFrame>
  );
}
function QuestionLine({ c, q, orgId }: { c: Config; q: Question; orgId: string }) {
  const v = shownVersion(q); const bad = questionProblems(c, q, orgId);
  return <li className="border-t border-line px-5 py-2.5 first:border-0">
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]"><span className="font-mono text-ink-3">{q.id}</span><TypeTag t={q.type} /><DiffTag d={v.meta.difficulty} /><span className="font-mono">v{v.v}</span>{isEligibleFor(c, q, orgId) ? <Badge tone="success">Eligible</Badge> : <QBadge s={q.status} />}</p>
    <p className="mt-1 truncate text-[13px]">{vtext(q, v.v, 140)}</p>
    {bad.length > 0 && <p className="mt-1 text-[12px] text-error-700">{bad.map((b) => b.text).join(' ')}</p>}</li>;
}

/* ======================= Versions recorded for randomized pools (Eligibility & versions) ======================= */
export function PoolVersions({ e, c, readOnly }: { e: Exam; c: Config; readOnly: boolean }) {
  const { questions, toast } = useEm();
  const set = useSet(e);
  const s = selectionSummary(c, questions, e.orgId);
  if (!s.pools.length) return null;
  return (
    <Panel title="Randomized pools" className="mt-4" pad={false}>
      <ul>{s.pools.map(({ row, draw, size, changes: x }) => { const any = x.added.length + x.newer.length + x.unavailable.length; return (
        <li key={row.domain.id} className="border-t border-line px-5 py-3 first:border-0">
          <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 text-[14px]"><b className="font-medium">{domainLabel(row.domain)}</b><span className="block text-[12px] text-ink-3">Draws {draw} from {size} recorded question versions</span></p>
            {any ? <Button size="sm" variant="outline" leftIcon="refresh" disabled={readOnly} onClick={() => { set((y) => refreshPool(y, questions, e.orgId, row.domain.id)); toast({ tone: 'success', title: 'Pool updated in this draft', body: `${domainLabel(row.domain)} now uses the current eligible questions.` }); }}>Update this pool</Button> : <Badge tone="success">Up to date</Badge>}</div>
          {any > 0 && <ul className="mt-2 list-disc space-y-0.5 ps-5 text-[13px] text-ink-2">
            {x.unavailable.map((u) => <li key={u.qid} className="text-error-700">{u.qid} v{u.v}: {u.reason}</li>)}
            {x.newer.map((n) => <li key={n.qid}>{n.qid}: v{n.to} is approved; the pool keeps v{n.from}.</li>)}
            {x.added.length > 0 && <li>Not in the pool yet: {x.added.join(', ')}.</li>}</ul>}
        </li>); })}</ul>
      <p className="border-t border-line px-5 py-2.5 text-[12px] text-ink-3">Later changes in Question Management never change a pool on their own.</p>
    </Panel>
  );
}

/* ======================= Question summary (wizard step 3, Standard Certification only) ======================= */
const Bar = ({ value, max, label }: { value: number; max: number; label: string }) => { const p = max ? Math.min(100, Math.round((value / max) * 100)) : 0; return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} className="h-2 w-full overflow-hidden rounded-full bg-surface-2"><div className={cx('h-full', p >= 100 ? 'bg-success' : 'bg-brand')} style={{ width: `${p}%` }} /></div>; };
const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex items-start justify-between gap-4 border-b border-line py-2 text-[14px] last:border-0"><span className="text-ink-2">{label}</span><span className="text-end font-medium">{children}</span></div>;
const officialTotal = (s: SelectionSummary) => { const f = s.official.total; return f?.state === 'known' ? `${f.value} questions` : f?.state === 'not-applicable' ? 'Not applicable' : f?.state === 'needs-verification' ? 'Requires verification' : 'Not disclosed'; };

export function SummaryStep({ e }: { e: Exam }) {
  const { questions, banks, go } = useEm();
  const c = ecur(e).cfg; const s = selectionSummary(c, questions, e.orgId);
  const nav = (step: string, domain?: string) => go({ page: 'em', view: 'edit', id: e.id, filter: { step, ...(domain && { domain }) } });
  const src = bankSources(c, questions).map((id) => banks.find((b) => b.id === id)?.name ?? id);
  const blocking = [...s.issues.count, ...s.issues.errors];
  return (
    <EditorFrame exam={e} sub="summary" title="Question summary" description="What this examination will contain, checked against the template and your own mock settings.">
      <div className="space-y-4">
        <Panel><div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-[15px]"><b className="text-[22px] font-semibold tabular">{s.total}</b> of {s.target} questions planned</p><p className="text-[13px] text-ink-2">{s.manual} selected · {s.drawn} drawn from randomized pools</p></div><div className="mt-2"><Bar value={s.total} max={s.target} label="Questions planned" /></div>
          <p className="mt-2 text-[12px] text-ink-3">Question banks: {src.length ? src.join(', ') : 'none yet'}.</p></Panel>
        <div aria-live="polite" className="space-y-2">
          {blocking.length ? <Alert tone="error" title={`${blocking.length} to fix before submitting`}><ul className="list-disc ps-4">{blocking.map((m) => <li key={m}>{m}</li>)}</ul></Alert> : <Alert tone="success" title="Question requirements are met">Continue to evaluation, availability and review.</Alert>}
          {s.issues.warnings.length > 0 && <Alert tone="warning" title="Check"><ul className="list-disc ps-4">{s.issues.warnings.map((m) => <li key={m}>{m}</li>)}</ul></Alert>}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Official requirements"><Fact label="Questions in the official examination">{officialTotal(s)}</Fact><Fact label="Questions per domain">{s.official.allocation ? 'Defined by the authority' : 'Not defined: only weights are used'}</Fact><Fact label="Question formats">{s.official.formats.disclosed ? s.official.formats.official.map((f) => f.name).join(', ') : 'Not confirmed'}</Fact></Panel>
          <Panel title="Your configuration"><Fact label="Questions in this mock examination">{s.target}</Fact><Fact label="Selected manually">{s.manual}</Fact><Fact label="Drawn from randomized pools">{s.drawn}</Fact><Fact label="Without a template domain">{s.unassigned.length ? s.unassigned.join(', ') : 'None'}</Fact></Panel>
        </div>
        <Panel title="By template domain"><ul className="space-y-3">{s.domains.map((r) => <li key={r.domain.id}><div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[13px]"><span className="font-medium">{domainLabel(r.domain)}{r.officialWeight !== null && <span className="font-normal text-ink-3"> · official weight {r.officialWeight}%</span>}</span><span className="flex items-center gap-2 tabular">{r.attached} of {r.required} {r.method === 'random' ? 'drawn' : 'selected'}<Button size="sm" variant="ghost" aria-label={`Open ${domainLabel(r.domain)}`} onClick={() => nav(r.method === 'random' ? 'random' : 'select', r.domain.id)}>Open</Button></span></div><Bar value={r.attached} max={r.required} label={domainLabel(r.domain)} /></li>)}</ul></Panel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="By format">{s.formats.length ? <Tbl head={['Format', 'Selected', 'In pools']} rows={s.formats.map((f) => [<TypeTag t={f.type} />, f.selected, f.inPools])} /> : <p className="text-[13px] text-ink-3">No questions yet.</p>}</Panel>
          <Panel title="By difficulty"><Tbl head={['Difficulty', 'Selected', 'Drawn']} rows={s.difficulty.map((d) => [<DiffTag d={d.level} />, d.selected, d.drawn])} /></Panel>
        </div>
        {s.pools.length > 0 && <Panel title="Randomized pools"><Tbl head={['Domain', 'Draw', 'Pool size']} rows={s.pools.map((p) => [domainLabel(p.row.domain), p.draw, p.size])} /></Panel>}
        {s.attention.length > 0 && <Panel title="Questions needing attention" actions={<Button size="sm" variant="outline" onClick={() => nav('snapshot')}>Eligibility and versions</Button>}><ul className="space-y-1.5 text-[13px]">{s.attention.map((a) => <li key={`${a.qid}${a.text}`} className="flex gap-2"><Icon name="alert" size={14} className="mt-0.5 shrink-0 text-error" /><span><span className="font-mono">{a.qid} v{a.v}</span> {a.text}</span></li>)}</ul></Panel>}
      </div>
    </EditorFrame>
  );
}
const Tbl = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => <table className="w-full text-[14px]"><thead className="text-[12px] uppercase tracking-wide text-ink-3"><tr className="border-b border-line">{head.map((h, i) => <th key={h} className={cx('py-2', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead><tbody>{rows.map((r, k) => <tr key={k} className="border-b border-line last:border-0">{r.map((x, i) => <td key={i} className={cx('py-2', i && 'text-end tabular')}>{x}</td>)}</tr>)}</tbody></table>;
