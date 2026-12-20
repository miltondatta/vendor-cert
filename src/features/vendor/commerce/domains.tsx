/* VCS · M10 · Custom domains — dashboard (31), add domain (32), DNS instructions (33), verification status (34), history (35).
   Everything is simulated: no DNS lookups, certificates or hosting. Targets use reserved documentation names and addresses. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Modal, RadioGroup, Select, TextInput, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL } from '@/features/admin/core/kit';
import { KpiTile, Timeline } from '@/features/admin/operations/kit';
import { PageHead, Panel, fmtD, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { FSel } from '@/features/vendor/examinations/home';
import { GuardBtn } from '@/features/vendor/examinations/kit';
import { DEFAULT_URL, EDGE, EDGE_IP, NOW, TODAY, type DEvent, type DStatus, type DnsRecord, type Domain } from '@/data/domain/vendorCommerce';
import { DBadge, PROTO_M, SimNote, WlOff, WlTabs, useMk } from '@/features/vendor/commerce/kit';

const D_EV: Record<DEvent['kind'], { icon: 'plus' | 'edit' | 'refresh' | 'check-circle' | 'lock' | 'globe' | 'trash' | 'x-circle' | 'star'; tone: 'brand' | 'neutral' | 'info' | 'success' | 'warning' | 'error' }> = {
  added: { icon: 'plus', tone: 'brand' }, dns: { icon: 'edit', tone: 'neutral' }, attempt: { icon: 'refresh', tone: 'info' }, verified: { icon: 'check-circle', tone: 'success' }, ssl: { icon: 'lock', tone: 'success' },
  changed: { icon: 'globe', tone: 'neutral' }, removed: { icon: 'trash', tone: 'warning' }, failed: { icon: 'x-circle', tone: 'error' }, primary: { icon: 'star', tone: 'brand' },
};
const D_LABEL: Record<DEvent['kind'], string> = { added: 'Domain added', dns: 'DNS updated', attempt: 'Verification attempted', verified: 'Domain verified', ssl: 'Certificate status', changed: 'Domain changed', removed: 'Domain removed', failed: 'Verification failed', primary: 'Primary domain changed' };
export const ILLUSTRATIVE = 'Illustrative placeholder values — not real VCS DNS targets. Real records are issued when the white-label add-on is provisioned.';
const tokenFor = (host: string) => `vcs-verify=SAMPLE-${(host.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 0xffffff).toString(16).padStart(6, '0')}`;
export const recordsFor = (host: string, kind: Domain['kind']): DnsRecord[] => [
  kind === 'sub' ? { type: 'CNAME', host: host.split('.')[0], value: EDGE, state: 'Waiting' } : { type: 'A', host: '@', value: EDGE_IP, state: 'Waiting' },
  { type: 'TXT', host: kind === 'sub' ? `_vcs-verify.${host.split('.')[0]}` : '_vcs-verify', value: tokenFor(host), state: 'Waiting' },
];
const STEP_OF: Record<DStatus, number> = { 'Not Configured': 0, 'Pending Verification': 1, 'DNS Misconfigured': 1, Failed: 1, Verified: 2, 'SSL Pending': 3, Active: 4 };

/** Simulated verification: advances one stage per attempt (Pending → Verified → SSL Pending → Active); misconfigured stays until "fixed". */
function useDomainOps() {
  const m = useMk();
  const { setDomains, logD, toast, myName } = m;
  const patch = (id: string, f: Partial<Domain>) => setDomains((ds) => ds.map((d) => (d.id === id ? { ...d, ...f } : d)));
  const verify = (d: Domain) => {
    const at = NOW;
    if (d.status === 'DNS Misconfigured') {
      patch(d.id, { lastCheck: at, attempts: d.attempts + 1 }); logD({ kind: 'attempt', text: `verification attempted for ${d.host} — ${d.records[0].type} record still points to ${d.records[0].found ?? 'another address'}` });
      return toast({ tone: 'error', title: 'Still misconfigured (simulated)', body: `The ${d.records[0].type} record doesn’t match. Update it at your DNS provider, then mark it as updated.` });
    }
    const next: Partial<Domain> = d.status === 'Pending Verification' || d.status === 'Failed' || d.status === 'Not Configured' ? { status: 'Verified', ownership: 'Verified', dns: 'Propagated', records: d.records.map((r) => ({ ...r, state: 'Found' as const })) }
      : d.status === 'Verified' ? { status: 'SSL Pending', ssl: 'Pending' } : d.status === 'SSL Pending' ? { status: 'Active', ssl: 'Active' } : {};
    patch(d.id, { ...next, lastCheck: at, attempts: d.attempts + 1 });
    logD({ kind: next.status === 'Verified' ? 'verified' : next.status === 'Active' || next.status === 'SSL Pending' ? 'ssl' : 'attempt', by: 'System (simulated)', text: next.status === 'Verified' ? `${d.host} ownership verified (simulated) — certificate requested next` : next.status === 'SSL Pending' ? `certificate requested for ${d.host} (simulated)` : next.status === 'Active' ? `certificate active for ${d.host} (simulated)` : `verification re-checked for ${d.host}` });
    toast({ tone: 'success', title: `Simulated check: ${next.status ?? d.status}`, body: 'No DNS lookup was made. This prototype steps through the verification stages.' });
  };
  const fixDns = (d: Domain) => { patch(d.id, { status: 'Pending Verification', dns: 'Propagating', records: d.records.map((r) => (r.state === 'Mismatch' ? { ...r, state: 'Waiting' as const, found: undefined } : r)) }); logD({ kind: 'dns', text: `marked the DNS records for ${d.host} as updated` }); toast({ tone: 'info', title: 'Marked as updated', body: 'Changes can take up to 48 hours to propagate. Run a check afterwards.' }); };
  const remove = (d: Domain, reason: string) => { patch(d.id, { removed: true, primary: false }); logD({ kind: 'removed', text: `removed ${d.host} — ${reason}` }); toast({ tone: 'success', title: `${d.host} removed (simulated)`, body: 'Its history is kept.' }); };
  const makePrimary = (d: Domain) => { setDomains((ds) => ds.map((x) => ({ ...x, primary: x.id === d.id }))); logD({ kind: 'primary', text: `made ${d.host} the primary white-label domain` }); toast({ tone: 'success', title: `${d.host} is now primary (simulated)`, body: PROTO_M }); };
  return { ...m, verify, fixDns, remove, makePrimary, myName };
}
export function DomainGate({ children }: { children: React.ReactNode }) {
  const { wl, org } = useMk();
  if (wl.orgId !== org.id || !wl.enabled) return <><PageHead title="Custom domains" description="Connect your own domain to the white-label portal." /><WlTabs value="domains" /><WlOff /></>;
  return <>{children}</>;
}

