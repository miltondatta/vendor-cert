/* The sections of a version and the questions in them: chosen one by one, or drawn from banks at publication. */
import { useState } from 'react';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, IconButton, Modal, MultiSelect, Pagination, SearchField, Select, TextInput, Textarea } from '@/components/ui';
import { loadState } from '@/features/organization-members/MembersModule';
import { useDebounced } from '@/features/organization-members/api';
import { Panel } from '@/features/vendor/organization/kit';
import { useApi } from '@/services/auth/useApi';
import { DIFFICULTY, QUESTION_TYPE, choices, num, plural, type Allocations, type Available, type Difficulty, type Paginated, type Pool, type QuestionType, type Section, type Sources, type Version } from '@/features/academy-exams/api';
import { ConfirmAction, Table, query, useChange, type Academy } from '@/features/academy-exams/common';

const PAGE = 20;
type Dialog = { kind: 'section'; section?: Section } | { kind: 'choose' | 'draw' | 'remove-section'; section: Section } | { kind: 'draw'; section: Section; pool: Pool };
type Props = { a: Academy; path: string; version: Version; editable: boolean; onChanged: () => void };
export function QuestionsTab({ a, path, version, editable, onChanged }: Props) {
  const sections = useApi<Section[]>(`${path}/sections`);
  const chosen = useApi<Allocations>(`${path}/questions`);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const { busy, error, run } = useChange();
  const waiting = loadState('the sections', sections) ?? loadState('the questions', chosen);
  if (waiting || !sections.data || !chosen.data) return <>{waiting}</>;
  const list = [...sections.data].sort((x, y) => x.sequence - y.sequence);
  const { manual, pools } = chosen.data;
  const done = async () => { await Promise.all([sections.reload(), chosen.reload()]); onChanged(); };
  const remove = (id: string) => void run(async () => { await a.send('delete', `${path}/questions/${id}`); await done(); });
  const drawn = version.status === 'published' || version.status === 'superseded';
  const count = manual.length + (drawn ? 0 : pools.reduce((n, p) => n + p.drawCount, 0));
  const marks = manual.reduce((n, q) => n + Number(q.marks), 0) + (drawn ? 0 : pools.reduce((n, p) => n + p.drawCount * Number(p.marksPerQuestion), 0));
  return (
    <div className="space-y-5">
      <Panel><div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-ink-2"><strong className="text-ink">{count} of {version.totalQuestions}</strong> questions · <strong className="text-ink">{Math.round(marks * 100) / 100} of {num(version.totalMarks)}</strong> marks</p>
        {editable && <Button leftIcon="plus" onClick={() => setDialog({ kind: 'section' })}>Add section</Button>}
      </div></Panel>
      {error && <Alert tone="error" title="Not done">{error}</Alert>}
      {!list.length && <EmptyState icon="layers" title="No sections yet" body="Questions belong to a section. An examination needs at least one." action={editable && <Button onClick={() => setDialog({ kind: 'section' })}>Add section</Button>} />}
      {list.map((s) => {
        const own = manual.filter((q) => q.sectionId === s.id); const rules = pools.filter((p) => p.sectionId === s.id);
        const filled = own.length + (drawn ? 0 : rules.reduce((n, p) => n + p.drawCount, 0));
        return (
          <Panel key={s.id} pad={false} title={<span className="flex flex-wrap items-center gap-2">{s.name}<Badge tone={filled === s.questionCount ? 'success' : 'warning'}>{filled} of {s.questionCount} questions</Badge></span>} actions={editable && <>
            <Button size="sm" variant="outline" leftIcon="plus" disabled={filled >= s.questionCount} onClick={() => setDialog({ kind: 'choose', section: s })}>Choose questions</Button>
            <Button size="sm" variant="outline" leftIcon="refresh" disabled={filled >= s.questionCount} onClick={() => setDialog({ kind: 'draw', section: s })}>Draw from banks</Button>
            <IconButton icon="edit" label={`Edit ${s.name}`} onClick={() => setDialog({ kind: 'section', section: s })} /><IconButton icon="trash" label={`Remove ${s.name}`} onClick={() => setDialog({ kind: 'remove-section', section: s })} /></>}>
            <p className="border-b border-line px-5 py-2.5 text-[13px] text-ink-3">{[`${num(s.marks)} marks`, s.domainTag && `domain ${s.domainTag}`, s.durationMinutes && `${s.durationMinutes} minutes`, s.passingThreshold && `pass mark ${num(s.passingThreshold)} marks`, s.questionTypeRestrictions.length > 0 && `only ${s.questionTypeRestrictions.map((t) => QUESTION_TYPE[t].toLowerCase()).join(', ')}`].filter(Boolean).join(' · ')}</p>
            {!own.length && !rules.length ? <p className="px-5 py-6 text-center text-[13px] text-ink-3">No questions yet.</p> : <Table busy={busy} head={['Question', 'Type', 'Domain', 'Difficulty', 'Marks', '']}>
              {own.map((q) => <tr key={q.id}><td className="max-w-[420px] px-4 py-2.5"><span className="line-clamp-2 text-ink">{q.text}</span><span className="text-[12px] text-ink-3">Version {q.versionNumber}{q.selectionMethod === 'rule_based' && ' · drawn at publication'}</span></td><td className="whitespace-nowrap px-4">{QUESTION_TYPE[q.type]}</td><td className="px-4">{q.domainTag ?? '—'}</td><td className="px-4">{q.difficulty ? DIFFICULTY[q.difficulty] : '—'}</td><td className="px-4 tabular">{num(q.marks)}</td><td className="px-2 text-end">{editable && <IconButton icon="trash" label="Remove this question" disabled={busy} onClick={() => remove(q.id)} />}</td></tr>)}
              {rules.map((p) => <tr key={p.id} className="bg-surface-2"><td className="px-4 py-2.5"><span className="font-medium text-ink">{drawn ? 'Drew' : 'Draws'} {plural(p.drawCount, 'question')}{p.label && ` · ${p.label}`}</span><span className={`block text-[12px] ${!drawn && p.eligibleCount < p.drawCount ? 'font-medium text-error' : 'text-ink-3'}`}>{drawn ? 'The questions are listed above.' : `${plural(p.eligibleCount, 'question')} to draw from`}</span></td><td className="px-4">{p.types.length ? p.types.map((t) => QUESTION_TYPE[t]).join(', ') : 'Any'}</td><td className="px-4">{p.domainTags.join(', ') || 'Any'}</td><td className="px-4">{p.difficulties.length ? p.difficulties.map((d) => DIFFICULTY[d]).join(', ') : 'Any'}</td><td className="whitespace-nowrap px-4 tabular">{num(p.marksPerQuestion)} each</td><td className="whitespace-nowrap px-2 text-end">{editable && <><IconButton icon="edit" label="Change this rule" onClick={() => setDialog({ kind: 'draw', section: s, pool: p })} /><IconButton icon="trash" label="Remove this rule" disabled={busy} onClick={() => remove(p.id)} /></>}</td></tr>)}
            </Table>}
          </Panel>
        );
      })}
      {dialog?.kind === 'section' && <SectionDialog a={a} path={path} section={dialog.section} version={version} others={list.filter((s) => s.id !== dialog.section?.id)} onDone={done} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'choose' && <ChooseDialog a={a} path={path} section={dialog.section} room={dialog.section.questionCount - roomTaken(chosen.data, dialog.section.id)} onDone={done} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'draw' && <DrawDialog a={a} path={path} section={dialog.section} pool={'pool' in dialog ? dialog.pool : undefined} room={dialog.section.questionCount - roomTaken(chosen.data, dialog.section.id)} onDone={done} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'remove-section' && <ConfirmAction c={{ title: `Remove “${dialog.section.name}”?`, body: 'The section goes from this draft, with its choice of questions. The questions stay in their banks.', label: 'Remove section', icon: 'trash', tone: 'error', danger: true }} onClose={() => setDialog(null)} onConfirm={async () => {
        await a.send('delete', `${path}/sections/${dialog.section.id}`); await done();
      }} />}
    </div>
  );
}
const roomTaken = (c: Allocations, sectionId: string) => c.manual.filter((q) => q.sectionId === sectionId).length + c.pools.filter((p) => p.sectionId === sectionId).reduce((n, p) => n + p.drawCount, 0);

