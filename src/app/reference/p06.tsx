/* Page 6 · Data & Feedback Components — table, pagination, filters, KPI/info cards, badges, alerts, toasts, empty/loading/error */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Card, Checkbox, EmptyState, ErrorState, IconButton, KpiCard, Menu, MultiSelect, Pagination, SearchField, Select, Skeleton, Tabs, ToastViewport, cx, focusRing, useToasts, type Tone } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';

type Row = { id: string; name: string; owner: string; status: 'Active' | 'Pending' | 'Draft' | 'Suspended' | 'Archived'; region: string; count: number; updated: string };
const STATUS_TONE: Record<Row['status'], Tone> = { Active: 'success', Pending: 'warning', Draft: 'info', Suspended: 'error', Archived: 'neutral' };
const NAMES = ['Cloud Security Associate', 'Clinical Data Specialist', 'Structural Design Fundamentals', 'Financial Risk Analyst', 'Hospitality Operations Lead', 'Network Infrastructure Pro', 'Pharmacy Technician Prep', 'Project Delivery Practitioner', 'Data Privacy Officer', 'Industrial Safety Supervisor', 'Kubernetes Operator', 'Anti-Money Laundering Analyst', 'Nursing Fundamentals Review', 'Supply Chain Coordinator', 'Cyber Incident Responder', 'Renewable Energy Technician', 'Legal Research Professional', 'Customer Success Manager', 'Quality Assurance Auditor', 'Machine Learning Engineer', 'Construction Estimating', 'IT Service Management', 'Food Safety Manager'];
const OWNERS = ['Northwind Certification', 'Meridian Health Academy', 'Atlas Engineering', 'Harbor Finance Institute', 'Lumen Tech Academy'];
const STATUSES: Row['status'][] = ['Active', 'Active', 'Pending', 'Draft', 'Active', 'Suspended', 'Archived'];
const REGIONS = ['Global', 'EMEA', 'APAC', 'Americas', 'MENA'];
const ROWS: Row[] = NAMES.map((n, i) => ({ id: `VC-${1040 + i}`, name: n, owner: OWNERS[i % 5], status: STATUSES[(i * 3) % 7], region: REGIONS[(i * 2) % 5], count: ((i * 7919) % 2400) + 12, updated: `${String(((i * 5) % 28) + 1).padStart(2, '0')} ${['Oct', 'Nov', 'Dec'][i % 3]} 2026` }));
type SortKey = 'name' | 'count' | 'status';

