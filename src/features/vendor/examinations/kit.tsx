/* VCS · M9 · Examination Management kit — context, permissions (Milestone 7 RBAC), totals, validation, badges and the exam editor frame. */
import { createContext, useContext, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Tooltip, cx, focusRing, type Tone } from '@/components/ui';
import { TabStrip } from '@/features/admin/core/kit';
import { NoPermission, PageHead, fmtD, useOrg } from '@/features/vendor/organization/kit';
import { taxName } from '@/data/domain/vendorIdentity';
import { liveVersion, type Difficulty, type Question } from '@/data/domain/vendorQuestions';
import { useQm } from '@/features/vendor/questions/kit';
import { officialDeviations } from '@/services/examCreation/createExamFromBlueprint';
import { keepTemplateSnapshot } from '@/services/examCreation/standardCreation';
import { CreationBadge } from '@/features/vendor/examinations/certMeta';
import { runtimeIssues } from '@/services/examRuntime';
import { blueprintTotals, domainIssues, domainOfSection, isBlueprintExam, methodOf, pinPools, recordPublishedPool } from '@/services/examCreation/domainAttachment';
import { TAX_SUBJ, eligible, poolByDiff, poolCandidates, subjectHit, verOf, versionOk, vtext } from '@/services/examCreation/questionEligibility';
export { TAX_SUBJ, eligible, poolByDiff, poolCandidates, subjectHit, verOf, versionOk, vtext };
import { NOW, READINESS_DISCLAIMER, TODAY, ecur, elive, examType, isStandard, pname, type Config, type EAct, type EReview, type EStatus, type EVStatus, type Exam } from '@/data/domain/vendorExaminations';

export type EmCtxT = { exams: Exam[]; setExams: (f: (e: Exam[]) => Exam[]) => void; eact: EAct[]; logE: (a: Omit<EAct, 'id' | 'at' | 'orgId' | 'who'>) => void };
export const EmCtx = createContext<EmCtxT | null>(null);
/** TEMPORARY, for reviewing the prototype: shows "Force Submit" on Review & publish. A version submitted with it can also be
    approved and published despite blocking validation errors. Set to false (or remove its uses) to restore the rules. */
export const FORCE_SUBMIT = true;
export const isForced = (v: Exam['versions'][number]) => FORCE_SUBMIT && !!v.forced;
export const PROTO_E = 'Prototype — nothing was saved or published.';

