/* Question banks and questions of the Academy, from the backend. */
import { useState, type ReactNode } from 'react';
import { Alert, Button, Checkbox, EmptyState, Field, IconButton, Modal, Pagination, RadioGroup, SearchField, Select, TextInput, Textarea } from '@/components/ui';
import { loadState } from '@/features/organization-members/MembersModule';
import { useDebounced } from '@/features/organization-members/api';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { useApi } from '@/services/auth/useApi';
import {
  BANK_STATUS, DIFFICULTY, HISTORY, QUESTION_STATUS, QUESTION_TYPE, choices, emptyQuestion, num, plural, questionActions, questionBody, questionErrors, questionFormOf, usesOptions, when,
  type Bank, type BankStatus, type Difficulty, type Errors, type Options, type Paginated, type Question, type QuestionAction, type QuestionForm, type QuestionStatus, type QuestionType, type QuestionVersion,
} from '@/features/academy-exams/api';
import { AcademyScreen, ConfirmAction, Facts, Figure, RowTitle, StatusBadge, Table, query, useChange, type Academy, type Confirmation, type ScreenProps } from '@/features/academy-exams/common';

const PAGE = 20;
export function QuestionScreens(p: ScreenProps) {
  const { view = 'home', id } = p.route;
  const authoring = view === 'new' || view === 'edit';
  const need = view === 'home' || view === 'bank' ? 'qb.view' : view === 'new' ? 'question.create' : view === 'edit' ? 'question.update' : view === 'review' ? 'question.review' : 'question.view';
  return (
    <AcademyScreen {...p} need={need} what={authoring ? 'write questions' : view === 'review' ? 'review questions' : need === 'qb.view' ? 'see question banks' : 'see questions'}>
      {(a) => view === 'bank' && id ? <BankPage key={id} a={a} id={id} />
        : view === 'questions' ? <><PageHead title="All questions" description="Every question of your Academy." actions={<NewQuestion a={a} />} /><QuestionList a={a} status={p.route.filter?.status as QuestionStatus} /></>
        : view === 'review' ? <><PageHead title="Question review" description="Questions waiting for a decision. A question is reviewed by someone who did not write it." /><QuestionList a={a} status="in_review" /></>
        : view === 'question' && id ? <QuestionPage key={id} a={a} id={id} />
        : view === 'edit' && id ? <EditQuestion key={id} a={a} id={id} />
        : view === 'new' ? <QuestionEditor a={a} bankId={p.route.filter?.bank} />
        : <Home a={a} />}
    </AcademyScreen>
  );
}
const NewQuestion = ({ a, bank }: { a: Academy; bank?: string }) => (a.can('question.create') ? <Button leftIcon="plus" onClick={() => a.go({ page: 'qm', view: 'new', filter: bank ? { bank } : undefined })}>Create question</Button> : null);

