/* Platform Admin Dashboard — real data only. Every number here comes from
   GET /platform-admin/dashboard/overview and GET /platform-admin/corporate
   on the live backend (DashboardService, backend/src/modules/platform-administration/dashboard.service.ts),
   not from seed/demo data. There is no historical snapshot on the backend yet,
   so there is no trend/delta/sparkline here — that would have to be invented. */
import { useCallback, useEffect, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, KpiCard, Skeleton, cx, focusRing } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiGet } from '@/services/auth/apiClient';
import { AdminHeader, LoadError, useAdmin, type AdminRoute } from '@/features/admin/core/kit';

type Overview = {
  users: { total: number; active: number; inactive: number; suspended: number; pending: number; recentlyRegistered: number };
  academies: { total: number; pending: number; active: number; suspended: number; rejected: number; terminated: number; pendingApplications: number };
  recentActivity: { id: string; action: string; targetType: string | null; targetId: string | null; createdAt: string }[];
};
type CorporateSummary = { pagination: { total: number }; data: { id: string; legalName: string; status: string }[] };

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  const diffMin = Math.round((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `${diffH} h ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const actionLabel = (action: string) => action.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function DashboardPage() {
  const { go } = useAdmin();
  const { user, me } = useRealAuth();
  const token = user?.access_token;
  const [overview, setOverview] = useState<Overview | null>(null);
  const [corporate, setCorporate] = useState<CorporateSummary | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [updated, setUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setState('loading');
    try {
      const [ov, corp] = await Promise.all([
        apiGet<Overview>('/platform-admin/dashboard/overview', token),
        apiGet<CorporateSummary>('/platform-admin/corporate?pageSize=50', token),
      ]);
      setOverview(ov);
      setCorporate(corp);
      setUpdated(new Date());
      setState('ready');
    } catch {
      setState('error');
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  // A failed refresh never clears already-loaded data: the frame and the
  // last good numbers stay up, with a small inline notice, rather than the
  // whole page vanishing (a stale KPI is still more useful than a blank one).
  if (state === 'error' && !overview) return <><AdminHeader title="Dashboard" /><LoadError what="the platform overview" onRetry={load} /></>;
  const isInitialLoading = state === 'loading' && !overview;

  const totalOrgs = (overview?.academies.total ?? 0) + (corporate?.pagination.total ?? 0);
  const pendingCorporate = corporate?.data.filter((c) => c.status === 'pending_approval') ?? [];
  const kpis: { label: string; v: number; icon: IconName; to: AdminRoute }[] = overview ? [
    { label: 'Total registered users', v: overview.users.total, icon: 'users', to: { name: 'users' } },
    { label: 'Active users', v: overview.users.active, icon: 'user', to: { name: 'users', filter: { status: ['Active'] } } },
    { label: 'Pending user accounts', v: overview.users.pending, icon: 'mail', to: { name: 'users', filter: { status: ['Pending'] } } },
    { label: 'Total organizations', v: totalOrgs, icon: 'building', to: { name: 'orgs' } },
    { label: 'Active Academies', v: overview.academies.active, icon: 'store', to: { name: 'orgs', filter: { type: 'Academy', status: ['Active'] } } },
    { label: 'Pending Academy applications', v: overview.academies.pendingApplications, icon: 'clipboard', to: { name: 'orgs', filter: { type: 'Academy', status: ['Pending'] } } },
    { label: 'Corporate organizations', v: corporate?.pagination.total ?? 0, icon: 'briefcase', to: { name: 'orgs', filter: { type: 'Corporate' } } },
    { label: 'Suspended accounts', v: overview.users.suspended, icon: 'lock', to: { name: 'users', filter: { status: ['Suspended'] } } },
  ] : [];

  return (
    <>
      <AdminHeader title={`Welcome back${me?.firstName ? `, ${me.firstName}` : ''}`}
        description={updated ? <>Live platform counts, read from the database just now. <span className="text-ink-3">Updated {fmtWhen(updated.toISOString())}.</span></> : undefined}
        actions={<Button variant="outline" leftIcon="refresh" loading={state === 'loading'} onClick={load}>Refresh</Button>} />

      {state === 'error' && overview && (
        <div className="mb-5"><Alert tone="warning" title="Couldn’t refresh" action={<Button size="sm" variant="outline" onClick={load}>Retry</Button>}>Showing the last numbers loaded successfully, from {updated ? fmtWhen(updated.toISOString()) : 'earlier'}. The admin service didn’t respond to the retry.</Alert></div>
      )}
      {state === 'ready' && overview && overview.users.total === 0 && (
        <div className="mb-5"><Alert tone="info" title="No platform activity yet">This is how the dashboard looks before any account has registered. Numbers update automatically as people sign up and organizations apply.</Alert></div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(isInitialLoading ? Array.from({ length: 8 }) : kpis).map((k, i) => {
          const kpi = k as typeof kpis[number] | undefined;
          return (
            <button key={kpi?.label ?? i} disabled={!kpi} onClick={() => kpi && go(kpi.to)} aria-label={kpi ? `${kpi.label}: ${kpi.v.toLocaleString()}` : 'Loading'}
              className={cx('group relative h-full rounded-card text-start transition-transform [&>div]:h-full hover:-translate-y-0.5 cursor-pointer disabled:cursor-default', focusRing)}>
              {!kpi ? <div className="rounded-card border border-line bg-surface p-5 shadow-card"><Skeleton className="h-3.5 w-32" /><Skeleton className="mt-4 h-7 w-20" /></div>
                : <KpiCard label={kpi.label} value={kpi.v.toLocaleString()} icon={kpi.icon} hint="Live count" />}
              {kpi && <span className="absolute bottom-3 end-4 inline-flex items-center gap-0.5 text-[12px] font-medium text-brand-dark opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">View<Icon name="arrow-right" size={13} className="rtl:-scale-x-100" /></span>}
            </button>
          );
        })}
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <section className="min-w-0 rounded-card border border-line bg-surface shadow-card xl:col-span-2">
          <header className="flex items-center justify-between border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">Recent activity</h2><Badge tone="neutral">Most recent 10</Badge></header>
          <div className="px-5 py-2">
            {isInitialLoading ? <div className="space-y-4 py-3">{[0, 1, 2, 3].map((i) => <div key={i} className="flex gap-3"><Skeleton className="h-8 w-8 rounded-full" /><div className="flex-1"><Skeleton className="h-3.5 w-3/4" /><Skeleton className="mt-1.5 h-3 w-1/3" /></div></div>)}</div>
              : !overview?.recentActivity.length ? <p className="py-6 text-center text-[13px] text-ink-3">No administrative activity recorded yet.</p>
              : <ul className="divide-y divide-line">{overview.recentActivity.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-3"><Icon name="activity" size={14} /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{actionLabel(a.action)}</span>{a.targetType && <span className="text-[11px] text-ink-3">{a.targetType}{a.targetId ? ` · ${a.targetId}` : ''}</span>}</span>
                    <span className="shrink-0 text-[11px] text-ink-3">{fmtWhen(a.createdAt)}</span>
                  </li>
                ))}</ul>}
          </div>
        </section>
        <section className="min-w-0 rounded-card border border-line bg-surface shadow-card">
          <header className="border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">Pending actions</h2></header>
          <div className="divide-y divide-line">
            <button onClick={() => go({ name: 'ext', section: 'verify' })} className={cx('flex w-full items-center justify-between px-5 py-4 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
              <span className="text-[13px] font-semibold">Academy applications</span>
              {isInitialLoading ? <Skeleton className="h-5 w-6" /> : <Badge tone={overview?.academies.pendingApplications ? 'warning' : 'neutral'}>{overview?.academies.pendingApplications ?? 0}</Badge>}
            </button>
            <button onClick={() => go({ name: 'orgs', filter: { type: 'Corporate' } })} className={cx('flex w-full items-center justify-between px-5 py-4 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
              <span className="text-[13px] font-semibold">Organization reviews</span>
              {isInitialLoading ? <Skeleton className="h-5 w-6" /> : <Badge tone={pendingCorporate.length ? 'warning' : 'neutral'}>{pendingCorporate.length}</Badge>}
            </button>
            <button onClick={() => go({ name: 'users' })} className={cx('flex w-full items-center justify-between px-5 py-4 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
              <span className="text-[13px] font-semibold">Accounts requiring attention</span>
              {isInitialLoading ? <Skeleton className="h-5 w-6" /> : <Badge tone={(overview?.users.suspended ?? 0) + (overview?.users.pending ?? 0) ? 'error' : 'neutral'}>{(overview?.users.suspended ?? 0) + (overview?.users.pending ?? 0)}</Badge>}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
