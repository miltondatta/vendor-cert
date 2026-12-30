/* The settings of one examination version, for creating and for editing. */
import { Alert, Button, Checkbox, Field, IconButton, RadioGroup, TextInput, Textarea } from '@/components/ui';
import { Panel } from '@/features/vendor/organization/kit';
import type { Errors, Method, Options, SettingsForm } from '@/features/academy-exams/api';

/** Used until the backend's own list has arrived, and for people who may not read it. Never longer than the backend's. */
const METHODS: Options['evaluationMethods'] = [
  { value: 'simple_pass_fail', label: 'Pass or fail on the total score', description: 'All marks are added up and compared with the pass mark.' },
  { value: 'weighted_domain', label: 'Weighted by domain', description: 'Each domain gives a percentage. The final percentage combines them by the weight of each domain.' },
];
type Props = { f: SettingsForm; set: (f: SettingsForm) => void; errors: Errors; methods?: Options['evaluationMethods']; locked?: boolean; /** Totals that follow from the domains and are not entered here. */ fixed?: readonly string[] };
export function SettingsFields({ f, set, errors, methods = METHODS, locked, fixed = [] }: Props) {
  const input = (k: 'totalQuestions' | 'totalMarks' | 'totalDurationMinutes' | 'passingThreshold' | 'maxAttempts' | 'negativeMarkingFraction', step = '1') =>
    <TextInput id={`s-${k}`} type="number" min={0} step={step} disabled={fixed.includes(k)} invalid={!!errors[k]} value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} />;
  const date = (k: 'availabilityStart' | 'availabilityEnd' | 'enrollmentDeadline') =>
    <TextInput id={`s-${k}`} type="datetime-local" invalid={!!errors[k]} value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} />;
  const weights = f.weights.reduce((sum, w) => sum + (Number(w.weight) || 0), 0);
  return (
    <>
      <Panel title="Size and pass mark"><div className="grid gap-4 md:grid-cols-3">
        <Field label="Questions" htmlFor="s-totalQuestions" required error={errors.totalQuestions}>{input('totalQuestions')}</Field>
        <Field label="Total marks" htmlFor="s-totalMarks" required error={errors.totalMarks}>{input('totalMarks', '0.5')}</Field>
        <Field label="Duration in minutes" htmlFor="s-totalDurationMinutes" required error={errors.totalDurationMinutes}>{input('totalDurationMinutes')}</Field>
        <Field label="Pass mark" htmlFor="s-passingThreshold" required error={errors.passingThreshold}>{input('passingThreshold', '0.5')}</Field>
        <Field label="Pass mark is given" className="md:col-span-2"><RadioGroup name="s-unit" inline disabled={locked} value={f.passingThresholdType} onChange={(v) => set({ ...f, passingThresholdType: v as SettingsForm['passingThresholdType'] })} options={[{ value: 'percentage', label: 'in percent' }, { value: 'marks', label: 'in marks' }]} /></Field>
      </div></Panel>
      <Panel title="How it is evaluated"><div className="space-y-5">
        <RadioGroup name="s-method" disabled={locked} value={f.evaluationMethod} onChange={(v) => set({ ...f, evaluationMethod: v as Method })} options={methods.map((m) => ({ value: m.value, label: m.label, hint: m.description }))} />
        {f.evaluationMethod === 'weighted_domain' && <Field label="Domains and their weights" required error={errors.weights} hint="Use the domains exactly as they are written on the questions. Each needs at least one question.">
          <div className="space-y-2">{f.weights.map((w, i) => { const change = (next: Partial<typeof w>) => set({ ...f, weights: f.weights.map((x, j) => (j === i ? { ...x, ...next } : x)) }); return (
            <div key={i} className="flex items-center gap-2"><TextInput aria-label={`Domain ${i + 1}`} placeholder="Domain" value={w.domain} onChange={(e) => change({ domain: e.target.value })} /><div className="w-28 shrink-0"><TextInput aria-label={`Weight of domain ${i + 1} in percent`} type="number" min={0} value={w.weight} rightSlot={<span className="text-[13px] text-ink-3">%</span>} onChange={(e) => change({ weight: e.target.value })} /></div>{!locked && <IconButton icon="trash" label={`Remove domain ${i + 1}`} onClick={() => set({ ...f, weights: f.weights.filter((_, j) => j !== i) })} />}</div>); })}
            <div className="flex items-center justify-between">{!locked && <Button size="sm" variant="outline" leftIcon="plus" onClick={() => set({ ...f, weights: [...f.weights, { domain: '', weight: '' }] })}>Add domain</Button>}<span className="text-[13px] text-ink-3">Together {Math.round(weights * 100) / 100}% of 100%</span></div></div></Field>}
        <div><Checkbox disabled={locked} checked={f.allowPartialCredit} onChange={(v) => set({ ...f, allowPartialCredit: v })} label="Give part of the marks for a partly correct answer" /></div>
        <div><Checkbox disabled={locked} checked={f.negativeMarkingEnabled} onChange={(v) => set({ ...f, negativeMarkingEnabled: v })} label="Take marks away for a wrong answer" /></div>
        {f.negativeMarkingEnabled && <div className="max-w-xs"><Field label="Part of the question’s marks" htmlFor="s-negativeMarkingFraction" required error={errors.negativeMarkingFraction} hint="0.25 takes away a quarter.">{input('negativeMarkingFraction', '0.05')}</Field></div>}
      </div></Panel>
      <Panel title="Attempts and order"><div className="space-y-4">
        <div className="max-w-xs"><Field label="Attempts per candidate" htmlFor="s-maxAttempts" optional error={errors.maxAttempts} hint="Empty means no limit.">{input('maxAttempts')}</Field></div>
        <div><Checkbox disabled={locked} checked={f.randomizeQuestionOrder} onChange={(v) => set({ ...f, randomizeQuestionOrder: v })} label="Show the questions in a different order to each candidate" /></div>
        <div><Checkbox disabled={locked} checked={f.randomizeOptionOrder} onChange={(v) => set({ ...f, randomizeOptionOrder: v })} label="Show the options in a different order to each candidate" /></div>
      </div></Panel>
      <Panel title="Dates"><div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Start" htmlFor="s-availabilityStart" optional error={errors.availabilityStart} hint="Empty: available once published.">{date('availabilityStart')}</Field>
          <Field label="End" htmlFor="s-availabilityEnd" optional error={errors.availabilityEnd} hint="Empty means no end.">{date('availabilityEnd')}</Field>
          <Field label="Enrolment deadline" htmlFor="s-enrollmentDeadline" optional error={errors.enrollmentDeadline}>{date('enrollmentDeadline')}</Field>
        </div>
        {f.enrollmentDeadline && <Alert tone="info" title="The deadline is recorded, not enforced yet">Enrolment itself does not check it at the moment. The start and end are enforced.</Alert>}
      </div></Panel>
      <Panel title="Instructions"><Field label="Shown to candidates before they start" htmlFor="s-instructions" optional><Textarea id="s-instructions" rows={5} maxLength={5000} value={f.instructions} onChange={(e) => set({ ...f, instructions: e.target.value })} /></Field></Panel>
    </>
  );
}
