/* Official certification templates as an Academy sees them: published versions only, read-only. Real backend data. */
import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, EmptyState, ErrorState, Field, Modal, Pagination, SearchField, Select, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { TableSkeleton } from '@/features/admin/core/kit';
import type { Paginated, TemplateDomain, TemplateSection, VersionContent } from '@/features/admin/certification-templates/kit';
import { StructureView, type FieldOrigins } from '@/features/admin/certification-templates/structure';
import { SOURCE_TYPE_LABEL, type SourceType } from '@/features/admin/blueprints/workflow';
import { loadState } from '@/features/organization-members/MembersModule';
import { useDebounced, useOrganization } from '@/features/organization-members/api';
import { useEm } from '@/features/vendor/examinations/kit';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { ApiError, apiPostForm } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';

type Identity = { id: string; code: string | null; title: string; authorityName: string | null; certificationName: string | null; examName: string | null; examCode: string | null };
export type TemplateRow = Identity & { versionNumber: number; effectiveFrom: string | null; totalQuestions: number | null; durationMinutes: number | null; selectable: boolean; notSelectableReason: string | null };
type Source = { title: string; publisher: string | null; webAddress: string | null; revisionLabel: string | null; publishedOn: string | null; retrievedOn: string | null; sourceType: string };
export type PublishedTemplate = Identity & {
  /** Only on an Academy's own template. */
  kind?: 'academy_custom' | 'academy_adapted'; basedOn?: PublishedTemplate | null;
  independenceNotice: string; domains: TemplateDomain[]; sections: TemplateSection[];
  version: VersionContent & { id: string; versionNumber: number; changeSummary: string | null; effectiveFrom: string | null; lastVerifiedOn: string | null; fields: FieldOrigins; sources: Source[] };
};
const PAGE = 20;
export const examOf = (t: Identity) => [t.authorityName, t.certificationName, t.examName && `${t.examName}${t.examCode ? ` (${t.examCode})` : ''}`].filter(Boolean).join(' · ');
const web = (address: string | null) => (address && /^https?:\/\//i.test(address) ? address : null);

export function OfficialTemplates({ id }: { id?: string }) {
  const { go } = useEm();
  const { contexts } = useRealAuth();
  const { choices, organization, choose, data, error, reload } = useOrganization('academy');
  const permissions = contexts?.academies.find((x) => x.academyId === organization?.id)?.permissions ?? [];
  const head = <PageHead title="Exam blueprints" description="The structure of certification exams, published by the platform. Look at the whole structure first, then create your own mock exam from it. The blueprint itself never changes." />;
  if (!data) return <>{!id && head}{error ? <ErrorState title="We couldn’t load your organizations" body={error.message} onRetry={() => void reload()} /> : <TableSkeleton />}</>;
  if (!organization) return <>{head}<EmptyState icon="building" title="No active Academy" body="You have no active membership in an Academy." /></>;
  const path = `/academies/${organization.id}/exam-templates`;
  if (id) return <Detail key={`${path}/${id}`} path={`${path}/${encodeURIComponent(id)}`} academyId={organization.id} canReport={permissions.includes('exam.manage')}
    onUse={permissions.includes('examination.create') ? () => go({ page: 'em', view: 'new', filter: { template: id } }) : undefined}
    onAdapt={permissions.includes('exam.manage') ? (t) => go({ page: 'em', view: 'templates', filter: { adapt: id, version: t.version.id } }) : undefined} back={{ label: 'Exam blueprints', onClick: () => go({ page: 'em', view: 'official' }) }} />;
  return (
    <>
      {head}
      {choices.length > 1 && <div className="mb-4 max-w-sm"><Select id="ot-org" value={organization.id} onChange={choose} options={choices.map((o) => ({ value: o.id, label: o.name }))} /></div>}
      <List key={path} path={path} open={(t) => go({ page: 'em', view: 'official', id: t })} />
    </>
  );
}

function List({ path, open }: { path: string; open: (id: string) => void }) {
  return <TemplateBrowser path={path} open={open} empty={<EmptyState icon="layers" title="No exam blueprints published yet" body="Blueprints appear here once the platform has verified and published them." />} />;
}

type Choice = { id: string; name: string };
type Filters = { authorities: Choice[]; certifications: Choice[]; categories: Choice[]; domains: string[] };
const NO_FILTER = { q: '', authorityId: '', certificationId: '', categoryId: '', domain: '', page: 1 };
/** The published blueprints with search and filters. `empty` is shown when there is none at all. */
export function TemplateBrowser({ path, open, empty }: { path: string; open: (id: string) => void; empty: ReactNode }) {
  const [f, setF] = useState(NO_FILTER);
  const change = (next: Partial<typeof f>) => setF({ ...f, page: 1, ...next });
  const params = new URLSearchParams({ pageSize: String(PAGE) });
  for (const [key, value] of Object.entries({ ...f, q: useDebounced(f.q.trim()) })) if (value) params.set(key, String(value));
  const filters = useApi<Filters>(`${path}/filters`);
  const list = useApi<Paginated<TemplateRow>>(`${path}?${params}`);
  const total = list.data?.pagination.total ?? 0;
  const filtered = !!(f.q || f.authorityId || f.certificationId || f.categoryId || f.domain);
  const select = (key: 'authorityId' | 'certificationId' | 'categoryId' | 'domain', any: string, options: Choice[] = []) => (
    <Select id={`t-${key}`} value={f[key]} onChange={(v) => change({ [key]: v })} options={[{ value: '', label: any }, ...options.map((o) => ({ value: o.id, label: o.name }))]} />
  );
  return (
    <Panel pad={false}>
      <div className="space-y-2 border-b border-line p-3">
        <SearchField value={f.q} onChange={(q) => change({ q })} placeholder="Search title or code" />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {select('authorityId', 'All authorities', filters.data?.authorities)}{select('certificationId', 'All certifications', filters.data?.certifications)}
          {select('categoryId', 'All categories', filters.data?.categories)}{select('domain', 'All domains', filters.data?.domains.map((d) => ({ id: d, name: d })))}
        </div>
        {filters.error && <p className="text-[13px] text-ink-3">The filters couldn’t be loaded. Searching still works.</p>}
      </div>
      {loadState('exam blueprints', list) ?? (total ? <TemplateRows rows={list.data!.data} open={open} /> : filtered
        ? <EmptyState icon="filter" title="No blueprint matches" body="Try another word or filter." action={<Button variant="outline" onClick={() => setF(NO_FILTER)}>Clear search and filters</Button>} /> : empty)}
      {total > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
    </Panel>
  );
}

export const TemplateRows = ({ rows, open }: { rows: TemplateRow[]; open: (id: string) => void }) => (
  <ul className="divide-y divide-line">{rows.map((t) => (
    <li key={t.id}>
      <button onClick={() => open(t.id)} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
        <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{t.title}</span><span className="text-[13px] text-ink-3">{examOf(t)}</span>{t.notSelectableReason && <span className="block text-[13px] text-ink-3">Can’t be used for a new examination: {t.notSelectableReason}</span>}</span>
        <span className="text-[13px] text-ink-3">{[t.totalQuestions != null && `${t.totalQuestions} questions`, t.durationMinutes != null && `${t.durationMinutes} minutes`, `Version ${t.versionNumber}`].filter(Boolean).join(' · ')}</span>
      </button>
    </li>
  ))}</ul>
);

function Detail({ path, back, onUse, onAdapt, academyId, canReport }: { path: string; onUse?: () => void; onAdapt?: (t: PublishedTemplate) => void; back: { label: string; onClick: () => void }; academyId?: string; canReport?: boolean }) {
  const found = useApi<PublishedTemplate>(path);
  if (found.data) return <PublishedTemplateView template={found.data} back={back} onUse={onUse} onAdapt={onAdapt && (() => onAdapt(found.data!))} academyId={academyId} canReport={canReport} />;
  const missing = found.error instanceof ApiError && found.error.status === 404;
  return <><PageHead title="Official template" back={back} />{missing ? <EmptyState icon="layers" title="This template is not available" body="It isn’t published at the moment." /> : loadState('this template', found)}</>;
}

export function PublishedTemplateView({ template: t, back, onUse, onAdapt, academyId, canReport }: { template: PublishedTemplate; onUse?: () => void; onAdapt?: () => void; back: { label: string; onClick: () => void }; academyId?: string; canReport?: boolean }) {
  const v = t.version;
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <PageHead title={t.title} back={back} description={[t.code, examOf(t), `Version ${v.versionNumber}`, v.lastVerifiedOn && `last verified ${v.lastVerifiedOn.slice(0, 10)}`].filter(Boolean).join(' · ')}
        actions={<>{canReport && academyId && !t.kind && <Button variant="outline" leftIcon="flag" onClick={() => setReporting(true)}>Report a change</Button>}{onAdapt && <Button variant="outline" leftIcon="copy" onClick={onAdapt}>Adapt for your Academy</Button>}{onUse && <Button leftIcon="plus" onClick={onUse}>Create mock exam from blueprint</Button>}</>} />
      <PublishedTemplateContent template={t} />
      {academyId && !t.kind && <MyChangeReports academyId={academyId} templateId={t.id} />}
      {reporting && academyId && <ReportChangeDialog academyId={academyId} templateVersionId={v.id} onClose={() => setReporting(false)} />}
    </>
  );
}

const CR_CATEGORY_LABEL: Record<string, string> = {
  requirement_changed: 'A requirement seems to have changed', exam_structure_changed: 'The exam code or structure seems to have changed',
  retirement_suspected: 'This exam may have been retired', inconsistency: 'Something here looks inconsistent', incorrect_value: 'A value looks incorrect or outdated',
};
const CR_STATUS_LABEL: Record<string, string> = { submitted: 'Submitted', clarification_requested: 'More detail requested', accepted: 'Accepted', rejected: 'Rejected', draft_created: 'Draft started', closed: 'Closed' };
const CR_STATUS_TONE: Record<string, Tone> = { submitted: 'warning', clarification_requested: 'info', accepted: 'brand', rejected: 'error', draft_created: 'success', closed: 'neutral' };
type MyReport = { id: string; category: string; categoryLabel: string; description: string; status: string; reviewNote: string | null; createdAt: string };

function MyChangeReports({ academyId, templateId }: { academyId: string; templateId: string }) {
  const list = useApi<Paginated<MyReport>>(`/academies/${academyId}/exam-templates/change-reports?templateId=${templateId}&page=1&pageSize=10`);
  if (!list.data?.data.length) return null;
  return (
    <Panel className="mt-5" title="Your reports on this template" pad={false}>
      <ul className="divide-y divide-line">{list.data.data.map((r) => (
        <li key={r.id} className="px-5 py-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-ink">{CR_CATEGORY_LABEL[r.category] ?? r.categoryLabel}</span><Badge tone={CR_STATUS_TONE[r.status] ?? 'neutral'}>{CR_STATUS_LABEL[r.status] ?? r.status}</Badge></div>
          <p className="mt-0.5 text-ink-2">{r.description}</p>
          {r.reviewNote && <p className="mt-0.5 text-ink-3">Platform: {r.reviewNote}</p>}
        </li>
      ))}</ul>
    </Panel>
  );
}

function ReportChangeDialog({ academyId, templateVersionId, onClose }: { academyId: string; templateVersionId: string; onClose: () => void }) {
  const [category, setCategory] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [referenceNote, setReferenceNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const save = async () => {
    if (!category || description.trim().length < 10) { setError('Choose a category and describe the issue (at least 10 characters).'); return; }
    setBusy(true); setError(null);
    const form = new FormData();
    form.append('templateVersionId', templateVersionId);
    form.append('category', category);
    form.append('description', description.trim());
    if (referenceNote.trim()) form.append('referenceNote', referenceNote.trim());
    if (file) form.append('file', file);
    try { await apiPostForm(`/academies/${academyId}/exam-templates/change-reports`, token, form); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The request failed.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="flag" title="Report a change" description="This tells the platform a published official template may be out of date. It never changes the template itself, and the platform decides what to do next."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Submit</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not submitted">{error}</Alert></div>}
      <div className="flex flex-col gap-3">
        <Field label="What did you notice?" htmlFor="rc-category" required><Select id="rc-category" value={category} onChange={setCategory} placeholder="Choose…" options={Object.entries(CR_CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Description" htmlFor="rc-desc" required hint="At least 10 characters."><Textarea id="rc-desc" rows={4} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Reference or link" htmlFor="rc-ref" optional><Textarea id="rc-ref" rows={2} maxLength={2000} value={referenceNote} onChange={(e) => setReferenceNote(e.target.value)} /></Field>
        <Field label="Supporting document" htmlFor="rc-file" optional hint="PDF, PNG or JPEG, up to 10 MB."><input id="rc-file" type="file" accept=".pdf,.png,.jpg,.jpeg" className="text-[13px]" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      </div>
    </Modal>
  );
}
/** Everything in one version, without a page around it: read-only. */
export function PublishedTemplateContent({ template: t }: { template: PublishedTemplate }) {
  const v = t.version;
  return (
    <div className="flex flex-col gap-5">
      <Alert tone="info" title={t.kind ? 'Your Academy’s own template' : 'Independent description'}>{t.independenceNotice}</Alert>
      {v.changeSummary && <Panel title="What changed in this version"><p className="text-[13px] text-ink-2">{v.changeSummary}</p></Panel>}
      <StructureView version={v} domains={t.domains} sections={t.sections} fields={v.fields} />
      {!t.kind && <Panel title="Sources" pad={false}>
        {v.sources.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No source documents are cited.</p> : (
          <ul className="divide-y divide-line">{v.sources.map((s, i) => {
            const link = web(s.webAddress);
            return <li key={i} className="px-5 py-3 text-[13px]">{link ? <a href={link} target="_blank" rel="noopener noreferrer" className={cx('font-medium text-brand-dark hover:underline', focusRing)}>{s.title}</a> : <span className="font-medium text-ink">{s.title}</span>}<p className="text-ink-3">{[SOURCE_TYPE_LABEL[s.sourceType as SourceType] ?? s.sourceType, s.publisher, s.revisionLabel, s.publishedOn && `published ${s.publishedOn}`, s.retrievedOn && `retrieved ${s.retrievedOn}`].filter(Boolean).join(' · ')}</p></li>;
          })}</ul>
        )}
      </Panel>}
    </div>
  );
}
