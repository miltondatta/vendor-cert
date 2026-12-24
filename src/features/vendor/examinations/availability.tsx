/* VCS · M9 · Availability (23), attempt policy (24), access & security (25), candidate eligibility (26),
   exam preview (27), simulation summary (28), validation checklist (29) and the final submit step. Everything is simulated. */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, RadioGroup, Select, TextInput, Toggle, cx, focusRing } from '@/components/ui';
import { PageHead, Panel, SampleTag, fmtDT } from '@/features/vendor/organization/kit';
import { QuestionView } from '@/features/vendor/questions/kit';
import { qtype } from '@/data/domain/vendorQuestions';
import { READINESS_DISCLAIMER, TODAY, ecur, evalMethod, examType, type Config, type Exam } from '@/data/domain/vendorExaminations';
import { Disclaimer, EditorFrame, FORCE_SUBMIT, GuardBtn, PROTO_E, blocking, fmtMin, poolCandidates, totals, useEm, validate, verOf, warnings } from '@/features/vendor/examinations/kit';
import { inviteUrl } from '@/services/examAccess';
import { NumIn, Opt, useSet } from '@/features/vendor/examinations/wizard';
import { BlueprintCoverage } from '@/features/vendor/examinations/domains';
import { domainLabel, includedDomains, isBlueprintExam, itemDomain, previewItems, sectionTotals } from '@/services/examCreation';
import { runtimeIssues } from '@/services/examRuntime';

export const TZ = ['Europe/London (GMT)', 'Europe/Paris (CET)', 'America/New_York (ET)', 'America/Chicago (CT)', 'Asia/Kolkata (IST)', 'Asia/Singapore (SGT)', 'Australia/Sydney (AET)', 'UTC'].map((t) => ({ value: t, label: t }));
export const DT = ({ id, label, value, onChange, invalid, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; invalid?: boolean; hint?: string }) => (
  <Field label={label} htmlFor={id} hint={hint}><input id={id} type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} className={cx('h-10 w-full rounded-control border bg-surface px-3 text-[14px]', invalid ? 'border-error' : 'border-line', focusRing)} /></Field>
);

export const ACCESS_CONDITIONS = ['Candidate account verified', 'Profile complete', 'Accepted exam rules', 'Completed the practice exam first'];
/* ======================= 23 · Availability ======================= */
export function AvailabilityStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const c = ecur(e).cfg; const a = c.availability;
  const A = (p: Partial<typeof a>) => set((x) => ({ ...x, availability: { ...x.availability, ...p } }));
  const endBad = !!a.end && !!a.start && a.end <= a.start; const enrollBad = !!a.enrollEnd && !!a.end && a.enrollEnd > a.end; const enrollOrder = !!a.enrollStart && !!a.enrollEnd && a.enrollEnd <= a.enrollStart; const past = a.mode === 'scheduled' && !!a.start && a.start.slice(0, 10) < TODAY;
  return (
    <EditorFrame exam={e} sub="availability" title="Exam availability" description="When candidates can enroll in and take this examination once it’s published.">
      <Panel>
        <RadioGroup name="av-mode" value={a.mode} onChange={(v) => A({ mode: v as typeof a.mode })} options={[{ value: 'immediate', label: 'Available immediately after publishing' }, { value: 'scheduled', label: 'Scheduled availability window' }]} />
        {a.mode === 'scheduled' && <div className="mt-4 grid gap-4 md:grid-cols-2">
          <DT id="av-s" label="Start date and time" value={a.start} onChange={(v) => A({ start: v })} invalid={!a.start || past} hint={past ? 'This date is in the past.' : undefined} />
          <DT id="av-e" label="End date and time (optional)" value={a.end} onChange={(v) => A({ end: v })} invalid={endBad} hint={endBad ? 'The end must be after the start.' : 'Leave empty for no end date.'} />
          <Field label="Timezone" htmlFor="av-tz"><Select id="av-tz" value={a.tz} onChange={(v) => A({ tz: v })} options={TZ} /></Field>
        </div>}
      </Panel>
      <Panel title="Enrollment window" className="mt-4">
        <p className="mb-3 text-[13px] text-ink-3">When candidates can enroll. Leave empty to use the availability window.</p>
        <div className="grid gap-4 md:grid-cols-2"><DT id="av-es" label="Enrollment opens" value={a.enrollStart} onChange={(v) => A({ enrollStart: v })} invalid={enrollOrder} /><DT id="av-ee" label="Enrollment closes" value={a.enrollEnd} onChange={(v) => A({ enrollEnd: v })} invalid={enrollBad || enrollOrder} hint={enrollBad ? 'Enrollment can’t close after the exam window ends.' : enrollOrder ? 'Enrollment closes before it opens.' : undefined} /></div>
      </Panel>
      <Panel title="Access conditions" className="mt-4"><div className="flex flex-col items-start gap-2">{ACCESS_CONDITIONS.map((x) => <Checkbox key={x} checked={a.conditions.includes(x)} onChange={(v) => A({ conditions: v ? [...a.conditions, x] : a.conditions.filter((y) => y !== x) })} label={x} />)}</div></Panel>
      <div className="mt-4 space-y-2" aria-live="polite">
        {(endBad || enrollBad || enrollOrder || (a.mode === 'scheduled' && !a.start)) && <Alert tone="error" title="Invalid scheduling">{[!a.start && a.mode === 'scheduled' && 'Choose a start date.', endBad && 'The end date is before the start date.', enrollOrder && 'The enrollment window ends before it starts.', enrollBad && 'Enrollment closes after the exam window ends.'].filter(Boolean).join(' ')}</Alert>}
        {past && <Alert tone="warning" title="Start date in the past">The exam would become available as soon as it’s published.</Alert>}
        <p className="text-[12px] text-ink-3">Scheduling is recorded for the prototype only. No scheduling service runs.</p>
      </div>
    </EditorFrame>
  );
}

