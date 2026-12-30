/* Phase 5A §7 — the Platform Admin review monitoring dashboard: counts and a filterable list of
   published official templates by where they stand against their review date. Real backend only. */
import { useState } from 'react';
import { Badge, DatePicker, EmptyState, KpiCard, Pagination, Select, cx, focusRing, type Tone } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton } from '@/features/admin/core/kit';
import { useApi } from '@/services/auth/useApi';
import { TplTabs, useTplNav, when } from './kit';

type ReviewStatus = 'missing_date' | 'approaching' | 'due_today' | 'overdue' | 'under_review' | 'recently_reviewed' | 'on_track';
type Row = {
  templateId: string; code: string | null; title: string; versionId: string; versionNumber: number;
  versionStatus: string; nextReviewOn: string | null; lastVerifiedOn: string | null;
  reviewStatus: Exclude<ReviewStatus, 'under_review' | 'recently_reviewed'>; underReview: boolean; recentlyReviewed: boolean;
};
type Dashboard = {
  summary: { totalPublished: number; approaching: number; dueToday: number; overdue: number; missingDate: number; underReview: number; recentlyReviewed: number };
  data: Row[]; pagination: { page: number; pageSize: number; total: number; totalPages: number };
};
const STATUS_TONE: Record<Row['reviewStatus'], Tone> = { missing_date: 'neutral', overdue: 'error', due_today: 'warning', approaching: 'info', on_track: 'success' };
const STATUS_LABEL: Record<Row['reviewStatus'], string> = { missing_date: 'No review date', overdue: 'Overdue', due_today: 'Due today', approaching: 'Approaching', on_track: 'On track' };
const PAGE = 20;

const toDateInput = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');

export function TemplateReviewsPage() {
  const { goTpl } = useTplNav();
  const [page, setPage] = useState(1);
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);
  const [dueFrom, setDueFrom] = useState<Date | null>(null);
  const [dueTo, setDueTo] = useState<Date | null>(null);
  const params = new URLSearchParams({ page: String(page), limit: String(PAGE) });
  if (reviewStatus) params.set('reviewStatus', reviewStatus);
  if (dueFrom) params.set('dueFrom', toDateInput(dueFrom));
  if (dueTo) params.set('dueTo', toDateInput(dueTo));
  const list = useApi<Dashboard>(`/platform-admin/certification-template-reviews?${params}`);
  const s = list.data?.summary;

  return (
    <>
      <AdminHeader title="Template Reviews" description="Published official templates, by where they stand against their next review date. Setting a date and recording a review happen on the template itself." />
      <TplTabs value="tpl-reviews" />

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <KpiCard label="Published" value={String(s?.totalPublished ?? '—')} icon="layers" />
        <KpiCard label="Overdue" value={String(s?.overdue ?? '—')} icon="alert" invert />
        <KpiCard label="Due today" value={String(s?.dueToday ?? '—')} icon="clock" invert />
        <KpiCard label="Approaching" value={String(s?.approaching ?? '—')} icon="calendar" />
        <KpiCard label="No review date" value={String(s?.missingDate ?? '—')} icon="help" invert />
        <KpiCard label="Under review" value={String(s?.underReview ?? '—')} icon="eye" />
        <KpiCard label="Recently reviewed" value={String(s?.recentlyReviewed ?? '—')} icon="badge-check" />
      </div>

      <Panel className="mt-5" pad={false} title="Templates">
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-3">
          <div className="w-48">
            <Select id="rv-status" placeholder="Every status" value={reviewStatus} onChange={(v) => { setReviewStatus(v); setPage(1); }}
              options={[
                { value: 'overdue', label: 'Overdue' }, { value: 'due_today', label: 'Due today' }, { value: 'approaching', label: 'Approaching' },
                { value: 'on_track', label: 'On track' }, { value: 'missing_date', label: 'No review date' },
                { value: 'under_review', label: 'Under review' }, { value: 'recently_reviewed', label: 'Recently reviewed' },
              ]} />
          </div>
          <div className="flex items-end gap-2">
            <span className="pb-2 text-[12px] text-ink-3">Due</span>
            <DatePicker id="rv-from" value={dueFrom} onChange={(d) => { setDueFrom(d); setPage(1); }} placeholder="From" />
            <span className="pb-2 text-[12px] text-ink-3">to</span>
            <DatePicker id="rv-to" value={dueTo} onChange={(d) => { setDueTo(d); setPage(1); }} placeholder="To" />
          </div>
        </div>
        {list.error ? <LoadError what="the dashboard" onRetry={() => void list.reload()} /> : !list.data ? <TableSkeleton cols={4} /> : list.data.data.length === 0 ? (
          <EmptyState icon="clock" title="Nothing matches these filters" />
        ) : (
          <ul className="divide-y divide-line">{list.data.data.map((r) => (
            <li key={r.versionId}>
              <button onClick={() => goTpl('tpl-library', 'template', { id: r.templateId, filter: { version: r.versionId } })} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
                <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{r.title}</span><span className="ms-2 text-[12px] text-ink-3">Version {r.versionNumber} · {r.versionStatus}</span></span>
                <Badge tone={STATUS_TONE[r.reviewStatus]}>{STATUS_LABEL[r.reviewStatus]}</Badge>
                {r.underReview && <Badge tone="info">Under review</Badge>}
                {r.recentlyReviewed && <Badge tone="success">Recently reviewed</Badge>}
                <span className="text-[12px] text-ink-3">Next review {r.nextReviewOn ? when(r.nextReviewOn) : '—'}</span>
              </button>
            </li>
          ))}</ul>
        )}
        {!!list.data && list.data.pagination.total > PAGE && <Pagination page={page} pageCount={list.data.pagination.totalPages} total={list.data.pagination.total} pageSize={PAGE} onPage={setPage} />}
      </Panel>
    </>
  );
}
