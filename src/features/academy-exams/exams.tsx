/* The Academy's examinations, from the backend: dashboard, list, creation, and one examination with its settings, questions, review and history. */
import { useState, type ReactNode } from 'react';
import { Alert, Button, EmptyState, Field, Menu, Pagination, SearchField, Select, Tabs, TextInput, Textarea } from '@/components/ui';
import { loadState } from '@/features/organization-members/MembersModule';
import { useDebounced } from '@/features/organization-members/api';
import { OfficialTemplates } from '@/features/vendor/examinations/officialTemplates';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { ApiError } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import {
  EXAM_TYPE, HISTORY, STAGE, VERSION_STATUS, choices, dateErrors, emptySettings, examActions, fromLocal, isEditable, num, passMark, plural, settingsBody, settingsErrors, settingsOf, toLocal, when,
  type Certification, type Errors, type Exam, type ExamAction, type ExamRow, type ExamType, type HistoryEntry, type Options, type Paginated, type Readiness, type SettingsForm, type Stage, type Summary, type Validation, type Version, type VersionDetail,
} from '@/features/academy-exams/api';
import { AcademyScreen, ConfirmAction, Facts, Figure, RowTitle, StatusBadge, Table, query, useChange, type Academy, type Confirmation, type ScreenProps } from '@/features/academy-exams/common';
import { SettingsFields } from '@/features/academy-exams/settings';
import { QuestionsTab } from '@/features/academy-exams/selection';
import { AllocationPanel, CheckPanel, FormatPanel, choicesBody, emptyAllocation, useCheck, usesDomains, type Allocation } from '@/features/academy-exams/allocation';
import { Updates, templateNotices, type Notice } from '@/features/academy-exams/changes';
import { MyTemplates, OwnPicker, TitleDialog } from '@/features/academy-exams/mine';
import { IndependenceNotice } from '@/features/examination/independence';
import { PlanPanel, StartFrom, TemplateOfVersion, TemplatePicker, settingsFromPlan, type TemplatePlan } from '@/features/academy-exams/templates';

const PAGE = 20;
const TABS = ['overview', 'settings', 'questions', 'review', 'history'] as const;
type Tab = (typeof TABS)[number];
/** Who offers what is said below every examination screen. */
export const ExamScreens = (p: ScreenProps) => <><Screens {...p} /><IndependenceNotice className="mt-8 border-t border-line pt-4" /></>;
function Screens(p: ScreenProps) {
  const { view = 'home', id } = p.route;
  if (view === 'official') return <OfficialTemplates id={id} />;
  return (
    <AcademyScreen {...p} need={view === 'new' ? 'examination.create' : 'examination.view'} what={view === 'new' ? 'create examinations' : 'see examinations'}>
      {(a) => view === 'list' ? <ExamList a={a} stage={p.route.filter?.stage as Stage} />
        : view === 'new' ? <NewExam key={JSON.stringify(p.route.filter ?? {})} a={a} from={p.route.filter ?? {}} />
        : view === 'review' ? <ReviewQueue a={a} />
        : view === 'templates' ? <MyTemplates key={JSON.stringify([id, p.route.filter?.adapt])} a={a} id={id} filter={p.route.filter} />
        : view === 'updates' ? <Updates a={a} id={id} />
        : view === 'exam' && id ? <ExamPage key={id} a={a} id={id} tab={(TABS as readonly string[]).includes(p.route.filter?.tab ?? '') ? (p.route.filter!.tab as Tab) : 'overview'} />
        : <Home a={a} />}
    </AcademyScreen>
  );
}
const open = (a: Academy, id: string, tab?: Tab) => a.go({ page: 'em', view: 'exam', id, filter: tab ? { tab } : undefined });
const NewButton = ({ a }: { a: Academy }) => (a.can('examination.create') ? <Button leftIcon="plus" onClick={() => a.go({ page: 'em', view: 'new' })}>Create examination</Button> : null);
const certOf = (c: Certification) => [c.authority?.name, c.name].filter(Boolean).join(' · ');