/* ======================= 24 · Attempt policy ======================= */
export function AttemptsStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const c = ecur(e).cfg; const p = c.attempts;
  const P = (x: Partial<typeof p>) => set((y) => ({ ...y, attempts: { ...y.attempts, ...x } }));
  return (
    <EditorFrame exam={e} sub="attempts" title="Attempt policy" description="How many times candidates can take the exam and which result counts.">
      <Panel>
        <Opt title="Maximum attempts" desc={p.unlimited ? 'Unlimited attempts.' : `Each candidate can take the exam up to ${p.max} time${p.max === 1 ? '' : 's'}.`}><div className="flex items-center gap-3"><NumIn label="Maximum attempts" value={p.max} onChange={(v) => P({ max: v })} invalid={!p.unlimited && p.max < 1} w="w-24" /><Checkbox checked={p.unlimited} onChange={(v) => P({ unlimited: v })} label="Unlimited" /></div></Opt>
        <Opt title="Retake eligibility" desc="Allow candidates to retake after an attempt."><Toggle checked={p.retake} onChange={(v) => P({ retake: v })} ariaLabel={`Allow retakes`} /></Opt>
        <Opt title="Retake waiting period" desc="Days a candidate must wait before the next attempt."><NumIn label="Retake waiting period in days" value={p.wait} onChange={(v) => P({ wait: v })} suffix="days" w="w-28" /></Opt>
        <Opt title="Previous attempt visibility" desc="Candidates can review their earlier attempts and answers."><Toggle checked={p.showPrevious} onChange={(v) => P({ showPrevious: v })} ariaLabel={`Show previous attempts`} /></Opt>
        <Opt title="Score that counts" desc="Which attempt is shown as the candidate’s result."><Select value={p.policy} onChange={(v) => P({ policy: v as typeof p.policy })} options={[{ value: 'best', label: 'Best score' }, { value: 'latest', label: 'Latest score' }]} /></Opt>
        <Opt title="Result release timing" desc="When candidates see their results."><div className="flex flex-col items-end gap-2"><Select value={p.release} onChange={(v) => P({ release: v as typeof p.release })} options={[{ value: 'immediate', label: 'Immediately after submitting' }, { value: 'after-review', label: 'After manual evaluation' }, { value: 'date', label: 'On a set date' }]} />{p.release === 'date' && <input type="date" aria-label="Release date" value={p.releaseDate} onChange={(x) => P({ releaseDate: x.target.value })} className={cx('h-10 rounded-control border border-line bg-surface px-3 text-[14px]', focusRing)} />}</div></Opt>
      </Panel>
      {c.evaluation.method === 'rubric' && p.release === 'immediate' && <div className="mt-4"><Alert tone="warning" title="Manual evaluation">This exam uses rubric evaluation, so results can only be released after evaluators finish marking.</Alert></div>}
    </EditorFrame>
  );
}

/* ======================= 25 · Access & security ======================= */
export function AccessStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const c = ecur(e).cfg; const a = c.access;
  const A = (x: Partial<typeof a>) => set((y) => ({ ...y, access: { ...y.access, ...x } }));
  return (
    <EditorFrame exam={e} sub="access" title="Access and security settings" description="Settings that support a fair practice experience.">
      <Alert tone="info" title="These settings encourage good practice; they can’t prevent cheating">Browser warnings and timeouts help candidates follow the rules, but VCS can’t guarantee that a candidate didn’t use other resources.</Alert>
      <Panel className="mt-4">
        <Opt title="Login required" desc="Candidates must be signed in to a VCS account. Always on for marketplace exams."><Toggle checked disabled onChange={() => undefined} ariaLabel={`Login required`} /></Opt>
        <Opt title="Candidate identity confirmation" desc="Ask candidates to confirm their name before starting."><Toggle checked={a.identity} onChange={(v) => A({ identity: v })} ariaLabel={`Identity confirmation`} /></Opt>
        <Opt title="Access code requirement" desc="Candidates enter a code you share with them, e.g. for a class or cohort."><div className="flex flex-col items-end gap-2"><Toggle checked={a.accessCode} onChange={(v) => A({ accessCode: v, code: v && !a.code ? 'NW-COHORT-24' : a.code })} ariaLabel={`Access code`} />{a.accessCode && <TextInput aria-label="Access code" value={a.code} onChange={(x) => A({ code: x.target.value.toUpperCase() })} className="w-44 font-mono" />}</div></Opt>
        <Opt title="Session timeout" desc="Sign candidates out after this many idle minutes; their answers so far are kept."><NumIn label="Session timeout in minutes" value={a.timeout} onChange={(v) => A({ timeout: v })} suffix="min" /></Opt>
        <Opt title="Browser warning" desc="Show a warning when candidates switch tabs or leave full screen. It’s a reminder, not a lock."><Toggle checked={a.browserWarning} onChange={(v) => A({ browserWarning: v })} ariaLabel={`Browser warning`} /></Opt>
        <Opt title="Allowed access period" desc="Days a candidate keeps access after enrolling (0 = for the whole availability window)."><NumIn label="Allowed access period in days" value={a.period} onChange={(v) => A({ period: v })} suffix="days" w="w-28" /></Opt>
        <Opt title="Candidate instruction acknowledgement" desc="Candidates must confirm they read the instructions before starting."><Toggle checked={a.acknowledge} onChange={(v) => A({ acknowledge: v })} ariaLabel={`Acknowledge instructions`} /></Opt>
      </Panel>
    </EditorFrame>
  );
}

