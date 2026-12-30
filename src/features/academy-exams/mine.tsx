/* The Academy's own templates: custom ones, and copies of official ones that it has adapted. */
import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, EmptyState, Field, Menu, Modal, Pagination, SearchField, Select, Tabs, TextInput, type Tone } from '@/components/ui';
import { StructureEditor } from '@/features/admin/certification-templates/structure';
import { loadState } from '@/features/organization-members/MembersModule';
import { useDebounced } from '@/features/organization-members/api';
import { PublishedTemplateContent, type PublishedTemplate } from '@/features/vendor/examinations/officialTemplates';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { ApiError } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { when, type Options, type Paginated } from '@/features/academy-exams/api';
import { ChangesView, ImpactAlert, isSame, type Changes, type OfficialStatus } from '@/features/academy-exams/changes';
import { ConfirmAction, Facts, RowTitle, StatusBadge, Table, query, useChange, type Academy, type Confirmation } from '@/features/academy-exams/common';

const PAGE = 20;
export type Kind = 'academy_custom' | 'academy_adapted';
export type OfficialState = { templateId: string; title: string; versionId: string; versionNumber: number; status: OfficialStatus; notSelectableReason: string | null; newerVersion: { id: string; versionNumber: number } | null; dismissed: boolean };
type Brief = { id: string; versionNumber: number } | null;
type Summary = { id: string; title: string; kind: Kind; status: 'active' | 'archived'; certificationName: string | null; authorityName: string | null; updatedAt: string; official: OfficialState | null };
export type MineRow = Summary & { publishedVersion: Brief; draftVersion: Brief; totalQuestions: number | null; durationMinutes: number | null };
type OwnVersion = { id: string; versionNumber: number; status: 'draft' | 'published' | 'superseded'; changeSummary: string | null; createdAt: string; createdBy: string | null; publishedAt: string | null; publishedBy: string | null };
export type MineDetail = Summary & { createdAt: string; versions: OwnVersion[] };
type VersionView = PublishedTemplate & { revisionCounter: number; blockers: string[] };
type Entry = { id: string; kind: string; createdAt: string; actorName: string | null; versionNumber: number | null; details: Record<string, unknown> | null };
type Comparison = { adapted: false } | { adapted: true; ownVersion: { versionNumber: number }; official: OfficialState; customised: Changes; officialChanges: Changes | null; againstNewest: Changes | null };

export const KIND: Record<Kind, { label: string; tone: Tone }> = { academy_custom: { label: 'Custom', tone: 'neutral' }, academy_adapted: { label: 'Adapted from official', tone: 'info' } };
const VERSION: Record<OwnVersion['status'], { label: string; tone: Tone }> = { draft: { label: 'Draft', tone: 'neutral' }, published: { label: 'Published', tone: 'success' }, superseded: { label: 'Replaced', tone: 'neutral' } };
export const Labels = ({ t }: { t: Pick<Summary, 'kind' | 'status'> }) => <span className="inline-flex flex-wrap gap-1.5"><Badge tone="brand">Owned by your Academy</Badge><Badge tone={KIND[t.kind].tone}>{KIND[t.kind].label}</Badge>{t.status === 'archived' && <Badge tone="warning">Archived</Badge>}</span>;
/** What the Academy should know about the official source, in a few words. */
export const sourceNote = (o: OfficialState | null): { label: string; tone: Tone } | null => (!o ? null : o.status === 'suspended' ? { label: 'Official version suspended', tone: 'error' } : o.status === 'retired' ? { label: 'Official version retired', tone: 'warning' } : o.newerVersion && !o.dismissed ? { label: `Official version ${o.newerVersion.versionNumber} available`, tone: 'warning' } : null);
const openOwn = (a: Academy, id: string, tab?: string) => a.go({ page: 'em', view: 'templates', id, filter: tab ? { tab } : undefined });

