/* Official Certification Template Library — list + creation, real backend only. */
import { useEffect, useState } from 'react';
import { Alert, Button, EmptyState, Field, Modal, Select, TextInput, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { apiGet, apiPost } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { TPL_LABEL, TplStatusBadge, TplTabs, useTplNav, type TemplateSummary, type TplVersionStatus } from './kit';

type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
type Authority = { id: string; name: string; shortName: string | null };
type Certification = { id: string; name: string; authorityId: string | null };
type CertificationExam = { id: string; certificationId: string; name: string; code: string | null };
type TemplateRow = TemplateSummary & { versions: { id: string; versionNumber: number; status: TplVersionStatus }[] };

function latestStatus(t: TemplateRow): TplVersionStatus | null {
  if (!t.versions.length) return null;
  return [...t.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0]!.status;
}

function CreateTemplateDialog({ token, onClose, onSaved }: { token: string; onClose: () => void; onSaved: (t: TemplateSummary) => void }) {
  const [authorities, setAuthorities] = useState<Authority[]>([]);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [exams, setExams] = useState<CertificationExam[]>([]);
  const [authorityId, setAuthorityId] = useState('');
  const [certificationId, setCertificationId] = useState('');
  const [certificationExamId, setCertificationExamId] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token).then((r) => setAuthorities(r.data)).catch(() => {});
  }, [token]);
  useEffect(() => {
    if (!authorityId) { setCertifications([]); return; }
    apiGet<Paginated<Certification>>(`/platform-admin/certifications?authorityId=${authorityId}&pageSize=100`, token)
      .then((r) => setCertifications(r.data)).catch(() => {});
  }, [token, authorityId]);
  useEffect(() => {
    if (!certificationId) { setExams([]); return; }
    apiGet<Paginated<CertificationExam>>(`/platform-admin/certifications/${certificationId}/exams?pageSize=100`, token)
      .then((r) => setExams(r.data)).catch(() => {});
  }, [token, certificationId]);

  const save = async () => {
    if (!title.trim() || !certificationExamId) { setError('Choose a certification exam and enter a title.'); return; }
    setSaving(true); setError(null);
    try {
      const saved = await apiPost<TemplateSummary>('/platform-admin/certification-templates', token, {
        title: title.trim(), certificationExamId,
      });
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="lg" icon="layers" title="Create official template"
      description="Starts as a draft, version 1. One official template exists per certification exam."
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Creating…' : 'Create template'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Could not create">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Title" htmlFor="tf-title" required className="sm:col-span-2"><TextInput id="tf-title" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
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

const STATUS_FILTERS: TplVersionStatus[] = ['draft', 'in_review', 'changes_requested', 'verified', 'published', 'suspended', 'retired'];

export function TemplateLibraryPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goTpl } = useTplNav();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rows, setRows] = useState<TemplateRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'' | TplVersionStatus>('');
  const [creating, setCreating] = useState(false);

  const load = () => {
    setState('loading');
    apiGet<Paginated<TemplateSummary>>('/platform-admin/certification-templates?pageSize=100', token)
      .then(async (r) => {
        const withVersions = await Promise.all(
          r.data.map((t) => apiGet<TemplateRow>(`/platform-admin/certification-templates/${t.id}`, token).catch(() => ({ ...t, versions: [] }))),
        );
        setRows(withVersions);
        setState('ready');
      })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = (s: TplVersionStatus) => rows.filter((t) => latestStatus(t) === s).length;
  const visible = statusFilter ? rows.filter((t) => latestStatus(t) === statusFilter) : rows;
  const create = <Button leftIcon="plus" onClick={() => setCreating(true)}>Create template</Button>;

  return (
    <>
      <AdminHeader title="Official Certification Templates" description="The governed, publishable structure of each certification exam — domains, objectives, exam configuration and the evidence behind them." actions={create} />
      <TplTabs value="tpl-library" />
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <KpiTile label="Total" value={rows.length} icon="layers" tone="brand" onClick={() => setStatusFilter('')} />
        {STATUS_FILTERS.map((s) => (
          <KpiTile key={s} label={TPL_LABEL[s]} value={n(s)} icon="file" tone={s === 'published' ? 'success' : s === 'rejected' || s === 'suspended' ? 'error' : 'neutral'} onClick={() => setStatusFilter(s)} />
        ))}
      </div>
      <Panel className="mt-5" pad={false} title="Templates" actions={<span className="text-[12px] text-ink-3">{visible.length} of {rows.length}</span>}>
        {state === 'loading' ? <TableSkeleton cols={4} /> : state === 'error' ? <LoadError what="certification templates" onRetry={load} /> : visible.length === 0 ? (
          <EmptyState icon="layers" title={rows.length ? 'No templates match' : 'No official templates yet'} body={rows.length ? 'Change the filter.' : 'Create the first official template for a certification exam.'} action={!rows.length ? create : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Title', 'Latest version', 'Status', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{visible.map((t) => {
                const latest = [...t.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];
                return (
                  <tr key={t.id} className="hover:bg-surface-2 cursor-pointer" onClick={() => goTpl('tpl-library', 'template', { id: t.id })}>
                    <td className="px-4 py-3"><button onClick={(e) => { e.stopPropagation(); goTpl('tpl-library', 'template', { id: t.id }); }} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.title}</button></td>
                    <td className="px-4 py-3 tabular">{latest ? `v${latest.versionNumber}` : '—'}</td>
                    <td className="px-4 py-3">{latest ? <TplStatusBadge s={latest.status} /> : '—'}</td>
                    <td className="px-4 py-3 text-ink-3">{t.updatedAt?.slice(0, 10) ?? '—'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Panel>
      {creating && (
        <CreateTemplateDialog token={token} onClose={() => setCreating(false)}
          onSaved={(t) => { toast({ tone: 'success', title: 'Template created' }); setCreating(false); goTpl('tpl-library', 'template', { id: t.id }); }} />
      )}
    </>
  );
}