/* ======================= 26 · Candidate eligibility ======================= */
export function EligibilityStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const c = ecur(e).cfg; const el = c.eligibility;
  const opts: { id: typeof el.mode | 'org'; title: string; desc: string; icon: IconName; future?: boolean }[] = [
    { id: 'free', title: 'Free', desc: 'Any signed-in candidate can take it at no cost. No purchase or marketplace product is needed.', icon: 'tags' },
    { id: 'all', title: 'Available to all eligible candidates', desc: 'Any signed-in candidate who meets the access conditions.', icon: 'users' },
    { id: 'restricted', title: 'Restricted access', desc: 'Only candidates you add to an allow list.', icon: 'lock' },
    { id: 'purchase', title: 'Purchase required', desc: 'Candidates get access by buying a marketplace product that includes this exam.', icon: 'cart' },
    { id: 'invite', title: 'Invitation-based access', desc: 'Candidates join with an invitation link.', icon: 'mail' },
    { id: 'org', title: 'Organization-assigned access', desc: 'A corporate client assigns the exam to its employees.', icon: 'building', future: true },
  ];
  return (
    <EditorFrame exam={e} sub="eligibility" title="Candidate eligibility" description="Who can take this examination.">
      <div role="radiogroup" aria-label="Candidate eligibility" className="grid gap-3 md:grid-cols-2">{opts.map((o) => { const on = el.mode === o.id; return (
        <button type="button" role="radio" aria-checked={on} key={o.id} disabled={o.future} onClick={() => !o.future && set((x) => ({ ...x, eligibility: { ...x.eligibility, mode: o.id as typeof el.mode } }))}
          className={cx('flex gap-3 rounded-card border p-4 text-start cursor-pointer disabled:cursor-not-allowed disabled:opacity-60', focusRing, on ? 'border-brand bg-brand-50/50 ring-1 ring-brand' : 'border-line bg-surface hover:border-line-strong')}>
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2')}><Icon name={o.icon} size={17} /></span>
          <span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-medium">{o.title}{o.future && <Badge>Future corporate integration</Badge>}</span><span className="block text-[13px] text-ink-2">{o.desc}</span></span></button>); })}</div>
      {el.mode === 'purchase' && <div className="mt-4"><Alert tone="info" title="Pricing is set in Products & Marketplace">Publishing makes this examination eligible to be added to a marketplace product. Product pricing and purchase configuration are managed in Products & Marketplace. No payment is processed here.</Alert></div>}
      {el.mode === 'restricted' && <Panel title="Allow list" className="mt-4"><p className="text-[13px] text-ink-2">Candidates are added after publishing. 0 candidates on the list.</p></Panel>}
      {el.mode === 'invite' && <Panel title="Invitations" className="mt-4">{e.status === 'Published' ? <><p className="text-[13px] text-ink-2">Share this link with candidates; it opens the examination in the Candidate workspace with free access. The exam is also listed in Explore Exams. Nothing is sent from the prototype.</p><p className="mt-2 break-all rounded-control border border-line bg-surface-2 px-3 py-2 font-mono text-[12px]">{inviteUrl(e.id)}</p></> : <p className="text-[13px] text-ink-2">The invitation link appears here and on the examination’s overview once the exam is published. Nothing is sent from the prototype.</p>}</Panel>}
    </EditorFrame>
  );
}

/* ======================= 29 · Validation checklist ======================= */
export function ValidateStep({ e }: { e: Exam }) {
  const { questions, go } = useEm();
  const c = ecur(e).cfg; const ch = validate(c, questions, e.orgId);
  const errs = blocking(ch); const warns = warnings(ch);
  const fix = (step: string) => go({ page: 'em', view: 'edit', id: e.id, filter: { step } });
  return (
    <EditorFrame exam={e} sub="validate" title="Exam validation checklist" description="Blocking errors must be fixed before submitting or publishing. Warnings are worth checking but don’t block.">
      <div className="mb-4 grid grid-cols-3 gap-3">{([['Passed', ch.filter((x) => x.level === 'ok').length, 'text-success-700', 'check-circle'], ['Blocking errors', errs.length, 'text-error', 'x-circle'], ['Warnings', warns.length, 'text-warning-700', 'alert']] as [string, number, string, IconName][]).map(([l, n, cls, i]) => <div key={l} className="rounded-card border border-line bg-surface p-4 shadow-card"><p className="flex items-center gap-1.5 text-[13px] text-ink-2"><Icon name={i} size={15} className={cls} />{l}</p><p className={cx('text-[26px] font-semibold tabular', cls)}>{n}</p></div>)}</div>
      {errs.length > 0 && <Panel title={`Blocking errors (${errs.length})`} className="mb-4 border-error/40"><ul className="divide-y divide-line">{errs.map((k) => <li key={k.id} className="flex flex-wrap items-start gap-3 py-3"><Icon name="x-circle" size={18} className="mt-0.5 text-error" /><div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{k.label}</p><ul className="mt-0.5 list-disc ps-5 text-[13px] text-ink-2">{k.msgs.map((m) => <li key={m}>{m}</li>)}</ul></div><Button size="sm" variant="outline" onClick={() => fix(k.step)}>Fix</Button></li>)}</ul></Panel>}
      {warns.length > 0 && <Panel title={`Non-blocking warnings (${warns.length})`} className="mb-4"><ul className="divide-y divide-line">{warns.map((k) => <li key={k.id} className="flex flex-wrap items-start gap-3 py-3"><Icon name="alert" size={18} className="mt-0.5 text-warning-700" /><div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{k.label}</p><ul className="mt-0.5 list-disc ps-5 text-[13px] text-ink-2">{k.msgs.map((m) => <li key={m}>{m}</li>)}</ul></div>{k.id === 'preview' ? <Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'preview', id: e.id })}>Open preview</Button> : <Button size="sm" variant="ghost" onClick={() => fix(k.step)}>Review</Button>}</li>)}</ul></Panel>}
      <RuntimePanel c={c} />
      <Panel title="All checks"><ul className="grid gap-2 md:grid-cols-2">{ch.map((k) => <li key={k.id} className="flex items-center gap-2 text-[14px]"><Icon name={k.level === 'error' ? 'x-circle' : k.level === 'warning' ? 'alert' : 'check-circle'} size={16} className={k.level === 'error' ? 'text-error' : k.level === 'warning' ? 'text-warning-700' : 'text-success'} />{k.label}</li>)}</ul></Panel>
    </EditorFrame>
  );
}

