/* VCS · M14 · Exam assignment (dashboard, 5-step wizard, bulk, history, details, permitted reassignment/revocation), campaigns and
   employee exam monitoring. An assignment always consumes a specific available entitlement unit pinned to a published exam version. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Menu, Modal, RadioGroup, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, TabStrip } from '@/features/admin/core/kit';
import { TODAY, addDays, fmtD, nameOf, productOf, roleOf, academyOf, type Assignment, type Campaign, type Member } from '@/data/domain/corporate';
import { assignStats, inventory, pct } from '@/features/corporate/portal/calc';
import { AssignBadge, CampaignBadge, Can, DList, Field2, Id, Kpi, NoAccess, Panel, PageHead, Person, PrivacyNote, Steps, TableWrap, Td, Th, useCo, usePerm } from '@/features/corporate/portal/kit';
import { useScoped } from '@/features/corporate/portal/home';

const short = (pid: string) => productOf(pid).title.split(' – ')[0];
const open = (a: Assignment) => a.status === 'Not started' || a.status === 'In progress' || a.status === 'Awaiting acceptance';

/** Creates assignments by consuming available units of a product. Returns null if there aren't enough units. */
function useAssignFn() {
  const c = useCo();
  return (productId: string, memberIds: string[], s: { deadline: string; start: string; end: string; attempts: number; notify: Assignment['notify']; instructions: string; campaignId?: string }) => {
    const free = c.units.filter((u) => u.productId === productId && u.status === 'Available');
    if (free.length < memberIds.length) return null;
    const base = 5200 + c.assignments.length; const made: Assignment[] = memberIds.map((mid, i) => { const m = c.members.find((x) => x.id === mid)!; const u = free[i]; return { id: `ASG-${base + i}`, unitId: u.id, memberId: mid, productId, version: u.version, assigned: TODAY, by: c.me ? nameOf(c.me) : '—', accessStart: s.start, accessEnd: s.end, deadline: s.deadline, attempts: s.attempts, notify: s.notify, instructions: s.instructions, status: m.status === 'Invited' ? 'Awaiting acceptance' : 'Not started', campaignId: s.campaignId, entId: m.userId ? `ENT-${31500 + base + i}` : undefined }; });
    c.setAssignments((as) => [...made, ...as]);
    c.setUnits((us) => us.map((u) => { const a = made.find((x) => x.unitId === u.id); return a ? { ...u, status: 'Assigned', assignmentId: a.id } : u; }));
    if (s.campaignId) c.setCampaigns((cs) => cs.map((x) => (x.id === s.campaignId ? { ...x, participants: [...new Set([...x.participants, ...memberIds])] } : x)));
    c.log({ text: `assigned ${short(productId)} to ${memberIds.length} employee${memberIds.length === 1 ? '' : 's'}`, icon: 'clipboard', tone: 'brand', kind: 'assign' }, { action: 'Assigned exam', target: `${made.map((a) => a.id).join(', ')}` });
    return made;
  };
}

/* ======================= 27 / 33 · Assignment dashboard & history ======================= */
export function Assignments() {
  const c = useCo(); const { can } = usePerm(); const { assignments } = useScoped(); const [tab, setTab] = useState<'overview' | 'history'>((c.route.tab as 'history') ?? 'overview');
  const [q, setQ] = useState(''); const [st, setSt] = useState(c.route.filter?.status ?? '');
  if (!can('assign') && !can('monitor')) return <NoAccess what="Exam assignments" />;
  const s = assignStats(assignments); const inv = inventory(c.units);
  const rows = assignments.filter((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return (!q || `${nameOf(m)} ${productOf(a.productId).title} ${a.id}`.toLowerCase().includes(q.toLowerCase())) && (!st || a.status === st); });
  return (
    <div>
      <PageHead title="Exam assignments" description="Assign purchased entitlements to employees and follow each assignment." actions={<><Can perm="assign" variant="outline" leftIcon="layers" onClick={() => c.go({ page: 'bulk-assign' })}>Bulk assignment</Can><Can perm="assign" leftIcon="plus" onClick={() => c.go({ page: 'assign', step: 0 })}>Assign exam</Can></>} />
      <TabStrip label="Assignment views" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Dashboard', icon: 'dashboard' }, { value: 'history', label: 'Assignment history', icon: 'list', count: assignments.length }]} />
      <div className="mt-4">
        {tab === 'overview' && <>
          {!assignments.length ? <EmptyState icon="clipboard" title="No exam assignments yet" body="Assign an exam to employees once you have available entitlements." action={can('assign') ? <Button onClick={() => c.go({ page: 'assign', step: 0 })}>Assign exam</Button> : undefined} /> : <>
            <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4 xl:grid-cols-7"><Kpi label="Total assignments" value={s.total + assignments.filter((a) => a.status === 'Revoked').length} icon="clipboard" hint="Including revoked" /><Kpi label="Assigned (active)" value={s.total} icon="check" /><Kpi label="Not started" value={s.notStarted + s.awaiting} icon="clock" tone="warning" onClick={() => { setSt('Not started'); setTab('history'); }} /><Kpi label="In progress" value={s.inProgress} icon="refresh" tone="info" onClick={() => { setSt('In progress'); setTab('history'); }} /><Kpi label="Completed" value={s.completed} icon="badge-check" tone="success" onClick={() => { setSt('Completed'); setTab('history'); }} /><Kpi label="Expired" value={s.expired} icon="x-circle" tone="error" /><Kpi label="Available entitlements" value={inv.available} icon="layers" tone="neutral" /></div>
            <Panel className="mt-4" title="Due soon" pad={false}><ul className="divide-y divide-line">{assignments.filter((a) => open(a)).sort((a, b) => (a.deadline > b.deadline ? 1 : -1)).slice(0, 6).map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><Person m={m} sub={short(a.productId)} /><span className="ms-auto text-[13px] text-ink-2">Due {fmtD(a.deadline)}</span><AssignBadge s={a.status} /><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'assignment', id: a.id })}>Open</Button></li>; })}</ul></Panel>
          </>}
        </>}
        {tab === 'history' && <Panel pad={false}>
          <div className="grid gap-2 border-b border-line p-4 [&>*]:min-w-0 sm:grid-cols-3"><div className="sm:col-span-2"><SearchField value={q} onChange={setQ} placeholder="Search employee, exam or assignment ID" /></div><Select id="h-s" value={st} onChange={setSt} placeholder="Status" options={[{ value: '', label: 'Any status' }, ...['Awaiting acceptance', 'Not started', 'In progress', 'Completed', 'Expired', 'Revoked'].map((x) => ({ value: x, label: x }))]} /></div>
          {!rows.length ? <div className="p-6"><EmptyState compact icon="search" title="No assignments match" /></div> : <>
            <div className="hidden md:block"><TableWrap label="Assignment history"><thead><tr><Th>Assignment ID</Th><Th>Employee</Th><Th>Exam</Th><Th>Academy</Th><Th>Assigned</Th><Th>Deadline</Th><Th>Status</Th><Th>Completed</Th><Th><span className="sr-only">Action</span></Th></tr></thead>
              <tbody>{rows.map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return <tr key={a.id}><Td><Id>{a.id}</Id></Td><Td>{nameOf(m)}</Td><Td>{short(a.productId)}</Td><Td>{academyOf(productOf(a.productId).academyId).name}</Td><Td className="whitespace-nowrap">{fmtD(a.assigned)}</Td><Td className="whitespace-nowrap">{fmtD(a.deadline)}</Td><Td><AssignBadge s={a.status} /></Td><Td className="whitespace-nowrap">{a.completed ? fmtD(a.completed) : '—'}</Td><Td className="text-end"><Button size="sm" variant="ghost" onClick={() => c.go({ page: 'assignment', id: a.id })}>View</Button></Td></tr>; })}</tbody></TableWrap></div>
            <ul className="divide-y divide-line md:hidden">{rows.map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return <li key={a.id} className="p-4"><div className="flex items-start justify-between gap-2"><button onClick={() => c.go({ page: 'assignment', id: a.id })} className={cx('text-start font-medium hover:underline cursor-pointer', focusRing)}>{nameOf(m)} · {short(a.productId)}</button><AssignBadge s={a.status} /></div><p className="mt-1 text-[12px] text-ink-3"><Id>{a.id}</Id> · due {fmtD(a.deadline)}</p></li>; })}</ul></>}
        </Panel>}
      </div>
    </div>
  );
}