function SectionDialog({ a, path, section, version, others, onDone, onClose }: { a: Academy; path: string; section?: Section; version: Version; others: Section[]; onDone: () => Promise<void>; onClose: () => void }) {
  const left = (total: number, of: (s: Section) => number) => Math.max(0, Math.round((total - others.reduce((n, s) => n + of(s), 0)) * 100) / 100);
  const [f, setF] = useState({
    name: section?.name ?? '', description: section?.description ?? '', domainTag: section?.domainTag ?? '', questionCount: section ? num(section.questionCount) : String(left(version.totalQuestions, (s) => s.questionCount) || ''),
    marks: section ? num(section.marks) : String(left(Number(version.totalMarks), (s) => Number(s.marks)) || ''), durationMinutes: num(section?.durationMinutes), passingThreshold: num(section?.passingThreshold), types: section?.questionTypeRestrictions ?? [],
  });
  const { busy, error, run } = useChange();
  const text = (k: 'name' | 'domainTag' | 'questionCount' | 'marks' | 'durationMinutes' | 'passingThreshold', number = true) => <TextInput id={`c-${k}`} {...(number ? { type: 'number', min: 0 } : { maxLength: 255 })} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  const save = () => run(async () => {
    const body = { name: f.name.trim(), description: f.description, domainTag: f.domainTag.trim(), questionCount: Number(f.questionCount), marks: Number(f.marks), durationMinutes: f.durationMinutes ? Number(f.durationMinutes) : null, passingThreshold: f.passingThreshold ? Number(f.passingThreshold) : null, questionTypeRestrictions: f.types };
    if (section) await a.send('patch', `${path}/sections/${section.id}`, body);
    else await a.send('post', `${path}/sections`, { ...body, sequence: others.reduce((n, s) => Math.max(n, s.sequence + 1), 0) });
    onClose(); await onDone();
  });
  return (
    <Modal open size="lg" onClose={onClose} title={section ? 'Edit section' : 'Add section'} icon="layers" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!f.name.trim() || !(Number(f.questionCount) > 0) || !(Number(f.marks) > 0)} onClick={() => void save()}>Save section</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name" htmlFor="c-name" required>{text('name', false)}</Field><Field label="Domain" htmlFor="c-domainTag" optional hint="For its questions that have none.">{text('domainTag', false)}</Field>
        <Field label="Questions" htmlFor="c-questionCount" required>{text('questionCount')}</Field><Field label="Marks" htmlFor="c-marks" required hint="The sum of its questions.">{text('marks')}</Field>
        <Field label="Minutes" htmlFor="c-durationMinutes" optional hint="A guide; the clock runs for the whole examination.">{text('durationMinutes')}</Field><Field label="Pass mark, in marks" htmlFor="c-passingThreshold" optional hint="Shown in the result. It does not fail the candidate on its own.">{text('passingThreshold')}</Field>
        <Field label="Only these question types" htmlFor="c-types" optional className="md:col-span-2"><MultiSelect id="c-types" value={f.types} onChange={(types) => setF({ ...f, types: types as QuestionType[] })} options={choices(QUESTION_TYPE)} placeholder="Any type" /></Field>
        <Field label="Description" htmlFor="c-desc" optional className="md:col-span-2"><Textarea id="c-desc" rows={2} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {error && <div className="md:col-span-2"><Alert tone="error" title="Not saved">{error}</Alert></div>}
      </div>
    </Modal>
  );
}

