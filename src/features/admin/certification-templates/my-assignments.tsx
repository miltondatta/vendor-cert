/* Official Certification Template Library — the Template Reviewer's own dashboard
   (Milestone 01 §6): "My Assigned Templates", "Pending Verification", "Under
   Review", "Verified", "Rejected" and "Returned for Correction" — filtered at
   the database query level from the signed-in account's own identity, never
   the frontend. See backend's TemplateReviewerDashboardService. Real backend only. */
import { useState } from 'react';
import { EmptyState, Tabs, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton } from '@/features/admin/core/kit';
import { useApi } from '@/services/auth/useApi';
import { TplStatusBadge, TplTabs, useTplNav, when, type TplVersionStatus } from './kit';

type Row = {
  version: { id: string; templateId: string; versionNumber: number; status: TplVersionStatus; submittedAt: string | null };
  template: { id: string; title: string; code: string | null } | null;
};
type Dashboard = { tab: string; counts: Record<string, number>; templates: Row[] };

const TABS: { value: string; label: string; empty: string }[] = [
  { value: 'assigned', label: 'My Assigned Templates', empty: 'No templates are assigned to you yet. A Platform Admin assigns which templates you review.' },
  { value: 'pending', label: 'Pending Verification', empty: 'Nothing assigned to you is waiting for review.' },
  { value: 'under_review', label: 'Under Review', empty: 'Nothing assigned to you is under review.' },
  { value: 'verified', label: 'Verified', empty: 'You haven’t verified anything yet.' },
  { value: 'rejected', label: 'Rejected', empty: 'You haven’t rejected anything.' },
  { value: 'returned', label: 'Returned for Correction', empty: 'You haven’t returned anything for correction.' },
];

/** Shown to a plain Template Reviewer (no `certification.template.create`): assignment-scoped, never the global queue. */
export function MyAssignedTemplatesPage() {
  const { goTpl, rtab } = useTplNav();
  const [tab, setTab] = useState(TABS.some((t) => t.value === rtab) ? (rtab as string) : 'assigned');
  const data = useApi<Dashboard>(`/platform-admin/certification-templates/my-assignments?tab=${tab}`);
  const spec = TABS.find((t) => t.value === tab)!;
  const change = (v: string) => { setTab(v); goTpl('tpl-verify', undefined, { tab: v }); };
  return (
    <>
      <AdminHeader title="Template Verification" description="Only templates a Platform Admin has explicitly assigned to you for review. You can’t verify, reject or return any other template, including by its id." />
      <TplTabs value="tpl-verify" />
      <div className="mt-4"><Tabs value={tab} onChange={change} tabs={TABS.map((t) => ({ value: t.value, label: t.label, count: data.data?.counts[t.value] }))} /></div>
      <Panel className="mt-5" pad={false} title={spec.label}>
        {data.error ? <LoadError what="your assigned templates" onRetry={() => void data.reload()} /> : !data.data ? <TableSkeleton cols={3} /> : data.data.templates.length === 0 ? (
          <EmptyState icon="badge-check" title="Nothing here" body={spec.empty} />
        ) : (
          <ul className="divide-y divide-line">{data.data.templates.map(({ version, template }) => (
            <li key={version.id}>
              <button disabled={!template} onClick={() => template && goTpl('tpl-library', 'template', { id: template.id, filter: { version: version.id } })}
                className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3 text-start', template ? cx('cursor-pointer hover:bg-surface-2', focusRing) : 'cursor-default opacity-60')}>
                <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{template?.title ?? 'Unknown template'}</span>{template?.code && <span className="ms-2 text-ink-3">{template.code}</span>}<span className="ms-2 text-[12px] text-ink-3">Version {version.versionNumber}</span></span>
                <TplStatusBadge s={version.status} /><span className="text-[12px] text-ink-3">Submitted {when(version.submittedAt)}</span>
              </button>
            </li>
          ))}</ul>
        )}
      </Panel>
    </>
  );
}