/* ---------------- dashboard and lists ---------------- */
function Home({ a }: { a: Academy }) {
  const summary = useApi<Summary>(`${a.path}/examinations/summary`);
  const recent = useApi<Paginated<ExamRow>>(`${a.path}/examinations?pageSize=5`);
  const news = useApi<Paginated<Notice>>('/me/notifications?pageSize=50');
  const since = Date.now() - 30 * 86_400_000;
  const fresh = templateNotices(news.data?.data ?? [], a.id).filter((n) => Date.parse(n.createdAt) > since);
  const s = summary.data;
  return (
    <>
      <PageHead title="Exam dashboard" description="The examinations of your Academy and where each one stands." actions={<NewButton a={a} />} />
      {loadState('the figures', summary) ?? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{(['draft', 'under_review', 'changes_requested', 'approved', 'published', 'suspended', 'rejected', 'archived'] as Stage[]).map((k) => <Figure key={k} label={STAGE[k].label} value={s!.stages[k]} onClick={() => a.go({ page: 'em', view: 'list', filter: { stage: k } })} />)}</div>}
      {!!s?.awaitingReview && a.can('exam.grade') && <div className="mt-5"><Alert tone="info" title={`${plural(s.awaitingReview, 'examination')} waiting for review`} action={<Button size="sm" variant="outline" onClick={() => a.go({ page: 'em', view: 'review' })}>Open review queue</Button>} /></div>}
      {fresh.length > 0 && <div className="mt-5"><Alert tone="info" title={`${plural(fresh.length, 'update')} to official templates you use, in the last 30 days`} action={<Button size="sm" variant="outline" onClick={() => a.go({ page: 'em', view: 'updates' })}>See updates</Button>} /></div>}
      <Panel className="mt-5" title="Newest examinations" pad={false} actions={<Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => a.go({ page: 'em', view: 'list' })}>All examinations</Button>}>
        {loadState('the examinations', recent) ?? (recent.data!.data.length ? <ExamTable a={a} rows={recent.data!.data} /> : <EmptyState icon="clipboard" title="No examinations yet" body="Create the first one. It starts as a draft that only your Academy sees." action={<NewButton a={a} />} />)}
      </Panel>
    </>
  );
}
const ExamTable = ({ a, rows, busy, tab }: { a: Academy; rows: ExamRow[]; busy?: boolean; tab?: Tab }) => (
  <Table busy={busy} head={['Examination', 'Type', 'Questions', 'Duration', 'Status', 'Changed']}>{rows.map((e) => {
    const v = e.currentVersion; const inWork = e.publishedVersion && v && v.id !== e.publishedVersion.id && e.stage !== 'archived';
    return (
      <tr key={e.id} className="hover:bg-surface-2">
        <td className="px-4 py-2.5"><RowTitle title={e.name} sub={[certOf(e.certification), e.code].filter(Boolean).join(' · ')} onClick={() => open(a, e.id, tab)} /></td>
        <td className="whitespace-nowrap px-4">{EXAM_TYPE[e.examinationType]}</td><td className="px-4 tabular">{v?.totalQuestions ?? '—'}</td><td className="whitespace-nowrap px-4 tabular">{v ? `${v.totalDurationMinutes} min` : '—'}</td>
        <td className="px-4"><StatusBadge s={STAGE[e.stage]} />{inWork && <span className="mt-0.5 block whitespace-nowrap text-[12px] text-ink-3">Version {v.versionNumber}: {VERSION_STATUS[v.status].label.toLowerCase()}</span>}</td>
        <td className="whitespace-nowrap px-4 text-ink-3">{when(e.updatedAt)}</td>
      </tr>);
  })}</Table>
);
function ExamList({ a, stage }: { a: Academy; stage?: Stage }) {
  const [f, setF] = useState({ q: '', stage: (stage && stage in STAGE ? stage : '') as Stage | '', type: '' as ExamType | '', page: 1 });
  const change = (next: Partial<typeof f>) => setF({ ...f, page: 1, ...next });
  const list = useApi<Paginated<ExamRow>>(`${a.path}/examinations?${query({ page: f.page, pageSize: PAGE, stage: f.stage, examinationType: f.type, q: useDebounced(f.q.trim()) })}`);
  const rows = list.data?.data ?? []; const filtered = !!(f.q || f.stage || f.type); const total = list.data?.pagination.total ?? 0;
  return (
    <>
      <PageHead title="All examinations" description="Only the examinations of your Academy are listed." actions={<NewButton a={a} />} />
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => change({ q })} placeholder="Search name, code or certification" className="md:max-w-sm md:flex-1" />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:ms-auto md:w-[420px]">
            <Select id="e-stage" value={f.stage} onChange={(v) => change({ stage: v as Stage | '' })} options={[{ value: '', label: 'Any status' }, ...choices(STAGE)]} />
            <Select id="e-type" value={f.type} onChange={(v) => change({ type: v as ExamType | '' })} options={[{ value: '', label: 'Any type' }, ...choices(EXAM_TYPE)]} />
          </div>
        </div>
        {loadState('the examinations', list) ?? (rows.length ? <ExamTable a={a} rows={rows} busy={list.loading} />
          : <EmptyState icon={filtered ? 'filter' : 'clipboard'} title={filtered ? 'No examination matches' : 'No examinations yet'} body={filtered ? 'Try another name, status or type.' : 'Create the first one.'} action={filtered ? <Button variant="outline" onClick={() => change({ q: '', stage: '', type: '' })}>Clear search and filters</Button> : <NewButton a={a} />} />)}
        {total > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
      </Panel>
    </>
  );
}
function ReviewQueue({ a }: { a: Academy }) {
  const [page, setPage] = useState(1);
  const list = useApi<Paginated<ExamRow>>(`${a.path}/examinations?${query({ page, pageSize: PAGE, stage: 'under_review' })}`);
  const total = list.data?.pagination.total ?? 0;
  return (
    <>
      <PageHead title="Exam review queue" description="Examinations waiting for a decision. The people who worked on an examination cannot review it." />
      <Panel pad={false}>{loadState('the review queue', list) ?? (total ? <ExamTable a={a} rows={list.data!.data} busy={list.loading} tab="review" /> : <EmptyState icon="inbox" title="Nothing to review" body="Examinations appear here when they are submitted." />)}
        {total > PAGE && <Pagination page={page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={setPage} />}</Panel>
    </>
  );
}

/* ---------------- creation ---------------- */
type Details = { name: string; code: string; description: string; examinationType: ExamType; language: string };
const DetailFields = ({ d, set, errors }: { d: Details; set: (d: Details) => void; errors: Errors }) => (
  <div className="grid gap-4 md:grid-cols-2">
    <Field label="Title" htmlFor="x-name" required error={errors.name}><TextInput id="x-name" maxLength={255} invalid={!!errors.name} value={d.name} onChange={(e) => set({ ...d, name: e.target.value })} /></Field>
    <Field label="Code" htmlFor="x-code" optional><TextInput id="x-code" maxLength={64} value={d.code} onChange={(e) => set({ ...d, code: e.target.value })} /></Field>
    <Field label="Type" htmlFor="x-type" required><Select id="x-type" value={d.examinationType} onChange={(t) => set({ ...d, examinationType: t as ExamType })} options={choices(EXAM_TYPE)} /></Field>
    <Field label="Language" htmlFor="x-lang" required hint="A short code, such as en or fr." error={errors.language}><TextInput id="x-lang" maxLength={16} invalid={!!errors.language} value={d.language} onChange={(e) => set({ ...d, language: e.target.value })} /></Field>
    <Field label="Description" htmlFor="x-desc" optional className="md:col-span-2"><Textarea id="x-desc" rows={3} maxLength={2000} value={d.description} onChange={(e) => set({ ...d, description: e.target.value })} /></Field>
  </div>
);
const detailErrors = (d: Details): Errors => ({ ...(d.name.trim() ? {} : { name: 'Enter a title.' }), ...(d.language.trim() ? {} : { language: 'Enter a language.' }) });
const detailBody = (d: Details) => ({ name: d.name.trim(), code: d.code.trim(), description: d.description, examinationType: d.examinationType, language: d.language.trim() });
const Problems = ({ errors, failed }: { errors: Errors; failed: string }) => (
  <>{Object.keys(errors).length > 0 && <Alert tone="error" title="Some fields need attention">{Object.values(errors).join(' ')}</Alert>}{failed && <Alert tone="error" title="Not saved">{failed}</Alert>}</>
);
/** Which step is open stands in the address, so that Back and a shared link work. */
function NewExam({ a, from }: { a: Academy; from: Record<string, string> }) {
  if (from.template && from.version) return <FromTemplate a={a} template={from.template} version={from.version} own={!!from.own} />;
  if (from.from === 'mine') return <OwnPicker a={a} />;
  if (from.template || from.from === 'template') return <TemplatePicker a={a} id={from.template} />;
  return <OwnSettings a={a} />;
}
function FromTemplate({ a, template, version, own }: { a: Academy; template: string; version: string; own: boolean }) {
  const plan = useApi<TemplatePlan>(`${a.path}/examinations/from-template/${encodeURIComponent(template)}/versions/${encodeURIComponent(version)}`);
  const back = own ? { label: 'Choose another template', onClick: () => a.go({ page: 'em', view: 'new', filter: { from: 'mine' } }) } : { label: 'Choose another version', onClick: () => a.go({ page: 'em', view: 'new', filter: { template } }) };
  if (plan.data) return <TemplateForm a={a} plan={plan.data} back={back} />;
  const refused = plan.error instanceof ApiError && [404, 409].includes(plan.error.status);
  return <><PageHead title="Create examination" back={back} />{refused ? <EmptyState icon="layers" title="This version can’t be used" body={plan.error!.message} action={<Button variant="outline" onClick={() => a.go({ page: 'em', view: 'new', filter: { from: own ? 'mine' : 'template' } })}>Choose a template</Button>} /> : loadState('this template version', plan)}</>;
}
/** The form for another kind of examination. What belongs to the full length is emptied, never guessed. */
export function formFor(plan: TemplatePlan, x: Allocation, kept: SettingsForm): SettingsForm {
  const f = { ...kept, ...settingsFromPlan(plan) };
  for (const k of ['maxAttempts', 'randomizeQuestionOrder', 'randomizeOptionOrder', 'availabilityStart', 'availabilityEnd', 'enrollmentDeadline', 'instructions'] as const) Object.assign(f, { [k]: kept[k] });
  if (x.format !== 'full') Object.assign(f, { totalQuestions: '', totalMarks: '', totalDurationMinutes: '', ...(f.passingThresholdType === 'marks' ? { passingThreshold: '', passingThresholdType: 'percentage' } : {}) });
  // Weights would name domains that this examination may leave out. They stay in the form and can be switched on again.
  if (usesDomains(x)) f.evaluationMethod = 'simple_pass_fail';
  return f;
}
function TemplateForm({ a, plan, back }: { a: Academy; plan: TemplatePlan; back: { label: string; onClick: () => void } }) {
  const t = plan.template;
  const domains = t.domains.map((d) => d.name.trim());
  const [d, setD] = useState<Details>({ name: '', code: '', description: '', examinationType: 'mock', language: 'en' });
  const [f, setF] = useState(() => settingsFromPlan(plan));
  const [x, setX] = useState(emptyAllocation);
  const [errors, setErrors] = useState<Errors>({});
  const { busy, error, run } = useChange();
  const allocated = usesDomains(x);
  const chosen = { templateId: t.id, templateVersionId: t.version.id, ...choicesBody(x, f) };
  const { check, busy: checking, error: unchecked } = useCheck(a, chosen);
  // With domains, the totals follow from them.
  const shown: SettingsForm = allocated && check ? { ...f, totalQuestions: check.errors.length && !check.domains.some((r) => r.questions) ? '' : num(check.settings.totalQuestions), totalMarks: x.each.trim() ? num(check.settings.totalMarks) : f.totalMarks } : f;
  const change = (next: Allocation) => {
    if (next.format !== x.format || usesDomains(next) !== allocated) setF(formFor(plan, next, f));
    setX(next);
  };
  const save = async () => {
    const found = { ...detailErrors(d), ...settingsErrors(shown) };
    setErrors(found);
    if (Object.keys(found).length) return;
    await run(async () => {
      const made = await a.send<{ id: string }>('post', `${a.path}/examinations/from-template`, { ...detailBody(d), ...chosen });
      a.toast({ tone: 'success', title: 'Examination created as a draft', body: `It is based on version ${t.version.versionNumber} of the template. ${chosen.drawFromBankIds ? 'Its questions are drawn when it is published.' : 'Now add its questions.'}` }); open(a, made.id, 'questions');
    });
  };
  const blocked = checking || !check?.valid || (allocated && x.draw && !x.banks.length);
  return (
    <>
      <PageHead title="Create examination" back={back} description="The template has filled in the settings. Check them, change what your Academy does differently, and save a draft." />
      <div className="space-y-5">
        <FormatPanel x={x} set={change} domains={domains} own={!!t.kind} />
        <PlanPanel plan={plan} f={shown} />
        {allocated && <AllocationPanel x={x} set={change} domains={domains} check={check} busy={checking} error={unchecked} />}
        <Panel title="About the examination"><DetailFields d={d} set={setD} errors={errors} /></Panel>
        {allocated && !!plan.settings.domainWeights && f.evaluationMethod === 'simple_pass_fail' && <Alert tone="info" title="Weighted scoring is off">The weights of the template hold for all its domains together. You can turn weighted scoring on below if every domain you use has a weight and they add up to 100%.</Alert>}
        <SettingsFields f={shown} set={setF} errors={errors} fixed={allocated ? ['totalQuestions', ...(x.each.trim() ? ['totalMarks'] : [])] : undefined} />
        <Problems errors={errors} failed={error} />
        {!allocated && unchecked && <Alert tone="error" title="Couldn’t check the settings">{unchecked}</Alert>}
        <CheckPanel check={check} busy={checking} />
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => a.go({ page: 'em', view: 'list' })}>Cancel</Button><Button loading={busy} disabled={blocked} onClick={() => void save()}>Create draft</Button></div>
      </div>
    </>
  );
}
function OwnSettings({ a }: { a: Academy }) {
  const options = useApi<Options>(`${a.path}/examinations/options`);
  const [d, setD] = useState<Details>({ name: '', code: '', description: '', examinationType: 'mock', language: 'en' });
  const [authority, setAuthority] = useState('');
  const [certification, setCertification] = useState('');
  const [f, setF] = useState(emptySettings);
  const [errors, setErrors] = useState<Errors>({});
  const { busy, error, run } = useChange();
  const back = { label: 'All examinations', onClick: () => a.go({ page: 'em', view: 'list' }) };
  const head = <PageHead title="Create examination" back={back} description="It is saved as a draft. You add the questions next, and then submit it for review." />;
  if (!options.data) return <>{head}{loadState('the certifications', options)}</>;
  const all = options.data.certifications;
  const authorities = [...new Map(all.flatMap((c) => (c.authority ? [[c.authority.id, c.authority.name] as const] : []))).entries()];
  const shown = all.filter((c) => !authority || c.authority?.id === authority);
  const chosen = all.find((c) => c.id === certification);
  const save = async () => {
    const found = { ...detailErrors(d), ...(certification ? {} : { certification: 'Choose a certification.' }), ...settingsErrors(f) };
    setErrors(found);
    if (Object.keys(found).length) return;
    await run(async () => {
      const made = await a.send<{ id: string }>('post', `${a.path}/examinations`, { ...detailBody(d), certificationId: certification, blueprint: settingsBody(f) });
      a.toast({ tone: 'success', title: 'Examination created as a draft', body: 'Now add its sections and questions.' }); open(a, made.id, 'questions');
    });
  };
  return (
    <>
      {head}
      <div className="space-y-5">
        <StartFrom value="own" onTemplate={() => a.go({ page: 'em', view: 'new', filter: { from: 'template' } })} onMine={() => a.go({ page: 'em', view: 'new', filter: { from: 'mine' } })} onOwn={() => undefined} />
        <Panel title="Certification">
          {all.length ? <div className="grid gap-4 md:grid-cols-2">
            <Field label="Authority" htmlFor="x-auth" optional hint="Narrows the list of certifications."><Select id="x-auth" value={authority} onChange={(v) => { setAuthority(v); if (v && chosen?.authority?.id !== v) setCertification(''); }} options={[{ value: '', label: 'All authorities' }, ...authorities.map(([value, label]) => ({ value, label }))]} /></Field>
            <Field label="Certification" htmlFor="x-cert" required error={errors.certification} hint="This can’t be changed later."><Select id="x-cert" value={certification || null} onChange={setCertification} invalid={!!errors.certification} options={shown.map((c) => ({ value: c.id, label: c.name, hint: c.authority?.name }))} /></Field>
          </div> : <EmptyState compact icon="badge-check" title="No certification available" body="The platform has no active certification, and your Academy has none of its own." />}
        </Panel>
        <Panel title="About the examination"><DetailFields d={d} set={setD} errors={errors} /></Panel>
        <SettingsFields f={f} set={setF} errors={errors} methods={options.data.evaluationMethods} />
        <Problems errors={errors} failed={error} />
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={back.onClick}>Cancel</Button><Button loading={busy} onClick={() => void save()}>Create draft</Button></div>
      </div>
    </>
  );
}

