/* VCS · Audit log. Reads GET /platform-admin/audit-logs; nothing on this page
   changes a record, and the database refuses to change one. */
import { useState } from 'react';
import { Alert, Badge, Button, Drawer, EmptyState, Field, Pagination, Select, TextInput, cx, focusRing } from '@/components/ui';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { AdminHeader, DL, IdText, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { nameOf, type Paginated, type Person } from '@/features/admin/core/userActions';
import { eventDetail, eventLabel } from '@/features/admin/core/userDetail';

type Entry = {
  id: string; action: string; createdAt: string; actor: Person | null; actorUserId: string | null;
  targetType: string | null; targetId: string | null; academyId: string | null; corporateId: string | null;
  correlationId: string | null; metadata: Record<string, unknown> | null;
};

const AREAS = [
  { value: '', label: 'All events' }, { value: 'user', label: 'User accounts' }, { value: 'role', label: 'Roles' }, { value: 'member', label: 'Organization members' },
  { value: 'invitation', label: 'Invitations' }, { value: 'ownership', label: 'Ownership' }, { value: 'application', label: 'Organization applications' },
  { value: 'academy', label: 'Academies' }, { value: 'corporate', label: 'Corporates' }, { value: 'identity', label: 'Keycloak synchronization' },
  { value: 'access', label: 'Refused access' }, { value: 'auth', label: 'Sign-in' },
];
const NONE = { area: '', from: '', to: '', actor: null as { id: string; name: string } | null };

const refused = (a: Entry) => a.action.endsWith('.refused') || a.action.startsWith('access.denied');
const actorName = (a: Entry) => (a.actor ? nameOf(a.actor) : a.actorUserId ? 'Unknown account' : 'VCS');
/** The start of the chosen local day, or of the day after it. */
const dayStart = (date: string, add = 0) => { const d = new Date(`${date}T00:00`); d.setDate(d.getDate() + add); return d; };

export function AuditLogPage() {
  const { go } = useAdmin();
  const [f, setF] = useState(NONE);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [open, setOpen] = useState<Entry | null>(null);
  const filter = (change: Partial<typeof NONE>) => { setF((old) => ({ ...old, ...change })); setPage(1); };
  const query = new URLSearchParams({ page: String(page), pageSize: String(size) });
  if (f.area) query.set('area', f.area);
  if (f.actor) query.set('actorUserId', f.actor.id);
  if (f.from) query.set('dateFrom', dayStart(f.from).toISOString());
  if (f.to) query.set('dateTo', new Date(dayStart(f.to, 1).getTime() - 1).toISOString());
  const log = useApi<Paginated<Entry>>(`/platform-admin/audit-logs?${query}`);
  const filtered = !!(f.area || f.from || f.to || f.actor);
  const organization = open?.academyId ? { id: open.academyId, type: 'Academy' as const } : open?.corporateId ? { id: open.corporateId, type: 'Corporate' as const } : null;

  return (
    <>
      <AdminHeader title="Audit Logs" description="What happened on the platform, and who did it. Entries can’t be changed or deleted."
        actions={<Button variant="outline" leftIcon="refresh" loading={log.loading} onClick={() => void log.reload()}>Refresh</Button>} />
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="grid grid-cols-1 gap-3 border-b border-line p-3 sm:grid-cols-3">
          <Field label="Event" htmlFor="al-area"><Select id="al-area" value={f.area} onChange={(area) => filter({ area })} options={AREAS} /></Field>
          <Field label="From" htmlFor="al-from"><TextInput id="al-from" type="date" value={f.from} max={f.to || undefined} onChange={(e) => filter({ from: e.target.value })} /></Field>
          <Field label="To" htmlFor="al-to"><TextInput id="al-to" type="date" value={f.to} min={f.from || undefined} onChange={(e) => filter({ to: e.target.value })} /></Field>
        </div>
        {filtered && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-[13px] text-ink-2">
            {f.actor && <span>Only events by <b className="font-semibold text-ink">{f.actor.name}</b></span>}
            <Button size="sm" variant="ghost" onClick={() => filter(NONE)}>Clear filters</Button>
          </div>
        )}
        {log.error && <div className="p-3"><Alert tone="error" title="Couldn’t load the audit log" action={<Button size="sm" variant="outline" onClick={() => void log.reload()}>Try again</Button>}>{log.error.message}</Alert></div>}
        {!log.data ? !log.error && <TableSkeleton rows={8} cols={4} />
          : !log.data.data.length ? <EmptyState icon="clipboard" title={filtered ? 'No events match these filters' : 'No events yet'} body={filtered ? 'Choose another event type or a wider period.' : 'Actions appear here as they happen.'} />
          : <>
            <ul className={cx('divide-y divide-line', log.loading && 'opacity-60')}>{log.data.data.map((a) => { const detail = eventDetail(a.metadata); return (
              <li key={a.id}>
                <button onClick={() => setOpen(a)} className={cx('flex w-full cursor-pointer flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 text-start hover:bg-surface-2', focusRing)}>
                  <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-[14px] font-medium">{eventLabel(a.action)}{refused(a) && <Badge tone="warning">Refused</Badge>}</span>
                    <span className="block text-[13px] text-ink-3 [overflow-wrap:anywhere]">By {actorName(a)}{detail && ` · ${detail}`}</span></span>
                  <time dateTime={a.createdAt} className="shrink-0 text-[12px] text-ink-3">{dateTime(a.createdAt)}</time>
                </button>
              </li>); })}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={log.data.pagination.totalPages || 1} onPage={setPage} total={log.data.pagination.total} pageSize={size} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>
          </>}
      </section>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? eventLabel(open.action) : ''} description={open ? dateTime(open.createdAt) : ''} width="max-w-lg" footer={<Button variant="outline" onClick={() => setOpen(null)}>Close</Button>}>
        {open && <div className="space-y-5">
          <DL cols={1} rows={[
            ['By', <>{actorName(open)}{open.actor && <span className="block text-[13px] text-ink-3">{open.actor.email}</span>}</>],
            ['Event', <IdText>{open.action}</IdText>],
            ...(open.targetType ? [['Concerns', <>{open.targetType.replace(/_/g, ' ')} <IdText>{open.targetId}</IdText></>] as [string, JSX.Element]] : []),
            ...(open.correlationId ? [['Reference', <IdText>{open.correlationId}</IdText>] as [string, JSX.Element]] : []),
          ]} />
          {open.metadata && Object.keys(open.metadata).length > 0 && <div><h3 className="mb-2 text-[13px] font-semibold">Recorded details</h3><pre className="overflow-x-auto whitespace-pre-wrap rounded-control border border-line bg-surface-2 p-3 font-mono text-[12px] text-ink-2 [overflow-wrap:anywhere]">{JSON.stringify(open.metadata, null, 2)}</pre></div>}
          <div className="flex flex-wrap gap-2">
            {open.actor && <Button size="sm" variant="outline" leftIcon="filter" onClick={() => { filter({ actor: { id: open.actor!.id, name: nameOf(open.actor!) } }); setOpen(null); }}>Only this person’s events</Button>}
            {open.targetType === 'user' && open.targetId && <Button size="sm" variant="outline" leftIcon="user" onClick={() => go({ name: 'user', id: open.targetId! })}>Open account</Button>}
            {organization && <Button size="sm" variant="outline" leftIcon="building" onClick={() => go({ name: 'org', ...organization })}>Open organization</Button>}
          </div>
        </div>}
      </Drawer>
    </>
  );
}