/* ======================= 31 · Custom domain dashboard ======================= */
export function DomainDashboard() {
  const { domains, go, why, devents } = useDomainOps();
  const loading = useLoading('wl-domains');
  const primary = domains.find((d) => d.primary);
  const n = (f: (d: Domain) => boolean) => domains.filter(f).length;
  return (
    <DomainGate>
      <PageHead title="Custom domains" description="Use your own domain for the white-label portal. Verification and certificates are simulated in this prototype." actions={<GuardBtn reason={why.wl} leftIcon="plus" onClick={() => go({ page: 'wl', view: 'domain-add' })}>Add domain</GuardBtn>} />
      <WlTabs value="domains" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Active domains" value={n((d) => d.status === 'Active')} icon="lock" tone="brand" loading={loading} />
        <KpiTile label="Awaiting verification" value={n((d) => ['Pending Verification', 'Verified', 'SSL Pending'].includes(d.status))} icon="clock" tone="info" loading={loading} />
        <KpiTile label="Need attention" value={n((d) => d.status === 'DNS Misconfigured' || d.status === 'Failed')} icon="alert" tone="error" loading={loading} />
        <KpiTile label="Last check" value={domains.length ? fmtDT(domains.map((d) => d.lastCheck ?? '').sort().reverse()[0]) : '—'} icon="refresh" tone="neutral" loading={loading} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Portal addresses"><DL cols={1} rows={[['Default VCS address', <span className="inline-flex flex-wrap items-center gap-2 font-mono text-[13px]">{DEFAULT_URL}<Badge tone="success" dot>Always available</Badge></span>], ['Primary custom domain', primary ? <span className="inline-flex flex-wrap items-center gap-2 font-mono text-[13px]">{primary.host}<DBadge s={primary.status} /></span> : <span className="text-ink-3">Not configured — the portal uses the default address.</span>], ['Certificate (sample)', primary ? `${primary.ssl === 'Active' ? 'Issued · renews automatically (simulated)' : primary.ssl}` : '—']]} /></Panel>
        <Panel title="Recent domain activity" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'wl', view: 'domain-history' })}>Full history</Button>}><Timeline items={devents.slice(0, 4).map((e) => ({ id: e.id, at: e.at, actor: e.by, text: e.text, icon: D_EV[e.kind].icon, tone: D_EV[e.kind].tone }))} /></Panel>
      </div>
      <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {!domains.length ? <EmptyState icon="globe" title="No custom domain configured" body={`Your portal is available at ${DEFAULT_URL}. Add a domain you own to use your own address.`} action={<GuardBtn reason={why.wl} leftIcon="plus" onClick={() => go({ page: 'wl', view: 'domain-add' })}>Add domain</GuardBtn>} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[960px] text-[14px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Domain', 'Type', 'Status', 'Ownership', 'DNS', 'Certificate', 'Last check', ''].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>{domains.map((d) => <tr key={d.id} className="border-b border-line last:border-0">
              <td className="px-3 py-2.5"><button onClick={() => go({ page: 'wl', view: 'domain', id: d.id })} className={cx('text-start font-mono text-[13px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{d.host}</button>{d.primary && <Badge tone="brand" className="ms-2">Primary</Badge>}</td>
              <td className="px-3 py-2.5 text-ink-2">{d.kind === 'root' ? 'Root domain' : 'Subdomain'}</td><td className="px-3 py-2.5"><DBadge s={d.status} /></td><td className="px-3 py-2.5">{d.ownership}</td><td className="px-3 py-2.5">{d.dns}</td><td className="px-3 py-2.5">{d.ssl}</td><td className="whitespace-nowrap px-3 py-2.5">{fmtDT(d.lastCheck)}</td>
              <td className="px-3 py-2.5 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => go({ page: 'wl', view: 'domain-dns', id: d.id })}>DNS records</Button><Button size="sm" variant="outline" onClick={() => go({ page: 'wl', view: 'domain', id: d.id })}>Status</Button></div></td>
            </tr>)}</tbody></table></div>)}
      </div>
      <p className="mt-3 text-[12px] text-ink-3">{ILLUSTRATIVE}</p>
    </DomainGate>
  );
}