/* ---------------- one examination ---------------- */
const CONFIRM: Record<Exclude<ExamAction, 'dates'>, Confirmation & { done: string }> = {
  'submit-review': { title: 'Submit for review?', body: 'While it is under review nobody can change it. Someone who did not work on it decides.', label: 'Submit for review', icon: 'inbox', tone: 'info', done: 'Submitted for review' },
  'withdraw-review': { title: 'Take it back from review?', body: 'It becomes a draft again and can be changed.', label: 'Take back', icon: 'refresh', tone: 'warning', done: 'Taken back from review' },
  approve: { title: 'Approve this examination?', body: 'It can then be published exactly as it is now.', label: 'Approve', icon: 'check-circle', tone: 'success', note: 'optional', done: 'Examination approved' },
  'request-revision': { title: 'Ask for changes?', body: 'The examination goes back to its authors with your comment.', label: 'Request changes', icon: 'edit', tone: 'warning', note: 'required', noteLabel: 'What should change?', done: 'Changes requested' },
  reject: { title: 'Reject this version?', body: 'It cannot be published. A new version can be started from it.', label: 'Reject', icon: 'x-circle', tone: 'error', danger: true, note: 'required', noteLabel: 'Reason', done: 'Version rejected' },
  publish: { title: 'Publish this examination?', body: <ul className="list-disc space-y-1 ps-5"><li>Candidates can enrol and take it, within its dates.</li><li>Questions, marks, scoring, duration and sections are locked for good.</li><li>Only the end date and the enrolment deadline can change afterwards.</li><li>A version that is published now is replaced.</li></ul>, label: 'Publish', icon: 'globe', tone: 'success', done: 'Examination published' },
  deactivate: { title: 'Suspend this examination?', body: 'Candidates can no longer open it until you resume it. Nothing is deleted.', label: 'Suspend', icon: 'lock', tone: 'warning', done: 'Examination suspended' },
  activate: { title: 'Resume this examination?', body: 'Candidates can open it again, within its dates.', label: 'Resume', icon: 'refresh', tone: 'success', done: 'Examination resumed' },
  'new-version': { title: 'Start a new version?', body: 'The settings, sections and questions are copied into a draft. A version that is published stays available until you publish the new one.', label: 'Start new version', icon: 'copy', tone: 'info', note: 'optional', noteLabel: 'Reason', done: 'New version started' },
  unpublish: { title: 'Withdraw the published version?', body: 'It cannot be published again; you would need a new version and a new review. To stop the examination only for a while, suspend it.', label: 'Withdraw', icon: 'x-circle', tone: 'error', danger: true, done: 'Publication withdrawn' },
  archive: { title: 'Archive this examination?', body: 'It is kept for the record, candidates can no longer open it, and it cannot be brought back.', label: 'Archive', icon: 'trash', tone: 'error', danger: true, done: 'Examination archived' },
};
const MAIN: ExamAction[] = ['submit-review', 'withdraw-review', 'approve', 'request-revision', 'reject', 'publish', 'dates', 'new-version', 'deactivate', 'activate'];
const ACTION_LABEL = (action: ExamAction) => (action === 'dates' ? 'Change dates' : CONFIRM[action].label);

