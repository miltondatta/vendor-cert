/* VCS · M4 · Screen 2 — Platform Admin Dashboard (demonstration data). */
import { useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, KpiCard, Select, Skeleton, cx, focusRing } from '@/components/ui';
import { ACTIVITY0, ADMIN, ORG_GROWTH, ORG_STATUS_DIST, PLATFORM, REG_SERIES, TODAY, USER_DIST, fmtD, fullName } from '@/data/domain/admin';
import { ChartCard, GroupedBars, HBarList, LineMultiples, SERIES } from '@/features/admin/core/charts';
import { ActivityList, AdminHeader, LoadError, OrgLogo, useAdmin, useLoading, type AdminRoute } from '@/features/admin/core/kit';

const RANGES = [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }];
const pct = (a: number, b: number) => (!b && !a ? '0%' : !b ? 'New' : `${a >= b ? '+' : '−'}${Math.abs(((a - b) / b) * 100).toFixed(1)}%`);

export function DashboardPage() {
  const { go, users, orgs, activity, dataMode, toast } = useAdmin();
  const [range, setRange] = useState<string | null>('30');
  const [gran, setGran] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [refreshing, setRefreshing] = useState(false);
  const [updated, setUpdated] = useState('08:40');
  const [retry, setRetry] = useState(0);
  const loading = useLoading(`dash-${retry}`) || refreshing;
  const P = PLATFORM, prev = P.prev;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label.toLowerCase().replace('last', 'previous') ?? 'previous period';
  const kpis: { label: string; v: number; p: number; icon: IconName; to: AdminRoute; invert?: boolean; spark: number[] }[] = [
    { label: 'Total registered users', v: P.users, p: prev.users, icon: 'users', to: { name: 'users' }, spark: [11.2, 11.4, 11.6, 11.9, 12.2, 12.5, 12.8] },
    { label: 'Active users', v: P.active, p: prev.active, icon: 'user', to: { name: 'users', filter: { status: ['Active'] } }, spark: [5.6, 5.8, 5.7, 6.0, 6.1, 6.3, 6.4] },
    { label: 'Pending user verifications', v: P.pendingVerif, p: prev.pendingVerif, icon: 'mail', to: { name: 'users', filter: { verified: 'no' } }, invert: true, spark: [360, 351, 342, 338, 330, 322, 318] },
    { label: 'Total organizations', v: P.orgs, p: prev.orgs, icon: 'building', to: { name: 'orgs' }, spark: [78, 80, 82, 85, 87, 90, 92] },
    { label: 'Active Academies', v: P.activeAcademies, p: prev.activeAcademies, icon: 'store', to: { name: 'orgs', filter: { type: 'Academy', status: ['Active'] } }, spark: [40, 41, 43, 43, 44, 45, 46] },
    { label: 'Pending Academy applications', v: P.pendingAcademies, p: prev.pendingAcademies, icon: 'clipboard', to: { name: 'orgs', filter: { type: 'Academy', status: ['Pending'] } }, invert: true, spark: [4, 6, 5, 6, 7, 8, 9] },
    { label: 'Corporate organizations', v: P.corporate, p: prev.corporate, icon: 'briefcase', to: { name: 'orgs', filter: { type: 'Corporate' } }, spark: [27, 28, 29, 31, 32, 33, 34] },
    { label: 'Suspended accounts', v: P.suspended, p: prev.suspended, icon: 'lock', to: { name: 'users', filter: { status: ['Suspended'] } }, invert: true, spark: [44, 46, 49, 50, 52, 55, 57] },
  ];
  const refresh = async () => { setRefreshing(true); await new Promise((r) => setTimeout(r, 900)); setRefreshing(false); setUpdated('just now'); toast({ tone: 'success', title: 'Dashboard refreshed', body: 'Demonstration data reloaded.' }); };
  const pendingOrgs = orgs.filter((o) => o.status === 'Pending');
  const attention = users.filter((u) => u.locked || u.status === 'Suspended' || (u.status === 'Pending' && !u.verified)).slice(0, 4);
  const series = REG_SERIES[gran];
  const feed = [...activity.filter((a) => !ACTIVITY0.includes(a)), ...ACTIVITY0].slice(0, 7);

  if (dataMode === 'error') return <><AdminHeader title="Dashboard" /><LoadError what="the platform overview" onRetry={() => setRetry(retry + 1)} /></>;
  return (
    <>
      <AdminHeader title={`Welcome back, ${ADMIN.name.split(' ')[0]}`}
        description={<>{fmtD(TODAY).replace(/^0/, '')} · Here’s how VCS is doing across candidates, Academies and corporate organizations. <span className="text-ink-3">Updated {updated}.</span></>}
        meta={<Badge tone="warning">Demonstration data</Badge>}
        actions={<><div className="w-44"><Select id="range" value={range} onChange={setRange} options={RANGES} /></div><Button variant="outline" leftIcon="refresh" loading={refreshing} onClick={refresh}>Refresh</Button></>} />

      {dataMode === 'empty' && <div className="mb-5"><Alert tone="info" title="No platform activity yet">This is how the dashboard looks on day one: metrics show zero until users register. Use “Create user” or “Create organization” to begin.</Alert></div>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <button key={k.label} onClick={() => go(k.to)} aria-label={`${k.label}: ${dataMode === 'empty' ? 0 : k.v.toLocaleString()}. Open in ${k.to.name === 'orgs' ? 'Organization' : 'User'} Management`}
            className={cx('group relative h-full rounded-card text-start transition-transform [&>div]:h-full hover:-translate-y-0.5 cursor-pointer', focusRing)}>
            {loading ? <div className="rounded-card border border-line bg-surface p-5 shadow-card"><Skeleton className="h-3.5 w-32" /><Skeleton className="mt-4 h-7 w-20" /><Skeleton className="mt-2 h-4 w-28" /></div>
              : <KpiCard label={k.label} value={dataMode === 'empty' ? '0' : k.v.toLocaleString()} delta={dataMode === 'empty' ? undefined : pct(k.v, k.p)} trend={k.v > k.p ? 'up' : k.v < k.p ? 'down' : 'flat'} invert={k.invert} icon={k.icon} hint={dataMode === 'empty' ? 'No data yet' : `vs ${rangeLabel}`} spark={dataMode === 'empty' ? undefined : k.spark} />}
            <span className="absolute bottom-3 end-4 inline-flex items-center gap-0.5 text-[12px] font-medium text-brand-dark opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">View<Icon name="arrow-right" size={13} className="rtl:-scale-x-100" /></span>
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title="User registration trends" subtitle="New registrations and active users — separate scales, shared timeline"
          controls={<div role="radiogroup" aria-label="Granularity" className="inline-flex rounded-control border border-line p-0.5">{(['daily', 'weekly', 'monthly'] as const).map((g) => <button key={g} role="radio" aria-checked={gran === g} onClick={() => setGran(g)} className={cx('h-7 rounded-[6px] px-2.5 text-[12px] font-medium capitalize cursor-pointer', focusRing, gran === g ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{g}</button>)}</div>}
          legend={[{ name: 'New registrations', color: SERIES[0] }, { name: 'Active users', color: SERIES[1] }]}
          table={{ head: ['Period', 'New registrations', 'Active users'], rows: series.labels.map((l, i) => [l, series.reg[i], series.active[i]]) }}>
          {loading ? <Skeleton className="h-64 w-full" /> : <LineMultiples labels={series.labels} panels={[{ name: 'New registrations', color: SERIES[0], values: series.reg }, { name: 'Active users', color: SERIES[1], values: series.active }]} />}
        </ChartCard>
        <ChartCard title="User distribution" subtitle="By primary user type · 12,840 users" table={{ head: ['User type', 'Users'], rows: USER_DIST.map((d) => [d.k, d.v]) }}>
          {loading ? <Skeleton className="h-48 w-full" /> : <HBarList items={USER_DIST.map((d) => ({ ...d, icon: <Icon name={({ Candidates: 'grad-cap', 'Academy members': 'store', 'Corporate members': 'building', 'Platform admins': 'shield' } as Record<string, IconName>)[d.k]} size={14} className="text-ink-3" /> }))} />}
          <p className="mt-4 text-[12px] text-ink-3">One person can be a candidate and a member of several organizations; each user is counted once, by primary type.</p>
        </ChartCard>
        <ChartCard className="xl:col-span-2" title="Organization growth" subtitle="Total organizations by type, and Academy applications decided each month"
          legend={[{ name: 'Academies', color: SERIES[0] }, { name: 'Corporate organizations', color: SERIES[1] }]}
          table={{ head: ['Month', 'Academy', 'Corporate', 'Approved', 'Pending'], rows: ORG_GROWTH.labels.map((l, i) => [l, ORG_GROWTH.academy[i], ORG_GROWTH.corporate[i], ORG_GROWTH.approved[i], ORG_GROWTH.pending[i]]) }}>
          {loading ? <Skeleton className="h-64 w-full" /> : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <GroupedBars labels={ORG_GROWTH.labels} series={[{ name: 'Academies', color: SERIES[0], values: ORG_GROWTH.academy }, { name: 'Corporate organizations', color: SERIES[1], values: ORG_GROWTH.corporate }]} />
              <div><p className="mb-1 flex flex-wrap gap-x-3 text-[12px] text-ink-2"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[2] }} />Pending</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[3] }} />Approved</span></p>
                <GroupedBars labels={ORG_GROWTH.labels} series={[{ name: 'Pending', color: SERIES[2], values: ORG_GROWTH.pending }, { name: 'Approved', color: SERIES[3], values: ORG_GROWTH.approved }]} /></div>
            </div>
          )}
        </ChartCard>
        <ChartCard title="Organization status" subtitle="All 92 organizations" table={{ head: ['Status', 'Organizations'], rows: ORG_STATUS_DIST.map((d) => [d.k, d.v]) }}>
          {loading ? <Skeleton className="h-40 w-full" /> : <HBarList items={ORG_STATUS_DIST.map((d) => ({ ...d, color: ({ Active: '#16A34A', Pending: '#D97706', Suspended: '#DC2626', Rejected: '#94A3B8' } as Record<string, string>)[d.k], icon: <Icon name={({ Active: 'check-circle', Pending: 'clock', Suspended: 'lock', Rejected: 'x-circle' } as Record<string, IconName>)[d.k]} size={14} className="text-ink-3" /> }))} />}
          <Button variant="link" size="sm" className="mt-3 !px-0" rightIcon="arrow-right" onClick={() => go({ name: 'orgs' })}>Organization Management</Button>
        </ChartCard>
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <section className="min-w-0 rounded-card border border-line bg-surface shadow-card xl:col-span-2">
          <header className="flex items-center justify-between border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">Recent activity</h2><Badge tone="neutral">Last 7 days</Badge></header>
          <div className="px-5 py-2">{loading ? <div className="space-y-4 py-3">{[0, 1, 2, 3].map((i) => <div key={i} className="flex gap-3"><Skeleton className="h-8 w-8 rounded-full" /><div className="flex-1"><Skeleton className="h-3.5 w-3/4" /><Skeleton className="mt-1.5 h-3 w-1/3" /></div></div>)}</div> : <ActivityList items={dataMode === 'empty' ? [] : feed} compact />}</div>
        </section>
        <section className="min-w-0 rounded-card border border-line bg-surface shadow-card">
          <header className="border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">Pending actions</h2></header>
          <div className="divide-y divide-line">
            <div className="px-5 py-4">
              <div className="flex items-center justify-between"><p className="text-[13px] font-semibold">Academy applications</p><Badge tone="warning">{pendingOrgs.filter((o) => o.type === 'Academy').length}</Badge></div>
              <ul className="mt-2 space-y-1">{pendingOrgs.filter((o) => o.type === 'Academy').slice(0, 3).map((o) => (
                <li key={o.id}><button onClick={() => go({ name: 'org', id: o.id, tab: 'verification' })} className={cx('flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><OrgLogo o={o} size={26} /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{o.name}</span><span className="text-[11px] text-ink-3">Submitted {fmtD(o.registered)}</span></span><Icon name="chevron-right" size={14} className="text-ink-3 rtl:-scale-x-100" /></button></li>))}</ul>
            </div>
            <div className="px-5 py-4">
              <div className="flex items-center justify-between"><p className="text-[13px] font-semibold">Organization reviews</p><Badge tone="warning">{pendingOrgs.filter((o) => o.type === 'Corporate').length}</Badge></div>
              {pendingOrgs.filter((o) => o.type === 'Corporate').map((o) => <button key={o.id} onClick={() => go({ name: 'org', id: o.id })} className={cx('mt-2 flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><OrgLogo o={o} size={26} /><span className="min-w-0 flex-1 truncate text-[13px] font-medium">{o.name}</span><Badge tone="neutral">Corporate</Badge></button>)}
            </div>
            <div className="px-5 py-4">
              <div className="flex items-center justify-between"><p className="text-[13px] font-semibold">Accounts requiring attention</p><Badge tone="error">{attention.length}</Badge></div>
              <ul className="mt-2 space-y-1">{attention.map((u) => (
                <li key={u.id}><button onClick={() => go({ name: 'user', id: u.id, tab: 'security' })} className={cx('flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name={u.locked ? 'lock' : 'mail'} size={15} className={u.locked ? 'text-error' : 'text-warning'} /><span className="min-w-0 flex-1 truncate text-[13px]">{fullName(u)}</span><span className="text-[11px] text-ink-3">{u.locked ? 'Locked' : u.status === 'Suspended' ? 'Suspended' : 'Unverified'}</span></button></li>))}</ul>
              <Button variant="link" size="sm" className="mt-1 !px-0" rightIcon="arrow-right" onClick={() => go({ name: 'users', filter: { status: ['Suspended', 'Pending'] } })}>Review in User Management</Button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
