/* Dialogs that change a membership. Each stays open with the backend's reason when the change is refused. */
import { useState } from 'react';
import { Alert, Button, Field, Modal, Select, TextInput } from '@/components/ui';
import { ConfirmDialog } from '@/features/admin/core/kit';
import { STATUS_ACTIONS, accessNote, errorText, isEmail, useSend, type Invitation, type Member, type MemberChange, type RoleCatalogue, type StatusAction } from '@/features/organization-members/api';
import type { Toast } from '@/features/organization-members/MembersModule';

type Base = { path: string; toast: Toast; onDone: () => void; onClose: () => void };
const REASON_HINT = 'Saved in this organization’s history, where its administrators can read it.';

/** One form for both cases: a person who has an account is added with it, anyone else is invited to create one. */
export function AddPersonDialog({ path, roles, toast, onDone, onClose }: Base & { roles: RoleCatalogue['roles'] }) {
  const send = useSend();
  const [email, setEmail] = useState('');
  const [found, setFound] = useState<{ state: 'available' | 'member' | 'invited' | 'not_found'; name: string | null } | null>(null);
  const [f, setF] = useState({ firstName: '', lastName: '', title: '', roleId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = roles.filter((r) => r.grantable).map((r) => ({ value: r.id, label: r.name }));
  const usable = found && (found.state === 'available' || found.state === 'not_found');

  const attempt = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } };
  const check = () => attempt(async () => { setFound(await send('post', `${path}/members/lookup`, { email: email.trim() })); });
  const submit = () => attempt(async () => {
    const existing = found?.state === 'available';
    const text = (v: string) => v.trim() || undefined;
    const body = { email: email.trim(), roleId: f.roleId, title: text(f.title), ...(existing ? {} : { firstName: text(f.firstName), lastName: text(f.lastName) }) };
    const sent = await send<Invitation>('post', existing ? `${path}/members` : `${path}/invitations`, body);
    toast(sent.sentAt ? { tone: 'success', title: 'Invitation sent', body: `${sent.email} joins as ${sent.roles.join(', ')} once they accept.` }
      : { tone: 'warning', title: 'Invitation saved, but the email was not sent', body: 'Send it again from the Invitations tab in a minute.' });
    onDone(); onClose();
  });

  return (
    <Modal open onClose={onClose} title="Add a person" size="md" description="Enter their email address first. VCS uses their existing account if they have one."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        {usable ? <Button loading={busy} disabled={!f.roleId} onClick={() => void submit()}>Send invitation</Button> : <Button loading={busy} disabled={!isEmail(email)} onClick={() => void check()}>Continue</Button>}</>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (busy) return; if (!usable) { if (isEmail(email)) void check(); } else if (f.roleId) void submit(); }}>
        {error && <Alert tone="error" title="That didn’t work">{error}</Alert>}
        <Field label="Email address" htmlFor="ap-email" required><TextInput id="ap-email" type="email" autoComplete="off" maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); setFound(null); }} /></Field>
        {found?.state === 'member' && <Alert tone="info" title="Already a member">{found.name ?? 'This person'} already belongs to this organization. Find them in the member list to change their role or status.</Alert>}
        {found?.state === 'invited' && <Alert tone="info" title="Already invited">An invitation is waiting for this person. You can send it again from the Invitations tab.</Alert>}
        {found?.state === 'available' && <Alert tone="success" title={found.name ?? 'Account found'}>This person has a VCS account. They join with it once they accept.</Alert>}
        {found?.state === 'not_found' && <>
          <Alert tone="info" title="No VCS account yet">The invitation email explains how to register with this address and join.</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" htmlFor="ap-first" optional><TextInput id="ap-first" maxLength={100} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
            <Field label="Last name" htmlFor="ap-last" optional><TextInput id="ap-last" maxLength={100} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
          </div></>}
        {usable && <>
          <Field label="Role" htmlFor="ap-role" required hint="Only roles you may give are listed. Ownership is handed over separately."><Select id="ap-role" value={f.roleId} onChange={(roleId) => setF({ ...f, roleId })} placeholder="Choose a role" options={options} /></Field>
          <Field label="Job title" htmlFor="ap-title" optional><TextInput id="ap-title" maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field></>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function StatusDialog({ path, member, action, toast, onDone, onClose }: Base & { member: Member; action: StatusAction }) {
  const send = useSend();
  const copy = STATUS_ACTIONS[action];
  return (
    <ConfirmDialog open onClose={onClose} title={copy.question} icon={copy.icon} tone={copy.tone} destructive={copy.danger} confirmLabel={copy.label}
      body={<>This applies to <b className="font-semibold text-ink">{member.name}</b> ({member.email}) in this organization only.</>}
      consequences={copy.consequences} reason={action === 'reactivate' ? 'optional' : 'required'} reasonHint={REASON_HINT}
      onConfirm={async (reason) => {
        const { identityProvider } = await send<MemberChange>('post', `${path}/members/${member.userId}/${action}`, reason ? { reason } : {});
        toast({ title: copy.done, ...accessNote(identityProvider) }); onDone(); onClose();
      }} />
  );
}

export function ChangeRoleDialog({ path, member, roles, toast, onDone, onClose }: Base & { member: Member; roles: RoleCatalogue['roles'] }) {
  const send = useSend();
  const [roleId, setRoleId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = roles.find((r) => r.id === roleId);
  const now = new Set(roles.filter((r) => member.roles.some((x) => x.id === r.id)).flatMap((r) => r.permissions));
  const gains = next?.permissions.filter((p) => !now.has(p)).length ?? 0;
  const loses = next ? [...now].filter((p) => !next.permissions.includes(p)).length : 0;
  const save = async () => {
    setBusy(true); setError('');
    try {
      const { identityProvider } = await send<MemberChange>('patch', `${path}/members/${member.userId}/role`, { roleId, reason: reason.trim() || undefined });
      toast({ title: 'Role changed', ...accessNote(identityProvider) }); onDone(); onClose();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Change role of ${member.name}`} size="md"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} disabled={!roleId} onClick={() => void save()}>Change role</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">
        {error && <Alert tone="error" title="That didn’t work">{error}</Alert>}
        <p>Current role: <b className="font-semibold text-ink">{member.roles.map((r) => r.name).join(', ') || 'None'}</b></p>
        <Field label="New role" htmlFor="cr-role" required hint="It replaces the current role in this organization."><Select id="cr-role" value={roleId} onChange={setRoleId} placeholder="Choose a role" options={roles.filter((r) => r.grantable && !member.roles.some((x) => x.id === r.id)).map((r) => ({ value: r.id, label: r.name }))} /></Field>
        {next && <p className="rounded-control border border-line bg-surface-2 p-3 text-[13px]">This adds {gains} and takes away {loses} permission{loses === 1 ? '' : 's'}. It applies at once.</p>}
        <Field label="Reason" htmlFor="cr-reason" optional hint={REASON_HINT}><TextInput id="cr-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
