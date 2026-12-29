/* Handing over ownership. The current Owner asks; nothing changes until the new Owner accepts (InvitationsPage.tsx). */
import { useState } from 'react';
import { Alert, Avatar, Button, EmptyState, SearchField, cx, focusRing } from '@/components/ui';
import { ConfirmDialog } from '@/features/admin/core/kit';
import { dateTime } from '@/services/auth/accountStatus';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { useApi } from '@/services/auth/useApi';
import { useDebounced, useSend, type Member, type Paginated, type Transfer } from '@/features/organization-members/api';
import { Card, loadState, type TeamT } from '@/features/organization-members/MembersModule';

export function OwnershipView({ team }: { team: TeamT }) {
  const send = useSend();
  const owner = team.catalogue.roles.find((r) => r.isOwner);
  const current = useApi<Transfer | null>(`${team.path}/ownership/transfer`);
  const owners = useApi<Paginated<Member>>(owner ? `${team.path}/members?pageSize=100&status=active&roleId=${owner.id}` : null);
  const [picking, setPicking] = useState<Member | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const reload = () => { void current.reload(); void owners.reload(); };
  const open = current.data;
  return (
    <div className="space-y-5">
      <Card title={(owners.data?.data.length ?? 1) > 1 ? 'Current Owners' : 'Current Owner'} pad={false}>
        {loadState('the Owners', owners) ?? <ul className="divide-y divide-line">{owners.data!.data.map((m) => <li key={m.userId} className="flex items-center gap-3 px-5 py-3"><Avatar name={m.name} size={32} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium text-ink">{m.name}</span><span className="block truncate text-[12px] text-ink-3">{m.email}</span></span></li>)}</ul>}
      </Card>
      {current.error ? loadState('the open request', { ...current, data: null })
        : current.loading && !open ? null
        : open ? (
          <Alert tone="info" title={`Waiting for ${open.to.name}`} action={team.isOwner && <Button size="sm" variant="outline" onClick={() => setCancelling(true)}>Withdraw request</Button>}>
            {open.from.name} asked {open.to.name} to become Owner on {dateTime(open.createdAt)}. Nothing changes until they accept. The request expires on {dateTime(open.expiresAt)}.
            {open.failedAttempts > 0 && ' The last attempt to accept could not be completed and changed nothing; they can accept again.'}
          </Alert>)
        : team.isOwner ? <PickOwner team={team} onPick={setPicking} />
        : <Alert tone="info" title="Only an Owner can hand over ownership">There is no open request at the moment.</Alert>}
      {picking && <ConfirmDialog open onClose={() => setPicking(null)} title={`Ask ${picking.name} to become Owner?`} icon="shield" tone="warning" confirmLabel="Send request" reason="optional" reasonLabel="Message" reasonHint="The new Owner sees it, and it is saved in the history."
        body={<>Ownership of <b className="font-semibold text-ink">{team.organization.name}</b> goes to <b className="font-semibold text-ink">{picking.name}</b> ({picking.email}).</>}
        consequences={['They get an email and must accept. You can withdraw the request until then.', 'When they accept, they become Owner and you become an administrator.', 'You can’t take ownership back yourself; the new Owner would have to return it.']}
        onConfirm={async (reason) => { await send('post', `${team.path}/ownership/transfer`, { newOwnerUserId: picking.userId, ...(reason ? { reason } : {}) }); team.toast({ tone: 'success', title: 'Request sent', body: `${picking.name} can accept it under Invitations.` }); setPicking(null); reload(); }} />}
      {cancelling && open && <ConfirmDialog open onClose={() => setCancelling(false)} title="Withdraw this request?" icon="x-circle" tone="warning" confirmLabel="Withdraw request" body={<>{open.to.name} can no longer accept it.</>} consequences={['Ownership stays as it is.']}
        onConfirm={async () => { await send('delete', `${team.path}/ownership/transfer/${open.id}`); team.toast({ tone: 'success', title: 'Request withdrawn' }); setCancelling(false); reload(); }} />}
    </div>
  );
}

function PickOwner({ team, onPick }: { team: TeamT; onPick: (m: Member) => void }) {
  const { me } = useRealAuth();
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim());
  const list = useApi<Paginated<Member>>(`${team.path}/members?pageSize=10&status=active${search ? `&search=${encodeURIComponent(search)}` : ''}`);
  const rows = (list.data?.data ?? []).filter((m) => m.userId !== me?.id && !m.roles.some((r) => r.name === team.catalogue.roles.find((x) => x.isOwner)?.name));
  return (
    <Card title="Hand over ownership">
      <p className="mb-3 text-[14px] text-ink-2">Choose an active member. They need a verified email address and must accept before anything changes.</p>
      <SearchField value={q} onChange={setQ} placeholder="Search members by name or email" className="max-w-sm" />
      <div className="mt-3">{loadState('the members', list) ?? (!rows.length ? <EmptyState compact icon="users" title="Nobody to choose" body="Add another member first, or search for a different name." /> :
        <ul className="divide-y divide-line rounded-control border border-line">{rows.map((m) => <li key={m.userId}><button onClick={() => onPick(m)} className={cx('flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-start hover:bg-surface-2', focusRing)}><Avatar name={m.name} size={30} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium text-ink">{m.name}</span><span className="block truncate text-[12px] text-ink-3">{[m.email, m.roles.map((r) => r.name).join(', ')].filter(Boolean).join(' · ')}</span></span></button></li>)}</ul>)}</div>
    </Card>
  );
}