/* Blueprint initiative · M4: what the Candidate Examination Engine will run for this configuration. */
function RuntimePanel({ c }: { c: Config }) {
  const issues = runtimeIssues(c);
  const runs = [
    `Duration ${c.rules.duration} min with a countdown timer${c.rules.autoSubmit ? ' and automatic submission' : ''}`,
    `${c.rules.navigation === 'free' ? 'Free' : c.rules.navigation === 'linear' ? 'Sequential' : 'Section-locked'} navigation${c.rules.markReview && c.rules.navigation !== 'linear' ? ', flag for review' : ''}`,
    isBlueprintExam(c) ? 'Each template domain runs as a section; domain results use the domain weights' : `${c.sections.length || 1} section${c.sections.length === 1 ? '' : 's'}; results per section`,
    c.basic.type === 'random' || (isBlueprintExam(c) && Object.values(c.certification?.domainPlan?.methods ?? {}).includes('random')) ? 'Random draws keep the difficulty split, fixed per candidate access' : 'Questions at their pinned approved versions',
    [c.rules.randQ && 'Question order randomized', c.rules.randOpts && 'answer options shuffled', `overall pass mark ${c.evaluation.passPct}%`].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase()),
  ];
  return (
    <Panel title="Candidate engine compatibility" className="mb-4">
      <p className="mb-3 text-[13px] text-ink-2">What candidates get when this examination runs in the existing examination engine. Nothing below is presented to candidates as official.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div><p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-success-700">Runs as configured</p><ul className="space-y-1 text-[13px]">{runs.map((r) => <li key={r} className="flex gap-2"><Icon name="check-circle" size={14} className="mt-0.5 shrink-0 text-success" />{r}</li>)}</ul></div>
        <div><p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-warning-700">Not supported or adapted</p>{issues.length ? <ul className="space-y-2 text-[13px]">{issues.map((x) => <li key={x.id} className="flex gap-2"><Icon name={x.level === 'unsupported' ? 'x-circle' : 'info'} size={14} className={cx('mt-0.5 shrink-0', x.level === 'unsupported' ? 'text-error' : 'text-info-700')} /><span><b>{x.rule}</b> <Badge tone={x.level === 'unsupported' ? 'error' : 'info'}>{x.level === 'unsupported' ? 'Not supported' : 'Adapted'}</Badge><span className="block text-ink-2">{x.detail}</span><span className="block text-ink-3">Mock alternative: {x.alternative}</span></span></li>)}</ul> : <p className="text-[13px] text-ink-3">Nothing — every setting is supported.</p>}</div>
      </div>
    </Panel>
  );
}

