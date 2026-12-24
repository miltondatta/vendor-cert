/* VCS · M14 · Employees (list, filters, add/edit with identity matching, details, membership actions), bulk CSV import,
   departments and corporate roles & permissions. Membership never deletes or duplicates a global VCS account. */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Menu, Modal, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, TabStrip } from '@/features/admin/core/kit';
import { CROLES, CSV_HEADERS, CSV_ROWS, KNOWN_ACCOUNTS, PERM_LABEL, TODAY, fmtD, nameOf, productOf, roleOf, type Dept, type Employment, type Member, type Perm, type RoleId } from '@/data/domain/corporate';
import { assignStats, avg } from '@/features/corporate/portal/calc';
import { AssignBadge, Can, DList, Field2, Id, Kpi, MemberBadge, NoAccess, Panel, PageHead, Person, PrivacyNote, RoleChip, Steps, TableWrap, Td, Th, ago, useCo, useLoading, usePerm, LoadError } from '@/features/corporate/portal/kit';

const EMPLOYMENT: Employment[] = ['Full-time', 'Part-time', 'Contractor', 'On leave'];
const deptName = (depts: Dept[], id: string) => depts.find((d) => d.id === id)?.name ?? '—';

/* ======================= 7 · Employee list ======================= */
export function Employees() {
  const c = useCo(); const { can, scope, inScope } = usePerm(); const loading = useLoading('emp');
  const f0 = c.route.filter ?? {};
  const [q, setQ] = useState(''); const [dept, setDept] = useState(''); const [title, setTitle] = useState(''); const [emp, setEmp] = useState(''); const [inv, setInv] = useState(f0.status ?? ''); const [asg, setAsg] = useState(''); const [last, setLast] = useState('');
  if (!can('emp.view')) return <NoAccess what="Employee records" need="View employee records" />;
  if (c.dataMode === 'error') return <LoadError what="employees" />;
  const base = c.members.filter((m) => inScope(m.deptId));
  const rows = base.filter((m) => {
    const a = c.assignments.filter((x) => x.memberId === m.id && x.status !== 'Revoked');
    const days = m.lastActive ? Math.round((Date.parse(TODAY) - Date.parse(m.lastActive.slice(0, 10))) / 864e5) : Infinity;
    return (!q || `${nameOf(m)} ${m.email}`.toLowerCase().includes(q.toLowerCase())) && (!dept || m.deptId === dept) && (!title || m.title === title) && (!emp || m.employment === emp) && (!inv || m.status === inv)
      && (!asg || (asg === 'none' ? !a.length : asg === 'pending' ? a.some((x) => x.status === 'Not started' || x.status === 'In progress') : a.some((x) => x.status === 'Completed')))
      && (!last || (last === '7' ? days <= 7 : last === '30' ? days <= 30 : days > 30));
  });
  const filtered = !!(q || dept || title || emp || inv || asg || last);
  const clear = () => { setQ(''); setDept(''); setTitle(''); setEmp(''); setInv(''); setAsg(''); setLast(''); };
  const counts = (m: Member) => { const a = c.assignments.filter((x) => x.memberId === m.id && x.status !== 'Revoked'); return [a.length, a.filter((x) => x.status === 'Completed').length]; };
  const opt = (xs: string[]) => [{ value: '', label: 'All' }, ...xs.map((x) => ({ value: x, label: x }))];
  return (
    <div>
      <PageHead title="Employees" description={scope ? `Employees in ${c.depts.filter((d) => scope.includes(d.id)).map((d) => d.name).join(', ')} — the departments you manage.` : 'People who belong to Harbor Logistics Group. Each uses their own VCS account; membership is separate from the account.'}
        actions={<><Can perm="emp.manage" variant="outline" leftIcon="upload" onClick={() => c.go({ page: 'import', step: 0 })}>Bulk import</Can><Can perm="emp.manage" leftIcon="plus" onClick={() => c.go({ page: 'employee-new' })}>Add employee</Can></>} />
      <Panel pad={false}>
        <div className="grid gap-2 border-b border-line p-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2"><SearchField value={q} onChange={setQ} placeholder="Search by name or email" /></div>
          {!scope && <Select id="f-d" value={dept} onChange={setDept} placeholder="Department" options={[{ value: '', label: 'All departments' }, ...c.depts.filter((d) => d.status === 'Active').map((d) => ({ value: d.id, label: d.name }))]} />}
          <Select id="f-t" value={title} onChange={setTitle} placeholder="Job title" options={[{ value: '', label: 'All job titles' }, ...[...new Set(base.map((m) => m.title))].sort().map((x) => ({ value: x, label: x }))]} />
          <Select id="f-e" value={emp} onChange={setEmp} placeholder="Employment status" options={opt(EMPLOYMENT)} />
          <Select id="f-i" value={inv} onChange={setInv} placeholder="Invitation status" options={[{ value: '', label: 'Any membership status' }, { value: 'Active', label: 'Active' }, { value: 'Invited', label: 'Invitation pending' }, { value: 'Deactivated', label: 'Deactivated' }]} />
          <Select id="f-a" value={asg} onChange={setAsg} placeholder="Exam assignment" options={[{ value: '', label: 'Any assignment status' }, { value: 'none', label: 'No exams assigned' }, { value: 'pending', label: 'Has a pending exam' }, { value: 'done', label: 'Has a completed exam' }]} />
          <Select id="f-l" value={last} onChange={setLast} placeholder="Last active" options={[{ value: '', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: 'old', label: 'More than 30 days ago' }]} />
        </div>
        <div className="flex items-center justify-between px-4 py-2 text-[13px] text-ink-3"><span aria-live="polite">{rows.length} of {base.length} people</span>{filtered && <button onClick={clear} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Clear filters</button>}</div>
        {loading ? <p className="p-6 text-[13px] text-ink-3">Loading employees…</p> : !rows.length ? <div className="p-6"><EmptyState compact icon="search" title={filtered ? 'No employees match these filters' : 'No employees yet'} body={filtered ? 'Try different filters.' : 'Add employees one at a time or import a CSV file.'} action={filtered ? <Button variant="outline" onClick={clear}>Clear filters</Button> : undefined} /></div> : <>
          <div className="hidden md:block"><TableWrap label="Employees"><thead><tr><Th>Employee ID</Th><Th>Name</Th><Th>Department and job title</Th><Th>Membership and employment</Th><Th className="text-end">Assigned</Th><Th className="text-end">Completed</Th><Th>Last active</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>{rows.map((m) => { const [a, d] = counts(m); return <tr key={m.id} className="hover:bg-surface-2/60"><Td><Id>{m.empId}</Id></Td><Td><Person m={m} sub={m.email} onClick={() => c.go({ page: 'employee', id: m.id })} /></Td><Td>{deptName(c.depts, m.deptId)}<span className="block text-[12px] text-ink-3">{m.title}</span></Td><Td><MemberBadge s={m.status} /><span className="block text-[12px] text-ink-3">{m.employment}</span></Td><Td className="text-end tabular">{a}</Td><Td className="text-end tabular">{d}</Td><Td className="whitespace-nowrap text-ink-2">{ago(m.lastActive)}</Td><Td className="text-end"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'employee', id: m.id })}>View</Button></Td></tr>; })}</tbody></TableWrap></div>
          <ul className="divide-y divide-line md:hidden">{rows.map((m) => { const [a, d] = counts(m); return <li key={m.id} className="p-4"><div className="flex items-start justify-between gap-2"><Person m={m} sub={`${m.title} · ${deptName(c.depts, m.deptId)}`} onClick={() => c.go({ page: 'employee', id: m.id })} /><MemberBadge s={m.status} /></div><p className="mt-2 text-[12px] text-ink-3"><Id>{m.empId}</Id> · {m.employment} · {a} assigned · {d} completed · {ago(m.lastActive)}</p></li>; })}</ul>
        </>}
      </Panel>
      <PrivacyNote className="mt-3" />
    </div>
  );
}

