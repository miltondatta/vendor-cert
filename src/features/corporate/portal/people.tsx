/* VCS · M14 · Departments, still sample data. Members, invitations and roles are real and live in
   features/organization-members. */
import { useMemo, useState } from 'react';
import { Avatar, Badge, Button, Checkbox, EmptyState, Menu, Modal, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog } from '@/features/admin/core/kit';
import { TODAY, fmtD, nameOf, productOf, roleOf, type Dept } from '@/data/domain/corporate';
import { assignStats, avg } from '@/features/corporate/portal/calc';
import { Can, DList, Field2, Id, Kpi, MemberBadge, NoAccess, Panel, PageHead, Person, TableWrap, Td, Th, useCo, usePerm } from '@/features/corporate/portal/kit';

const deptName = (depts: Dept[], id: string) => depts.find((d) => d.id === id)?.name ?? '—';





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
    <div>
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
        <Panel title={`Employees (${ms.length})`} pad={false}>{ms.length ? <ul className="divide-y divide-line">{ms.map((m) => <li key={m.id} className="flex items-center justify-between gap-2 px-5 py-2.5"><Person m={m} sub={m.title} onClick={() => c.go({ page: 'employees' })} /><MemberBadge s={m.status} /></li>)}</ul> : <div className="p-5"><EmptyState compact icon="users" title="No employees in this department" /></div>}</Panel>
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

void useMemo; void avg; void Avatar;