export function MyTemplates({ a, id, filter = {} }: { a: Academy; id?: string; filter?: Record<string, string> }) {
  if (id) return <OwnTemplate key={id} a={a} id={id} tab={filter.tab ?? 'content'} version={filter.version} />;
  return <><OwnList a={a} />{filter.adapt && filter.version && a.can('exam.manage') && <AdaptDialog key={filter.version} a={a} templateId={filter.adapt} versionId={filter.version} />}</>;
}

/* ---------------- list ---------------- */
function OwnList({ a }: { a: Academy }) {
  const [f, setF] = useState({ q: '', kind: '', status: 'active', page: 1 });
  const change = (next: Partial<typeof f>) => setF({ ...f, page: 1, ...next });
  const [creating, setCreating] = useState(false);
  const list = useApi<Paginated<MineRow>>(`${a.path}/my-templates?${query({ ...f, q: useDebounced(f.q.trim()), pageSize: PAGE })}`);
  const total = list.data?.pagination.total ?? 0; const filtered = !!(f.q || f.kind || f.status !== 'active');
  const create = a.can('exam.manage') && <Button leftIcon="plus" onClick={() => setCreating(true)}>New template</Button>;
  return (
    <>
      <PageHead title="My templates" description="Templates that belong to your Academy. Nobody else sees them, and official templates are never changed by them." actions={create || undefined} />
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => change({ q })} placeholder="Search title" className="md:max-w-sm md:flex-1" />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:ms-auto md:w-[420px]">
            <Select id="m-kind" value={f.kind} onChange={(kind) => change({ kind })} options={[{ value: '', label: 'Custom and adapted' }, { value: 'academy_custom', label: 'Custom' }, { value: 'academy_adapted', label: 'Adapted from official' }]} />
            <Select id="m-status" value={f.status} onChange={(status) => change({ status })} options={[{ value: 'active', label: 'In use' }, { value: 'archived', label: 'Archived' }, { value: '', label: 'In use and archived' }]} />
          </div>
        </div>
        {loadState('your templates', list) ?? (total ? <OwnTable rows={list.data!.data} busy={list.loading} open={(id) => openOwn(a, id)} />
          : <EmptyState icon={filtered ? 'filter' : 'layers'} title={filtered ? 'No template matches' : 'No templates of your own yet'} body={filtered ? 'Try another word or filter.' : 'Adapt an official template, save an examination as a template, or start an empty one.'} action={filtered ? <Button variant="outline" onClick={() => setF({ q: '', kind: '', status: 'active', page: 1 })}>Clear search and filters</Button> : <Button variant="outline" onClick={() => a.go({ page: 'em', view: 'official' })}>Browse official templates</Button>} />)}
        {total > PAGE && <Pagination page={f.page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={(page) => setF({ ...f, page })} />}
      </Panel>
      {creating && <NewTemplate a={a} onClose={() => setCreating(false)} />}
    </>
  );
}
export const OwnTable = ({ rows, busy, open }: { rows: MineRow[]; busy?: boolean; open: (id: string) => void }) => (
  <Table busy={busy} head={['Template', 'Ownership', 'Official source', 'Version', 'Changed']}>{rows.map((t) => { const note = sourceNote(t.official); return (
    <tr key={t.id} className="hover:bg-surface-2"><td className="px-4 py-2.5"><RowTitle title={t.title} sub={[t.certificationName, t.totalQuestions != null && `${t.totalQuestions} questions`, t.durationMinutes != null && `${t.durationMinutes} minutes`].filter(Boolean).join(' · ')} onClick={() => open(t.id)} /></td>
      <td className="px-4 py-2.5"><Labels t={t} /></td>
      <td className="px-4 py-2.5">{t.official ? <><span className="block text-ink">{t.official.title}</span><span className="block text-[12px] text-ink-3">Version {t.official.versionNumber}</span>{note && <Badge tone={note.tone}>{note.label}</Badge>}</> : <span className="text-ink-3">None</span>}</td>
      <td className="whitespace-nowrap px-4">{t.publishedVersion ? `${t.publishedVersion.versionNumber} published` : 'Not published'}{t.draftVersion && <span className="block text-[12px] text-ink-3">{t.draftVersion.versionNumber} is a draft</span>}</td><td className="whitespace-nowrap px-4 text-ink-3">{when(t.updatedAt)}</td></tr>); })}</Table>
);

