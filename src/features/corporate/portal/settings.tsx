/* VCS · M14 · Corporate settings: general, branding (display only — not white-label), access, notifications, security, audit log. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, SearchField, Select, TextInput, Textarea, Toggle, cx } from '@/components/ui';
import { ConfirmDialog, TabStrip } from '@/features/admin/core/kit';
import { CORP_INDUSTRIES, LOGINS, ORG_SIZES, ORG_TYPES, SESSIONS, fmtD, nameOf } from '@/data/domain/corporate';
import { DList, Field2, NoAccess, Panel, PageHead, Person, RoleChip, TableWrap, Td, Th, useCo, usePerm } from '@/features/corporate/portal/kit';

type STab = 'general' | 'branding' | 'access' | 'notifications' | 'security' | 'audit';
export function Settings() {
  const c = useCo(); const { can } = usePerm(); const [tab, setTab] = useState<STab>((c.route.tab as STab) ?? 'general');
  const [o, setO] = useState(c.org); const [editing, setEditing] = useState(false);
  const [policy, setPolicy] = useState({ domainOnly: true, autoExpire: '30', allowMulti: true, mfa: false, idle: '60' });
  const [sessions, setSessions] = useState(SESSIONS); const [dlg, setDlg] = useState<string | null>(null);
  const [aq, setAq] = useState(''); const [ar, setAr] = useState('');
  const canEdit = can('org.settings');
  if (!canEdit && !can('admins') && !can('audit')) return <NoAccess what="Organization settings" need="Manage organization settings" />;
  const tabs = [{ value: 'general', label: 'General', icon: 'building' }, { value: 'branding', label: 'Branding', icon: 'image' }, { value: 'access', label: 'Access', icon: 'users' }, { value: 'notifications', label: 'Notifications', icon: 'bell' }, { value: 'security', label: 'Security', icon: 'lock' }, ...(can('audit') ? [{ value: 'audit', label: 'Audit log', icon: 'list' }] : [])] as { value: STab; label: string; icon: 'building' }[];
  const save = () => { c.setOrg(o); setEditing(false); c.log({ text: 'updated the organization profile', icon: 'edit', tone: 'neutral', kind: 'other' }, { action: 'Updated organization settings', target: o.name }); c.toast({ tone: 'success', title: 'Settings saved', body: 'Prototype — saved in this demo only.' }); };
  const audit = c.audit.filter((a) => (!aq || `${a.actor} ${a.action} ${a.target}`.toLowerCase().includes(aq.toLowerCase())) && (!ar || a.result === ar));
  const RO = !canEdit && <p className="mb-3 text-[13px] text-ink-3">Read-only for your role. A Corporate Owner can change these settings.</p>;
  return (
    <div>
      <PageHead title="Organization settings" description={`${c.org.name} · ${c.org.id}`} />
      <TabStrip label="Settings sections" value={tab} onChange={setTab} tabs={tabs} />
      <div className="mt-4">
        {tab === 'general' && <Panel title="Organization profile" actions={canEdit ? (editing ? <><Button size="sm" variant="outline" onClick={() => { setO(c.org); setEditing(false); }}>Cancel</Button><Button size="sm" onClick={save}>Save</Button></> : <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>) : undefined}>
          {RO}
          {editing ? <div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
            <Field2 label="Organization name" htmlFor="g-n"><TextInput id="g-n" value={o.name} onChange={(e) => setO({ ...o, name: e.target.value })} /></Field2>
            <Field2 label="Legal name" htmlFor="g-l"><TextInput id="g-l" value={o.legal} onChange={(e) => setO({ ...o, legal: e.target.value })} /></Field2>
            <Field2 label="Organization type" htmlFor="g-t"><Select id="g-t" value={o.type} onChange={(x) => setO({ ...o, type: x })} options={ORG_TYPES.map((x) => ({ value: x, label: x }))} /></Field2>
            <Field2 label="Industry" htmlFor="g-i"><Select id="g-i" value={o.industry} onChange={(x) => setO({ ...o, industry: x })} options={CORP_INDUSTRIES.map((x) => ({ value: x, label: x }))} /></Field2>
            <Field2 label="Website" htmlFor="g-w"><TextInput id="g-w" value={o.website} onChange={(e) => setO({ ...o, website: e.target.value })} /></Field2>
            <Field2 label="Organization size" htmlFor="g-s"><Select id="g-s" value={o.size} onChange={(x) => setO({ ...o, size: x })} options={ORG_SIZES.map((x) => ({ value: x, label: x }))} /></Field2>
            <Field2 label="Business email" htmlFor="g-e"><TextInput id="g-e" value={o.email} onChange={(e) => setO({ ...o, email: e.target.value })} /></Field2>
            <Field2 label="Contact number" htmlFor="g-p"><TextInput id="g-p" value={o.phone} onChange={(e) => setO({ ...o, phone: e.target.value })} /></Field2>
            <div className="sm:col-span-2"><Field2 label="Address" htmlFor="g-a"><Textarea id="g-a" rows={2} value={o.address} onChange={(e) => setO({ ...o, address: e.target.value })} /></Field2></div>
          </div> : <DList rows={[['Organization name', c.org.name], ['Legal name', c.org.legal], ['Type', c.org.type], ['Industry', c.org.industry], ['Country', c.org.country], ['Website', c.org.website], ['Business email', c.org.email], ['Contact number', c.org.phone], ['Size', c.org.size], ['Address', c.org.address], ['Primary contact', `${c.org.contact} · ${c.org.designation}`], ['Verification', c.org.status]]} />}
        </Panel>}
        {tab === 'branding' && <Panel title="Branding">
          {RO}
          <div className="flex flex-wrap items-center gap-4"><span className="flex h-16 w-16 items-center justify-center rounded-card bg-brand-dark text-[22px] font-bold text-white">{c.org.initials}</span><div><p className="font-medium">Organization logo</p><p className="text-[13px] text-ink-3">PNG or SVG, square, at least 256 px. Shown in the corporate workspace and on employees’ assigned-exam labels.</p><Button className="mt-2" size="sm" variant="outline" disabled={!canEdit} onClick={() => c.toast({ tone: 'info', title: 'Logo upload simulated', body: 'Prototype — no file was uploaded.' })}>Upload logo</Button></div></div>
          <div className="mt-5 space-y-3"><Toggle checked={o.brandInEmails} disabled={!canEdit} onChange={(v) => { setO({ ...o, brandInEmails: v }); c.setOrg({ ...c.org, brandInEmails: v }); }} label="Show Harbor’s name and logo in invitation and assignment emails" /><Toggle checked={o.brandOnCertificates} disabled={!canEdit} onChange={(v) => { setO({ ...o, brandOnCertificates: v }); c.setOrg({ ...c.org, brandOnCertificates: v }); }} label="Show “Assigned by Harbor Logistics Group” on employees’ assigned exams" /></div>
          <Alert tone="info" title="Not a white-label portal">The VCS interface, colours and domain stay the same. Organizations add their name and logo only.</Alert>
        </Panel>}
        {tab === 'access' && <div className="space-y-4">
          <Panel title="Administrators" actions={can('admins') ? <Button size="sm" variant="outline" onClick={() => c.go({ page: 'roles', dialog: 'invite-admin' })}>Invite administrator</Button> : undefined} pad={false}><ul className="divide-y divide-line">{c.members.filter((m) => ['owner', 'admin', 'hr', 'training', 'finance'].includes(m.roleId) && m.status !== 'Deactivated').map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"><Person m={m} sub={m.email} /><RoleChip id={m.roleId} /></li>)}</ul><div className="border-t border-line px-5 py-3"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'roles' })}>Manage role assignments</Button></div></Panel>
          <Panel title="Invitations and membership policies">{RO}<div className="space-y-4"><Toggle checked={policy.domainOnly} disabled={!canEdit} onChange={(v) => setPolicy({ ...policy, domainOnly: v })} label="Warn when inviting emails outside harbor-logistics.example" description="Invites to other domains (e.g. contractors) still work after a confirmation." /><Field2 label="Pending invitations expire after" htmlFor="ac-x"><Select id="ac-x" value={policy.autoExpire} disabled={!canEdit} onChange={(v) => setPolicy({ ...policy, autoExpire: v })} options={[{ value: '14', label: '14 days' }, { value: '30', label: '30 days' }, { value: '60', label: '60 days' }]} /></Field2><Toggle checked={policy.allowMulti} disabled={!canEdit} onChange={(v) => setPolicy({ ...policy, allowMulti: v })} label="Allow employees to also belong to other VCS organizations" description="Platform permits it. Harbor never sees other memberships." /></div></Panel>
        </div>}
        {tab === 'notifications' && <Panel title="Notification settings" pad={false}>
          <div className="px-5 pt-4">{RO}</div>
          <ul className="divide-y divide-line">{c.notif.map((n, i) => <li key={n.key} className="flex flex-wrap items-center gap-4 px-5 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{n.label}</p><p className="text-[13px] text-ink-3">{n.desc}</p></div><Toggle size="sm" checked={n.email} disabled={!canEdit} onChange={(v) => c.setNotif(c.notif.map((x, j) => (j === i ? { ...x, email: v } : x)))} label="Email" /><Toggle size="sm" checked={n.app} disabled={!canEdit} onChange={(v) => c.setNotif(c.notif.map((x, j) => (j === i ? { ...x, app: v } : x)))} label="In-app" /></li>)}</ul>
          <p className="px-5 py-3 text-[12px] text-ink-3">Prototype — no notifications are sent.</p>
        </Panel>}
        {tab === 'security' && <div className="space-y-4">
          <Panel title="Security policies">{RO}<div className="space-y-4"><Toggle checked={policy.mfa} disabled={!canEdit} onChange={(v) => setPolicy({ ...policy, mfa: v })} label="Require two-step verification for corporate administrators" description="Applies to the Harbor workspace. Employees’ own account security stays theirs." /><Field2 label="Sign administrators out after inactivity" htmlFor="sec-i"><Select id="sec-i" value={policy.idle} disabled={!canEdit} onChange={(v) => setPolicy({ ...policy, idle: v })} options={[{ value: '30', label: '30 minutes' }, { value: '60', label: '1 hour' }, { value: '240', label: '4 hours' }]} /></Field2></div></Panel>
          <Panel title="Your active sessions" pad={false}><ul className="divide-y divide-line">{sessions.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"><span><span className="font-medium">{s.device}</span><span className="block text-[12px] text-ink-3">Last active {fmtD(s.at)} {s.at.slice(11)}</span></span>{s.current ? <Badge tone="success">This device</Badge> : <Button size="sm" variant="ghost" onClick={() => setSessions(sessions.filter((x) => x.id !== s.id))}>Sign out</Button>}</li>)}</ul>{sessions.length > 1 && <div className="border-t border-line px-5 py-3"><Button size="sm" variant="outline" onClick={() => setDlg('signout')}>Sign out all other sessions</Button></div>}</Panel>
          <Panel title="Recent sign-ins"><ul className="space-y-2 text-[14px]">{LOGINS.map((l) => <li key={l.at} className="flex items-center gap-2"><Icon name={l.ok ? 'check-circle' : 'alert'} size={15} className={l.ok ? 'text-success-700' : 'text-error-700'} /><span className="flex-1">{l.where}</span><span className="text-[12px] text-ink-3">{fmtD(l.at)} {l.at.slice(11)}</span>{!l.ok && <Badge tone="error">Failed</Badge>}</li>)}</ul></Panel>
          <ConfirmDialog open={dlg === 'signout'} onClose={() => setDlg(null)} onConfirm={() => { setSessions(sessions.filter((s) => s.current)); setDlg(null); c.toast({ tone: 'success', title: 'Other sessions signed out', body: 'Prototype confirmation — no authentication service was called.' }); }} title="Sign out all other sessions?" icon="lock" tone="warning" confirmLabel="Sign out others" body="You stay signed in on this device." consequences={[`${sessions.length - 1} other session(s) end.`]} />
        </div>}
        {tab === 'audit' && can('audit') && <Panel title="Audit log" pad={false}>
          <div className="grid gap-2 border-b border-line p-4 [&>*]:min-w-0 sm:grid-cols-3"><div className="sm:col-span-2"><SearchField value={aq} onChange={setAq} placeholder="Search actor, action or target" /></div><Select id="au-r" value={ar} onChange={setAr} options={[{ value: '', label: 'Any result' }, { value: 'Success', label: 'Success' }, { value: 'Denied', label: 'Denied' }, { value: 'Failed', label: 'Failed' }]} /></div>
          <div className="hidden md:block"><TableWrap label="Audit log"><thead><tr><Th>Activity</Th><Th>Actor</Th><Th>Date / time</Th><Th>Target</Th><Th>Result</Th></tr></thead><tbody>{audit.map((a) => <tr key={a.id}><Td>{a.action}</Td><Td>{a.actor}</Td><Td className="whitespace-nowrap">{fmtD(a.at)} {a.at.slice(11, 16)}</Td><Td className="max-w-[260px] truncate">{a.target}</Td><Td><Badge tone={a.result === 'Success' ? 'success' : a.result === 'Denied' ? 'warning' : 'error'} dot>{a.result}</Badge></Td></tr>)}</tbody></TableWrap></div>
          <ul className="divide-y divide-line md:hidden">{audit.map((a) => <li key={a.id} className="p-4"><div className="flex items-start justify-between gap-2"><p className="font-medium">{a.action}</p><Badge tone={a.result === 'Success' ? 'success' : a.result === 'Denied' ? 'warning' : 'error'} dot>{a.result}</Badge></div><p className="text-[12px] text-ink-3">{a.actor} · {a.target} · {fmtD(a.at)}</p></li>)}</ul>
          <p className="px-5 py-3 text-[12px] text-ink-3">Scoped to Harbor Logistics Group. The audit log can’t be edited or turned off.</p>
        </Panel>}
      </div>
    </div>
  );
}
void nameOf; void cx;
