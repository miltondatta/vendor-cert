/* VCS · /invitations — where an emailed invitation link leads, and where ownership is accepted. It stands outside the
   workspaces because the person may not have one yet. The token in the link only finds the invitation; the backend
   checks that it belongs to whoever is signed in. */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Button, EmptyState, Modal, Skeleton } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { errorText, useSend, type PendingInvitation, type Transfer } from '@/features/organization-members/api';
import { clearInvitationToken, invitationToken } from '@/features/organization-members/invitationLink';

type Ask = { title: string; body: ReactNode; confirm: string; danger?: boolean; path: string; done: string; opens?: boolean };

export function InvitationsPage() {
  const { me, logout } = useRealAuth();
  const send = useSend();
  const invitations = useApi<PendingInvitation[]>('/me/invitations');
  const transfers = useApi<Transfer[]>('/me/ownership-transfers');
  const [linked, setLinked] = useState<{ id?: string; problem?: string }>({});
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ title: string; opens?: boolean } | null>(null);

  useEffect(() => {
    const token = invitationToken();
    if (!token) return;
    send<PendingInvitation>('post', '/me/invitations/lookup', { token }).then(({ id }) => setLinked({ id }), (e) => setLinked({ problem: errorText(e) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!ask) return;
    setBusy(true); setError('');
    try {
      await send('post', ask.path, {});
      clearInvitationToken(); setLinked({}); setDone({ title: ask.done, opens: ask.opens }); setAsk(null);
      void invitations.reload(); void transfers.reload();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const start = (a: Ask) => { setError(''); setAsk(a); };
  const failed = invitations.error ?? transfers.error;
  const list = [...(invitations.data ?? [])].sort((a, b) => Number(b.id === linked.id) - Number(a.id === linked.id));
  const card = 'rounded-card border border-line bg-surface p-5 shadow-card';

  return (
    <div className="min-h-dvh bg-app px-4 py-10 text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <main className="mx-auto max-w-2xl space-y-4">
        <BrandMark sub="Certification Preparation Marketplace" onDark={false} />
        <div className="pt-4"><h1 className="text-h1 font-semibold tracking-tight">Invitations</h1><p className="mt-1 text-[14px] text-ink-2">Signed in as <b className="font-semibold text-ink">{me?.email}</b>. You join an organization only if you accept.</p></div>
        {done && <Alert tone="success" title={done.title} action={done.opens && <Button size="sm" onClick={() => window.location.assign('/')}>Open my workspace</Button>}>{done.opens && 'If the workspace isn’t there yet, your access is still being set up. Try again in a minute.'}</Alert>}
        {linked.problem && <Alert tone="warning" title="This link can’t be used" action={<Button size="sm" variant="outline" onClick={() => logout()}>Sign in with another account</Button>}>{linked.problem}</Alert>}
        {failed && <Alert tone="error" title="We couldn’t load your invitations" action={<Button size="sm" variant="outline" onClick={() => { void invitations.reload(); void transfers.reload(); }}>Try again</Button>}>{failed.message}</Alert>}
        {!failed && (!invitations.data || !transfers.data) && <div className={card} aria-busy="true" aria-label="Loading"><Skeleton className="h-5 w-56" /><Skeleton className="mt-3 h-4 w-80" /></div>}

        {transfers.data?.map((t) => (
          <section key={t.id} className={card}>
            <h2 className="flex items-center gap-2 text-h3 font-semibold"><Icon name="shield" size={18} className="text-brand-dark" />Become Owner of {t.organization.name}</h2>
            <p className="mt-2 text-[14px] text-ink-2">{t.from.name} wants to hand over ownership to you. You would control the organization, its members and its roles. {t.from.name} becomes an administrator.</p>
            {t.reason && <p className="mt-2 rounded-control bg-surface-2 p-3 text-[13px] text-ink-2">“{t.reason}”</p>}
            {t.failedAttempts > 0 && <div className="mt-3"><Alert tone="warning" title="The last attempt didn’t complete">Nothing was changed. You can accept again.</Alert></div>}
            <p className="mt-2 text-[12px] text-ink-3">Expires {dateTime(t.expiresAt)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => start({ title: `Become Owner of ${t.organization.name}?`, body: 'You take over full responsibility for this organization as soon as you accept.', confirm: 'Accept ownership', path: `/me/ownership-transfers/${t.id}/accept`, done: `You are now Owner of ${t.organization.name}`, opens: true })}>Accept ownership</Button>
              <Button variant="outline" onClick={() => start({ title: 'Decline ownership?', body: `${t.from.name} stays Owner.`, confirm: 'Decline', path: `/me/ownership-transfers/${t.id}/reject`, done: 'Ownership declined' })}>Decline</Button>
            </div>
          </section>))}

        {list.map((i) => (
          <section key={i.id} className={card} aria-current={i.id === linked.id || undefined}>
            <h2 className="flex items-center gap-2 text-h3 font-semibold"><Icon name="building" size={18} className="text-brand-dark" />{i.organizationName}</h2>
            <p className="mt-2 text-[14px] text-ink-2">{i.invitedBy ?? 'An administrator'} invites you to join{i.roles.length > 0 && <> as <b className="font-semibold text-ink">{i.roles.join(', ')}</b></>}.</p>
            <p className="mt-2 text-[12px] text-ink-3">Expires {dateTime(i.expiresAt)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => start({ title: `Join ${i.organizationName}?`, body: 'Its administrators can see your name, email address and role in the organization.', confirm: 'Join', path: `/me/invitations/${i.id}/accept`, done: `You joined ${i.organizationName}`, opens: true })}>Accept</Button>
              <Button variant="outline" onClick={() => start({ title: 'Decline this invitation?', body: 'You can only join later if you are invited again.', confirm: 'Decline', danger: true, path: `/me/invitations/${i.id}/decline`, done: 'Invitation declined' })}>Decline</Button>
            </div>
          </section>))}

        {invitations.data && transfers.data && !list.length && !transfers.data.length && !done && <div className={card}><EmptyState compact icon="mail" title="No open invitations" body="Invitations sent to your email address appear here." /></div>}
        <Button variant="ghost" leftIcon="arrow-left" onClick={() => { clearInvitationToken(); window.location.assign('/'); }}>Back to VCS</Button>
      </main>
      {ask && <Modal open onClose={() => setAsk(null)} title={ask.title} size="sm" footer={<><Button variant="outline" disabled={busy} onClick={() => setAsk(null)}>Cancel</Button><Button variant={ask.danger ? 'destructive' : 'primary'} loading={busy} onClick={() => void run()}>{ask.confirm}</Button></>}>
        <div className="space-y-3 text-[14px] text-ink-2">{error && <Alert tone="error" title="That didn’t work">{error}</Alert>}<p>{ask.body}</p></div>
      </Modal>}
    </div>
  );
}
