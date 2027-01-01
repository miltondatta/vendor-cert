/* A version's exam configuration, domains, objectives and sections: read-only (also in the Academy workspace) and editable. */
import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, EmptyState, Field, IconButton, MultiSelect, Select, TextInput, Textarea } from '@/components/ui';
import { DL, Panel } from '@/features/admin/core/kit';
import { apiPatch } from '@/services/auth/apiClient';
import {
  EXAM_DETAIL_LABEL, FIELD_STATE_LABEL, ORIGIN_LABEL, QUESTION_TYPE_LABEL,
  type SubTopic, type TemplateDomain, type TemplateSection, type TemplateVersionDetail, type TplFieldState, type VersionContent,
} from './kit';

export type FieldOrigins = Record<string, { state: TplFieldState; origin: string; verification?: string; verifiedOn?: string | null }>;

const yesNo = (v: boolean | null) => (v === null ? null : v ? 'Yes' : 'No');
export const weightText = (d: Pick<TemplateDomain, 'weightPct' | 'weightMinPct' | 'weightMaxPct'>) =>
  d.weightPct != null ? `${Number(d.weightPct)}%` : d.weightMinPct != null || d.weightMaxPct != null ? `${Number(d.weightMinPct ?? 0)}–${Number(d.weightMaxPct ?? 100)}%` : 'No weight stated';

/** Whether a value is official is always said next to it. */
export function OriginBadge({ field }: { field?: FieldOrigins[string] }) {
  if (!field) return <Badge tone="warning">Origin not declared</Badge>;
  if (field.verification === 'conflict') return <Badge tone="warning">Sources conflict</Badge>;
  if (field.state !== 'known') return <Badge tone="neutral">{FIELD_STATE_LABEL[field.state] ?? field.state}</Badge>;
  const official = field.origin === 'official_source';
  if (official && field.verification !== 'verified') return <Badge tone="warning">Official source, not verified yet</Badge>;
  if (field.origin === 'ai_extracted') return field.verification === 'verified' ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Unverified</Badge>;
  return <Badge tone={official ? 'success' : 'info'}>{official ? 'Verified against an official source' : ORIGIN_LABEL[field.origin] ?? field.origin}</Badge>;
}

function configuration(v: VersionContent): [path: string, label: string, value: ReactNode][] {
  const score = v.passingScore != null ? `${Number(v.passingScore)} ${v.passingScoreUnit ?? ''}`.trim() : null;
  return [
    ['totalQuestions', 'Total questions', v.totalQuestions], ['totalMarks', 'Total marks', v.totalMarks],
    ['minQuestions', 'Minimum questions', v.minQuestions], ['maxQuestions', 'Maximum questions', v.maxQuestions],
    ['scoredQuestions', 'Scored questions', v.scoredQuestions], ['unscoredQuestions', 'Unscored questions', v.unscoredQuestions],
    ['durationMinutes', 'Duration', v.durationMinutes != null ? `${v.durationMinutes} minutes` : null], ['passingScore', 'Passing score', score],
    ['scoringMethod', 'Scoring method', v.scoringMethod], ['questionTypes', 'Question types', v.questionTypes.map((t) => QUESTION_TYPE_LABEL[t] ?? t).join(', ') || null],
    ['negativeMarkingEnabled', 'Negative marking', v.negativeMarkingEnabled && v.negativeMarkingFraction != null ? `Yes, ${Number(v.negativeMarkingFraction)} of a question’s mark` : yesNo(v.negativeMarkingEnabled)],
    ['partialCreditAllowed', 'Partial credit', yesNo(v.partialCreditAllowed)], ['deliveryMode', 'Delivery', v.deliveryMode],
    ['languages', 'Languages', v.languages.join(', ') || null], ['navigationMode', 'Navigation', v.navigationMode], ['allowBreaks', 'Breaks', yesNo(v.allowBreaks)],
  ];
}

