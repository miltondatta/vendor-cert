/* Official Certification Template Library — what waits for a reviewer or a publisher. Real backend only. */
import { useState } from 'react';
import { EmptyState, Pagination, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton } from '@/features/admin/core/kit';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { useApi } from '@/services/auth/useApi';
import { TplStatusBadge, TplTabs, useTplNav, when, type Paginated, type TemplateRow } from './kit';
import { MyAssignedTemplatesPage } from './my-assignments';

const PAGE = 20;

function Queue({ status, title, empty }: { status: 'in_review' | 'verified'; title: string; empty: string }) {
  const { goTpl } = useTplNav();
  const [page, setPage] = useState(1);
  const list = useApi<Paginated<TemplateRow>>(`/platform-admin/certification-templates?status=active&versionStatus=${status}&page=${page}&pageSize=${PAGE}`);
  const rows = (list.data?.data ?? []).flatMap((template) => template.versions.filter((v) => v.status === status).map((version) => ({ template, version })));
  const total = list.data?.pagination.total ?? 0;
  return (
    <Panel className="mt-5" pad={false} title={title}>
      {list.error ? <LoadError what="the queue" onRetry={() => void list.reload()} /> : !list.data ? <TableSkeleton cols={3} /> : rows.length === 0 ? <EmptyState icon="badge-check" title="Nothing waiting" body={empty} /> : (
        <ul className="divide-y divide-line">{rows.map(({ template, version }) => (
          <li key={version.id}>
            <button onClick={() => goTpl('tpl-library', 'template', { id: template.id, filter: { version: version.id } })} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
              <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{template.title}</span><span className="ms-2 text-[12px] text-ink-3">Version {version.versionNumber}</span></span>
              <TplStatusBadge s={version.status} /><span className="text-[12px] text-ink-3">Submitted {when(version.submittedAt)}</span>
            </button>
          </li>
        ))}</ul>
      )}
      {total > PAGE && <Pagination page={page} pageCount={Math.ceil(total / PAGE)} total={total} pageSize={PAGE} onPage={setPage} />}
    </Panel>
  );
}

/**
 * Milestone 01 §6/§7 — who sees what here depends on the account's own permissions,
 * enforced by the backend, never decided by this component alone:
 * - Platform Admin / Super Admin (holds `certification.template.create`, and so is
 *   exempt from per-template assignment) sees every template platform-wide, same as before.
 * - A plain Template Reviewer (holds `.verify`, not `.create`) sees only templates
 *   explicitly assigned to them — "My Assigned Templates" — never a global queue.
 * - Publishing stays unrestricted by assignment (per the brief, assignment scopes
 *   verification only), so anyone holding `.publish` still sees every verified
 *   version waiting for a publisher, assigned to them or not.
 */
export function VerificationQueuePage() {
  const { contexts } = useRealAuth();
  const permissions = contexts?.platformPermissions ?? [];
  const mayActGlobally = permissions.includes('certification.template.create');
  const mayVerify = permissions.includes('certification.template.verify');
  const mayPublish = permissions.includes('certification.template.publish');

  if (!mayActGlobally && mayVerify) {
    return (
      <>
        <MyAssignedTemplatesPage />
        {mayPublish && <Queue status="verified" title="Verified, waiting for a publisher" empty="Versions appear here once a reviewer has verified them." />}
      </>
    );
  }
  return (
    <>
      <AdminHeader title="Template Verification" description="Each version needs three people: its author, an independent reviewer who verifies it, and a publisher who did neither." />
      <TplTabs value="tpl-verify" />
      {(mayActGlobally || mayVerify) && <Queue status="in_review" title="Waiting for a reviewer" empty="Versions appear here once their author submits them." />}
      <Queue status="verified" title="Verified, waiting for a publisher" empty="Versions appear here once a reviewer has verified them." />
    </>
  );
}