/* ======================= 32 · Add custom domain ======================= */
const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const BLOCKED = ['vcs-portal', 'vcs-platform', 'vcs-marketplace', 'vcs.'];
const BRANDS = ['microsoft', 'amazon', 'aws', 'google', 'cisco', 'comptia', 'isc2', 'pmi', 'oracle'];
export function AddDomain() {
  const { domains, allDomains, setDomains, go, why, logD, myName, org } = useDomainOps() as ReturnType<typeof useDomainOps> & { allDomains?: Domain[] };
  const [host, setHost] = useState('');
  const [kind, setKind] = useState<Domain['kind']>('sub');
  const [primary, setPrimary] = useState(false);
  const [redirect, setRedirect] = useState<Domain['redirect']>('none');
  const [touched, setTouched] = useState(false);
  const h = host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const labels = h.split('.');
  const err = !h ? 'Enter a domain name.' : !HOST_RE.test(h) ? 'Use a domain name like exams.example.com — no spaces, protocol or path.'
    : BLOCKED.some((b) => h.includes(b)) ? 'VCS platform addresses can’t be added as custom domains.'
    : BRANDS.some((b) => labels.slice(0, -1).includes(b)) ? 'This looks like another organization’s brand. Only add domains your organization owns.'
    : (allDomains ?? domains).some((d) => d.host === h && !d.removed) ? 'This domain is already added.'
    : kind === 'sub' && labels.length < 3 ? 'A subdomain has at least three parts, e.g. exams.example.com.' : kind === 'root' && labels.length !== 2 ? 'A root domain has two parts, e.g. example.com (country domains like .co.uk are fine to add as subdomains).' : '';
  const save = () => {
    setTouched(true); if (err || why.wl) return;
    const id = `DOM-${306 + domains.length}`;
    const d: Domain = { id, orgId: org.id, host: h, kind, primary: false, redirect: kind === 'root' ? redirect : 'none', status: 'Pending Verification', ownership: 'Pending', dns: 'Not checked', ssl: 'Not started', lastCheck: null, added: TODAY, addedBy: myName, records: recordsFor(h, kind), attempts: 0 };
    setDomains((ds) => [...(primary ? ds.map((x) => ({ ...x, primary: false })) : ds), { ...d, primary: false }]);
    logD({ kind: 'added', text: `added ${h} (${kind === 'root' ? 'root domain' : 'subdomain'})${primary ? ' — will become primary once active' : ''}` });
    go({ page: 'wl', view: 'domain-dns', id });
  };
  return (
    <DomainGate>
      <PageHead back={{ label: 'Custom domains', onClick: () => go({ page: 'wl', view: 'domains' }) }} title="Add custom domain" description="Add a domain your organization owns. You’ll get DNS records to add at your domain provider next." />
      {why.wl && <div className="mb-4"><Alert tone="warning" title="You can’t add domains">{why.wl}</Alert></div>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <fieldset disabled={!!why.wl} className="min-w-0"><Panel title="Domain">
          <div className="space-y-4">
            <Field label="Domain type"><RadioGroup name="ad-kind" value={kind} onChange={(v) => setKind(v as Domain['kind'])} options={[{ value: 'sub', label: 'Subdomain (recommended) — e.g. exams.yourcompany.com, uses a CNAME record' }, { value: 'root', label: 'Root domain — e.g. yourcompany.com, uses an A record' }]} /></Field>
            <Field label="Domain name" htmlFor="ad-host" required hint="Without https:// or a path." error={touched || h ? err : ''}><TextInput id="ad-host" value={host} invalid={(touched || !!h) && !!err} onChange={(e) => setHost(e.target.value)} placeholder={kind === 'sub' ? 'exams.yourcompany.com' : 'yourcompany.com'} className="font-mono" /></Field>
            {kind === 'root' && <Field label="Redirect" htmlFor="ad-red"><Select id="ad-red" value={redirect} onChange={(v) => setRedirect(v as Domain['redirect'])} options={[{ value: 'none', label: 'No redirect' }, { value: 'www-to-root', label: 'Redirect www to the root domain' }, { value: 'root-to-www', label: 'Redirect the root domain to www' }]} /></Field>}
            <label className="flex items-start gap-2 text-[14px]"><input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-brand)]" checked={primary} onChange={(e) => setPrimary(e.target.checked)} /><span>Make this the preferred (primary) domain once it’s active<span className="block text-[12px] text-ink-3">The current primary domain stays live until then.</span></span></label>
            <div className="flex flex-wrap gap-2"><Button leftIcon="arrow-right" onClick={save}>Continue to DNS instructions</Button><Button variant="ghost" onClick={() => go({ page: 'wl', view: 'domains' })}>Cancel</Button></div>
          </div>
        </Panel></fieldset>
        <aside className="space-y-4">
          <Panel title="Guidance"><ul className="space-y-2 text-[13px] text-ink-2"><li className="flex gap-2"><Icon name="badge-check" size={15} className="mt-0.5 shrink-0 text-brand-dark" />Only add domains your organization owns. Ownership is checked with a TXT record.</li><li className="flex gap-2"><Icon name="shield" size={15} className="mt-0.5 shrink-0 text-brand-dark" />Domains that imitate another organization or a certification body are refused.</li><li className="flex gap-2"><Icon name="lock" size={15} className="mt-0.5 shrink-0 text-brand-dark" />VCS issues and renews the certificate once DNS is verified.</li><li className="flex gap-2"><Icon name="clock" size={15} className="mt-0.5 shrink-0 text-brand-dark" />DNS changes can take up to 48 hours.</li></ul></Panel>
          <SimNote>Adding a domain here doesn’t reserve, register or provision it.</SimNote>
        </aside>
      </div>
    </DomainGate>
  );
}