function ExamPage({ a, id, tab }: { a: Academy; id: string; tab: Tab }) {
  const path = `${a.path}/examinations/${encodeURIComponent(id)}`;
  const found = useApi<Exam>(path);
  const e = found.data; const version = e?.currentVersion;
  const readiness = useApi<Readiness>(version && ['draft', 'changes_requested', 'in_review'].includes(version.status) ? `${path}/review-readiness` : null);
  const [asking, setAsking] = useState<ExamAction | 'template' | null>(null);
  const [changed, setChanged] = useState(0);
  const back = { label: 'All examinations', onClick: () => a.go({ page: 'em', view: 'list' }) };
  if (!e) {
    const missing = found.error instanceof ApiError && found.error.status === 404;
    return <><PageHead title="Examination" back={back} />{missing ? <EmptyState icon="clipboard" title="Examination not found" body="It doesn’t exist in your Academy. Marketplace and finance pages still link to sample examinations, which are not kept here." /> : loadState('this examination', found)}</>;
  }
  const actions = examActions(e, a.can);
  const refresh = async () => { await Promise.all([found.reload(), readiness.reload()]); setChanged((n) => n + 1); };
  const deciding = actions.includes('approve');
  const mayNotDecide = deciding && !readiness.data?.actorMayReview;
  const confirm = async (action: Exclude<ExamAction, 'dates'>, note: string) => {
    if (action === 'new-version') {
      const made = await a.send<{ versionNumber: number; unavailableQuestions?: number }>('post', `${path}/blueprints/${version!.id}/clone`, note ? { revisionReason: note } : {});
      a.toast(made.unavailableQuestions ? { tone: 'warning', title: `Version ${made.versionNumber} started`, body: `${plural(made.unavailableQuestions, 'question')} no longer published and left out.` } : { tone: 'success', title: `Version ${made.versionNumber} started` });
    } else {
      const reviewing = action === 'approve' || action === 'reject' || action === 'request-revision';
      await a.send('post', `${path}/${action}`, reviewing ? { ...(note ? { note } : {}), expectedUpdatedAt: version!.updatedAt } : undefined);
      a.toast({ tone: 'success', title: CONFIRM[action].done });
    }
    await refresh();
  };
  const blocked = (action: ExamAction) => (action === 'submit-review' ? null : mayNotDecide && ['approve', 'reject', 'request-revision'].includes(action) ? readiness.data?.blockedReason ?? 'You worked on this version, so someone else must review it.' : null);
  const other = e.publishedVersion && version && version.id !== e.publishedVersion.id ? e.publishedVersion : null;
  const go = (t: string) => open(a, id, t as Tab);
  return (
    <>
      <PageHead title={e.name} back={back} meta={<StatusBadge s={STAGE[e.stage]} />} description={[certOf(e.certification), e.code, version && `version ${version.versionNumber}`].filter(Boolean).join(' · ')} actions={<>
        {MAIN.filter((x) => actions.includes(x)).map((x) => <Button key={x} variant={['submit-review', 'approve', 'publish', 'activate'].includes(x) ? 'primary' : 'outline'} disabled={!!blocked(x)} onClick={() => setAsking(x)}>{ACTION_LABEL(x)}</Button>)}
        {(actions.some((x) => !MAIN.includes(x)) || (version && a.can('exam.manage'))) && <Menu trigger={({ toggle, open: on }) => <Button variant="outline" rightIcon="chevron-down" aria-haspopup="menu" aria-expanded={on} onClick={toggle}>More</Button>} items={[...(version && a.can('exam.manage') ? [{ label: 'Save as template', onSelect: () => setAsking('template') }] : []), ...actions.filter((x) => !MAIN.includes(x)).map((x) => ({ label: ACTION_LABEL(x), danger: true, onSelect: () => setAsking(x) }))]} />}</>} />
      <div className="mb-5 space-y-3">
        {found.error && <Alert tone="warning" title="Couldn’t refresh" action={<Button size="sm" variant="outline" onClick={() => void found.reload()}>Try again</Button>}>{found.error.message}</Alert>}
        {readiness.data && <ReviewNotice r={readiness.data} deciding={deciding} />}
        {version?.status === 'approved' && !a.can('examination.publish') && <Alert tone="info" title="Approved, not published">Someone with permission to publish examinations, such as an Examination Manager, can publish it now.</Alert>}
        {other && version && e.status !== 'archived' && <Alert tone="info" title={`Version ${other.versionNumber} is ${e.status === 'active' ? 'published' : 'suspended'}, version ${version.versionNumber} is in work`}>Below you see version {version.versionNumber}. Candidates get version {other.versionNumber} until the new one is published.</Alert>}
        {e.stage === 'suspended' && <Alert tone="warning" title="Suspended">Candidates can’t open this examination.</Alert>}
      </div>
      <Tabs value={tab} onChange={go} tabs={[{ value: 'overview', label: 'Overview' }, { value: 'settings', label: 'Settings' }, { value: 'questions', label: 'Sections and questions' }, { value: 'review', label: 'Review' }, { value: 'history', label: 'History' }]} />
      <div className="mt-5" key={`${tab}-${changed}`}>
        {tab === 'overview' && <div className="space-y-5"><Overview e={e} />{version && <TemplateOfVersion path={`${path}/blueprints/${version.id}`} onCompare={(t) => a.go({ page: 'em', view: 'updates', id: t })} />}</div>}
        {tab === 'settings' && (version ? <SettingsTab a={a} e={e} version={version} path={path} onSaved={refresh} /> : <NoVersion />)}
        {tab === 'questions' && (version ? <QuestionsTab a={a} path={`${path}/blueprints/${version.id}`} version={version} editable={isEditable(e, a.can)} onChanged={() => void found.reload()} /> : <NoVersion />)}
        {tab === 'review' && (version ? <ReviewTab path={path} version={version} /> : <NoVersion />)}
        {tab === 'history' && <HistoryTab path={path} />}
      </div>
      {asking === 'template' && version && <TitleDialog heading="Save as template" label="Save template" initial={e.name} onClose={() => setAsking(null)} onSave={async (title) => {
        const made = await a.send<{ id: string; notIncluded: string[] }>('post', `${path}/blueprints/${version.id}/save-as-template`, { title });
        a.toast({ tone: 'success', title: 'Template saved as a draft', body: 'Check it and publish it to use it for new examinations.' }); a.go({ page: 'em', view: 'templates', id: made.id });
      }}><p>A new template of your Academy gets the settings, sections and domains of version {version.versionNumber}. The examination stays as it is.</p><p className="text-[13px] text-ink-3">Not included: questions and question banks, dates, instructions, attempts, and anything about candidates or results.</p></TitleDialog>}
      {asking && asking !== 'dates' && asking !== 'template' && <ConfirmAction c={{ ...CONFIRM[asking], blocked: blocked(asking) }} onClose={() => setAsking(null)} onConfirm={(note) => confirm(asking, note)} />}
      {asking === 'dates' && e.publishedVersion && <DatesDialog a={a} path={path} v={e.publishedVersion} onClose={() => setAsking(null)} onDone={refresh} />}
    </>
  );
}
const NoVersion = () => <EmptyState icon="clipboard" title="This examination has no settings yet" body="Create it again with its settings, or ask an administrator." />;
export function ReviewNotice({ r, deciding }: { r: Readiness; deciding: boolean }) {
  if (r.blockedReason) return <Alert tone="warning" title="This examination can’t be approved yet">{r.blockedReason}</Alert>;
  if (deciding && r.actorPreparedThis) return <Alert tone="info" title="Someone else must review this">You worked on this version, so you can’t decide on it. {plural(r.independentReviewers, 'other person', 'other people')} can.</Alert>;
  if (!r.publishers) return <Alert tone="warning" title="Nobody can publish yet">No active member has permission to publish examinations.</Alert>;
  return null;
}
const datesOf = (v: Pick<Version, 'availabilityStart' | 'availabilityEnd' | 'enrollmentDeadline'>): [string, ReactNode][] => [['Starts', when(v.availabilityStart)], ['Ends', when(v.availabilityEnd)], ['Enrolment deadline', when(v.enrollmentDeadline)]];
function Overview({ e }: { e: Exam }) {
  const v = e.currentVersion;
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Panel title="Examination"><Facts rows={[['Certification', e.certification.name], ['Authority', e.certification.authority?.name ?? 'Not recorded'], ['Type', EXAM_TYPE[e.examinationType]], ['Language', e.language], ['Created by', e.author?.name ?? 'Unknown'], ['Reviewed by', e.reviewer?.name ?? 'Not reviewed']]} />{e.description && <p className="mt-4 whitespace-pre-wrap text-[14px] text-ink-2">{e.description}</p>}</Panel>
      {v && <Panel title={`Version ${v.versionNumber}`} actions={<StatusBadge s={VERSION_STATUS[v.status]} />}><Facts rows={[['Questions', v.totalQuestions], ['Total marks', num(v.totalMarks)], ['Duration', `${v.totalDurationMinutes} minutes`], ['Pass mark', passMark(v)], ['Attempts', v.maxAttempts ?? 'No limit'], ...datesOf(v)]} />{v.instructions && <><p className="mt-4 text-[12px] text-ink-3">Instructions</p><p className="whitespace-pre-wrap text-[14px] text-ink-2">{v.instructions}</p></>}</Panel>}
    </div>
  );
}
function SettingsTab({ a, e, version, path, onSaved }: { a: Academy; e: Exam; version: Version; path: string; onSaved: () => Promise<void> }) {
  const detail = useApi<VersionDetail>(`${path}/blueprints/${version.id}`);
  if (!detail.data) return <>{loadState('the settings', detail)}</>;
  const editable = isEditable(e, a.can);
  return (
    <div className="space-y-5">
      {!editable && a.can('exam.manage') && <Alert tone="info" title="These settings are locked">{e.status === 'archived' ? 'The examination is archived.' : version.status === 'published' ? 'It is published: only the end date and the enrolment deadline can change. For anything else, start a new version.' : version.status === 'in_review' || version.status === 'approved' ? 'What is reviewed must be what is published, so nothing changes from here on.' : 'Start a new version to change them.'}</Alert>}
      <EditDetails a={a} e={e} path={path} locked={!editable || !!e.publishedVersion} published={!!e.publishedVersion && editable} onSaved={onSaved} />
      <EditSettings a={a} detail={detail.data} path={path} locked={!editable} onSaved={onSaved} />
    </div>
  );
}
function EditDetails({ a, e, path, locked, published, onSaved }: { a: Academy; e: Exam; path: string; locked: boolean; published: boolean; onSaved: () => Promise<void> }) {
  const [d, setD] = useState<Details>({ name: e.name, code: e.code ?? '', description: e.description ?? '', examinationType: e.examinationType, language: e.language });
  const [errors, setErrors] = useState<Errors>({});
  const { busy, error, run } = useChange();
  const save = async () => {
    const found = detailErrors(d); setErrors(found);
    if (!Object.keys(found).length) await run(async () => { await a.send('patch', path, { ...detailBody(d), expectedUpdatedAt: e.updatedAt }); a.toast({ tone: 'success', title: 'Examination saved' }); await onSaved(); });
  };
  return (
    <Panel title="About the examination"><fieldset disabled={locked} className="space-y-4">
      {published && <Alert tone="info" title="Locked while a version is published">The title and description belong to the published examination as well.</Alert>}
      <DetailFields d={d} set={setD} errors={errors} /><Problems errors={errors} failed={error} />
      {!locked && <div className="flex justify-end"><Button loading={busy} onClick={() => void save()}>Save</Button></div>}
    </fieldset></Panel>
  );
}
function EditSettings({ a, detail, path, locked, onSaved }: { a: Academy; detail: VersionDetail; path: string; locked: boolean; onSaved: () => Promise<void> }) {
  const options = useApi<Options>(a.can('examination.create') ? `${a.path}/examinations/options` : null);
  const [f, setF] = useState(() => settingsOf(detail, detail.evaluationRule));
  const [errors, setErrors] = useState<Errors>({});
  const { busy, error, run } = useChange();
  const save = async () => {
    const found = settingsErrors(f); setErrors(found);
    if (!Object.keys(found).length) await run(async () => { await a.send('patch', `${path}/blueprints/${detail.id}`, { ...settingsBody(f), expectedUpdatedAt: detail.updatedAt }); a.toast({ tone: 'success', title: 'Settings saved' }); await onSaved(); });
  };
  return (
    <fieldset disabled={locked} className="space-y-5">
      <SettingsFields f={f} set={setF} errors={errors} methods={options.data?.evaluationMethods} locked={locked} />
      <Problems errors={errors} failed={error} />
      {!locked && <div className="flex justify-end"><Button loading={busy} onClick={() => void save()}>Save settings</Button></div>}
    </fieldset>
  );
}
function DatesDialog({ a, path, v, onDone, onClose }: { a: Academy; path: string; v: NonNullable<Exam['publishedVersion']>; onDone: () => Promise<void>; onClose: () => void }) {
  const before = { availabilityEnd: toLocal(v.availabilityEnd), enrollmentDeadline: toLocal(v.enrollmentDeadline) };
  const [f, setF] = useState(before);
  const errors = dateErrors({ ...f, availabilityStart: toLocal(v.availabilityStart) });
  const now = toLocal(new Date().toISOString());
  for (const k of ['availabilityEnd', 'enrollmentDeadline'] as const) if (f[k] !== before[k] && f[k] && f[k] <= now) errors[k] = 'Choose a time in the future.';
  const changes = (['availabilityEnd', 'enrollmentDeadline'] as const).filter((k) => f[k] !== before[k]);
  return (
    <ConfirmAction onClose={onClose} c={{
      title: 'Change the dates', label: 'Save dates', icon: 'calendar', tone: 'info', note: 'optional', noteLabel: 'Reason', blocked: !changes.length || Object.keys(errors).length ? 'Change at least one date. Dates must be in the future and in order.' : null,
      body: <div className="space-y-4"><p>These are the only settings of a published examination that can change. The old and new dates are recorded.</p>
        <Field label="End" htmlFor="d-end" error={errors.availabilityEnd} hint="Empty means no end."><TextInput id="d-end" type="datetime-local" value={f.availabilityEnd} onChange={(e) => setF({ ...f, availabilityEnd: e.target.value })} /></Field>
        <Field label="Enrolment deadline" htmlFor="d-dead" error={errors.enrollmentDeadline} hint="Empty means no deadline."><TextInput id="d-dead" type="datetime-local" value={f.enrollmentDeadline} onChange={(e) => setF({ ...f, enrollmentDeadline: e.target.value })} /></Field></div>,
    }} onConfirm={async (reason) => {
      await a.send('patch', `${path}/dates`, { ...Object.fromEntries(changes.map((k) => [k, fromLocal(f[k])])), ...(reason ? { reason } : {}), expectedUpdatedAt: v.updatedAt });
      a.toast({ tone: 'success', title: 'Dates changed' }); await onDone();
    }} />
  );
}
function ReviewTab({ path, version }: { path: string; version: Version }) {
  const history = useApi<HistoryEntry[]>(`${path}/history`);
  const decisions = history.data?.filter((h) => h.versionNumberAtAction === version.versionNumber && ['submitted', 'approved', 'rejected', 'changes_requested', 'published', 'withdrawn'].includes(h.kind));
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <ValidationPanel path={`${path}/blueprints/${version.id}`} />
      <Panel title="Decisions on this version">{loadState('the decisions', history) ?? (decisions!.length ? <Entries items={decisions!} /> : <p className="text-[13px] text-ink-3">Not submitted yet.</p>)}</Panel>
    </div>
  );
}
function ValidationPanel({ path }: { path: string }) {
  const check = useApi<Validation>(`${path}/validation`);
  return <Panel title="Is it complete?">{loadState('the check', check) ?? <ValidationView v={check.data!} />}</Panel>;
}
export const ValidationView = ({ v }: { v: Validation }) => (
  <div className="space-y-3">
    {v.valid ? <Alert tone="success" title="Complete">Questions, marks, sections and dates agree with the settings.</Alert> : <Alert tone="warning" title="Not complete yet"><ul className="list-disc space-y-1 ps-5">{v.errors.map((x, i) => <li key={i}>{x}</li>)}</ul></Alert>}
    {v.warnings.length > 0 && <Alert tone="info" title="Worth checking"><ul className="list-disc space-y-1 ps-5">{v.warnings.map((x, i) => <li key={i}>{x}</li>)}</ul></Alert>}
  </div>
);
const FIELD_LABEL: Record<string, string> = { availabilityEnd: 'End', enrollmentDeadline: 'Enrolment deadline' };
export const Entries = ({ items }: { items: HistoryEntry[] }) => (
  <ol className="space-y-4">{items.map((h) => (
    <li key={`${h.kind}-${h.id}`} className="border-s-2 border-line ps-4 text-[13px]">
      <p className="text-ink"><span className="font-semibold">{HISTORY[h.kind] ?? h.kind}</span>{h.versionNumberAtAction && <span className="text-ink-3"> · version {h.versionNumberAtAction}</span>}</p>
      <p className="text-ink-3">{[h.actor?.name ?? 'Unknown', when(h.createdAt)].join(' · ')}</p>
      {h.changes && Object.entries(h.changes).map(([k, c]) => <p key={k} className="mt-1 text-ink-2">{FIELD_LABEL[k] ?? k}: {when(c.from)} → {when(c.to)}</p>)}
      {h.note && <p className="mt-1 whitespace-pre-wrap text-ink-2">{h.note}</p>}
    </li>))}</ol>
);
function HistoryTab({ path }: { path: string }) {
  const history = useApi<HistoryEntry[]>(`${path}/history`);
  const versions = useApi<Version[]>(`${path}/blueprints`);
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="What happened">{loadState('the history', history) ?? (history.data!.length ? <Entries items={history.data!} /> : <p className="text-[13px] text-ink-3">Nothing recorded yet.</p>)}</Panel>
      <Panel title="Versions">{loadState('the versions', versions) ?? <ul className="space-y-3 text-[13px]">{versions.data!.map((v) => <li key={v.id} className="flex items-start justify-between gap-3"><span><span className="font-medium text-ink">Version {v.versionNumber}</span><span className="block text-ink-3">{[`${v.totalQuestions} questions`, `${num(v.totalMarks)} marks`, v.publishedAt ? `published ${when(v.publishedAt)}` : `started ${when(v.createdAt)}`].join(' · ')}</span>{v.revisionReason && <span className="block text-ink-2">{v.revisionReason}</span>}</span><StatusBadge s={VERSION_STATUS[v.status]} /></li>)}</ul>}</Panel>
    </div>
  );
}