export const GeneratedComponent = () => {
  const { toasts, push, dismiss } = useToasts();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | null>('all');
  const [regions, setRegions] = useState<string[]>([]);
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: 'name', d: 1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(5);
  const [sel, setSel] = useState<string[]>([]);
  const [view, setView] = useState('data');
  const [alerts, setAlerts] = useState(['success', 'warning', 'error', 'info']);

  const rows = useMemo(() => ROWS
    .filter((r) => (status === 'all' || r.status === status) && (regions.length === 0 || regions.includes(r.region)) && (r.name + r.owner + r.id).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort.k === 'count' ? (a.count - b.count) : a[sort.k].localeCompare(b[sort.k])) * sort.d), [q, status, regions, sort]);
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pageCount);
  const visible = rows.slice((cur - 1) * size, cur * size);
  const allOn = visible.length > 0 && visible.every((r) => sel.includes(r.id));
  const someOn = visible.some((r) => sel.includes(r.id));
  const filtersOn = q || status !== 'all' || regions.length;
  const clear = () => { setQ(''); setStatus('all'); setRegions([]); setPage(1); };
  const effectiveView = view === 'data' && rows.length === 0 ? 'nores' : view;

  const Th = ({ k, label, className }: { k?: SortKey; label: string; className?: string }) => (
    <th scope="col" className={cx('px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3', className)} aria-sort={k && sort.k === k ? (sort.d === 1 ? 'ascending' : 'descending') : undefined}>
      {k ? <button onClick={() => setSort((s) => ({ k, d: s.k === k ? (-s.d as 1 | -1) : 1 }))} className={cx('inline-flex items-center gap-1 rounded hover:text-ink cursor-pointer', focusRing)}>{label}<Icon name={sort.k === k ? (sort.d === 1 ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'} size={13} className={sort.k === k ? 'text-brand-dark' : 'text-line-strong'} /></button> : label}
    </th>
  );

  return (
    <div className="min-h-screen w-full bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-4"><BrandMark onDark={false} /><span className="hidden h-8 w-px bg-line md:block" /><div className="min-w-0"><p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">Milestone 1 · Page 6</p><h1 className="text-h1 font-semibold tracking-tight">Data & Feedback Components</h1></div></div>
          <Badge tone="brand" dot>Teal & Emerald · Light</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] space-y-8 px-6 py-8 lg:px-8">
        {/* KPI */}
        <section>
          <h2 className="mb-3 text-h3 font-semibold">KPI cards</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Active candidates" value="12,486" delta="8.2%" trend="up" icon="users" hint="vs last 30 days" spark={[4, 6, 5, 7, 8, 7, 9, 11]} />
            <KpiCard label="Average pass rate" value="76.4%" delta="1.3 pts" trend="up" icon="award" hint="vs last 30 days" spark={[70, 72, 71, 74, 73, 75, 76, 76]} />
            <KpiCard label="Exams delivered" value="3,912" delta="2.1%" trend="down" icon="clipboard" hint="vs last 30 days" spark={[9, 8, 9, 7, 8, 7, 6, 7]} />
            <KpiCard label="Open support tickets" value="18" delta="No change" trend="flat" icon="message" hint="this week" />
          </div>
        </section>

        {/* Table */}
        <Card bodyClass="p-0" title="Data table" description="Search, filter, sort, select and paginate. Switch the state tabs to preview loading, empty and error."
          actions={<Tabs variant="pill" value={view} onChange={setView} tabs={[{ value: 'data', label: 'Data' }, { value: 'loading', label: 'Loading' }, { value: 'empty', label: 'Empty' }, { value: 'error', label: 'Error' }]} />}>
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center">
            <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by name, owner or ID" className="lg:w-72" />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
              <div className="lg:w-44"><Select value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'all', label: 'All statuses' }, ...(['Active', 'Pending', 'Draft', 'Suspended', 'Archived'] as const).map((s) => ({ value: s, label: s }))]} /></div>
              <div className="lg:w-60"><MultiSelect value={regions} onChange={(v) => { setRegions(v); setPage(1); }} options={REGIONS.map((r) => ({ value: r, label: r }))} placeholder="All regions" /></div>
            </div>
            {filtersOn ? <Button variant="ghost" size="sm" leftIcon="x" onClick={clear}>Clear filters</Button> : null}
            <div className="flex items-center gap-2 lg:ms-auto">
              <Menu items={[{ label: 'Name', checked: true }, { label: 'Owner', checked: true }, { label: 'Status', checked: true }, { label: 'Region', checked: true }]} header={<p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Columns</p>}
                trigger={({ toggle }) => <Button variant="outline" size="sm" leftIcon="sliders" onClick={toggle}>Columns</Button>} />
              <Button variant="outline" size="sm" leftIcon="download" onClick={() => push({ tone: 'success', title: 'Export started', body: `${rows.length} rows · CSV` })}>Export</Button>
            </div>
          </div>
          {sel.length > 0 && effectiveView === 'data' && (
            <div className="flex items-center gap-3 border-b border-brand-100 bg-brand-50 px-4 py-2 text-[13px]">
              <span className="font-semibold text-brand-dark">{sel.length} selected</span>
              <Button size="sm" variant="outline" leftIcon="inbox" onClick={() => { push({ tone: 'info', title: `${sel.length} items archived` }); setSel([]); }}>Archive</Button>
              <Button size="sm" variant="ghost" onClick={() => setSel([])}>Deselect</Button>
            </div>
          )}

          {effectiveView === 'error' ? <ErrorState title="Couldn’t load records" body="The server didn’t respond in time. Your filters are kept." code="ERR-504-7Q2" onRetry={() => { setView('loading'); setTimeout(() => setView('data'), 1200); }} />
            : effectiveView === 'empty' ? <EmptyState icon="inbox" title="No records yet" body="When items are created they will appear here. Start by adding the first one." action={<><Button leftIcon="plus">Add record</Button><Button variant="outline" leftIcon="upload">Import CSV</Button></>} />
            : effectiveView === 'nores' ? <EmptyState icon="search" title="No results match your filters" body="Try a different search term or remove some filters." action={<Button variant="outline" onClick={clear}>Clear filters</Button>} />
            : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead className="bg-surface-2 border-b border-line"><tr>
                    <th className="w-10 px-4 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && someOn} onChange={() => setSel(allOn ? sel.filter((id) => !visible.some((r) => r.id === id)) : [...new Set([...sel, ...visible.map((r) => r.id)])])} /></th>
                    <Th k="name" label="Name" /><Th label="Owner" /><Th k="status" label="Status" /><Th label="Region" /><Th k="count" label="Candidates" className="text-end" /><Th label="Updated" /><th className="w-12" />
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {view === 'loading' ? Array.from({ length: size }).map((_, i) => (
                      <tr key={i}><td className="px-4 py-3.5"><Skeleton className="h-4 w-4" /></td><td className="px-4"><Skeleton className="h-4 w-48" /><Skeleton className="mt-1.5 h-3 w-16" /></td><td className="px-4"><Skeleton className="h-4 w-32" /></td><td className="px-4"><Skeleton className="h-5 w-16 rounded-full" /></td><td className="px-4"><Skeleton className="h-4 w-14" /></td><td className="px-4"><Skeleton className="ms-auto h-4 w-10" /></td><td className="px-4"><Skeleton className="h-4 w-20" /></td><td /></tr>
                    )) : visible.map((r) => {
                      const on = sel.includes(r.id);
                      return (
                        <tr key={r.id} className={cx('transition-colors', on ? 'bg-brand-50/60' : 'hover:bg-surface-2')}>
                          <td className="px-4 py-3"><Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== r.id) : [...sel, r.id])} /></td>
                          <td className="px-4 py-3"><p className="text-[14px] font-medium text-ink">{r.name}</p><p className="font-mono text-[11px] text-ink-3">{r.id}</p></td>
                          <td className="px-4 py-3 text-[13px] text-ink-2">{r.owner}</td>
                          <td className="px-4 py-3"><Badge tone={STATUS_TONE[r.status]} dot>{r.status}</Badge></td>
                          <td className="px-4 py-3 text-[13px] text-ink-2">{r.region}</td>
                          <td className="px-4 py-3 text-end text-[13px] font-medium tabular text-ink">{r.count.toLocaleString()}</td>
                          <td className="px-4 py-3 text-[13px] tabular text-ink-3">{r.updated}</td>
                          <td className="px-2 py-3"><Menu items={[{ label: 'View', icon: 'eye' }, { label: 'Edit', icon: 'edit' }, { label: 'Duplicate', icon: 'copy' }, { divider: true, label: '' }, { label: 'Delete', icon: 'trash', danger: true, onSelect: () => push({ tone: 'error', title: `${r.id} deleted`, body: 'This is a demo — nothing was removed.' }) }]}
                            trigger={({ toggle, open }) => <IconButton icon="more-v" label={`Actions for ${r.name}`} size="sm" onClick={toggle} aria-expanded={open} tooltip={false} />} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          {(effectiveView === 'data' || effectiveView === 'loading') && <div className="border-t border-line"><Pagination page={cur} pageCount={pageCount} onPage={setPage} total={rows.length} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>}
        </Card>

        {/* Info cards + badges */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Information card" description="Label/value pairs for summaries" actions={<Button size="sm" variant="ghost" leftIcon="edit">Edit</Button>}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              {[['Organization', 'Northwind Certification'], ['Plan', 'Enterprise'], ['Region', 'EMEA'], ['Created', '14 Mar 2025'], ['Status', <Badge key="s" tone="success" dot>Verified</Badge>], ['Seats', '240 / 300']].map(([k, v]) => <div key={k as string}><dt className="text-ink-3">{k}</dt><dd className="mt-0.5 font-medium text-ink">{v}</dd></div>)}
            </dl>
          </Card>
          <Card title="Highlight card">
            <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand text-white"><Icon name="shield" size={20} /></span><div><p className="text-[14px] font-semibold">Two-step verification</p><p className="mt-0.5 text-[13px] text-ink-3">Protect administrator accounts with an authenticator app.</p></div></div>
            <div className="mt-4 h-2 rounded-full bg-line"><div className="h-2 w-[68%] rounded-full bg-brand" /></div>
            <p className="mt-1.5 text-[12px] tabular text-ink-3">68% of admins enrolled</p>
            <Button size="sm" variant="secondary" className="mt-3" rightIcon="arrow-right">Review settings</Button>
          </Card>
          <Card title="Status badges">
            <div className="flex flex-wrap gap-2">
              {(['Active', 'Pending', 'Draft', 'Suspended', 'Archived'] as const).map((s) => <Badge key={s} tone={STATUS_TONE[s]} dot>{s}</Badge>)}
              <Badge tone="brand">Featured</Badge><Badge tone="success">Passed · 84%</Badge><Badge tone="error">Failed · 52%</Badge><Badge tone="info">Scheduled</Badge><Badge tone="warning">Expires in 14 days</Badge>
            </div>
          </Card>
        </div>

        {/* Alerts & toasts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Alerts" description="Inline, dismissible, with optional actions" actions={alerts.length < 4 ? <Button size="sm" variant="ghost" leftIcon="refresh" onClick={() => setAlerts(['success', 'warning', 'error', 'info'])}>Restore</Button> : null}>
            <div className="space-y-3">
              {alerts.includes('success') && <Alert tone="success" title="Changes saved" onClose={() => setAlerts((a) => a.filter((x) => x !== 'success'))}>Your updates are live.</Alert>}
              {alerts.includes('warning') && <Alert tone="warning" title="Storage almost full" onClose={() => setAlerts((a) => a.filter((x) => x !== 'warning'))} action={<Button size="sm" variant="outline">Upgrade plan</Button>}>92% of 50 GB used.</Alert>}
              {alerts.includes('error') && <Alert tone="error" title="Sync failed" onClose={() => setAlerts((a) => a.filter((x) => x !== 'error'))} action={<Button size="sm" variant="outline" leftIcon="refresh">Retry</Button>}>3 records could not be synchronized.</Alert>}
              {alerts.includes('info') && <Alert tone="info" title="New feature available" onClose={() => setAlerts((a) => a.filter((x) => x !== 'info'))}>Bulk import now supports XLSX files.</Alert>}
              {alerts.length === 0 && <EmptyState compact icon="check-circle" title="All caught up" body="Every alert has been dismissed." />}
            </div>
          </Card>
          <Card title="Toasts" description="Bottom-end, auto-dismiss after 4.5s, stack up to 3">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" leftIcon="check-circle" onClick={() => push({ tone: 'success', title: 'Exam published', body: 'Visible in the marketplace.' })}>Success</Button>
              <Button variant="outline" leftIcon="alert" onClick={() => push({ tone: 'warning', title: 'Session expires in 5 min', body: 'Save your work.' })}>Warning</Button>
              <Button variant="outline" leftIcon="x-circle" onClick={() => push({ tone: 'error', title: 'Upload failed', body: 'File exceeds 10 MB.' })}>Error</Button>
              <Button variant="outline" leftIcon="info" onClick={() => push({ tone: 'info', title: 'Report is generating', body: 'We’ll notify you when ready.' })}>Info</Button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-card border border-line bg-surface-2 p-4"><p className="mb-3 text-[12px] font-semibold text-ink-3">Loading skeleton</p><div className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div><Skeleton className="mt-4 h-16 w-full" /></div>
              <div className="rounded-card border border-line bg-surface-2"><EmptyState compact icon="wifi-off" title="You’re offline" body="Reconnect to see live data." /></div>
            </div>
          </Card>
        </div>
      </main>
      <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
    </div>
  );
};