/* ======================= 33 · DNS configuration instructions ======================= */
const REC_TONE = { Found: 'success', 'Not found': 'error', Mismatch: 'error', Waiting: 'info' } as const;
export function DnsInstructions({ id }: { id?: string }) {
  const { domains, go, toast, verify, why } = useDomainOps();
  const d = domains.find((x) => x.id === id);
  const [trouble, setTrouble] = useState(false);
  if (!d) return <DomainGate><PageHead title="Domain not found" back={{ label: 'Custom domains', onClick: () => go({ page: 'wl', view: 'domains' }) }} /></DomainGate>;
  const copy = async (v: string, what: string) => { try { await navigator.clipboard.writeText(v); toast({ tone: 'success', title: `${what} copied` }); } catch { toast({ tone: 'warning', title: 'Couldn’t copy automatically', body: `Select the value and copy it: ${v}` }); } };
  return (
    <DomainGate>
      <PageHead back={{ label: d.host, onClick: () => go({ page: 'wl', view: 'domain', id: d.id }) }} title="DNS configuration" meta={<DBadge s={d.status} />} description={`Add these records at the provider that manages DNS for ${d.kind === 'sub' ? d.host.split('.').slice(1).join('.') : d.host}.`}
        actions={<GuardBtn reason={why.wl} leftIcon="refresh" onClick={() => verify(d)}>Verify DNS</GuardBtn>} />
      <Alert tone="warning" title="Illustrative placeholder values">{ILLUSTRATIVE} Don’t add these values to a real DNS zone.</Alert>
      <ul className="mt-4 space-y-3">{d.records.map((r, i) => (
        <li key={i} className="rounded-card border border-line bg-surface p-4 shadow-card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-2 text-[15px] font-semibold"><span className="rounded bg-nav px-2 py-0.5 font-mono text-[12px] text-white">{r.type}</span>{r.type === 'TXT' ? 'Ownership verification' : r.type === 'CNAME' ? 'Point the subdomain to VCS' : 'Point the root domain to VCS'}</p><Badge tone={REC_TONE[r.state]} dot>{r.state}</Badge></div>
          <dl className="grid gap-3 md:grid-cols-[120px_minmax(0,1fr)_minmax(0,2fr)]">
            <div><dt className="text-[12px] text-ink-3">Type</dt><dd className="font-mono text-[13px]">{r.type}</dd></div>
            <div className="min-w-0"><dt className="text-[12px] text-ink-3">Host / name</dt><dd className="flex items-center gap-1"><code className="min-w-0 break-all rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">{r.host}</code><Button size="sm" variant="ghost" aria-label={`Copy ${r.type} host`} onClick={() => copy(r.host, 'Host')}><Icon name="copy" size={14} /></Button></dd></div>
            <div className="min-w-0"><dt className="text-[12px] text-ink-3">Value / target</dt><dd className="flex items-center gap-1"><code className="min-w-0 break-all rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">{r.value}</code><Button size="sm" variant="ghost" aria-label={`Copy ${r.type} value`} onClick={() => copy(r.value, 'Value')}><Icon name="copy" size={14} /></Button></dd></div>
          </dl>
          {r.state === 'Mismatch' && <p className="mt-3 text-[13px] text-error-700">Found {r.found} instead. Replace the existing record — keeping both breaks verification.</p>}
          <p className="mt-2 text-[12px] text-ink-3">{r.type === 'TXT' ? 'Keep this record after verification — VCS re-checks ownership periodically.' : r.type === 'CNAME' ? 'Some providers add the root domain automatically; enter only the host part shown.' : 'Remove any other A or AAAA records for @ first.'} TTL: 3600 or your provider’s default.</p>
        </li>))}</ul>
      <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" leftIcon="help" onClick={() => setTrouble(true)}>Troubleshooting</Button><Button variant="ghost" onClick={() => go({ page: 'wl', view: 'domain', id: d.id })}>Verification status</Button></div>
      <Modal open={trouble} onClose={() => setTrouble(false)} title="DNS troubleshooting" icon="help" footer={<Button onClick={() => setTrouble(false)}>Close</Button>}>
        <ul className="list-disc space-y-2 ps-5 text-[14px] text-ink-2"><li>Changes can take up to 48 hours to propagate, though most finish within an hour.</li><li>Enter only the host part (e.g. <code>exams</code>, not <code>exams.yourcompany.com</code>) unless your provider asks for the full name.</li><li>Remove conflicting A, AAAA or CNAME records on the same host.</li><li>CNAME records can’t be used on a root domain — use the A record instead.</li><li>If your domain uses a proxy or CDN, turn proxying off until the certificate is active.</li></ul>
      </Modal>
    </DomainGate>
  );
}

