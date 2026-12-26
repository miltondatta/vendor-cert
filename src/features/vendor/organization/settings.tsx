/* VCS · M7 · Workspace settings, account settings, notification preferences, workspace activity log (screens 22–25). */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, Drawer, EmptyState, Field, FileUpload, Modal, Pagination, RadioGroup, SearchField, Select, TextInput, Toggle, cx } from '@/components/ui';
import { AccountSecurity } from '@/app/unified/AccountSecurity';
import { useUnified } from '@/app/unified/embed';
import { ConfirmDialog, DL, NoResults, TabStrip, TableSkeleton } from '@/features/admin/core/kit';
import { WS_DEFAULT, type ActKind, type Activity, type WsSettings } from '@/data/domain/vendorIdentity';
import { Guarded, NoPermission, OrgMark, PageHead, Panel, SuspendedNote, VLoadError, fmtD, fmtDT, useLoading, useOrg, type Account, type NotifPrefs } from '@/features/vendor/organization/kit';
import { ACT_ICON } from '@/features/vendor/organization/dashboard';

/* ---------------- sticky save bar (shared) ---------------- */
function SaveBar({ dirty, onSave, onReset, saving, disabled }: { dirty: number; onSave: () => void; onReset: () => void; saving?: boolean; disabled?: boolean }) {
  if (!dirty) return null;
  return (
    <div className="sticky bottom-3 z-20 mt-5 flex flex-wrap items-center gap-3 rounded-card border border-brand-200 bg-surface p-3 shadow-pop" role="region" aria-label="Unsaved changes">
      <Icon name="edit" size={16} className="text-brand-dark" /><span className="text-[14px] font-medium">{dirty} unsaved change{dirty > 1 ? 's' : ''}</span>
      <div className="ms-auto flex gap-2"><Button variant="outline" onClick={onReset} disabled={saving}>Discard</Button><Button onClick={onSave} loading={saving} disabled={disabled}>Save changes</Button></div>
    </div>
  );
}
const countDiff = <T extends object>(a: T, b: T) => (Object.keys(a) as (keyof T)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).length;

