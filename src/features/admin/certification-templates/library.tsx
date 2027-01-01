/* Official Certification Template Library — list + creation, real backend only. */
import { useEffect, useState } from 'react';
import { Alert, Badge, Button, EmptyState, Field, Modal, Pagination, SearchField, Select, TextInput, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { can } from '@/features/admin/blueprints/workflow';
import { useDebounced } from '@/features/organization-members/api';
import { apiGet, apiPost } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { useApi } from '@/services/auth/useApi';
import { InformationBadges, TPL_LABEL, TplStatusBadge, TplTabs, useTplNav, type Paginated, type TemplateRow, type TemplateSummary, type TplVersionStatus } from './kit';
import { MyAssignedTemplatesPage } from './my-assignments';

type Authority = { id: string; name: string; shortName: string | null };
type Certification = { id: string; name: string; authorityId: string | null };
type CertificationExam = { id: string; certificationId: string; name: string; code: string | null };
function CreateTemplateDialog({ token, onClose, onSaved }: { token: string; onClose: () => void; onSaved: (t: TemplateSummary) => void }) {
  const [authorities, setAuthorities] = useState<Authority[]>([]);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [exams, setExams] = useState<CertificationExam[]>([]);
  const [authorityId, setAuthorityId] = useState('');
  const [certificationId, setCertificationId] = useState('');
  const [certificationExamId, setCertificationExamId] = useState('');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token).then((r) => setAuthorities(r.data)).catch(() => setError('The choices could not be loaded. Close this window and try again.'));
  }, [token]);
  useEffect(() => {
    if (!authorityId) { setCertifications([]); return; }
    apiGet<Paginated<Certification>>(`/platform-admin/certifications?authorityId=${authorityId}&pageSize=100`, token)
      .then((r) => setCertifications(r.data)).catch(() => setError('The choices could not be loaded. Close this window and try again.'));
  }, [token, authorityId]);
  useEffect(() => {
    if (!certificationId) { setExams([]); return; }
    apiGet<Paginated<CertificationExam>>(`/platform-admin/certifications/${certificationId}/exams?pageSize=100`, token)
      .then((r) => setExams(r.data)).catch(() => setError('The choices could not be loaded. Close this window and try again.'));
  }, [token, certificationId]);

  const save = async () => {
    if (!title.trim() || !certificationExamId) { setError('Choose a certification exam and enter a title.'); return; }
    setSaving(true); setError(null);
    try {
      const saved = await apiPost<TemplateSummary>('/platform-admin/certification-templates', token, {
        title: title.trim(), code: code.trim() || undefined, certificationExamId,
      });
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="lg" icon="layers" title="Create exam template"
      description="Starts as a draft, version 1. One template exists per certification exam."
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Creating…' : 'Create template'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Could not create">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Title" htmlFor="tf-title" required><TextInput id="tf-title" maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Code" htmlFor="tf-code" optional hint="Short and unique."><TextInput id="tf-code" maxLength={50} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label="Certification authority" htmlFor="tf-auth" required>
          <Select id="tf-auth" options={authorities.map((a) => ({ value: a.id, label: a.shortName ?? a.name }))} value={authorityId} onChange={(v) => { setAuthorityId(v); setCertificationId(''); setCertificationExamId(''); }} placeholder="Choose…" />
        </Field>
        <Field label="Certification" htmlFor="tf-cert" required>
          <Select id="tf-cert" options={certifications.map((c) => ({ value: c.id, label: c.name }))} value={certificationId} onChange={(v) => { setCertificationId(v); setCertificationExamId(''); }} placeholder={authorityId ? 'Choose…' : 'Choose an authority first'} />
        </Field>
        <Field label="Certification exam" htmlFor="tf-exam" required className="sm:col-span-2">
          <Select id="tf-exam" options={exams.map((e) => ({ value: e.id, label: e.code ? `${e.name} (${e.code})` : e.name }))} value={certificationExamId} onChange={setCertificationExamId} placeholder={certificationId ? 'Choose…' : 'Choose a certification first'} />
        </Field>
      </div>
    </Modal>
  );
}

const PAGE = 20;
const FILTERS = [{ value: '', label: 'Any status' }, ...Object.entries(TPL_LABEL).map(([value, label]) => ({ value, label: `Has a version: ${label}` }))];

