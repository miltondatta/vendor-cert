/* What differs between two template versions, and what became of an official template that the Academy uses. Nothing is changed from here on its own. */
import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, EmptyState, Pagination } from '@/components/ui';
import { OriginBadge, weightText, type FieldOrigins } from '@/features/admin/certification-templates/structure';
import { QUESTION_TYPE_LABEL, type TemplateSection } from '@/features/admin/certification-templates/kit';
import { loadState } from '@/features/organization-members/MembersModule';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { ApiError } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { STAGE, plural, when, type Paginated } from '@/features/academy-exams/api';
import { Facts, RowTitle, Table, type Academy } from '@/features/academy-exams/common';

type Field = FieldOrigins[string] | null;
type DomainSide = { name: string; weightPct: string | null; weightMinPct: string | null; weightMaxPct: string | null; officialQuestionCount: number | null; suggestedMockCount: number | null; topics: number };
export type Changes = {
  fields: { field: string; label: string; from: unknown; to: unknown; fromOrigin: Field; toOrigin: Field }[];
  domains: { added: DomainSide[]; removed: DomainSide[]; changed: { from: DomainSide; to: DomainSide }[]; fromOrigin: Field; toOrigin: Field };
  sections: { from: TemplateSection[]; to: TemplateSection[]; fromOrigin: Field; toOrigin: Field } | null;
};

const QUALIFIER: Record<string, string> = { passingScoreUnit: ' (unit)', negativeMarkingFraction: ' (part of the marks)', sectionCount: ' (number)' };
const show = (v: unknown): string => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) ? 'Not stated' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : Array.isArray(v) ? v.map((x) => QUESTION_TYPE_LABEL[String(x)] ?? String(x)).join(', ') : String(v));
const domainText = (d: DomainSide) => [weightText(d), d.officialQuestionCount != null && `${d.officialQuestionCount} questions`, d.suggestedMockCount != null && `${d.suggestedMockCount} suggested`, plural(d.topics, 'objective')].filter(Boolean).join(' · ');
const sectionText = (all: TemplateSection[]) => (all.length ? all.map((s) => [s.name, s.questionCount != null && `${s.questionCount} questions`, s.durationMinutes != null && `${s.durationMinutes} minutes`].filter(Boolean).join(', ')).join('; ') : 'None');
const Side = ({ text, origin }: { text: string; origin?: Field }) => <span className="flex flex-col items-start gap-1"><span className="break-words text-ink">{text}</span>{origin && <OriginBadge field={origin} />}</span>;
export const isSame = (c: Changes) => !c.fields.length && !c.domains.added.length && !c.domains.removed.length && !c.domains.changed.length && !c.sections;

export function ChangesView({ c, from, to }: { c: Changes; from: string; to: string }) {
  if (isSame(c)) return <p className="p-5 text-[13px] text-ink-3">No differences in the settings, domains or sections.</p>;
  const row = (key: string, what: ReactNode, kind: 'Added' | 'Removed' | 'Changed', before: ReactNode, after: ReactNode) => (
    <tr key={key} className="align-top"><td className="px-4 py-2.5 font-medium text-ink">{what}</td><td className="px-4 py-2.5"><Badge tone={kind === 'Added' ? 'success' : kind === 'Removed' ? 'error' : 'warning'}>{kind}</Badge></td><td className="px-4 py-2.5">{before}</td><td className="px-4 py-2.5">{after}</td></tr>);
  const none = <span className="text-ink-3">—</span>;
  const empty = (v: unknown) => show(v) === 'Not stated';
  return (
    <Table head={['What', 'Change', from, to]}>
      {c.fields.map((f) => row(f.field, `${f.label}${QUALIFIER[f.field] ?? ''}`, empty(f.from) ? 'Added' : empty(f.to) ? 'Removed' : 'Changed', <Side text={show(f.from)} origin={f.fromOrigin} />, <Side text={show(f.to)} origin={f.toOrigin} />))}
      {c.domains.added.map((d) => row(`a-${d.name}`, `Domain: ${d.name}`, 'Added', none, <Side text={domainText(d)} origin={c.domains.toOrigin} />))}
      {c.domains.removed.map((d) => row(`r-${d.name}`, `Domain: ${d.name}`, 'Removed', <Side text={domainText(d)} origin={c.domains.fromOrigin} />, none))}
      {c.domains.changed.map(({ from: x, to: y }) => row(`c-${y.name}`, `Domain: ${y.name}`, 'Changed', <Side text={[x.name !== y.name && x.name, domainText(x)].filter(Boolean).join(' · ')} origin={c.domains.fromOrigin} />, <Side text={domainText(x) === domainText(y) && x.name === y.name ? `${domainText(y)} (description or objectives changed)` : domainText(y)} origin={c.domains.toOrigin} />))}
      {c.sections && row('sections', 'Sections', !c.sections.from.length ? 'Added' : !c.sections.to.length ? 'Removed' : 'Changed', <Side text={sectionText(c.sections.from)} origin={c.sections.fromOrigin} />, <Side text={sectionText(c.sections.to)} origin={c.sections.toOrigin} />)}
    </Table>
  );
}