export function useEm() {
  const o = useOrg();
  const qm = useQm();
  const e = useContext(EmCtx)!;
  const empty = o.dataMode === 'empty';
  const exams = empty ? [] : e.exams.filter((x) => x.orgId === o.org.id);
  const can = { view: o.can('exam.view'), create: o.can('exam.create'), edit: o.can('exam.edit'), eval: o.can('exam.eval'), publish: o.can('exam.publish'), archive: o.can('exam.unpublish') };
  const meId = o.me.id;
  /** Reviewing an exam needs “Publish exams” and must not be the exam’s author (separation of duties). */
  const reviewBlock = (x: Exam): string | null => (!can.publish ? `Your role (${o.myRole?.name ?? 'none'}) doesn’t include “Publish exams”, which is needed to review and approve examinations.` : x.authorId === meId ? 'You authored this examination. Another member with “Publish exams” must review it.' : null);
  const editBlock = (x: Exam): string | null => (!can.edit ? `Your role (${o.myRole?.name ?? 'none'}) doesn’t include “Edit exams”.` : x.status === 'In Review' ? 'Locked while in review.' : ['Published', 'Scheduled', 'Approved', 'Rejected', 'Archived'].includes(x.status) ? (x.status === 'Archived' ? 'Archived examinations are read-only.' : `This version is ${x.status.toLowerCase()} and can’t be changed. Create a new version to make changes.`) : null);
  /** Only the current Academy's examinations can be opened or changed. */
  const mine = (x: Exam, id?: string) => x.id === id && x.orgId === o.org.id;
  const update = (id: string, f: (c: Config) => Config) => e.setExams((xs) => xs.map((x) => { if (!mine(x, id)) return x; const c = ecur(x); return { ...x, updated: TODAY, versions: x.versions.map((v) => (v.v === c.v ? { ...v, cfg: pinPools(keepTemplateSnapshot(v.cfg, f(v.cfg)), qm.questions, o.org.id) } : v)) }; }));
  /* A Standard examination leaves the draft stage with the question versions of its randomized pools recorded. */
  const LEAVES_DRAFT: EStatus[] = ['In Review', 'Approved', 'Scheduled', 'Published'];
  const setStatus = (id: string, status: EStatus, ev?: Omit<EReview, 'id' | 'at' | 'by' | 'v'> & { by?: string }, extra: Partial<Exam['versions'][number]> = {}) => e.setExams((xs) => xs.map((x) => { if (!mine(x, id)) return x; const c = ecur(x);
    const supersede = status === 'Published' || status === 'Scheduled';
    const publishes = (was: EVStatus) => supersede && was !== 'Published' && was !== 'Scheduled';
    return { ...x, status, updated: TODAY, versions: x.versions.map((v) => (v.v === c.v ? { ...v, status, ...extra, ...(LEAVES_DRAFT.includes(status) && { cfg: publishes(v.status) ? recordPublishedPool(pinPools(v.cfg, qm.questions, o.org.id), qm.questions, o.org.id) : pinPools(v.cfg, qm.questions, o.org.id) }) } : supersede && (v.status === 'Published' || v.status === 'Scheduled') ? { ...v, status: 'Superseded' as EVStatus } : v)),
      review: ev ? [{ id: `ER-${Date.now() % 100000}${Math.floor(Math.random() * 90 + 10)}`, at: NOW, by: ev.by ?? meId, v: c.v, kind: ev.kind, note: ev.note }, ...x.review] : x.review }; }));
  return { ...o, ...qm, ...e, exams, can, meId, reviewBlock, editBlock, update, setStatus, examById: (id?: string) => e.exams.find((x) => mine(x, id)), allExams: e.exams };
}

/* ---------------- totals & eligibility ---------------- */
export const totals = (c: Config) => {
  const random = c.basic.type === 'random';
  if (!random && isBlueprintExam(c)) { const b = blueprintTotals(c); return { questions: b.questions, marks: b.marks, duration: c.rules.duration, random }; }
  const questions = random ? c.pool.draw : c.items.length;
  const marks = random ? c.pool.draw : c.items.reduce((a, b) => a + b.marks, 0);
  return { questions, marks, duration: c.rules.duration, random };
};