/* ======================= 28–31 · Assign exam wizard ======================= */
export function AssignWizard() {
  const c = useCo(); const { can, scope } = usePerm(); const assign = useAssignFn(); const step = c.route.step ?? 0; const f0 = c.route.filter ?? {};
  const [pid, setPid] = useState(f0.product ?? ''); const [mode, setMode] = useState<'one' | 'many' | 'dept' | 'depts'>(f0.member ? 'one' : f0.dept ? 'dept' : 'many'); const [sel, setSel] = useState<string[]>(f0.member ? [f0.member] : []); const [depts, setDepts] = useState<string[]>(f0.dept ? [f0.dept] : []); const [q, setQ] = useState('');
  const [s, setS] = useState({ deadline: addDays(TODAY, 45), start: TODAY, end: '', attempts: 2, notify: 'email-app' as Assignment['notify'], instructions: '', campaignId: f0.campaign ?? '' });
  const [err, setErr] = useState(''); const [done, setDone] = useState<Assignment[] | null>(null);
  if (!can('assign')) return <NoAccess what="Assigning exams" need="Assign exams" />;
  const go = (n: number) => { setErr(''); c.go({ page: 'assign', step: n, filter: c.route.filter }); };
  const products = [...new Set(c.units.map((u) => u.productId))];
  const p = pid ? productOf(pid) : null; const inv = pid ? inventory(c.units, pid) : null; const firstUnit = c.units.find((u) => u.productId === pid && u.status === 'Available');
  const pool = c.members.filter((m) => m.status !== 'Deactivated' && (!scope || scope.includes(m.deptId)));
  const chosen = mode === 'dept' || mode === 'depts' ? pool.filter((m) => depts.includes(m.deptId)).map((m) => m.id) : sel;
  const already = chosen.filter((id) => c.assignments.some((a) => a.memberId === id && a.productId === pid && open(a)));
  const target = chosen.filter((id) => !already.includes(id));
  const end = s.end || (p ? addDays(s.start, p.accessDays) : '');
  const next = () => {
    if (step === 0 && !pid) return setErr('Choose a purchased product with available entitlements.');
    if (step === 1 && !target.length) return setErr(already.length ? 'Everyone selected already has this exam open.' : 'Select at least one employee.');
    if (step === 2) { if (s.deadline < s.start) return setErr('The deadline must be on or after the access start date.'); if (end > addDays(s.start, p!.accessDays)) return setErr(`Access can’t be longer than the product’s ${p!.accessDays} days.`); if (s.deadline > end) return setErr('The deadline must fall within the access period.'); if (s.attempts < 1 || s.attempts > p!.attempts) return setErr(`Allowed attempts must be between 1 and ${p!.attempts} (product rule).`); }
    go(step + 1);
  };
  const confirm = () => { const made = assign(pid, target, { ...s, end, campaignId: s.campaignId || undefined }); if (!made) { setErr(`Only ${inv!.available} entitlements are available for ${target.length} employees.`); return; } setDone(made); go(4); c.toast({ tone: 'success', title: `${made.length} assignment${made.length === 1 ? '' : 's'} created`, body: 'Prototype — no notifications were sent.' }); };
  const over = inv ? target.length > inv.available : false;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHead back={{ label: 'Assignments', onClick: () => c.go({ page: 'assignments' }) }} title="Assign exam" description="Each assignment uses one available entitlement and is pinned to the exam version you bought." />
      <Steps steps={['Select product', 'Select employees', 'Settings', 'Review', 'Confirm']} at={step} />
      <Panel>
        {step === 0 && <div className="space-y-3">
          {!products.length && <EmptyState compact icon="layers" title="No purchased products" body="Buy exams before assigning them." action={can('buy') ? <Button onClick={() => c.go({ page: 'market' })}>Marketplace</Button> : undefined} />}
          {products.map((x) => { const i = inventory(c.units, x); const u = c.units.find((y) => y.productId === x); const why = i.available ? '' : i.awaiting ? 'Awaiting payment' : 'No entitlements left'; return (
            <label key={x} className={cx('flex flex-wrap items-center gap-3 rounded-card border p-4', pid === x ? 'border-brand bg-brand-50' : 'border-line', why ? 'opacity-60' : 'cursor-pointer focus-within:ring-2 focus-within:ring-brand/40')}>
              <input type="radio" name="prod" className="sr-only" disabled={!!why} checked={pid === x} onChange={() => setPid(x)} />
              <span className="min-w-0 flex-1"><span className="block font-semibold">{productOf(x).title}</span><span className="block text-[12px] text-ink-3">{academyOf(productOf(x).academyId).name} · exam version {u?.version.id} v{u?.version.v} · assign by {fmtD(c.units.filter((y) => y.productId === x && y.status === 'Available').map((y) => y.expires).sort()[0] ?? u?.expires)}</span></span>
              <span className="text-end"><b className="block text-[18px] tabular">{i.available}</b><span className="text-[12px] text-ink-3">{why || 'available'}</span></span>
            </label>); })}
        </div>}
        {step === 1 && p && <div className="space-y-4">
          <RadioGroup name="mode" inline value={mode} onChange={(v) => { setMode(v as typeof mode); setSel([]); setDepts([]); }} options={[{ value: 'one', label: 'Individual employee' }, { value: 'many', label: 'Multiple employees' }, { value: 'dept', label: 'Entire department' }, { value: 'depts', label: 'Selected departments' }]} />
          {(mode === 'one' || mode === 'many') && <><SearchField value={q} onChange={setQ} placeholder="Search employees" /><ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-control border border-line">{pool.filter((m) => !q || nameOf(m).toLowerCase().includes(q.toLowerCase())).map((m) => { const has = c.assignments.some((a) => a.memberId === m.id && a.productId === pid && open(a)); return <li key={m.id} className="flex items-center gap-3 px-3 py-2">{mode === 'one' ? <input type="radio" name="one" aria-label={nameOf(m)} disabled={has} checked={sel[0] === m.id} onChange={() => setSel([m.id])} className="accent-[var(--color-brand)]" /> : <Checkbox checked={sel.includes(m.id)} disabled={has} onChange={(v) => setSel(v ? [...sel, m.id] : sel.filter((x) => x !== m.id))} label={<span className="sr-only">{nameOf(m)}</span>} />}<Person m={m} sub={`${m.title} · ${c.depts.find((d) => d.id === m.deptId)?.name} · ${roleOf(m.roleId).name}${m.status === 'Invited' ? ' · invitation pending' : ''}`} />{has && <Badge tone="neutral" className="ms-auto">Already assigned</Badge>}</li>; })}</ul></>}
          {(mode === 'dept' || mode === 'depts') && <div className="grid gap-2 sm:grid-cols-2">{c.depts.filter((d) => d.status === 'Active' && (!scope || scope.includes(d.id))).map((d) => { const n = pool.filter((m) => m.deptId === d.id).length; return mode === 'dept' ? <label key={d.id} className={cx('flex cursor-pointer items-center gap-2 rounded-control border p-3', depts[0] === d.id ? 'border-brand bg-brand-50' : 'border-line')}><input type="radio" name="dept" checked={depts[0] === d.id} onChange={() => setDepts([d.id])} className="accent-[var(--color-brand)]" />{d.name} <span className="ms-auto text-[12px] text-ink-3">{n} people</span></label> : <div key={d.id} className="rounded-control border border-line p-3"><Checkbox checked={depts.includes(d.id)} onChange={(v) => setDepts(v ? [...depts, d.id] : depts.filter((x) => x !== d.id))} label={`${d.name} (${n})`} /></div>; })}</div>}
          <p className="text-[13px] text-ink-2" aria-live="polite">{target.length} employee{target.length === 1 ? '' : 's'} selected · {inv!.available} entitlements available{already.length ? ` · ${already.length} skipped (already assigned)` : ''}</p>
          {over && <Alert tone="error" title="Not enough entitlements">You’ve selected {target.length} employees but only {inv!.available} entitlements are available. Remove {target.length - inv!.available} or buy more.</Alert>}
          {chosen.some((id) => c.members.find((m) => m.id === id)?.status === 'Invited') && <p className="text-[12px] text-ink-3">Employees with a pending invitation get the assignment when they accept (status “Awaiting acceptance”). The entitlement is reserved for them.</p>}
        </div>}
        {step === 2 && p && <div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <Field2 label="Access start date" htmlFor="s-s"><TextInput id="s-s" type="date" value={s.start} min={TODAY} onChange={(e) => setS({ ...s, start: e.target.value })} /></Field2>
          <Field2 label="Access end date" htmlFor="s-e" hint={`Up to ${p.accessDays} days (product access period).`}><TextInput id="s-e" type="date" value={end} max={addDays(s.start, p.accessDays)} onChange={(e) => setS({ ...s, end: e.target.value })} /></Field2>
          <Field2 label="Assignment deadline" htmlFor="s-d"><TextInput id="s-d" type="date" value={s.deadline} onChange={(e) => setS({ ...s, deadline: e.target.value })} /></Field2>
          <Field2 label="Allowed attempts" htmlFor="s-a" hint={`The product allows up to ${p.attempts}.`}><Select id="s-a" value={String(s.attempts)} onChange={(v) => setS({ ...s, attempts: Number(v) })} options={Array.from({ length: p.attempts }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} /></Field2>
          <Field2 label="Notification preference" htmlFor="s-n"><Select id="s-n" value={s.notify} onChange={(v) => setS({ ...s, notify: v as Assignment['notify'] })} options={[{ value: 'email-app', label: 'Email and in-app' }, { value: 'app', label: 'In-app only' }, { value: 'none', label: 'Don’t notify (I’ll tell them)' }]} /></Field2>
          <Field2 label="Campaign (optional)" htmlFor="s-c"><Select id="s-c" value={s.campaignId} onChange={(v) => setS({ ...s, campaignId: v })} options={[{ value: '', label: 'No campaign' }, ...c.campaigns.filter((x) => x.status === 'Active' || x.status === 'Planned').map((x) => ({ value: x.id, label: x.name }))]} /></Field2>
          <div className="sm:col-span-2"><Field2 label="Instructions for employees" htmlFor="s-i"><Textarea id="s-i" rows={3} value={s.instructions} onChange={(e) => setS({ ...s, instructions: e.target.value })} placeholder="e.g. Book two quiet hours; the timer can’t be paused." /></Field2></div>
        </div>}
        {step === 3 && p && <div className="space-y-4">
          <DList rows={[['Exam', p.title], ['Academy', academyOf(p.academyId).name], ['Exam version', `${firstUnit?.version.id} v${firstUnit?.version.v}`], ['Employees', String(target.length)], ['Entitlements needed', String(target.length)], ['Available balance', `${inv!.available} → ${inv!.available - target.length} after assigning`], ['Access period', `${fmtD(s.start)} – ${fmtD(end)}`], ['Deadline', fmtD(s.deadline)], ['Attempts', String(s.attempts)], ['Notifications', s.notify === 'email-app' ? 'Email and in-app' : s.notify === 'app' ? 'In-app' : 'None'], ['Campaign', c.campaigns.find((x) => x.id === s.campaignId)?.name ?? 'None']]} />
          <div className="flex flex-wrap gap-1.5">{target.map((id) => { const m = c.members.find((x) => x.id === id)!; return <Badge key={id} tone="neutral">{nameOf(m)}</Badge>; })}</div>
          {over ? <Alert tone="error" title="Not enough entitlements">Go back and select fewer employees.</Alert> : <Alert tone="info" title="What employees see">The exam appears in each employee’s Candidate Portal under My Exams, marked “Assigned by {c.org.name}”. No second entitlement is created.</Alert>}
        </div>}
        {step === 4 && done && <div className="space-y-3"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check-circle" size={20} /></span><h2 className="text-[18px] font-semibold">{done.length} assignment{done.length === 1 ? '' : 's'} created</h2></div><ul className="divide-y divide-line rounded-control border border-line">{done.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2"><span>{nameOf(c.members.find((m) => m.id === a.memberId)!)}</span><span className="flex items-center gap-2"><Id>{a.id}</Id><AssignBadge s={a.status} /></span></li>)}</ul><div className="flex flex-wrap gap-2"><Button onClick={() => c.go({ page: 'assignments', tab: 'history' })}>Assignment history</Button><Button variant="outline" onClick={() => { setDone(null); setSel([]); setPid(''); c.go({ page: 'assign', step: 0 }); }}>Assign another</Button></div></div>}
        {err && <p role="alert" className="mt-4 text-[13px] text-error-700">{err}</p>}
        {step < 4 && <div className="mt-6 flex justify-between gap-2 border-t border-line pt-4"><Button variant="outline" disabled={step === 0} onClick={() => go(step - 1)}>Back</Button>{step < 3 ? <Button rightIcon="arrow-right" disabled={step === 1 && over} onClick={next}>Continue</Button> : <Button disabled={over} onClick={confirm}>Confirm assignment</Button>}</div>}
      </Panel>
    </div>
  );
}