/* ---------------- what became of it ---------------- */
export type OfficialStatus = 'published' | 'superseded' | 'suspended' | 'retired';
/** What it means for what exists and for what is new. The two are always said together. */
export const IMPACT: Record<OfficialStatus, { title: string; tone: 'info' | 'warning' | 'success'; existing: string; fresh: string }> = {
  published: { title: 'This is the current version', tone: 'success', existing: 'Your examinations and templates rest on the current version.', fresh: 'New examinations can be made from it.' },
  superseded: { title: 'There is a newer version', tone: 'info', existing: 'Your examinations and templates stay as they are and keep their copy of the earlier version.', fresh: 'New examinations from the official template use the newer version. Your adapted templates can still be used.' },
  suspended: { title: 'The platform has suspended this version', tone: 'warning', existing: 'Published examinations go on, with their copy unchanged. Drafts based on it can’t be submitted for review or published until it is available again.', fresh: 'No new examination can be made from it, nor from a template adapted from it.' },
  retired: { title: 'The platform has retired this version', tone: 'warning', existing: 'Your examinations, drafts and adapted templates go on, with their copy unchanged. Check whether they still match the exam.', fresh: 'No new examination can be made directly from this version.' },
};
export const ImpactAlert = ({ status, title, reason }: { status: OfficialStatus; title?: string; reason?: string | null }) => {
  const i = IMPACT[status];
  return <Alert tone={i.tone} title={title ?? i.title}><p><span className="font-semibold">What you have:</span> {i.existing}</p><p className="mt-1"><span className="font-semibold">New examinations:</span> {reason && status === 'published' ? `Not possible at the moment. ${reason}` : i.fresh}</p></Alert>;
};

type Used = { id: string; versionNumber: number; status: OfficialStatus; notSelectableReason: string | null; usedBy: { kind: 'examination' | 'template'; id: string; name: string; status: string }[]; changes: Changes | null };
export type Impact = {
  templateId: string; title: string; authorityName: string | null; certificationName: string | null;
  newest: { id: string; versionNumber: number; status: OfficialStatus; changeSummary: string | null; effectiveFrom: string | null; selectable: boolean; notSelectableReason: string | null };
  used: Used[];
};
const USAGE_STATUS: Record<string, string> = { draft: 'Draft', active: 'Active', inactive: 'Suspended' };

export function ImpactView({ i, a }: { i: Impact; a: Pick<Academy, 'go' | 'can'> }) {
  const { newest } = i;
  return (
    <div className="space-y-5">
      <Panel title={`Newest version: ${newest.versionNumber}`} actions={newest.selectable && <>
        {a.can('exam.manage') && <Button size="sm" variant="outline" leftIcon="copy" onClick={() => a.go({ page: 'em', view: 'templates', filter: { adapt: i.templateId, version: newest.id } })}>Adapt version {newest.versionNumber}</Button>}
        {a.can('examination.create') && <Button size="sm" leftIcon="plus" onClick={() => a.go({ page: 'em', view: 'new', filter: { template: i.templateId, version: newest.id } })}>Create examination from version {newest.versionNumber}</Button>}</>}>
        <div className="space-y-4"><Facts rows={[['Authority', i.authorityName ?? 'Not recorded'], ['Certification', i.certificationName ?? 'Not recorded'], ['In effect since', when(newest.effectiveFrom)], ['What the platform changed', newest.changeSummary ?? 'Not described']]} />
          {!newest.selectable && <ImpactAlert status={newest.status} title={newest.status === 'published' ? 'It can’t be used for new examinations' : undefined} reason={newest.notSelectableReason} />}
          <p className="text-[13px] text-ink-3">Nothing of yours changes on its own. A new examination or adapted template is created next to the ones you have.</p></div>
      </Panel>
      {i.used.length === 0 && <EmptyState compact icon="layers" title="Your Academy doesn’t use this template" body="No examination and no template of yours is based on it." />}
      {i.used.map((u) => (
        <Panel key={u.id} title={`Your Academy uses version ${u.versionNumber}`} pad={false}>
          <div className="space-y-4 p-5"><ImpactAlert status={u.status} reason={u.notSelectableReason} />
            <ul className="space-y-1.5 text-[13px]">{u.usedBy.map((x) => <li key={`${x.kind}-${x.id}`} className="flex flex-wrap items-center gap-2"><RowTitle title={x.name} sub={`${x.kind === 'examination' ? 'Examination' : 'Adapted template'} · ${x.kind === 'examination' ? USAGE_STATUS[x.status] ?? STAGE.draft.label : 'Active'}`} onClick={() => a.go(x.kind === 'examination' ? { page: 'em', view: 'exam', id: x.id } : { page: 'em', view: 'templates', id: x.id })} /></li>)}</ul></div>
          {u.changes && <div className="border-t border-line"><p className="px-5 pt-4 text-[13px] font-semibold text-ink">What version {newest.versionNumber} changes compared with version {u.versionNumber}</p><ChangesView c={u.changes} from={`Version ${u.versionNumber}`} to={`Version ${newest.versionNumber}`} /></div>}
        </Panel>))}
    </div>
  );
}

