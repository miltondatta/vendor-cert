/* Official templates inside the Academy's examinations: choosing one published version, what it sets, and what an examination keeps of it. */
import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, EmptyState, Field, Modal, Pagination, RadioGroup, SearchField, Select, type Tone } from '@/components/ui';
import { loadState } from '@/features/organization-members/MembersModule';
import { useDebounced } from '@/features/organization-members/api';
import { PublishedTemplateContent, TemplateRows, examOf, type PublishedTemplate, type TemplateRow } from '@/features/vendor/examinations/officialTemplates';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { ApiError } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { EVALUATION, emptySettings, num, passMark, settingsBody, when, type Method, type Num, type Paginated, type SettingsForm } from '@/features/academy-exams/api';
import { Facts, Table, query, type Academy } from '@/features/academy-exams/common';

const PAGE = 20;
type Choice = { id: string; name: string };
type Filters = { authorities: Choice[]; certifications: Choice[]; categories: Choice[]; domains: string[] };
type Selectable = { id: string; versionNumber: number; label: string | null; effectiveFrom: string | null; effectiveTo: string | null; selectable: boolean; notSelectableReason: string | null };
export type SelectableTemplate = PublishedTemplate & { versions: Selectable[] };

export type Origin = 'official' | 'platform' | 'academy';
type TemplateSettings = Partial<{
  totalQuestions: number; totalMarks: number; totalDurationMinutes: number; passingThreshold: number; passingThresholdType: 'marks' | 'percentage'; evaluationMethod: Method;
  domainWeights: Record<string, number>; allowPartialCredit: boolean; negativeMarkingEnabled: boolean; negativeMarkingFraction: number | null;
}>;
export type Skipped = { label: string; value: string | null; reason: string };
/** What a draft from one template version starts with. */
export type TemplatePlan = { template: PublishedTemplate & { certificationId: string }; settings: TemplateSettings; origins: Record<string, Origin>; notTransferred: Skipped[]; missing: { key: string; label: string }[] };
export type SettingRow = { key: string; label: string; value: string; templateValue: string | null; templateNote?: string; origin: Origin };
type OfficialSource = { templateId: string; title: string; versionId: string; versionNumber: number; currentStatus: string | null };
export type LinkedTemplate = { linked: false } | { linked: true; templateId: string; templateVersionId: string; takenAt: string; currentStatus: string | null; official?: OfficialSource | null; template: PublishedTemplate; settings: SettingRow[]; notTransferred: Skipped[] };