/* ======================= 32 · Bulk assignment ======================= */
export function BulkAssign() {
  const c = useCo(); const { can, scope } = usePerm(); const assign = useAssignFn();
  const [emps, setEmps] = useState<string[]>([]); const [prods, setProds] = useState<string[]>([]); const [preview, setPreview] = useState(false); const [done, setDone] = useState(0);
  if (!can('assign')) return <NoAccess what="Bulk assignment" need="Assign exams" />;
  const pool = c.members.filter((m) => m.status !== 'Deactivated' && (!scope || scope.includes(m.deptId)));
  const products = [...new Set(c.units.filter((u) => u.status === 'Available').map((u) => u.productId))];
  const pairs = prods.flatMap((pid) => emps.map((mid) => ({ pid, mid, dup: c.assignments.some((a) => a.memberId === mid && a.productId === pid && open(a)) })));
  const checks = prods.map((pid) => { const need = pairs.filter((x) => x.pid === pid && !x.dup).length; const av = inventory(c.units, pid).available; return { pid, need, av, ok: need <= av }; });
  const ok = checks.every((x) => x.ok) && pairs.some((x) => !x.dup);
  const confirm = () => { let n = 0; checks.forEach(({ pid }) => { const ids = pairs.filter((x) => x.pid === pid && !x.dup).map((x) => x.mid); const p = productOf(pid); const made = assign(pid, ids, { deadline: addDays(TODAY, 45), start: TODAY, end: addDays(TODAY, p.accessDays), attempts: Math.min(2, p.attempts), notify: 'email-app', instructions: '' }); n += made?.length ?? 0; }); setDone(n); };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead back={{ label: 'Assignments', onClick: () => c.go({ page: 'assignments' }) }} title="Bulk assignment" description="Assign one or more exams to many employees at once. Defaults: 45-day deadline, product access period, up to 2 attempts." />
      {done ? <Panel><div className="flex items-center gap-3"><Icon name="check-circle" size={22} className="text-success-700" /><h2 className="text-[18px] font-semibold">{done} assignments created</h2></div><div className="mt-4 flex gap-2"><Button onClick={() => c.go({ page: 'assignments', tab: 'history' })}>View history</Button><Button variant="outline" onClick={() => { setDone(0); setEmps([]); setProds([]); setPreview(false); }}>New bulk assignment</Button></div></Panel> : <>
        <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-2">
          <Panel title={`1. Employees (${emps.length})`} actions={<Button size="sm" variant="ghost" onClick={() => setEmps(emps.length ? [] : pool.filter((m) => m.status === 'Active').map((m) => m.id))}>{emps.length ? 'Clear' : 'Select all active'}</Button>}><ul className="max-h-80 space-y-1.5 overflow-y-auto">{pool.map((m) => <li key={m.id}><Checkbox checked={emps.includes(m.id)} onChange={(v) => { setEmps(v ? [...emps, m.id] : emps.filter((x) => x !== m.id)); setPreview(false); }} label={`${nameOf(m)} · ${roleOf(m.roleId).name} · ${c.depts.find((d) => d.id === m.deptId)?.code}`} /></li>)}</ul></Panel>
          <Panel title={`2. Exams (${prods.length})`}>{products.length ? <ul className="space-y-2">{products.map((pid) => <li key={pid} className="rounded-control border border-line p-3"><Checkbox checked={prods.includes(pid)} onChange={(v) => { setProds(v ? [...prods, pid] : prods.filter((x) => x !== pid)); setPreview(false); }} label={productOf(pid).title} description={`${inventory(c.units, pid).available} entitlements available`} /></li>)}</ul> : <EmptyState compact icon="layers" title="No available entitlements" />}</Panel>
        </div>
        <div className="mt-4 flex justify-end"><Button disabled={!emps.length || !prods.length} onClick={() => setPreview(true)}>Preview assignments</Button></div>
        {preview && <Panel className="mt-4" title="3. Preview & validate">
          <div className="mb-4 grid gap-2 sm:grid-cols-2">{checks.map((x) => <div key={x.pid} className={cx('rounded-control border p-3', x.ok ? 'border-success/40 bg-success-50' : 'border-error/40 bg-error-50')}><p className="font-medium">{short(x.pid)}</p><p className={cx('text-[13px]', x.ok ? 'text-success-700' : 'text-error-700')}>{x.need} needed · {x.av} available {x.ok ? '✓' : `— ${x.need - x.av} short`}</p></div>)}</div>
          <TableWrap label="Employee to exam mapping"><thead><tr><Th>Employee</Th>{prods.map((p) => <Th key={p}>{short(p)}</Th>)}</tr></thead><tbody>{emps.map((mid) => { const m = c.members.find((x) => x.id === mid)!; return <tr key={mid}><Td>{nameOf(m)}</Td>{prods.map((pid) => { const d = pairs.find((x) => x.pid === pid && x.mid === mid)!.dup; return <Td key={pid}>{d ? <span className="text-[13px] text-ink-3">Already assigned — skipped</span> : <span className="text-[13px] text-success-700"><Icon name="check" size={13} className="me-1 inline" />Will assign</span>}</Td>; })}</tr>; })}</tbody></TableWrap>
          {!checks.every((x) => x.ok) && <div className="mt-3"><Alert tone="error" title="Requested quantity exceeds available entitlements">Remove employees or exams, or buy more entitlements. Nothing is assigned until every exam has enough.</Alert></div>}
          <div className="mt-4 flex justify-end"><Button disabled={!ok} onClick={confirm}>Confirm bulk assignment ({pairs.filter((x) => !x.dup).length})</Button></div>
        </Panel>}
      </>}
    </div>
  );
}

