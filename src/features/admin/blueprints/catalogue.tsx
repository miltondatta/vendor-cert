/* Certification Blueprints — catalogue list and certification details. */
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, SearchField, Select, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, IdText, Panel, useAdmin } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { PROVIDERS, providerById } from '@/data/domain/certifications';
import type { BlueprintVersion, Certification, CertificationBlueprint } from '@/types/certifications';
import { reviewProgress, academySelectableVersions } from '@/services/blueprints';
import { BpTabs, ProtoNote, StatusBadge, useBp, useBpNav } from './kit';

const currentVersion = (bp?: CertificationBlueprint): BlueprintVersion | undefined =>
  bp && (bp.versions.find((v) => v.id === bp.publishedVersionId) ?? bp.versions.find((v) => v.status !== 'Superseded' && v.status !== 'Rejected') ?? bp.versions[0]);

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

/* ================= Catalogue list ================= */
export function CataloguePage() {
  const { certs, blueprints, jobs } = useBp();
  const { dataMode } = useAdmin();
  const { goBp } = useBpNav();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [prov, setProv] = useState('');
  const [bpState, setBpState] = useState('');
  const list = dataMode === 'empty' ? [] : certs;
  const bpOf = (c: Certification) => blueprints.find((b) => b.id === c.blueprintId);
  const rows = useMemo(() => list.filter((c) => {
    const v = currentVersion(bpOf(c));
    if (q && !`${c.name} ${c.code} ${providerById(c.providerId)?.name ?? ''}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (cat && c.category !== cat) return false;
    if (prov && c.providerId !== prov) return false;
    if (bpState === 'none' && v) return false;
    if (bpState && bpState !== 'none' && v?.status !== bpState) return false;
    return true;
  }), [list, q, cat, prov, bpState, blueprints]);
  const versions = blueprints.flatMap((b) => b.versions);
  const selectable = academySelectableVersions(blueprints);
  const cats = [...new Set(certs.map((c) => c.category))];
  return (
    <>
      <AdminHeader title="Certification Catalogue" meta={<Badge tone="warning">Demonstration data</Badge>}
        description="Recognized professional and vendor certifications with their official examination blueprints — structure, parameters, domains and rules. Blueprints never contain exam questions; questions and question banks stay Academy-owned."
        actions={<><Button variant="outline" leftIcon="sparkle" onClick={() => goBp('bp-discovery')}>Blueprint discovery</Button><Button leftIcon="plus" onClick={() => goBp('bp-discovery', 'new')}>Research a certification</Button></>} />
      <BpTabs value="bp-catalog" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label="Certifications" value={list.length} icon="award" tone="brand" hint={`${PROVIDERS.length} providers`} />
        <KpiTile label="Blueprint versions" value={versions.length} icon="layers" tone="neutral" hint={`${blueprints.length} blueprints`} />
        <KpiTile label="Needs review" value={versions.filter((v) => v.status === 'Needs Review').length} icon="eye" tone="warning" hint="Human verification pending" onClick={() => setBpState('Needs Review')} />
        <KpiTile label="AI research completed" value={versions.filter((v) => v.status === 'AI Research Completed').length} icon="sparkle" tone="brand" hint="Awaiting approval for review" onClick={() => setBpState('AI Research Completed')} />
        <KpiTile label="Published" value={selectable.length} icon="globe" tone="success" hint="Selectable by Academies" onClick={() => setBpState('Published')} />
        <KpiTile label="Catalogue only" value={list.filter((c) => !c.blueprintId).length} icon="clock" tone="neutral" hint={`${jobs.filter((j) => j.status === 'Queued').length} research jobs queued`} onClick={() => setBpState('none')} />
      </div>
      {selectable.length === 0 && <div className="mt-4"><Alert tone="info" title="No blueprint is published yet">Academies can select only verified and published blueprints. PMP 2026 and CCNA are waiting for field-level human verification.</Alert></div>}
      <Panel className="mt-5" pad={false} title="Certifications" actions={<span className="text-[12px] text-ink-3">{rows.length} of {list.length}</span>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <SearchField value={q} onChange={setQ} placeholder="Search name, code or provider" className="w-full sm:w-72" />
          <div className="w-44"><Select options={[{ value: '', label: 'All categories' }, ...cats.map((c) => ({ value: c, label: c }))]} value={cat} onChange={setCat} placeholder="Category" /></div>
          <div className="w-44"><Select options={[{ value: '', label: 'All providers' }, ...PROVIDERS.map((p) => ({ value: p.id, label: p.shortName }))]} value={prov} onChange={setProv} placeholder="Provider" /></div>
          <div className="w-52"><Select options={[{ value: '', label: 'Any blueprint status' }, { value: 'none', label: 'No blueprint yet' }, ...['AI Research Completed', 'Needs Review', 'Verified', 'Published', 'Rejected'].map((s) => ({ value: s, label: s }))]} value={bpState} onChange={setBpState} placeholder="Blueprint status" /></div>
          {(q || cat || prov || bpState) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setCat(''); setProv(''); setBpState(''); }}>Clear</Button>}
        </div>
        {rows.length === 0 ? <EmptyState icon="award" title="No certifications match" body="Change the filters, or research a new certification." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-start text-[12px] text-ink-3">
                {['Certification', 'Code', 'Provider', 'Category', 'Current blueprint', 'Review', 'Academy selectable'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => {
                  const v = currentVersion(bpOf(c));
                  return (
                    <tr key={c.id} className="hover:bg-surface-2">
                      <td className="px-4 py-3"><button onClick={() => goBp('bp-catalog', 'cert', { id: c.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.name}</button><div className="text-[12px] text-ink-3">{c.level}</div></td>
                      <td className="px-4 py-3"><CodeCell c={c} /></td>
                      <td className="px-4 py-3">{providerById(c.providerId)?.shortName}</td>
                      <td className="px-4 py-3">{c.category}</td>
                      <td className="px-4 py-3">{v ? <div className="flex flex-col gap-1"><StatusBadge s={v.status} /><span className="text-[12px] text-ink-3">{v.label}</span></div> : <span className="text-[12px] text-ink-3">No blueprint yet · research {jobs.some((j) => j.certificationId === c.id && j.status === 'Queued') ? 'queued' : 'not started'}</span>}</td>
                      <td className="px-4 py-3">{v ? <ReviewBar v={v} /> : '—'}</td>
                      <td className="px-4 py-3">{v?.status === 'Published' ? <Badge tone="success" dot>Yes</Badge> : <Badge tone="neutral" dot>No</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <ProtoNote />
    </>
  );
}

/* ================= Certification details ================= */
export function CertificationPage() {
  const { certs, blueprints, jobs } = useBp();
  const { goBp, rid } = useBpNav();
  const c = certs.find((x) => x.id === rid);
  if (!c) return <><AdminHeader title="Certification not found" back={{ label: 'Catalogue', onClick: () => goBp('bp-catalog') }} /><EmptyState icon="award" title="This certification is not in the catalogue" /></>;
  const p = providerById(c.providerId);
  const bp = blueprints.find((b) => b.id === c.blueprintId);
  const cjobs = jobs.filter((j) => j.certificationId === c.id);
  return (
    <>
      <AdminHeader title={c.name} back={{ label: 'Catalogue', onClick: () => goBp('bp-catalog') }}
        meta={<><Badge tone={c.status === 'Active' ? 'success' : 'neutral'} dot>{c.status}</Badge><IdText>{c.id}</IdText></>}
        description={c.description}
        actions={<Button leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new', { filter: { cert: c.id } })}>Run blueprint research</Button>} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Blueprint versions" pad={false} actions={bp && <span className="text-[12px] text-ink-3">{bp.versions.length} version{bp.versions.length > 1 ? 's' : ''}</span>}>
          {!bp ? <EmptyState icon="layers" title="No blueprint yet" body="Only the catalogue record exists. No examination parameters are published until official sources are researched and a Platform Admin verifies them." action={<Button leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new', { filter: { cert: c.id } })}>Run blueprint research</Button>} /> : (
            <ul className="divide-y divide-line">
              {bp.versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <button onClick={() => goBp('bp-catalog', 'version', { id: v.id })} className={cx('text-start text-[14px] font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{v.label}</button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3"><IdText>{v.id}</IdText><span>Effective {v.identity.effectiveFrom.state === 'known' ? String(v.identity.effectiveFrom.value) : 'not confirmed'}</span>{v.id === bp.publishedVersionId && <Badge tone="success">Published to Academies</Badge>}</div>
                  </div>
                  <ReviewBar v={v} />
                  <StatusBadge s={v.status} />
                  <Button size="sm" variant="outline" rightIcon="chevron-right" onClick={() => goBp('bp-catalog', 'version', { id: v.id })}>Open</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel title="Catalogue record">
            <DL cols={1} rows={[
              ['Provider', p ? <a href={p.officialWebsite} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-dark hover:underline">{p.name}<Icon name="external" size={12} /></a> : '—'],
              ['Certification code', <CodeCell key="c" c={c} />],
              ['Category', c.category], ['Level', c.level],
              ['Official website', <a key="w" href={c.officialWebsite} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-dark hover:underline">{c.officialWebsite.replace(/^https?:\/\//, '')}<Icon name="external" size={12} /></a>],
              ['Tags', c.tags.join(', ') || '—'],
            ]} />
          </Panel>
          <Panel title="Research jobs" pad={false}>
            {cjobs.length === 0 ? <p className="px-5 py-4 text-[13px] text-ink-3">No research has been requested.</p> : (
              <ul className="divide-y divide-line">{cjobs.map((j) => (
                <li key={j.id}><button onClick={() => goBp('bp-discovery', 'job', { id: j.id })} className={cx('flex w-full items-center gap-3 px-5 py-3 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
                  <Icon name="sparkle" size={15} className="text-violet-700" /><span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{j.id}</span><span className="block text-[12px] text-ink-3">{j.status} · {j.requestedAt.slice(0, 10)}</span></span><Icon name="chevron-right" size={15} className="text-ink-3" />
                </button></li>))}</ul>
            )}
          </Panel>
        </div>
      </div>
      <ProtoNote />
    </>
  );
}
