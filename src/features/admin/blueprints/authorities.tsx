/* Certification Management — certification authorities: list, details, and the form to create or edit one. */
import { useState } from 'react';
import { Alert, Button, EmptyState, Field, Modal, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, Panel, useAdmin } from '@/features/admin/core/kit';
import type { CatalogueStatus, CertificationAuthority, ProviderType } from '@/types/certifications';
import { nextId } from '@/services/blueprints';
import { CatalogueStatusBadge, CertificationDialog, ExternalLink, STATUSES, isHttps } from './catalogue';
import { BpTabs, IllustrativeBadge, IllustrativeNote, ProtoNote, TemplateBadge, useBp, useBpNav } from './kit';

const TYPES: ProviderType[] = ['Professional body', 'Technology vendor', 'Certification body', 'Standards organization'];
const hostOf = (url: string) => { try { return new URL(url.trim()).hostname.replace(/^www\./, ''); } catch { return ''; } };
const DOMAIN = /^([a-z0-9-]+\.)+[a-z]{2,}$/;

function AuthorityDialog({ authority: a, onClose, onSaved }: { authority?: CertificationAuthority; onClose: () => void; onSaved?: (a: CertificationAuthority) => void }) {
  const { authorities, saveAuthority, who } = useBp();
  const [d, setD] = useState({ name: a?.name ?? '', shortName: a?.shortName ?? '', code: a?.code ?? '', type: a?.type ?? 'Certification body', site: a?.officialWebsite ?? '', domains: a?.officialDomains.join(', ') ?? '', description: a?.description ?? '', status: a?.status ?? 'Active' });
  const [touched, setTouched] = useState(false);
  const list = d.domains.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const domains = list.length ? list : [hostOf(d.site)].filter(Boolean);
  const err = {
    name: !d.name.trim() && 'Enter the authority name.', code: !d.code.trim() ? 'Enter a code.' : authorities.some((x) => x.id !== a?.id && x.code.toLowerCase() === d.code.trim().toLowerCase()) && 'This code is already used.',
    site: !isHttps(d.site) && 'Enter the official https address.', domains: list.some((x) => !DOMAIN.test(x)) && 'Enter domains such as pmi.org, separated by commas.',
  };
  const show = (k: keyof typeof err) => (touched && err[k] ? String(err[k]) : undefined);
  const save = () => {
    setTouched(true);
    if (Object.values(err).some(Boolean)) return;
    const at = who().at;
    const next: CertificationAuthority = { ...(a ?? { id: nextId('PRV-ADM'), logo: null, createdAt: at }), name: d.name.trim(), shortName: d.shortName.trim() || d.name.trim(), code: d.code.trim().toUpperCase(), type: d.type as ProviderType, officialWebsite: d.site.trim(), officialDomains: domains, description: d.description.trim(), status: d.status as CatalogueStatus, updatedAt: at };
    if (saveAuthority(next, a ? 'Authority saved' : 'Authority created')) { onSaved?.(next); onClose(); }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="landmark" title={a ? 'Edit certification authority' : 'Create certification authority'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{a ? 'Save' : 'Create authority'}</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Authority name" htmlFor="af-n" required error={show('name')} className="sm:col-span-2"><TextInput id="af-n" value={d.name} invalid={!!show('name')} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Short name" htmlFor="af-s" optional><TextInput id="af-s" value={d.shortName} onChange={(e) => setD({ ...d, shortName: e.target.value })} /></Field>
        <Field label="Code" htmlFor="af-c" required error={show('code')}><TextInput id="af-c" value={d.code} invalid={!!show('code')} onChange={(e) => setD({ ...d, code: e.target.value })} /></Field>
        <Field label="Type" htmlFor="af-t" required><Select id="af-t" options={TYPES.map((t) => ({ value: t, label: t }))} value={d.type} onChange={(x) => setD({ ...d, type: x as ProviderType })} /></Field>
        <Field label="Status" htmlFor="af-st" required><Select id="af-st" options={STATUSES.map((s) => ({ value: s, label: s }))} value={d.status} onChange={(x) => setD({ ...d, status: x as CatalogueStatus })} /></Field>
        <Field label="Official website" htmlFor="af-w" required error={show('site')} className="sm:col-span-2"><TextInput id="af-w" value={d.site} invalid={!!show('site')} placeholder="https://" onChange={(e) => setD({ ...d, site: e.target.value })} /></Field>
        <Field label="Official domains" htmlFor="af-d" optional error={show('domains')} hint={`Only pages on these domains count as official sources.${!list.length && domains[0] ? ` If left empty: ${domains[0]}` : ''}`} className="sm:col-span-2"><TextInput id="af-d" value={d.domains} invalid={!!show('domains')} onChange={(e) => setD({ ...d, domains: e.target.value })} /></Field>
        <Field label="Description" htmlFor="af-x" optional className="sm:col-span-2"><Textarea id="af-x" rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function AuthoritiesPage() {
  const { authorities, certs } = useBp();
  const { dataMode } = useAdmin();
  const { goBp } = useBpNav();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const list = dataMode === 'empty' ? [] : authorities;
  const rows = list.filter((a) => (!q || `${a.name} ${a.shortName} ${a.code}`.toLowerCase().includes(q.trim().toLowerCase())) && (!status || a.status === status));
  const create = <Button leftIcon="plus" onClick={() => setCreating(true)}>Create authority</Button>;
  return (
    <>
      <AdminHeader title="Certification Authorities" description="The organizations that own certifications and publish their examination standards." actions={create} />
      <BpTabs value="bp-authorities" />
      <Panel pad={false} title="Authorities" actions={<span className="text-[12px] text-ink-3">{rows.length} of {list.length}</span>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <SearchField value={q} onChange={setQ} placeholder="Search name or code" className="w-full sm:w-72" />
          <div className="w-44"><Select options={[{ value: '', label: 'Any status' }, ...STATUSES.map((s) => ({ value: s, label: s }))]} value={status} onChange={setStatus} /></div>
          {(q || status) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setStatus(''); }}>Clear</Button>}
        </div>
        {rows.length === 0 ? <EmptyState icon="landmark" title={list.length ? 'No authorities match' : 'No certification authorities yet'} body={list.length ? 'Change the search or the status.' : 'Create the first authority, then add its certifications.'} action={list.length ? undefined : create} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Authority', 'Code', 'Type', 'Certifications', 'Status', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((a) => (
                <tr key={a.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3"><button onClick={() => goBp('bp-authorities', 'authority', { id: a.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{a.name}</button></td>
                  <td className="px-4 py-3 font-mono text-[12px]">{a.code}</td><td className="px-4 py-3">{a.type}</td><td className="px-4 py-3 tabular">{certs.filter((c) => c.providerId === a.id).length}</td>
                  <td className="px-4 py-3"><CatalogueStatusBadge s={a.status} /></td><td className="px-4 py-3 text-ink-3">{a.updatedAt?.slice(0, 10) ?? '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <ProtoNote />
      {creating && <AuthorityDialog onClose={() => setCreating(false)} onSaved={(a) => goBp('bp-authorities', 'authority', { id: a.id })} />}
    </>
  );
}

export function AuthorityPage() {
  const { authorities, certs, blueprints, saveAuthority, who } = useBp();
  const { goBp, rid } = useBpNav();
  const [dlg, setDlg] = useState<null | 'edit' | 'status' | 'cert'>(null);
  const a = authorities.find((x) => x.id === rid);
  if (!a) return <><AdminHeader title="Authority not found" back={{ label: 'Certification authorities', onClick: () => goBp('bp-authorities') }} /><EmptyState icon="landmark" title="This authority does not exist" /></>;
  const list = certs.filter((c) => c.providerId === a.id);
  const inactive = a.status === 'Inactive';
  const add = <Button size="sm" leftIcon="plus" disabled={inactive} onClick={() => setDlg('cert')}>Add certification</Button>;
  return (
    <>
      <AdminHeader title={a.name} back={{ label: 'Certification authorities', onClick: () => goBp('bp-authorities') }} meta={<><CatalogueStatusBadge s={a.status} />{a.illustrative && <IllustrativeBadge />}<IdText>{a.id}</IdText></>} description={a.description}
        actions={<><Button variant="outline" onClick={() => setDlg('status')}>{inactive ? 'Activate' : 'Deactivate'}</Button><Button leftIcon="edit" onClick={() => setDlg('edit')}>Edit</Button></>} />
      {a.illustrative && <IllustrativeNote />}
      {inactive && <div className="mb-4"><Alert tone="warning" title="This authority is inactive">Academies can’t use its certifications for new examinations. Existing examinations are not affected.</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Certifications" pad={false} actions={list.length > 0 && add}>
          {!list.length ? <EmptyState icon="award" title="No certifications yet" action={add} /> : (
            <ul className="divide-y divide-line">{list.map((c) => { const t = blueprints.find((b) => b.certificationId === c.id); return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
                <span className="min-w-0 flex-1"><button onClick={() => goBp('bp-catalog', 'cert', { id: c.id })} className={cx('text-start font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.name}</button><span className="block text-[12px] text-ink-3">{c.code || 'No code recorded'}</span></span>
                {t ? <TemplateBadge t={t} /> : <span className="text-[12px] text-ink-3">No template</span>}<CatalogueStatusBadge s={c.status} />
              </li>); })}</ul>
          )}
        </Panel>
        <Panel title="Details"><DL cols={1} rows={[['Code', a.code], ['Short name', a.shortName], ['Type', a.type], ['Official website', <ExternalLink key="w" href={a.officialWebsite} />], ['Official domains', a.officialDomains.join(', ') || 'Not recorded'], ['Created', a.createdAt?.replace('T', ' ') ?? '—'], ['Last updated', a.updatedAt?.replace('T', ' ') ?? '—']]} /></Panel>
      </div>
      <ProtoNote />
      {dlg === 'edit' && <AuthorityDialog authority={a} onClose={() => setDlg(null)} />}
      {dlg === 'cert' && <CertificationDialog authorityId={a.id} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={dlg === 'status'} onClose={() => setDlg(null)} onConfirm={() => { if (saveAuthority({ ...a, status: inactive ? 'Active' : 'Inactive', updatedAt: who().at }, inactive ? 'Authority activated' : 'Authority deactivated')) setDlg(null); }}
        title={inactive ? 'Activate authority' : 'Deactivate authority'} icon="landmark" tone={inactive ? 'success' : 'warning'} confirmLabel={inactive ? 'Activate' : 'Deactivate'} body={a.name}
        consequences={inactive ? ['Academies can use its published templates again.'] : [`Academies can’t use its ${list.length} certification${list.length === 1 ? '' : 's'} for new examinations.`, 'Certifications, templates and existing examinations are kept.']} />
    </>
  );
}
