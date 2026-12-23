/* Certification Management — standard examination templates: dashboard with list, and template details. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, EmptyState, Menu, SearchField, Select, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, IdText, Panel, useAdmin } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import type { BlueprintVersion, CertificationBlueprint } from '@/types/certifications';
import { publishedVersionOf, reviewProgress } from '@/services/blueprints';
import { templateStatusOf, type TemplateStatus } from '@/services/examTemplates';
import { ReviewBar } from './catalogue';
import { BpTabs, IllustrativeBadge, IllustrativeNote, ProtoNote, StatusBadge, TEMPLATE_STATUS, TemplateBadge, useBp, useBpNav, useIllustrative } from './kit';
import { LifecycleDialogs, NewTemplateDialog, TemplateInfoDialog, stepsFor, templateSteps, type LifecycleTarget } from './lifecycle';

/** The version being worked on, if there is one. */
const inProgress = (t: CertificationBlueprint) => t.versions.find((v) => ['Verified', 'Needs Review', 'Draft', 'AI Research Completed'].includes(v.status));
/** The version a template is listed with: the published one, otherwise the one in progress. */
const listed = (t: CertificationBlueprint): BlueprintVersion | undefined => publishedVersionOf({ ...t, archivedAt: null }) ?? inProgress(t) ?? t.versions[0];
const needsVerification = (t: CertificationBlueprint) => { const v = inProgress(t); return !t.archivedAt && !!v && reviewProgress(v).unverified > 0; };