/* ======================= 34 · Assignment details (+ permitted reassignment / revocation) ======================= */
export function AssignmentDetails({ id }: { id?: string }) {
  const c = useCo(); const { can, inScope } = usePerm(); const a = c.assignments.find((x) => x.id === id); const [dlg, setDlg] = useState<string | null>(null); const [to, setTo] = useState(''); const [dl, setDl] = useState(a?.deadline ?? '');
  if (!can('assign') && !can('monitor')) return <NoAccess what="Assignment details" />;
  if (!a) return <EmptyState icon="clipboard" title="Assignment not found" action={<Button onClick={() => c.go({ page: 'assignments' })}>Assignments</Button>} />;
  const m = c.members.find((x) => x.id === a.memberId)!; if (!inScope(m.deptId)) return <NoAccess what="This assignment (outside your departments)" />;
  const p = productOf(a.productId); const u = c.units.find((x) => x.id === a.unitId); const unstarted = a.status === 'Not started' || a.status === 'Awaiting acceptance';
  const revoke = (reassignTo?: string) => {
    c.setAssignments((as) => { let out = as.map((x) => (x.id === a.id ? { ...x, status: 'Revoked' as const } : x)); if (reassignTo) { const nm = c.members.find((x) => x.id === reassignTo)!; out = [{ ...a, id: `ASG-${5300 + as.length}`, memberId: reassignTo, assigned: TODAY, by: c.me ? nameOf(c.me) : '—', status: nm.status === 'Invited' ? 'Awaiting acceptance' : 'Not started', entId: nm.userId ? `ENT-${31700 + as.length}` : undefined }, ...out]; } return out; });
    if (!reassignTo) c.setUnits((us) => us.map((x) => (x.id === a.unitId ? { ...x, status: 'Available', assignmentId: null } : x)));
    c.log({ text: reassignTo ? `reassigned ${a.id} from ${nameOf(m)} to ${nameOf(c.members.find((x) => x.id === reassignTo)!)}` : `revoked ${a.id} (${nameOf(m)})`, icon: 'refresh', tone: 'warning', kind: 'assign' }, { action: reassignTo ? 'Reassigned exam' : 'Revoked assignment', target: a.id });
    setDlg(null); c.toast({ tone: 'success', title: reassignTo ? 'Assignment moved' : 'Assignment revoked', body: reassignTo ? 'The unused entitlement moved to the new employee.' : 'The entitlement is available again.' });
    if (reassignTo) c.go({ page: 'assignments', tab: 'history' });
  };
  const tl = [{ at: a.assigned, t: `Assigned by ${a.by}`, ic: 'clipboard' as const }, ...(a.status === 'Awaiting acceptance' ? [{ at: a.assigned, t: 'Waiting for the employee to accept the organization invitation', ic: 'mail' as const }] : []), ...(a.started ? [{ at: a.started, t: `Attempt ${a.attemptId} started`, ic: 'clock' as const }] : []), ...(a.completed ? [{ at: a.completed, t: `Submitted and evaluated · ${a.score}%`, ic: 'check-circle' as const }] : []), ...(a.status === 'Expired' ? [{ at: a.deadline, t: 'Deadline passed without an attempt — entitlement expired', ic: 'x-circle' as const }] : []), ...(a.status === 'Revoked' ? [{ at: TODAY, t: 'Revoked — entitlement returned to the pool', ic: 'refresh' as const }] : [])];
  return (
    <div>
      <PageHead back={{ label: 'Assignments', onClick: () => c.go({ page: 'assignments', tab: 'history' }) }} title={`Assignment ${a.id}`} meta={<AssignBadge s={a.status} />} description={`${nameOf(m)} · ${p.title}`}
        actions={can('assign') && unstarted ? <><Button variant="outline" onClick={() => setDlg('deadline')}>Change deadline</Button><Button variant="outline" onClick={() => setDlg('reassign')}>Reassign</Button><Button variant="ghost" className="text-error-700" onClick={() => setDlg('revoke')}>Revoke</Button></> : can('assign') && a.status === 'In progress' ? <Button variant="outline" leftIcon="mail" onClick={() => c.toast({ tone: 'info', title: `Reminder prepared for ${m.first}`, body: 'Prototype — nothing was sent.' })}>Send reminder</Button> : undefined} />
      <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="Assignment"><DList rows={[['Assigned employee', nameOf(m)], ['Department', c.depts.find((d) => d.id === m.deptId)?.name ?? '—'], ['Exam', p.title], ['Exam version', `${a.version.id} v${a.version.v}`], ['Related entitlement', u ? <button key="u" className="text-brand-dark hover:underline cursor-pointer" onClick={() => c.go({ page: 'entitlement', id: u.id })}>{u.id}</button> : '—'], ['Candidate entitlement', a.entId ?? 'Created when the employee accepts'], ['Campaign', c.campaigns.find((x) => x.id === a.campaignId)?.name ?? 'None']]} /></Panel>
          <Panel title="Settings"><DList rows={[['Access period', `${fmtD(a.accessStart)} – ${fmtD(a.accessEnd)}`], ['Deadline', fmtD(a.deadline)], ['Allowed attempts', `${a.attempts} (product allows ${p.attempts})`], ['Notifications', a.notify === 'email-app' ? 'Email and in-app' : a.notify === 'app' ? 'In-app' : 'None'], ['Instructions', a.instructions || '—']]} /></Panel>
          <Panel title="Activity timeline"><ol className="space-y-3">{tl.map((x, k) => <li key={k} className="flex gap-3"><Icon name={x.ic} size={16} className="mt-0.5 text-brand-dark" /><div><p className="text-[14px]">{x.t}</p><p className="text-[12px] text-ink-3">{fmtD(x.at)}</p></div></li>)}</ol></Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Attempt status"><DList cols={1} rows={[['Status', a.status], ['Started', a.started ? fmtD(a.started) : '—'], ['Completed', a.completed ? fmtD(a.completed) : '—'], ['Attempt', a.attemptId ?? '—']]} />{a.status === 'In progress' && <p className="mt-3 rounded-control bg-surface-2 p-3 text-[12px] text-ink-2">The employee is taking this exam. Administrators can’t pause, interrupt or control an active exam; Harbor has no administrative policy that allows it.</p>}</Panel>
          <Panel title="Result summary">{a.status === 'Completed' ? <><p className="text-[30px] font-semibold tabular">{a.score}%</p><p className="text-[13px] text-ink-3">{p.passMark ? (a.score! >= p.passMark ? `Above the ${p.passMark}% pass mark` : `Below the ${p.passMark}% pass mark`) : 'No pass mark'}</p><ul className="mt-3 space-y-1.5 text-[13px]">{(a.domains ?? []).map((d, i) => <li key={i} className="flex justify-between gap-2"><span className="truncate">{p.sections[i]?.name}</span><b className="tabular">{d}%</b></li>)}</ul><PrivacyNote className="mt-3" /></> : <p className="text-[13px] text-ink-3">No result yet.</p>}</Panel>
          {!unstarted && a.status !== 'Revoked' && <Alert tone="info" title="Why this can’t be reassigned">{a.status === 'Expired' ? 'The deadline passed and the entitlement expired under the product rules.' : 'An attempt has started, so the entitlement is consumed and stays linked to this employee and attempt.'}</Alert>}
        </div>
      </div>
      <ConfirmDialog open={dlg === 'revoke'} onClose={() => setDlg(null)} onConfirm={() => revoke()} title={`Revoke ${m.first}’s assignment?`} icon="refresh" tone="warning" confirmLabel="Revoke assignment" body="The exam disappears from the employee’s My Exams." consequences={['The entitlement returns to the pool because no attempt was started.', 'The assignment stays in history as Revoked.']} reason="optional" reasonHint="Saved to Harbor’s audit log." />
      <Modal open={dlg === 'reassign'} onClose={() => setDlg(null)} title="Reassign to another employee" icon="users" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={!to} onClick={() => revoke(to)}>Reassign</Button></>}>
        <p className="mb-3 text-[14px] text-ink-2">Allowed because {m.first} hasn’t started. The same unused entitlement and exam version move to the new employee.</p>
        <Select id="ra" value={to || null} onChange={setTo} options={c.members.filter((x) => x.id !== m.id && x.status !== 'Deactivated' && inScope(x.deptId) && !c.assignments.some((y) => y.memberId === x.id && y.productId === a.productId && open(y))).map((x) => ({ value: x.id, label: `${nameOf(x)} · ${x.title} · ${roleOf(x.roleId).name}` }))} />
      </Modal>
      <Modal open={dlg === 'deadline'} onClose={() => setDlg(null)} title="Change deadline" icon="calendar" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={!dl || dl > a.accessEnd || dl < TODAY} onClick={() => { c.setAssignments((as) => as.map((x) => (x.id === a.id ? { ...x, deadline: dl } : x))); setDlg(null); }}>Save</Button></>}>
        <Field2 label="New deadline" htmlFor="dl" hint={`Must be within the access period (until ${fmtD(a.accessEnd)}).`} error={dl > a.accessEnd ? 'After the access period ends.' : undefined}><TextInput id="dl" type="date" value={dl} min={TODAY} max={a.accessEnd} onChange={(e) => setDl(e.target.value)} /></Field2>
      </Modal>
    </div>
  );
}