export function StructureView({ version, domains, sections, fields }: { version: VersionContent; domains: TemplateDomain[]; sections: TemplateSection[]; fields: FieldOrigins }) {
  const rows = [...configuration(version), ...(sections.length ? [] : [['sections', 'Number of sections', version.sectionCount] as [string, string, ReactNode]])].filter(([path, , value]) => value != null || fields[path]);
  const details = Object.entries(EXAM_DETAIL_LABEL).filter(([path]) => version.examDetails?.[path] || fields[path]);
  return (
    <div className="flex flex-col gap-5">
      <Panel title="Exam configuration">
        {rows.length === 0 ? <p className="text-[13px] text-ink-3">Nothing recorded yet.</p> : (
          <DL rows={rows.map(([path, label, value]) => [label, <span key={path} className="flex flex-wrap items-center gap-2">{value !== null && <span>{value}</span>}<OriginBadge field={fields[path]} /></span>])} />
        )}
      </Panel>
      {details.length > 0 && (
        <Panel title="Rules and candidate information" pad={false}>
          <dl className="divide-y divide-line">{details.map(([path, label]) => (
            <div key={path} className="px-5 py-3 text-[13px]">
              <dt className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{label}</span><OriginBadge field={fields[path]} /></dt>
              {version.examDetails?.[path] && <dd className="mt-1 whitespace-pre-line text-ink-2">{version.examDetails[path]}</dd>}
            </div>
          ))}</dl>
        </Panel>
      )}
      <Panel title="Domains and objectives" pad={false} actions={domains.length > 0 && <OriginBadge field={fields.domains} />}>
        {domains.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No domains recorded.</p> : (
          <ol className="divide-y divide-line">{domains.map((d) => (
            <li key={d.id} className="px-5 py-3 text-[13px]">
              <div className="flex items-start gap-3"><span className="min-w-0 flex-1 font-semibold text-ink">{d.code && `${d.code} · `}{d.name}</span><span className="tabular text-ink-2">{weightText(d)}</span></div>
              {d.description && <p className="mt-1 text-ink-2">{d.description}</p>}
              {d.officialQuestionCount != null && <p className="mt-1 text-ink-3">{d.officialQuestionCount} questions</p>}
              {d.suggestedMockCount != null && <p className="mt-1 text-ink-3">{d.suggestedMockCount} questions suggested for a practice exam, not an official number</p>}
              {d.topics.length > 0 && <TopicList topics={d.topics} />}
            </li>
          ))}</ol>
        )}
      </Panel>
      {sections.length > 0 && (
        <Panel title="Sections" pad={false} actions={<OriginBadge field={fields.sections} />}>
          <ol className="divide-y divide-line">{sections.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]"><span className="min-w-0 flex-1 font-medium text-ink">{s.name}</span>
              <span className="text-ink-3">{[s.questionCount != null && `${s.questionCount} questions`, s.durationMinutes != null && `${s.durationMinutes} minutes`].filter(Boolean).join(' · ') || 'No size stated'}</span></li>
          ))}</ol>
        </Panel>
      )}
    </div>
  );
}
const TopicList = ({ topics }: { topics: (SubTopic & { children?: SubTopic[] })[] }) => (
  <ul className="mt-2 list-disc space-y-1 ps-5 text-ink-2">{topics.map((t, i) => (
    <li key={t.id ?? i}>{t.code && <span className="text-ink-3">{t.code} </span>}{t.title}{t.description && <p className="text-[12px] text-ink-3">{t.description}</p>}{!!t.children?.length && <TopicList topics={t.children} />}</li>
  ))}</ul>
);

/* ---------------- editor ---------------- */
type Text = Record<string, string>;
type EditTopic = { code: string; title: string; description: string; children: EditTopic[] };
type EditDomain = { domainKey: string; suggestedMockCount: number | null; code: string; name: string; description: string; weightPct: string; weightMinPct: string; weightMaxPct: string; officialQuestionCount: string; topics: EditTopic[] };