/* ---------------- validation (screen 29, also used by review and publish) ---------------- */
export type Check = { id: string; label: string; step: string; ok: boolean; level: 'error' | 'warning' | 'ok'; msgs: string[] };
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + (Number(b) || 0), 0);
export function evalErrors(c: Config): string[] {
  const ev = c.evaluation; const m: string[] = [];
  const pct = (n: number, l: string) => { if (!(n > 0 && n <= 100)) m.push(`${l} must be between 1% and 100% (now ${n}%).`); };
  if (ev.method === 'passfail') { pct(ev.passPct, 'Passing percentage'); if (ev.minScore < 0) m.push('Minimum score can’t be negative.'); Object.entries(ev.sectionPass).forEach(([k, v]) => { if (v > 100 || v < 0) m.push(`Section pass requirement for ${c.sections.find((s) => s.id === k)?.name ?? k} is invalid (${v}%).`); }); }
  if (ev.method === 'percent') { pct(ev.passPct, 'Pass threshold'); const g = [...ev.grades].sort((a, b) => b.min - a.min); if (g.some((x, i) => i && x.min === g[i - 1].min)) m.push('Two grade ranges start at the same percentage.'); }
  if (ev.method === 'weighted') { const s = ev.weightBasis === 'section' ? c.sections.reduce((a, x) => a + (ev.sectionWeights[x.id] ?? 0), 0) : sum(ev.domainWeights); if (s !== 100) m.push(`${ev.weightBasis === 'section' ? 'Section' : 'Domain'} weights must total 100% (now ${s}%).`); pct(ev.passPct, 'Passing percentage'); }
  if (ev.method === 'domain') { const s = ev.domains.reduce((a, d) => a + d.weight, 0); if (s !== 100) m.push(`Domain weights must total 100% (now ${s}%).`); if (ev.domains.some((d) => d.threshold > 100 || d.threshold < 0)) m.push('Domain thresholds must be between 0% and 100%.'); }
  if (ev.method === 'scaled') { if (!(ev.scaleMin < ev.scaleMax)) m.push('Scale minimum must be lower than the maximum.'); if (!(ev.scalePass > ev.scaleMin && ev.scalePass <= ev.scaleMax)) m.push('Passing scaled score must sit inside the scale.'); }
  if (ev.method === 'rubric') { const s = ev.rubric.reduce((a, r) => a + r.weight, 0); if (s !== 100) m.push(`Rubric weights must total 100% (now ${s}%).`); if (ev.rubric.some((r) => !r.criterion.trim())) m.push('Name every rubric criterion.'); }
  if (ev.method === 'readiness') { const l = ev.levels; if (l.some((x, i) => i && x.min >= l[i - 1].min)) m.push('Readiness levels must have decreasing thresholds.'); if (l.some((x) => !x.label.trim())) m.push('Name every readiness level.'); }
  if (ev.method === 'hybrid') { const s = ev.hybrid.objective + ev.hybrid.domain + ev.hybrid.manual; if (s !== 100) m.push(`Hybrid components must total 100% (now ${s}%).`); }
  return m;
}
/** `orgId` (optional) enables the organization-ownership checks of Standard Certification examinations. */
export function validate(c: Config, qs: Question[], orgId?: string): Check[] {
  const Q = (id: string) => qs.find((q) => q.id === id);
  const b = c.basic; const t = totals(c);
  const ch: Check[] = [];
  const add = (id: string, label: string, step: string, errs: string[], warns: string[] = []) => ch.push({ id, label, step, ok: !errs.length, level: errs.length ? 'error' : warns.length ? 'warning' : 'ok', msgs: errs.length ? errs : warns });
  add('basic', 'Basic information complete', 'basic', [!b.name.trim() && 'Enter an examination name.', !b.code.trim() && 'Enter an exam code.', !b.short.trim() && 'Enter a short description.'].filter(Boolean) as string[], [!b.desc.trim() && 'No detailed description — candidates see it on the exam introduction.'].filter(Boolean) as string[]);
  add('taxonomy', 'Taxonomy selected', 'basic', [!b.industry && 'Choose an industry.', !b.category && 'Choose a category.'].filter(Boolean) as string[], [!b.domain && 'No certification domain selected.'].filter(Boolean) as string[]);
  add('structure', 'Examination structure valid', 'structure', [!c.sections.length && 'Add at least one section.', c.multi && c.sections.length < 2 && 'A multiple-section exam needs at least two sections.', c.sections.some((s) => !s.name.trim()) && 'Name every section.', !t.random && c.sections.some((s) => s.mandatory && !c.items.some((i) => i.sectionId === s.id) && !(isBlueprintExam(c) && domainOfSection(c, s.id) && methodOf(c, domainOfSection(c, s.id)!) === 'random')) && 'A mandatory section has no questions.'].filter(Boolean) as string[]);
  const countErr: string[] = []; const countWarn: string[] = [];
  if (t.random) { const have = poolCandidates(c, qs).length; const byD = poolByDiff(c, qs); if (!c.pool.banks.length) countErr.push('Choose at least one source bank.'); if (c.pool.draw <= 0) countErr.push('Set how many questions to draw.'); if (have < c.pool.draw) countErr.push(`Insufficient eligible questions: ${have} available, ${c.pool.draw} required.`); (['Easy', 'Medium', 'Hard'] as Difficulty[]).forEach((d) => { if (byD[d] < c.pool.diff[d]) countErr.push(`${d}: ${c.pool.diff[d]} required but only ${byD[d]} eligible.`); }); if (sum(c.pool.diff) !== c.pool.draw) countErr.push(`Difficulty distribution (${sum(c.pool.diff)}) doesn’t match the draw (${c.pool.draw}).`); if (have < c.pool.draw * 2 && have >= c.pool.draw) countWarn.push('The pool has fewer than twice the questions drawn, so attempts will overlap a lot.'); }
  else { if (!c.items.length) countErr.push('Select at least one question.'); if (c.multi) c.sections.forEach((s) => { const n = c.items.filter((i) => i.sectionId === s.id).length; if (s.count && n !== s.count) countWarn.push(`${s.name}: ${n} selected, ${s.count} planned.`); }); }
  if (isBlueprintExam(c) && !t.random) {
    // Standard Certification: requirements per template domain replace the generic count check.
    const owner = orgId ?? qs.find((q) => c.items.some((i) => i.qid === q.id))?.orgId ?? '';
    const di = domainIssues(c, qs, owner);
    add('count', 'Required question count satisfied', 'domains', di.count, []);
    add('domains', 'Template domain coverage and mapping', 'domains', di.errors, di.warnings);
  } else add('count', 'Required question count satisfied', t.random ? 'random' : 'select', countErr, countWarn);
  const bad = t.random ? [] : c.items.filter((i) => !versionOk(Q(i.qid), i.v));
  const newer = t.random ? [] : c.items.filter((i) => { const q = Q(i.qid); const lv = q && liveVersion(q); return lv && lv.v > i.v; });
  add('versions', 'Question versions approved', 'snapshot', bad.map((i) => `${i.qid} v${i.v} is ${verOf(Q(i.qid), i.v)?.status.toLowerCase() ?? 'missing'} — only approved versions can be used.`), newer.map((i) => `${i.qid}: v${liveVersion(Q(i.qid)!)!.v} is newer than the pinned v${i.v}.`));
  add('marks', 'Total marks configured', 'structure', [t.marks <= 0 && 'Total marks must be greater than 0.'].filter(Boolean) as string[]);
  add('evaluation', 'Evaluation settings valid', 'eval', evalErrors(c), c.evaluation.method === 'readiness' || (c.evaluation.method === 'hybrid' && c.evaluation.hybrid.readiness) ? ['Readiness disclaimer will be shown to candidates.'] : []);
  const av = c.availability; const avErr: string[] = [];
  if (av.mode === 'scheduled') { if (!av.start) avErr.push('Choose a start date and time.'); if (av.end && av.start && av.end <= av.start) avErr.push('The end date is before the start date.'); if (av.enrollEnd && av.end && av.enrollEnd > av.end) avErr.push('Enrollment closes after the exam window ends.'); if (av.enrollStart && av.enrollEnd && av.enrollEnd <= av.enrollStart) avErr.push('Enrollment window ends before it starts.'); }
  if (!c.attempts.unlimited && c.attempts.max < 1) avErr.push('Allow at least one attempt.');
  add('availability', 'Availability configured', 'availability', avErr, av.mode === 'scheduled' && av.start && av.start.slice(0, 10) < TODAY ? ['The start date is in the past.'] : []);
  add('instructions', 'Candidate instructions available', 'rules', [!b.instructions.trim() && 'Add candidate instructions.', c.rules.timer && !(c.rules.duration > 0) && 'Set the exam duration (the timer is on).'].filter(Boolean) as string[]);
  if (isStandard(c)) add('blueprint', 'Certification template settings', 'blueprint', [], officialDeviations(c));
  // Blueprint initiative · M4: rules the candidate engine can't run are never claimed; Standard mocks also list adaptations
  const rti = runtimeIssues(c).filter((x) => x.level === 'unsupported' || isStandard(c));
  add('runtime', 'Candidate engine compatibility', 'validate', [], rti.map((x) => `${x.rule}: ${x.detail} ${x.alternative}`));
  add('preview', 'Preview completed', 'validate', [], c.previewed ? [] : ['Run the candidate preview at least once before submitting.']);
  return ch;
}
export const blocking = (ch: Check[]) => ch.filter((c) => c.level === 'error');
export const warnings = (ch: Check[]) => ch.filter((c) => c.level === 'warning');