/* ======================= 8 / 14 · Add / edit employee ======================= */
export function EmployeeForm({ id }: { id?: string }) {
  const c = useCo(); const { can, scope } = usePerm(); const editing = c.members.find((m) => m.id === id);
  const [v, setV] = useState({ name: editing ? nameOf(editing) : '', email: editing?.email ?? '', empId: editing?.empId ?? '', deptId: editing?.deptId ?? (scope?.[0] ?? ''), title: editing?.title ?? '', managerId: editing?.managerId ?? '', location: editing?.location ?? '', roleId: (editing?.roleId ?? 'employee') as RoleId, employment: (editing?.employment ?? 'Full-time') as Employment });
  const [err, setErr] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  if (!can('emp.manage')) return <NoAccess what={editing ? 'Editing employees' : 'Adding employees'} need="Add, edit and invite employees" />;
  const mail = v.email.trim().toLowerCase(); const dup = c.members.find((m) => m.email.toLowerCase() === mail && m.id !== id);
  const known = !editing && /^\S+@\S+\.\S+$/.test(mail) ? KNOWN_ACCOUNTS.find((a) => a.email === mail) : undefined;
  const dupId = c.members.find((m) => m.empId.toLowerCase() === v.empId.trim().toLowerCase() && m.id !== id);
  const canGrant = (r: RoleId) => can('admins') ? true : !['owner', 'admin', 'finance'].includes(r);
  const save = () => {
    const e: Record<string, string> = {};
    if (v.name.trim().split(/\s+/).length < 2) e.name = 'Enter the full name (first and last).';
    if (!/^\S+@\S+\.\S+$/.test(mail)) e.email = 'Enter a valid email address.'; else if (dup) e.email = `${nameOf(dup)} already uses this email in Harbor Logistics Group.`;
    if (!v.empId.trim()) e.empId = 'Enter the employee ID.'; else if (dupId) e.empId = `Employee ID ${v.empId} already belongs to ${nameOf(dupId)}.`;
    if (!v.deptId) e.deptId = 'Choose a department.'; if (!v.title.trim()) e.title = 'Enter a job title.';
    setErr(e); if (Object.keys(e).length) return;
    setBusy(true); setTimeout(() => {
      const [first, ...rest] = v.name.trim().split(/\s+/);
      if (editing) { c.setMembers((ms) => ms.map((m) => (m.id === id ? { ...m, first, last: rest.join(' '), email: mail, empId: v.empId.trim(), deptId: v.deptId, title: v.title.trim(), managerId: v.managerId || null, location: v.location, roleId: v.roleId, employment: v.employment } : m))); c.log({ text: `updated ${v.name}’s employee record`, icon: 'edit', tone: 'neutral', kind: 'other', memberId: id }, { action: 'Updated employee record', target: `${v.name} · ${v.empId}` }); c.toast({ tone: 'success', title: 'Employee updated', body: 'Prototype — no record was saved on a server.' }); c.go({ page: 'employee', id }); }
      else { const nid = `CM-${1100 + c.members.length}`; c.setMembers((ms) => [...ms, { id: nid, userId: known?.userId ?? null, first, last: rest.join(' '), email: mail, empId: v.empId.trim(), deptId: v.deptId, title: v.title.trim(), managerId: v.managerId || null, location: v.location, roleId: v.roleId, employment: v.employment, status: 'Invited', joined: null, invited: TODAY, lastActive: null, accountSince: known?.since }]); c.log({ text: `invited ${v.name}${known ? ' (existing VCS account)' : ''}`, icon: 'mail', tone: 'info', kind: 'invite', memberId: nid }, { action: 'Invited employee', target: mail }); c.toast({ tone: 'success', title: `Invitation prepared for ${first}`, body: 'Prototype — no email was sent.' }); c.go({ page: 'employee', id: nid }); }
      setBusy(false);
    }, 600);
  };
  const set = (k: keyof typeof v) => (x: string) => setV({ ...v, [k]: x });
  const depts = c.depts.filter((d) => d.status === 'Active' && (!scope || scope.includes(d.id)));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead back={{ label: editing ? nameOf(editing) : 'Employees', onClick: () => c.go(editing ? { page: 'employee', id } : { page: 'employees' }) }} title={editing ? 'Edit employee' : 'Add employee'} description={editing ? 'Changes apply to this person’s Harbor membership only — not to their VCS account or personal profile.' : 'We match the email to an existing VCS account. If there isn’t one, the person creates an account through the standard VCS sign-up when they accept.'} />
      <Panel>
        <div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <Field2 label="Full name" htmlFor="e-n" required error={err.name}><TextInput id="e-n" value={v.name} onChange={(e) => set('name')(e.target.value)} invalid={!!err.name} /></Field2>
          <Field2 label="Email" htmlFor="e-e" required error={err.email} hint={editing ? 'The invitation and sign-in use this address.' : undefined}><TextInput id="e-e" type="email" value={v.email} onChange={(e) => set('email')(e.target.value)} invalid={!!err.email} disabled={!!editing && editing.status === 'Active'} /></Field2>
          {known && <div className="sm:col-span-2"><Alert tone="info" title={`Existing VCS account found: ${known.name}`}>The membership will link to this account ({known.userId}, member since {fmtD(known.since)}). No new account is created, and their own candidate history stays private.</Alert></div>}
          {!editing && !known && /^\S+@\S+\.\S+$/.test(mail) && !dup && <div className="sm:col-span-2"><p className="flex items-start gap-1.5 text-[13px] text-ink-2"><Icon name="info" size={14} className="mt-0.5 text-ink-3" />No VCS account uses this email yet. The invitation lets them create one through the standard sign-up.</p></div>}
          <Field2 label="Employee ID" htmlFor="e-i" required error={err.empId}><TextInput id="e-i" value={v.empId} onChange={(e) => set('empId')(e.target.value)} invalid={!!err.empId} placeholder="HLG-0000" /></Field2>
          <Field2 label="Department" htmlFor="e-d" required error={err.deptId}><Select id="e-d" value={v.deptId || null} onChange={set('deptId')} options={depts.map((d) => ({ value: d.id, label: d.name }))} invalid={!!err.deptId} /></Field2>
          <Field2 label="Job title" htmlFor="e-t" required error={err.title}><TextInput id="e-t" value={v.title} onChange={(e) => set('title')(e.target.value)} invalid={!!err.title} /></Field2>
          <Field2 label="Reporting manager" htmlFor="e-m"><Select id="e-m" value={v.managerId || null} onChange={set('managerId')} placeholder="None" options={c.members.filter((m) => m.status === 'Active' && m.id !== id).map((m) => ({ value: m.id, label: `${nameOf(m)} · ${m.title} · ${roleOf(m.roleId).name}` }))} /></Field2>
          <Field2 label="Location" htmlFor="e-l"><TextInput id="e-l" value={v.location} onChange={(e) => set('location')(e.target.value)} placeholder="Rotterdam, NL" /></Field2>
          <Field2 label="Employment status" htmlFor="e-s"><Select id="e-s" value={v.employment} onChange={(x) => set('employment')(x)} options={EMPLOYMENT.map((x) => ({ value: x, label: x }))} /></Field2>
          <div className="sm:col-span-2"><Field2 label="Corporate role" htmlFor="e-r" hint={can('admins') ? 'Organization-scoped. Doesn’t affect any Academy or platform access.' : 'Owner, Admin and Finance roles can be granted only by a Corporate Owner.'}><Select id="e-r" value={v.roleId} onChange={(x) => set('roleId')(x)} options={CROLES.filter((r) => canGrant(r.id) || r.id === v.roleId).map((r) => ({ value: r.id, label: `${r.name} — ${r.desc}` }))} /></Field2></div>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => c.go(editing ? { page: 'employee', id } : { page: 'employees' })}>Cancel</Button><Button loading={busy} onClick={save}>{editing ? 'Save changes' : 'Send invitation'}</Button></div>
      </Panel>
    </div>
  );
}