/* ======================= Step 7 · Submit or publish ======================= */
export function SubmitStep({ e }: { e: Exam }) {
  const { questions, go, setStatus, toast, logE, can, editBlock } = useEm();
  const c = ecur(e).cfg; const errs = blocking(validate(c, questions, e.orgId));
  const [open, setOpen] = useState(false); const [note, setNote] = useState(''); const [force, setForce] = useState(false);
  const submit = () => {
    const extra = force ? `Force-submitted with ${errs.length} blocking validation error${errs.length === 1 ? '' : 's'} (prototype)` : '';
    setStatus(e.id, 'In Review', { kind: e.status === 'Changes Requested' ? 'Resubmitted' : 'Submitted', note: [extra, note].filter(Boolean).join('. ') || undefined }, { forced: force });
    logE({ kind: 'submitted', text: `submitted ${e.id} for review`, ref: e.id }); setOpen(false);
    toast({ tone: 'success', title: `${e.id} submitted for review (simulated)`, body: PROTO_E }); go({ page: 'em', view: 'exam', id: e.id });
  };
  return (
    <EditorFrame exam={e} sub="submit" title="Review and publish" description="Examinations are reviewed by someone other than the author before they can be published.">
      <ol className="grid gap-3 md:grid-cols-3">{([['eye', 'Submit for review', 'A member with “Publish exams” checks the configuration.'], ['check-circle', 'Approval', 'The reviewer approves, rejects or requests changes.'], ['badge-check', 'Publish', 'An approved version is published or scheduled. It becomes eligible for marketplace products.']] as [IconName, string, string][]).map(([i, t, d], n) => <li key={t} className="rounded-card border border-line bg-surface p-4 shadow-card"><span className="flex items-center gap-2 text-[14px] font-medium"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-[12px] font-semibold text-brand-dark">{n + 1}</span>{t}</span><p className="mt-1 text-[13px] text-ink-2">{d}</p></li>)}</ol>
      <Panel className="mt-4">
        {errs.length ? <Alert tone="error" title={`${errs.length} blocking validation error${errs.length === 1 ? '' : 's'}`} action={<Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'validate' } })}>View checklist</Button>}>Submission is disabled until they’re fixed.</Alert>
          : <Alert tone="success" title="Ready to submit">No blocking validation errors.</Alert>}
        <div className="mt-4 flex flex-wrap gap-2"><GuardBtn reason={editBlock(e) ?? (errs.length ? 'Fix the blocking validation errors first.' : null)} leftIcon="eye" onClick={() => { setForce(false); setOpen(true); }}>Submit for review</GuardBtn>
          {FORCE_SUBMIT && errs.length > 0 && <GuardBtn variant="destructive" leftIcon="alert" reason={editBlock(e) ?? (totals(c).questions ? null : 'Add at least one question first.')} onClick={() => { setForce(true); setOpen(true); }}>Force Submit</GuardBtn>}
          {e.status === 'Approved' && <GuardBtn reason={can.publish ? null : 'Your role doesn’t include “Publish exams”.'} variant="outline" leftIcon="badge-check" onClick={() => go({ page: 'em', view: 'publish', id: e.id })}>Publish…</GuardBtn>}</div>
        {FORCE_SUBMIT && errs.length > 0 && <p className="mt-2 text-[12px] text-ink-3">Force Submit is a temporary control for reviewing the prototype. It skips the validation errors, not the review.</p>}
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title={`${force ? 'Force submit' : 'Submit'} ${e.id} v${ecur(e).v} for review`} icon="eye" description="The examination will be locked while it’s reviewed."
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button variant={force ? 'destructive' : 'primary'} onClick={submit}>{force ? 'Force Submit' : 'Submit'}</Button></>}>
        {force && <div className="mb-4"><Alert tone="warning" title="These problems are skipped"><ul className="list-disc ps-4">{errs.flatMap((k) => k.msgs).slice(0, 8).map((m) => <li key={m}>{m}</li>)}</ul></Alert></div>}
        <Field label="Note for the reviewer" htmlFor="sb-n" optional><TextInput id="sb-n" value={note} onChange={(x) => setNote(x.target.value)} placeholder="What changed, or anything to check" /></Field>
      </Modal>
    </EditorFrame>
  );
}

