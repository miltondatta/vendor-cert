/* Official Certification Template Library — verification queue, real backend only.
   No dedicated cross-template "in review" endpoint exists (the API design
   doc's endpoint table doesn't ask for one), so this aggregates client-side
   from the template list — acceptable at this phase's scale; a platform
   with many templates would want a proper backend query instead. */
import { useEffect, useState } from 'react';
import { EmptyState, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton } from '@/features/admin/core/kit';
import { apiGet } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { TplStatusBadge, TplTabs, useTplNav, type TemplateSummary, type TemplateVersion } from './kit';

type Paginated<T> = { data: T[]; pagination: { total: number } };
type Row = { template: TemplateSummary; version: TemplateVersion };

export function VerificationQueuePage() {
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goTpl } = useTplNav();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rows, setRows] = useState<Row[]>([]);

  const load = () => {
    setState('loading');
    apiGet<Paginated<TemplateSummary>>('/platform-admin/certification-templates?pageSize=100', token)
      .then(async (r) => {
        const details = await Promise.all(
          r.data.map((t) => apiGet<TemplateSummary & { versions: TemplateVersion[] }>(`/platform-admin/certification-templates/${t.id}`, token).catch(() => null)),
        );
        setRows(
          details.flatMap((t) => (t ? t.versions.filter((v) => v.status === 'in_review').map((version) => ({ template: t, version })) : [])),
        );
        setState('ready');
      })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <AdminHeader title="Verification Queue" description="Template versions awaiting an independent reviewer's decision." />
      <TplTabs value="tpl-verify" />
      <Panel className="mt-5" pad={false} title="Awaiting review" actions={<span className="text-[12px] text-ink-3">{rows.length}</span>}>
        {state === 'loading' ? <TableSkeleton cols={3} /> : state === 'error' ? <LoadError what="the verification queue" onRetry={load} /> : rows.length === 0 ? (
          <EmptyState icon="badge-check" title="Nothing awaiting review" body="Versions appear here once their author submits them." />
        ) : (
          <ul className="divide-y divide-line">{rows.map(({ template, version }) => (
            <li key={version.id}>
              <button onClick={() => goTpl('tpl-library', 'template', { id: template.id })} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
                <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{template.title}</span><span className="ml-2 text-[12px] text-ink-3">Version {version.versionNumber}</span></span>
                <TplStatusBadge s={version.status} />
                <span className="text-[12px] text-ink-3">{version.submittedAt?.replace('T', ' ').slice(0, 16) ?? '—'}</span>
              </button>
            </li>
          ))}</ul>
        )}
      </Panel>
    </>
  );
}
