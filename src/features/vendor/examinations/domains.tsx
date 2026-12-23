/* Blueprint initiative · Milestone 3 · Blueprint domains (wizard step 3, Standard Certification only; shown as “Template domains”) and the
   blueprint coverage panel of the examination preview.
   Questions always come from the Academy's own approved Question Management records. The blueprint only
   supplies domains and official weights. Manual selection uses the existing selection workspace; randomized pools use
   the existing pool settings and randomization rules, one pool per domain. */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Select, cx, focusRing, type Tone } from '@/components/ui';
import { Panel } from '@/features/vendor/organization/kit';
import { liveVersion } from '@/data/domain/vendorQuestions';
import { ecur, type Config, type Exam } from '@/data/domain/vendorExaminations';
import { EditorFrame, fmtMin, useEm, vtext } from '@/features/vendor/examinations/kit';
import { NumIn, useSet } from '@/features/vendor/examinations/wizard';
import {
  TAX_SUBJ, bankSources, domainIssues, domainLabel, domainRows, includedDomains, isBlueprintExam, isEligibleFor, itemDomain, mockTotal, questionDomain,
  resetOverrides, ruleLabel, setMapping, setMethod, setOverride, setQuestionDomain, suggestMappings, type DomainRow,
} from '@/services/examCreation';

const statusOf = (r: DomainRow): { tone: Tone; label: string } =>
  r.attached >= r.required && r.required > 0 ? { tone: 'success', label: 'Complete' }
    : r.shortage > 0 ? { tone: 'error', label: `Short by ${r.shortage}` }
    : r.required === 0 ? { tone: 'neutral', label: 'Not required' }
    : { tone: 'warning', label: `${r.remaining} to go` };