export function TemplateLibraryPage() {
  const { toast } = useAdmin();
  const { user, contexts } = useRealAuth();
  const token = user?.access_token ?? '';
  const permissions = contexts?.platformPermissions ?? [];
  const mayCreate = can({ userId: undefined, permissions }, 'create');
  // A plain Template Reviewer (holds `.verify`, not `.create`) is assignment-scoped, same
  // as on the Template Verification page: the unrestricted library list is every template
  // platform-wide, so it stays off-limits until something is actually assigned to them.
  const mayVerify = permissions.includes('certification.template.verify');
  const { goTpl } = useTplNav();
  const [status, setStatus] = useState<'' | TplVersionStatus>('');
  const [archived, setArchived] = useState('active');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [authorityId, setAuthorityId] = useState('');
  const [certificationId, setCertificationId] = useState('');
  const params = new URLSearchParams({ status: archived, page: String(page), pageSize: String(PAGE) });
  for (const [key, value] of Object.entries({ versionStatus: status, q: useDebounced(q.trim()), authorityId, certificationId })) if (value) params.set(key, value);
  const list = useApi<Paginated<TemplateRow>>(`/platform-admin/certification-templates?${params}`);
  const authorities = useApi<{ data: Authority[] }>('/certification-authorities?pageSize=100');
  const certifications = useApi<Paginated<Certification>>(authorityId ? `/platform-admin/certifications?authorityId=${authorityId}&pageSize=100` : null);
  const rows = list.data?.data ?? [];
  const total = list.data?.pagination.total ?? 0;
  const filtered = !!(status || q || authorityId || certificationId) || archived !== 'active';
  const create = mayCreate ? <Button leftIcon="plus" onClick={() => setCreating(true)}>Create template</Button> : undefined;

  if (!mayCreate && mayVerify) return <MyAssignedTemplatesPage />;

  return (
    <>
      <AdminHeader title="Exam Templates" description="The structure of each certification exam. Every value says whether it is verified, unverified, not disclosed or only a recommendation. Academies see published templates only." actions={create} />
      <TplTabs value="tpl-library" />
      <div className="mt-4"><SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search title, certification or exam code" /></div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Authority" htmlFor="tl-auth"><Select id="tl-auth" options={[{ value: '', label: 'All authorities' }, ...(authorities.data?.data ?? []).map((a) => ({ value: a.id, label: a.shortName ?? a.name }))]} value={authorityId} onChange={(v) => { setAuthorityId(v); setCertificationId(''); setPage(1); }} /></Field>
        <Field label="Certification" htmlFor="tl-cert"><Select id="tl-cert" options={[{ value: '', label: authorityId ? 'All certifications' : 'Choose an authority first' }, ...(authorityId ? certifications.data?.data ?? [] : []).map((c) => ({ value: c.id, label: c.name }))]} value={certificationId} onChange={(v) => { setCertificationId(v); setPage(1); }} /></Field>
        <Field label="Status" htmlFor="tl-status"><Select id="tl-status" options={FILTERS} value={status} onChange={(v) => { setStatus(v as '' | TplVersionStatus); setPage(1); }} /></Field>
        <Field label="Show" htmlFor="tl-show"><Select id="tl-show" options={[{ value: 'active', label: 'Templates in use' }, { value: 'archived', label: 'Archived templates' }]} value={archived} onChange={(v) => { setArchived(v); setPage(1); }} /></Field>
      </div>
      <Panel className="mt-5" pad={false} title="Templates">
        {list.error ? <LoadError what="exam templates" onRetry={() => void list.reload()} /> : !list.data ? <TableSkeleton cols={4} /> : rows.length === 0 ? (
          <EmptyState icon="layers" title={filtered ? 'No templates match' : 'No exam templates yet'} body={filtered ? 'Change the filters.' : 'A template describes one certification exam and is published after independent review.'} action={filtered ? undefined : create} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Template', 'Authority', 'Latest version', 'Information', 'Published version', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((t) => {
                const latest = t.versions[0];
                const live = t.versions.find((v) => v.status === 'published');
                return (
                  <tr key={t.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3"><button onClick={() => goTpl('tpl-library', 'template', { id: t.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.title}</button>{t.code && <span className="ms-2 text-ink-3">{t.code}</span>}{t.status === 'archived' && <span className="ms-2"><Badge tone="neutral">Archived</Badge></span>}<span className="block text-ink-3">{[t.certificationName, t.examCode].filter(Boolean).join(' · ')}</span></td>
                    <td className="px-4 py-3">{t.authorityName ?? '—'}</td>
                    <td className="px-4 py-3">{latest ? <span className="flex items-center gap-2 tabular">v{latest.versionNumber}<TplStatusBadge s={latest.status} /></span> : '—'}</td>
                    <td className="px-4 py-3"><InformationBadges i={t.information} /></td>
                    <td className="px-4 py-3 tabular">{live ? `v${live.versionNumber}` : 'None'}</td>
                    <td className="px-4 py-3 text-ink-3">{t.updatedAt.slice(0, 10)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
        {total > PAGE && <Pagination page={page} pageCount={Math.ceil(total / PAGE)} total={total} pageSize={PAGE} onPage={setPage} />}
      </Panel>
      {creating && (
        <CreateTemplateDialog token={token} onClose={() => setCreating(false)}
          onSaved={(t) => { toast({ tone: 'success', title: 'Template created' }); setCreating(false); goTpl('tpl-library', 'template', { id: t.id }); }} />
      )}
    </>
  );
}