/* ---------------- banks ---------------- */
const useCount = (a: Academy, status: string) => useApi<Paginated<Question>>(a.can('question.view') ? `${a.path}/questions?${query({ pageSize: 1, status })}` : null).data?.pagination.total;
function Home({ a }: { a: Academy }) {
  const [f, setF] = useState({ q: '', status: '' as BankStatus | '', page: 1 });
  const [adding, setAdding] = useState(false);
  const list = useApi<Paginated<Bank>>(`${a.path}/question-banks?${query({ page: f.page, pageSize: PAGE, status: f.status, q: useDebounced(f.q.trim()) })}`);
  const [all, review, published] = [useCount(a, ''), useCount(a, 'in_review'), useCount(a, 'published')];
  const open = (status?: string) => a.go({ page: 'qm', view: 'questions', filter: status ? { status } : undefined });
  const rows = list.data?.data ?? []; const filtered = !!(f.q || f.status);
  const add = a.can('qb.manage') && <Button leftIcon="plus" onClick={() => setAdding(true)}>Create question bank</Button>;
  return (
    <>
      <PageHead title="Question bank" description="Banks group your questions. An examination takes its questions from banks that are active." actions={<>{add}<NewQuestion a={a} /></>} />
      {a.can('question.view') && <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3"><Figure label="Questions" value={all} onClick={() => open()} /><Figure label="Under review" value={review} onClick={() => open('in_review')} /><Figure label="Published" value={published} hint="Can be used in examinations" onClick={() => open('published')} /></div>}
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q, page: 1 })} placeholder="Search banks" className="md:max-w-sm md:flex-1" />
          <div className="md:ms-auto md:w-44"><label htmlFor="b-status" className="sr-only">Status</label><Select id="b-status" value={f.status} onChange={(status) => setF({ ...f, status: status as BankStatus | '', page: 1 })} options={[{ value: '', label: 'Any status' }, ...choices(BANK_STATUS)]} /></div>
        </div>
        {loadState('the question banks', list) ?? (!rows.length
          ? <EmptyState icon="book" title={filtered ? 'No bank matches' : 'No question banks yet'} body={filtered ? 'Try another name or status.' : 'Create a bank first, then add questions to it.'} action={!filtered && add} />
          : <Table busy={list.loading} head={['Bank', 'Certification', 'Questions', 'Status']}>{rows.map((b) => (
            <tr key={b.id} className="hover:bg-surface-2"><td className="px-4 py-2.5"><RowTitle title={b.name} sub={b.description} onClick={() => a.go({ page: 'qm', view: 'bank', id: b.id })} /></td><td className="px-4">{b.certification?.name ?? '—'}</td><td className="px-4 tabular">{b._count?.questions ?? 0}</td><td className="px-4"><StatusBadge s={BANK_STATUS[b.status]} /></td></tr>
          ))}</Table>)}
        {(list.data?.pagination.total ?? 0) > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={list.data!.pagination.total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
      </Panel>
      {adding && <BankDialog a={a} onClose={() => setAdding(false)} onDone={(b) => a.go({ page: 'qm', view: 'bank', id: b.id })} />}
    </>
  );
}
function BankDialog({ a, bank, onDone, onClose }: { a: Academy; bank?: Bank; onDone: (b: Bank) => void; onClose: () => void }) {
  const [f, setF] = useState({ name: bank?.name ?? '', description: bank?.description ?? '', certificationId: bank?.certificationId ?? '' });
  const { busy, error, run } = useChange();
  const options = useApi<Options>(a.can('examination.create') ? `${a.path}/examinations/options` : null);
  const save = () => run(async () => {
    const body = { name: f.name.trim(), description: f.description, ...(f.certificationId ? { certificationId: f.certificationId } : {}) };
    const saved = await a.send<Bank>(bank ? 'patch' : 'post', `${a.path}/question-banks${bank ? `/${bank.id}` : ''}`, body);
    a.toast({ tone: 'success', title: bank ? 'Question bank saved' : 'Question bank created' }); onClose(); onDone(saved);
  });
  return (
    <Modal open onClose={onClose} title={bank ? 'Edit question bank' : 'Create question bank'} icon="book" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!f.name.trim()} onClick={() => void save()}>{bank ? 'Save' : 'Create'}</Button></>}>
      <div className="space-y-4">
        <Field label="Name" htmlFor="b-name" required><TextInput id="b-name" maxLength={255} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Description" htmlFor="b-desc" optional><Textarea id="b-desc" rows={3} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {!!options.data?.certifications.length && <Field label="Certification" htmlFor="b-cert" optional><Select id="b-cert" value={f.certificationId || null} onChange={(certificationId) => setF({ ...f, certificationId })} options={options.data.certifications.map((c) => ({ value: c.id, label: c.name }))} /></Field>}
        {error && <Alert tone="error" title="Not saved">{error}</Alert>}
      </div>
    </Modal>
  );
}
type BankAction = 'activate' | 'deactivate' | 'archive';
const BANK_CONFIRM: Record<BankAction, Confirmation> = {
  activate: { title: 'Activate this bank?', body: 'Its published questions can be chosen for examinations again.', label: 'Activate', icon: 'check-circle', tone: 'success' },
  deactivate: { title: 'Deactivate this bank?', body: 'Its questions can no longer be chosen for examinations and no questions can be added. Examinations that are already published do not change.', label: 'Deactivate', icon: 'x-circle', tone: 'warning' },
  archive: { title: 'Archive this bank?', body: 'It is kept for the record and cannot be used any more. Examinations that are already published do not change.', label: 'Archive', icon: 'trash', tone: 'error', danger: true },
};
function BankPage({ a, id }: { a: Academy; id: string }) {
  const found = useApi<Bank>(`${a.path}/question-banks/${encodeURIComponent(id)}`);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<BankAction | null>(null);
  const back = { label: 'Question bank', onClick: () => a.go({ page: 'qm', view: 'home' }) };
  const b = found.data;
  if (!b) return <><PageHead title="Question bank" back={back} />{loadState('this question bank', found)}</>;
  return (
    <>
      <PageHead title={b.name} back={back} description={b.description} meta={<StatusBadge s={BANK_STATUS[b.status]} />} actions={<>
        {a.can('qb.manage') && b.status !== 'archived' && <><Button variant="outline" leftIcon="edit" onClick={() => setEditing(true)}>Edit</Button><Button variant="outline" onClick={() => setAsking(b.status === 'active' ? 'deactivate' : 'activate')}>{b.status === 'active' ? 'Deactivate' : 'Activate'}</Button><Button variant="outline" onClick={() => setAsking('archive')}>Archive</Button></>}
        {b.status === 'active' && <NewQuestion a={a} bank={b.id} />}</>} />
      {a.can('question.view') ? <QuestionList a={a} bank={b.id} /> : <EmptyState icon="lock" title="Questions are not available to your role" body="You can manage this bank, but not read its questions." />}
      {editing && <BankDialog a={a} bank={b} onClose={() => setEditing(false)} onDone={() => void found.reload()} />}
      {asking && <ConfirmAction c={BANK_CONFIRM[asking]} onClose={() => setAsking(null)} onConfirm={async () => { await a.send('post', `${a.path}/question-banks/${b.id}/${asking}`); a.toast({ tone: 'success', title: 'Question bank updated' }); await found.reload(); }} />}
    </>
  );
}