/* ---------------- dialogs with a title ---------------- */
export function TitleDialog({ heading, label, initial = '', hint, children, ready = true, onSave, onClose }: { heading: string; label: string; initial?: string; hint?: string; children?: ReactNode; ready?: boolean; onSave: (title: string) => Promise<unknown>; onClose: () => void }) {
  const [title, setTitle] = useState(initial);
  const { busy, error, run } = useChange();
  return (
    <Modal open title={heading} icon="layers" tone="info" onClose={() => { if (!busy) onClose(); }} footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!title.trim() || !ready} onClick={() => void run(() => onSave(title.trim()))}>{label}</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">{children}
        <Field label="Title" htmlFor="m-title" required hint={hint}><TextInput id="m-title" maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        {error && <Alert tone="error" title="Not saved">{error}</Alert>}</div>
    </Modal>
  );
}
type Made = { id: string; versionId: string };
function NewTemplate({ a, onClose }: { a: Academy; onClose: () => void }) {
  const options = useApi<Options>(`${a.path}/examinations/options`);
  const [certificationId, setCertification] = useState('');
  return (
    <TitleDialog heading="New template" label="Create draft" ready={!!certificationId} onClose={onClose} onSave={async (title) => { const made = await a.send<Made>('post', `${a.path}/my-templates`, { title, certificationId }); a.toast({ tone: 'success', title: 'Template created as a draft' }); openOwn(a, made.id); }}>
      <p>It starts empty and has no official source. Everything in it is your Academy’s own.</p>
      {loadState('the certifications', options) ?? <Field label="Certification" htmlFor="m-cert" required hint="This can’t be changed later."><Select id="m-cert" value={certificationId || null} onChange={setCertification} options={options.data!.certifications.map((c) => ({ value: c.id, label: c.name, hint: c.authority?.name }))} /></Field>}
    </TitleDialog>
  );
}
function AdaptDialog({ a, templateId, versionId }: { a: Academy; templateId: string; versionId: string }) {
  const found = useApi<PublishedTemplate>(`${a.path}/exam-templates/${encodeURIComponent(templateId)}`);
  const close = () => a.go({ page: 'em', view: 'templates' });
  const t = found.data;
  if (!t) return <Modal open title="Adapt an official template" icon="layers" tone="info" onClose={close} footer={<Button variant="outline" onClick={close}>Close</Button>}>{loadState('the official template', found)}</Modal>;
  if (t.version.id !== versionId) return <Modal open title="This version is no longer the current one" icon="layers" tone="info" onClose={close} footer={<Button onClick={() => a.go({ page: 'em', view: 'official', id: templateId })}>View the current version</Button>}><p className="text-[14px] text-ink-2">Only the published version of an official template can be adapted.</p></Modal>;
  return (
    <TitleDialog heading="Adapt for your Academy" label="Create copy" initial={`${t.title} (adapted)`.slice(0, 255)} onClose={close} onSave={async (title) => { const made = await a.send<Made>('post', `${a.path}/my-templates/adapt`, { title, templateId, templateVersionId: versionId }); a.toast({ tone: 'success', title: 'Copy created as a draft', body: 'Change what your Academy does differently, then publish it.' }); openOwn(a, made.id); }}>
      <p>You get your own copy of version {t.version.versionNumber} of “{t.title}”. The official template stays as it is. The copy always names this version as its source, and marks whatever you change as your own.</p>
    </TitleDialog>
  );
}