/* ---------------- choosing ---------------- */
export function TemplatePicker({ a, id }: { a: Academy; id?: string }) {
  const toList = () => a.go({ page: 'em', view: 'new', filter: { from: 'template' } });
  return id ? <VersionChoice key={id} a={a} id={id} back={{ label: 'Choose another template', onClick: toList }} /> : <TemplateList a={a} />;
}
function TemplateList({ a }: { a: Academy }) {
  const path = `${a.path}/exam-templates`;
  const [f, setF] = useState({ q: '', authorityId: '', certificationId: '', categoryId: '', domain: '', page: 1 });
  const change = (next: Partial<typeof f>) => setF({ ...f, page: 1, ...next });
  const filters = useApi<Filters>(`${path}/filters`);
  const list = useApi<Paginated<TemplateRow>>(`${path}?${query({ ...f, q: useDebounced(f.q.trim()), pageSize: PAGE })}`);
  const filtered = !!(f.q || f.authorityId || f.certificationId || f.categoryId || f.domain);
  const total = list.data?.pagination.total ?? 0;
  const select = (key: 'authorityId' | 'certificationId' | 'categoryId' | 'domain', any: string, options: Choice[] = []) => (
    <Select id={`t-${key}`} value={f[key]} onChange={(v) => change({ [key]: v })} options={[{ value: '', label: any }, ...options.map((o) => ({ value: o.id, label: o.name }))]} />
  );
  return (
    <>
      <PageHead title="Choose an official template" back={{ label: 'Create examination', onClick: () => a.go({ page: 'em', view: 'new' }) }} description="Only templates that the platform has verified and published are listed. You see the whole structure before you decide." />
      <Panel pad={false}>
        <div className="space-y-2 border-b border-line p-3">
          <SearchField value={f.q} onChange={(q) => change({ q })} placeholder="Search title or code" />
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {select('authorityId', 'All authorities', filters.data?.authorities)}{select('certificationId', 'All certifications', filters.data?.certifications)}
            {select('categoryId', 'All categories', filters.data?.categories)}{select('domain', 'All domains', filters.data?.domains.map((d) => ({ id: d, name: d })))}
          </div>
          {filters.error && <p className="text-[13px] text-ink-3">The filters couldn’t be loaded. Searching still works.</p>}
        </div>
        {loadState('official templates', list) ?? (total ? <TemplateRows rows={list.data!.data} open={(template) => a.go({ page: 'em', view: 'new', filter: { template } })} /> : <NoTemplates filtered={filtered} onClear={() => setF({ q: '', authorityId: '', certificationId: '', categoryId: '', domain: '', page: 1 })} onOwn={() => a.go({ page: 'em', view: 'new' })} />)}
        {total > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
      </Panel>
    </>
  );
}
export const NoTemplates = ({ filtered, onClear, onOwn }: { filtered: boolean; onClear: () => void; onOwn: () => void }) => (filtered
  ? <EmptyState icon="filter" title="No template matches" body="Try another word or filter." action={<Button variant="outline" onClick={onClear}>Clear search and filters</Button>} />
  : <EmptyState icon="layers" title="No official template is available yet" body="Templates appear here once the platform has verified and published them. Until then you can enter your own settings." action={<Button variant="outline" onClick={onOwn}>Use own settings</Button>} />);

function VersionChoice({ a, id, back }: { a: Academy; id: string; back: { label: string; onClick: () => void } }) {
  const found = useApi<SelectableTemplate>(`${a.path}/exam-templates/${encodeURIComponent(id)}`);
  const t = found.data;
  if (!t) {
    const missing = found.error instanceof ApiError && found.error.status === 404;
    return <><PageHead title="Official template" back={back} />{missing ? <EmptyState icon="layers" title="This template is not available" body="It isn’t published at the moment. Choose another one." /> : loadState('this template', found)}</>;
  }
  return (
    <>
      <PageHead title={t.title} back={back} description={[t.code, examOf(t)].filter(Boolean).join(' · ')} />
      <div className="space-y-5">
        <ChooseVersion versions={t.versions} onUse={(version) => a.go({ page: 'em', view: 'new', filter: { template: t.id, version } })} />
        <PublishedTemplateContent template={t} />
      </div>
    </>
  );
}
/** Nothing is chosen beforehand, so that the version is always the person's own decision. */
export function ChooseVersion({ versions, onUse }: { versions: Selectable[]; onUse: (id: string) => void }) {
  const [chosen, setChosen] = useState('');
  const usable = versions.some((v) => v.selectable);
  return (
    <Panel title="Which version should the examination use?">
      <div className="space-y-4">
        <RadioGroup name="t-version" value={chosen} onChange={setChosen} options={versions.map((v) => ({
          value: v.id, disabled: !v.selectable, label: `Version ${v.versionNumber}${v.label ? ` (${v.label})` : ''}`,
          hint: v.notSelectableReason ?? ([v.effectiveFrom && `in effect since ${when(v.effectiveFrom)}`, v.effectiveTo && `until ${when(v.effectiveTo)}`].filter(Boolean).join(', ') || undefined),
        }))} />
        {usable ? <p className="text-[13px] text-ink-3">The examination keeps exactly this version, even if the platform publishes a newer one later.</p> : <Alert tone="warning" title="This template can’t be used right now">{versions[0]?.notSelectableReason ?? 'It has no published version.'}</Alert>}
        {usable && <Button disabled={!chosen} onClick={() => onUse(chosen)}>Use this version</Button>}
      </div>
    </Panel>
  );
}

/* ---------------- what the template sets ---------------- */
const ORIGIN: Record<Origin, { label: string; tone: Tone }> = { official: { label: 'Official', tone: 'success' }, platform: { label: 'From the template, not official', tone: 'info' }, academy: { label: 'Set by your Academy', tone: 'neutral' } };
export const OriginTable = ({ rows }: { rows: SettingRow[] }) => (
  <Table head={['Setting', 'This examination', 'Template', 'Origin']}>{rows.map((r) => (
    <tr key={r.key}><td className="px-4 py-2.5 font-medium text-ink">{r.label}</td><td className="px-4">{r.value || 'Not entered yet'}</td><td className="px-4 text-ink-3">{r.templateValue ?? r.templateNote ?? 'Not stated'}</td>
      <td className="px-4"><Badge tone={r.origin === 'academy' && r.templateValue !== null ? 'warning' : ORIGIN[r.origin].tone}>{r.origin === 'academy' && r.templateValue !== null ? 'Changed by your Academy' : ORIGIN[r.origin].label}</Badge></td></tr>))}</Table>
);
const SkippedList = ({ items }: { items: Skipped[] }) => (
  <ul className="list-disc space-y-1 ps-5 text-[13px] text-ink-2">{items.map((s) => <li key={s.label}><span className="font-medium text-ink">{s.label}{s.value && `: ${s.value}`}</span>. {s.reason}</li>)}</ul>
);

/** The form as the template fills it in. What the template does not state stays empty. */
export function settingsFromPlan({ settings: s }: Pick<TemplatePlan, 'settings'>): SettingsForm {
  const f = emptySettings();
  const weights = Object.entries(s.domainWeights ?? {}).map(([domain, weight]) => ({ domain, weight: String(weight) }));
  const text = (n: Num | null | undefined) => num(n);
  return {
    ...f, totalQuestions: text(s.totalQuestions), totalMarks: text(s.totalMarks), totalDurationMinutes: text(s.totalDurationMinutes), passingThreshold: text(s.passingThreshold), passingThresholdType: s.passingThresholdType ?? f.passingThresholdType,
    evaluationMethod: s.evaluationMethod ?? f.evaluationMethod, weights: weights.length ? weights : f.weights, allowPartialCredit: s.allowPartialCredit ?? false,
    negativeMarkingEnabled: s.negativeMarkingEnabled ?? false, negativeMarkingFraction: text(s.negativeMarkingFraction),
  };
}
const yesNo = (v: boolean) => (v ? 'Yes' : 'No');
const weightsText = (w: Record<string, number>) => Object.entries(w).sort(([x], [y]) => x.localeCompare(y)).map(([name, weight]) => `${name} ${weight}%`).join(', ');
const TEXT: [key: string, label: string, text: (s: TemplateSettings) => string | null][] = [
  ['totalQuestions', 'Questions', (s) => (s.totalQuestions ? String(s.totalQuestions) : null)],
  ['totalMarks', 'Total marks', (s) => (s.totalMarks ? String(s.totalMarks) : null)],
  ['totalDurationMinutes', 'Duration', (s) => (s.totalDurationMinutes ? `${s.totalDurationMinutes} minutes` : null)],
  ['passingThreshold', 'Pass mark', (s) => (s.passingThreshold ? passMark({ passingThreshold: s.passingThreshold, passingThresholdType: s.passingThresholdType ?? 'percentage' }) : null)],
  ['evaluationMethod', 'Evaluation', (s) => (s.evaluationMethod ? EVALUATION[s.evaluationMethod] : null)],
  ['domainWeights', 'Domain weights', (s) => (s.domainWeights ? weightsText(s.domainWeights) : null)],
  ['negativeMarking', 'Negative marking', (s) => (s.negativeMarkingEnabled == null ? null : s.negativeMarkingEnabled ? `Yes, ${s.negativeMarkingFraction} of a question’s marks` : 'No')],
  ['allowPartialCredit', 'Partial credit', (s) => (s.allowPartialCredit == null ? null : yesNo(s.allowPartialCredit))],
];
/** The form next to the template, while it is being filled in. Whatever differs is the Academy's own. */
export function planRows(plan: Pick<TemplatePlan, 'settings' | 'origins'>, f: SettingsForm): SettingRow[] {
  const now = settingsBody(f);
  return TEXT.flatMap(([key, label, text]) => {
    const value = text(now); const templateValue = text(plan.settings);
    if (value === null && key === 'domainWeights') return [];
    return [{ key, label, value: value ?? '', templateValue, origin: value !== null && value === templateValue ? plan.origins[key] ?? 'platform' : 'academy' as const }];
  });
}
export function PlanPanel({ plan, f }: { plan: TemplatePlan; f: SettingsForm }) {
  const [reading, setReading] = useState(false);
  const { template: t } = plan;
  return (
    <Panel title={t.kind ? 'Your Academy’s template' : 'Official template'} pad={false} actions={<Button size="sm" variant="outline" onClick={() => setReading(true)}>View structure</Button>}>
      <div className="space-y-4 p-5">
        <Facts rows={[['Template', t.title], ['Version', t.version.versionNumber], ['Authority', t.authorityName ?? 'Not recorded'], ['Certification', t.certificationName ?? 'Not recorded'], ...(t.kind ? [['Official source', t.basedOn ? `${t.basedOn.title}, version ${t.basedOn.version.versionNumber}` : 'None'] as [string, ReactNode]] : [])]} />
        {plan.missing.length > 0 && <Alert tone="warning" title="The template doesn’t state everything">Enter these yourself: {plan.missing.map((m) => m.label.toLowerCase()).join(', ')}. They are your Academy’s own values, not official requirements.</Alert>}
      </div>
      <OriginTable rows={planRows(plan, f)} />
      <div className="space-y-2 border-t border-line p-5"><p className="text-[13px] text-ink-3">The draft starts with the sections and question types of the template. If the marks of a section aren’t stated, the total is divided by the number of questions. You can change both in the draft.</p>
        {plan.notTransferred.length > 0 && <><p className="text-[13px] font-semibold text-ink">Not taken over</p><SkippedList items={plan.notTransferred} /></>}</div>
      {reading && <StructureDialog t={t} onClose={() => setReading(false)} />}
    </Panel>
  );
}
const StructureDialog = ({ t, onClose }: { t: PublishedTemplate; onClose: () => void }) => (
  <Modal open size="lg" onClose={onClose} title={`${t.title}, version ${t.version.versionNumber}`} icon="layers" tone="info" footer={<Button variant="outline" onClick={onClose}>Close</Button>}><PublishedTemplateContent template={t} /></Modal>
);

/** Where to start from. The template comes first; both end in the same kind of draft. */
export const StartFrom = ({ value, onTemplate, onMine, onOwn }: { value: 'template' | 'own'; onTemplate: () => void; onMine?: () => void; onOwn: () => void }) => (
  <Panel title="Where do the settings come from?"><RadioGroup name="x-from" value={value} onChange={(v) => (v === 'template' ? onTemplate() : v === 'mine' ? onMine?.() : onOwn())} options={[
    { value: 'template', label: 'An official template', hint: 'Choose a published version. Its structure fills in the settings, and each one shows whether it is official.' },
    ...(onMine ? [{ value: 'mine', label: 'One of our templates', hint: 'A custom template, or an official one that your Academy has adapted.' }] : []),
    { value: 'own', label: 'Our own settings', hint: 'They are your Academy’s own and are not shown as official requirements.' }]} /></Panel>
);

/* ---------------- what an examination keeps ---------------- */
export function TemplateOfVersion({ path, onCompare }: { path: string; onCompare?: (templateId: string) => void }) {
  const found = useApi<LinkedTemplate>(`${path}/template`);
  return <Panel title="Template" pad={false}>{found.data ? <LinkedView s={found.data} onCompare={onCompare} /> : <div className="p-5">{loadState('the template', found)}</div>}</Panel>;
}
const LATER: Record<string, string> = { superseded: 'The platform has published a newer version since. This examination keeps the version it was based on.', suspended: 'The platform has suspended this version since. This examination keeps its copy. If it isn’t published yet, it can’t be submitted or published until the version is available again.', retired: 'The platform has withdrawn this version since. This examination keeps its copy.' };
export function LinkedView({ s, onCompare }: { s: LinkedTemplate; onCompare?: (templateId: string) => void }) {
  const [reading, setReading] = useState(false);
  if (!s.linked) return <p className="p-5 text-[13px] text-ink-3">Not based on a template. All settings are your Academy’s own.</p>;
  const t = s.template; const own = !!t.kind;
  // For a template of the Academy, what matters is what became of its official source.
  const status = own ? s.official?.currentStatus : s.currentStatus; const later = status ? LATER[status] : undefined; const number = own ? s.official?.versionNumber : t.version.versionNumber;
  const facts: [string, ReactNode][] = [['Template', t.title], ['Version', t.version.versionNumber], ['Belongs to', own ? 'Your Academy' : 'Official templates of the platform'], ...(own ? [['Official source', s.official ? `${s.official.title}, version ${s.official.versionNumber}` : 'None'] as [string, ReactNode]] : []), ['Authority', t.authorityName ?? 'Not recorded'], ['Copied on', when(s.takenAt)]];
  return (
    <>
      <div className="space-y-4 p-5"><Facts rows={facts} />{later && <Alert tone="info" title={`${own ? 'Official version' : 'Version'} ${number} is no longer the current one`} action={onCompare && s.official && <Button size="sm" variant="outline" onClick={() => onCompare(s.official!.templateId)}>See what changed</Button>}>{later}</Alert>}
        <Button size="sm" variant="outline" onClick={() => setReading(true)}>View the copy</Button></div>
      <OriginTable rows={s.settings} />
      {s.notTransferred.length > 0 && <div className="space-y-2 border-t border-line p-5"><p className="text-[13px] font-semibold text-ink">Not taken over</p><SkippedList items={s.notTransferred} /></div>}
      {reading && <StructureDialog t={t} onClose={() => setReading(false)} />}
    </>
  );
}