const text = (v: unknown) => (v == null ? '' : String(v));
const num = (v: string) => (v.trim() === '' ? null : Number(v));
const str = (v: string) => v.trim() || null;
const flag = (v: string) => (v === '' ? null : v === 'yes');
const flagText = (v: boolean | null) => (v === null ? '' : v ? 'yes' : 'no');
const FLAG = [{ value: '', label: 'Not stated' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
const NUMBERS = ['totalQuestions', 'totalMarks', 'minQuestions', 'maxQuestions', 'scoredQuestions', 'unscoredQuestions', 'durationMinutes', 'sectionCount', 'passingScore', 'negativeMarkingFraction'] as const;
const TEXTS = ['passingScoreUnit', 'scoringMethod', 'deliveryMode', 'navigationMode', 'changeSummary'] as const;
const FLAGS = ['negativeMarkingEnabled', 'partialCreditAllowed', 'allowBreaks'] as const;

const editTopic = (t: SubTopic & { children?: SubTopic[] }): EditTopic => ({ code: text(t.code), title: t.title, description: text(t.description), children: (t.children ?? []).map(editTopic) });
const newTopic = (): EditTopic => ({ code: '', title: '', description: '', children: [] });
const topicBody = (t: EditTopic, order: number) => ({ code: str(t.code), title: t.title.trim(), description: str(t.description), order });
/** A key no domain of this version has: questions stay mapped by it, so it never changes afterwards. */
export const nextKey = (used: string[]) => { let n = used.length + 1; while (used.includes(`domain-${n}`)) n++; return `domain-${n}`; };

/** Everything in the form, as the backend expects it; an emptied value is sent as null, which clears it. */
export function structureBody(cfg: Text, questionTypes: string[], domains: EditDomain[], sections: Text[], details: Text = {}) {
  return {
    examDetails: Object.fromEntries(Object.keys(EXAM_DETAIL_LABEL).map((k) => [k, str(details[k] ?? '')])),
    ...Object.fromEntries(NUMBERS.map((k) => [k, num(cfg[k]!)])), ...Object.fromEntries(TEXTS.map((k) => [k, str(cfg[k]!)])), ...Object.fromEntries(FLAGS.map((k) => [k, flag(cfg[k]!)])),
    languages: cfg.languages!.split(',').map((x) => x.trim()).filter(Boolean),
    questionTypes,
    domains: domains.map((d, order) => ({
      domainKey: d.domainKey, code: str(d.code), name: d.name.trim(), description: str(d.description), order,
      weightPct: num(d.weightPct), weightMinPct: num(d.weightMinPct), weightMaxPct: num(d.weightMaxPct), officialQuestionCount: num(d.officialQuestionCount), suggestedMockCount: d.suggestedMockCount,
      topics: d.topics.map((t, i) => ({ ...topicBody(t, i), children: t.children.map(topicBody) })),
    })),
    sections: sections.map((s, order) => ({ name: s.name!.trim(), order, durationMinutes: num(s.durationMinutes!), questionCount: num(s.questionCount!) })),
  };
}
export const editDomain = (d: TemplateDomain): EditDomain => ({
  domainKey: d.domainKey, suggestedMockCount: d.suggestedMockCount, code: text(d.code), name: d.name, description: text(d.description), weightPct: text(d.weightPct), weightMinPct: text(d.weightMinPct),
  weightMaxPct: text(d.weightMaxPct), officialQuestionCount: text(d.officialQuestionCount), topics: d.topics.map(editTopic),
});
export const editConfiguration = (v: Omit<EditableVersion, 'domains' | 'sections'>): Text => ({
  ...Object.fromEntries([...NUMBERS, ...TEXTS].map((k) => [k, text(v[k])])), ...Object.fromEntries(FLAGS.map((k) => [k, flagText(v[k])])), languages: v.languages.join(', '),
});

/** What the editor needs of a version. */
type EditableVersion = VersionContent & Pick<TemplateVersionDetail, 'id' | 'status' | 'revisionCounter' | 'changeSummary' | 'domains' | 'sections'>;
/** `own`: a template of an Academy. It has no evidence, and only suggests numbers of questions. */
export function StructureEditor({ version, base, token, onSaved, own }: { version: EditableVersion; base: string; token: string; onSaved: () => void; own?: boolean }) {
  const [cfg, setCfg] = useState<Text>(() => editConfiguration(version));
  const [types, setTypes] = useState(version.questionTypes);
  const [details, setDetails] = useState<Text>(() => ({ ...version.examDetails }));
  const [domains, setDomains] = useState(() => version.domains.map(editDomain));
  const [sections, setSections] = useState<Text[]>(() => version.sections.map((s) => ({ name: s.name, durationMinutes: text(s.durationMinutes), questionCount: text(s.questionCount) })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patchDomain = (i: number, change: Partial<EditDomain>) => setDomains((all) => all.map((d, k) => (k === i ? { ...d, ...change } : d)));
  const save = async () => {
    if (domains.some((d) => !d.name.trim() || d.topics.some((t) => !t.title.trim() || t.children.some((c) => !c.title.trim()))) || sections.some((s) => !s.name!.trim())) {
      setError('Give every domain, objective and section a name, or remove it.'); return;
    }
    setSaving(true); setError(null);
    try {
      await apiPatch(`${base}/versions/${version.id}`, token, { revision: version.revisionCounter, ...structureBody(cfg, types, domains, sections, details) });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'The changes could not be saved.'); } finally { setSaving(false); }
  };
  const input = (key: string, label: string, hint?: string, type = 'number') => (
    <Field key={key} label={label} htmlFor={`cf-${key}`} hint={hint}><TextInput id={`cf-${key}`} type={type} min={0} step="any" value={cfg[key]} onChange={(e) => setCfg({ ...cfg, [key]: e.target.value })} /></Field>
  );
  const yesNoSelect = (key: string, label: string) => (
    <Field key={key} label={label} htmlFor={`cf-${key}`}><Select id={`cf-${key}`} options={FLAG} value={cfg[key]!} onChange={(v) => setCfg({ ...cfg, [key]: v })} /></Field>
  );

  return (
    <div className="flex flex-col gap-5">
      {version.status === 'changes_requested' && <Alert tone="info" title="Saving reopens this version as a draft">Submit it again when it is ready.</Alert>}
      <Panel title="Exam configuration">
        <p className="mb-4 text-[13px] text-ink-3">{own ? 'Leave a value empty when it isn’t decided. Whatever you change is marked as your Academy’s own.' : 'Leave a value empty when it isn’t known. On the Evidence tab, say where each value comes from or why it is missing.'}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {input('totalQuestions', 'Total questions')}{input('minQuestions', 'Minimum questions')}{input('maxQuestions', 'Maximum questions')}
          {input('scoredQuestions', 'Scored questions')}{input('unscoredQuestions', 'Unscored questions')}{input('totalMarks', 'Total marks')}
          {input('durationMinutes', 'Duration (minutes)')}{input('sectionCount', 'Number of sections')}{input('passingScore', 'Passing score')}{input('passingScoreUnit', 'Passing score unit', 'For example percent or scaled.', 'text')}
          {input('scoringMethod', 'Scoring method', undefined, 'text')}{input('deliveryMode', 'Delivery', undefined, 'text')}{input('navigationMode', 'Navigation', undefined, 'text')}
          {input('languages', 'Languages', 'Separated by commas.', 'text')}{yesNoSelect('allowBreaks', 'Breaks')}{yesNoSelect('partialCreditAllowed', 'Partial credit')}
          {yesNoSelect('negativeMarkingEnabled', 'Negative marking')}{input('negativeMarkingFraction', 'Negative marking fraction', 'Between 0 and 1.')}
          <Field label="Question types" htmlFor="cf-types"><MultiSelect id="cf-types" options={Object.entries(QUESTION_TYPE_LABEL).map(([value, label]) => ({ value, label }))} value={types} onChange={setTypes} /></Field>
        </div>
      </Panel>
      <Panel title="Rules and candidate information">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{Object.entries(EXAM_DETAIL_LABEL).map(([key, label]) => (
          <Field key={key} label={label} htmlFor={`cd-${key}`} optional><Textarea id={`cd-${key}`} rows={2} maxLength={2000} value={details[key] ?? ''} onChange={(e) => setDetails({ ...details, [key]: e.target.value })} /></Field>
        ))}</div>
      </Panel>
      <Panel title="Domains and objectives" pad={false} actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => setDomains((all) => [...all, { domainKey: nextKey(all.map((d) => d.domainKey)), suggestedMockCount: null, code: '', name: '', description: '', weightPct: '', weightMinPct: '', weightMaxPct: '', officialQuestionCount: '', topics: [] }])}>Add domain</Button>}>
        {domains.length === 0 ? <EmptyState icon="target" title="No domains yet" body={own ? 'Add them if the examination is divided by subject. Their names must match the domains of your questions.' : 'A template needs at least one domain before it can be submitted.'} /> : (
          <ol className="divide-y divide-line">{domains.map((d, i) => (
            <li key={d.domainKey} className="flex flex-col gap-3 px-5 py-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <TextInput aria-label="Domain code" placeholder="Code" value={d.code} onChange={(e) => patchDomain(i, { code: e.target.value })} />
                <TextInput aria-label="Domain name" className="sm:col-span-5" placeholder="Domain name" value={d.name} onChange={(e) => patchDomain(i, { name: e.target.value })} />
                <TextInput aria-label="Weight in percent" type="number" min={0} max={100} step="any" placeholder="Weight %" value={d.weightPct} onChange={(e) => patchDomain(i, { weightPct: e.target.value })} />
                <TextInput aria-label="Minimum weight in percent" type="number" min={0} max={100} step="any" placeholder="or min %" value={d.weightMinPct} onChange={(e) => patchDomain(i, { weightMinPct: e.target.value })} />
                <TextInput aria-label="Maximum weight in percent" type="number" min={0} max={100} step="any" placeholder="max %" value={d.weightMaxPct} onChange={(e) => patchDomain(i, { weightMaxPct: e.target.value })} />
                {own ? <TextInput aria-label="Suggested number of questions" type="number" min={0} placeholder="Questions" value={text(d.suggestedMockCount)} onChange={(e) => patchDomain(i, { suggestedMockCount: num(e.target.value) })} />
                  : <TextInput aria-label="Number of questions" type="number" min={0} placeholder="Questions" value={d.officialQuestionCount} onChange={(e) => patchDomain(i, { officialQuestionCount: e.target.value })} />}
                <div className="col-span-2 flex justify-end gap-1">
                  <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => setDomains((all) => { const next = [...all]; [next[i - 1], next[i]] = [next[i]!, next[i - 1]!]; return next; })}>Move up</Button>
                  <Button size="sm" variant="ghost" leftIcon="trash" onClick={() => setDomains((all) => all.filter((_, k) => k !== i))}>Remove</Button>
                </div>
              </div>
              <Textarea aria-label="Domain description" rows={2} placeholder="Description (optional)" value={d.description} onChange={(e) => patchDomain(i, { description: e.target.value })} />
              <TopicEditor topics={d.topics} onChange={(topics) => patchDomain(i, { topics })} what="objective" />
            </li>
          ))}</ol>
        )}
      </Panel>
      <Panel title="Sections" pad={false} actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => setSections((all) => [...all, { name: '', durationMinutes: '', questionCount: '' }])}>Add section</Button>}>
        {sections.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No sections. Add them only if the exam is divided into sections.</p> : (
          <ol className="divide-y divide-line">{sections.map((s, i) => (
            <li key={i} className="grid grid-cols-2 items-center gap-2 px-5 py-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
              {([['name', 'Section name'], ['questionCount', 'Questions'], ['durationMinutes', 'Minutes']] as const).map(([k, label]) => (
                <TextInput key={k} aria-label={label} placeholder={label} type={k === 'name' ? 'text' : 'number'} min={0} value={s[k]} onChange={(e) => setSections((all) => all.map((x, n) => (n === i ? { ...x, [k]: e.target.value } : x)))} />
              ))}
              <Button size="sm" variant="ghost" leftIcon="trash" onClick={() => setSections((all) => all.filter((_, k) => k !== i))}>Remove</Button>
            </li>
          ))}</ol>
        )}
      </Panel>
      <Panel title="About this version"><Field label="What changed" htmlFor="cf-change" hint={own ? 'Your colleagues see this next to the version.' : 'Academies see this once the version is published.'}><Textarea id="cf-change" rows={2} maxLength={2000} value={cfg.changeSummary} onChange={(e) => setCfg({ ...cfg, changeSummary: e.target.value })} /></Field></Panel>
      {error && <Alert tone="error" title="Not saved">{error}</Alert>}
      <div><Button onClick={save} loading={saving}>Save structure</Button></div>
    </div>
  );
}