/* ---------------- one template ---------------- */
type Act = 'publish' | 'archive' | 'restore' | 'version' | 'dismiss';
const ACT: Record<Act, Confirmation & { done: string }> = {
  publish: { title: 'Publish this version?', body: 'Examinations can be created from it. It can’t be changed afterwards; you would start a new version. A version published before is replaced, and examinations made from it stay as they are.', label: 'Publish', icon: 'check-circle', tone: 'success', done: 'Version published' },
  version: { title: 'Start a new version?', body: 'The content is copied into a draft. The published version stays in use until you publish the new one.', label: 'Start new version', icon: 'copy', tone: 'info', done: 'New version started' },
  archive: { title: 'Archive this template?', body: 'No new examination can be made from it. Existing examinations go on, nothing is deleted, and you can restore it.', label: 'Archive', icon: 'archive', tone: 'warning', note: 'optional', noteLabel: 'Reason', done: 'Template archived' },
  restore: { title: 'Restore this template?', body: 'It can be used and changed again.', label: 'Restore', icon: 'refresh', tone: 'success', done: 'Template restored' },
  dismiss: { title: 'Keep your version?', body: 'You are no longer reminded of this official version in your list. Nothing else changes, and you can still compare.', label: 'Don’t remind us', icon: 'check-circle', tone: 'info', done: 'Reminder switched off' },
};
/** What this person can do with the template as it is. */
export function ownActions(t: Pick<MineDetail, 'status' | 'versions'>, can: Academy['can']): (Act | 'rename' | 'create')[] {
  const draft = t.versions.some((v) => v.status === 'draft'); const published = t.versions.some((v) => v.status === 'published');
  if (t.status === 'archived') return can('exam.manage') ? ['restore'] : [];
  return [...(published && can('examination.create') ? ['create' as const] : []), ...(can('exam.manage') ? [draft ? 'publish' as const : 'version' as const, 'rename' as const, 'archive' as const] : [])];
}
function OwnTemplate({ a, id, tab, version }: { a: Academy; id: string; tab: string; version?: string }) {
  const path = `${a.path}/my-templates/${encodeURIComponent(id)}`;
  const found = useApi<MineDetail>(path);
  const [asking, setAsking] = useState<Act | 'rename' | null>(null);
  const [changed, setChanged] = useState(0);
  const back = { label: 'My templates', onClick: () => a.go({ page: 'em', view: 'templates' }) };
  const t = found.data;
  if (!t) {
    const missing = found.error instanceof ApiError && found.error.status === 404;
    return <><PageHead title="Template" back={back} />{missing ? <EmptyState icon="layers" title="Template not found" body="It doesn’t exist in your Academy." /> : loadState('this template', found)}</>;
  }
  const actions = ownActions(t, a.can);
  const draft = t.versions.find((v) => v.status === 'draft'); const published = t.versions.find((v) => v.status === 'published');
  const shown = t.versions.find((v) => v.id === version) ?? draft ?? published ?? t.versions[0]!;
  const refresh = async () => { await found.reload(); setChanged((n) => n + 1); };
  const go = (next: string, v?: string) => a.go({ page: 'em', view: 'templates', id, filter: { tab: next, ...(v ? { version: v } : {}) } });
  const confirm = async (act: Act, note: string) => {
    if (act === 'publish') await a.send('post', `${path}/versions/${draft!.id}/publish`);
    else if (act === 'version') await a.send('post', `${path}/versions`, shown.status === 'draft' ? {} : { fromVersionId: shown.id });
    else if (act === 'dismiss') await a.send('post', `${path}/dismiss-update`, { versionId: t.official!.newerVersion!.id });
    else await a.send('post', `${path}/${act}`, act === 'archive' && note ? { reason: note } : act === 'archive' ? {} : undefined);
    a.toast({ tone: 'success', title: ACT[act].done });
    if (act === 'version' || act === 'publish') go('content');
    await refresh();
  };
  return (
    <>
      <PageHead title={t.title} back={back} meta={<Labels t={t} />} description={[t.certificationName, t.official && `based on “${t.official.title}”, version ${t.official.versionNumber}`].filter(Boolean).join(' · ')} actions={<>
        {actions.includes('create') && <Button leftIcon="plus" onClick={() => a.go({ page: 'em', view: 'new', filter: { template: id, version: published!.id, own: '1' } })}>Create examination</Button>}
        {(['publish', 'version', 'restore'] as const).filter((x) => actions.includes(x)).map((x) => <Button key={x} variant="outline" onClick={() => setAsking(x)}>{ACT[x].label}</Button>)}
        {actions.includes('archive') && <Menu trigger={({ toggle, open: on }) => <Button variant="outline" rightIcon="chevron-down" aria-haspopup="menu" aria-expanded={on} onClick={toggle}>More</Button>} items={[{ label: 'Rename', onSelect: () => setAsking('rename') }, { label: 'Archive', danger: true, onSelect: () => setAsking('archive') }]} />}</>} />
      <div className="mb-5 space-y-3">
        {t.status === 'archived' && <Alert tone="warning" title="Archived">No new examination can be made from it, and it can’t be changed until it is restored.</Alert>}
        {t.official && t.official.status !== 'published' && t.official.status !== 'superseded' && <ImpactAlert status={t.official.status} />}
        {t.official?.newerVersion && !t.official.dismissed && <Alert tone="info" title={`Version ${t.official.newerVersion.versionNumber} of the official template is available`} action={<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => go('compare')}>Compare</Button>{actions.includes('archive') && <Button size="sm" variant="ghost" onClick={() => setAsking('dismiss')}>Don’t remind us</Button>}</div>}>Your template stays as it is and keeps version {t.official.versionNumber} as its source.</Alert>}
      </div>
      <Tabs value={tab} onChange={(v) => go(v)} tabs={[{ value: 'content', label: 'Content' }, ...(t.official ? [{ value: 'compare', label: 'Compare with official' }] : []), { value: 'versions', label: 'Versions' }, { value: 'history', label: 'History' }]} />
      <div className="mt-5" key={`${tab}-${shown.id}-${changed}`}>
        {tab === 'content' && <Content a={a} path={path} v={shown} editable={t.status === 'active' && a.can('exam.manage')} onSaved={refresh} />}
        {tab === 'compare' && <Compare a={a} path={path} />}
        {tab === 'versions' && <VersionList versions={t.versions} open={(v) => go('content', v)} />}
        {tab === 'history' && <OwnHistory path={path} />}
      </div>
      {asking && asking !== 'rename' && <ConfirmAction c={ACT[asking]} onClose={() => setAsking(null)} onConfirm={(note) => confirm(asking, note)} />}
      {asking === 'rename' && <TitleDialog heading="Rename the template" label="Save" initial={t.title} onClose={() => setAsking(null)} onSave={async (title) => { await a.send('patch', path, { title }); a.toast({ tone: 'success', title: 'Template renamed' }); setAsking(null); await refresh(); }} />}
    </>
  );
}
function Content({ a, path, v, editable, onSaved }: { a: Academy; path: string; v: OwnVersion; editable: boolean; onSaved: () => Promise<void> }) {
  const { user } = useRealAuth();
  const found = useApi<VersionView>(`${path}/versions/${v.id}`);
  const [editing, setEditing] = useState(false);
  const t = found.data;
  if (!t) return <>{loadState('this version', found)}</>;
  const saved = () => { a.toast({ tone: 'success', title: 'Draft saved' }); void onSaved(); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3"><span className="text-[14px] font-semibold text-ink">Version {v.versionNumber}</span><StatusBadge s={VERSION[v.status]} />
        {editable && v.status === 'draft' && <Button size="sm" variant="outline" leftIcon={editing ? 'eye' : 'edit'} onClick={() => setEditing(!editing)}>{editing ? 'Stop editing' : 'Edit draft'}</Button>}</div>
      {t.blockers.length > 0 && <Alert tone="warning" title="Not ready to publish"><ul className="list-disc space-y-1 ps-5">{t.blockers.map((b) => <li key={b}>{b}</li>)}</ul></Alert>}
      {editing && user ? <StructureEditor own base={path} token={user.access_token} onSaved={saved} version={{ ...t.version, status: 'draft', revisionCounter: t.revisionCounter, domains: t.domains, sections: t.sections }} /> : <PublishedTemplateContent template={t} />}
    </div>
  );
}
function Compare({ a, path }: { a: Academy; path: string }) {
  const found = useApi<Comparison>(`${path}/comparison`);
  return <>{loadState('the comparison', found) ?? (found.data!.adapted ? <ComparisonView c={found.data!} a={a} /> : <EmptyState icon="layers" title="Nothing to compare" body="This template has no official source." />)}</>;
}
export function ComparisonView({ c, a }: { c: Extract<Comparison, { adapted: true }>; a: Pick<Academy, 'go' | 'can'> }) {
  const { official: o } = c; const newer = o.newerVersion;
  return (
    <div className="space-y-5">
      <Panel title="Official source" actions={newer && <>{a.can('exam.manage') && <Button size="sm" variant="outline" leftIcon="copy" onClick={() => a.go({ page: 'em', view: 'templates', filter: { adapt: o.templateId, version: newer.id } })}>Adapt version {newer.versionNumber}</Button>}{a.can('examination.create') && <Button size="sm" leftIcon="plus" onClick={() => a.go({ page: 'em', view: 'new', filter: { template: o.templateId, version: newer.id } })}>Create examination from it</Button>}</>}>
        <div className="space-y-4"><Facts rows={[['Template', o.title], ['Your source', `Version ${o.versionNumber}`], ['Newest version', newer ? `Version ${newer.versionNumber}` : 'The same']]} />
          <Alert tone="info" title="Nothing is changed by comparing">Your template, your examinations and the copies they keep stay as they are. A template or examination from the newer version is created next to them.</Alert></div>
      </Panel>
      <Panel title="What your Academy changed" pad={false}>{isSame(c.customised) ? <p className="p-5 text-[13px] text-ink-3">Nothing. Your version {c.ownVersion.versionNumber} has the content of the official version {o.versionNumber}.</p> : <ChangesView c={c.customised} from={`Official version ${o.versionNumber}`} to={`Your version ${c.ownVersion.versionNumber}`} />}</Panel>
      {c.officialChanges && newer && <Panel title={`What changed in the official version ${newer.versionNumber}`} pad={false}><ChangesView c={c.officialChanges} from={`Official version ${o.versionNumber}`} to={`Official version ${newer.versionNumber}`} /></Panel>}
      {c.againstNewest && newer && <Panel title={`Your version next to the official version ${newer.versionNumber}`} pad={false}><ChangesView c={c.againstNewest} from={`Your version ${c.ownVersion.versionNumber}`} to={`Official version ${newer.versionNumber}`} /></Panel>}
    </div>
  );
}
const VersionList = ({ versions, open }: { versions: OwnVersion[]; open: (id: string) => void }) => (
  <Panel pad={false}><Table head={['Version', 'Status', 'Started', 'Published', 'What changed']}>{versions.map((v) => <tr key={v.id} className="hover:bg-surface-2"><td className="px-4 py-2.5"><RowTitle title={`Version ${v.versionNumber}`} onClick={() => open(v.id)} /></td><td className="px-4"><StatusBadge s={VERSION[v.status]} /></td><td className="px-4 text-ink-3">{[when(v.createdAt), v.createdBy].filter(Boolean).join(' · ')}</td><td className="px-4 text-ink-3">{v.publishedAt ? [when(v.publishedAt), v.publishedBy].filter(Boolean).join(' · ') : '—'}</td><td className="px-4">{v.changeSummary ?? '—'}</td></tr>)}</Table></Panel>
);
const HISTORY: Record<string, string> = { created: 'Created without an official source', adapted: 'Copied from an official template', created_from_examination: 'Saved from an examination', renamed: 'Renamed', update_dismissed: 'Reminder of a newer official version switched off', archived: 'Archived', restored: 'Restored', version_started: 'New version started', edited: 'Draft changed', published: 'Published' };
const detailOf = ({ kind, details: d }: Entry) => (!d ? null : kind === 'renamed' ? `“${String(d.from)}” → “${String(d.to)}”` : kind === 'adapted' ? `From the official version ${String(d.officialVersionNumber)}` : kind === 'created_from_examination' ? `From version ${String(d.examinationVersionNumber)} of an examination` : typeof d.reason === 'string' ? d.reason : null);
export const OwnEntries = ({ items }: { items: Entry[] }) => <ol className="space-y-4">{items.map((h) => <li key={h.id} className="border-s-2 border-line ps-4 text-[13px]"><p className="text-ink"><span className="font-semibold">{HISTORY[h.kind] ?? h.kind}</span>{h.versionNumber && <span className="text-ink-3"> · version {h.versionNumber}</span>}</p><p className="text-ink-3">{[h.actorName ?? 'Unknown', when(h.createdAt)].join(' · ')}</p>{detailOf(h) && <p className="mt-1 text-ink-2">{detailOf(h)}</p>}</li>)}</ol>;
function OwnHistory({ path }: { path: string }) {
  const history = useApi<Entry[]>(`${path}/history`);
  return <Panel title="What happened">{loadState('the history', history) ?? (history.data!.length ? <OwnEntries items={history.data!} /> : <p className="text-[13px] text-ink-3">Nothing recorded yet.</p>)}</Panel>;
}

