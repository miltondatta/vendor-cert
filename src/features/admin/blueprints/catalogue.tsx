/* Certification Management — certifications: list, details, and the form to create or edit one. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Modal, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, Panel, useAdmin } from '@/features/admin/core/kit';
import type { BlueprintVersion, CatalogueStatus, Certification, CertificationCategory } from '@/types/certifications';
import { nextId, reviewProgress } from '@/services/blueprints';
import { BpTabs, IllustrativeBadge, IllustrativeNote, JobBadge, ProtoNote, StatusBadge, TemplateBadge, useBp, useBpNav } from './kit';
import { NewTemplateDialog } from './lifecycle';

export const STATUSES: CatalogueStatus[] = ['Active', 'Announced', 'Retiring', 'Retired', 'Inactive'];
export const CatalogueStatusBadge = ({ s }: { s: CatalogueStatus }) => <Badge tone={s === 'Active' ? 'success' : s === 'Announced' ? 'info' : s === 'Retiring' ? 'warning' : 'neutral'} dot>{s}</Badge>;
export const isHttps = (x: string) => /^https:\/\/[^\s/]+\.[^\s]+/.test(x.trim());
export const ExternalLink = ({ href, children }: { href: string; children?: string }) => <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-dark hover:underline">{children ?? href.replace(/^https?:\/\//, '')}<Icon name="external" size={12} /></a>;
const CATEGORIES: CertificationCategory[] = ['IT Governance & Risk', 'Project Management', 'Networking', 'Cloud Computing', 'Cybersecurity', 'IT Service Management', 'Data & AI', 'Other'];

export function ReviewBar({ v }: { v: BlueprintVersion }) {
  const p = reviewProgress(v);
  const pct = p.total ? Math.round((p.humanVerified / p.total) * 100) : 0;
  return (
    <span className="inline-flex min-w-[140px] flex-col gap-1">
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Fields human-verified"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></span>
      <span className="text-[11px] text-ink-3"><span className="tabular">{p.humanVerified}/{p.total}</span> human-verified{p.conflicts ? <span className="text-red-700"> · {p.conflicts} conflict{p.conflicts > 1 ? 's' : ''}</span> : null}</span>
    </span>
  );
}

const CodeCell = ({ c }: { c: Certification }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="font-mono text-[12px]">{c.code || '—'}</span>
    {c.codeVerification === 'unverified' && <Badge tone="warning">Code not verified</Badge>}
  </span>
);

/* ================= form ================= */
export function CertificationDialog({ cert, authorityId, onClose, onSaved }: { cert?: Certification; authorityId?: string; onClose: () => void; onSaved?: (c: Certification) => void }) {
  const { certs, authorities, blueprints, saveCertification, who } = useBp();
  const [d, setD] = useState({ providerId: cert?.providerId ?? authorityId ?? '', code: cert?.code ?? '', name: cert?.name ?? '', category: cert?.category ?? 'Other', level: cert?.level ?? '', description: cert?.description ?? '', site: cert?.officialWebsite ?? '', guide: cert?.officialExamGuideUrl ?? '', status: cert?.status ?? 'Active' });
  const [touched, setTouched] = useState(false);
  const hasTemplate = !!cert && blueprints.some((b) => b.certificationId === cert.id);
  const twin = (f: 'code' | 'name') => certs.some((c) => c.id !== cert?.id && c.providerId === d.providerId && c[f].trim() !== '' && c[f].trim().toLowerCase() === d[f].trim().toLowerCase());
  const err = {
    providerId: !d.providerId && 'Choose the authority.', name: !d.name.trim() ? 'Enter the certification name.' : twin('name') && 'This authority already has a certification with this name.',
    code: twin('code') && 'This authority already has a certification with this code.', site: !isHttps(d.site) && 'Enter the official https address.', guide: d.guide.trim() !== '' && !isHttps(d.guide) && 'Enter an https address, or leave it empty.',
  };
  const show = (k: keyof typeof err) => (touched && err[k] ? String(err[k]) : undefined);
  const save = () => {
    setTouched(true);
    if (Object.values(err).some(Boolean)) return;
    const at = who().at, code = d.code.trim();
    const c: Certification = {
      ...(cert ?? { id: nextId('CERT-ADM'), createdAt: at, blueprintId: null, tags: [] }), providerId: d.providerId, name: d.name.trim(), code, codeVerification: cert && cert.code === code ? cert.codeVerification : 'unverified',
      category: d.category as CertificationCategory, level: d.level.trim() || 'Not recorded', description: d.description.trim(), officialWebsite: d.site.trim(), officialExamGuideUrl: d.guide.trim() || null, status: d.status as CatalogueStatus, updatedAt: at,
    };
    if (saveCertification(c, cert ? 'Certification saved' : 'Certification created')) { onSaved?.(c); onClose(); }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="award" title={cert ? 'Edit certification' : 'Create certification'} description={cert ? undefined : 'Creates the catalogue record only. An examination template is added separately.'}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{cert ? 'Save' : 'Create certification'}</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Certification authority" htmlFor="cf-a" required error={show('providerId')} hint={hasTemplate ? 'Fixed, because this certification has a template.' : undefined} className="sm:col-span-2"><Select id="cf-a" disabled={hasTemplate} options={authorities.filter((a) => a.status !== 'Inactive' || a.id === cert?.providerId).map((a) => ({ value: a.id, label: a.name }))} value={d.providerId} onChange={(x) => setD({ ...d, providerId: x })} /></Field>
        <Field label="Certification name" htmlFor="cf-n" required error={show('name')} className="sm:col-span-2"><TextInput id="cf-n" value={d.name} invalid={!!show('name')} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Certification code" htmlFor="cf-c" optional error={show('code')} hint="As the authority prints it."><TextInput id="cf-c" value={d.code} invalid={!!show('code')} onChange={(e) => setD({ ...d, code: e.target.value })} /></Field>
        <Field label="Level" htmlFor="cf-l" optional><TextInput id="cf-l" value={d.level} onChange={(e) => setD({ ...d, level: e.target.value })} /></Field>
        <Field label="Category" htmlFor="cf-g" required><Select id="cf-g" options={CATEGORIES.map((c) => ({ value: c, label: c }))} value={d.category} onChange={(x) => setD({ ...d, category: x as CertificationCategory })} /></Field>
        <Field label="Status" htmlFor="cf-s" required><Select id="cf-s" options={STATUSES.map((s) => ({ value: s, label: s }))} value={d.status} onChange={(x) => setD({ ...d, status: x as CatalogueStatus })} /></Field>
        <Field label="Official website" htmlFor="cf-w" required error={show('site')} className="sm:col-span-2"><TextInput id="cf-w" value={d.site} invalid={!!show('site')} placeholder="https://" onChange={(e) => setD({ ...d, site: e.target.value })} /></Field>
        <Field label="Official examination guide" htmlFor="cf-u" optional error={show('guide')} className="sm:col-span-2"><TextInput id="cf-u" value={d.guide} invalid={!!show('guide')} placeholder="https://" onChange={(e) => setD({ ...d, guide: e.target.value })} /></Field>
        <Field label="Description" htmlFor="cf-d" optional className="sm:col-span-2"><Textarea id="cf-d" rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/* ================= list ================= */
export function CataloguePage() {
  const { certs, blueprints, authorities } = useBp();
  const { dataMode } = useAdmin();
  const { goBp, rfilter } = useBpNav();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [prov, setProv] = useState(rfilter?.authority ?? '');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const list = dataMode === 'empty' ? [] : certs;
  const rows = list.filter((c) => (!q || `${c.name} ${c.code}`.toLowerCase().includes(q.trim().toLowerCase())) && (!cat || c.category === cat) && (!prov || c.providerId === prov) && (!status || c.status === status));
  return (
    <>
      <AdminHeader title="Certifications" description="The certifications each authority issues. A certification can exist without an examination template." actions={<Button leftIcon="plus" onClick={() => setCreating(true)}>Create certification</Button>} />
      <BpTabs value="bp-catalog" />
      <Panel pad={false} title="Certifications" actions={<span className="text-[12px] text-ink-3">{rows.length} of {list.length}</span>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <SearchField value={q} onChange={setQ} placeholder="Search name or code" className="w-full sm:w-72" />
          <div className="w-52"><Select options={[{ value: '', label: 'All authorities' }, ...authorities.map((p) => ({ value: p.id, label: p.shortName }))]} value={prov} onChange={setProv} /></div>
          <div className="w-48"><Select options={[{ value: '', label: 'All categories' }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]} value={cat} onChange={setCat} /></div>
          <div className="w-40"><Select options={[{ value: '', label: 'Any status' }, ...STATUSES.map((s) => ({ value: s, label: s }))]} value={status} onChange={setStatus} /></div>
          {(q || cat || prov || status) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setCat(''); setProv(''); setStatus(''); }}>Clear</Button>}
        </div>
        {rows.length === 0 ? <EmptyState icon="award" title={list.length ? 'No certifications match' : 'No certifications yet'} body={list.length ? 'Change the filters.' : 'Create the first certification.'} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Certification', 'Code', 'Authority', 'Category', 'Status', 'Examination template'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((c) => {
                const t = blueprints.find((b) => b.certificationId === c.id);
                return (
                  <tr key={c.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3"><button onClick={() => goBp('bp-catalog', 'cert', { id: c.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.name}</button><div className="text-[12px] text-ink-3">{c.level}</div></td>
                    <td className="px-4 py-3"><CodeCell c={c} /></td>
                    <td className="px-4 py-3">{authorities.find((a) => a.id === c.providerId)?.shortName ?? '—'}</td>
                    <td className="px-4 py-3">{c.category}</td>
                    <td className="px-4 py-3"><CatalogueStatusBadge s={c.status} /></td>
                    <td className="px-4 py-3">{t ? <button onClick={() => goBp('bp-templates', 'template', { id: t.id })} className={cx('cursor-pointer', focusRing)} aria-label={`Open ${t.title}`}><TemplateBadge t={t} /></button> : <span className="text-[12px] text-ink-3">None</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <ProtoNote />
      {creating && <CertificationDialog authorityId={prov} onClose={() => setCreating(false)} onSaved={(c) => goBp('bp-catalog', 'cert', { id: c.id })} />}
    </>
  );
}

/* ================= details ================= */
export function CertificationPage() {
  const { certs, blueprints, jobs, authorities, saveCertification, who } = useBp();
  const { goBp, rid } = useBpNav();
  const [dlg, setDlg] = useState<null | 'edit' | 'status' | 'template'>(null);
  const c = certs.find((x) => x.id === rid);
  if (!c) return <><AdminHeader title="Certification not found" back={{ label: 'Certifications', onClick: () => goBp('bp-catalog') }} /><EmptyState icon="award" title="This certification is not in the catalogue" /></>;
  const p = authorities.find((a) => a.id === c.providerId);
  const bp = blueprints.find((b) => b.certificationId === c.id);
  const cjobs = jobs.filter((j) => j.certificationId === c.id);
  const inactive = c.status === 'Inactive';
  return (
    <>
      <AdminHeader title={c.name} back={{ label: 'Certifications', onClick: () => goBp('bp-catalog') }}
        meta={<><CatalogueStatusBadge s={c.status} />{p?.illustrative && <IllustrativeBadge />}<IdText>{c.id}</IdText></>} description={c.description}
        actions={<><Button variant="outline" onClick={() => setDlg('status')}>{inactive ? 'Activate' : 'Deactivate'}</Button><Button variant="outline" leftIcon="edit" onClick={() => setDlg('edit')}>Edit</Button><Button leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new', { filter: { cert: c.id } })}>Research</Button></>} />
      {p?.illustrative && <IllustrativeNote />}
      {inactive && <div className="mb-4"><Alert tone="warning" title="This certification is inactive">Academies can’t use it for new examinations. Existing examinations are not affected.</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Examination template" pad={false} actions={bp && <Button size="sm" variant="outline" onClick={() => goBp('bp-templates', 'template', { id: bp.id })}>Open template</Button>}>
          {!bp ? <EmptyState icon="layers" title="No examination template yet" body="Start an empty draft, or research the official documentation first." action={<Button leftIcon="plus" onClick={() => setDlg('template')}>Create template</Button>} /> : (
            <ul className="divide-y divide-line">{bp.versions.map((v: BlueprintVersion) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1"><button onClick={() => goBp('bp-templates', 'version', { id: v.id })} className={cx('text-start text-[14px] font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{v.label}</button><div className="mt-0.5 text-[12px] text-ink-3">Version {v.versionNumber}</div></div>
                <StatusBadge s={v.status} />
              </li>
            ))}</ul>
          )}
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel title="Details">
            <DL cols={1} rows={[
              ['Certification authority', p ? <button key="a" onClick={() => goBp('bp-authorities', 'authority', { id: p.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.name}</button> : '—'],
              ['Certification code', <CodeCell key="c" c={c} />], ['Category', c.category], ['Level', c.level],
              ['Official website', <ExternalLink key="w" href={c.officialWebsite} />], ['Official examination guide', c.officialExamGuideUrl ? <ExternalLink key="g" href={c.officialExamGuideUrl} /> : 'Not recorded'],
              ['Last updated', c.updatedAt?.replace('T', ' ') ?? '—'],
            ]} />
          </Panel>
          <Panel title="Research" pad={false}>
            {cjobs.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No research has been requested.</p> : (
              <ul className="divide-y divide-line">{cjobs.map((j) => (
                <li key={j.id}><button onClick={() => goBp('bp-discovery', 'job', { id: j.id })} className={cx('flex w-full items-center gap-3 px-5 py-3 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{j.id}</span><span className="block text-[12px] text-ink-3">{j.requestedAt.slice(0, 10)}</span></span><JobBadge s={j.status} /></button></li>))}</ul>
            )}
          </Panel>
        </div>
      </div>
      <ProtoNote />
      {dlg === 'edit' && <CertificationDialog cert={c} onClose={() => setDlg(null)} />}
      {dlg === 'template' && <NewTemplateDialog certificationId={c.id} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={dlg === 'status'} onClose={() => setDlg(null)} onConfirm={() => { if (saveCertification({ ...c, status: inactive ? 'Active' : 'Inactive', updatedAt: who().at }, inactive ? 'Certification activated' : 'Certification deactivated')) setDlg(null); }}
        title={inactive ? 'Activate certification' : 'Deactivate certification'} icon="award" tone={inactive ? 'success' : 'warning'} confirmLabel={inactive ? 'Activate' : 'Deactivate'} body={c.name} consequences={inactive ? ['Academies can use its published template again.'] : ['Academies can’t use it for new examinations.', 'Its template and existing examinations are kept.']} />
    </>
  );
}