/* ======================= 9–12 · Bulk employee import ======================= */
const FIELDS: [string, string, boolean][] = [['name', 'Full name', true], ['email', 'Email', true], ['empId', 'Employee ID', true], ['dept', 'Department code', true], ['title', 'Job title', false], ['manager', 'Reporting manager', false], ['location', 'Location', false]];
export function BulkImport() {
  const c = useCo(); const { can } = usePerm(); const step = c.route.step ?? 0; const setStep = (s: number) => c.go({ page: 'import', step: s });
  const [file, setFile] = useState(step > 0); const [uploading, setUploading] = useState(false);
  const [map, setMap] = useState<Record<string, string>>({ name: 'Full Name', email: 'Work Email', empId: 'Staff No', dept: 'Dept', title: 'Position', manager: 'Line Manager', location: 'Office' });
  const [done, setDone] = useState<null | { imported: number; pending: number; linked: number }>(null);
  if (!can('emp.manage')) return <NoAccess what="Bulk employee import" need="Add, edit and invite employees" />;
  const col = (f: string) => CSV_HEADERS.indexOf(map[f]);
  const recs = CSV_ROWS.map((r, i) => {
    const g = (f: string) => (col(f) >= 0 ? r[col(f)] ?? '' : ''); const email = g('email').trim().toLowerCase(); const dept = c.depts.find((d) => d.code === g('dept').trim() && d.status === 'Active');
    const errs: string[] = []; if (!g('name').trim()) errs.push('Name missing'); if (!email) errs.push('Email missing'); else if (!/^\S+@\S+\.[a-z]{2,}$/.test(email)) errs.push('Email isn’t valid'); if (!dept) errs.push(`Unknown department “${g('dept')}”`); if (!g('empId').trim()) errs.push('Employee ID missing');
    const inOrg = c.members.find((m) => m.email.toLowerCase() === email); const firstIdx = CSV_ROWS.findIndex((x) => (col('email') >= 0 ? x[col('email')] : '').trim().toLowerCase() === email);
    const dup = email && (inOrg ? `Already a member (${nameOf(inOrg)})` : firstIdx < i ? `Duplicate of row ${firstIdx + 2}` : '');
    const known = KNOWN_ACCOUNTS.find((a) => a.email === email);
    return { row: i + 2, name: g('name'), email, empId: g('empId'), dept, title: g('title'), manager: g('manager'), location: g('location'), errs, dup, known, status: errs.length ? 'Invalid' : dup ? 'Duplicate' : 'Valid' };
  });
  const valid = recs.filter((r) => r.status === 'Valid'); const missingReq = FIELDS.filter(([k, , req]) => req && col(k) < 0);
  const confirm = () => { setTimeout(() => {
    const add: Member[] = valid.map((r, i) => { const [first, ...rest] = r.name.trim().split(/\s+/); return { id: `CM-${1200 + i}`, userId: r.known?.userId ?? null, first, last: rest.join(' '), email: r.email, empId: r.empId, deptId: r.dept!.id, title: r.title, managerId: c.members.find((m) => nameOf(m) === r.manager)?.id ?? null, location: r.location, roleId: 'employee', employment: 'Full-time', status: 'Invited', joined: null, invited: TODAY, lastActive: null, accountSince: r.known?.since }; });
    c.setMembers((ms) => [...ms, ...add]); c.log({ text: `imported ${add.length} employees from CSV`, icon: 'upload', tone: 'info', kind: 'invite' }, { action: 'Bulk import', target: `employees-dec.csv · ${add.length} rows` });
    setDone({ imported: add.length, pending: add.length, linked: add.filter((a) => a.userId).length }); setStep(5);
  }, 700); };
  const STEPS_ = ['Template & upload', 'Map columns', 'Validate', 'Preview', 'Confirm', 'Summary'];
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead back={{ label: 'Employees', onClick: () => c.go({ page: 'employees' }) }} title="Bulk employee import" description="Invite many employees from a CSV file. Emails are matched to existing VCS accounts, so nobody gets a second account. The prototype uses a sample file; no file is read." />
      <Steps steps={STEPS_} at={step} />
      <Panel>
        {step === 0 && <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line p-4"><div><p className="font-semibold">1. Download the CSV template</p><p className="text-[13px] text-ink-3">Columns: Full name, Email, Employee ID, Department code ({c.depts.filter((d) => d.status === 'Active').map((d) => d.code).join(', ')}), Job title, Reporting manager, Location.</p></div><Button variant="outline" leftIcon="download" onClick={() => c.toast({ tone: 'info', title: 'Template download simulated', body: 'harbor-employee-template.csv — prototype, no file was created.' })}>Download template</Button></div>
          <div className={cx('rounded-card border-2 border-dashed p-6 text-center', file ? 'border-success/50 bg-success-50' : 'border-line')}>
            {file ? <><Icon name="file" size={24} className="mx-auto text-success-700" /><p className="mt-2 font-semibold">employees-dec.csv</p><p className="text-[13px] text-ink-3">9 rows · 7 columns · 1.2 KB (sample)</p><Button className="mt-3" size="sm" variant="ghost" onClick={() => setFile(false)}>Remove file</Button></>
              : <><Icon name="upload" size={24} className="mx-auto text-ink-3" /><p className="mt-2 font-semibold">2. Upload your CSV file</p><p className="text-[13px] text-ink-3">CSV up to 2 MB, 1,000 rows. UTF-8.</p><Button className="mt-3" loading={uploading} onClick={() => { setUploading(true); setTimeout(() => { setUploading(false); setFile(true); }, 700); }}>Use the sample file</Button></>}
          </div>
          <div className="flex justify-end"><Button disabled={!file} rightIcon="arrow-right" onClick={() => setStep(1)}>Map columns</Button></div>
        </div>}
        {step === 1 && <div className="space-y-4">
          <p className="text-[14px] text-ink-2">Match each VCS field to a column in your file. We guessed from the headers.</p>
          <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2">{FIELDS.map(([k, l, req]) => <Field2 key={k} label={l} htmlFor={`map-${k}`} required={req}><Select id={`map-${k}`} value={map[k] ?? ''} onChange={(x) => setMap({ ...map, [k]: x })} options={[{ value: '', label: 'Don’t import' }, ...CSV_HEADERS.map((h) => ({ value: h, label: `“${h}” — e.g. ${CSV_ROWS[0][CSV_HEADERS.indexOf(h)] || '(blank)'}` }))]} invalid={req && col(k) < 0} /></Field2>)}</div>
          {missingReq.length > 0 && <Alert tone="error" title="Required fields aren’t mapped">{missingReq.map(([, l]) => l).join(', ')}</Alert>}
          <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(0)}>Back</Button><Button disabled={missingReq.length > 0} rightIcon="arrow-right" onClick={() => setStep(2)}>Validate records</Button></div>
        </div>}
        {(step === 2 || step === 3) && <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Total records', recs.length, ''], ['Valid', valid.length, 'text-success-700'], ['Invalid', recs.filter((r) => r.status === 'Invalid').length, 'text-error-700'], ['Duplicates', recs.filter((r) => r.status === 'Duplicate').length, 'text-warning-700']].map(([l, n, t]) => <div key={l as string} className="rounded-control border border-line p-3 text-center"><b className={cx('block text-[20px] tabular', t as string)}>{n}</b><span className="text-[12px] text-ink-3">{l}</span></div>)}</div>
          {step === 2 ? <ul className="divide-y divide-line rounded-control border border-line">{recs.map((r) => <li key={r.row} className="flex flex-wrap items-start gap-3 p-3"><span className="w-14 shrink-0 text-[12px] text-ink-3">Row {r.row}</span><span className="min-w-0 flex-1"><span className="block font-medium">{r.name || '(no name)'}</span><span className="block truncate text-[12px] text-ink-3">{r.email || '(no email)'} · {r.empId}</span>{r.errs.map((e) => <span key={e} className="mt-1 flex items-center gap-1 text-[12px] text-error-700"><Icon name="x-circle" size={12} />{e}</span>)}{r.dup && <span className="mt-1 flex items-center gap-1 text-[12px] text-warning-700"><Icon name="copy" size={12} />{r.dup}</span>}{r.known && !r.dup && !r.errs.length && <span className="mt-1 flex items-center gap-1 text-[12px] text-info-700"><Icon name="link" size={12} />Links to existing VCS account ({r.known.name})</span>}</span><Badge tone={r.status === 'Valid' ? 'success' : r.status === 'Invalid' ? 'error' : 'warning'} dot>{r.status}</Badge></li>)}</ul>
            : <TableWrap label="Employees to import"><thead><tr><Th>Name</Th><Th>Email</Th><Th>Employee ID</Th><Th>Department</Th><Th>Job title</Th><Th>VCS account</Th></tr></thead><tbody>{valid.map((r) => <tr key={r.row}><Td>{r.name}</Td><Td className="text-ink-2">{r.email}</Td><Td><Id>{r.empId}</Id></Td><Td>{r.dept!.name}</Td><Td>{r.title}</Td><Td>{r.known ? <Badge tone="info">Existing · linked</Badge> : <Badge tone="neutral">Creates at sign-up</Badge>}</Td></tr>)}</tbody></TableWrap>}
          <p className="text-[13px] text-ink-3">Invalid and duplicate rows are skipped. Fix them in your file and import again.</p>
          <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(step - 1)}>Back</Button><Button disabled={!valid.length} rightIcon="arrow-right" onClick={() => setStep(step + 1)}>{step === 2 ? 'Preview valid records' : 'Continue'}</Button></div>
        </div>}
        {step === 4 && <div className="space-y-4">
          <h2 className="text-[16px] font-semibold">Confirm import</h2>
          <p className="text-[14px] text-ink-2">{valid.length} employees will be added with the role <b>Employee</b> and an invitation each. {valid.filter((r) => r.known).length} will link to existing VCS accounts; the others create an account when they accept.</p>
          <Alert tone="info" title="Nothing is sent in the prototype">In the live service, invitations go out by email. Here they’re only marked as pending.</Alert>
          <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(3)}>Back</Button><Button onClick={confirm}>Import {valid.length} employees</Button></div>
        </div>}
        {step === 5 && <div className="space-y-4">
          <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check-circle" size={20} /></span><div><h2 className="text-[18px] font-semibold">Import complete</h2><p className="text-[13px] text-ink-3">employees-dec.csv · {fmtD(TODAY)}</p></div></div>
          <DList cols={3} rows={[['Total records', String(recs.length)], ['Valid records', String(valid.length)], ['Invalid records', String(recs.filter((r) => r.status === 'Invalid').length)], ['Duplicate records', String(recs.filter((r) => r.status === 'Duplicate').length)], ['Successfully imported', String(done?.imported ?? valid.length)], ['Invitations pending', String(done?.pending ?? valid.length)]]} />
          <p className="text-[13px] text-ink-2">{done?.linked ?? 0} linked to existing VCS accounts. No global accounts were created or duplicated.</p>
          <div className="flex flex-wrap gap-2"><Button onClick={() => c.go({ page: 'employees', filter: { status: 'Invited' } })}>View invited employees</Button><Button variant="outline" onClick={() => { setDone(null); setFile(false); c.go({ page: 'import', step: 0 }); }}>Import another file</Button></div>
        </div>}
      </Panel>
    </div>
  );
}

