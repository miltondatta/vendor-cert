/* VCS · M8 · All questions (6), question details (7), version history (34), version comparison (35), restore as draft (36). */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, Pagination, SearchField, Select, Skeleton, Tooltip, cx, focusRing } from '@/components/ui';
import { FormattedText } from '@/components/ui/formattedText';
import { ConfirmDialog, DL, NoResults, TableSkeleton, TabStrip } from '@/features/admin/core/kit';
import { SortTh, cmp, Timeline, type Sort } from '@/features/admin/operations/kit';
import { PageHead, Panel, VLoadError, fmtD, useLoading } from '@/features/vendor/organization/kit';
import { taxName } from '@/data/domain/vendorIdentity';
import { useQuestionUses } from '@/features/vendor/questions/usage';
import { QTYPES, QSTATUSES, TODAY, addDays, cur, liveVersion, personName, qtype, type Content, type Difficulty, type Meta, type QStatus, type QType, type Question, type ReviewEvent, type Version } from '@/data/domain/vendorQuestions';
import { DiffTag, PROTO_Q, PreviewPanel, QBadge, QGate, TypeTag, UsageWarning, VerTag, excerpt, fmtDur, setCurStatus, useQm } from '@/features/vendor/questions/kit';
import { TagInput } from '@/features/vendor/questions/home';

const PREFIX: Record<string, string> = { 'ORG-2001': 'NW', 'ORG-2002': 'MD', 'ORG-2003': 'AT', 'ORG-2004': 'BP' };
export const nextQId = (all: Question[], orgId: string, k = 1) => { const p = PREFIX[orgId] ?? 'XX'; const max = Math.max(0, ...all.filter((q) => q.id.startsWith(`Q-${p}-`)).map((q) => Number(q.id.split('-')[2]))); return `Q-${p}-${max + k}`; };
export const duplicateQ = (q: Question, id: string, meId: string): Question => { const c = cur(q); return { ...q, id, status: 'Draft', authorId: meId, reviewerId: undefined, created: TODAY, updated: TODAY, usage: [], review: [], assignment: undefined, versions: [{ ...c, v: 1, status: 'Draft', authorId: meId, reviewerId: undefined, created: TODAY, approved: undefined, summary: `Duplicated from ${q.id} v${c.v}` }] }; };

/** Human-readable correct answer for any question type (used in diffs, review and export). */
export function answerText(type: QType, c: Content): string {
  switch (type) {
    case 'mcq': case 'msq': return (c.options ?? []).map((o, i) => (o.correct ? `${String.fromCharCode(65 + i)}. ${o.text}` : '')).filter(Boolean).join('; ') || '—';
    case 'tf': return c.tf === undefined ? '—' : c.tf ? 'True' : 'False';
    case 'fib': return (c.blanks ?? []).map((b) => b.answers.join(' / ')).join('; ');
    case 'short': return [c.expected, ...(c.variants ?? [])].filter(Boolean).join(' / ');
    case 'essay': return (c.rubric ?? []).map((r) => `${r.criterion} ${r.weight}%`).join('; ') || 'Rubric-marked';
    case 'scenario': return (c.subs ?? []).map((s, i) => `${i + 1}: ${String.fromCharCode(65 + s.options.findIndex((o) => o.correct))}`).join('; ');
    case 'match': return (c.pairs ?? []).map((p) => `${p.left} → ${p.right}`).join('; ');
    case 'order': return (c.order ?? []).map((o) => o.text).join(' → ');
  }
}
const optionsText = (type: QType, c: Content) => (type === 'mcq' || type === 'msq' ? (c.options ?? []).map((o, i) => `${String.fromCharCode(65 + i)}. ${o.text}`).join('\n') : type === 'scenario' ? (c.subs ?? []).map((s) => `${s.prompt}: ${s.options.map((o) => o.text).join(' | ')}`).join('\n') : type === 'match' ? (c.pairs ?? []).map((p) => `${p.left} | ${p.right}`).join('\n') : type === 'order' ? (c.order ?? []).map((o) => o.text).join('\n') : '—');
export type DiffRow = { field: string; a: string; b: string; change: 'Added' | 'Removed' | 'Modified' | 'Unchanged' };
export function diffVersions(type: QType, a: Version, b: Version): DiffRow[] {
  const F: [string, (v: Version) => string][] = [['Question text', (v) => (type === 'scenario' ? `${v.content.scenario?.title ?? ''}\n${v.content.scenario?.body ?? ''}` : v.content.text)], ['Options', (v) => optionsText(type, v.content)], ['Correct answer', (v) => answerText(type, v.content)], ['Explanation', (v) => v.content.explanation], ['Marks', (v) => `${v.meta.marks}${v.meta.negative ? ` (−${v.meta.negative})` : ''}`], ['Difficulty', (v) => v.meta.difficulty], ['References', (v) => v.content.references.join('\n')], ['Tags', (v) => v.meta.tags.join(', ')]];
  return F.map(([field, g]) => { const x = (g(a) ?? '').trim(), y = (g(b) ?? '').trim(); return { field, a: x, b: y, change: x === y ? 'Unchanged' : !x ? 'Added' : !y ? 'Removed' : 'Modified' }; });
}
const CH_STYLE: Record<DiffRow['change'], string> = { Added: 'bg-success-50 text-success-700', Removed: 'bg-error-50 text-error-700', Modified: 'bg-warning-50 text-warning-700', Unchanged: 'bg-surface-2 text-ink-3' };
const CH_ICON = { Added: 'plus', Removed: 'minus', Modified: 'edit', Unchanged: 'check' } as const;
export const ChangeTag = ({ c }: { c: DiffRow['change'] }) => <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', CH_STYLE[c])}><Icon name={CH_ICON[c]} size={11} />{c}</span>;