function TopicEditor({ topics, onChange, what }: { topics: EditTopic[]; onChange: (t: EditTopic[]) => void; what: 'objective' | 'sub-objective' }) {
  const patch = (i: number, change: Partial<EditTopic>) => onChange(topics.map((t, k) => (k === i ? { ...t, ...change } : t)));
  return (
    <div className="flex flex-col gap-2 border-s-2 border-line ps-3">
      {topics.map((t, i) => (
        <div key={i} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <TextInput aria-label={`Code of ${what}`} className="w-24 shrink-0" placeholder="Code" value={t.code} onChange={(e) => patch(i, { code: e.target.value })} />
            <TextInput aria-label={`Title of ${what}`} placeholder={what === 'objective' ? 'Objective' : 'Sub-objective'} value={t.title} onChange={(e) => patch(i, { title: e.target.value })} />
            <IconButton icon="trash" size="sm" label={`Remove ${what}`} onClick={() => onChange(topics.filter((_, k) => k !== i))} />
          </div>
          {what === 'objective' && <TopicEditor topics={t.children} onChange={(children) => patch(i, { children })} what="sub-objective" />}
        </div>
      ))}
      <div><Button size="sm" variant="ghost" leftIcon="plus" onClick={() => onChange([...topics, newTopic()])}>Add {what}</Button></div>
    </div>
  );
}