/* ---------------- badges ---------------- */
export const E_TONE: Record<EVStatus, Tone> = { Draft: 'neutral', 'In Review': 'info', 'Changes Requested': 'warning', Approved: 'success', Published: 'brand', Scheduled: 'info', Rejected: 'error', Archived: 'neutral', Superseded: 'neutral' };
export const E_ICON: Record<EVStatus, IconName> = { Draft: 'edit', 'In Review': 'eye', 'Changes Requested': 'refresh', Approved: 'check-circle', Published: 'badge-check', Scheduled: 'calendar', Rejected: 'x-circle', Archived: 'inbox', Superseded: 'clock' };
export const EBadge = ({ s }: { s: EVStatus }) => (
  s === 'Published' ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-brand-dark px-2 py-0.5 text-[12px] font-medium text-white"><Icon name="badge-check" size={12} />Published</span>
    : s === 'Archived' || s === 'Superseded' ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-3 ring-1 ring-inset ring-line"><Icon name={E_ICON[s]} size={12} />{s}</span>
    : s === 'Scheduled' ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-info-50 px-2 py-0.5 text-[12px] font-medium text-info-700 ring-1 ring-inset ring-info/30"><Icon name="calendar" size={12} />Scheduled</span>
    : <Badge tone={E_TONE[s]} dot>{s}</Badge>
);
export const ETypeTag = ({ t }: { t: Exam['versions'][number]['cfg']['basic']['type'] }) => <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] text-ink-2"><Icon name={examType(t).icon as IconName} size={13} className="text-ink-3" />{examType(t).label.replace(' Exam', '')}</span>;
export const EVer = ({ e }: { e: Exam }) => { const c = ecur(e); const l = elive(e); return <span className="whitespace-nowrap font-mono text-[12px]">v{c.v}{l && l.v !== c.v && <span className="block font-sans text-[11px] text-brand-dark">v{l.v} live</span>}</span>; };
export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
export const taxLine = (c: Config) => `${taxName(c.basic.industry || null)} › ${taxName(c.basic.category || null)}${c.basic.subcategory ? ` › ${taxName(c.basic.subcategory)}` : ''}`;
export const Disclaimer = () => <Alert tone="info" title="Readiness disclaimer">{READINESS_DISCLAIMER}</Alert>;