/* ---------------- shared table ---------------- */
type Col = 'id' | 'preview' | 'type' | 'subject' | 'difficulty' | 'lang' | 'status' | 'version' | 'author' | 'updated';
const COLS: { id: Col; label: string }[] = [{ id: 'id', label: 'ID' }, { id: 'preview', label: 'Question' }, { id: 'type', label: 'Type' }, { id: 'subject', label: 'Subject' }, { id: 'difficulty', label: 'Difficulty' }, { id: 'lang', label: 'Language' }, { id: 'status', label: 'Status' }, { id: 'version', label: 'Version' }, { id: 'author', label: 'Created by' }, { id: 'updated', label: 'Updated' }];
type QK = 'id' | 'subject' | 'difficulty' | 'status' | 'updated' | 'version';
export function QuestionTable({ rows, compact, sel, setSel, cols = COLS.map((c) => c.id), onDuplicate }: { rows: Question[]; compact?: boolean; sel?: string[]; setSel?: (s: string[]) => void; cols?: Col[]; onDuplicate?: (q: Question) => void }) {
  const { publishedUses } = useQuestionUses();
  const { go, can } = useQm();
  const [sort, setSort] = useState<Sort<QK>>({ k: 'updated', d: -1 });
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(compact ? 8 : 15);
  const D = { Easy: 1, Medium: 2, Hard: 3 };
  const sorted = [...rows].sort(cmp((q: Question) => (sort.k === 'id' ? q.id : sort.k === 'subject' ? cur(q).meta.subject : sort.k === 'difficulty' ? D[cur(q).meta.difficulty] : sort.k === 'status' ? q.status : sort.k === 'version' ? cur(q).v : q.updated), sort.d));
  const pages = Math.max(1, Math.ceil(sorted.length / per)); const pg = Math.min(page, pages);
  const shown = sorted.slice((pg - 1) * per, pg * per);
  const on = (c: Col) => cols.includes(c) && (!compact || ['id', 'preview', 'type', 'difficulty', 'status', 'version', 'updated'].includes(c));
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[14px]">
        <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">
          {setSel && <th className="w-10 px-3 py-2.5"><Checkbox checked={shown.length > 0 && shown.every((q) => sel!.includes(q.id))} indeterminate={shown.some((q) => sel!.includes(q.id)) && !shown.every((q) => sel!.includes(q.id))} onChange={(v) => setSel(v ? [...new Set([...sel!, ...shown.map((q) => q.id)])] : sel!.filter((x) => !shown.some((q) => q.id === x)))} label={<span className="sr-only">Select all on this page</span>} /></th>}
          {on('id') && <SortTh k="id" label="ID" sort={sort} setSort={setSort} />}{on('preview') && <th className="px-3 py-2.5 text-start font-semibold">Question</th>}{on('type') && <th className="px-3 py-2.5 text-start font-semibold">Type</th>}
          {on('subject') && <SortTh k="subject" label="Subject" sort={sort} setSort={setSort} />}{on('difficulty') && <SortTh k="difficulty" label="Difficulty" sort={sort} setSort={setSort} />}{on('lang') && <th className="px-3 py-2.5 text-start font-semibold">Language</th>}
          {on('status') && <SortTh k="status" label="Status" sort={sort} setSort={setSort} />}{on('version') && <SortTh k="version" label="Version" sort={sort} setSort={setSort} />}{on('author') && <th className="px-3 py-2.5 text-start font-semibold">Created by</th>}{on('updated') && <SortTh k="updated" label="Updated" sort={sort} setSort={setSort} />}
          <th className="sticky end-0 bg-surface-2 px-3 py-2.5 text-end font-semibold">Actions</th></tr></thead>
        <tbody>{shown.map((q) => { const c = cur(q); return (
          <tr key={q.id} className={cx('group border-b border-line/70 last:border-0 hover:bg-surface-2/60', q.status === 'Archived' && 'text-ink-3')}>
            {setSel && <td className="px-3 py-3"><Checkbox checked={sel!.includes(q.id)} onChange={(v) => setSel(v ? [...sel!, q.id] : sel!.filter((x) => x !== q.id))} label={<span className="sr-only">Select {q.id}</span>} /></td>}
            {on('id') && <td className="px-3 py-3 whitespace-nowrap font-mono text-[12px]">{q.id}</td>}
            {on('preview') && <td className="max-w-[340px] px-3 py-3"><button onClick={() => go({ page: 'qm', view: 'question', id: q.id })} className={cx('line-clamp-2 text-start hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{q.title ? <b className="font-semibold">{q.title}: </b> : null}{excerpt(q, 120)}</button>{publishedUses(q.id).length > 0 && <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-brand-dark"><Icon name="clipboard" size={11} />In published exam</span>}</td>}
            {on('type') && <td className="px-3 py-3"><TypeTag t={q.type} /></td>}
            {on('subject') && <td className="px-3 py-3 text-[13px] text-ink-2">{c.meta.subject}<span className="block text-[12px] text-ink-3">{c.meta.topic}</span></td>}
            {on('difficulty') && <td className="px-3 py-3"><DiffTag d={c.meta.difficulty} /></td>}
            {on('lang') && <td className="px-3 py-3 text-[13px]">{q.lang}</td>}
            {on('status') && <td className="px-3 py-3"><QBadge s={q.status} /></td>}
            {on('version') && <td className="px-3 py-3"><VerTag q={q} /></td>}
            {on('author') && <td className="px-3 py-3 text-[13px] whitespace-nowrap">{personName(q.authorId)}</td>}
            {on('updated') && <td className="px-3 py-3 text-[13px] whitespace-nowrap text-ink-2">{fmtD(q.updated)}</td>}
            <td className="sticky end-0 bg-surface px-3 py-3 text-end group-hover:bg-surface-2"><div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'question', id: q.id })}>View</Button>
              <Menu trigger={({ toggle }) => <button aria-label={`More actions for ${q.id}`} onClick={toggle} className={cx('rounded-control p-1.5 text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={16} /></button>}
                items={[{ label: 'Edit', icon: 'edit', disabled: !can.edit || q.status === 'Archived' || q.status === 'In Review', onSelect: () => go({ page: 'qm', view: 'edit', id: q.id }) }, { label: 'Preview', icon: 'eye', onSelect: () => go({ page: 'qm', view: 'preview', id: q.id }) }, { label: 'Duplicate', icon: 'copy', disabled: !can.create || !onDuplicate, onSelect: () => onDuplicate?.(q) }, { label: 'Version history', icon: 'clock', onSelect: () => go({ page: 'qm', view: 'versions', id: q.id }) }]} />
            </div></td>
          </tr>); })}</tbody></table></div>
      {sorted.length > Math.min(per, 8) && <div className="border-t border-line p-3"><Pagination page={pg} pageCount={pages} onPage={setPage} total={sorted.length} pageSize={per} onPageSize={compact ? undefined : (n) => { setPer(n); setPage(1); }} /></div>}
    </div>
  );
}

/* ---------------- 6 · all questions ---------------- */
type Bulk = 'move' | 'tags' | 'submit' | 'archive' | 'export' | 'duplicate';
const DATE_OPTS = [{ value: '', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }];
export function AllQuestions() {
  const { questions, banks, route, go, can, dataMode, setQuestions, toast, logQ, meId, allQuestions, org } = useQm();
  const busy = useLoading('qm-questions');
  const f0 = route.filter ?? {};
  const [q, setQ] = useState(f0.q ?? '');
  const [f, setF] = useState<Record<string, string>>({ bank: f0.bank ?? '', category: '', subject: f0.subject ?? '', type: f0.type ?? '', difficulty: f0.difficulty ?? '', lang: '', status: f0.status ?? '', author: f0.author ?? '', tag: f0.tag ?? '', updated: f0.updated ?? '' });
  const [open, setOpen] = useState(Object.values(f).some(Boolean) && !f0.status);
  const [cols, setCols] = useState<Col[]>(['id', 'preview', 'type', 'subject', 'difficulty', 'status', 'version', 'author', 'updated']);
  const [sel, setSel] = useState<string[]>(route.select ?? []);
  const [bulk, setBulk] = useState<Bulk | null>((route.dialog as Bulk) ?? null);
  const [dup, setDup] = useState<Question | null>(null);
  const subjects = [...new Set(questions.map((x) => cur(x).meta.subject))].sort();
  const authors = [...new Set(questions.map((x) => x.authorId))];
  const tags = [...new Set(questions.flatMap((x) => cur(x).meta.tags))].sort();
  const cats = [...new Set(questions.map((x) => x.subcategory ?? x.category))];
  const rows = questions.filter((x) => { const c = cur(x); const t = `${x.id} ${x.title ?? ''} ${c.content.text} ${c.content.scenario?.title ?? ''}`.toLowerCase();
    return (!q || t.includes(q.toLowerCase().trim())) && (!f.bank || x.bankId === f.bank) && (!f.category || (x.subcategory ?? x.category) === f.category) && (!f.subject || c.meta.subject === f.subject) && (!f.type || x.type === f.type) && (!f.difficulty || c.meta.difficulty === f.difficulty) && (!f.lang || x.lang === f.lang) && (!f.status || x.status === f.status) && (!f.author || x.authorId === f.author) && (!f.tag || c.meta.tags.includes(f.tag)) && (!f.updated || x.updated >= addDays(TODAY, -Number(f.updated))); });
  const nF = Object.values(f).filter(Boolean).length;
  const clear = () => { setQ(''); setF(Object.fromEntries(Object.keys(f).map((k) => [k, ''])) as Record<string, string>); };
  const S = (k: string, label: string, opts: { value: string; label: string }[]) => <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">{label}<select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={cx('h-9 rounded-control border border-line bg-surface px-2 text-[13px] font-normal text-ink cursor-pointer', focusRing)}><option value="">All</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;
  const doDuplicate = (x: Question) => setDup(x);
  if (dataMode === 'error') return <><PageHead title="All questions" /><VLoadError what="questions" onRetry={() => go({ page: 'qm', view: 'questions' })} /></>;
  return (
    <div>
      <PageHead title="All questions" description={`Every question in ${org.name}’s banks. Status and version shown are the latest version.`}
        actions={<div className="flex flex-wrap gap-2">{can.io && <Button variant="outline" leftIcon="upload" onClick={() => go({ page: 'qm', view: 'import' })}>Import</Button>}{can.create && <Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'new' })}>Create question</Button>}</div>} />
      <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center">
        <SearchField value={q} onChange={setQ} placeholder="Search question text or ID (e.g. Q-NW-1001)" className="md:max-w-md md:flex-1" />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={open ? 'secondary' : 'outline'} leftIcon="filter" onClick={() => setOpen(!open)} aria-expanded={open}>Filters{nF ? ` (${nF})` : ''}</Button>
          <select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">All statuses</option>{QSTATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <Menu width="w-52" header="Visible columns" trigger={({ toggle }) => <Button variant="ghost" leftIcon="grid" onClick={toggle}>Columns</Button>} items={COLS.filter((c) => c.id !== 'preview').map((c) => ({ label: c.label, checked: cols.includes(c.id), onSelect: () => setCols((cs) => (cs.includes(c.id) ? cs.filter((x) => x !== c.id) : [...cs, c.id])) }))} />
        </div>
      </div>
      {open && <div className="mb-3 grid grid-cols-2 gap-3 rounded-card border border-line bg-surface p-4 shadow-card sm:grid-cols-3 lg:grid-cols-5">
        {S('bank', 'Bank', banks.map((b) => ({ value: b.id, label: b.name })))}{S('category', 'Industry / category', cats.map((c) => ({ value: c, label: taxName(c) })))}{S('subject', 'Subject', subjects.map((s) => ({ value: s, label: s })))}
        {S('type', 'Type', QTYPES.map((t) => ({ value: t.id, label: t.short })))}{S('difficulty', 'Difficulty', ['Easy', 'Medium', 'Hard'].map((d) => ({ value: d, label: d })))}{S('lang', 'Language', [{ value: 'English', label: 'English' }])}
        {S('author', 'Author', authors.map((a) => ({ value: a, label: personName(a) })))}{S('tag', 'Tag', tags.map((t) => ({ value: t, label: t })))}
        <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Updated<select value={f.updated} onChange={(e) => setF({ ...f, updated: e.target.value })} className={cx('h-9 rounded-control border border-line bg-surface px-2 text-[13px] font-normal text-ink cursor-pointer', focusRing)}>{DATE_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
        <div className="flex items-end"><Button variant="ghost" size="sm" onClick={clear} disabled={!nF && !q}>Clear all</Button></div>
      </div>}
      {sel.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-brand-200 bg-brand-50 px-3 py-2 text-[13px]" role="region" aria-label="Bulk actions">
        <b className="me-1">{sel.length} selected</b>
        {([['move', 'Move to bank', 'folder', can.edit], ['tags', 'Change tags', 'tags', can.edit], ['submit', 'Submit for review', 'arrow-right', can.create || can.edit], ['duplicate', 'Duplicate', 'copy', can.create], ['export', 'Export', 'download', can.io], ['archive', 'Archive', 'inbox', can.archive]] as const).map(([k, l, i, ok]) => (
          ok ? <Button key={k} size="sm" variant={k === 'archive' ? 'ghost' : 'outline'} leftIcon={i} onClick={() => setBulk(k)}>{l}</Button> : <Tooltip key={k} label="Your role doesn’t allow this action."><span tabIndex={0}><Button size="sm" variant="outline" leftIcon={i} disabled>{l}</Button></span></Tooltip>))}
        <Button size="sm" variant="ghost" onClick={() => setSel([])}>Clear selection</Button></div>}
      <p className="mb-2 text-[13px] text-ink-3" aria-live="polite">{busy ? 'Loading…' : `${rows.length} of ${questions.length} questions`}</p>
      {busy ? <div className="rounded-card border border-line bg-surface shadow-card"><TableSkeleton rows={8} cols={9} /></div>
        : !questions.length ? <div className="rounded-card border border-line bg-surface shadow-card"><EmptyState icon="book" title="No questions yet" body="Create your first question or import a spreadsheet." action={can.create ? <Button leftIcon="plus" onClick={() => go({ page: 'qm', view: 'new' })}>Create question</Button> : undefined} /></div>
        : !rows.length ? <div className="rounded-card border border-line bg-surface shadow-card"><NoResults q={q} filtered={nF > 0} onClear={clear} /></div>
        : <QuestionTable rows={rows} sel={sel} setSel={setSel} cols={cols} onDuplicate={doDuplicate} />}
      {bulk && <BulkDialog kind={bulk} ids={sel} onClose={() => setBulk(null)} onDone={() => { setBulk(null); setSel([]); }} />}
      {dup && <ConfirmDialog open onClose={() => setDup(null)} title={`Duplicate ${dup.id}?`} icon="copy" tone="brand" body={null} confirmLabel="Duplicate" consequences={['A new draft is created with you as the author.', 'Review history, versions and exam usage are not copied.']} onConfirm={() => { const id = nextQId(allQuestions, org.id); setQuestions((xs) => [duplicateQ(dup, id, meId), ...xs]); logQ({ kind: 'created', text: `duplicated ${dup.id} as ${id}`, ref: id }); toast({ tone: 'success', title: `Draft ${id} created`, body: PROTO_Q }); setDup(null); go({ page: 'qm', view: 'question', id }); }} />}
    </div>
  );
}