/* ======================= 13, 15, 16 · Employee details ======================= */
type ETab = 'overview' | 'assigned' | 'results' | 'activity' | 'membership';
export function EmployeeDetails({ id }: { id?: string }) {
  const c = useCo(); const { can, inScope } = usePerm(); const m = c.members.find((x) => x.id === id);
  const [tab, setTab] = useState<ETab>((c.route.tab as ETab) ?? 'overview'); const [dlg, setDlg] = useState<string | null>(c.route.dialog ?? null);
  const [role, setRole] = useState<RoleId>(m?.roleId ?? 'employee'); const [dept, setDept] = useState(m?.deptId ?? '');
  if (!can('emp.view')) return <NoAccess what="Employee records" />;
  if (!m) return <EmptyState icon="user" title="Employee not found" body="They may have been removed from the organization." action={<Button onClick={() => c.go({ page: 'employees' })}>Employees</Button>} />;
  if (!inScope(m.deptId)) return <NoAccess what={`${nameOf(m)}’s record (outside the departments you manage)`} />;
  const mine = c.assignments.filter((a) => a.memberId === m.id); const st = assignStats(mine); const mgr = c.members.find((x) => x.id === m.managerId);
  const owners = c.members.filter((x) => x.roleId === 'owner' && x.status === 'Active');
  const lastOwner = m.roleId === 'owner' && owners.length <= 1;
  const act = c.acts.filter((a) => a.memberId === m.id);
  const upd = (f: (x: Member) => Member, text: string, audit: string) => { c.setMembers((ms) => ms.map((x) => (x.id === m.id ? f(x) : x))); c.log({ text, icon: 'edit', tone: 'neutral', kind: 'other', memberId: m.id }, { action: audit, target: nameOf(m) }); setDlg(null); };
  const openAssign = mine.filter((a) => a.status === 'Not started' || a.status === 'Awaiting acceptance');
  const actions = can('emp.manage') ? <>
    <Button variant="outline" leftIcon="edit" onClick={() => c.go({ page: 'employee-edit', id: m.id })}>Edit details</Button>
    {m.status === 'Invited' && <Button variant="outline" leftIcon="mail" onClick={() => { c.toast({ tone: 'success', title: `Invitation re-sent to ${m.email}`, body: 'Prototype — no email was sent.' }); c.log({ text: `re-sent ${nameOf(m)}’s invitation`, icon: 'mail', tone: 'info', kind: 'invite', memberId: m.id }); }}>Resend invitation</Button>}
    {m.status === 'Active' && <Button variant="outline" onClick={() => setDlg('deactivate')}>Deactivate membership</Button>}
    {m.status === 'Deactivated' && <Button variant="outline" onClick={() => setDlg('reactivate')}>Reactivate membership</Button>}
    <Menu trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" aria-expanded={open} onClick={toggle}>More</Button>} items={[{ label: 'Change role', icon: 'shield', onSelect: () => setDlg('role') }, { label: 'Move department', icon: 'building', onSelect: () => setDlg('move') }, { label: '', divider: true }, { label: 'Remove from organization', icon: 'x-circle', danger: true, onSelect: () => setDlg('remove') }]} />
  </> : undefined;
  return (
    <div>
      <PageHead back={{ label: 'Employees', onClick: () => c.go({ page: 'employees' }) }} title={nameOf(m)} meta={<><MemberBadge s={m.status} /><RoleChip id={m.roleId} /></>} description={`${m.title} · ${deptName(c.depts, m.deptId)} · ${m.empId}`} actions={actions} />
      <TabStrip label="Employee sections" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'user' }, { value: 'assigned', label: 'Assigned Exams', icon: 'clipboard', count: mine.length }, { value: 'results', label: 'Results', icon: 'chart', count: st.completed }, { value: 'activity', label: 'Activity', icon: 'clock' }, { value: 'membership', label: 'Organization Membership', icon: 'building' }]} />
      <div className="mt-4">
        {tab === 'overview' && <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Panel title="Personal and employment information"><DList rows={[['Full name', nameOf(m)], ['Work email', m.email], ['Employee ID', m.empId], ['Department', deptName(c.depts, m.deptId)], ['Job title', m.title], ['Reporting manager', mgr ? nameOf(mgr) : '—'], ['Location', m.location || '—'], ['Employment status', m.employment], ['Corporate role', roleOf(m.roleId).name], ['Membership status', m.status === 'Invited' ? `Invitation pending since ${fmtD(m.invited)}` : m.status]]} /><p className="mt-3 text-[12px] text-ink-3">Phone, date of birth and other personal profile details belong to the person’s VCS account and aren’t shared with the organization.</p></Panel>
          <Panel title="Performance summary"><div className="grid grid-cols-2 gap-2"><Kpi label="Assigned" value={st.total} icon="clipboard" /><Kpi label="Completed" value={st.completed} icon="check-circle" tone="success" /><Kpi label="Average" value={st.avgScore != null ? `${st.avgScore}%` : '—'} icon="target" /><Kpi label="Pending" value={st.pending} icon="clock" tone="warning" /></div><PrivacyNote className="mt-3" /></Panel>
        </div>}
        {tab === 'assigned' && <Panel pad={false} title="Assigned examinations" actions={<Can perm="assign" size="sm" leftIcon="plus" onClick={() => c.go({ page: 'assign', step: 0, filter: { member: m.id } })}>Assign exam</Can>}>{mine.length ? <ul className="divide-y divide-line">{mine.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><div className="min-w-0 flex-1"><button onClick={() => c.go({ page: 'assignment', id: a.id })} className={cx('text-start font-medium hover:underline cursor-pointer', focusRing)}>{productOf(a.productId).title}</button><p className="text-[12px] text-ink-3"><Id>{a.id}</Id> · {a.version.id} v{a.version.v} · assigned {fmtD(a.assigned)} · due {fmtD(a.deadline)}</p></div><AssignBadge s={a.status} /></li>)}</ul> : <div className="p-5"><EmptyState compact icon="clipboard" title="No exams assigned" /></div>}</Panel>}
        {tab === 'results' && <Panel title="Completed examinations">{mine.some((a) => a.status === 'Completed') ? <ul className="divide-y divide-line">{mine.filter((a) => a.status === 'Completed').map((a) => { const p = productOf(a.productId); return <li key={a.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{p.title}</p><span className="text-[18px] font-semibold tabular">{a.score}%</span></div><p className="text-[12px] text-ink-3">Completed {fmtD(a.completed)} · attempt {a.attemptId} · {p.passMark ? (a.score! >= p.passMark ? `Above the ${p.passMark}% pass mark` : `Below the ${p.passMark}% pass mark`) : 'No pass mark'}</p></li>; })}</ul> : <EmptyState compact icon="chart" title="No completed exams yet" body="Results appear when an assigned exam is submitted and evaluated." />}<PrivacyNote className="mt-3" /></Panel>}
        {tab === 'activity' && <Panel title="Activity history">{act.length ? <ul className="divide-y divide-line">{act.map((a) => <li key={a.id} className="flex gap-3 py-2.5"><Icon name={a.icon} size={15} className="mt-0.5 text-ink-3" /><p className="min-w-0 flex-1 text-[14px]"><b>{a.actor}</b> {a.text}</p><span className="text-[12px] text-ink-3">{fmtD(a.at)}</span></li>)}</ul> : <EmptyState compact icon="clock" title="No activity recorded" />}</Panel>}
        {tab === 'membership' && <Panel title="Organization membership"><DList rows={[['Organization', c.org.name], ['Membership ID', m.id], ['Corporate role', roleOf(m.roleId).name], ['Status', m.status], ['Invited', fmtD(m.invited)], ['Joined', m.joined ? fmtD(m.joined) : 'Not yet'], ['Linked VCS account', m.userId ? `${m.userId}${m.accountSince ? ` · account since ${fmtD(m.accountSince)}` : ''}` : 'None yet — created when they accept'], ['Other memberships', 'Not visible to this organization']]} /><Alert tone="info" title="Membership is separate from the account">Deactivating or removing the membership ends access to Harbor’s assigned exams. The person’s VCS account and personal exam history are never deleted.</Alert></Panel>}
      </div>
      <ConfirmDialog open={dlg === 'deactivate'} onClose={() => setDlg(null)} onConfirm={() => upd((x) => ({ ...x, status: 'Deactivated' }), `deactivated ${nameOf(m)}’s membership`, 'Deactivated membership')} title={`Deactivate ${m.first}’s membership?`} icon="lock" tone="warning" confirmLabel="Deactivate" body={lastOwner ? <Alert tone="error" title="Transfer ownership first">{m.first} is the only Corporate Owner.</Alert> : `${m.first} loses access to the Harbor workspace.`} consequences={[`${openAssign.length} not-started assignment(s) stay reserved until you revoke them.`, 'Completed results remain in Harbor’s reports.', 'Their VCS account and personal history are untouched.']} reason="optional" reasonHint="Saved to Harbor’s audit log." />
      <ConfirmDialog open={dlg === 'reactivate'} onClose={() => setDlg(null)} onConfirm={() => upd((x) => ({ ...x, status: 'Active' }), `reactivated ${nameOf(m)}’s membership`, 'Reactivated membership')} title={`Reactivate ${m.first}’s membership?`} icon="refresh" tone="success" confirmLabel="Reactivate" body={`${m.first} regains access with the role ${roleOf(m.roleId).name}.`} consequences={['Previous assignments and results are shown again.']} />
      <ConfirmDialog open={dlg === 'remove'} onClose={() => setDlg(null)} onConfirm={() => { if (lastOwner) return; c.setMembers((ms) => ms.filter((x) => x.id !== m.id)); c.setAssignments((as) => as.map((a) => (a.memberId === m.id && (a.status === 'Not started' || a.status === 'Awaiting acceptance') ? { ...a, status: 'Revoked' } : a))); c.setUnits((us) => us.map((u) => (openAssign.some((a) => a.unitId === u.id) ? { ...u, status: 'Available', assignmentId: null } : u))); c.log({ text: `removed ${nameOf(m)} from the organization`, icon: 'x-circle', tone: 'warning', kind: 'other' }, { action: 'Removed member', target: nameOf(m) }); c.toast({ tone: 'success', title: `${m.first} removed from Harbor Logistics Group`, body: 'Their VCS account was not deleted.' }); c.go({ page: 'employees' }); }}
        title={`Remove ${m.first} from the organization?`} icon="x-circle" tone="error" destructive confirmLabel="Remove from organization" body={lastOwner ? <Alert tone="error" title="This is the last Corporate Owner">Transfer ownership to another member before removing {m.first}.</Alert> : `This ends ${m.first}’s Harbor membership.`}
        consequences={[`${openAssign.length} not-started assignment(s) are revoked and their entitlements return to the pool.`, 'Started or completed attempts stay linked to the candidate and their result stays in Harbor’s history.', 'Their global VCS account and personal exam history are NOT deleted.']} reason="required" reasonHint="Saved to Harbor’s audit log." />
      <Modal open={dlg === 'role'} onClose={() => setDlg(null)} title={`Change ${m.first}’s corporate role`} icon="shield" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={role === m.roleId || (lastOwner && role !== 'owner') || (!can('admins') && ['owner', 'admin', 'finance'].includes(role))} onClick={() => upd((x) => ({ ...x, roleId: role }), `changed ${nameOf(m)}’s role to ${roleOf(role).name}`, `Changed role → ${roleOf(role).name}`)}>Save role</Button></>}>
        <div className="space-y-2">{CROLES.map((r) => { const blocked = !can('admins') && ['owner', 'admin', 'finance'].includes(r.id); return <label key={r.id} className={cx('flex gap-3 rounded-control border p-3', role === r.id ? 'border-brand bg-brand-50' : 'border-line', blocked ? 'opacity-50' : 'cursor-pointer')}><input type="radio" name="role" checked={role === r.id} disabled={blocked} onChange={() => setRole(r.id)} className="mt-1 accent-[var(--color-brand)]" /><span><span className="block font-medium">{r.name}</span><span className="block text-[12px] text-ink-3">{r.desc}{blocked ? ' Only a Corporate Owner can grant this.' : ''}</span></span></label>; })}</div>
        {lastOwner && <p className="mt-3 text-[13px] text-error-700">{m.first} is the only Corporate Owner. Make someone else an owner first.</p>}
        <p className="mt-3 text-[12px] text-ink-3">Corporate roles can’t grant Academy or platform administration rights.</p>
      </Modal>
      <Modal open={dlg === 'move'} onClose={() => setDlg(null)} title={`Move ${m.first} to another department`} icon="building" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={dept === m.deptId} onClick={() => upd((x) => ({ ...x, deptId: dept }), `moved ${nameOf(m)} to ${deptName(c.depts, dept)}`, `Moved department → ${deptName(c.depts, dept)}`)}>Move</Button></>}>
        <Select id="mv-d" value={dept} onChange={setDept} options={c.depts.filter((d) => d.status === 'Active').map((d) => ({ value: d.id, label: d.name }))} /><p className="mt-2 text-[12px] text-ink-3">Existing assignments move with the employee. Department reports use the department at the time of each report.</p>
      </Modal>
    </div>
  );
}

