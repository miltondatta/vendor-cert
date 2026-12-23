/* Certification Management — structure of a template version: domains and sections. Editable in drafts only. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Checkbox, EmptyState, Field, Modal, TextInput, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, Panel } from '@/features/admin/core/kit';
import type { BlueprintDomain, BlueprintField, BlueprintVersion, TemplateSection } from '@/types/certifications';
import { addDomain, addOptionalField, fieldRefs, moveDomain, moveSection, removeDomain, removeSection, saveSection, updateDomain } from '@/services/blueprints';
import { FieldValue, ProvenanceChips, useBp } from './kit';
import { FieldRow } from './fields';

function MoveButtons({ what, first, last, onMove }: { what: string; first: boolean; last: boolean; onMove: (by: -1 | 1) => void }) {
  return <>
    <Button size="sm" variant="ghost" leftIcon="arrow-up" disabled={first} aria-label={`Move ${what} up`} onClick={() => onMove(-1)}>Up</Button>
    <Button size="sm" variant="ghost" leftIcon="arrow-down" disabled={last} aria-label={`Move ${what} down`} onClick={() => onMove(1)}>Down</Button>
  </>;
}

/* ---------------- domains ---------------- */
function DomainDialog({ v, d, onClose }: { v: BlueprintVersion; d?: BlueprintDomain; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const [code, setCode] = useState(d?.code ?? '');
  const [name, setName] = useState(d?.name ?? '');
  const ok = code.trim() && name.trim();
  const save = () => { if (applyVersion(v.id, (x) => (d ? updateDomain(x, d.id, { code, name }, who()) : addDomain(x, { code, name }, who())), d ? 'Domain saved' : 'Domain added')) onClose(); };
  return (
    <Modal open onClose={onClose} title={d ? 'Edit domain' : 'Add domain'} icon="layers" description="Use the code and name from the official outline. Weight, description and question allocation start as “Requires verification”."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={save}>{d ? 'Save domain' : 'Add domain'}</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[120px_minmax(0,1fr)]">
        <Field label="Domain code" htmlFor="dd-c" required><TextInput id="dd-c" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label="Domain name" htmlFor="dd-n" required><TextInput id="dd-n" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

const COLORS = ['bg-brand-dark', 'bg-sky-600', 'bg-emerald-600', 'bg-violet-600', 'bg-amber-600', 'bg-slate-600'];
export function DomainsTab({ v, editable }: { v: BlueprintVersion; editable: boolean }) {
  const { applyVersion, who } = useBp();
  const [open, setOpen] = useState<string | null>(v.domains[0]?.id ?? null);
  const [dlg, setDlg] = useState<null | { kind: 'edit' | 'remove'; d?: BlueprintDomain }>(null);
  const refs = fieldRefs(v);
  const known = v.domains.filter((d) => d.weight.state === 'known');
  const total = known.reduce((n, d) => n + Number(d.weight.value ?? 0), 0);
  const add = editable && <Button size="sm" leftIcon="plus" onClick={() => setDlg({ kind: 'edit' })}>Add domain</Button>;
  return (
    <div className="space-y-4">
      {!v.domains.length ? <Panel><EmptyState icon="layers" title="No domains yet" body="Add the domains listed in the authority’s official outline. A version needs at least one domain before it can be approved." action={add || undefined} /></Panel> : (
        <Panel title="Domain weights" actions={<span className="flex items-center gap-2"><Badge tone={known.length === v.domains.length && Math.abs(total - 100) < 0.01 ? 'success' : 'warning'}>Total {total}%{known.length < v.domains.length ? ` · ${v.domains.length - known.length} without a weight` : ''}</Badge>{add}</span>}>
          <div className="flex h-7 w-full overflow-hidden rounded-control border border-line" role="img" aria-label={`Domain weights: ${v.domains.map((d) => `${d.name} ${d.weight.value ?? 'not stated'}`).join(', ')}`}>
            {v.domains.map((d, i) => <span key={d.id} title={d.name} className={cx('flex items-center justify-center overflow-hidden text-[11px] font-semibold text-white', COLORS[i % 6])} style={{ width: `${Number(d.weight.value ?? 0)}%` }}>{d.weight.value ?? ''}%</span>)}
          </div>
          <p className="mt-2 text-[12px] text-ink-3">“Recommended mock questions” is a platform calculation from the weights, not an official figure.</p>
        </Panel>
      )}
      {v.domains.map((d, i) => {
        const has = (k: string) => refs.some((r) => r.path === `domains.${d.id}.${k}`);
        const optional = (k: string, label: string) => !has(k) && <Button size="sm" variant="ghost" leftIcon="plus" onClick={() => applyVersion(v.id, (x) => addOptionalField(x, `domains.${d.id}.${k}`, who()), `${label} added`)}>{label}</Button>;
        return (
          <Panel key={d.id} pad={false}>
            <button onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
              <span className="flex h-9 min-w-12 items-center justify-center rounded-control bg-brand-50 px-2 font-mono text-[12px] font-semibold text-brand-dark">{d.code}</span>
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{d.name}</span><span className="block text-[12px] text-ink-3">{d.topics.length} official topics · recommended mock questions {d.recommendedMockQuestionCount.value ?? '—'}</span></span>
              <FieldValue field={(d.weight.state !== 'known' && d.weightRange?.state === 'known' ? d.weightRange : d.weight) as BlueprintField<unknown>} unit="%" /><ProvenanceChips field={d.weight as BlueprintField<unknown>} compact />
              <Icon name={open === d.id ? 'chevron-up' : 'chevron-down'} size={16} className="text-ink-3" />
            </button>
            {open === d.id && (
              <div className="border-t border-line px-5 pb-4">
                {editable && <div className="flex flex-wrap items-center gap-1 border-b border-line py-2">
                  <Button size="sm" variant="ghost" leftIcon="edit" onClick={() => setDlg({ kind: 'edit', d })}>Edit name and code</Button>
                  <MoveButtons what={d.name} first={i === 0} last={i === v.domains.length - 1} onMove={(by) => applyVersion(v.id, (x) => moveDomain(x, d.id, by, who()))} />
                  {optional('weightRange', 'Weight range')}{optional('questionAllocation', 'Question allocation')}
                  <Button size="sm" variant="ghost" leftIcon="trash" className="ms-auto text-error" onClick={() => setDlg({ kind: 'remove', d })}>Remove</Button>
                </div>}
                <ul className="divide-y divide-line">{refs.filter((r) => r.domainId === d.id).map((r) => <FieldRow key={r.path} v={v} r={{ ...r, label: r.label.split(' · ').pop()! }} editable={editable} compact />)}</ul>
                {d.topics.length > 0 && <>
                  <h3 className="mt-3 text-[13px] font-semibold">Official topics / tasks</h3>
                  <ol className="mt-2 grid grid-cols-1 gap-1.5 md:grid-cols-2">{d.topics.map((t) => <li key={t.id} className="flex gap-2 rounded-control bg-surface-2 px-3 py-2 text-[13px]"><span className="font-mono text-[12px] text-ink-3">{t.code}</span><span>{t.title}</span></li>)}</ol>
                  <p className="mt-2 text-[12px] text-ink-3">Topic list sources: {d.topicsEvidenceIds.join(', ') || 'none'}</p>
                </>}
              </div>
            )}
          </Panel>
        );
      })}
      {dlg?.kind === 'edit' && <DomainDialog v={v} d={dlg.d} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={dlg?.kind === 'remove'} onClose={() => setDlg(null)} onConfirm={() => { if (dlg?.d && applyVersion(v.id, (x) => removeDomain(x, dlg.d!.id, who()), 'Domain removed')) setDlg(null); }} title={`Remove “${dlg?.d?.name ?? ''}”`} icon="trash" tone="error" destructive confirmLabel="Remove domain"
        body="The domain, its weight and its topics are removed from this draft." consequences={['Sections no longer refer to it.', 'Other versions keep the domain.']} />
    </div>
  );
}

/* ---------------- sections ---------------- */
function SectionDialog({ v, s, onClose }: { v: BlueprintVersion; s?: TemplateSection; onClose: () => void }) {
  const { applyVersion, who } = useBp();
  const [name, setName] = useState(s?.name ?? '');
  const [ids, setIds] = useState<string[]>(s?.domainIds ?? []);
  return (
    <Modal open onClose={onClose} title={s ? 'Edit section' : 'Add section'} icon="list" description="Add sections only when the authority divides the examination into sections."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!name.trim()} onClick={() => { if (applyVersion(v.id, (x) => saveSection(x, s?.id ?? null, { name, domainIds: ids }, who()), s ? 'Section saved' : 'Section added')) onClose(); }}>{s ? 'Save section' : 'Add section'}</Button></>}>
      <div className="space-y-3">
        <Field label="Section name" htmlFor="sd-n" required><TextInput id="sd-n" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Associated domains" optional hint="Leave empty when the authority doesn’t tie sections to domains.">
          <div className="space-y-1.5">{v.domains.length === 0 ? <p className="text-[13px] text-ink-3">This version has no domains yet.</p> : v.domains.map((d) => <div key={d.id}><Checkbox checked={ids.includes(d.id)} onChange={(c) => setIds(c ? [...ids, d.id] : ids.filter((x) => x !== d.id))} label={`${d.code} ${d.name}`} /></div>)}</div>
        </Field>
      </div>
    </Modal>
  );
}

export function SectionsTab({ v, editable }: { v: BlueprintVersion; editable: boolean }) {
  const { applyVersion, who } = useBp();
  const [dlg, setDlg] = useState<null | { kind: 'edit' | 'remove'; s?: TemplateSection }>(null);
  const refs = fieldRefs(v);
  const list = [...(v.sections ?? [])].sort((a, b) => a.order - b.order);
  const add = editable && <Button size="sm" leftIcon="plus" onClick={() => setDlg({ kind: 'edit' })}>Add section</Button>;
  const count = refs.find((r) => r.path === 'parameters.sectionCount')!;
  return (
    <div className="space-y-4">
      <Panel title="Examination sections" pad={false} actions={list.length > 0 && add}>
        <ul className="border-b border-line"><FieldRow v={v} r={count} editable={editable} /></ul>
        {!list.length ? <EmptyState icon="list" title="No sections described" body="Many examinations have no sections. If this one has none, record “Number of sections” as Not applicable." action={add || undefined} /> : (
          <ol className="divide-y divide-line">{list.map((s, i) => (
            <li key={s.id} className="px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-[12px] font-semibold text-brand-dark">{s.order}</span>
                <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{s.name}</span><span className="block text-[12px] text-ink-3">{s.domainIds.length ? s.domainIds.map((id) => v.domains.find((d) => d.id === id)?.name ?? id).join(', ') : 'Not tied to domains'}</span></span>
                {editable && <><Button size="sm" variant="ghost" leftIcon="edit" aria-label={`Edit ${s.name}`} onClick={() => setDlg({ kind: 'edit', s })}>Edit</Button>
                  <MoveButtons what={s.name} first={i === 0} last={i === list.length - 1} onMove={(by) => applyVersion(v.id, (x) => moveSection(x, s.id, by, who()))} />
                  <Button size="sm" variant="ghost" leftIcon="trash" className="text-error" aria-label={`Remove ${s.name}`} onClick={() => setDlg({ kind: 'remove', s })}>Remove</Button></>}
              </div>
              <ul>{refs.filter((r) => r.path === `sections.${s.id}.durationMinutes`).map((r) => <FieldRow key={r.path} v={v} r={{ ...r, label: 'Section duration' }} editable={editable} compact />)}</ul>
            </li>
          ))}</ol>
        )}
      </Panel>
      {dlg?.kind === 'edit' && <SectionDialog v={v} s={dlg.s} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={dlg?.kind === 'remove'} onClose={() => setDlg(null)} onConfirm={() => { if (dlg?.s && applyVersion(v.id, (x) => removeSection(x, dlg.s!.id, who()), 'Section removed')) setDlg(null); }} title={`Remove “${dlg?.s?.name ?? ''}”`} icon="trash" tone="error" destructive confirmLabel="Remove section" body="The section is removed from this draft." consequences={['Its domains stay in the version.']} />
    </div>
  );
}