/* ======================= 34 · Domain verification status ======================= */
const STAGES = ['Domain added', 'Ownership verified', 'DNS propagated', 'Certificate issued', 'Active'];
export function DomainStatus({ id }: { id?: string }) {
  const { domains, go, why, verify, fixDns, remove, makePrimary, devents } = useDomainOps();
  const d = domains.find((x) => x.id === id);
  const [rm, setRm] = useState(false);
  if (!d) return <DomainGate><PageHead title="Domain not found" back={{ label: 'Custom domains', onClick: () => go({ page: 'wl', view: 'domains' }) }} /></DomainGate>;
  const step = STEP_OF[d.status]; const bad = d.status === 'DNS Misconfigured' || d.status === 'Failed';
  const checks: [string, string, 'success' | 'warning' | 'error' | 'info' | 'neutral'][] = [
    ['Domain ownership', d.ownership, d.ownership === 'Verified' ? 'success' : d.ownership === 'Failed' ? 'error' : 'info'],
    ['DNS propagation', d.dns, d.dns === 'Propagated' ? 'success' : d.dns === 'Misconfigured' ? 'error' : d.dns === 'Propagating' ? 'info' : 'neutral'],
    ['Certificate (SSL)', d.ssl, d.ssl === 'Active' ? 'success' : d.ssl === 'Pending' ? 'warning' : d.ssl === 'Failed' ? 'error' : 'neutral'],
    ['Portal connection', d.status === 'Active' ? 'Serving the portal (simulated)' : 'Not connected yet', d.status === 'Active' ? 'success' : 'neutral'],
  ];
  const evs = devents.filter((e) => e.text.split(/\s+/).includes(d.host)).slice(0, 6);
  return (
    <DomainGate>
      <PageHead back={{ label: 'Custom domains', onClick: () => go({ page: 'wl', view: 'domains' }) }} title={d.host} meta={<><DBadge s={d.status} />{d.primary && <Badge tone="brand">Primary</Badge>}</>} description={`${d.kind === 'root' ? 'Root domain' : 'Subdomain'} · added ${fmtD(d.added)} by ${d.addedBy}`}
        actions={<><Button variant="outline" leftIcon="server" onClick={() => go({ page: 'wl', view: 'domain-dns', id: d.id })}>DNS records</Button>{d.status !== 'Active' && <GuardBtn reason={why.wl} leftIcon="refresh" onClick={() => verify(d)}>{d.status === 'Verified' || d.status === 'SSL Pending' ? 'Check certificate' : 'Retry verification'}</GuardBtn>}</>} />
      <ol aria-label="Verification progress" className="mb-4 grid gap-2 rounded-card border border-line bg-surface p-4 shadow-card sm:grid-cols-5">
        {STAGES.map((s, i) => { const done = i < step || d.status === 'Active'; const cur = i === step && d.status !== 'Active'; return (
          <li key={s} className="flex items-center gap-2 text-[13px]"><span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', done ? 'bg-brand-dark text-white' : cur ? (bad ? 'bg-error-50 text-error-700 ring-2 ring-error/40' : 'bg-brand-50 text-brand-dark ring-2 ring-brand/40') : 'bg-surface-2 text-ink-3')}>{done ? <Icon name="check" size={14} /> : cur && bad ? <Icon name="alert" size={14} /> : i + 1}</span><span className={cx(done || cur ? 'font-medium' : 'text-ink-3')}>{s}</span></li>); })}
      </ol>
      {d.status === 'DNS Misconfigured' && <div className="mb-4"><Alert tone="error" title="DNS misconfigured" action={<GuardBtn reason={why.wl} size="sm" variant="outline" onClick={() => fixDns(d)}>I’ve updated the record</GuardBtn>}>The {d.records[0].type} record points to {d.records[0].found}. Change it to the value in the DNS instructions.</Alert></div>}
      {d.status === 'Failed' && <div className="mb-4"><Alert tone="error" title="Verification failed">No ownership record was found within 7 days. Check the TXT record and retry, or remove the domain.</Alert></div>}
      {d.status === 'SSL Pending' && <div className="mb-4"><Alert tone="warning" title="Certificate pending">Ownership is verified. VCS is issuing the certificate — usually within an hour (simulated).</Alert></div>}
      {d.status === 'Pending Verification' && <div className="mb-4"><Alert tone="info" title="Waiting for DNS">Records can take up to 48 hours to appear. Retry once you’ve added them.</Alert></div>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Checks"><ul className="divide-y divide-line">{checks.map(([l, v, t]) => <li key={l} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-[14px]"><span className="font-medium">{l}</span><Badge tone={t} dot>{v}</Badge></li>)}<li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-[14px]"><span className="font-medium">Last verification attempt</span><span className="text-ink-2">{fmtDT(d.lastCheck)} · {d.attempts} attempt{d.attempts === 1 ? '' : 's'}</span></li></ul></Panel>
        <Panel title="Domain history">{evs.length ? <Timeline items={evs.map((e) => ({ id: e.id, at: e.at, actor: e.by, text: e.text, icon: D_EV[e.kind].icon, tone: D_EV[e.kind].tone }))} /> : <EmptyState compact icon="clock" title="No events yet" />}</Panel>
      </div>
      <Panel title="Manage" className="mt-4"><div className="flex flex-wrap gap-2">
        <GuardBtn reason={why.wl ?? (d.primary ? 'Already the primary domain.' : d.status !== 'Active' ? 'Only an active domain can be primary.' : null)} variant="outline" leftIcon="star" onClick={() => makePrimary(d)}>Make primary</GuardBtn>
        <GuardBtn reason={why.wl} variant="destructive" leftIcon="trash" onClick={() => setRm(true)}>Remove domain</GuardBtn></div>
        <p className="mt-2 text-[12px] text-ink-3">Every status is simulated. No DNS lookup, certificate request or hosting change happens.</p></Panel>
      <ConfirmDialog open={rm} onClose={() => setRm(false)} title={`Remove ${d.host}?`} icon="trash" tone="error" destructive reason="required" reasonHint="Recorded in the domain history." confirmLabel="Remove domain" body={<>The portal stops answering on {d.host}.</>}
        consequences={[d.primary ? `The portal falls back to ${DEFAULT_URL}.` : 'The portal isn’t affected.', 'Remove the DNS records at your provider afterwards.', 'The domain’s history is kept.']}
        onConfirm={(r) => { remove(d, r ?? ''); setRm(false); go({ page: 'wl', view: 'domains' }); }} />
    </DomainGate>
  );
}

/* ======================= 35 · Domain management history ======================= */
export function DomainHistory() {
  const { devents, go } = useDomainOps();
  const [kind, setKind] = useState('');
  const rows = devents.filter((e) => !kind || e.kind === kind);
  return (
    <DomainGate>
      <PageHead back={{ label: 'Custom domains', onClick: () => go({ page: 'wl', view: 'domains' }) }} title="Domain management history" description="Every domain change, check and certificate event. Entries are kept and never edited." />
      <div className="mb-3 flex flex-wrap gap-2"><FSel label="Event" value={kind} onChange={setKind} all="All events" options={Object.entries(D_LABEL).map(([value, label]) => ({ value, label }))} /></div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {!rows.length ? <EmptyState icon="clock" title="No events of this type" /> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-[14px]">
          <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['When', 'Event', 'Details', 'By'].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{rows.map((e) => <tr key={e.id} className="border-b border-line last:border-0"><td className="whitespace-nowrap px-3 py-2.5">{fmtDT(e.at)}</td><td className="px-3 py-2.5"><span className="inline-flex items-center gap-2 whitespace-nowrap"><Icon name={D_EV[e.kind].icon} size={14} className="text-ink-3" />{D_LABEL[e.kind]}</span></td><td className="px-3 py-2.5 text-ink-2">{e.text}</td><td className="px-3 py-2.5">{e.by}</td></tr>)}</tbody></table></div>}
      </div>
    </DomainGate>
  );
}