/* ======================= 17–19 · Departments ======================= */
export function Departments() {
  const c = useCo(); const { can, inScope } = usePerm(); const [showArchived, setShowArchived] = useState(false);
  if (!can('emp.view') && !can('dept.manage')) return <NoAccess what="Departments" />;
  const rows = c.depts.filter((d) => (showArchived || d.status === 'Active') && inScope(d.id));
  return (
    <div>
      <PageHead title="Departments" description="Group employees for assignments, campaigns and reports." actions={<Can perm="dept.manage" leftIcon="plus" onClick={() => c.go({ page: 'dept-new' })}>Create department</Can>} />
      <Panel pad={false}>
        <div className="flex justify-end border-b border-line px-4 py-2"><Checkbox checked={showArchived} onChange={setShowArchived} label="Show archived" /></div>
        {!rows.length ? <div className="p-6"><EmptyState compact icon="building" title="No departments yet" body="Create departments to organize employees." /></div> : <>
          <div className="hidden md:block"><TableWrap label="Departments"><thead><tr><Th>Department</Th><Th>Code</Th><Th>Manager</Th><Th className="text-end">Employees</Th><Th className="text-end">Assigned exams</Th><Th>Completion rate</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>{rows.map((d) => { const ms = c.members.filter((m) => m.deptId === d.id && m.status !== 'Deactivated'); const s = assignStats(c.assignments.filter((a) => c.members.find((m) => m.id === a.memberId)?.deptId === d.id)); const mgr = c.members.find((m) => m.id === d.managerId); return <tr key={d.id}><Td><button onClick={() => c.go({ page: 'department', id: d.id })} className={cx('font-medium hover:underline cursor-pointer', focusRing)}>{d.name}</button></Td><Td><Id>{d.code}</Id></Td><Td>{mgr ? nameOf(mgr) : <span className="text-ink-3">Not assigned</span>}</Td><Td className="text-end tabular">{ms.length}</Td><Td className="text-end tabular">{s.total}</Td><Td>{s.total ? <span className="flex items-center gap-2"><span className="w-24"><div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand" style={{ width: `${s.completionRate}%` }} /></div></span><span className="tabular text-[13px]">{s.completionRate}%</span></span> : '—'}</Td><Td><Badge tone={d.status === 'Active' ? 'success' : 'neutral'} dot>{d.status}</Badge></Td><Td className="text-end"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'department', id: d.id })}>View</Button></Td></tr>; })}</tbody></TableWrap></div>
          <ul className="divide-y divide-line md:hidden">{rows.map((d) => { const n = c.members.filter((m) => m.deptId === d.id && m.status !== 'Deactivated').length; return <li key={d.id} className="flex items-center justify-between gap-2 p-4"><div><button onClick={() => c.go({ page: 'department', id: d.id })} className={cx('font-medium hover:underline cursor-pointer', focusRing)}>{d.name}</button><p className="text-[12px] text-ink-3">{d.code} · {n} employees</p></div><Badge tone={d.status === 'Active' ? 'success' : 'neutral'} dot>{d.status}</Badge></li>; })}</ul>
        </>}
      </Panel>
    </div>
  );
}
export function DeptForm({ id }: { id?: string }) {
  const c = useCo(); const { can } = usePerm(); const d = c.depts.find((x) => x.id === id);
  const [v, setV] = useState({ name: d?.name ?? '', code: d?.code ?? '', desc: d?.desc ?? '', managerId: d?.managerId ?? '' }); const [err, setErr] = useState<Record<string, string>>({});
  if (!can('dept.manage')) return <NoAccess what="Creating departments" need="Manage departments" />;
  const save = () => { const e: Record<string, string> = {}; if (!v.name.trim()) e.name = 'Enter a department name.'; if (!/^[A-Z]{2,5}$/.test(v.code)) e.code = 'Use 2–5 capital letters.'; else if (c.depts.some((x) => x.code === v.code && x.id !== id)) e.code = 'This code is already used.'; setErr(e); if (Object.keys(e).length) return;
    if (d) c.setDepts((ds) => ds.map((x) => (x.id === id ? { ...x, name: v.name.trim(), code: v.code, desc: v.desc, managerId: v.managerId || null } : x)));
    else c.setDepts((ds) => [...ds, { id: `D-${v.code}`, code: v.code, name: v.name.trim(), desc: v.desc, managerId: v.managerId || null, status: 'Active', created: TODAY }]);
    c.log({ text: `${d ? 'updated' : 'created'} the ${v.name} department`, icon: 'building', tone: 'neutral', kind: 'other' }, { action: d ? 'Edited department' : 'Created department', target: `${v.name} (${v.code})` }); c.toast({ tone: 'success', title: d ? 'Department updated' : 'Department created' }); c.go({ page: 'department', id: d ? id : `D-${v.code}` }); };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead back={{ label: 'Departments', onClick: () => c.go({ page: 'departments' }) }} title={d ? `Edit ${d.name}` : 'Create department'} />
      <Panel><div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        <Field2 label="Department name" htmlFor="d-n" required error={err.name}><TextInput id="d-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} invalid={!!err.name} placeholder="e.g. Customer Service" /></Field2>
        <Field2 label="Department code" htmlFor="d-c" required error={err.code} hint="Used in CSV imports."><TextInput id="d-c" value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })} invalid={!!err.code} placeholder="CSV" maxLength={5} /></Field2>
        <div className="sm:col-span-2"><Field2 label="Department manager" htmlFor="d-m" hint="Gets the Department Manager scope for this department only if their role is Department Manager."><Select id="d-m" value={v.managerId || null} onChange={(x) => setV({ ...v, managerId: x })} placeholder="Not assigned" options={c.members.filter((m) => m.status === 'Active').map((m) => ({ value: m.id, label: `${nameOf(m)} · ${roleOf(m.roleId).name}` }))} /></Field2></div>
        <div className="sm:col-span-2"><Field2 label="Description" htmlFor="d-x"><Textarea id="d-x" rows={2} value={v.desc} onChange={(e) => setV({ ...v, desc: e.target.value })} /></Field2></div>
      </div><div className="mt-6 flex justify-end gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => c.go({ page: 'departments' })}>Cancel</Button><Button onClick={save}>{d ? 'Save changes' : 'Create department'}</Button></div></Panel>
    </div>
  );
}
export function DeptDetails({ id }: { id?: string }) {
  const c = useCo(); const { can, inScope } = usePerm(); const d = c.depts.find((x) => x.id === id);
  const [dlg, setDlg] = useState<string | null>(c.route.dialog ?? null); const [sel, setSel] = useState<string[]>([]); const [target, setTarget] = useState('');
  if (!d) return <EmptyState icon="building" title="Department not found" action={<Button onClick={() => c.go({ page: 'departments' })}>Departments</Button>} />;
  if (!inScope(d.id)) return <NoAccess what={`The ${d.name} department`} />;
  const ms = c.members.filter((m) => m.deptId === d.id); const as = c.assignments.filter((a) => ms.some((m) => m.id === a.memberId)); const s = assignStats(as); const mgr = c.members.find((m) => m.id === d.managerId);
  const products = [...new Set(as.map((a) => a.productId))]; const activeMembers = ms.filter((m) => m.status !== 'Deactivated'); const openA = as.filter((a) => a.status === 'Not started' || a.status === 'In progress');
  const campaigns = c.campaigns.filter((x) => x.deptIds.includes(d.id) && (x.status === 'Active' || x.status === 'Planned'));
  const blockers = [activeMembers.length && `${activeMembers.length} active or invited employee(s)`, openA.length && `${openA.length} open exam assignment(s)`, campaigns.length && `${campaigns.length} active or planned campaign(s)`].filter(Boolean) as string[];
  return (
    <div>
      <PageHead back={{ label: 'Departments', onClick: () => c.go({ page: 'departments' }) }} title={d.name} meta={<Badge tone={d.status === 'Active' ? 'success' : 'neutral'} dot>{d.status}</Badge>} description={`${d.code} · ${d.desc}`}
        actions={can('dept.manage') && d.status === 'Active' ? <><Button variant="outline" leftIcon="edit" onClick={() => c.go({ page: 'dept-new', id: d.id })}>Edit department</Button><Button variant="outline" onClick={() => setDlg('manager')}>Assign manager</Button><Menu trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" aria-expanded={open} onClick={toggle}>More</Button>} items={[{ label: 'Move employees', icon: 'users', onSelect: () => setDlg('move') }, { label: 'Archive department', icon: 'inbox', onSelect: () => setDlg('archive') }]} /></> : undefined} />
      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4"><Kpi label="Employees" value={activeMembers.length} icon="users" /><Kpi label="Assigned exams" value={s.total} icon="clipboard" /><Kpi label="Completion rate" value={`${s.completionRate}%`} icon="check-circle" tone="success" /><Kpi label="Average score" value={s.avgScore != null ? `${s.avgScore}%` : '—'} icon="target" /></div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title={`Employees (${ms.length})`} pad={false}>{ms.length ? <ul className="divide-y divide-line">{ms.map((m) => <li key={m.id} className="flex items-center justify-between gap-2 px-5 py-2.5"><Person m={m} sub={m.title} onClick={() => c.go({ page: 'employee', id: m.id })} /><MemberBadge s={m.status} /></li>)}</ul> : <div className="p-5"><EmptyState compact icon="users" title="No employees in this department" /></div>}</Panel>
        <div className="space-y-4">
          <Panel title="Department information"><DList cols={1} rows={[['Manager', mgr ? `${nameOf(mgr)} · ${roleOf(mgr.roleId).name}` : 'Not assigned'], ['Code', d.code], ['Created', fmtD(d.created)]]} /></Panel>
          <Panel title="Assigned exam packages">{products.length ? <ul className="space-y-2 text-[14px]">{products.map((p) => { const x = assignStats(as.filter((a) => a.productId === p)); return <li key={p}><p className="font-medium">{productOf(p).title}</p><p className="text-[12px] text-ink-3">{x.total} assigned · {x.completed} completed · avg {x.avgScore ?? '—'}%</p></li>; })}</ul> : <p className="text-[13px] text-ink-3">None yet.</p>}</Panel>
          <Panel title="Activity history"><ul className="space-y-2 text-[13px]">{c.acts.filter((a) => ms.some((m) => m.id === a.memberId)).slice(0, 5).map((a) => <li key={a.id}><b>{a.actor}</b> {a.text} <span className="text-ink-3">· {fmtD(a.at)}</span></li>)}</ul></Panel>
        </div>
      </div>
      <Modal open={dlg === 'manager'} onClose={() => setDlg(null)} title={`Assign a manager to ${d.name}`} icon="user" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={!target} onClick={() => { c.setDepts((ds) => ds.map((x) => (x.id === d.id ? { ...x, managerId: target } : x))); c.log({ text: `made ${nameOf(c.members.find((m) => m.id === target)!)} manager of ${d.name}`, icon: 'user', tone: 'neutral', kind: 'other' }, { action: 'Assigned department manager', target: d.name }); setDlg(null); }}>Assign</Button></>}>
        <Select id="mg" value={target || null} onChange={setTarget} options={c.members.filter((m) => m.status === 'Active').map((m) => ({ value: m.id, label: `${nameOf(m)} · ${roleOf(m.roleId).name}` }))} /><p className="mt-2 text-[12px] text-ink-3">The department-limited view applies when the person’s role is Department Manager. Other roles keep their own scope.</p>
      </Modal>
      <Modal open={dlg === 'move'} onClose={() => setDlg(null)} size="lg" title="Move employees" icon="users" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={!sel.length || !target} onClick={() => { c.setMembers((xs) => xs.map((m) => (sel.includes(m.id) ? { ...m, deptId: target } : m))); c.log({ text: `moved ${sel.length} employees from ${d.name} to ${deptName(c.depts, target)}`, icon: 'users', tone: 'neutral', kind: 'other' }, { action: 'Moved employees', target: `${d.name} → ${deptName(c.depts, target)}` }); setSel([]); setDlg(null); }}>Move {sel.length || ''}</Button></>}>
        <div className="flex flex-col items-start gap-2">{activeMembers.map((m) => <Checkbox key={m.id} checked={sel.includes(m.id)} onChange={(v) => setSel(v ? [...sel, m.id] : sel.filter((x) => x !== m.id))} label={`${nameOf(m)} · ${m.title}`} />)}</div>
        <div className="mt-4"><Field2 label="Move to" htmlFor="mv-t"><Select id="mv-t" value={target || null} onChange={setTarget} options={c.depts.filter((x) => x.status === 'Active' && x.id !== d.id).map((x) => ({ value: x.id, label: x.name }))} /></Field2></div>
      </Modal>
      <ConfirmDialog open={dlg === 'archive'} onClose={() => setDlg(null)} onConfirm={() => { if (blockers.length) { setDlg(null); return; } c.setDepts((ds) => ds.map((x) => (x.id === d.id ? { ...x, status: 'Archived' } : x))); setDlg(null); }} title={blockers.length ? `${d.name} can’t be archived yet` : `Archive ${d.name}?`} icon={blockers.length ? 'lock' : 'folder'} tone={blockers.length ? 'warning' : 'info'} confirmLabel={blockers.length ? 'OK' : 'Archive department'}
        body={blockers.length ? 'Archiving would leave active records without a department. Resolve these first:' : 'Archived departments keep their history in reports and can’t receive new employees.'} consequences={blockers.length ? blockers : ['Historic assignments and results stay in reports.', 'Departments are archived, never deleted.']} />
    </div>
  );
}