/* ---------------- questions ---------------- */
const textOf = (v: QuestionVersion | null) => v?.title || v?.content.text || v?.scenarioContent || 'Untitled question';
function QuestionList({ a, bank, status }: { a: Academy; bank?: string; status?: QuestionStatus }) {
  const [f, setF] = useState({ q: '', type: '' as QuestionType | '', difficulty: '' as Difficulty | '', status: (status ?? '') as QuestionStatus | '', page: 1 });
  const change = (next: Partial<typeof f>) => setF({ ...f, page: 1, ...next });
  const list = useApi<Paginated<Question>>(`${a.path}/questions?${query({ page: f.page, pageSize: PAGE, bankId: bank, type: f.type, difficulty: f.difficulty, status: f.status, q: useDebounced(f.q.trim()) })}`);
  const rows = list.data?.data ?? []; const filtered = !!(f.q || f.type || f.difficulty || f.status);
  return (
    <Panel pad={false}>
      <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:items-center">
        <SearchField value={f.q} onChange={(q) => change({ q })} placeholder="Search questions" className="lg:max-w-xs lg:flex-1" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:ms-auto lg:w-[560px]">
          <Select id="q-status" value={f.status} onChange={(v) => change({ status: v as QuestionStatus | '' })} options={[{ value: '', label: 'Any status' }, ...choices(QUESTION_STATUS)]} />
          <Select id="q-type" value={f.type} onChange={(v) => change({ type: v as QuestionType | '' })} options={[{ value: '', label: 'Any type' }, ...choices(QUESTION_TYPE)]} />
          <Select id="q-diff" value={f.difficulty} onChange={(v) => change({ difficulty: v as Difficulty | '' })} options={[{ value: '', label: 'Any difficulty' }, ...choices(DIFFICULTY)]} />
        </div>
      </div>
      {loadState('the questions', list) ?? (!rows.length
        ? <EmptyState icon="list" title={filtered ? 'No question matches' : 'No questions yet'} body={filtered ? 'Try other filters.' : 'Questions you create appear here.'} action={filtered ? <Button variant="outline" onClick={() => change({ q: '', type: '', difficulty: '', status: '' })}>Clear filters</Button> : <NewQuestion a={a} bank={bank} />} />
        : <Table busy={list.loading} head={['Question', 'Type', 'Domain', 'Difficulty', 'Marks', 'Status']}>{rows.map((q) => (
          <tr key={q.id} className="hover:bg-surface-2"><td className="px-4 py-2.5"><RowTitle title={textOf(q.currentVersion)} sub={`Version ${q.currentVersion?.versionNumber ?? 1}`} onClick={() => a.go({ page: 'qm', view: 'question', id: q.id })} /></td>
            <td className="whitespace-nowrap px-4">{QUESTION_TYPE[q.type]}</td><td className="px-4">{q.domainTag ?? '—'}</td><td className="px-4">{q.currentVersion?.difficulty ? DIFFICULTY[q.currentVersion.difficulty] : '—'}</td><td className="px-4 tabular">{num(q.currentVersion?.marks) || '—'}</td><td className="px-4"><StatusBadge s={QUESTION_STATUS[q.status]} /></td></tr>
        ))}</Table>)}
      {(list.data?.pagination.total ?? 0) > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={list.data!.pagination.total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
    </Panel>
  );
}

const Q_CONFIRM: Record<Exclude<QuestionAction, 'edit'>, Confirmation> = {
  'submit-review': { title: 'Submit for review?', body: 'Someone who did not write this question decides whether it can be used.', label: 'Submit for review', icon: 'inbox', tone: 'info' },
  approve: { title: 'Approve this question?', body: 'It can then be published for use in examinations.', label: 'Approve', icon: 'check-circle', tone: 'success', note: 'optional' },
  'request-revision': { title: 'Ask for changes?', body: 'The question goes back to its author with your comment.', label: 'Request changes', icon: 'edit', tone: 'warning', note: 'required', noteLabel: 'What should change?' },
  reject: { title: 'Reject this question?', body: 'It cannot be used. A new version can still be written.', label: 'Reject', icon: 'x-circle', tone: 'error', danger: true, note: 'required', noteLabel: 'Reason' },
  publish: { title: 'Publish this question?', body: 'It can then be chosen for examinations. An earlier published version is replaced; examinations that use it keep it.', label: 'Publish', icon: 'globe', tone: 'success' },
  unpublish: { title: 'Take this question out of use?', body: 'It can no longer be chosen. Examinations that already use it do not change.', label: 'Take out of use', icon: 'eye', tone: 'warning' },
  archive: { title: 'Archive this question?', body: 'It is kept for the record and can no longer be chosen. Published examinations do not change.', label: 'Archive', icon: 'trash', tone: 'error', danger: true },
};
type QReview = { id: string; kind: string; note: string | null; createdAt: string; versionNumberAtAction: number };
function QuestionPage({ a, id }: { a: Academy; id: string }) {
  const path = `${a.path}/questions/${encodeURIComponent(id)}`;
  const found = useApi<Question>(path);
  const reviews = useApi<QReview[]>(`${path}/reviews`);
  const versions = useApi<QuestionVersion[]>(`${path}/versions`);
  const [asking, setAsking] = useState<Exclude<QuestionAction, 'edit'> | null>(null);
  const back = { label: 'All questions', onClick: () => a.go({ page: 'qm', view: 'questions' }) };
  const q = found.data; const v = q?.currentVersion;
  if (!q || !v) return <><PageHead title="Question" back={back} />{loadState('this question', found) ?? <EmptyState icon="list" title="This question has no content" />}</>;
  const actions = questionActions(q.status, a.can);
  const mine = q.authorId === a.me || v.authorId === a.me;
  const deciding = actions.includes('approve');
  return (
    <>
      <PageHead title={textOf(v).slice(0, 120)} back={back} meta={<StatusBadge s={QUESTION_STATUS[q.status]} />} description={`${QUESTION_TYPE[q.type]} · version ${v.versionNumber}`} actions={actions.map((action) => action === 'edit'
        ? <Button key={action} variant="outline" leftIcon="edit" onClick={() => a.go({ page: 'qm', view: 'edit', id })}>Edit</Button>
        : <Button key={action} variant={['submit-review', 'approve', 'publish'].includes(action) ? 'primary' : 'outline'} disabled={mine && ['approve', 'reject', 'request-revision'].includes(action)} onClick={() => setAsking(action)}>{Q_CONFIRM[action].label}</Button>)} />
      {deciding && mine && <div className="mb-5"><Alert tone="info" title="Someone else must review this">You wrote this question, so you cannot decide on it.</Alert></div>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Question"><Answer q={q} v={v} />{v.explanation && <div className="mt-5"><p className="text-[12px] font-semibold text-ink-3">Explanation</p><p className="whitespace-pre-wrap text-[14px] text-ink-2">{v.explanation}</p></div>}</Panel>
        <div className="space-y-5">
          <Panel title="Details"><Facts rows={[['Marks', num(v.marks) || 'Not set'], ['Difficulty', v.difficulty ? DIFFICULTY[v.difficulty] : 'Not set'], ['Domain', q.domainTag || 'Not set'], ['Tags and objectives', v.tags.join(', ') || 'None'], ['Reference', v.referenceSource || 'None']]} /></Panel>
          <Panel title="Versions">{loadState('the versions', versions) ?? <ul className="space-y-2 text-[13px]">{versions.data!.map((x) => <li key={x.id} className="flex items-center justify-between gap-3"><span>Version {x.versionNumber}<span className="block text-[12px] text-ink-3">{[when(x.createdAt), x.revisionReason].filter(Boolean).join(' · ')}</span></span><StatusBadge s={QUESTION_STATUS[x.status as QuestionStatus] ?? { label: 'Replaced', tone: 'neutral' }} /></li>)}</ul>}</Panel>
          <Panel title="Review history">{loadState('the review history', reviews) ?? (!reviews.data!.length ? <p className="text-[13px] text-ink-3">Not reviewed yet.</p> : <ul className="space-y-3 text-[13px]">{reviews.data!.map((r) => <li key={r.id}><span className="font-medium text-ink">{HISTORY[r.kind] ?? r.kind}</span> <span className="text-ink-3">· version {r.versionNumberAtAction} · {when(r.createdAt)}</span>{r.note && <p className="text-ink-2">{r.note}</p>}</li>)}</ul>)}</Panel>
        </div>
      </div>
      {asking && <ConfirmAction c={Q_CONFIRM[asking]} onClose={() => setAsking(null)} onConfirm={async (note) => {
        await a.send('post', `${path}/${asking}`, note ? { note } : {}); a.toast({ tone: 'success', title: 'Question updated' });
        await Promise.all([found.reload(), reviews.reload(), versions.reload()]);
      }} />}
    </>
  );
}
export function Answer({ q, v }: { q: Pick<Question, 'type'>; v: Pick<QuestionVersion, 'content' | 'scenarioContent'> }) {
  const c = v.content;
  const keys = [...new Set((c.options ?? []).flatMap((o) => o.matchKey ?? []))];
  const items: ReactNode = q.type === 'matching'
    ? <ul className="space-y-1.5">{keys.map((k) => <li key={k}>{(c.options ?? []).filter((o) => o.matchKey === k).map((o) => o.label).join('  →  ')}</li>)}</ul>
    : q.type === 'ordering' ? <ol className="list-decimal space-y-1.5 ps-5">{[...(c.options ?? [])].sort((x, y) => (x.order ?? 0) - (y.order ?? 0)).map((o, i) => <li key={i}>{o.label}</li>)}</ol>
    : q.type === 'true_false' ? <p>Correct answer: <strong>{c.correctAnswer ? 'True' : 'False'}</strong></p>
    : q.type === 'fill_blank' ? <p>Accepted answers: <strong>{(c.acceptedAnswers ?? []).join(', ')}</strong></p>
    : q.type === 'short_answer' ? <p className="whitespace-pre-wrap">Marking guide: {c.rubric || 'none'}</p>
    : q.type === 'case_study' ? <ol className="list-decimal space-y-1.5 ps-5">{(c.subQuestions ?? []).map((s, i) => <li key={i}>{s.text}{s.options?.length ? <span className="text-ink-3"> ({s.options.map((o) => `${o.label}${o.isCorrect ? ' ✓' : ''}`).join(', ')})</span> : null}</li>)}</ol>
    : <ul className="space-y-1.5">{(c.options ?? []).map((o, i) => <li key={i} className="flex items-start gap-2"><span aria-hidden="true">{o.isCorrect ? '✓' : '○'}</span><span className={o.isCorrect ? 'font-semibold text-ink' : ''}>{o.label}{o.isCorrect && <span className="sr-only"> (correct)</span>}</span></li>)}</ul>;
  return <div className="space-y-4 text-[14px] text-ink-2">{v.scenarioContent && <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-4">{v.scenarioContent}</p>}{c.text && <p className="whitespace-pre-wrap text-[15px] font-medium text-ink">{c.text}</p>}{items}</div>;
}

/* ---------------- editor ---------------- */
function EditQuestion({ a, id }: { a: Academy; id: string }) {
  const found = useApi<Question>(`${a.path}/questions/${encodeURIComponent(id)}`);
  return found.data ? <QuestionEditor a={a} question={found.data} /> : <>{loadState('this question', found)}</>;
}
function QuestionEditor({ a, question, bankId }: { a: Academy; question?: Question; bankId?: string }) {
  const [f, setF] = useState<QuestionForm>(() => (question ? questionFormOf(question) : emptyQuestion()));
  const [bank, setBank] = useState(bankId ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const { busy, error, run } = useChange();
  const banks = useApi<Paginated<Bank>>(question || !a.can('qb.view') ? null : `${a.path}/question-banks?status=active&pageSize=100`);
  const inPlace = question?.status === 'draft' && question.currentVersion?.authorId === a.me;
  const leave = () => a.go(question ? { page: 'qm', view: 'question', id: question.id } : { page: 'qm', view: 'questions' });
  const save = async () => {
    const found = questionErrors(f);
    if (!question && !bank) found.bank = 'Choose a question bank.';
    setErrors(found);
    if (Object.keys(found).length) return;
    await run(async () => {
      if (question) { await a.send('patch', `${a.path}/questions/${question.id}`, { ...questionBody(f), ...(f.reason.trim() ? { revisionReason: f.reason.trim() } : {}) }); a.toast({ tone: 'success', title: inPlace ? 'Question saved' : 'New version saved as a draft' }); leave(); return; }
      const made = await a.send<{ question: { id: string }; duplicates: { exactMatches: unknown[]; nearMatches: unknown[] } | null }>('post', `${a.path}/questions`, { bankId: bank, type: f.type, ...questionBody(f) });
      const similar = (made.duplicates?.exactMatches.length ?? 0) + (made.duplicates?.nearMatches.length ?? 0);
      a.toast(similar ? { tone: 'warning', title: 'Question created', body: `${plural(similar, 'similar question')} in this bank. Check that it isn’t a duplicate.` } : { tone: 'success', title: 'Question created as a draft' });
      a.go(a.can('question.view') ? { page: 'qm', view: 'question', id: made.question.id } : { page: 'qm', view: 'home' });
    });
  };
  return (
    <>
      <PageHead title={question ? 'Edit question' : 'Create question'} back={{ label: question ? 'Question' : 'All questions', onClick: leave }} description="A question is saved as a draft. It can be used in an examination after someone else has approved it and it is published." />
      <div className="space-y-5">
        {question && !inPlace && <Alert tone="info" title="This makes a new version">The present version stays as it is. The question can’t be chosen for new examinations until the new version is approved and published.</Alert>}
        {!question && <Panel title="Where it belongs">{loadState('the question banks', a.can('qb.view') ? banks : { data: true, error: null, reload: banks.reload }) ?? (banks.data && !banks.data.data.length
          ? <EmptyState compact icon="book" title="No active question bank" body="A question needs a bank. Create one first." action={<Button variant="outline" onClick={() => a.go({ page: 'qm', view: 'home' })}>Question bank</Button>} />
          : <div className="grid gap-4 md:grid-cols-2">
            <Field label="Question bank" htmlFor="q-bank" required error={errors.bank}><Select id="q-bank" value={bank || null} onChange={setBank} invalid={!!errors.bank} options={(banks.data?.data ?? []).map((b) => ({ value: b.id, label: b.name }))} /></Field>
            <Field label="Question type" htmlFor="q-kind" required><Select id="q-kind" value={f.type} onChange={(type) => { setF({ ...emptyQuestion(), text: f.text, scenario: f.scenario, marks: f.marks, difficulty: f.difficulty, domainTag: f.domainTag, tags: f.tags, explanation: f.explanation, reference: f.reference, type: type as QuestionType, options: type === 'scenario' ? [] : emptyQuestion().options }); setErrors({}); }} options={choices(QUESTION_TYPE)} /></Field>
          </div>)}</Panel>}
        <QuestionFields f={f} set={setF} errors={errors} />
        {question && !inPlace && <Panel title="Why it changes"><Field label="Reason" htmlFor="q-reason" optional hint="Shown in the version list."><TextInput id="q-reason" maxLength={1000} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field></Panel>}
        {Object.keys(errors).length > 0 && <Alert tone="error" title="Some fields need attention">{Object.values(errors).join(' ')}</Alert>}
        {error && <Alert tone="error" title="Not saved">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={leave}>Cancel</Button><Button loading={busy} onClick={() => void save()}>{question && !inPlace ? 'Save new version' : 'Save draft'}</Button></div>
      </div>
    </>
  );
}
export function QuestionFields({ f, set, errors }: { f: QuestionForm; set: (f: QuestionForm) => void; errors: Errors }) {
  const t = f.type; const single = t === 'single_choice' || t === 'scenario';
  const option = (i: number, next: Partial<QuestionForm['options'][number]>) => set({ ...f, options: f.options.map((o, j) => (j === i ? { ...o, ...next } : single && next.correct ? { ...o, correct: false } : o)) });
  const move = (i: number, by: number) => { const options = [...f.options]; [options[i], options[i + by]] = [options[i + by], options[i]]; set({ ...f, options }); };
  return (
    <>
      <Panel title={QUESTION_TYPE[t]}><div className="space-y-4">
        {(t === 'scenario' || t === 'case_study') && <Field label="Situation" htmlFor="q-scenario" required error={errors.scenario}><Textarea id="q-scenario" rows={5} maxLength={16000} invalid={!!errors.scenario} value={f.scenario} onChange={(e) => set({ ...f, scenario: e.target.value })} /></Field>}
        {t !== 'case_study' && <Field label="Question" htmlFor="q-text" required error={errors.text}><Textarea id="q-text" rows={3} maxLength={8000} invalid={!!errors.text} value={f.text} onChange={(e) => set({ ...f, text: e.target.value })} /></Field>}
        {usesOptions(t) && <Field label={t === 'ordering' ? 'Items, in the correct order' : 'Options'} error={errors.options} required={t !== 'scenario'} hint={t === 'scenario' ? 'Leave out the options for an answer in the candidate’s own words, marked by a person.' : t === 'ordering' ? undefined : 'Tick what is correct.'}>
          <div className="space-y-2">{f.options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              {t === 'ordering' ? <span className="w-6 text-[13px] text-ink-3 tabular">{i + 1}.</span> : <Checkbox checked={o.correct} onChange={(correct) => option(i, { correct })} label={<span className="sr-only">Option {i + 1} is correct</span>} />}
              <TextInput aria-label={`Option ${i + 1}`} maxLength={2000} value={o.label} onChange={(e) => option(i, { label: e.target.value })} />
              {t === 'ordering' && <><IconButton icon="arrow-up" label={`Move item ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)} /><IconButton icon="arrow-down" label={`Move item ${i + 1} down`} disabled={i === f.options.length - 1} onClick={() => move(i, 1)} /></>}
              <IconButton icon="trash" label={`Remove option ${i + 1}`} onClick={() => set({ ...f, options: f.options.filter((_, j) => j !== i) })} />
            </div>))}
            <Button size="sm" variant="outline" leftIcon="plus" onClick={() => set({ ...f, options: [...f.options, { label: '', correct: false }] })}>Add option</Button></div></Field>}
        {t === 'matching' && <Field label="Pairs that belong together" required error={errors.options}>
          <div className="space-y-2">{f.pairs.map((p, i) => { const pair = (next: Partial<typeof p>) => set({ ...f, pairs: f.pairs.map((x, j) => (j === i ? { ...x, ...next } : x)) }); return (
            <div key={i} className="flex items-center gap-2"><TextInput aria-label={`Pair ${i + 1}, left`} value={p.left} onChange={(e) => pair({ left: e.target.value })} /><span aria-hidden="true">→</span><TextInput aria-label={`Pair ${i + 1}, right`} value={p.right} onChange={(e) => pair({ right: e.target.value })} /><IconButton icon="trash" label={`Remove pair ${i + 1}`} onClick={() => set({ ...f, pairs: f.pairs.filter((_, j) => j !== i) })} /></div>); })}
            <Button size="sm" variant="outline" leftIcon="plus" onClick={() => set({ ...f, pairs: [...f.pairs, { left: '', right: '' }] })}>Add pair</Button></div></Field>}
        {t === 'true_false' && <Field label="Correct answer" required><RadioGroup name="q-tf" inline value={String(f.correctAnswer)} onChange={(v) => set({ ...f, correctAnswer: v === 'true' })} options={[{ value: 'true', label: 'True' }, { value: 'false', label: 'False' }]} /></Field>}
        {t === 'fill_blank' && <Field label="Accepted answers" htmlFor="q-answers" required error={errors.answers} hint="One per line."><Textarea id="q-answers" rows={3} invalid={!!errors.answers} value={f.answers} onChange={(e) => set({ ...f, answers: e.target.value })} /></Field>}
        {t === 'short_answer' && <Field label="Marking guide" htmlFor="q-rubric" optional hint="For the person who marks the answer. Candidates don’t see it."><Textarea id="q-rubric" rows={3} maxLength={4000} value={f.rubric} onChange={(e) => set({ ...f, rubric: e.target.value })} /></Field>}
        {t === 'case_study' && <Field label="Parts" required error={errors.parts} hint="Each part is answered in the candidate’s own words and marked by a person.">
          <div className="space-y-2">{f.parts.map((p, i) => <div key={i} className="flex items-center gap-2"><span className="w-6 text-[13px] text-ink-3 tabular">{i + 1}.</span><TextInput aria-label={`Part ${i + 1}`} value={p} onChange={(e) => set({ ...f, parts: f.parts.map((x, j) => (j === i ? e.target.value : x)) })} /><IconButton icon="trash" label={`Remove part ${i + 1}`} onClick={() => set({ ...f, parts: f.parts.filter((_, j) => j !== i) })} /></div>)}
            <Button size="sm" variant="outline" leftIcon="plus" onClick={() => set({ ...f, parts: [...f.parts, ''] })}>Add part</Button></div></Field>}
        <Field label="Explanation" htmlFor="q-explain" optional><Textarea id="q-explain" rows={2} maxLength={4000} value={f.explanation} onChange={(e) => set({ ...f, explanation: e.target.value })} /></Field>
      </div></Panel>
      <Panel title="Scoring and category"><div className="grid gap-4 md:grid-cols-2">
        <Field label="Marks" htmlFor="q-marks" required error={errors.marks}><TextInput id="q-marks" type="number" min={0} step="0.5" invalid={!!errors.marks} value={f.marks} onChange={(e) => set({ ...f, marks: e.target.value })} /></Field>
        <Field label="Difficulty" htmlFor="q-level" optional><Select id="q-level" value={f.difficulty || null} onChange={(d) => set({ ...f, difficulty: d as Difficulty })} options={choices(DIFFICULTY)} /></Field>
        <Field label="Domain" htmlFor="q-domain" optional hint="Used to choose questions and to weight the score. Write it the same way every time."><TextInput id="q-domain" maxLength={255} value={f.domainTag} onChange={(e) => set({ ...f, domainTag: e.target.value })} /></Field>
        <Field label="Objectives and tags" htmlFor="q-tags" optional hint="Separate them with commas."><TextInput id="q-tags" value={f.tags} onChange={(e) => set({ ...f, tags: e.target.value })} /></Field>
        <Field label="Reference" htmlFor="q-ref" optional><TextInput id="q-ref" maxLength={500} value={f.reference} onChange={(e) => set({ ...f, reference: e.target.value })} /></Field>
      </div></Panel>
    </>
  );
}