export function EGate({ need, what, children }: { need: 'view' | 'create' | 'edit' | 'eval' | 'publish'; what: string; children: ReactNode }) {
  const { can } = useEm();
  const perm = { view: 'exam.view', create: 'exam.create', edit: 'exam.edit', eval: 'exam.eval', publish: 'exam.publish' }[need];
  if (!can[need]) return <><PageHead title="Examination Management" /><NoPermission perm={perm} what={what} /></>;
  return <>{children}</>;
}
export const EM_TABS = [{ value: 'home', label: 'Dashboard', icon: 'dashboard' as IconName }, { value: 'list', label: 'All examinations', icon: 'list' as IconName }, { value: 'templates', label: 'Templates', icon: 'layers' as IconName }];
export const ER_TABS = [{ value: 'review', label: 'Overview', icon: 'dashboard' as IconName }, { value: 'review-queue', label: 'Review queue', icon: 'inbox' as IconName }, { value: 'review-history', label: 'Review history', icon: 'clock' as IconName }];
export function EmTabs({ tabs, value }: { tabs: { value: string; label: string; icon: IconName; count?: number }[]; value: string }) {
  const { go } = useOrg();
  return <div className="mb-5"><TabStrip label="Examination management" tabs={tabs} value={value} onChange={(v) => go({ page: 'em', view: v })} /></div>;
}