/* ======================= 27 · Exam preview (candidate view) ======================= */
type Ans = Record<string, string>;
export function ExamPreview({ id }: { id?: string }) {
  const { examById, go, questions, update, editBlock, toast } = useEm();
  const e = examById(id);
  const [stage, setStage] = useState<'intro' | 'instructions' | 'exam'>('intro');
  const [idx, setIdx] = useState(0);
  const [flag, setFlag] = useState<string[]>([]);
  const [ans, setAns] = useState<Ans>({});
  const [ack, setAck] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!e) return <EmptyState icon="clipboard" title="Examination not found" />;
  const c = ecur(e).cfg; const t = totals(c);
  const items = isBlueprintExam(c) && c.basic.type !== 'random' ? previewItems(c, questions, e.orgId) : c.basic.type === 'random' ? poolCandidates(c, questions).slice(0, Math.max(1, Math.min(c.pool.draw, 12))).map((q) => { const lv = [...q.versions].reverse().find((v) => v.status === 'Published' || v.status === 'Approved')!; return { qid: q.id, v: lv.v, sectionId: c.sections[0].id, marks: lv.meta.marks }; }) : c.items;
  const cur = items[idx]; const q = cur && questions.find((x) => x.id === cur.qid); const ver = q && verOf(q, cur.v);
  const sectionOf = (sid: string) => c.sections.find((s) => s.id === sid);
  const answered = Object.keys(ans).length;
  const submit = () => { if (!editBlock(e)) update(e.id, (x) => ({ ...x, previewed: true })); setConfirm(false); toast({ tone: 'info', title: 'Preview submitted (simulated)', body: 'Sample answers were generated to show the summary. Nothing was recorded.' }); go({ page: 'em', view: 'sim', id: e.id }); };
  return (
    <div>
      <PageHead back={{ label: e.id, onClick: () => go({ page: 'em', view: 'exam', id: e.id }) }} title="Exam preview" meta={<SampleTag label="Preview · not the live exam environment" />} description="A candidate-facing preview of the configured examination. Candidates take the published version in the examination environment." />
      <div className="mx-auto max-w-5xl overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-brand-dark px-4 py-3 text-white"><Icon name="grad-cap" size={18} /><span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.basic.name || 'Untitled examination'}</span>
          {stage === 'exam' && c.rules.timer && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-mono text-[13px]" aria-label="Timer preview"><Icon name="clock" size={14} />{String(Math.floor(c.rules.duration * 0.62)).padStart(2, '0')}:24 left <span className="font-sans text-[11px] text-white/70">(preview, not counting)</span></span>}</div>
        {stage === 'intro' && <div className="p-6 md:p-8">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-brand-dark">{examType(c.basic.type).label}</p><h2 className="mt-1 text-h1 font-semibold">{c.basic.name}</h2><p className="mt-2 max-w-2xl text-[15px] text-ink-2">{c.basic.desc || c.basic.short}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">{([['list', 'Questions', t.questions], ['award', 'Total marks', t.marks], ['clock', 'Duration', c.rules.duration ? fmtMin(c.rules.duration) : 'Untimed'], ['target', 'To pass', c.evaluation.method === 'scaled' ? `${c.evaluation.scalePass}` : c.evaluation.method === 'readiness' ? 'Readiness levels' : `${c.evaluation.passPct}%`]] as [IconName, string, ReactNode][]).map(([i, l, v]) => <div key={l} className="rounded-control border border-line p-3"><Icon name={i} size={16} className="text-brand" /><p className="mt-1 text-[12px] text-ink-3">{l}</p><p className="text-[18px] font-semibold">{v}</p></div>)}</div>
          {c.sections.length > 1 && <><h3 className="mb-2 mt-6 text-[15px] font-semibold">Sections</h3><ol className="space-y-2">{c.sections.map((s, i) => <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-3"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-[12px] font-semibold text-brand-dark">{i + 1}</span><span className="min-w-0 flex-1"><b className="text-[14px] font-medium">{s.name}</b>{s.desc && <span className="block text-[12px] text-ink-3">{s.desc}</span>}</span><span className="text-[13px] tabular text-ink-2">{sectionTotals(c, s.id).questions} questions{sectionTotals(c, s.id).draw ? ' (drawn at random)' : ''}{s.duration ? ` · ${fmtMin(s.duration)}` : ''}</span></li>)}</ol></>}
          <BlueprintCoverage e={e} c={c} />
          {(c.evaluation.method === 'readiness' || (c.evaluation.method === 'hybrid' && c.evaluation.hybrid.readiness)) && <div className="mt-5"><Disclaimer /></div>}
          <Button className="mt-6" rightIcon="arrow-right" onClick={() => setStage('instructions')}>Continue to instructions</Button>
        </div>}
        {stage === 'instructions' && <div className="p-6 md:p-8">
          <h2 className="text-h2 font-semibold">Instructions</h2><p className="mt-2 whitespace-pre-line text-[15px] text-ink-2">{c.basic.instructions || 'No instructions provided.'}</p>
          <ul className="mt-4 list-disc space-y-1 ps-5 text-[14px] text-ink-2"><li>{c.rules.navigation === 'linear' ? 'You can’t go back to a question after moving on.' : 'You can move between questions freely.'}</li>{c.rules.markReview && <li>Use “Mark for review” to flag questions to revisit.</li>}{c.rules.timer && <li>The timer shows the time remaining.{c.rules.autoSubmit ? ' Your answers are submitted automatically when time runs out.' : ''}</li>}{c.scoring.negative && <li>Incorrect answers lose {c.scoring.penalty} marks.</li>}</ul>
          {c.access.acknowledge && <div className="mt-5"><Checkbox checked={ack} onChange={setAck} label="I have read and understood the instructions" /></div>}
          <div className="mt-6 flex gap-2"><Button variant="outline" onClick={() => setStage('intro')}>Back</Button><Button disabled={c.access.acknowledge && !ack} onClick={() => setStage('exam')}>Start preview</Button></div>
        </div>}
        {stage === 'exam' && (items.length ? <div className="grid md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="min-w-0 p-5 md:p-6">
            <p className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3"><span>Question {idx + 1} of {items.length}</span>{c.sections.length > 1 && <span>· {sectionOf(cur.sectionId)?.name}</span>}{isBlueprintExam(c) && (() => { const d = includedDomains(c).find((x) => x.id === itemDomain(c, cur, q).domainId); return d && c.sections.length < 2 ? <span>· {domainLabel(d)}</span> : null; })()}{c.rules.showMarks && <span>· {cur.marks} mark{cur.marks === 1 ? '' : 's'}</span>}{q && <span>· {qtype(q.type).label}</span>}</p>
            {c.rules.sectionInstr && sectionOf(cur.sectionId)?.instructions && (idx === 0 || items[idx - 1].sectionId !== cur.sectionId) && <div className="mt-3"><Alert tone="info" title={sectionOf(cur.sectionId)!.name}>{sectionOf(cur.sectionId)!.instructions}</Alert></div>}
            <div className="mt-4" onClick={(ev) => { if ((ev.target as HTMLElement).closest('input,button,label,textarea,select,[role="option"]')) setAns((a) => ({ ...a, [cur.qid]: 'answered' })); }} onInput={() => setAns((a) => ({ ...a, [cur.qid]: 'answered' }))}>{q && ver ? <QuestionView key={cur.qid} type={q.type} content={ver.content} meta={ver.meta} show={false} /> : <p>Question unavailable.</p>}</div>
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              {c.rules.prevNext && <Button variant="outline" leftIcon="arrow-left" disabled={idx === 0 || c.rules.navigation === 'linear'} onClick={() => setIdx(idx - 1)}>Previous</Button>}
              {c.rules.markReview && <Button variant={flag.includes(cur.qid) ? 'secondary' : 'ghost'} leftIcon="flag" aria-pressed={flag.includes(cur.qid)} onClick={() => setFlag((f) => (f.includes(cur.qid) ? f.filter((x) => x !== cur.qid) : [...f, cur.qid]))}>{flag.includes(cur.qid) ? 'Marked for review' : 'Mark for review'}</Button>}
              <span className="ms-auto" />
              {idx < items.length - 1 ? <Button rightIcon="arrow-right" onClick={() => setIdx(idx + 1)}>Next</Button> : <Button onClick={() => setConfirm(true)}>Submit exam</Button>}
            </div>
          </div>
          <aside aria-label="Question navigation" className="border-t border-line bg-surface-2/60 p-4 md:border-s md:border-t-0">
            <p className="text-[13px] font-medium">Questions</p>
            <div className="mt-2 grid grid-cols-6 gap-1.5 md:grid-cols-5">{items.map((it, i) => <button key={it.qid} type="button" disabled={c.rules.navigation === 'linear' && i < idx} aria-label={`Question ${i + 1}${ans[it.qid] ? ', answered' : ''}${flag.includes(it.qid) ? ', marked for review' : ''}`} aria-current={i === idx} onClick={() => setIdx(i)}
              className={cx('relative h-8 rounded text-[12px] font-medium tabular cursor-pointer disabled:cursor-not-allowed disabled:opacity-40', focusRing, i === idx ? 'bg-brand-dark text-white' : ans[it.qid] ? 'bg-brand-50 text-brand-dark ring-1 ring-brand-200' : 'bg-surface text-ink-2 ring-1 ring-line')}>{i + 1}{flag.includes(it.qid) && <span className="absolute -end-0.5 -top-0.5 h-2 w-2 rounded-full bg-warning" />}</button>)}</div>
            <ul className="mt-3 space-y-1 text-[11px] text-ink-3"><li>{answered} answered</li><li>{flag.length} marked for review</li><li>{items.length - answered} not answered</li></ul>
          </aside>
        </div> : <div className="p-8"><EmptyState icon="list" title="No questions to preview" body="Select questions or configure the pool first." /></div>)}
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit your exam?" icon="check-circle" description={`${answered} of ${items.length} answered · ${flag.length} marked for review.`}
        footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Keep working</Button><Button onClick={submit}>Submit preview</Button></>}>
        {items.length - answered > 0 && <Alert tone="warning" title={`${items.length - answered} questions not answered`}>Unanswered questions score {c.scoring.unanswered === 'zero' ? 'zero' : `−${c.scoring.penalty}`}.</Alert>}
        <p className="mt-3 text-[13px] text-ink-3">This is a preview. Submitting shows a simulated result summary; nothing is recorded.</p>
      </Modal>
    </div>
  );
}