/* ======================= 35–37 · Campaigns ======================= */
export function Campaigns() {
  const c = useCo(); const { can } = usePerm();
  if (!can('campaign') && !can('monitor')) return <NoAccess what="Exam campaigns" />;
  const cs = c.campaigns; const part = new Set(cs.filter((x) => x.status === 'Active').flatMap((x) => x.participants)).size;
  const camAs = (x: Campaign) => c.assignments.filter((a) => a.campaignId === x.id && a.status !== 'Revoked');
  const overall = assignStats(c.assignments.filter((a) => a.campaignId && a.status !== 'Revoked'));
  return (
    <div>
      <PageHead title="Exam campaigns" description="Organize exam preparation for a group with dates, objectives and reminders. Campaigns group assignments; they aren’t a learning management system." actions={<Can perm="campaign" leftIcon="plus" onClick={() => c.go({ page: 'campaign-new' })}>Create campaign</Can>} />
      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-5"><Kpi label="Active" value={cs.filter((x) => x.status === 'Active').length} icon="flag" tone="success" /><Kpi label="Planned" value={cs.filter((x) => x.status === 'Planned').length} icon="calendar" tone="info" /><Kpi label="Completed" value={cs.filter((x) => x.status === 'Completed').length} icon="badge-check" /><Kpi label="Employees participating" value={part} icon="users" hint="In active campaigns" /><Kpi label="Overall completion" value={`${overall.completionRate}%`} icon="check-circle" hint={`${overall.completed} of ${overall.total} campaign assignments`} /></div>
      <div className="mt-4 grid gap-3 [&>*]:min-w-0 md:grid-cols-2 xl:grid-cols-3">{cs.map((x) => { const s = assignStats(camAs(x)); return (
        <article key={x.id} className="flex flex-col rounded-card border border-line bg-surface p-4 shadow-card"><div className="flex items-start justify-between gap-2"><button onClick={() => c.go({ page: 'campaign', id: x.id })} className={cx('text-start font-semibold hover:underline cursor-pointer', focusRing)}>{x.name}</button><CampaignBadge s={x.status} /></div>
          <p className="mt-1 text-[13px] text-ink-2">{x.desc}</p><p className="mt-2 text-[12px] text-ink-3">{fmtD(x.start)} – {fmtD(x.end)} · {x.deptIds.map((d) => c.depts.find((y) => y.id === d)?.code).join(', ')} · {x.productIds.map(short).join(', ')}</p>
          <div className="mt-auto pt-3"><div className="mb-1 flex justify-between text-[12px]"><span>{x.participants.length} participants</span><span>{s.completed}/{s.total} completed</span></div><div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand" style={{ width: `${s.completionRate}%` }} /></div></div></article>); })}</div>
      {!cs.length && <EmptyState icon="flag" title="No campaigns yet" />}
    </div>
  );
}
export function CampaignForm({ id }: { id?: string }) {
  const c = useCo(); const { can } = usePerm(); const x = c.campaigns.find((y) => y.id === id);
  const [v, setV] = useState({ name: x?.name ?? '', desc: x?.desc ?? '', deptIds: x?.deptIds ?? [] as string[], group: x?.group ?? '', productIds: x?.productIds ?? [] as string[], start: x?.start ?? addDays(TODAY, 14), end: x?.end ?? addDays(TODAY, 90), objectives: x?.objectives ?? '', managerId: x?.managerId ?? (c.me?.id ?? ''), reminders: x?.reminders ?? 'weekly' as Campaign['reminders'] }); const [err, setErr] = useState<Record<string, string>>({});
  if (!can('campaign')) return <NoAccess what="Creating campaigns" need="Manage exam campaigns" />;
  const products = [...new Set(c.units.map((u) => u.productId))];
  const save = () => { const e: Record<string, string> = {}; if (!v.name.trim()) e.name = 'Enter a campaign name.'; if (!v.deptIds.length && !v.group.trim()) e.deptIds = 'Choose at least one department or describe the employee group.'; if (!v.productIds.length) e.productIds = 'Choose at least one related exam.'; if (v.end <= v.start) e.end = 'The end date must be after the start date.'; setErr(e); if (Object.keys(e).length) return;
    const nid = x?.id ?? `CMP-${310 + c.campaigns.length}`; const status = v.start > TODAY ? 'Planned' : 'Active';
    c.setCampaigns((cs) => x ? cs.map((y) => (y.id === x.id ? { ...y, ...v } : y)) : [{ id: nid, ...v, status, created: TODAY, participants: [] }, ...cs]);
    c.log({ text: `${x ? 'updated' : 'created'} campaign “${v.name}”`, icon: 'flag', tone: 'brand', kind: 'other' }, { action: x ? 'Edited campaign' : 'Created campaign', target: v.name }); c.go({ page: 'campaign', id: nid }); };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead back={{ label: 'Campaigns', onClick: () => c.go({ page: 'campaigns' }) }} title={x ? 'Edit campaign' : 'Create campaign'} />
      <Panel><div className="grid gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field2 label="Campaign name" htmlFor="c-n" required error={err.name}><TextInput id="c-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} invalid={!!err.name} placeholder="e.g. Trade Compliance Readiness 2027" /></Field2></div>
        <div className="sm:col-span-2"><Field2 label="Description" htmlFor="c-d"><Textarea id="c-d" rows={2} value={v.desc} onChange={(e) => setV({ ...v, desc: e.target.value })} /></Field2></div>
        <Field2 label="Target department(s)" htmlFor="c-t" error={err.deptIds}><div className="space-y-1.5 rounded-control border border-line p-3">{c.depts.filter((d) => d.status === 'Active').map((d) => <Checkbox key={d.id} checked={v.deptIds.includes(d.id)} onChange={(b) => setV({ ...v, deptIds: b ? [...v.deptIds, d.id] : v.deptIds.filter((y) => y !== d.id) })} label={d.name} />)}</div></Field2>
        <Field2 label="Related exams" htmlFor="c-e" error={err.productIds}><div className="space-y-1.5 rounded-control border border-line p-3">{products.map((p) => <Checkbox key={p} checked={v.productIds.includes(p)} onChange={(b) => setV({ ...v, productIds: b ? [...v.productIds, p] : v.productIds.filter((y) => y !== p) })} label={short(p)} description={`${inventory(c.units, p).available} available`} />)}</div></Field2>
        <Field2 label="Target employee group" htmlFor="c-g"><TextInput id="c-g" value={v.group} onChange={(e) => setV({ ...v, group: e.target.value })} placeholder="e.g. Customs specialists" /></Field2>
        <Field2 label="Campaign manager" htmlFor="c-m"><Select id="c-m" value={v.managerId || null} onChange={(m) => setV({ ...v, managerId: m })} options={c.members.filter((m) => m.status === 'Active' && m.roleId !== 'employee').map((m) => ({ value: m.id, label: `${nameOf(m)} · ${roleOf(m.roleId).name}` }))} /></Field2>
        <Field2 label="Start date" htmlFor="c-s"><TextInput id="c-s" type="date" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} /></Field2>
        <Field2 label="End date" htmlFor="c-en" error={err.end}><TextInput id="c-en" type="date" value={v.end} onChange={(e) => setV({ ...v, end: e.target.value })} invalid={!!err.end} /></Field2>
        <div className="sm:col-span-2"><Field2 label="Campaign objectives" htmlFor="c-o"><Textarea id="c-o" rows={2} value={v.objectives} onChange={(e) => setV({ ...v, objectives: e.target.value })} /></Field2></div>
        <Field2 label="Reminder schedule" htmlFor="c-r"><Select id="c-r" value={v.reminders} onChange={(r) => setV({ ...v, reminders: r as Campaign['reminders'] })} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'fortnightly', label: 'Every two weeks' }, { value: 'before-deadline', label: '7 and 1 days before deadlines' }, { value: 'none', label: 'No reminders' }]} /></Field2>
      </div><div className="mt-6 flex justify-end gap-2 border-t border-line pt-4"><Button variant="outline" onClick={() => c.go({ page: 'campaigns' })}>Cancel</Button><Button onClick={save}>{x ? 'Save changes' : 'Create campaign'}</Button></div></Panel>
    </div>
  );
}
export function CampaignDetails({ id }: { id?: string }) {
  const c = useCo(); const { can } = usePerm(); const assign = useAssignFn(); const x = c.campaigns.find((y) => y.id === id); const [dlg, setDlg] = useState<string | null>(null); const [add, setAdd] = useState<string[]>([]);
  if (!x) return <EmptyState icon="flag" title="Campaign not found" action={<Button onClick={() => c.go({ page: 'campaigns' })}>Campaigns</Button>} />;
  const as = c.assignments.filter((a) => a.campaignId === x.id); const s = assignStats(as); const mgr = c.members.find((m) => m.id === x.managerId); const editable = can('campaign') && (x.status === 'Active' || x.status === 'Planned');
  const days = Math.max(1, Math.round((Date.parse(x.end) - Date.parse(x.start)) / 864e5)); const elapsed = Math.min(100, Math.max(0, Math.round(((Date.parse(TODAY) - Date.parse(x.start)) / 864e5 / days) * 100)));
  const candidates = c.members.filter((m) => m.status !== 'Deactivated' && !x.participants.includes(m.id) && (x.deptIds.length === 0 || x.deptIds.includes(m.deptId)));
  const pid = x.productIds[0]; const avail = pid ? inventory(c.units, pid).available : 0;
  const addParticipants = () => { const fit = add.slice(0, avail); if (fit.length && pid) assign(pid, fit, { deadline: x.end, start: TODAY > x.start ? TODAY : x.start, end: addDays(TODAY > x.start ? TODAY : x.start, productOf(pid).accessDays), attempts: Math.min(2, productOf(pid).attempts), notify: 'email-app', instructions: '', campaignId: x.id });
    const rest = add.slice(fit.length); if (rest.length) c.setCampaigns((cs) => cs.map((y) => (y.id === x.id ? { ...y, participants: [...new Set([...y.participants, ...rest])] } : y)));
    c.toast({ tone: rest.length ? 'warning' : 'success', title: `${add.length} participant${add.length === 1 ? '' : 's'} added`, body: rest.length ? `${rest.length} couldn’t get ${short(pid)} — no entitlements left.` : `Each was assigned ${short(pid)}.` }); setAdd([]); setDlg(null); };
  const remove = (mid: string) => { const a = as.find((y) => y.memberId === mid && y.status !== 'Revoked'); if (a && !(a.status === 'Not started' || a.status === 'Awaiting acceptance')) return; if (a) { c.setAssignments((xs) => xs.map((y) => (y.id === a.id ? { ...y, status: 'Revoked' } : y))); c.setUnits((us) => us.map((u) => (u.id === a.unitId ? { ...u, status: 'Available', assignmentId: null } : u))); } c.setCampaigns((cs) => cs.map((y) => (y.id === x.id ? { ...y, participants: y.participants.filter((p) => p !== mid) } : y))); };
  return (
    <div>
      <PageHead back={{ label: 'Campaigns', onClick: () => c.go({ page: 'campaigns' }) }} title={x.name} meta={<CampaignBadge s={x.status} />} description={x.desc}
        actions={editable ? <><Button variant="outline" leftIcon="edit" onClick={() => c.go({ page: 'campaign-new', id: x.id })}>Edit campaign</Button><Button variant="outline" leftIcon="plus" onClick={() => setDlg('add')}>Add participants</Button><Menu trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" aria-expanded={open} onClick={toggle}>More</Button>} items={[{ label: 'Assign additional exams', icon: 'clipboard', onSelect: () => c.go({ page: 'assign', step: 0, filter: { campaign: x.id } }) }, { label: 'View reports', icon: 'file', onSelect: () => c.go({ page: 'report', id: 'campaign' }) }, { label: 'Complete campaign', icon: 'check-circle', onSelect: () => setDlg('complete') }]} /></> : can('campaign') && x.status === 'Completed' ? <Button variant="outline" onClick={() => { c.setCampaigns((cs) => cs.map((y) => (y.id === x.id ? { ...y, status: 'Archived' } : y))); }}>Archive campaign</Button> : undefined} />
      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4"><Kpi label="Participants" value={x.participants.length} icon="users" /><Kpi label="Assigned exams" value={s.total} icon="clipboard" /><Kpi label="Completion" value={`${s.completionRate}%`} icon="check-circle" tone="success" hint={`${s.completed} of ${s.total}`} /><Kpi label="Average score" value={s.avgScore != null ? `${s.avgScore}%` : '—'} icon="target" /></div>
      <div className="mt-4 grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Participants" pad={false}>{x.participants.length ? <ul className="divide-y divide-line">{x.participants.map((mid) => { const m = c.members.find((y) => y.id === mid); if (!m) return null; const a = as.find((y) => y.memberId === mid && y.status !== 'Revoked'); const canRemove = editable && (!a || a.status === 'Not started' || a.status === 'Awaiting acceptance'); return <li key={mid} className="flex flex-wrap items-center gap-3 px-5 py-2.5"><Person m={m} sub={a ? `${short(a.productId)}${a.score != null ? ` · ${a.score}%` : ''}` : 'No exam assigned yet'} />{a ? <AssignBadge s={a.status} /> : <Badge tone="neutral">Not assigned</Badge>}{editable && <span className="ms-auto">{canRemove ? <Button size="sm" variant="ghost" onClick={() => remove(mid)}>Remove</Button> : <span className="text-[11px] text-ink-3">Can’t remove — attempt started</span>}</span>}</li>; })}</ul> : <div className="p-5"><EmptyState compact icon="users" title="No participants yet" body={x.status === 'Planned' ? 'Add participants before the start date.' : undefined} /></div>}</Panel>
        <div className="space-y-4">
          <Panel title="Campaign summary"><DList cols={1} rows={[['Dates', `${fmtD(x.start)} – ${fmtD(x.end)}`], ['Departments', x.deptIds.map((d) => c.depts.find((y) => y.id === d)?.name).join(', ') || '—'], ['Employee group', x.group || '—'], ['Related exams', x.productIds.map(short).join(', ')], ['Manager', mgr ? `${nameOf(mgr)} · ${roleOf(mgr.roleId).name}` : '—'], ['Reminders', { weekly: 'Weekly', fortnightly: 'Every two weeks', 'before-deadline': 'Before deadlines', none: 'None' }[x.reminders]], ['Objectives', x.objectives]]} /></Panel>
          <Panel title="Timeline"><div className="mb-1 flex justify-between text-[12px] text-ink-3"><span>{fmtD(x.start)}</span><span>{fmtD(x.end)}</span></div><div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Campaign time elapsed" aria-valuenow={elapsed} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-info" style={{ width: `${elapsed}%` }} /></div><p className="mt-1 text-[12px] text-ink-3">{x.status === 'Planned' ? `Starts in ${Math.round((Date.parse(x.start) - Date.parse(TODAY)) / 864e5)} days` : x.status === 'Active' ? `${elapsed}% of the campaign period has passed · completion ${s.completionRate}%` : 'Campaign ended'}</p></Panel>
          <Panel title="Activity history"><ul className="space-y-2 text-[13px]">{c.acts.filter((a) => x.participants.includes(a.memberId ?? '')).slice(0, 5).map((a) => <li key={a.id}><b>{a.actor}</b> {a.text}</li>)}<li className="text-ink-3">Campaign created {fmtD(x.created)}</li></ul></Panel>
        </div>
      </div>
      <Modal open={dlg === 'add'} onClose={() => setDlg(null)} title="Add participants" icon="users" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={!add.length} onClick={addParticipants}>Add {add.length || ''}</Button></>}>
        <p className="mb-3 text-[13px] text-ink-2">{pid ? `Each new participant is assigned ${short(pid)} if an entitlement is available (${avail} left).` : ''}</p>
        {candidates.length ? <div className="max-h-72 space-y-1.5 overflow-y-auto">{candidates.map((m) => <Checkbox key={m.id} checked={add.includes(m.id)} onChange={(b) => setAdd(b ? [...add, m.id] : add.filter((y) => y !== m.id))} label={`${nameOf(m)} · ${m.title} · ${roleOf(m.roleId).name}`} />)}</div> : <p className="text-[13px] text-ink-3">Everyone in the target departments is already a participant.</p>}
        {add.length > avail && <p className="mt-2 text-[12px] text-warning-700">{add.length - avail} will be added without an exam until more entitlements are bought.</p>}
      </Modal>
      <ConfirmDialog open={dlg === 'complete'} onClose={() => setDlg(null)} onConfirm={() => { c.setCampaigns((cs) => cs.map((y) => (y.id === x.id ? { ...y, status: 'Completed' } : y))); setDlg(null); }} title="Complete this campaign?" icon="badge-check" tone="info" confirmLabel="Complete campaign" body="The campaign stops sending reminders." consequences={['Open assignments stay valid until their own deadlines.', 'Results stay in campaign reports.']} />
    </div>
  );
}