/* ======================= 20 · Roles & permissions ======================= */
export function Roles() {
  const c = useCo(); const { can } = usePerm(); const [dlg, setDlg] = useState<string | null>(c.route.dialog ?? null); const [email, setEmail] = useState(''); const [r, setR] = useState<RoleId>('admin');
  if (!can('admins') && !can('emp.manage')) return <NoAccess what="Roles & permissions" />;
  const perms = Object.keys(PERM_LABEL) as Perm[]; const admins = c.members.filter((m) => !['employee'].includes(m.roleId) && m.status !== 'Deactivated');
  const owners = admins.filter((m) => m.roleId === 'owner');
  return (
    <div>
      <PageHead title="Roles & permissions" description="Corporate roles apply only inside Harbor Logistics Group. They’re independent of Academy roles and can’t grant VCS platform administration." actions={<Can perm="admins" leftIcon="shield" onClick={() => setDlg('invite-admin')}>Invite administrator</Can>} />
      <Panel title="Permission matrix" pad={false}>
        <TableWrap label="Corporate permission matrix"><thead><tr><Th>Permission</Th>{CROLES.map((x) => <Th key={x.id} className="text-center">{x.name}</Th>)}</tr></thead>
          <tbody>{perms.map((p) => <tr key={p}><Td className="whitespace-nowrap">{PERM_LABEL[p]}</Td>{CROLES.map((x) => { const on = x.perms.includes(p); return <Td key={x.id} className="text-center">{on ? <><Icon name="check" size={15} className="inline text-success-700" /><span className="sr-only">Allowed</span>{x.scoped && <span className="block text-[11px] text-ink-3">own depts</span>}</> : <><Icon name="minus" size={15} className="inline text-ink-3" /><span className="sr-only">Not allowed</span></>}</Td>; })}</tr>)}
            <tr><Td className="whitespace-nowrap">Take assigned exams (Candidate Portal)</Td>{CROLES.map((x) => <Td key={x.id} className="text-center"><Icon name="check" size={15} className="inline text-success-700" /><span className="sr-only">Allowed</span></Td>)}</tr>
            <tr><Td className="whitespace-nowrap">Grant VCS platform admin · edit Academy exam content</Td>{CROLES.map((x) => <Td key={x.id} className="text-center"><Icon name="x" size={15} className="inline text-error-700" /><span className="sr-only">Never allowed</span></Td>)}</tr></tbody></TableWrap>
      </Panel>
      <div className="mt-4"><Panel title={`Administrators and role holders (${admins.length})`} pad={false}><ul className="divide-y divide-line">{admins.map((m) => <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><Person m={m} sub={m.title} onClick={can('emp.view') ? () => c.go({ page: 'employee', id: m.id }) : undefined} /><span className="ms-auto flex flex-wrap items-center justify-end gap-2"><RoleChip id={m.roleId} />{m.roleId === 'owner' && owners.length === 1 && <Badge tone="warning">Last owner — can’t be removed</Badge>}{can('admins') && <Button size="sm" variant="ghost" onClick={() => c.go({ page: 'employee', id: m.id, dialog: 'role' })}>Change role</Button>}</span></li>)}</ul></Panel></div>
      <Modal open={dlg === 'invite-admin'} onClose={() => setDlg(null)} title="Invite an administrator" icon="shield" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={!/^\S+@\S+\.\S+$/.test(email)} onClick={() => { const known = KNOWN_ACCOUNTS.find((a) => a.email === email.toLowerCase()); const [n] = email.split('@'); const [first, last = ''] = n.split('.'); c.setMembers((ms) => [...ms, { id: `CM-${1300 + ms.length}`, userId: known?.userId ?? null, first: first.charAt(0).toUpperCase() + first.slice(1), last: last.charAt(0).toUpperCase() + last.slice(1), email: email.toLowerCase(), empId: '—', deptId: 'D-HR', title: roleOf(r).name, managerId: null, location: '', roleId: r, employment: 'Full-time', status: 'Invited', joined: null, invited: TODAY, lastActive: null }]); c.log({ text: `invited ${email} as ${roleOf(r).name}`, icon: 'shield', tone: 'info', kind: 'invite' }, { action: 'Invited administrator', target: email }); c.toast({ tone: 'success', title: 'Administrator invitation prepared', body: 'Prototype — no email was sent.' }); setEmail(''); setDlg(null); }}>Send invitation</Button></>}>
        {!can('admins') ? <Alert tone="warning" title="Only a Corporate Owner can invite administrators" /> : <div className="space-y-3"><Field2 label="Email" htmlFor="ia-e"><TextInput id="ia-e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field2><Field2 label="Role" htmlFor="ia-r"><Select id="ia-r" value={r} onChange={(x) => setR(x as RoleId)} options={CROLES.filter((x) => x.id !== 'employee').map((x) => ({ value: x.id, label: x.name }))} /></Field2>{KNOWN_ACCOUNTS.find((a) => a.email === email.toLowerCase()) && <Alert tone="info" title="Existing VCS account">The role will be added to their existing account.</Alert>}</div>}
      </Modal>
    </div>
  );
}
void useMemo; void avg; void Avatar;