function BulkDialog({ kind, ids, onClose, onDone }: { kind: Bulk; ids: string[]; onClose: () => void; onDone: () => void }) {
  const { publishedUses } = useQuestionUses();
  const { questions, banks, setQuestions, toast, go, logQ, meId, allQuestions, org, event } = useQm();
  const [bank, setBank] = useState('');
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  const qs = questions.filter((q) => ids.includes(q.id));
  const eligible = kind === 'submit' ? qs.filter((q) => q.status === 'Draft' || q.status === 'Changes Requested') : kind === 'archive' ? qs.filter((q) => q.status !== 'Archived') : kind === 'move' || kind === 'tags' ? qs.filter((q) => q.status !== 'Archived') : qs;
  const skipped = qs.length - eligible.length;
  const used = eligible.filter((q) => publishedUses(q.id).length);
  const T: Record<Bulk, [string, string, string]> = { move: ['Move questions to another bank', 'folder', 'Move'], tags: ['Change tags', 'tags', 'Apply tags'], submit: ['Submit for review', 'arrow-right', 'Submit'], archive: ['Archive questions', 'inbox', 'Archive'], export: ['Export selected questions', 'download', 'Continue to export'], duplicate: ['Duplicate questions', 'copy', 'Duplicate'] };
  const allTags = [...new Set(eligible.flatMap((q) => cur(q).meta.tags))];
  const run = () => {
    const E = new Set(eligible.map((q) => q.id));
    if (kind === 'export') { go({ page: 'qm', view: 'export', filter: { scope: 'selected' }, select: ids }); return; }
    if (kind === 'duplicate') { const copies = eligible.map((q, i) => duplicateQ(q, nextQId(allQuestions, org.id, i + 1), meId)); setQuestions((xs) => [...copies, ...xs]); logQ({ kind: 'created', text: `duplicated ${copies.length} questions` }); }
    else setQuestions((xs) => xs.map((x) => { if (!E.has(x.id)) return x; const c = cur(x);
      if (kind === 'move') return { ...x, bankId: bank, updated: TODAY };
      if (kind === 'tags') { const t = [...new Set([...c.meta.tags.filter((g) => !remove.includes(g)), ...add])]; return { ...x, updated: TODAY, versions: x.versions.map((v) => (v.v === c.v ? { ...v, meta: { ...v.meta, tags: t } } : v)) }; }
      if (kind === 'submit') { const y = setCurStatus(x, 'In Review'); return { ...y, updated: TODAY, review: [event(x, x.status === 'Changes Requested' ? 'Resubmitted' : 'Submitted'), ...x.review] }; }
      return { ...x, status: 'Archived', updated: TODAY };
    }));
    if (kind !== 'duplicate') logQ({ kind: kind === 'submit' ? 'submitted' : kind === 'archive' ? 'archived' : 'updated', text: `${T[kind][2].toLowerCase()} · ${eligible.length} questions` });
    toast({ tone: 'success', title: `${T[kind][2]} · ${eligible.length} question${eligible.length === 1 ? '' : 's'}`, body: PROTO_Q }); onDone();
  };
  const disabled = !eligible.length || (kind === 'move' && !bank) || (kind === 'tags' && !add.length && !remove.length);
  return (
    <Modal open onClose={onClose} title={T[kind][0]} icon={T[kind][1] as 'folder'} tone={kind === 'archive' ? 'warning' : undefined} size="md"
      description={`${eligible.length} of ${qs.length} selected question${qs.length === 1 ? '' : 's'} will be affected.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={kind === 'archive' ? 'destructive' : 'primary'} disabled={disabled} onClick={run}>{T[kind][2]}</Button></>}>
      <div className="space-y-4">
        {skipped > 0 && <Alert tone="info" title={`${skipped} question${skipped === 1 ? '' : 's'} will be skipped`}>{kind === 'submit' ? 'Only drafts and questions with changes requested can be submitted.' : 'Archived questions can’t be changed.'}</Alert>}
        {kind === 'move' && <Field label="Destination bank" htmlFor="bulk-bank" required><Select id="bulk-bank" value={bank} onChange={setBank} options={banks.filter((b) => b.status === 'Active').map((b) => ({ value: b.id, label: b.name, hint: b.id }))} /></Field>}
        {kind === 'tags' && <><Field label="Add tags" htmlFor="bulk-add"><TagInput id="bulk-add" value={add} onChange={setAdd} /></Field>
          {allTags.length > 0 && <Field label="Remove tags"><div className="flex flex-wrap gap-3 pt-1">{allTags.map((t) => <Checkbox key={t} checked={remove.includes(t)} onChange={(v) => setRemove(v ? [...remove, t] : remove.filter((x) => x !== t))} label={t} />)}</div></Field>}</>}
        {kind === 'archive' && used.length > 0 && <Alert tone="warning" title={`${used.length} question${used.length === 1 ? ' is' : 's are'} used in published exams`}>Archiving removes them from new exam selection only. Published exams keep the versions they were built with.</Alert>}
        {kind === 'move' && used.length > 0 && <p className="text-[13px] text-ink-3">Moving doesn’t change question content or exam usage.</p>}
        <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-control border border-line text-[13px]">{qs.map((q) => <li key={q.id} className={cx('flex items-center gap-2 px-3 py-2', !eligible.includes(q) && 'text-ink-3 line-through')}><span className="font-mono text-[12px]">{q.id}</span><span className="flex-1 truncate">{excerpt(q, 70)}</span><QBadge s={q.status} /></li>)}</ul>
      </div>
    </Modal>
  );
}

/* ---------------- 7 · question details ---------------- */
type DTab = 'preview' | 'explanation' | 'review' | 'versions' | 'usage';
export function QuestionDetails({ id }: { id?: string }) {
  const { questions, bankById, go, can, route, reviewBlock, meId, setQuestions, toast, logQ, event, allQuestions, org } = useQm();
  const x = questions.find((q) => q.id === id);
  const [tab, setTab] = useState<DTab>((route.filter?.tab as DTab) ?? 'preview');
  const [dlg, setDlg] = useState<string | null>(route.dialog ?? null);
  const busy = useLoading(`q-${id}`);
  if (!x) return <EmptyState icon="book" title="Question not found" body="It may belong to another organization or have been removed from this prototype session." action={<Button onClick={() => go({ page: 'qm', view: 'questions' })}>All questions</Button>} />;
  const c = cur(x); const live = liveVersion(x); const b = bankById(x.bankId);
  const canSubmit = (x.status === 'Draft' || x.status === 'Changes Requested') && (can.create || can.edit);
  const rb = reviewBlock(x);
  const editLock = x.status === 'In Review' ? 'Locked while in review. The reviewer can request changes.' : x.status === 'Archived' ? 'Archived questions are read-only.' : !can.edit ? 'Your role doesn’t include “Edit questions”.' : null;
  const submit = () => { setQuestions((xs) => xs.map((q) => (q.id === x.id ? { ...setCurStatus(q, 'In Review'), updated: TODAY, review: [event(q, q.status === 'Changes Requested' ? 'Resubmitted' : 'Submitted'), ...q.review] } : q))); logQ({ kind: 'submitted', text: `submitted ${x.id} for review`, ref: x.id }); toast({ tone: 'success', title: `${x.id} submitted for review (simulated)`, body: 'It now appears in the review queue. ' + PROTO_Q }); };
  return (
    <div>
      <PageHead title={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{x.id}</span>{x.title && <span className="text-ink-2">· {x.title}</span>}</span>} back={{ label: 'All questions', onClick: () => go({ page: 'qm', view: 'questions' }) }}
        meta={<div className="flex flex-wrap items-center gap-2"><QBadge s={x.status} /><TypeTag t={x.type} /><VerTag q={x} /><span className="text-[13px] text-ink-3">in <button onClick={() => go({ page: 'qm', view: 'bank', id: x.bankId })} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{b?.name}</button></span></div>}
        actions={<div className="flex flex-wrap gap-2">
          {canSubmit && <Button leftIcon="arrow-right" onClick={submit}>{x.status === 'Changes Requested' ? 'Resubmit for review' : 'Submit for review'}</Button>}
          {x.status === 'In Review' && (rb ? <Tooltip label={rb}><span tabIndex={0}><Button variant="outline" leftIcon="eye" disabled>Review</Button></span></Tooltip> : <Button leftIcon="eye" onClick={() => go({ page: 'qm', view: 'review-ws', id: x.id })}>Review</Button>)}
          {editLock ? <Tooltip label={editLock}><span tabIndex={0}><Button variant="outline" leftIcon="edit" disabled>Edit</Button></span></Tooltip> : <Button variant="outline" leftIcon="edit" onClick={() => go({ page: 'qm', view: 'edit', id: x.id })}>Edit</Button>}
          <Menu trigger={({ toggle }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle}>More</Button>} items={[
            { label: 'Candidate preview', icon: 'eye', onSelect: () => go({ page: 'qm', view: 'preview', id: x.id }) }, { label: 'Version history', icon: 'clock', onSelect: () => setTab('versions') },
            { label: 'Duplicate', icon: 'copy', disabled: !can.create, onSelect: () => setDlg('duplicate') }, { label: 'Export', icon: 'download', disabled: !can.io, onSelect: () => go({ page: 'qm', view: 'export', filter: { scope: 'selected' }, select: [x.id] }) },
            { divider: true, label: '' }, { label: 'Archive', icon: 'inbox', danger: true, disabled: !can.archive || x.status === 'Archived', onSelect: () => setDlg('archive') }]} />
        </div>} />
      <div className="mb-4 space-y-3">
        {live && live.v !== c.v && <Alert tone="info" title={`New version available: v${c.v} (${c.status})`} action={<Button size="sm" variant="outline" onClick={() => go({ page: 'qm', view: 'compare', id: x.id, filter: { a: String(live.v), b: String(c.v) } })}>Compare v{live.v} and v{c.v}</Button>}>Version {live.v} stays {live.status.toLowerCase()} until v{c.v} is approved. Exams keep the version they use.</Alert>}
        {x.status === 'Changes Requested' && <Alert tone="warning" title="Changes requested">{x.review.find((r) => r.kind === 'Changes requested')?.note ?? 'See the review history.'}</Alert>}
        {x.status === 'Rejected' && <Alert tone="error" title="Rejected">{x.review.find((r) => r.kind === 'Rejected')?.note} Editing creates a new draft version; the rejected version stays in history.</Alert>}
        {x.status === 'In Review' && !x.assignment && <Alert tone="info" title="Review assignment pending">This question is waiting for a reviewer to be assigned.</Alert>}
        {x.status === 'Archived' && <Alert tone="info" title="Archived">Read-only. Version history is kept.</Alert>}
        <UsageWarning q={x} />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="mb-4"><TabStrip label="Question sections" value={tab} onChange={setTab} tabs={[{ value: 'preview', label: 'Question preview', icon: 'eye' }, { value: 'explanation', label: 'Explanation & references', icon: 'book' }, { value: 'review', label: 'Review history', icon: 'shield', count: x.review.length }, { value: 'versions', label: 'Version history', icon: 'clock', count: x.versions.length }, { value: 'usage', label: 'Usage in exams', icon: 'clipboard', count: x.usage.length }]} /></div>
          {busy ? <Skeleton className="h-72 w-full" /> : <>
            {tab === 'preview' && <PreviewPanel type={x.type} content={c.content} meta={c.meta} title={`Preview · v${c.v}`} />}
            {tab === 'explanation' && <Panel title="Explanation & references">{c.content.explanation.trim() ? <FormattedText text={c.content.explanation} className="text-[14px] leading-6" /> : <p className="text-[14px] italic leading-6 text-ink-3">No explanation provided — this is flagged in Quality indicators.</p>}
              <h3 className="mt-5 text-[13px] font-semibold text-ink-3">References</h3>{c.content.references.length ? <ul className="mt-1 list-disc space-y-1 break-words ps-5 text-[14px]">{c.content.references.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="mt-1 text-[14px] italic text-ink-3">No references.</p>}
              {x.notes && <><h3 className="mt-5 text-[13px] font-semibold text-ink-3">Internal notes (not shown to candidates)</h3><FormattedText text={x.notes} className="mt-1 rounded-control bg-warning-50 p-3 text-[14px]" /></>}</Panel>}
            {tab === 'review' && <ReviewTrail q={x} />}
            {tab === 'versions' && <VersionTable q={x} />}
            {tab === 'usage' && <UsageTab q={x} />}
          </>}
        </div>
        <aside className="space-y-4">
          <Panel title="Details"><DL cols={1} rows={[['Question ID', <span className="font-mono">{x.id}</span>], ['Type', qtype(x.type).label], ['Subject · topic', `${c.meta.subject} · ${c.meta.topic}`], ['Classification', `${taxName(x.industry)} › ${taxName(x.subcategory ?? x.category)}`], ['Difficulty', <DiffTag d={c.meta.difficulty} />], ['Language', x.lang], ['Marks', `${c.meta.marks}${c.meta.negative ? ` · −${c.meta.negative} negative` : ' · no negative marking'}`], ['Estimated time', fmtDur(c.meta.time)], ['Tags', c.meta.tags.length ? <span className="flex flex-wrap gap-1">{c.meta.tags.map((t) => <Badge key={t}>{t}</Badge>)}</span> : '—'],
            ['Author', <span className="inline-flex items-center gap-2"><Avatar name={personName(x.authorId)} size={22} />{personName(x.authorId)}{x.authorId === meId && <Badge tone="brand">You</Badge>}</span>], ['Reviewer', c.reviewerId || x.assignment ? <span className="inline-flex items-center gap-2"><Avatar name={personName(c.reviewerId ?? x.assignment?.reviewerId)} size={22} tone="light" />{personName(c.reviewerId ?? x.assignment?.reviewerId)}</span> : 'Not assigned'],
            ['Status', <QBadge s={x.status} />], ['Version', `v${c.v} of ${x.versions.length}`], ['Created', fmtD(x.created)], ['Last updated', fmtD(x.updated)]]} /></Panel>
        </aside>
      </div>
      {dlg === 'archive' && <ConfirmDialog open onClose={() => setDlg(null)} title={`Archive ${x.id}?`} icon="inbox" tone="warning" destructive confirmLabel="Archive" reason="optional" reasonLabel="Note"
        body={<UsageWarning q={x} compact />} consequences={['Hidden from authors and from new exam selection.', 'Version history and review records are kept.']}
        onConfirm={() => { setQuestions((xs) => xs.map((q) => (q.id === x.id ? { ...q, status: 'Archived', updated: TODAY } : q))); logQ({ kind: 'archived', text: `archived ${x.id}`, ref: x.id }); toast({ tone: 'success', title: `${x.id} archived`, body: PROTO_Q }); setDlg(null); }} />}
      {dlg === 'duplicate' && <ConfirmDialog open onClose={() => setDlg(null)} title={`Duplicate ${x.id}?`} icon="copy" tone="brand" body={null} confirmLabel="Duplicate" consequences={['A new draft is created from the latest version, with you as the author.', 'Review history, versions and exam usage are not copied.']} onConfirm={() => { const nid = nextQId(allQuestions, org.id); setQuestions((xs) => [duplicateQ(x, nid, meId), ...xs]); toast({ tone: 'success', title: `Draft ${nid} created`, body: PROTO_Q }); setDlg(null); go({ page: 'qm', view: 'question', id: nid }); }} />}
    </div>
  );
}

const RV_ICON: Record<ReviewEvent['kind'], 'arrow-right' | 'user' | 'eye' | 'refresh' | 'check-circle' | 'x-circle' | 'badge-check' | 'message'> = { Submitted: 'arrow-right', Resubmitted: 'refresh', Assigned: 'user', 'Review started': 'eye', 'Changes requested': 'refresh', Approved: 'check-circle', Rejected: 'x-circle', Published: 'badge-check', Note: 'message' };
const RV_TONE: Record<ReviewEvent['kind'], 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral'> = { Submitted: 'info', Resubmitted: 'info', Assigned: 'neutral', 'Review started': 'neutral', 'Changes requested': 'warning', Approved: 'success', Rejected: 'error', Published: 'brand', Note: 'neutral' };
export function ReviewTrail({ q }: { q: Question }) {
  return <Panel title="Review history">{q.review.length ? <Timeline items={q.review.map((r) => ({ id: r.id, at: r.at, actor: personName(r.by), text: <><b className="font-semibold">{r.kind}</b> · v{r.v}{r.by === q.authorId ? <Badge tone="neutral" className="ms-2">Author</Badge> : r.kind !== 'Assigned' ? <Badge tone="info" className="ms-2">Reviewer</Badge> : null}</>, detail: r.note, icon: RV_ICON[r.kind], tone: RV_TONE[r.kind] }))} /> : <EmptyState compact icon="shield" title="Not submitted for review yet" body="Review events appear here once the author submits the question." />}</Panel>;
}
function UsageTab({ q }: { q: Question }) {
  const c = cur(q); const { go } = useQm(); const uses = useQuestionUses().usesOf(q.id);
  return <Panel title="Usage in exams">
    {uses.length ? <ul className="divide-y divide-line">{uses.map((u) => <li key={`${u.examId}-${u.v}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"><span><button onClick={() => go({ page: 'em', view: 'exam', id: u.examId })} className={cx('text-start font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{u.name}</button><span className="block font-mono text-[12px] text-ink-3">{u.examId}</span></span><span className="flex flex-wrap items-center gap-2 text-[13px]"><Badge tone={u.live ? 'brand' : 'neutral'}>{u.published ? `${u.status} ${fmtD(u.published)}` : u.status}</Badge><span>{u.pool ? 'pool, ' : ''}uses v{u.v}</span>{u.v !== c.v && <Badge tone="warning">v{c.v} is newer</Badge>}</span></li>)}</ul>
      : <EmptyState compact icon="clipboard" title="Not used in any exam" body="Add it to an examination in Examination Management." />}
    <p className="mt-3 text-[12px] text-ink-3">Exams pin the exact question version they were built with. Editing or restoring versions here never changes a published exam.</p></Panel>;
}

/* ---------------- 34 · version history ---------------- */
export function VersionTable({ q, standalone }: { q: Question; standalone?: boolean }) {
  const { usesOf } = useQuestionUses();
  const { go, can } = useQm();
  const [view, setView] = useState<Version | null>(null);
  const [pick, setPick] = useState<number[]>([]);
  const c = cur(q);
  const used = (v: number) => usesOf(q.id).filter((u) => u.v === v);
  return (
    <Panel title="Version history" actions={<Button size="sm" variant="outline" leftIcon="layers" disabled={pick.length !== 2} onClick={() => go({ page: 'qm', view: 'compare', id: q.id, filter: { a: String(Math.min(...pick)), b: String(Math.max(...pick)) } })}>Compare selected{pick.length ? ` (${pick.length}/2)` : ''}</Button>} pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-[14px]">
        <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="w-10 px-3 py-2.5"><span className="sr-only">Compare</span></th><th className="px-3 py-2.5 text-start font-semibold">Version</th><th className="px-3 py-2.5 text-start font-semibold">Status</th><th className="px-3 py-2.5 text-start font-semibold">Author and reviewer</th><th className="px-3 py-2.5 text-start font-semibold">Created and approved</th><th className="px-3 py-2.5 text-start font-semibold">Change summary</th><th className="px-3 py-2.5 text-end font-semibold">Actions</th></tr></thead>
        <tbody>{[...q.versions].reverse().map((v) => (
          <tr key={v.v} className="border-b border-line/70 last:border-0 align-middle">
            <td className="px-3 py-3"><Checkbox checked={pick.includes(v.v)} disabled={!pick.includes(v.v) && pick.length >= 2} onChange={(on) => setPick(on ? [...pick, v.v] : pick.filter((x) => x !== v.v))} label={<span className="sr-only">Select v{v.v} to compare</span>} /></td>
            <td className="px-3 py-3 font-mono text-[13px] font-semibold">v{v.v}{v.v === c.v && <Badge tone="brand" className="ms-2 font-sans">Latest</Badge>}</td>
            <td className="px-3 py-3"><QBadge s={v.status} />{used(v.v).length > 0 && <span className="mt-1 block text-[11px] text-brand-dark">Used in {used(v.v).length} exam{used(v.v).length > 1 ? 's' : ''}</span>}</td>
            <td className="px-3 py-3 text-[13px]">{personName(v.authorId)}<span className="block text-[12px] text-ink-3">{v.reviewerId ? `Reviewer: ${personName(v.reviewerId)}` : 'No reviewer'}</span></td>
            <td className="px-3 py-3 text-[13px] whitespace-nowrap">{fmtD(v.created)}<span className="block text-[12px] text-ink-3">{v.approved ? `Approved ${fmtD(v.approved)}` : 'Not approved'}</span></td>
            <td className="max-w-[260px] px-3 py-3 text-[13px] text-ink-2">{v.summary}</td>
            <td className="px-3 py-3 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setView(v)}>View</Button>
              {v.v !== c.v && <Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'compare', id: q.id, filter: { a: String(v.v), b: String(c.v) } })}>Compare</Button>}
              {v.v !== c.v && (can.edit && q.status !== 'Archived' ? <Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'restore', id: q.id, filter: { v: String(v.v) } })} aria-label={`Restore v${v.v} as a draft`}>Restore</Button> : <Tooltip label={q.status === 'Archived' ? 'Archived questions are read-only.' : 'Your role doesn’t include “Edit questions”.'}><span tabIndex={0}><Button size="sm" variant="ghost" disabled>Restore</Button></span></Tooltip>)}</div></td>
          </tr>))}</tbody></table></div>
      <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3"><Icon name="lock" size={12} className="me-1 inline" />Versions are never overwritten or deleted. Editing an approved or published version, or restoring an older one, always adds a new draft version.</p>
      {view && <Modal open onClose={() => setView(null)} size="lg" title={`${q.id} · version ${view.v}`} description={`${view.status} · created ${fmtD(view.created)} by ${personName(view.authorId)}`} footer={<Button variant="outline" onClick={() => setView(null)}>Close</Button>}><PreviewPanel type={q.type} content={view.content} meta={view.meta} title={`v${view.v} preview`} defaultShow /></Modal>}
      {standalone && null}
    </Panel>
  );
}
export function VersionsPage({ id }: { id?: string }) {
  const { questions, go } = useQm();
  const x = questions.find((q) => q.id === id);
  if (!x) return <EmptyState icon="book" title="Question not found" action={<Button onClick={() => go({ page: 'qm', view: 'questions' })}>All questions</Button>} />;
  return <div><PageHead title={`Version history · ${x.id}`} description={excerpt(x, 140)} back={{ label: x.id, onClick: () => go({ page: 'qm', view: 'question', id: x.id }) }} /><div className="mb-4"><UsageWarning q={x} /></div><VersionTable q={x} standalone /></div>;
}