/* ======================= 38 · Employee exam monitoring ======================= */
export function Monitoring() {
  const c = useCo(); const { can, scope } = usePerm(); const { assignments } = useScoped();
  const [f, setF] = useState({ dept: '', exam: '', academy: '', status: '', completion: '', from: '', to: '' });
  if (!can('monitor')) return <NoAccess what="Employee exam monitoring" need="Monitor exam progress" />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const rows = assignments.filter((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return (!f.dept || m.deptId === f.dept) && (!f.exam || a.productId === f.exam) && (!f.academy || productOf(a.productId).academyId === f.academy) && (!f.status || a.status === f.status) && (!f.completion || (f.completion === 'done' ? a.status === 'Completed' : a.status !== 'Completed')) && (!f.from || a.assigned >= f.from) && (!f.to || a.assigned <= f.to); });
  const s = assignStats(rows);
  return (
    <div>
      <PageHead title="Employee exam monitoring" description={`Progress on assigned exams${scope ? ' in your departments' : ''}. Read-only: administrators can’t interrupt or control an employee’s active exam.`} />
      <div className="mb-4 grid grid-cols-2 gap-3 [&>*]:min-w-0 md:grid-cols-4"><Kpi label="Assignments shown" value={rows.length} icon="clipboard" /><Kpi label="In progress" value={s.inProgress} icon="refresh" tone="info" /><Kpi label="Completed" value={`${s.completed} (${s.completionRate}%)`} icon="check-circle" tone="success" /><Kpi label="Average latest score" value={s.avgScore != null ? `${s.avgScore}%` : '—'} icon="target" /></div>
      <Panel pad={false}>
        <div className="grid gap-2 border-b border-line p-4 [&>*]:min-w-0 sm:grid-cols-3 lg:grid-cols-7">
          {!scope && <Select id="mo-d" value={f.dept} onChange={set('dept')} placeholder="Department" options={[{ value: '', label: 'All departments' }, ...c.depts.filter((d) => d.status === 'Active').map((d) => ({ value: d.id, label: d.name }))]} />}
          <Select id="mo-e" value={f.exam} onChange={set('exam')} placeholder="Exam" options={[{ value: '', label: 'All exams' }, ...[...new Set(assignments.map((a) => a.productId))].map((p) => ({ value: p, label: short(p) }))]} />
          <Select id="mo-v" value={f.academy} onChange={set('academy')} placeholder="Academy" options={[{ value: '', label: 'All Academies' }, ...[...new Set(assignments.map((a) => productOf(a.productId).academyId))].map((v) => ({ value: v, label: academyOf(v).name }))]} />
          <Select id="mo-s" value={f.status} onChange={set('status')} placeholder="Assignment status" options={[{ value: '', label: 'Any assignment status' }, ...['Awaiting acceptance', 'Not started', 'In progress', 'Completed', 'Expired', 'Revoked'].map((x) => ({ value: x, label: x }))]} />
          <Select id="mo-c" value={f.completion} onChange={set('completion')} placeholder="Completion" options={[{ value: '', label: 'Any completion' }, { value: 'done', label: 'Completed' }, { value: 'open', label: 'Not completed' }]} />
          <label className="sr-only" htmlFor="mo-f">Assigned from</label><TextInput id="mo-f" type="date" value={f.from} onChange={(e) => set('from')(e.target.value)} aria-label="Assigned from" />
          <label className="sr-only" htmlFor="mo-t">Assigned to</label><TextInput id="mo-t" type="date" value={f.to} onChange={(e) => set('to')(e.target.value)} aria-label="Assigned until" />
        </div>
        {!rows.length ? <div className="p-6"><EmptyState compact icon="eye" title="No assignments match" /></div> : <>
          <div className="hidden lg:block"><TableWrap label="Exam monitoring"><thead><tr><Th>Employee</Th><Th>Department</Th><Th>Assigned exam</Th><Th>Assigned</Th><Th>Deadline</Th><Th>Started</Th><Th>Completed</Th><Th>Attempt status</Th><Th className="text-end">Latest score</Th><Th>Result</Th></tr></thead>
            <tbody>{rows.map((a) => { const m: Member = c.members.find((x) => x.id === a.memberId)!; const p = productOf(a.productId); return <tr key={a.id}><Td><button onClick={() => c.go({ page: 'employee', id: m.id })} className={cx('font-medium hover:underline cursor-pointer', focusRing)}>{nameOf(m)}</button></Td><Td>{c.depts.find((d) => d.id === m.deptId)?.code}</Td><Td><button onClick={() => c.go({ page: 'assignment', id: a.id })} className={cx('text-start hover:underline cursor-pointer', focusRing)}>{short(a.productId)}</button></Td><Td className="whitespace-nowrap">{fmtD(a.assigned)}</Td><Td className="whitespace-nowrap">{fmtD(a.deadline)}</Td><Td className="whitespace-nowrap">{a.started ? fmtD(a.started) : '—'}</Td><Td className="whitespace-nowrap">{a.completed ? fmtD(a.completed) : '—'}</Td><Td><AssignBadge s={a.status} /></Td><Td className="text-end tabular">{a.score != null ? `${a.score}%` : '—'}</Td><Td>{a.score == null ? <span className="text-ink-3">—</span> : p.passMark ? (a.score >= p.passMark ? <Badge tone="success">Above pass mark</Badge> : <Badge tone="error">Below pass mark</Badge>) : <Badge tone="neutral">No pass mark</Badge>}</Td></tr>; })}</tbody></TableWrap></div>
          <ul className="divide-y divide-line lg:hidden">{rows.map((a) => { const m = c.members.find((x) => x.id === a.memberId)!; return <li key={a.id} className="p-4"><div className="flex items-start justify-between gap-2"><button onClick={() => c.go({ page: 'assignment', id: a.id })} className={cx('text-start font-medium hover:underline cursor-pointer', focusRing)}>{nameOf(m)} · {short(a.productId)}</button><AssignBadge s={a.status} /></div><p className="mt-1 text-[12px] text-ink-3">Due {fmtD(a.deadline)}{a.score != null ? ` · ${a.score}%` : ''}{a.completed ? ` · completed ${fmtD(a.completed)}` : ''}</p></li>; })}</ul></>}
      </Panel>
      <PrivacyNote className="mt-3" />
      <span className="hidden">{pct(0, 1)}</span>
    </div>
  );
}