/* ---------------- screen 22 · workspace settings ---------------- */
const LANGS = ['English', 'Bengali', 'Arabic', 'French', 'Spanish'];
const TZS = ['Europe/London', 'Asia/Dhaka', 'Asia/Singapore', 'America/New_York', 'UTC'];
const WIDGETS: [string, string][] = [['team', 'Team overview'], ['activity', 'Recent activity'], ['checklist', 'Getting-started checklist'], ['future', 'Upcoming modules']];
function SettingsTabs() {
  const { route, go } = useOrg();
  return <div className="mb-5"><TabStrip label="Workspace settings" value={route.page === 'activity' ? 'activity' : 'general'} onChange={(v) => go({ page: v === 'activity' ? 'activity' : 'ws-settings' })} tabs={[{ value: 'general', label: 'General', icon: 'settings' }, { value: 'activity', label: 'Activity log', icon: 'clock' }]} /></div>;
}
export function WorkspaceSettings() {
  const o = useOrg();
  const saved = o.ws[o.org.id] ?? WS_DEFAULT(o.org);
  const [d, setD] = useState<WsSettings>(saved);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => { setD(o.ws[o.org.id] ?? WS_DEFAULT(o.org)); setTouched(false); }, [o.org.id]);
  const loading = useLoading(`ws-${o.org.id}`);
  const canEdit = o.can('org.settings');
  const dirty = countDiff({ ...d, touched: undefined }, { ...saved, touched: undefined });
  const err = { name: d.name.trim().length < 3 ? 'Enter a workspace name (at least 3 characters)' : undefined, widgets: !d.widgets.length ? 'Keep at least one dashboard section' : undefined };
  const save = async () => {
    setTouched(true); if (err.name || err.widgets) return;
    setSaving(true); await new Promise((x) => setTimeout(x, 600)); setSaving(false);
    o.setWs(o.org.id, { ...d, touched: true });
    o.log({ kind: 'settings', text: `updated workspace settings (${dirty} change${dirty > 1 ? 's' : ''})`, target: 'Workspace settings', detail: d.tz !== saved.tz ? `Time zone ${saved.tz} → ${d.tz}` : undefined });
    o.toast({ tone: 'success', title: 'Settings saved in this prototype', body: 'Applies to this organization’s workspace for every member. No server records changed.' });
  };
  if (!o.can('org.view')) return <NoPermission perm="org.view" what="view workspace settings" />;
  if (o.dataMode === 'error') return <><PageHead title="Workspace settings" /><VLoadError what="workspace settings" onRetry={() => o.go({ page: 'ws-settings' })} /></>;
  return (
    <>
      <PageHead title="Workspace settings" description={`Defaults for everyone working in ${o.org.name}. Personal settings are in Account settings.`} />
      <SettingsTabs /><SuspendedNote />
      {!canEdit && !o.frozen && <div className="mb-4"><Alert tone="info" title="View only">Changing workspace settings needs the “Manage organization settings” permission.</Alert></div>}
      {loading ? <TableSkeleton rows={6} cols={3} /> : (
        <fieldset disabled={!canEdit} className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Panel title="Workspace identity"><div className="space-y-4">
            <Field label="Workspace name" htmlFor="w-name" required error={touched ? err.name : undefined} hint="Shown in the sidebar and in invitations."><TextInput id="w-name" value={d.name} invalid={touched && !!err.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
            <Field label="Workspace logo" hint="Uses the organization logo by default. Prototype — not uploaded."><div className="flex items-center gap-4"><OrgMark o={o.org} size={48} /><div className="min-w-0 flex-1"><FileUpload accept=".png,.svg" maxMb={2} disabled={!canEdit} /></div></div></Field>
          </div></Panel>
          <Panel title="Language & region"><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Default language" htmlFor="w-lang"><Select id="w-lang" value={d.lang} disabled={!canEdit} onChange={(v) => setD({ ...d, lang: v })} options={LANGS.map((l) => ({ value: l, label: l }))} /></Field>
            <Field label="Time zone" htmlFor="w-tz" hint="Used for activity times and invitation expiry."><Select id="w-tz" value={d.tz} disabled={!canEdit} onChange={(v) => setD({ ...d, tz: v })} options={TZS.map((l) => ({ value: l, label: l }))} /></Field>
            <Field label="Date format" htmlFor="w-df"><Select id="w-df" value={d.dateFmt} disabled={!canEdit} onChange={(v) => setD({ ...d, dateFmt: v })} options={['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].map((l) => ({ value: l, label: l }))} /></Field>
            <Field label="Time format"><RadioGroup name="w-tf" inline value={d.timeFmt} disabled={!canEdit} onChange={(v) => setD({ ...d, timeFmt: v })} options={[{ value: '24-hour', label: '24-hour' }, { value: '12-hour', label: '12-hour' }]} /></Field>
            <p className="text-[12px] text-ink-3 sm:col-span-2">Preview: {d.dateFmt.replace('DD', '18').replace('MMM', 'Dec').replace('MM', '12').replace('YYYY', '2026')} · {d.timeFmt === '24-hour' ? '14:30' : '2:30 PM'}</p>
          </div></Panel>
          <Panel title="Workspace notifications"><div className="space-y-4">
            <Field label="Activity digest for administrators"><RadioGroup name="w-dig" value={d.notifyDigest} disabled={!canEdit} onChange={(v) => setD({ ...d, notifyDigest: v })} options={[{ value: 'off', label: 'Off' }, { value: 'daily', label: 'Daily summary' }, { value: 'weekly', label: 'Weekly summary' }]} /></Field>
            <Toggle checked={d.notifyAdmins} disabled={!canEdit} onChange={(v) => setD({ ...d, notifyAdmins: v })} label="Alert administrators about security events" description="Failed sign-ins, suspended memberships and ownership changes." />
            <p className="text-[12px] text-ink-3">Each member chooses their own notifications in <button type="button" className="font-medium text-brand-dark underline" onClick={() => o.go({ page: 'notify' })}>notification preferences</button>.</p>
          </div></Panel>
          <Panel title="Default dashboard"><div className="space-y-4">
            <Field label="Landing page after sign-in"><RadioGroup name="w-land" value={d.landing} disabled={!canEdit} onChange={(v) => setD({ ...d, landing: v })} options={[{ value: 'dashboard', label: 'Dashboard' }, { value: 'team', label: 'Team management' }, { value: 'org', label: 'Organization profile' }]} /></Field>
            <Field label="Dashboard sections" error={touched ? err.widgets : undefined}><div className="flex flex-col items-start gap-2">{WIDGETS.map(([k, l]) => <Checkbox key={k} disabled={!canEdit} checked={d.widgets.includes(k)} onChange={(v) => setD({ ...d, widgets: v ? [...d.widgets, k] : d.widgets.filter((x) => x !== k) })} label={l} />)}</div></Field>
          </div></Panel>
        </fieldset>
      )}
      <SaveBar dirty={canEdit ? dirty : 0} saving={saving} onSave={save} onReset={() => { setD(saved); setTouched(false); }} />
    </>
  );
}

/* ---------------- screen 23 · account settings ---------------- */
const SESSIONS0 = [
  { id: 's1', device: 'Chrome on Windows', place: 'London, United Kingdom', last: '2026-12-18T11:40', current: true },
  { id: 's2', device: 'Safari on iPhone', place: 'London, United Kingdom', last: '2026-12-17T21:12', current: false },
  { id: 's3', device: 'Edge on Windows', place: 'Manchester, United Kingdom', last: '2026-12-09T08:30', current: false },
];
export function AccountSettings() {
  const o = useOrg();
  const [d, setD] = useState<Account>(o.account);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const u = useUnified();
  const [sessions, setSessions] = useState(SESSIONS0);
  const [end, setEnd] = useState<string | null>(null);
  const [emailDlg, setEmailDlg] = useState(false);
  const [leave, setLeave] = useState(false);
  useEffect(() => setD(o.account), [o.account]);
  const dirty = countDiff(d, o.account);
  const err = { first: !d.first.trim() ? 'Enter your first name' : undefined, last: !d.last.trim() ? 'Enter your last name' : undefined, phone: d.phone && !/^\+?[\d\s()-]{7,}$/.test(d.phone) ? 'Use digits, spaces and an optional leading +' : undefined };
  const save = async () => { setTouched(true); if (Object.values(err).some(Boolean)) return; setSaving(true); await new Promise((x) => setTimeout(x, 600)); setSaving(false); o.setAccount(d); o.toast({ tone: 'success', title: 'Profile saved in this prototype', body: 'Your VCS account applies across every organization you belong to. No server records changed.' }); };
  return (
    <>
      <PageHead title="Account settings" description="Your personal VCS account. It’s the same account in every organization and workspace you belong to." actions={<Button variant="outline" leftIcon="bell" onClick={() => o.go({ page: 'notify' })}>Notification preferences</Button>} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <Panel title="Profile"><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Profile photo" className="sm:col-span-2" hint="JPG or PNG, square, up to 2 MB. Prototype — not uploaded."><div className="flex items-center gap-4"><Avatar name={`${d.first} ${d.last}`} size={56} /><div className="min-w-0 flex-1"><FileUpload accept=".png,.jpg" maxMb={2} /></div></div></Field>
            <Field label="First name" htmlFor="a-first" required error={touched ? err.first : undefined}><TextInput id="a-first" value={d.first} invalid={touched && !!err.first} onChange={(e) => setD({ ...d, first: e.target.value })} /></Field>
            <Field label="Last name" htmlFor="a-last" required error={touched ? err.last : undefined}><TextInput id="a-last" value={d.last} invalid={touched && !!err.last} onChange={(e) => setD({ ...d, last: e.target.value })} /></Field>
            <Field label="Email" htmlFor="a-email" hint="Changing your email needs verification of the new address."><div className="flex gap-2"><TextInput id="a-email" value={d.email} readOnly className="flex-1" /><Button variant="outline" onClick={() => setEmailDlg(true)}>Change</Button></div></Field>
            <Field label="Phone" htmlFor="a-phone" optional error={touched ? err.phone : undefined}><TextInput id="a-phone" value={d.phone} invalid={touched && !!err.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} /></Field>
          </div></Panel>
          {u ? <AccountSecurity account={u} /> : <Panel title="Active sessions" pad={false}>
            <ul className="divide-y divide-line">{sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="flex h-9 w-9 items-center justify-center rounded-control bg-surface-2 text-ink-2"><Icon name={s.device.includes('iPhone') ? 'grid' : 'server'} size={17} /></span>
                <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{s.device}{s.current && <Badge tone="success" className="ms-2">This device</Badge>}</p><p className="text-[12px] text-ink-3">{s.place} · last active {fmtDT(s.last)}</p></div>
                {!s.current && <Button size="sm" variant="outline" onClick={() => setEnd(s.id)}>Sign out</Button>}</li>))}</ul>
            {sessions.length > 1 && <div className="border-t border-line px-5 py-3"><Button size="sm" variant="ghost" className="text-error-700" onClick={() => setEnd('all')}>Sign out of all other sessions</Button></div>}
          </Panel>}
        </div>
        <aside className="space-y-5">
          {!u && <Panel title="Security"><div className="space-y-4">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[14px] font-medium">Password</p><p className="text-[12px] text-ink-3">Last changed {fmtD('2026-08-02')}</p></div><Button size="sm" variant="outline" onClick={() => o.toast({ tone: 'info', title: 'Change password', body: 'Opens the password flow. Nothing changes in this prototype.' })}>Change</Button></div>
            <div className="flex items-start justify-between gap-3"><div><p className="text-[14px] font-medium">Two-step verification</p><p className="text-[12px] text-ink-3">{o.me.mfa ? 'Authenticator app' : 'Not set up'}</p></div>{o.me.mfa ? <Badge tone="success" dot>On</Badge> : <Badge tone="warning" dot>Off</Badge>}</div>
            {!o.me.mfa && <Alert tone="warning" title="Protect your account">Owners and administrators should use two-step verification.</Alert>}
            <Button size="sm" variant="outline" className="w-full" onClick={() => o.toast({ tone: 'info', title: 'Two-step verification', body: 'Opens the security settings. Nothing changes in this prototype.' })}>Manage security</Button>
          </div></Panel>}
          <Panel title="Identity"><DL cols={1} rows={[['VCS user ID', <span className="font-mono">{o.me.id}</span>], ['Account status', <Badge tone="success" dot>{o.me.status}</Badge>], ['Member of this organization since', fmtD(o.mine?.joined)]]} /></Panel>
          <Panel title="Leave organization"><p className="text-[13px] text-ink-2">Leaving removes your membership in {o.org.name}. Your VCS account and other memberships stay.</p><Button size="sm" variant="outline" className="mt-3 text-error-700" onClick={() => setLeave(true)}>Leave {o.org.name}</Button></Panel>
        </aside>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => { setD(o.account); setTouched(false); }} />
      <ConfirmDialog open={!!end} onClose={() => setEnd(null)} title={end === 'all' ? 'Sign out of all other sessions?' : 'Sign out of this session?'} icon="logout" tone="warning" confirmLabel="Sign out"
        body={end === 'all' ? 'Every device except this one will need to sign in again.' : `${sessions.find((s) => s.id === end)?.device ?? ''} will need to sign in again.`} consequences={['Prototype — no real session ends.']}
        onConfirm={() => { setSessions((ss) => ss.filter((s) => (end === 'all' ? s.current : s.id !== end))); o.log({ kind: 'security', text: end === 'all' ? 'signed out of all other sessions' : 'ended a session', target: `${o.account.first} ${o.account.last}` }); setEnd(null); o.toast({ tone: 'success', title: 'Session list updated in this prototype', body: 'No real sessions were ended.' }); }} />
      <Modal open={emailDlg} onClose={() => setEmailDlg(false)} title="Change email address" icon="mail" tone="brand" footer={<><Button variant="outline" onClick={() => setEmailDlg(false)}>Cancel</Button><Button onClick={() => { setEmailDlg(false); o.toast({ tone: 'info', title: 'Verification needed', body: 'In the product a code is sent to the new address. Nothing was sent.' }); }}>Send verification code</Button></>}>
        <Field label="New email address" htmlFor="ne"><TextInput id="ne" type="email" placeholder="name@company.com" /></Field>
      </Modal>
      <LeaveDialog open={leave} onClose={() => setLeave(false)} />
    </>
  );
}
function LeaveDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const o = useOrg();
  const last = o.mine ? o.isLastOwner(o.mine) : false;
  return (
    <Modal open={open} onClose={onClose} title={`Leave ${o.org.name}?`} icon="logout" tone={last ? 'warning' : 'error'}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button>{!last && <Button variant="destructive" onClick={() => { onClose(); o.toast({ tone: 'info', title: 'Not completed in this prototype', body: 'Leaving would remove your membership; your VCS account stays.' }); }}>Leave organization</Button>}</>}>
      {last ? <Alert tone="warning" title="You’re the only active owner">Transfer ownership to another member before you leave. The organization must always have an active owner.</Alert> : <p className="text-[14px] text-ink-2">You’ll lose access to this workspace. An administrator can invite you again.</p>}
    </Modal>
  );
}

