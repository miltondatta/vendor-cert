/* Certification Management — Research Workspace (Platform Admin).
   Select a certification → simulated research → review and correct the result → create a template draft.
   Research is replayed from prepared JSON through the research adapter: no model, network or server is used. A result
   stays on its research job until an admin turns it into a draft; it can never publish anything by itself. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Select, Spinner, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, IdText, Panel } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import type { BlueprintDiscoveryJob, CertificationBlueprint, DiscoveryStep, DiscoveryStepKey } from '@/types/certifications';
import { fieldRefs, nextId, reviewable, type ResearchRequest } from '@/services/blueprints';
import { fieldVerificationOf, isOfficialSource } from '@/services/examTemplates';
import { VersionTabs } from './blueprint';
import { CertificationDialog, ExternalLink } from './catalogue';
import { BpTabs, FIELD_STATUSES, IllustrativeBadge, IllustrativeCtx, IllustrativeNote, JobBadge, ProtoNote, fieldStatusLabel, findVersion, useBp, useBpNav, useIllustrative } from './kit';
import { LifecycleDialogs, ConvertDialog } from './lifecycle';

export const SimulatedNote = () => <Alert tone="info" title="Simulation, not real research">This prototype replays prepared sample results. It doesn’t contact any website or AI service. Check every value against the authority’s own documentation.</Alert>;

/* ---------------- running research ---------------- */
/** Jobs running on this page. A job left "Researching" by a page reload is not in here and can be started again. */
const running = new Set<string>();
function useRunResearch() {
  const { adapter, setJobs } = useBp();
  return async (jobId: string, req: ResearchRequest) => {
    if (running.has(jobId)) return;
    running.add(jobId);
    const upsert = (j: BlueprintDiscoveryJob) => setJobs((js) => (js.some((x) => x.id === j.id) ? js.map((x) => (x.id === j.id ? j : x)) : [j, ...js]));
    try { await adapter.run(jobId, req, upsert); }
    catch (e) { setJobs((js) => js.map((x) => (x.id === jobId ? { ...x, status: 'Failed', reviewNote: e instanceof Error ? e.message : String(e) } : x))); }
    finally { running.delete(jobId); }
  };
}