/* ---------------- editor frame (wizard steps 1–7 and their sub-screens) ---------------- */
export const STEPS: { id: string; label: string; subs: { id: string; label: string; only?: (c: Config) => boolean }[] }[] = [
  { id: 'basic', label: 'Basic information', subs: [{ id: 'basic', label: 'Basic information' }, { id: 'blueprint', label: 'Certification template', only: isStandard }] },
  { id: 'structure', label: 'Exam structure', subs: [{ id: 'structure', label: 'Sections' }, { id: 'rules', label: 'Rules & instructions' }] },
  { id: 'questions', label: 'Question selection', subs: [{ id: 'domains', label: 'Template domains', only: isStandard }, { id: 'pool', label: 'Question pool' }, { id: 'select', label: 'Selection workspace', only: (c) => c.basic.type !== 'random' }, { id: 'random', label: 'Randomized pool', only: (c) => c.basic.type === 'random' || isStandard(c) }, { id: 'sections', label: 'Section distribution', only: (c) => c.multi }, { id: 'snapshot', label: 'Eligibility & versions' }, { id: 'summary', label: 'Question summary', only: isStandard }] },
  { id: 'evaluation', label: 'Evaluation', subs: [{ id: 'eval', label: 'Evaluation method' }, { id: 'scoring', label: 'Negative marking & partial credit' }] },
  { id: 'availability', label: 'Availability', subs: [{ id: 'availability', label: 'Schedule' }, { id: 'attempts', label: 'Attempt policy' }, { id: 'access', label: 'Access & security' }, { id: 'eligibility', label: 'Candidate eligibility' }] },
  { id: 'validate', label: 'Preview & validation', subs: [{ id: 'validate', label: 'Validation checklist' }] },
  { id: 'submit', label: 'Review & publish', subs: [{ id: 'submit', label: 'Submit or publish' }] },
];
export const stepOf = (sub: string) => STEPS.findIndex((s) => s.subs.some((x) => x.id === sub));
export function EditorFrame({ exam, sub, children, title, description }: { exam: Exam; sub: string; children: ReactNode; title: string; description?: string }) {
  const { go, editBlock, questions, can } = useEm();
  const c = ecur(exam).cfg;
  const ch = validate(c, questions, exam.orgId);
  const idx = stepOf(sub);
  const flat = STEPS.flatMap((s) => s.subs.filter((x) => !x.only || x.only(c)).map((x) => x.id));
  const i = flat.indexOf(sub);
  const nav = (s: string) => go({ page: 'em', view: 'edit', id: exam.id, filter: { step: s } });
  const blk = editBlock(exam);
  const stepErr = (stepId: string) => ch.some((k) => k.level === 'error' && STEPS.find((s) => s.id === stepId)!.subs.some((x) => x.id === k.step));
  const t = totals(c);
  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <button onClick={() => go({ page: 'em', view: 'exam', id: exam.id })} className={cx('inline-flex items-center gap-1 text-[13px] text-ink-3 hover:text-ink cursor-pointer', focusRing)}><Icon name="arrow-left" size={13} />{exam.id}</button>
          <h1 className="mt-0.5 truncate text-h2 font-semibold">{c.basic.name || 'Untitled examination'}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-3"><EBadge s={exam.status} />{isStandard(c) && <CreationBadge c={c} />}<span className="font-mono">v{ecur(exam).v}</span><ETypeTag t={c.basic.type} /><span>{t.questions} questions · {t.marks} marks · {fmtMin(t.duration)}</span></p>
        </div>
        <div className="flex flex-wrap gap-2 lg:shrink-0 lg:justify-end"><Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'em', view: 'preview', id: exam.id })}>Preview exam</Button><Button variant="outline" leftIcon="shield" onClick={() => nav('validate')}>Validate ({blocking(ch).length} blocking)</Button></div>
      </div>
      {blk && <div className="mb-4"><Alert tone={exam.status === 'In Review' ? 'info' : 'warning'} title="Read-only" action={['Published', 'Scheduled', 'Approved', 'Rejected'].includes(exam.status) && can.create ? <Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'new-version', id: exam.id })}>Create new version</Button> : undefined}>{blk}</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="Examination wizard" className="lg:sticky lg:top-4 lg:self-start">
          <label className="lg:hidden"><span className="sr-only">Wizard step</span><select value={sub} onChange={(e) => nav(e.target.value)} className={cx('h-10 w-full rounded-control border border-line bg-surface px-2 text-[14px]', focusRing)}>{STEPS.map((s, k) => <optgroup key={s.id} label={`${k + 1}. ${s.label}`}>{s.subs.filter((x) => !x.only || x.only(c)).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>)}</select></label>
          <ol className="hidden space-y-1 lg:block">{STEPS.map((s, k) => { const on = k === idx; const done = k < idx; const err = stepErr(s.id); return (
            <li key={s.id}>
              <button onClick={() => nav(s.subs.find((x) => !x.only || x.only(c))!.id)} aria-current={on ? 'step' : undefined} className={cx('flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-start text-[13px] font-medium cursor-pointer', focusRing, on ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface-2')}>
                <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', on ? 'bg-brand-dark text-white' : err ? 'bg-error-50 text-error-700' : done ? 'bg-success-50 text-success-700' : 'bg-surface-2 text-ink-3')}>{err && !on ? '!' : done ? <Icon name="check" size={12} /> : k + 1}</span>{s.label}</button>
              {on && s.subs.length > 1 && <ul className="ms-8 mt-0.5 space-y-0.5 border-s border-line ps-2">{s.subs.filter((x) => !x.only || x.only(c)).map((x) => <li key={x.id}><button onClick={() => nav(x.id)} aria-current={x.id === sub ? 'page' : undefined} className={cx('w-full rounded px-2 py-1 text-start text-[12px] cursor-pointer', focusRing, x.id === sub ? 'font-semibold text-brand-dark' : 'text-ink-3 hover:text-ink')}>{x.label}</button></li>)}</ul>}
            </li>); })}</ol>
          <p className="mt-3 hidden text-[11px] text-ink-3 lg:block">Changes are kept in this prototype session only.</p>
        </nav>
        <div className="min-w-0">
          <div className="mb-4"><p className="text-[12px] font-semibold uppercase tracking-wide text-brand-dark">Step {idx + 1} of {STEPS.length} · {STEPS[idx]?.label}</p><h2 className="text-h2 font-semibold">{title}</h2>{description && <p className="mt-1 text-[14px] text-ink-2">{description}</p>}</div>
          <fieldset disabled={!!blk} className="min-w-0">{children}</fieldset>
          <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
            <Button variant="outline" leftIcon="arrow-left" disabled={i <= 0} onClick={() => nav(flat[i - 1])}>Back</Button>
            {i < flat.length - 1 ? <Button rightIcon="arrow-right" onClick={() => nav(flat[i + 1])}>Continue</Button> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
/** Disabled button with an explanatory tooltip. */
export const GuardBtn = ({ reason, children, ...b }: Parameters<typeof Button>[0] & { reason: string | null }) => (reason ? <Tooltip label={<span className="block max-w-[240px] whitespace-normal">{reason}</span>}><span tabIndex={0} className="inline-flex"><Button {...b} disabled>{children}</Button></span></Tooltip> : <Button {...b}>{children}</Button>);
export { fmtD, pname };