/* ---------------- screen 24 · notification preferences ---------------- */
export const NOTIF_ROWS: { k: string; label: string; desc: string; icon: IconName; future?: boolean; admin?: boolean }[] = [
  { k: 'invites', label: 'Invitations', desc: 'Invitations sent, accepted, expiring and expired.', icon: 'mail', admin: true },
  { k: 'members', label: 'Member activity', desc: 'Members joining, awaiting approval, suspended or removed.', icon: 'users', admin: true },
  { k: 'roles', label: 'Role changes', desc: 'Your role changes, or roles you manage are edited.', icon: 'key' },
  { k: 'verification', label: 'Verification updates', desc: 'VCS review progress and information requests.', icon: 'badge-check' },
  { k: 'exams', label: 'Exam updates', desc: 'Reviews, publication and evaluation results.', icon: 'clipboard', future: true },
  { k: 'market', label: 'Marketplace updates', desc: 'Product approvals and listing changes.', icon: 'store', future: true },
  { k: 'finance', label: 'Financial updates', desc: 'Sales summaries, earnings and payouts.', icon: 'wallet', future: true },
];
export const NOTIF_DEFAULT: NotifPrefs = { invites: { email: true, app: true }, members: { email: false, app: true }, roles: { email: true, app: true }, verification: { email: true, app: true }, exams: { email: false, app: true }, market: { email: false, app: true }, finance: { email: true, app: false } };
export function NotificationPrefs() {
  const o = useOrg();
  const [d, setD] = useState<NotifPrefs>(o.notif);
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(o.notif[k])).length;
  const set = (k: string, ch: 'email' | 'app', v: boolean) => setD({ ...d, [k]: { ...d[k], [ch]: v } });
  const allOff = Object.values(d).every((x) => !x.email && !x.app);
  const save = async () => { setSaving(true); await new Promise((x) => setTimeout(x, 500)); setSaving(false); o.setNotif(d); o.toast({ tone: 'success', title: 'Preferences saved in this prototype', body: 'No emails are sent by this prototype.' }); };
  return (
    <>
      <PageHead back={{ label: 'Account settings', onClick: () => o.go({ page: 'account' }) }} title="Notification preferences" description={`Choose how you hear about activity in ${o.org.name}. These are your personal choices for this organization.`} />
      {allOff && <div className="mb-4"><Alert tone="warning" title="All notifications are off">You may miss verification requests and invitations that need action.</Alert></div>}
      <Panel pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-[14px]">
          <thead className="border-b border-line bg-surface-2/60"><tr><th scope="col" className="px-5 py-2.5 text-start text-[12px] font-semibold text-ink-3">Notification</th><th scope="col" className="w-28 px-3 text-center text-[12px] font-semibold text-ink-3">Email</th><th scope="col" className="w-28 px-3 text-center text-[12px] font-semibold text-ink-3">In-app</th></tr></thead>
          <tbody className="divide-y divide-line">{NOTIF_ROWS.map((r) => { const na = r.admin && !o.can('team.view'); return (
            <tr key={r.k} className={cx(r.future && 'bg-surface-2/40')}>
              <td className="px-5 py-3"><span className="flex items-start gap-3"><Icon name={r.icon} size={17} className="mt-0.5 text-ink-3" /><span><span className="flex flex-wrap items-center gap-1.5 font-medium">{r.label}{r.future && <Badge tone="neutral">Module coming later</Badge>}</span><span className="block text-[12px] text-ink-3">{r.desc}{r.future ? ' Saved now; starts when the module arrives.' : ''}{na ? ' Not available for your role.' : ''}</span></span></span></td>
              <td className="px-3 text-center"><span className="inline-flex"><Toggle size="sm" disabled={na} checked={!na && d[r.k].email} onChange={(v) => set(r.k, 'email', v)} ariaLabel={`${r.label} by email`} /></span></td>
              <td className="px-3 text-center"><span className="inline-flex"><Toggle size="sm" disabled={na} checked={!na && d[r.k].app} onChange={(v) => set(r.k, 'app', v)} ariaLabel={`${r.label} in the app`} /></span></td>
            </tr>); })}</tbody></table></div>
        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3"><Button size="sm" variant="ghost" onClick={() => setD(NOTIF_DEFAULT)}>Restore defaults</Button><Button size="sm" variant="ghost" onClick={() => setD(Object.fromEntries(Object.keys(d).map((k) => [k, { email: false, app: false }])))}>Turn all off</Button></div>
      </Panel>
      <p className="mt-3 text-[12px] text-ink-3">Security alerts about your own account (new sign-ins, password changes) are always sent and can’t be turned off.</p>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setD(o.notif)} />
    </>
  );
}