export function TemplatesPage() {
  const { blueprints, certs, authorities } = useBp();
  const { dataMode } = useAdmin();
  const { goBp } = useBpNav();
  const [q, setQ] = useState('');
  const [prov, setProv] = useState('');
  const [status, setStatus] = useState<'' | TemplateStatus | 'verify'>('');
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<LifecycleTarget | null>(null);
  const list = dataMode === 'empty' ? [] : blueprints;
  const certOf = (t: CertificationBlueprint) => certs.find((c) => c.id === t.certificationId);
  const authOf = (t: CertificationBlueprint) => authorities.find((a) => a.id === certOf(t)?.providerId);
  const n = (s: TemplateStatus) => list.filter((t) => templateStatusOf(t) === s).length;
  const rows = list.filter((t) => (!q || `${t.title} ${t.templateCode} ${certOf(t)?.name} ${certOf(t)?.code}`.toLowerCase().includes(q.trim().toLowerCase())) && (!prov || authOf(t)?.id === prov) && (!status || (status === 'verify' ? needsVerification(t) : templateStatusOf(t) === status)));
  const create = <Button leftIcon="plus" onClick={() => setCreating(true)}>Create template</Button>;
  return (
    <>
      <AdminHeader title="Examination Templates" description="The official structure of each certification examination. Templates describe examinations; they never contain questions." actions={<><Button variant="outline" leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new')}>Research a certification</Button>{create}</>} />
      <BpTabs value="bp-templates" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label="Total" value={list.length} icon="layers" tone="brand" onClick={() => setStatus('')} />
        <KpiTile label="Published" value={n('published')} icon="globe" tone="success" onClick={() => setStatus('published')} />
        <KpiTile label="Draft" value={n('draft')} icon="edit" tone="neutral" onClick={() => setStatus('draft')} />
        <KpiTile label="Under review" value={n('under_review')} icon="eye" tone="warning" onClick={() => setStatus('under_review')} />
        <KpiTile label="Need verification" value={list.filter(needsVerification).length} icon="alert" tone="warning" onClick={() => setStatus('verify')} />
        <KpiTile label="Archived" value={n('archived')} icon="folder" tone="neutral" onClick={() => setStatus('archived')} />
      </div>
      <Panel className="mt-5" pad={false} title="Templates" actions={<span className="text-[12px] text-ink-3">{rows.length} of {list.length}</span>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <SearchField value={q} onChange={setQ} placeholder="Search template or certification" className="w-full sm:w-72" />
          <div className="w-52"><Select options={[{ value: '', label: 'All authorities' }, ...authorities.filter((a) => list.some((t) => authOf(t)?.id === a.id)).map((a) => ({ value: a.id, label: a.shortName }))]} value={prov} onChange={setProv} /></div>
          <div className="w-52"><Select options={[{ value: '', label: 'Any status' }, ...(Object.keys(TEMPLATE_STATUS) as TemplateStatus[]).map((s) => ({ value: s, label: TEMPLATE_STATUS[s][0] })), { value: 'verify', label: 'Needs verification' }]} value={status} onChange={(s) => setStatus(s as typeof status)} /></div>
          {(q || prov || status) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setProv(''); setStatus(''); }}>Clear</Button>}
        </div>
        {rows.length === 0 ? <EmptyState icon="layers" title={list.length ? 'No templates match' : 'No examination templates yet'} body={list.length ? 'Change the filters.' : 'Create a draft, or research a certification first.'} action={list.length ? undefined : create} /> : (
          /* Space below the last row keeps its action menu inside the scroll area. */
          <div className="min-h-[320px] overflow-x-auto pb-28">
            <table className="w-full min-w-[1020px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Template', 'Certification', 'Version', 'Status', 'Verification', 'Last updated', 'Actions'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((t) => {
                const v = listed(t), w = inProgress(t), sample = !!authOf(t)?.illustrative;
                return (
                  <tr key={t.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3"><button onClick={() => goBp('bp-templates', 'template', { id: t.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{t.title}</button><div className="font-mono text-[11px] text-ink-3">{t.templateCode}</div></td>
                    <td className="px-4 py-3">{certOf(t)?.name ?? '—'}<div className="text-[12px] text-ink-3">{authOf(t)?.shortName}</div></td>
                    <td className="px-4 py-3">{v?.label ?? '—'}{w && w !== v && <button onClick={() => goBp('bp-templates', 'version', { id: w.id })} className={cx('mt-0.5 block text-start text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>In progress: {w.label}</button>}</td>
                    <td className="px-4 py-3"><TemplateBadge t={t} /></td>
                    <td className="px-4 py-3">{sample ? <Badge tone="warning">Illustrative</Badge> : w ?? v ? <ReviewBar v={(w ?? v)!} /> : '—'}</td>
                    <td className="px-4 py-3 text-ink-3">{t.updatedAt?.slice(0, 10) ?? '—'}</td>
                    <td className="px-4 py-3">
                      <Menu items={[
                        { label: 'View template', icon: 'eye', onSelect: () => goBp('bp-templates', 'template', { id: t.id }) },
                        ...(w && !t.archivedAt ? [{ label: w.status === 'Draft' ? 'Edit draft' : 'Open version in progress', icon: 'edit' as const, onSelect: () => goBp('bp-templates', 'version', { id: w.id }) }] : []),
                        ...stepsFor(t, w ?? v).map((s) => ({ label: s.label, icon: s.icon, danger: s.step === 'reject', onSelect: () => setTarget({ bp: t, v: w ?? v, step: s.step }) })),
                        ...templateSteps(t).map((s) => ({ label: s.label, icon: s.icon, onSelect: () => setTarget({ bp: t, v: undefined, step: s.step }) })),
                      ]} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${t.title}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more-v" size={16} /></button>} />
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <ProtoNote />
      {creating && <NewTemplateDialog onClose={() => setCreating(false)} />}
      <LifecycleDialogs target={target} onClose={() => setTarget(null)} />
    </>
  );
}

export function TemplatePage() {
  const { blueprints, certs, authorities } = useBp();
  const { goBp, rid } = useBpNav();
  const [target, setTarget] = useState<LifecycleTarget | null>(null);
  const [editing, setEditing] = useState(false);
  const t = blueprints.find((b) => b.id === rid);
  const sample = useIllustrative(t?.certificationId);
  if (!t) return <><AdminHeader title="Template not found" back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }} /><EmptyState icon="layers" title="This template does not exist" /></>;
  const cert = certs.find((c) => c.id === t.certificationId);
  const base = listed(t);
  return (
    <>
      <AdminHeader title={t.title} back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }} meta={<><TemplateBadge t={t} />{sample && <IllustrativeBadge />}<IdText>{t.id}</IdText></>} description={t.description}
        actions={<>
          {templateSteps(t).map((s) => <Button key={s.step} variant="outline" leftIcon={s.icon} onClick={() => setTarget({ bp: t, v: undefined, step: s.step })}>{s.label}</Button>)}
          {!t.archivedAt && <Button variant="outline" leftIcon="edit" onClick={() => setEditing(true)}>Edit details</Button>}
          {!t.archivedAt && base && base.status !== 'AI Research Completed' && <Button leftIcon="copy" onClick={() => setTarget({ bp: t, v: base, step: 'new' })}>New version</Button>}
        </>} />
      {sample && <IllustrativeNote />}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Versions" pad={false} actions={<span className="text-[12px] text-ink-3">{t.versions.length}</span>}>
          {!t.versions.length ? <EmptyState icon="layers" title="No versions yet" /> : (
            <ul className="divide-y divide-line">{t.versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <button onClick={() => goBp('bp-templates', 'version', { id: v.id })} className={cx('text-start text-[14px] font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{v.label}</button>
                  <div className="mt-0.5 text-[12px] text-ink-3">Version {v.versionNumber}{v.verification.publishedAt ? ` · published ${v.verification.publishedAt.slice(0, 10)}${v.verification.publishedBy ? ` by ${v.verification.publishedBy}` : ''}` : ` · updated ${v.updatedAt.slice(0, 10)}`}</div>
                  {v.changeSummary && <p className="mt-1 text-[13px] text-ink-2">{v.changeSummary}</p>}
                </div>
                {!sample && <ReviewBar v={v} />}<StatusBadge s={v.status} />
                <Button size="sm" variant="outline" rightIcon="chevron-right" onClick={() => goBp('bp-templates', 'version', { id: v.id })}>{v.status === 'Draft' && !t.archivedAt ? 'Edit' : 'Open'}</Button>
              </li>
            ))}</ul>
          )}
        </Panel>
        <Panel title="Details"><DL cols={1} rows={[
          ['Certification authority', authorities.find((a) => a.id === cert?.providerId)?.name ?? '—'],
          ['Certification', cert ? <button key="c" onClick={() => goBp('bp-catalog', 'cert', { id: cert.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{cert.name}</button> : '—'],
          ['Template code', t.templateCode], ['Created', [t.createdAt?.slice(0, 10), t.createdBy].filter(Boolean).join(' · ') || '—'], ['Last updated', [t.updatedAt?.replace('T', ' '), t.updatedBy].filter(Boolean).join(' · ') || '—'],
          ...(t.archivedAt ? [['Archived', t.archivedAt.replace('T', ' ')] as [string, string]] : []),
        ]} /></Panel>
      </div>
      <ProtoNote />
      {editing && <TemplateInfoDialog bp={t} onClose={() => setEditing(false)} />}
      <LifecycleDialogs target={target} onClose={() => setTarget(null)} />
    </>
  );
}
