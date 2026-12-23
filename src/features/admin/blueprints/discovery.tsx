/* Certification Blueprints — AI Blueprint Discovery (Platform Admin).
   Research requests, research status, discovered sources, extracted parameters, domain analysis, version comparison,
   evidence review and approve/reject controls. Research is simulated from prepared JSON through the research adapter:
   no LLM is called and no API key exists in the browser. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Select, Spinner, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, Panel } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { PROVIDERS, providerById } from '@/data/domain/certifications';
import type { BlueprintDiscoveryJob, BlueprintField, Certification, DiscoveryStep } from '@/types/certifications';
import { fieldRefs, newTemplate, nextId, transition, type ResearchRequest } from '@/services/blueprints';
import { BpTabs, FieldValue, JobBadge, ProtoNote, ProvenanceChips, ProvenanceLegend, StatusBadge, findVersion, useBp, useBpNav } from './kit';

/* ---------------- running research (shared by the new-research form and queued jobs) ---------------- */
function useRunResearch() {
  const { adapter, setJobs, setBlueprints, setCerts, certs } = useBp();
  return async (jobId: string, req: ResearchRequest) => {
    const upsert = (j: BlueprintDiscoveryJob) => setJobs((js) => (js.some((x) => x.id === j.id) ? js.map((x) => (x.id === j.id ? j : x)) : [j, ...js]));
    try {
      const res = await adapter.run(jobId, req, upsert);
      upsert(res.job);
      const v = res.version;
      if (!v || !req.certificationId) return;
      // A certification created just before the run is not in `certs` yet; it then gets a new blueprint.
      const cert = certs.find((c) => c.id === req.certificationId);
      const bpId = cert?.blueprintId ?? `BP-${req.certificationId.replace(/^CERT-/, '')}`;
      const version = { ...v, blueprintId: bpId };
      setBlueprints((bs) => bs.some((b) => b.id === bpId)
        ? bs.map((b) => (b.id === bpId ? { ...b, versions: [version, ...b.versions] } : b))
        : [...bs, { ...newTemplate(bpId, req.certificationId!, `${req.certificationName} examination blueprint`, { actor: req.requestedBy, at: version.createdAt }), versions: [version] }]);
      if (!cert?.blueprintId) setCerts((cs) => cs.map((c) => (c.id === req.certificationId ? { ...c, blueprintId: bpId } : c)));
    } catch (e) {
      setJobs((js) => js.map((x) => (x.id === jobId ? { ...x, status: 'Failed', reviewNote: e instanceof Error ? e.message : String(e) } : x)));
    }
  };
}