const bankName = (b: Sources['banks'][number]) => `${b.name}${b.shared ? ' (shared by the platform)' : ''}`;
function ChooseDialog({ a, path, section, room, onDone, onClose }: { a: Academy; path: string; section: Section; room: number; onDone: () => Promise<void>; onClose: () => void }) {
  const only = section.questionTypeRestrictions;
  const [f, setF] = useState({ q: '', bankId: '', domainTag: section.domainTag ?? '', type: (only.length === 1 ? only[0] : '') as QuestionType | '', difficulty: '' as Difficulty | '', page: 1 });
  const [picked, setPicked] = useState<string[]>([]);
  const [marks, setMarks] = useState('');
  const { busy, error, run } = useChange();
  const sources = useApi<Sources>(`${path}/questions/sources`);
  const list = useApi<Paginated<Available>>(`${path}/questions/available?${query({ page: f.page, pageSize: PAGE, bankId: f.bankId, domainTag: f.domainTag, type: f.type, difficulty: f.difficulty, q: useDebounced(f.q.trim()) })}`);
  const change = (next: Partial<typeof f>) => setF({ ...f, page: 1, ...next });
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const add = () => run(async () => { await a.send('post', `${path}/questions/bulk`, { sectionId: section.id, questionIds: picked, ...(marks ? { marks: Number(marks) } : {}) }); a.toast({ tone: 'success', title: `${plural(picked.length, 'question')} added` }); onClose(); await onDone(); });
  const total = list.data?.pagination.total ?? 0;
  return (
    <Modal open size="lg" onClose={onClose} title={`Choose questions for ${section.name}`} description="Only published questions can be chosen." footer={<><span className="me-auto text-[13px] text-ink-3">{picked.length} chosen, room for {room}</span><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!picked.length || picked.length > room} onClick={() => void add()}>Add</Button></>}>
      <div className="space-y-4">
        <SearchField value={f.q} onChange={(q) => change({ q })} placeholder="Search questions" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Select id="k-bank" value={f.bankId} onChange={(bankId) => change({ bankId })} options={[{ value: '', label: 'All banks' }, ...(sources.data?.banks ?? []).map((b) => ({ value: b.id, label: bankName(b), hint: plural(b.publishedQuestions, 'question') }))]} />
          <Select id="k-domain" value={f.domainTag} onChange={(domainTag) => change({ domainTag })} options={[{ value: '', label: 'All domains' }, ...[...new Set([...(sources.data?.domains ?? []), ...(f.domainTag ? [f.domainTag] : [])])].map((d) => ({ value: d, label: d }))]} />
          <Select id="k-type" value={f.type} onChange={(t) => change({ type: t as QuestionType | '' })} options={[{ value: '', label: 'All types' }, ...choices(QUESTION_TYPE).filter((t) => !only.length || only.includes(t.value))]} />
          <Select id="k-level" value={f.difficulty} onChange={(d) => change({ difficulty: d as Difficulty | '' })} options={[{ value: '', label: 'All difficulties' }, ...choices(DIFFICULTY)]} />
        </div>
        {loadState('the questions', list) ?? (!total ? <EmptyState compact icon="list" title="No question fits" body="Try other filters, or publish questions in the question bank first." /> : (
          <ul aria-busy={list.loading} className="max-h-[340px] divide-y divide-line overflow-y-auto rounded-control border border-line">{list.data!.data.map((q) => <li key={q.id} className="px-3 py-2.5"><Checkbox checked={picked.includes(q.id)} disabled={only.length > 0 && !only.includes(q.type)} onChange={() => toggle(q.id)} label={<span className="line-clamp-2">{q.text}</span>} description={[QUESTION_TYPE[q.type], q.difficulty && DIFFICULTY[q.difficulty], q.domainTag, q.marks != null && `${num(q.marks)} marks`, q.shared ? `${q.bank.name}, shared` : q.bank.name].filter(Boolean).join(' · ')} /></li>)}</ul>))}
        {total > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
        <div className="max-w-xs"><Field label="Marks for each" htmlFor="k-marks" optional hint="Empty keeps the marks of each question."><TextInput id="k-marks" type="number" min={0} step="0.5" value={marks} onChange={(e) => setMarks(e.target.value)} /></Field></div>
        {error && <Alert tone="error" title="Not added">{error}</Alert>}
      </div>
    </Modal>
  );
}
function DrawDialog({ a, path, section, pool, room, onDone, onClose }: { a: Academy; path: string; section: Section; pool?: Pool; room: number; onDone: () => Promise<void>; onClose: () => void }) {
  const sources = useApi<Sources>(`${path}/questions/sources`);
  const space = room + (pool?.drawCount ?? 0);
  const [f, setF] = useState({ label: pool?.label ?? '', bankIds: pool?.bankIds ?? [], domainTags: pool?.domainTags ?? (section.domainTag ? [section.domainTag] : []), difficulties: pool?.difficulties ?? [], types: pool?.types ?? [], drawCount: String(pool?.drawCount ?? space), marks: num(pool?.marksPerQuestion) || (section.questionCount ? num(Math.round((Number(section.marks) / section.questionCount) * 100) / 100) : '') });
  const { busy, error, run } = useChange();
  const save = () => run(async () => {
    const shared = { label: f.label.trim(), domainTags: f.domainTags, drawCount: Number(f.drawCount), marksPerQuestion: Number(f.marks) };
    if (pool) await a.send('patch', `${path}/questions/${pool.id}`, shared);
    else await a.send('post', `${path}/questions`, { selectionMethod: 'rule_based', sectionId: section.id, bankIds: f.bankIds, difficulties: f.difficulties, types: f.types, ...shared });
    onClose(); await onDone();
  });
  return (
    <Modal open size="lg" onClose={onClose} title={pool ? 'Change how questions are drawn' : `Draw questions for ${section.name}`} description="The questions are drawn at random once, when the examination is published. Every candidate gets the same ones." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!f.bankIds.length || !(Number(f.drawCount) > 0) || Number(f.drawCount) > space || !(Number(f.marks) > 0)} onClick={() => void save()}>Save</Button></>}>
      {loadState('the question banks', sources) ?? <div className="grid gap-4 md:grid-cols-2">
        <Field label="Question banks" htmlFor="r-banks" required className="md:col-span-2" hint={pool ? 'To change the banks, types or difficulty, remove this rule and add a new one.' : undefined}>{pool ? <p className="text-[14px] text-ink">{f.bankIds.map((id) => sources.data!.banks.find((b) => b.id === id)?.name ?? 'A bank that is not available').join(', ')}</p> : <MultiSelect id="r-banks" value={f.bankIds} onChange={(bankIds) => setF({ ...f, bankIds })} options={sources.data!.banks.map((b) => ({ value: b.id, label: bankName(b), hint: plural(b.publishedQuestions, 'question') }))} placeholder="Choose banks" />}</Field>
        <Field label="Number of questions" htmlFor="r-count" required error={Number(f.drawCount) > space ? `This section has room for ${space}.` : undefined}><TextInput id="r-count" type="number" min={1} value={f.drawCount} onChange={(e) => setF({ ...f, drawCount: e.target.value })} /></Field>
        <Field label="Marks for each" htmlFor="r-marks" required><TextInput id="r-marks" type="number" min={0} step="0.5" value={f.marks} onChange={(e) => setF({ ...f, marks: e.target.value })} /></Field>
        <Field label="Domains" htmlFor="r-domains" optional className="md:col-span-2" hint="With weighted scoring, choose exactly one."><MultiSelect id="r-domains" value={f.domainTags} onChange={(domainTags) => setF({ ...f, domainTags })} options={[...new Set([...sources.data!.domains, ...f.domainTags])].map((d) => ({ value: d, label: d }))} placeholder="Any domain" /></Field>
        {!pool && <><Field label="Types" htmlFor="r-types" optional><MultiSelect id="r-types" value={f.types} onChange={(types) => setF({ ...f, types: types as QuestionType[] })} options={choices(QUESTION_TYPE)} placeholder="Any type" /></Field>
          <Field label="Difficulty" htmlFor="r-levels" optional><MultiSelect id="r-levels" value={f.difficulties} onChange={(d) => setF({ ...f, difficulties: d as Difficulty[] })} options={choices(DIFFICULTY)} placeholder="Any difficulty" /></Field></>}
        <Field label="Label" htmlFor="r-label" optional className="md:col-span-2"><TextInput id="r-label" maxLength={100} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
        {error && <div className="md:col-span-2"><Alert tone="error" title="Not saved">{error}</Alert></div>}
      </div>}
    </Modal>
  );
}