/* ======================= Blueprint domains (wizard sub-step) ======================= */
export function DomainsStep({ e }: { e: Exam }) {
  const { questions, go, toast } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg;
  if (!isBlueprintExam(c)) return <EditorFrame exam={e} sub="domains" title="Template domains"><Alert tone="info" title="Custom Certification">This examination isn’t linked to a certification template. Use the selection workspace or the randomized pool as usual.</Alert></EditorFrame>;
  const rows = domainRows(c, questions, e.orgId);
  const issues = domainIssues(c, questions, e.orgId);
  const total = rows.reduce((a, r) => a + r.required, 0);
  const anyOverride = rows.some((r) => r.overridden);
  const nav = (step: string, domain: string) => go({ page: 'em', view: 'edit', id: e.id, filter: { step, domain } });
  return (
    <EditorFrame exam={e} sub="domains" title="Template domains" description="Map your own approved questions to each template domain, either by selecting them or with a randomized pool from your question banks.">
      <div className="space-y-4">
        <Alert tone="info" title="Your questions, your banks">The template provides domains and official weights only, never questions. Only approved questions of your organization in a format the template accepts can be used, pinned to their approved version.</Alert>
        <Panel title="Domain distribution" pad={false} actions={<div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2"><span>Mock total <b className="tabular">{mockTotal(c)}</b> · your targets <b className={cx('tabular', total !== mockTotal(c) && 'text-warning-700')}>{total}</b></span>{anyOverride && <Button size="sm" variant="ghost" leftIcon="refresh" onClick={() => set((x) => resetOverrides(x))}>Reset to recommended</Button>}</div>}>
          <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-[14px]">
            <thead className="bg-surface-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3"><tr>
              <th className="px-4 py-2 text-start">Domain</th><th className="px-2 py-2 text-end">Official weight</th><th className="px-2 py-2 text-end">{rows.some((r) => r.officialCount !== null) ? 'Official questions' : 'Recommended'}</th><th className="px-2 py-2 text-end">Your target</th>
              <th className="px-2 py-2 text-start">Method</th><th className="px-2 py-2 text-end">Mapped and eligible</th><th className="px-2 py-2 text-end">Attached</th><th className="px-2 py-2 text-end">Remaining</th><th className="px-2 py-2 text-start">Status</th><th className="px-4 py-2 text-end">Questions</th></tr></thead>
            <tbody>{rows.map((r) => { const st = statusOf(r); return (
              <tr key={r.domain.id} className="border-t border-line align-middle">
                <td className="px-4 py-2.5"><span className="font-mono text-[12px] text-ink-3">{r.domain.code}</span> <span className="font-medium">{r.domain.name}</span></td>
                <td className="px-2 py-2.5 text-end tabular text-ink-2">{r.officialWeight !== null ? `${r.officialWeight}%` : '—'}</td>
                <td className="px-2 py-2.5 text-end tabular text-ink-3">{r.officialWeight === null && r.officialCount === null ? '—' : r.planned}</td>
                <td className="px-2 py-2.5 text-end"><div className="flex items-center justify-end gap-1"><NumIn label={`Required questions for ${domainLabel(r.domain)}`} value={r.required} onChange={(n) => set((x) => setOverride(x, r.domain.id, n === r.planned ? null : n))} w="w-20" />{r.overridden && <button type="button" aria-label={`Use the weight-based count for ${domainLabel(r.domain)}`} title="Use the weight-based count" onClick={() => set((x) => setOverride(x, r.domain.id, null))} className={cx('rounded p-1 text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="refresh" size={13} /></button>}</div>{r.overridden && <span className="block text-end text-[10px] text-warning-700">your override</span>}</td>
                <td className="px-2 py-2.5"><div role="radiogroup" aria-label={`Method for ${domainLabel(r.domain)}`} className="inline-flex rounded-control border border-line p-0.5 text-[12px]">{(['manual', 'random'] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={r.method === m} onClick={() => set((x) => setMethod(x, r.domain.id, m))} className={cx('rounded px-2 py-1 cursor-pointer', focusRing, r.method === m ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{m === 'manual' ? 'Manual' : 'Randomized'}</button>)}</div></td>
                <td className={cx('px-2 py-2.5 text-end tabular', r.shortage > 0 && 'text-error')}>{r.method === 'random' ? <>{r.poolCandidates}<span className="block text-[10px] text-ink-3">in pool</span></> : r.available}</td>
                <td className="px-2 py-2.5 text-end tabular">{r.attached}{r.method === 'random' && <span className="block text-[10px] text-ink-3">drawn</span>}</td>
                <td className="px-2 py-2.5 text-end tabular font-medium">{r.remaining}</td>
                <td className="px-2 py-2.5"><Badge tone={st.tone} dot>{st.label}</Badge></td>
                <td className="px-4 py-2.5 text-end">{r.method === 'manual'
                  ? <Button size="sm" variant="outline" leftIcon="list" onClick={() => nav('select', r.domain.id)}>Select questions</Button>
                  : <Button size="sm" variant="outline" leftIcon="sliders" onClick={() => nav('random', r.domain.id)}>Configure pool</Button>}</td>
              </tr>); })}</tbody>
            <tfoot><tr className="border-t border-line bg-surface-2/50 font-semibold"><td className="px-4 py-2">Total</td><td className="px-2 py-2 text-end tabular">{rows.reduce((a, r) => a + (r.officialWeight ?? 0), 0)}%</td><td className="px-2 py-2 text-end tabular">{rows.reduce((a, r) => a + r.planned, 0)}</td><td className="px-2 py-2 text-end tabular">{total}</td><td /><td className="px-2 py-2 text-end tabular">{rows.reduce((a, r) => a + (r.method === 'random' ? r.poolCandidates : r.available), 0)}</td><td className="px-2 py-2 text-end tabular">{rows.reduce((a, r) => a + r.attached, 0)}</td><td className="px-2 py-2 text-end tabular">{rows.reduce((a, r) => a + r.remaining, 0)}</td><td colSpan={2} /></tr></tfoot>
          </table></div>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">{rows.some((r) => r.officialCount !== null) ? '“Official questions” are the counts the authority defines for each domain.' : '“Recommended” splits your mock total by the official weights. The authority doesn’t define a number of questions per domain, so it is a suggestion, not an official requirement.'} “Your target” is what this examination must contain before it can be submitted. The mock total is set in Certification template.</p>
        </Panel>
        {(issues.count.length > 0 || issues.errors.length > 0 || issues.warnings.length > 0) && <div className="space-y-2" aria-live="polite">
          {[...issues.count, ...issues.errors].length > 0 && <Alert tone="error" title="Blocking"><ul className="list-disc ps-4">{[...issues.count, ...issues.errors].slice(0, 12).map((m) => <li key={m}>{m}</li>)}</ul></Alert>}
          {issues.warnings.length > 0 && <Alert tone="warning" title="Check"><ul className="list-disc ps-4">{issues.warnings.slice(0, 12).map((m) => <li key={m}>{m}</li>)}</ul></Alert>}
        </div>}
        <MappingPanel e={e} c={c} />
        <UnmappedPanel e={e} c={c} />
      </div>
    </EditorFrame>
  );
}

/* ---------------- mapping rules ---------------- */
function MappingPanel({ e, c }: { e: Exam; c: Config }) {
  const { questions } = useEm();
  const set = useSet(e);
  const mine = useMemo(() => questions.filter((q) => isEligibleFor(c, q, e.orgId)), [questions, e.orgId, c]);
  const plan = c.certification?.domainPlan;
  const opts = useMemo(() => {
    const m = new Map<string, string>();
    mine.forEach((q) => { const lv = liveVersion(q)!; m.set(lv.meta.subject, `Subject · ${lv.meta.subject}`); [q.category, q.subcategory, q.domain].filter(Boolean).forEach((t) => m.set(`${TAX_SUBJ}${t}`, `Taxonomy · ${ruleLabel(`${TAX_SUBJ}${t}`)}`)); });
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [mine]);
  const count = (rule: string) => mine.filter((q) => (rule.startsWith(TAX_SUBJ) ? [q.industry, q.category, q.subcategory, q.domain].includes(rule.slice(TAX_SUBJ.length)) : liveVersion(q)!.meta.subject === rule)).length;
  const sugg = suggestMappings(c, questions, e.orgId);
  const [pick, setPick] = useState<Record<string, string>>({});
  return (
    <Panel title="Map your questions to template domains">
      <p className="mb-3 text-[13px] text-ink-2">Questions belong to a domain through their existing metadata: a question subject or a taxonomy item (category, subcategory or certification domain). A question that matches no rule — or more than one — must be mapped individually below. Nothing is mapped automatically, and the question records stay unchanged.</p>
      <div className="space-y-3">{includedDomains(c).map((d) => { const rules = plan?.mapping[d.id] ?? []; const sg = sugg.filter((s) => s.domainId === d.id); return (
        <div key={d.id} className="rounded-control border border-line p-3">
          <p className="text-[14px] font-medium"><span className="font-mono text-[12px] text-ink-3">{d.code}</span> {d.name}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">{rules.length ? rules.map((r) => <span key={r} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-[12px] text-brand-dark">{ruleLabel(r)} <span className="text-ink-3">· {count(r)}</span>
            <button type="button" aria-label={`Remove ${ruleLabel(r)} from ${d.name}`} onClick={() => set((x) => setMapping(x, d.id, rules.filter((y) => y !== r)))} className={cx('rounded-full p-0.5 hover:bg-brand-100 cursor-pointer', focusRing)}><Icon name="x" size={11} /></button></span>) : <span className="text-[12px] text-ink-3">No rules yet.</span>}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2"><div className="w-full max-w-sm"><Select id={`map-${d.id}`} value={pick[d.id] ?? null} placeholder="Add a subject or taxonomy item…" options={opts.filter((o) => !rules.includes(o.value)).map((o) => ({ ...o, label: `${o.label} (${count(o.value)})` }))} onChange={(v) => setPick((p) => ({ ...p, [d.id]: v }))} /></div>
            <Button size="sm" variant="outline" leftIcon="plus" disabled={!pick[d.id]} onClick={() => { set((x) => setMapping(x, d.id, [...rules, pick[d.id]])); setPick((p) => ({ ...p, [d.id]: '' })); }}>Add rule</Button></div>
          {sg.length > 0 && <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-3">Suggested by name — check before accepting:{sg.map((s) => <button key={s.rule} type="button" onClick={() => set((x) => setMapping(x, d.id, [...rules, s.rule]))} className={cx('inline-flex items-center gap-1 rounded-full border border-dashed border-brand/50 px-2 py-0.5 text-brand-dark hover:bg-brand-50 cursor-pointer', focusRing)}><Icon name="plus" size={11} />{s.label} · {s.questions}</button>)}</p>}
        </div>); })}</div>
    </Panel>
  );
}

/* ---------------- questions that need an individual mapping ---------------- */
function UnmappedPanel({ e, c }: { e: Exam; c: Config }) {
  const { questions } = useEm();
  const set = useSet(e);
  const [all, setAll] = useState(false);
  const doms = includedDomains(c);
  const explicit = c.certification?.domainPlan?.questionDomains ?? {};
  const rows = questions.filter((q) => isEligibleFor(c, q, e.orgId)).map((q) => ({ q, d: questionDomain(c, q) })).filter((x) => x.d.via === 'none' || x.d.via === 'ambiguous' || x.d.via === 'explicit');
  const pending = rows.filter((x) => x.d.via !== 'explicit');
  const shown = all ? rows : rows.slice(0, 10);
  const opts = [{ value: '', label: 'Not in this examination' }, ...doms.map((d) => ({ value: d.id, label: domainLabel(d) }))];
  return (
    <Panel title={<span className="flex items-center gap-2">Questions without a domain <Badge tone={pending.length ? 'warning' : 'success'}>{pending.length} unmapped</Badge></span>} pad={false}>
      <p className="px-5 pt-3 text-[13px] text-ink-2">Approved questions in your banks that no rule places in exactly one domain. Map the ones you want to use; leave the rest unmapped — they simply can’t be attached.</p>
      {!rows.length ? <div className="p-5"><EmptyState compact icon="check-circle" title="Every approved question is mapped by a rule" /></div> : <>
        <div className="overflow-x-auto"><table className="mt-2 w-full min-w-[760px] text-[13px]"><thead className="bg-surface-2 text-[11px] uppercase tracking-wide text-ink-3"><tr><th className="px-5 py-2 text-start">Question</th><th className="px-2 py-2 text-start">Subject</th><th className="px-2 py-2 text-start">Bank</th><th className="px-5 py-2 text-start">Template domain</th></tr></thead>
          <tbody>{shown.map(({ q, d }) => <tr key={q.id} className="border-t border-line align-middle">
            <td className="px-5 py-2"><span className="font-mono text-[12px] text-ink-3">{q.id}</span><span className="block max-w-[340px] truncate">{vtext(q, liveVersion(q)!.v, 90)}</span></td>
            <td className="px-2 py-2 text-ink-2">{liveVersion(q)!.meta.subject}{d.via === 'ambiguous' && <span className="block text-[11px] text-warning-700">matches {d.candidates.length} domains</span>}</td>
            <td className="px-2 py-2 font-mono text-[12px] text-ink-3">{q.bankId}</td>
            <td className="px-5 py-2"><div className="w-64"><Select id={`qd-${q.id}`} value={explicit[q.id] ?? ''} options={opts} onChange={(v) => set((x) => setQuestionDomain(x, q.id, v || null))} /></div></td>
          </tr>)}</tbody></table></div>
        {rows.length > 10 && <div className="border-t border-line px-5 py-2"><Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Button></div>}
      </>}
    </Panel>
  );
}

/* ======================= Preview: blueprint coverage ======================= */
export function BlueprintCoverage({ e, c }: { e: Exam; c: Config }) {
  const { questions, banks } = useEm();
  if (!isBlueprintExam(c)) return null;
  const s = c.certification!.officialBlueprintSnapshot!;
  const rows = domainRows(c, questions, e.orgId);
  const issues = domainIssues(c, questions, e.orgId);
  const req = rows.reduce((a, r) => a + r.required, 0); const att = rows.reduce((a, r) => a + Math.min(r.attached, r.required), 0);
  const src = bankSources(c, questions).map((id) => banks.find((b) => b.id === id)?.name ?? id);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const itemsOf = (d: string) => c.items.filter((i) => itemDomain(c, i, byId.get(i.qid)).domainId === d);
  return (
    <section aria-label="Template coverage" className="mt-6 rounded-card border border-line p-4">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-brand-dark">Standard Certification · Academy preview</p>
      <h3 className="mt-1 text-[16px] font-semibold">{s.certificationName} <span className="font-mono text-[13px] font-normal text-ink-3">{s.certificationCode}</span></h3>
      <p className="text-[13px] text-ink-2">Issued by {s.provider} · template {s.versionLabel} · {c.rules.duration ? fmtMin(c.rules.duration) : 'untimed'} · {req} questions required</p>
      <div className="mt-3 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand" style={{ width: `${req ? Math.round((att / req) * 100) : 0}%` }} /></div><span className="text-[13px] tabular">{req ? Math.round((att / req) * 100) : 0}% domain coverage</span></div>
      <table className="mt-3 w-full text-[13px]"><thead className="text-[11px] uppercase tracking-wide text-ink-3"><tr className="border-b border-line"><th className="py-1.5 text-start">Section / domain</th><th className="py-1.5 text-end">Weight</th><th className="py-1.5 text-end">Required</th><th className="py-1.5 text-end">Attached</th><th className="py-1.5 text-start ps-3">Source</th><th className="py-1.5 text-end">Missing</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.domain.id} className="border-b border-line last:border-0"><td className="py-1.5">{domainLabel(r.domain)}{r.sectionId && c.sections.length > 1 && <span className="block text-[11px] text-ink-3">{c.sections.find((x) => x.id === r.sectionId)?.name}</span>}</td><td className="py-1.5 text-end tabular">{r.officialWeight === null ? '—' : `${r.officialWeight}%`}</td><td className="py-1.5 text-end tabular">{r.required}</td><td className="py-1.5 text-end tabular">{r.attached}</td>
          <td className="py-1.5 ps-3 text-[12px] text-ink-2">{r.method === 'random' ? `Randomized · ${(r.pool?.banks ?? []).map((b) => banks.find((x) => x.id === b)?.name ?? b).join(', ') || 'no bank'}` : `Selected · ${[...new Set(itemsOf(r.domain.id).map((i) => byId.get(i.qid)?.bankId))].map((b) => banks.find((x) => x.id === b)?.name ?? b).join(', ') || '—'}`}</td>
          <td className={cx('py-1.5 text-end tabular', r.remaining > 0 && 'font-medium text-error')}>{r.remaining}</td></tr>)}</tbody></table>
      <p className="mt-2 text-[12px] text-ink-3">Question banks: {src.length ? src.join(', ') : 'none yet'}. Randomized domains show a sample draw in this preview.</p>
      {(issues.count.length + issues.errors.length) > 0 && <div className="mt-3"><Alert tone="warning" title="Missing requirements"><ul className="list-disc ps-4">{[...issues.count, ...issues.errors].slice(0, 8).map((m) => <li key={m}>{m}</li>)}</ul></Alert></div>}
    </section>
  );
}