/* ================= Discovery home ================= */
export function DiscoveryHome() {
  const { jobs, adapter } = useBp();
  const { goBp } = useBpNav();
  const n = (s: BlueprintDiscoveryJob['status']) => jobs.filter((j) => j.status === s).length;
  return (
    <>
      <AdminHeader title="Certification Blueprint Discovery" meta={<Badge tone="brand"><Icon name="sparkle" size={11} className="me-1 inline" />AI-assisted · simulated</Badge>}
        description="Discover and structure official examination processes from certification providers. The AI proposes; a Platform Admin verifies. Missing information is recorded as Unknown, Not disclosed, Not applicable or Needs verification — never invented."
        actions={<Button leftIcon="plus" onClick={() => goBp('bp-discovery', 'new')}>New research</Button>} />
      <BpTabs value="bp-discovery" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile label="Queued" value={n('Queued')} icon="clock" tone="neutral" hint="Waiting to run" />
        <KpiTile label="Researching" value={n('Researching')} icon="refresh" tone="info" hint="In progress" />
        <KpiTile label="AI research completed" value={n('AI Research Completed')} icon="sparkle" tone="brand" hint="Approve or reject" />
        <KpiTile label="Approved for review" value={n('Approved for review')} icon="badge-check" tone="success" hint="In human verification" />
      </div>
      <Panel className="mt-5" pad={false} title="Research jobs" actions={<span className="text-[12px] text-ink-3">Adapter: {adapter.label}</span>}>
        {jobs.length === 0 ? <EmptyState icon="sparkle" title="No research yet" action={<Button leftIcon="plus" onClick={() => goBp('bp-discovery', 'new')}>New research</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Job', 'Certification', 'Provider', 'Status', 'Sources', 'Conflicts', 'Requested'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{jobs.map((j) => (
                <tr key={j.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3"><button onClick={() => goBp('bp-discovery', 'job', { id: j.id })} className={cx('font-mono text-[12px] font-semibold text-brand-dark hover:underline cursor-pointer', focusRing)}>{j.id}</button></td>
                  <td className="px-4 py-3"><span className="font-medium">{j.certificationName}</span>{j.certificationCode && <span className="ms-1.5 font-mono text-[12px] text-ink-3">{j.certificationCode}</span>}</td>
                  <td className="px-4 py-3">{providerById(j.providerId)?.shortName}</td>
                  <td className="px-4 py-3"><span className="inline-flex items-center gap-1.5">{j.status === 'Researching' && <Spinner size={12} />}<JobBadge s={j.status} /></span></td>
                  <td className="px-4 py-3 tabular">{j.sources.filter((s) => s.retrieval === 'retrieved').length}/{j.sources.length}</td>
                  <td className="px-4 py-3">{j.conflicts.length ? <Badge tone="error">{j.conflicts.length}</Badge> : '—'}</td>
                  <td className="px-4 py-3 text-ink-3">{j.requestedAt.replace('T', ' ')}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel className="mt-5" title="How discovery works">
        <ol className="grid grid-cols-1 gap-3 text-[13px] text-ink-2 md:grid-cols-2 xl:grid-cols-5">
          {[['search', 'Find official documentation', 'Provider exam guides, content outlines and exam pages only.'], ['file', 'Extract with evidence', 'Every value keeps its source, page or section, and the extracted statement.'], ['flag', 'Flag gaps and conflicts', 'Distinct states for missing data; disagreeing sources are flagged, not silently chosen.'], ['copy', 'Compare versions', 'Changes between blueprint versions are listed with evidence.'], ['badge-check', 'Human verification', 'Admins verify field by field before anything is published to Academies.']].map(([ic, t, b]) => (
            <li key={t} className="rounded-control border border-line p-3"><Icon name={ic as 'file'} size={17} className="text-brand-dark" /><p className="mt-1.5 font-semibold text-ink">{t}</p><p className="mt-0.5 text-[12px]">{b}</p></li>
          ))}
        </ol>
      </Panel>
      <ProtoNote />
    </>
  );
}

/* ================= New research ================= */
export function NewResearchPage() {
  const { certs, setCerts, who } = useBp();
  const { goBp, rfilter } = useBpNav();
  const pre = certs.find((c) => c.id === rfilter?.cert);
  const [certId, setCertId] = useState<string>(pre?.id ?? '');
  const [provider, setProvider] = useState(pre?.providerId ?? '');
  const [name, setName] = useState(pre?.name ?? '');
  const [code, setCode] = useState(pre?.code ?? '');
  const [site, setSite] = useState(pre?.officialWebsite ?? '');
  const [instr, setInstr] = useState('Find the current official exam guide or content outline. Extract parameters only where the provider states them, with page or section references. Flag conflicting sources.');
  const [touched, setTouched] = useState(false);
  const run = useRunResearch();
  const pick = (id: string) => {
    setCertId(id);
    const c = certs.find((x) => x.id === id);
    if (c) { setProvider(c.providerId); setName(c.name); setCode(c.code); setSite(c.officialWebsite); }
  };
  const siteOk = /^https:\/\/[^\s]+\.[^\s]+/.test(site);
  const errors = { provider: !provider, name: name.trim().length < 3, site: !siteOk };
  const start = () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    let id = certId;
    if (!id) {
      id = nextId('CERT-NEW');
      const c: Certification = { id, providerId: provider, name: name.trim(), code: code.trim(), codeVerification: 'unverified', category: 'Other', level: '—', description: 'Catalogue record created from a research request. Not verified.', officialWebsite: site.trim(), officialExamGuideUrl: null, createdAt: who().at, updatedAt: who().at, status: 'Active', blueprintId: null, tags: [] };
      setCerts((cs) => [...cs, c]);
    }
    const jobId = nextId('JOB-RUN');
    void run(jobId, { providerId: provider, certificationId: id, certificationName: name.trim(), certificationCode: code.trim(), officialWebsite: site.trim(), instructions: instr.trim(), requestedBy: who().actor });
    goBp('bp-discovery', 'job', { id: jobId });
  };
  return (
    <>
      <AdminHeader title="New blueprint research" back={{ label: 'Blueprint discovery', onClick: () => goBp('bp-discovery') }}
        description="The discovery service looks for official provider documentation and returns a draft with evidence for every value. Nothing is published until an admin verifies it." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Research request">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Existing catalogue certification" htmlFor="rc" optional hint="Leave empty to research a certification that is not in the catalogue yet." className="md:col-span-2">
              <Select id="rc" options={[{ value: '', label: 'New certification…' }, ...certs.map((c) => ({ value: c.id, label: `${c.name}${c.code ? ` (${c.code})` : ''}` }))]} value={certId} onChange={pick} />
            </Field>
            <Field label="Certification provider" htmlFor="rp" required error={touched && errors.provider ? 'Choose a provider.' : undefined}>
              <Select id="rp" options={PROVIDERS.map((p) => ({ value: p.id, label: p.name }))} value={provider} onChange={setProvider} invalid={touched && errors.provider} />
            </Field>
            <Field label="Certification code" htmlFor="rcode" optional hint="As printed by the provider. It is verified during review."><TextInput id="rcode" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <Field label="Certification name" htmlFor="rn" required error={touched && errors.name ? 'Enter the certification name.' : undefined} className="md:col-span-2"><TextInput id="rn" value={name} invalid={touched && errors.name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Official website" htmlFor="rs" required hint="Provider’s own page (https)." error={touched && errors.site ? 'Enter the provider’s https address.' : undefined} className="md:col-span-2"><TextInput id="rs" value={site} invalid={touched && errors.site} onChange={(e) => setSite(e.target.value)} placeholder="https://" /></Field>
            <Field label="Research instructions" htmlFor="ri" optional className="md:col-span-2"><Textarea id="ri" rows={4} value={instr} onChange={(e) => setInstr(e.target.value)} maxLength={800} /></Field>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => goBp('bp-discovery')}>Cancel</Button><Button leftIcon="sparkle" onClick={start}>Start research</Button></div>
        </Panel>
        <div className="space-y-5">
          <Alert tone="info" title="Prototype mode">Research is simulated from prepared JSON. PMP and CCNA replay results prepared from official PMI and Cisco sources. Any other certification returns an empty draft in which every field is “Needs verification” — the prototype does not invent values.</Alert>
          <Panel title="The research service will">
            <ol className="list-decimal space-y-1 ps-5 text-[13px] text-ink-2">
              {['Identify official provider documentation', 'Retrieve exam guides and content outlines', 'Extract examination parameters', 'Identify domains and weights', 'Identify question formats', 'Identify timing and break arrangements', 'Identify navigation restrictions', 'Identify scoring information', 'Identify changes between blueprint versions', 'Produce a structured JSON blueprint draft'].map((s) => <li key={s}>{s}</li>)}
            </ol>
          </Panel>
        </div>
      </div>
      <ProtoNote />
    </>
  );
}

/* ================= Job details ================= */
const STEP_ICON: Record<DiscoveryStep['status'], [string, string]> = { pending: ['clock', 'text-ink-3'], running: ['refresh', 'text-sky-700'], done: ['check-circle', 'text-emerald-700'], warning: ['alert', 'text-amber-700'], skipped: ['minus', 'text-ink-3'] };

export function JobPage() {
  const { jobs, setJobs, blueprints, evidence, applyVersion, who } = useBp();
  const { goBp, rid } = useBpNav();
  const run = useRunResearch();
  const [dlg, setDlg] = useState<null | 'approve' | 'reject'>(null);
  const job = jobs.find((j) => j.id === rid);
  if (!job) return <><AdminHeader title="Research job not found" back={{ label: 'Blueprint discovery', onClick: () => goBp('bp-discovery') }} /><EmptyState icon="sparkle" title="This research job does not exist" /></>;
  const found = findVersion(blueprints, job.resultVersionId ?? undefined);
  const v = found?.v;
  const prev = findVersion(blueprints, job.comparedWithVersionId ?? undefined)?.v;
  const jobEvidence = evidence.filter((e) => job.evidenceIds.includes(e.id));
  const decide = (approve: boolean, note: string) => {
    if (v && v.status === 'AI Research Completed' && !applyVersion(v.id, (x) => transition(x, approve ? 'Needs Review' : 'Rejected', who(), evidence, note || (approve ? `Approved from research job ${job.id}` : undefined)))) return;
    setJobs((js) => js.map((x) => (x.id === job.id ? { ...x, status: approve ? 'Approved for review' : 'Rejected', reviewNote: note || undefined } : x)));
    setDlg(null);
  };
  const startQueued = () => void run(job.id, { providerId: job.providerId, certificationId: job.certificationId, certificationName: job.certificationName, certificationCode: job.certificationCode, officialWebsite: job.officialWebsite, instructions: job.instructions, requestedBy: who().actor });
  const fieldsOf = (group: 'identity' | 'parameters' | 'rules') => (v ? fieldRefs(v).filter((r) => r.group === group) : []);
  return (
    <>
      <AdminHeader title={`${job.certificationName}`} back={{ label: 'Blueprint discovery', onClick: () => goBp('bp-discovery') }}
        meta={<><JobBadge s={job.status} /><IdText>{job.id}</IdText></>}
        description={job.instructions}
        actions={<>
          {job.status === 'Queued' && <Button leftIcon="sparkle" onClick={startQueued}>Start research</Button>}
          {job.status === 'AI Research Completed' && <><Button variant="outline" leftIcon="x-circle" onClick={() => setDlg('reject')}>Reject draft</Button><Button leftIcon="badge-check" onClick={() => setDlg('approve')}>Approve for review</Button></>}
          {v && <Button variant="outline" rightIcon="chevron-right" onClick={() => goBp('bp-catalog', 'version', { id: v.id })}>Open blueprint draft</Button>}
        </>} />
      {job.status === 'Failed' && <div className="mb-4"><Alert tone="error" title="Research failed">{job.reviewNote}</Alert></div>}
      {job.reviewNote && job.status !== 'Failed' && <div className="mb-4"><Alert tone={job.status === 'Rejected' ? 'error' : 'success'} title={job.status === 'Rejected' ? 'Draft rejected' : 'Review note'}>{job.reviewNote}</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="space-y-5">
          <Panel title="Research status" pad={false}>
            <ol className="divide-y divide-line">{job.steps.map((s, i) => (
              <li key={s.key} className="flex gap-3 px-5 py-2.5">
                <span className={cx('mt-0.5 shrink-0', STEP_ICON[s.status][1])}>{s.status === 'running' ? <Spinner size={16} /> : <Icon name={STEP_ICON[s.status][0] as 'clock'} size={16} />}</span>
                <span className="min-w-0"><span className="block text-[13px] font-medium">{i + 1}. {s.label}</span>{s.summary && <span className="block text-[12px] text-ink-3">{s.summary}</span>}</span>
              </li>
            ))}</ol>
          </Panel>
          <Panel title="Request">
            <DL cols={1} rows={[['Provider', providerById(job.providerId)?.name ?? '—'], ['Certification code', job.certificationCode || '—'], ['Official website', <a key="s" href={job.officialWebsite} target="_blank" rel="noreferrer" className="break-all text-brand-dark hover:underline">{job.officialWebsite}</a>], ['Requested', `${job.requestedAt.replace('T', ' ')} · ${job.requestedBy}`], ['Completed', job.completedAt?.replace('T', ' ') ?? '—']]} />
          </Panel>
        </div>
        <div className="space-y-5">
          <Panel title="Discovered sources" pad={false}>
            {job.sources.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">{job.status === 'Queued' ? 'Research has not run yet.' : 'No official source was retrieved.'}</p> : (
              <ul className="divide-y divide-line">{job.sources.map((s) => (
                <li key={s.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
                  <Icon name={s.retrieval === 'retrieved' ? 'file' : 'alert'} size={16} className={s.retrieval === 'retrieved' ? 'mt-0.5 text-sky-700' : 'mt-0.5 text-amber-700'} />
                  <span className="min-w-0 flex-1"><a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-dark hover:underline">{s.title}<Icon name="external" size={12} /></a>
                    <span className="block text-[12px] text-ink-3">{s.organization} · {s.sourceType}{s.note ? ` · ${s.note}` : ''}</span></span>
                  <span className="flex gap-1.5">{s.official && <Badge tone="info">Official</Badge>}<Badge tone={s.retrieval === 'retrieved' ? 'success' : 'warning'}>{s.retrieval === 'retrieved' ? 'Retrieved' : s.retrieval === 'blocked' ? 'Blocked' : 'Not readable'}</Badge></span>
                </li>
              ))}</ul>
            )}
          </Panel>
          {job.conflicts.length > 0 && (
            <Panel title={<span className="flex items-center gap-2 text-red-800"><Icon name="flag" size={16} />Source conflicts</span>}>
              <ul className="space-y-2 text-[13px]">{job.conflicts.map((c) => <li key={c.id} className="rounded-control border border-red-200 bg-red-50 px-3 py-2"><b className="font-medium">{c.field}</b> — {c.summary}<span className="mt-1 block text-[11px] text-ink-3">Evidence: {c.evidenceIds.join(', ')}</span></li>)}</ul>
              <p className="mt-2 text-[12px] text-ink-3">Conflicts are never resolved by the AI. An admin chooses a value, with a reason, in the blueprint review.</p>
            </Panel>
          )}
        </div>
      </div>
      {v && <>
        <div className="mt-5"><ProvenanceLegend /></div>
        <Panel className="mt-5" pad={false} title={<span className="flex flex-wrap items-center gap-2">Extracted examination parameters <StatusBadge s={v.status} /></span>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <tbody className="divide-y divide-line">{[...fieldsOf('identity'), ...fieldsOf('parameters'), ...fieldsOf('rules')].map((r) => (
                <tr key={r.path}><td className="w-56 px-5 py-2.5 align-top text-ink-2">{r.label}</td><td className="px-3 py-2.5 align-top"><FieldValue field={r.field} unit={r.path === 'parameters.durationMinutes' ? ' min' : ''} />{r.field.note && <p className="mt-0.5 text-[12px] text-ink-3">{r.field.note}</p>}</td><td className="px-5 py-2.5 align-top"><ProvenanceChips field={r.field} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
        <Panel className="mt-5" title="Domain analysis">
          {v.domains.length === 0 ? <p className="text-[13px] text-ink-3">No domains extracted — no official outline was retrieved.</p> : (
            <ul className="space-y-2.5">{v.domains.map((d) => (
              <li key={d.id} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3">
                <span className="font-mono text-[12px] font-semibold text-brand-dark">{d.code}</span>
                <span className="min-w-0"><span className="flex items-baseline justify-between gap-2 text-[13px]"><span className="truncate font-medium">{d.name}</span><span className="text-[12px] text-ink-3">{d.topics.length} topics</span></span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-brand-dark" style={{ width: `${Number(d.weight.value ?? 0)}%` }} /></span></span>
                <span className="flex items-center gap-1.5"><FieldValue field={d.weight as BlueprintField<unknown>} unit="%" /><ProvenanceChips field={d.weight as BlueprintField<unknown>} compact /></span>
              </li>
            ))}</ul>
          )}
        </Panel>
      </>}
      {job.versionChanges.length > 0 && (
        <Panel className="mt-5" pad={false} title={`Version comparison${prev ? ` · ${prev.label} → ${v?.label ?? 'draft'}` : ''}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Area', 'Change', 'Previous', 'Current', 'Evidence'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{job.versionChanges.map((c) => (
                <tr key={c.id}><td className="px-4 py-2.5 capitalize text-ink-3">{c.area}</td><td className="px-4 py-2.5 font-medium">{c.field}</td><td className="px-4 py-2.5 text-ink-2">{c.previous}</td><td className="px-4 py-2.5">{c.current}</td><td className="px-4 py-2.5 font-mono text-[11px] text-ink-3">{c.evidenceIds.join(', ')}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      )}
      {jobEvidence.length > 0 && (
        <Panel className="mt-5" pad={false} title={`Evidence review · ${jobEvidence.length} statements`} actions={v && <Button size="sm" variant="outline" onClick={() => goBp('bp-catalog', 'version', { id: v.id, tab: 'evidence' })}>Review in blueprint</Button>}>
          <ul className="divide-y divide-line">{jobEvidence.slice(0, 12).map((e) => (
            <li key={e.id} className="px-5 py-2.5 text-[13px]"><span className="flex flex-wrap items-center gap-2"><IdText>{e.id}</IdText><b className="font-medium">{e.reference}</b><span className="text-ink-3">{e.title}</span></span><span className="mt-0.5 block italic text-ink-2">{e.statement}</span></li>
          ))}</ul>
          {jobEvidence.length > 12 && <p className="border-t border-line px-5 py-2.5 text-[12px] text-ink-3">{jobEvidence.length - 12} more in the blueprint’s Evidence review tab.</p>}
        </Panel>
      )}
      <ProtoNote />
      <ConfirmDialog open={dlg === 'approve'} onClose={() => setDlg(null)} onConfirm={(r) => decide(true, r)} title="Approve research draft for review" icon="badge-check" tone="success" confirmLabel="Approve for review" reason="optional"
        body="The draft moves to Needs Review. Approval accepts the research for checking — it does not verify any value." consequences={['Each field still needs human verification against its source.', 'Conflicts must be resolved by an admin.', 'Nothing is selectable by Academies until the blueprint is verified and published.']} />
      <ConfirmDialog open={dlg === 'reject'} onClose={() => setDlg(null)} onConfirm={(r) => decide(false, r)} title="Reject research draft" icon="x-circle" tone="error" destructive confirmLabel="Reject draft" reason="required"
        body="The draft is rejected and kept for audit. You can run new research later." consequences={['The blueprint draft is marked Rejected.']} />
    </>
  );
}