/* ---------------- 35 · comparison ---------------- */
export function ComparePage({ id }: { id?: string }) {
  const { questions, go, route, can } = useQm();
  const x = questions.find((q) => q.id === id);
  const [a, setA] = useState(route.filter?.a ?? '1');
  const [b, setB] = useState(route.filter?.b ?? String(x ? cur(x).v : 1));
  const [only, setOnly] = useState(false);
  if (!x) return <EmptyState icon="book" title="Question not found" />;
  const va = x.versions.find((v) => String(v.v) === a) ?? x.versions[0], vb = x.versions.find((v) => String(v.v) === b) ?? cur(x);
  const rows = diffVersions(x.type, va, vb);
  const changed = rows.filter((r) => r.change !== 'Unchanged').length;
  const opts = x.versions.map((v) => ({ value: String(v.v), label: `v${v.v} · ${v.status}` }));
  return (
    <div>
      <PageHead title={`Compare versions · ${x.id}`} back={{ label: 'Version history', onClick: () => go({ page: 'qm', view: 'versions', id: x.id }) }}
        actions={can.edit && va.v !== cur(x).v && x.status !== 'Archived' ? <Button variant="outline" leftIcon="refresh" onClick={() => go({ page: 'qm', view: 'restore', id: x.id, filter: { v: String(va.v) } })}>Restore v{va.v} as draft</Button> : undefined} />
      <div className="mb-4 flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-end">
        <Field label="Earlier version" htmlFor="cmp-a" className="sm:w-56"><Select id="cmp-a" value={a} onChange={setA} options={opts} /></Field>
        <Icon name="arrow-right" size={18} className="mb-3 hidden text-ink-3 sm:block" />
        <Field label="Later version" htmlFor="cmp-b" className="sm:w-56"><Select id="cmp-b" value={b} onChange={setB} options={opts} /></Field>
        <div className="sm:ms-auto"><Checkbox checked={only} onChange={setOnly} label="Show changed fields only" /></div>
      </div>
      <p className="mb-3 text-[13px] text-ink-2" aria-live="polite">{va.v === vb.v ? 'Choose two different versions.' : `${changed} of ${rows.length} fields changed between v${va.v} and v${vb.v}.`}</p>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="hidden grid-cols-[160px_1fr_1fr] border-b border-line bg-surface-2 text-[12px] font-semibold text-ink-3 md:grid"><span className="px-4 py-2.5">Field</span><span className="border-s border-line px-4 py-2.5">v{va.v} · {va.status} · {fmtD(va.created)}</span><span className="border-s border-line px-4 py-2.5">v{vb.v} · {vb.status} · {fmtD(vb.created)}</span></div>
        {rows.filter((r) => !only || r.change !== 'Unchanged').map((r) => (
          <div key={r.field} className="grid border-b border-line last:border-0 md:grid-cols-[160px_1fr_1fr]">
            <div className="flex items-center justify-between gap-2 bg-surface-2/50 px-4 py-3 md:flex-col md:items-start"><span className="text-[13px] font-semibold">{r.field}</span><ChangeTag c={r.change} /></div>
            <Cell label={`v${va.v}`} tone={r.change === 'Removed' || r.change === 'Modified' ? 'old' : undefined}>{r.a}</Cell>
            <Cell label={`v${vb.v}`} tone={r.change === 'Added' || r.change === 'Modified' ? 'new' : undefined}>{r.b}</Cell>
          </div>))}
      </div>
    </div>
  );
}
const Cell = ({ label, tone, children }: { label: string; tone?: 'old' | 'new'; children: ReactNode }) => (
  <div className={cx('min-w-0 whitespace-pre-line border-line px-4 py-3 text-[14px] md:border-s', tone === 'old' && 'bg-error-50/50', tone === 'new' && 'bg-success-50/50')}><span className="mb-1 block text-[11px] font-semibold text-ink-3 md:hidden">{label}</span>{children || <span className="italic text-ink-3">Empty</span>}</div>
);