/* ---------------- screen 25 · workspace activity log ---------------- */
const TYPES: { k: string; label: string; kinds: ActKind[] }[] = [
  { k: 'invites', label: 'Invitations', kinds: ['invite', 'expired'] }, { k: 'members', label: 'Membership changes', kinds: ['join', 'membership', 'suspended'] }, { k: 'roles', label: 'Role assignments', kinds: ['role'] },
  { k: 'profile', label: 'Profile updates', kinds: ['profile'] }, { k: 'settings', label: 'Settings changes', kinds: ['settings'] }, { k: 'security', label: 'Security events', kinds: ['security'] },
];
export function ActivityLog() {
  const o = useOrg();
  const loading = useLoading(`act-${o.org.id}`);
  const [q, setQ] = useState('');
  const [type, setType] = useState<string | null>(o.route.filter?.type ?? null);
  const [actor, setActor] = useState<string | null>(null);
  const [range, setRange] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Activity | null>(null);
  const all = o.dataMode === 'empty' ? [] : o.activity.filter((a) => a.orgId === o.org.id);
  const rows = useMemo(() => {
    const since = range === '7' ? '2026-12-11' : range === '30' ? '2026-11-18' : range === '90' ? '2026-09-19' : null;
    const kinds = TYPES.find((t) => t.k === type)?.kinds;
    return all.filter((a) => (!kinds || kinds.includes(a.kind)) && (!actor || a.actor === actor) && (!since || a.at >= since) && (!q || `${a.actor} ${a.text} ${a.target ?? ''} ${a.detail ?? ''} ${a.id}`.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [all, q, type, actor, range]);
  useEffect(() => setPage(1), [q, type, actor, range]);
  if (!o.can('team.view')) return <><PageHead title="Workspace settings" /><SettingsTabs /><NoPermission perm="team.view" what="view the activity log" /></>;
  const filtered = !!(type || actor || range);
  const per = 10;
  return (
    <>
      <PageHead title="Workspace settings" description="A read-only record of changes in this organization’s workspace." actions={<Guarded perm="an.export" variant="outline" leftIcon="download" onClick={() => o.toast({ tone: 'success', title: `Export prepared (${rows.length} events)`, body: 'Prototype — no file was downloaded.' })}>Export</Guarded>} />
      <SettingsTabs />
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search events, people or IDs" className="lg:w-72" />
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
            <Select value={type} onChange={(v) => setType(v || null)} placeholder="All event types" options={[{ value: '', label: 'All event types' }, ...TYPES.map((t) => ({ value: t.k, label: t.label }))]} />
            <Select value={actor} onChange={(v) => setActor(v || null)} placeholder="Anyone" options={[{ value: '', label: 'Anyone' }, ...[...new Set(all.map((a) => a.actor))].map((a) => ({ value: a, label: a }))]} />
            <Select value={range} onChange={(v) => setRange(v || null)} placeholder="Any time" options={[{ value: '', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]} />
          </div>
        </div>
        {o.dataMode === 'error' ? <div className="p-5"><VLoadError what="the activity log" onRetry={() => o.go({ page: 'activity' })} /></div>
          : loading ? <TableSkeleton rows={7} cols={4} />
          : !all.length ? <EmptyState icon="clock" title="No activity yet" body="Invitations, membership, role, profile, settings and security events will appear here." />
          : !rows.length ? <NoResults q={q} filtered={!q && filtered} onClear={() => { setQ(''); setType(null); setActor(null); setRange(null); }} />
          : <>
            <ul className="divide-y divide-line">{rows.slice((page - 1) * per, page * per).map((a) => (
              <li key={a.id}><button onClick={() => setOpen(a)} className="flex w-full items-start gap-3 px-5 py-3 text-start hover:bg-surface-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand">
                <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', a.kind === 'security' ? 'bg-warning-50 text-warning-700' : a.kind === 'suspended' ? 'bg-error-50 text-error-700' : 'bg-brand-50 text-brand-dark')}><Icon name={ACT_ICON[a.kind]} size={15} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[14px] text-ink-2"><b className="font-semibold text-ink">{a.actor}</b> {a.text}</span>{a.detail && <span className="block truncate text-[12px] text-ink-3">{a.detail}</span>}</span>
                <span className="shrink-0 text-end text-[12px] tabular text-ink-3">{fmtDT(a.at)}<span className="block font-mono">{a.id}</span></span></button></li>))}</ul>
            <div className="border-t border-line p-3"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / per))} onPage={setPage} total={rows.length} pageSize={per} /></div>
          </>}
      </Panel>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? `Event ${open.id}` : ''} description={open ? fmtDT(open.at) : ''}>
        {open && <div className="space-y-4"><DL cols={1} rows={[['Who', open.actor], ['What', open.text], ['Affected', open.target], ['Details', open.detail], ['Type', TYPES.find((t) => t.kinds.includes(open.kind))?.label], ['When', `${fmtDT(open.at)} (${o.ws[o.org.id]?.tz ?? WS_DEFAULT(o.org).tz})`]]} /><p className="text-[12px] text-ink-3">Activity entries can’t be edited or deleted.</p></div>}
      </Drawer>
    </>
  );
}