export type Notice = { id: string; eventType: string; createdAt: string; academyId: string | null; channel: string; payload: { template?: string; templateId?: string; version?: number } | null };
export const NOTICE: Record<string, { label: string; tone: 'info' | 'warning' }> = {
  'certification_template.new_version': { label: 'New version', tone: 'info' }, 'certification_template.suspended': { label: 'Suspended', tone: 'warning' },
  'certification_template.retired': { label: 'Retired', tone: 'warning' }, 'certification_template.unavailable': { label: 'Not available for new examinations', tone: 'warning' },
};
export const templateNotices = (all: Notice[], academyId: string) => all.filter((n) => n.eventType in NOTICE && n.academyId === academyId && n.channel === 'in_app' && n.payload?.templateId);

export function Updates({ a, id }: { a: Academy; id?: string }) {
  return id ? <OneUpdate key={id} a={a} id={id} /> : <UpdateList a={a} />;
}
function OneUpdate({ a, id }: { a: Academy; id: string }) {
  const found = useApi<Impact>(`${a.path}/exam-templates/${encodeURIComponent(id)}/impact`);
  const back = { label: 'Template updates', onClick: () => a.go({ page: 'em', view: 'updates' }) };
  if (found.data) return <><PageHead title={found.data.title} back={back} description="What changed in this official template, and which of your examinations and templates use it." /><ImpactView i={found.data} a={a} /></>;
  const missing = found.error instanceof ApiError && found.error.status === 404;
  return <><PageHead title="Template update" back={back} />{missing ? <EmptyState icon="layers" title="This template is not available" body="It doesn’t exist, or it was never published." /> : loadState('this template', found)}</>;
}
function UpdateList({ a }: { a: Academy }) {
  const [page, setPage] = useState(1);
  const list = useApi<Paginated<Notice>>(`/me/notifications?page=${page}&pageSize=100`);
  const total = list.data?.pagination.totalPages ?? 0;
  const rows = templateNotices(list.data?.data ?? [], a.id);
  return (
    <>
      <PageHead title="Template updates" description="What the platform told you about official templates that your Academy uses." />
      <Panel pad={false}>{loadState('the updates', list) ?? (rows.length
        ? <Table head={['Template', 'What happened', 'Date', '']} busy={list.loading}>{rows.map((n) => <tr key={n.id} className="hover:bg-surface-2"><td className="px-4 py-2.5"><RowTitle title={n.payload!.template ?? 'Official template'} sub={n.payload!.version && `Version ${n.payload!.version}`} onClick={() => a.go({ page: 'em', view: 'updates', id: n.payload!.templateId! })} /></td><td className="px-4"><Badge tone={NOTICE[n.eventType]!.tone}>{NOTICE[n.eventType]!.label}</Badge></td><td className="whitespace-nowrap px-4 text-ink-3">{when(n.createdAt)}</td><td className="px-4 text-end"><Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => a.go({ page: 'em', view: 'updates', id: n.payload!.templateId! })}>Compare</Button></td></tr>)}</Table>
        : <EmptyState icon="bell" title={total > 1 ? 'No template updates on this page' : 'No updates'} body="You are told here when an official template that your Academy uses gets a new version, is suspended or is retired." />)}
        {total > 1 && <Pagination page={page} pageCount={total} total={list.data!.pagination.total} pageSize={100} onPage={setPage} />}</Panel>
    </>
  );
}