/* ---------------- 36 · restore as draft ---------------- */
export function RestorePage({ id }: { id?: string }) {
  const { questions, go, route, can, setQuestions, toast, logQ, meId } = useQm();
  const x = questions.find((q) => q.id === id);
  const [ok, setOk] = useState(false);
  const rows = useMemo(() => (x ? diffVersions(x.type, x.versions.find((v) => String(v.v) === route.filter?.v) ?? x.versions[0], cur(x)) : []), [x, route.filter?.v]);
  return (
    <QGate need="edit" what="restore question versions">
      {!x ? <EmptyState icon="book" title="Question not found" /> : (() => {
        const sv = x.versions.find((v) => String(v.v) === route.filter?.v) ?? x.versions[0]; const c = cur(x);
        const restore = () => {
          const nv: Version = { v: c.v + 1, status: 'Draft', authorId: meId, created: TODAY, summary: `Restored from v${sv.v}`, content: sv.content, meta: sv.meta };
          setQuestions((xs) => xs.map((q) => (q.id === x.id ? { ...q, status: 'Draft', updated: TODAY, versions: [...q.versions.map((v) => (v.v === c.v && v.status === 'Draft' ? { ...v, status: 'Superseded' as const } : v)), nv] } : q)));
          logQ({ kind: 'updated', text: `restored v${sv.v} of ${x.id} as new draft v${c.v + 1}`, ref: x.id });
          toast({ tone: 'success', title: `Draft v${c.v + 1} created from v${sv.v}`, body: `Earlier versions are unchanged. ${PROTO_Q}` }); go({ page: 'qm', view: 'question', id: x.id, filter: { tab: 'versions' } });
        };
        return (
          <div className="mx-auto max-w-4xl">
            <PageHead title={`Restore v${sv.v} as a new draft`} description={`${x.id} · ${excerpt(x, 100)}`} back={{ label: 'Version history', onClick: () => go({ page: 'qm', view: 'versions', id: x.id }) }} />
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Selected version</p><p className="mt-1 font-mono text-[18px] font-semibold">v{sv.v}</p><div className="mt-1 flex items-center gap-2 text-[13px]"><QBadge s={sv.status} />{fmtD(sv.created)} · {personName(sv.authorId)}</div><p className="mt-2 text-[13px] text-ink-2">{sv.summary}</p></div>
              <div className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Current version</p><p className="mt-1 font-mono text-[18px] font-semibold">v{c.v}</p><div className="mt-1 flex items-center gap-2 text-[13px]"><QBadge s={c.status} />{fmtD(c.created)} · {personName(c.authorId)}</div><p className="mt-2 text-[13px] text-ink-2">{c.summary}</p></div>
            </div>
            <Panel title={`Differences (${rows.filter((r) => r.change !== 'Unchanged').length})`} pad={false}>
              <ul className="divide-y divide-line">{rows.filter((r) => r.change !== 'Unchanged').map((r) => <li key={r.field} className="grid gap-2 px-5 py-3 md:grid-cols-[150px_1fr_1fr]"><span className="flex items-center gap-2 text-[13px] font-semibold">{r.field}</span><span className="whitespace-pre-line rounded-control bg-success-50/60 p-2 text-[13px]"><b className="block text-[11px] text-ink-3">v{sv.v} (will be restored)</b>{r.a || '—'}</span><span className="whitespace-pre-line rounded-control bg-surface-2 p-2 text-[13px]"><b className="block text-[11px] text-ink-3">v{c.v} (current)</b>{r.b || '—'}</span></li>)}
                {rows.every((r) => r.change === 'Unchanged') && <li className="px-5 py-4 text-[14px] text-ink-3">No differences — restoring would create an identical draft.</li>}</ul>
            </Panel>
            <div className="mt-4 space-y-3">
              <Alert tone="info" title="What restoring does">Creates <b>v{c.v + 1}</b> as a new Draft with the content of v{sv.v}. Nothing is overwritten: v1–v{c.v} stay in history{c.status === 'Draft' ? `, and the current draft v${c.v} is marked Superseded` : ''}. The new draft must be reviewed and approved before it can be used.</Alert>
              <UsageWarning q={x} compact />
              <Checkbox checked={ok} onChange={setOk} label={`I understand this creates draft v${c.v + 1} and doesn’t change any published exam.`} />
            </div>
            <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => go({ page: 'qm', view: 'versions', id: x.id })}>Cancel</Button><Button leftIcon="refresh" disabled={!ok || !can.edit} onClick={restore}>Restore as new draft</Button></div>
          </div>
        );
      })()}
    </QGate>
  );
}
export type { Difficulty, Meta, QStatus };