/* ================= workspace home ================= */
export function DiscoveryHome() {
  const { jobs, authorities } = useBp();
  const { goBp } = useBpNav();
  const n = (...s: BlueprintDiscoveryJob['status'][]) => jobs.filter((j) => s.includes(j.status)).length;
  return (
    <>
      <AdminHeader title="Research Workspace" meta={<Badge tone="brand"><Icon name="sparkle" size={11} className="me-1 inline" />Simulated</Badge>}
        description="Turn examination standards into template drafts. Research proposes values with their sources; a Platform Admin checks them." actions={<Button leftIcon="plus" onClick={() => goBp('bp-discovery', 'new')}>New research</Button>} />
      <BpTabs value="bp-discovery" />
      <SimulatedNote />
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile label="Queued" value={n('Queued')} icon="clock" tone="neutral" />
        <KpiTile label="Researching" value={n('Researching')} icon="refresh" tone="info" />
        <KpiTile label="Ready for review" value={n('AI Research Completed')} icon="sparkle" tone="brand" />
        <KpiTile label="Drafts created" value={n('Approved for review', 'Draft created')} icon="badge-check" tone="success" />
      </div>
      <Panel className="mt-5" pad={false} title="Research">
        {jobs.length === 0 ? <EmptyState icon="sparkle" title="No research yet" action={<Button leftIcon="plus" onClick={() => goBp('bp-discovery', 'new')}>New research</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Certification', 'Authority', 'Status', 'Sources read', 'Conflicts', 'Requested'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{jobs.map((j) => (
                <tr key={j.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3"><button onClick={() => goBp('bp-discovery', 'job', { id: j.id })} className={cx('text-start font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{j.certificationName}</button><div className="font-mono text-[11px] text-ink-3">{j.id}{j.certificationCode ? ` · ${j.certificationCode}` : ''}</div></td>
                  <td className="px-4 py-3">{authorities.find((a) => a.id === j.providerId)?.shortName ?? '—'}</td>
                  <td className="px-4 py-3"><JobBadge s={j.status} /></td>
                  <td className="px-4 py-3 tabular">{j.sources.length ? `${j.sources.filter((s) => s.retrieval === 'retrieved').length} of ${j.sources.length}` : '—'}</td>
                  <td className="px-4 py-3">{j.conflicts.length ? <Badge tone="error">{j.conflicts.length}</Badge> : '—'}</td>
                  <td className="px-4 py-3 text-ink-3">{j.requestedAt.replace('T', ' ')}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <ProtoNote />
    </>
  );
}

/* ================= new research ================= */
export function NewResearchPage() {
  const { certs, authorities, who } = useBp();
  const { goBp, rfilter } = useBpNav();
  const pre = certs.find((c) => c.id === rfilter?.cert);
  const [auth, setAuth] = useState(pre?.providerId ?? '');
  const [certId, setCertId] = useState(pre?.id ?? '');
  const [code, setCode] = useState(pre?.code ?? '');
  const [url, setUrl] = useState(pre?.officialExamGuideUrl ?? '');
  const [instr, setInstr] = useState('');
  const [touched, setTouched] = useState(false);
  const [adding, setAdding] = useState(false);
  const run = useRunResearch();
  const authority = authorities.find((a) => a.id === auth);
  const cert = certs.find((c) => c.id === certId);
  const pick = (id: string, c = certs.find((x) => x.id === id)) => { setCertId(id); setCode(c?.code ?? ''); setUrl(c?.officialExamGuideUrl ?? ''); };
  const err = { auth: !auth && 'Choose an authority.', cert: !certId && 'Choose a certification.', url: url.trim() !== '' && !(authority && isOfficialSource(url.trim(), authority)) && `Use an https page on ${authority?.officialDomains.join(' or ') || 'the authority’s own site'}. Third-party sites are not official sources.` };
  const show = (k: keyof typeof err) => (touched && err[k] ? String(err[k]) : undefined);
  const start = () => {
    setTouched(true);
    if (Object.values(err).some(Boolean) || !cert) return;
    const jobId = nextId('JOB-RUN');
    void run(jobId, { providerId: auth, certificationId: cert.id, certificationName: cert.name, certificationCode: code.trim(), officialWebsite: url.trim() || cert.officialWebsite, instructions: instr.trim(), requestedBy: who().actor });
    goBp('bp-discovery', 'job', { id: jobId });
  };
  return (
    <>
      <AdminHeader title="New research" back={{ label: 'Research workspace', onClick: () => goBp('bp-discovery') }} description="Choose what to research. The result is a proposal you review before it becomes a template draft." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Research target">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Certification authority" htmlFor="rp" required error={show('auth')}><Select id="rp" options={authorities.filter((a) => a.status !== 'Inactive').map((p) => ({ value: p.id, label: p.name }))} value={auth} onChange={(a) => { setAuth(a); pick(''); }} invalid={!!show('auth')} /></Field>
            <Field label="Certification" htmlFor="rc" required error={show('cert')}><Select id="rc" disabled={!auth} options={certs.filter((c) => c.providerId === auth).map((c) => ({ value: c.id, label: c.name }))} value={certId} onChange={(id) => pick(id)} invalid={!!show('cert')} /></Field>
            {auth && <div className="-mt-2 md:col-span-2"><Button size="sm" variant="ghost" leftIcon="plus" onClick={() => setAdding(true)}>Certification not listed</Button></div>}
            <Field label="Examination version or code" htmlFor="rcode" optional><TextInput id="rcode" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <Field label="Official documentation URL" htmlFor="rs" optional error={show('url')}><TextInput id="rs" value={url} invalid={!!show('url')} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
            <Field label="Notes" htmlFor="ri" optional className="md:col-span-2"><Textarea id="ri" rows={2} value={instr} onChange={(e) => setInstr(e.target.value)} maxLength={800} /></Field>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => goBp('bp-discovery')}>Cancel</Button><Button leftIcon="sparkle" onClick={start}>Start AI Examination Research</Button></div>
        </Panel>
        <div className="space-y-5"><SimulatedNote /><Panel title="What you get"><p className="text-[13px] text-ink-2">PMP, CCNA and the fictional sample certifications have prepared results. For any other certification the result is empty: every value is marked “Requires review” and nothing is guessed.</p></Panel></div>
      </div>
      <ProtoNote />
      {adding && <CertificationDialog authorityId={auth} onClose={() => setAdding(false)} onSaved={(c) => { setAuth(c.providerId); pick(c.id, c); }} />}
    </>
  );
}

/* ================= research report ================= */
const STAGES: [string, DiscoveryStepKey[]][] = [
  ['Identifying official examination documentation', ['identify-sources', 'retrieve-guides']], ['Extracting examination parameters', ['extract-parameters']], ['Identifying examination domains', ['domains-weights']],
  ['Extracting published rules', ['question-formats', 'timing-breaks', 'navigation', 'scoring']], ['Checking source references', ['version-changes']], ['Preparing template draft', ['structured-draft']],
];
const stageStatus = (xs: DiscoveryStep[]): DiscoveryStep['status'] => {
  const has = (s: DiscoveryStep['status']) => xs.some((x) => x.status === s);
  if (has('running') || (has('pending') && xs.some((x) => x.status !== 'pending'))) return 'running';
  return has('pending') ? 'pending' : has('warning') ? 'warning' : has('done') ? 'done' : 'skipped';
};
const STEP_ICON: Record<DiscoveryStep['status'], [string, string]> = { pending: ['clock', 'text-ink-3'], running: ['refresh', 'text-sky-700'], done: ['check-circle', 'text-emerald-700'], warning: ['alert', 'text-amber-700'], skipped: ['minus', 'text-ink-3'] };

export function JobPage() {
  const { jobs, blueprints, authorities, who } = useBp();
  const { goBp, rid } = useBpNav();
  const run = useRunResearch();
  const [dlg, setDlg] = useState<null | 'convert' | 'reject'>(null);
  const job = jobs.find((j) => j.id === rid);
  const sample = useIllustrative(job?.certificationId);
  if (!job) return <><AdminHeader title="Research not found" back={{ label: 'Research workspace', onClick: () => goBp('bp-discovery') }} /><EmptyState icon="sparkle" title="This research does not exist" /></>;
  const found = findVersion(blueprints, job.resultVersionId ?? undefined);
  const v = job.findings ?? found?.v;
  const prev = findVersion(blueprints, job.comparedWithVersionId ?? undefined)?.v;
  const reviewing = job.status === 'AI Research Completed' && v?.status === 'AI Research Completed' && !found?.bp.archivedAt;
  const interrupted = job.status === 'Researching' && !running.has(job.id);
  const start = () => void run(job.id, { providerId: job.providerId, certificationId: job.certificationId, certificationName: job.certificationName, certificationCode: job.certificationCode, officialWebsite: job.officialWebsite, instructions: job.instructions, requestedBy: who().actor });
  const refs = v ? fieldRefs(v).filter(reviewable) : [];
  // Research records name a field as "parameters.languages" or "parameters.languages (v1.1)".
  const conflictLabel = (f: string) => { const [path, ...rest] = f.split(' '); return [refs.find((r) => r.path === path)?.label ?? path, ...rest].join(' '); };
  const open = (f: string) => refs.some((r) => r.path === f && fieldVerificationOf(r.field) === 'conflicting_sources');
  // A result that is not in a template yet still needs a holder for the shared "reject" step.
  const holder: CertificationBlueprint | undefined = found?.bp ?? (v && { id: v.blueprintId, certificationId: job.certificationId ?? '', templateCode: '', title: job.certificationName, description: '', createdAt: null, updatedAt: null, createdBy: null, updatedBy: null, publishedVersionId: null, versions: [] });
  return (
    <IllustrativeCtx.Provider value={sample}>
      <AdminHeader title={job.certificationName} back={{ label: 'Research workspace', onClick: () => goBp('bp-discovery') }} meta={<><JobBadge s={job.status} />{sample && <IllustrativeBadge />}<IdText>{job.id}</IdText></>} description={job.instructions}
        actions={<>
          {(job.status === 'Queued' || job.status === 'Failed' || interrupted) && <Button leftIcon="sparkle" onClick={start}>{job.status === 'Queued' ? 'Start AI Examination Research' : 'Run again'}</Button>}
          {reviewing && <><Button variant="outline" leftIcon="x-circle" onClick={() => setDlg('reject')}>Reject result</Button><Button leftIcon="edit" onClick={() => setDlg('convert')}>Create template draft</Button></>}
          {found && !reviewing && <Button variant="outline" rightIcon="chevron-right" onClick={() => goBp('bp-templates', 'version', { id: found.v.id })}>Open template version</Button>}
        </>} />
      {sample ? <IllustrativeNote /> : <div className="mb-4"><SimulatedNote /></div>}
      {interrupted && <div className="mb-4"><Alert tone="warning" title="This run was interrupted">The page was closed or reloaded before it finished. Run it again.</Alert></div>}
      {job.status === 'Failed' && <div className="mb-4"><Alert tone="error" title="Research failed">{job.reviewNote}</Alert></div>}
      {job.reviewNote && job.status !== 'Failed' && <div className="mb-4"><Alert tone={job.status === 'Rejected' ? 'error' : 'info'} title={job.status === 'Rejected' ? 'Result rejected' : 'Review note'}>{job.reviewNote}</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="space-y-5">
          <Panel title="Progress" pad={false}>
            <ol className="divide-y divide-line" aria-live="polite">{STAGES.map(([label, keys], i) => {
              const steps = job.steps.filter((s) => keys.includes(s.key)), st = interrupted && stageStatus(steps) === 'running' ? 'pending' : stageStatus(steps);
              return (
                <li key={label} className="flex gap-3 px-5 py-2.5">
                  <span className={cx('mt-0.5 shrink-0', STEP_ICON[st][1])}>{st === 'running' ? <Spinner size={16} /> : <Icon name={STEP_ICON[st][0] as 'clock'} size={16} />}</span>
                  <span className="min-w-0"><span className="block text-[13px] font-medium">{i + 1}. {label}</span>{[...new Set(steps.map((s) => s.summary).filter(Boolean))].map((t) => <span key={t} className="block text-[12px] text-ink-3">{t}</span>)}</span>
                </li>
              );
            })}</ol>
          </Panel>
          <Panel title="Request"><DL cols={1} rows={[['Certification authority', authorities.find((a) => a.id === job.providerId)?.name ?? '—'], ['Examination version or code', job.certificationCode || '—'], ['Official documentation', <ExternalLink key="s" href={job.officialWebsite} />], ['Requested', `${job.requestedAt.replace('T', ' ')} · ${job.requestedBy}`], ['Completed', job.completedAt?.replace('T', ' ') ?? '—']]} /></Panel>
        </div>
        <div className="space-y-5">
          {v && <Panel title="Result at a glance"><ul className="grid grid-cols-2 gap-3 md:grid-cols-5">{FIELD_STATUSES.map((s) => <li key={s} className="rounded-control border border-line px-3 py-2"><span className="block text-[20px] font-semibold tabular">{refs.filter((r) => fieldVerificationOf(r.field) === s).length}</span><span className="text-[12px] text-ink-3">{sample && s === 'verified' ? 'Reviewed sample values' : fieldStatusLabel(s)}</span></li>)}</ul></Panel>}
          <Panel title="Documents" pad={false}>
            {job.sources.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">{job.status === 'Queued' ? 'Research has not run yet.' : job.status === 'Researching' ? 'None yet.' : 'Official documentation is missing. Add the authority’s own sources under Sources.'}</p> : (
              <ul className="divide-y divide-line">{job.sources.map((s) => (
                <li key={s.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
                  <Icon name={s.retrieval === 'retrieved' ? 'file' : 'alert'} size={16} className={s.retrieval === 'retrieved' ? 'mt-0.5 text-sky-700' : 'mt-0.5 text-amber-700'} />
                  <span className="min-w-0 flex-1 text-[13px]"><ExternalLink href={s.url}>{s.title}</ExternalLink><span className="block text-[12px] text-ink-3">{s.organization} · {s.sourceType}{s.note ? ` · ${s.note}` : ''}</span></span>
                  <span className="flex gap-1.5">{s.official && <Badge tone="info">Official</Badge>}<Badge tone={s.retrieval === 'retrieved' ? 'success' : 'warning'}>{s.retrieval === 'retrieved' ? 'Read' : s.retrieval === 'blocked' ? 'Blocked' : 'Not readable'}</Badge></span>
                </li>
              ))}</ul>
            )}
          </Panel>
          {job.conflicts.length > 0 && (
            <Panel title={<span className="flex items-center gap-2 text-red-800"><Icon name="flag" size={16} />Conflicting sources</span>}>
              <ul className="space-y-2 text-[13px]">{job.conflicts.map((c) => <li key={c.id} className="rounded-control border border-red-200 bg-red-50 px-3 py-2"><b className="font-medium">{conflictLabel(c.field)}</b>: {c.summary}{!open(c.field) && <span className="mt-1 block text-[11px] text-ink-3">Not open in this result: it is resolved, or it concerns an earlier version.</span>}</li>)}</ul>
              <p className="mt-2 text-[12px] text-ink-3">Conflicts are never resolved automatically. Choose a value, with a reason, next to the field.</p>
            </Panel>
          )}
        </div>
      </div>
      {v && <div className="mt-6"><h2 className="mb-2 text-[16px] font-semibold">Findings</h2><VersionTabs key={v.id} v={v} editable={reviewing} initial="parameters" /></div>}
      {job.versionChanges.length > 0 && (
        <Panel className="mt-5" pad={false} title={`Changes since ${prev?.label ?? 'the previous version'}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Area', 'Change', 'Previous', 'Current', 'Sources'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{job.versionChanges.map((c) => (
                <tr key={c.id}><td className="px-4 py-2.5 capitalize text-ink-3">{c.area}</td><td className="px-4 py-2.5 font-medium">{c.field}</td><td className="px-4 py-2.5 text-ink-2">{c.previous}</td><td className="px-4 py-2.5">{c.current}</td><td className="px-4 py-2.5 font-mono text-[11px] text-ink-3">{c.evidenceIds.join(', ')}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      )}
      <ProtoNote />
      {dlg === 'convert' && v && job.certificationId && <ConvertDialog version={v} certificationId={job.certificationId} onClose={() => setDlg(null)} />}
      {dlg === 'reject' && v && holder && <LifecycleDialogs target={{ bp: holder, v, step: 'reject' }} onClose={() => setDlg(null)} />}
    </IllustrativeCtx.Provider>
  );
}