/* ======================= 28 · Simulation summary ======================= */
export function SimSummary({ id }: { id?: string }) {
  const { examById, go, questions } = useEm();
  const e = examById(id);
  if (!e) return <EmptyState icon="clipboard" title="Examination not found" />;
  const c = ecur(e).cfg; const ev = c.evaluation;
  const items = c.basic.type === 'random' ? poolCandidates(c, questions).slice(0, c.pool.draw).map((q, i) => ({ qid: q.id, v: 1, sectionId: c.sections[0].id, marks: 1, i })) : c.items.map((x, i) => ({ ...x, i }));
  const right = (i: number) => (i * 7) % 10 < 7;
  const total = items.reduce((a, b) => a + b.marks, 0);
  const got = items.reduce((a, b) => a + (right(b.i) ? b.marks : 0), 0);
  const pct = total ? Math.round((got / total) * 1000) / 10 : 0;
  const secs = c.sections.map((s) => { const its = items.filter((x) => x.sectionId === s.id); const m = its.reduce((a, b) => a + b.marks, 0); const g = its.reduce((a, b) => a + (right(b.i) ? b.marks : 0), 0); return { s, m, g, p: m ? Math.round((g / m) * 100) : 0 }; });
  const pass = ev.method === 'scaled' ? Math.round(ev.scaleMin + (pct / 100) * (ev.scaleMax - ev.scaleMin)) >= ev.scalePass : pct >= ev.passPct;
  const level = ev.levels.find((l) => pct >= l.min);
  return (
    <div>
      <PageHead back={{ label: 'Back to preview', onClick: () => go({ page: 'em', view: 'preview', id: e.id }) }} title="Simulation summary" meta={<Badge tone="warning">Simulated result</Badge>} description="Sample answers were generated so you can check how results, section performance and feedback will look. These are not candidate results."
        actions={<><Button variant="outline" onClick={() => go({ page: 'em', view: 'preview', id: e.id })}>Run preview again</Button><Button onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'validate' } })}>Continue to validation</Button></>} />
      <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Panel title="Sample score">
          <p className="text-[44px] font-semibold leading-none tabular">{ev.method === 'scaled' ? Math.round(ev.scaleMin + (pct / 100) * (ev.scaleMax - ev.scaleMin)) : `${pct}%`}</p>
          <p className="mt-1 text-[14px] text-ink-2">{got} of {total} marks · {evalMethod(ev.method).label}</p>
          {ev.method === 'readiness' ? <div className="mt-3 rounded-control bg-brand-50 p-3"><p className="text-[12px] uppercase tracking-wide text-brand-dark">Readiness indicator</p><p className="text-[18px] font-semibold">{level?.label}</p></div>
            : <div className={cx('mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[14px] font-semibold', pass ? 'bg-success-50 text-success-700' : 'bg-error-50 text-error-700')}><Icon name={pass ? 'check-circle' : 'x-circle'} size={16} />{pass ? 'Pass' : 'Not yet'}</div>}
          <p className="mt-3 text-[12px] text-ink-3">Simulated with sample answers.</p>
        </Panel>
        <Panel title="Section performance">
          <ul className="space-y-3">{secs.map((x) => <li key={x.s.id}><div className="flex justify-between text-[14px]"><span>{x.s.name}</span><span className="tabular">{x.g}/{x.m} · {x.p}%</span></div><div className="mt-1 h-2 rounded-full bg-surface-2"><span className="block h-full rounded-full bg-brand" style={{ width: `${x.p}%` }} /></div>{ev.sectionPass[x.s.id] ? <p className={cx('mt-0.5 text-[12px]', x.p >= ev.sectionPass[x.s.id] ? 'text-success-700' : 'text-error')}>Section requirement {ev.sectionPass[x.s.id]}% · {x.p >= ev.sectionPass[x.s.id] ? 'met' : 'not met'}</p> : null}</li>)}</ul>
        </Panel>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel title="Evaluation breakdown">
          <dl className="space-y-1.5 text-[14px]">{([['Method', evalMethod(ev.method).label], ['Correct answers', `${items.filter((x) => right(x.i)).length} of ${items.length}`], ['Negative marking', c.scoring.negative ? `−${c.scoring.penalty} per wrong answer` : 'Off'], ['Pass threshold', ev.method === 'scaled' ? `${ev.scalePass} on ${ev.scaleMin}–${ev.scaleMax}` : ev.method === 'readiness' ? 'Readiness levels' : `${ev.passPct}%`], ['Manual evaluation', ['rubric', 'hybrid'].includes(ev.method) ? 'Pending evaluator marking in a real attempt' : 'Not needed']] as [string, string][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line pb-1.5 last:border-0"><dt className="text-ink-3">{k}</dt><dd className="text-end">{v}</dd></div>)}</dl>
        </Panel>
        <Panel title="Feedback preview">
          <p className="text-[14px]">{ev.method === 'readiness' ? level?.feedback : pass ? 'You met the passing standard for this practice exam.' : 'You haven’t reached the passing standard yet.'}</p>
          <p className="mt-2 text-[14px] text-ink-2">{ev.method === 'readiness' ? level?.recommendation : `Focus next on ${secs.slice().sort((a, b) => a.p - b.p)[0]?.s.name ?? 'your weakest area'}.`}</p>
          {(ev.method === 'readiness' || (ev.method === 'hybrid' && ev.hybrid.readiness)) && <p className="mt-3 text-[12px] text-ink-3">{READINESS_DISCLAIMER}</p>}
          <p className="mt-3 text-[12px] text-ink-3">Simulated feedback · no candidate saw this.</p>
        </Panel>
      </div>
      <Panel title="Sample answers" className="mt-4" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead className="bg-surface-2 text-[12px] uppercase tracking-wide text-ink-3"><tr><th className="px-4 py-2 text-start">#</th><th className="px-3 py-2 text-start">Question</th><th className="px-3 py-2 text-start">Section</th><th className="px-3 py-2 text-start">Sample answer</th><th className="px-3 py-2 text-end">Marks</th></tr></thead>
          <tbody>{items.slice(0, 12).map((x) => <tr key={x.qid} className="border-t border-line"><td className="px-4 py-2 tabular text-ink-3">{x.i + 1}</td><td className="px-3 py-2 font-mono text-[12px]">{x.qid}</td><td className="px-3 py-2 text-[13px]">{c.sections.find((s) => s.id === x.sectionId)?.name}</td><td className="px-3 py-2">{right(x.i) ? <Badge tone="success">Correct</Badge> : <Badge tone="error">Incorrect</Badge>}</td><td className="px-3 py-2 text-end tabular">{right(x.i) ? x.marks : 0}/{x.marks}</td></tr>)}</tbody></table>
          {items.length > 12 && <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">{items.length - 12} more sample answers not shown.</p>}</div>
      </Panel>
    </div>
  );
}
export { fmtDT };