/** For a new examination: only what is published and in use. */
export function OwnPicker({ a }: { a: Academy }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const list = useApi<Paginated<MineRow>>(`${a.path}/my-templates?${query({ page, pageSize: PAGE, status: 'active', q: useDebounced(q.trim()) })}`);
  const total = list.data?.pagination.total ?? 0; const rows = list.data?.data ?? [];
  return (
    <>
      <PageHead title="Choose one of your templates" back={{ label: 'Create examination', onClick: () => a.go({ page: 'em', view: 'new' }) }} description="The published version is used. An examination keeps exactly that version." />
      <Panel pad={false}><div className="border-b border-line p-3"><SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search title" /></div>
        {loadState('your templates', list) ?? (total ? <ul className="divide-y divide-line">{rows.map((t) => { const suspended = t.official?.status === 'suspended'; return (
          <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5"><span className="min-w-0 flex-1 space-y-1"><span className="block font-semibold text-ink">{t.title}</span><Labels t={t} /><span className="block text-[13px] text-ink-3">{[t.certificationName, t.official && `based on official version ${t.official.versionNumber}`].filter(Boolean).join(' · ')}</span></span>
            {t.publishedVersion && !suspended ? <Button size="sm" onClick={() => a.go({ page: 'em', view: 'new', filter: { template: t.id, version: t.publishedVersion!.id, own: '1' } })}>Use version {t.publishedVersion.versionNumber}</Button> : <span className="text-[13px] text-ink-3">{suspended ? 'Its official version is suspended' : 'Not published yet'}</span>}</li>); })}</ul>
          : <EmptyState icon="layers" title={q ? 'No template matches' : 'No templates of your own yet'} body={q ? 'Try another word.' : 'You can adapt an official template or save an examination as a template.'} action={<Button variant="outline" onClick={() => (q ? setQ('') : a.go({ page: 'em', view: 'templates' }))}>{q ? 'Clear search' : 'My templates'}</Button>} />)}
        {total > PAGE && <Pagination page={page} pageCount={list.data!.pagination.totalPages} total={total} pageSize={PAGE} onPage={setPage} />}</Panel>
    </>
  );
}
