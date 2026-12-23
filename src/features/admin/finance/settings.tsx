/* VCS · M6 · Module F — Platform configuration (screens 21–27).
   Nothing here is enforced or sent to a provider. Credentials are never displayed — only masked placeholders. */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, Drawer, EmptyState, Field, Modal, MultiSelect, Pagination, RadioGroup, SearchField, Select, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, LoadError, NoResults, TableSkeleton, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ModuleTabs, SortTh, cmp, type Sort } from '@/features/admin/operations/kit';
import { ADMIN_SESSIONS, TODAY, money, type AuditEvent, type Plan } from '@/data/domain/platformFinance';
import { ChangeReview, PERIODS, PROTO, ReportPreview, Section, useFin, useFinNav, type Change, type FinSection, type PeriodKey, type ReportDoc } from '@/features/admin/finance/kit';
import { fmtDT } from '@/features/admin/finance/finance';

/* ---------------- shared settings plumbing ---------------- */
type Spec<T> = { [K in keyof T]?: { label: string; fmt?: (v: T[K]) => string; critical?: boolean } };
const show = (v: unknown) => (Array.isArray(v) ? (v.length ? v.join(', ') : 'None') : typeof v === 'boolean' ? (v ? 'On' : 'Off') : v === '' || v == null ? 'Not set' : String(v));
function useSettingsForm<T extends Record<string, unknown>>(key: string, defaults: T, spec: Spec<T>) {
  const { settings, setSettings } = useFin();
  const saved = (settings[key] as T | undefined) ?? defaults;
  const [draft, setDraft] = useState<T>(saved);
  const set = (p: Partial<T>) => setDraft((d) => ({ ...d, ...p }));
  const changes: (Change & { critical: boolean })[] = (Object.keys(spec) as (keyof T)[]).filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(draft[k])).map((k) => { const s = spec[k]!; const f = (v: T[typeof k]) => (s.fmt ? s.fmt(v) : show(v)); return { setting: s.label, before: f(saved[k]), after: f(draft[k]), critical: !!s.critical }; });
  return { saved, draft, set, setDraft, changes, commit: () => setSettings((s) => ({ ...s, [key]: draft })), reset: () => setDraft(saved) };
}
function SetTabs({ value }: { value: FinSection }) {
  const { goFin } = useFinNav();
  return <ModuleTabs label="Platform configuration" value={value} onChange={(v) => goFin(v as FinSection)} tabs={[{ value: 'set-general', label: 'General', icon: 'settings' }, { value: 'set-payment', label: 'Payment', icon: 'credit-card' }, { value: 'set-pricing', label: 'Subscription & pricing', icon: 'tags' }, { value: 'set-notify', label: 'Notifications', icon: 'bell' }, { value: 'set-security', label: 'Security', icon: 'shield' }, { value: 'set-audit', label: 'Audit logs', icon: 'clipboard' }]} />;
}
/** Sticky unsaved-changes bar + the save flow (critical → Settings Change Review, otherwise save with audit). */
function SaveFlow({ area, module, form, errors, critical, onTouched, autoReview }: { area: string; module: string; form: { changes: (Change & { critical: boolean })[]; commit: () => void; reset: () => void }; errors: number; critical: string; onTouched: () => void; autoReview?: boolean }) {
  const { logAudit } = useFin();
  const { toast } = useAdmin();
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = form.changes.length;
  const anyCritical = form.changes.some((c) => c.critical);
  const [auto, setAuto] = useState(!!autoReview);
  useEffect(() => { if (auto && anyCritical) { setReview(true); setAuto(false); } }, [auto, anyCritical]);
  const save = async () => {
    if (errors) { onTouched(); toast({ tone: 'error', title: 'Check the highlighted fields', body: `${errors} field${errors === 1 ? '' : 's'} need attention before saving.` }); return; }
    if (anyCritical) { setReview(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 600)); setBusy(false);
    form.changes.forEach((c) => logAudit({ action: 'Changed setting', module, target: `${area} · ${c.setting}`, result: 'Success', desc: 'Saved.', before: c.before, after: c.after }));
    form.commit(); toast({ tone: 'success', title: `${area} saved`, body: `${n} change${n === 1 ? '' : 's'} recorded in the audit log. Prototype — nothing is enforced.` });
  };
  if (!n && !review) return null;
  return (
    <>
      <div className="sticky bottom-3 z-20 mt-5" role="region" aria-label="Unsaved changes">
        <div className="flex flex-col gap-2 rounded-card border border-line-strong bg-surface p-3 shadow-pop sm:flex-row sm:items-center">
          <p className="flex items-center gap-2 text-[14px]"><span className="h-2 w-2 rounded-full bg-warning-500" />{n} unsaved change{n === 1 ? '' : 's'}{anyCritical && <Badge tone="warning">Needs review</Badge>}</p>
          <div className="flex gap-2 sm:ms-auto"><Button variant="ghost" onClick={form.reset} disabled={busy}>Discard</Button><Button loading={busy} onClick={save}>{anyCritical ? 'Review & save' : 'Save changes'}</Button></div>
        </div>
      </div>
      {review && <ChangeReview area={area} module={module} critical={critical} changes={form.changes.map(({ critical: _c, ...c }) => c)} onClose={() => setReview(false)} onConfirm={(eff) => { form.commit(); setReview(false); toast({ tone: 'success', title: `${area} updated`, body: `Effective ${eff.toLowerCase()}. Recorded in the audit log. Prototype — nothing is enforced.` }); }} />}
    </>
  );
}
const Row = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>;
function PageState({ section, title, desc, children }: { section: FinSection; title: string; desc: string; children: React.ReactNode }) {
  const { dataMode } = useAdmin();
  const { goFin } = useFinNav();
  const loading = useLoading(section);
  return <><AdminHeader title={title} description={desc} /><SetTabs value={section} />{dataMode === 'error' ? <LoadError what="settings" onRetry={() => goFin(section)} /> : loading ? <TableSkeleton rows={6} /> : children}</>;
}

/* ================= Screen 21 — general settings ================= */
const LANGS = ['English', 'Bangla', 'Arabic', 'French', 'Spanish', 'German'];
const CUR_ALL = ['USD', 'EUR', 'GBP', 'BDT', 'AED'];
const PROVIDER_CURS: Record<string, string[]> = { 'Provider A': ['USD', 'EUR', 'GBP', 'AED'], 'Provider B': ['USD', 'EUR'], 'Provider C': ['GBP', 'EUR'] };
type General = { name: string; desc: string; email: string; phone: string; lang: string; langs: string[]; tz: string; dateFmt: string; timeFmt: string; cur: string; curs: string[]; logo: string; favicon: string };
const GENERAL0: General = { name: 'Vendor Certification Simulator', desc: 'Marketplace for vendor certification practice exams and readiness assessments.', email: 'support@vcs.example', phone: '+44 20 7946 0000', lang: 'English', langs: ['English', 'Bangla', 'Arabic'], tz: 'UTC', dateFmt: 'DD MMM YYYY', timeFmt: '24-hour', cur: 'USD', curs: ['USD', 'EUR', 'GBP'], logo: 'vcs-logo.svg', favicon: 'vcs-favicon.png' };
export function GeneralSettings() {
  const f = useSettingsForm<General>('general', GENERAL0, { name: { label: 'Platform name' }, desc: { label: 'Platform description' }, logo: { label: 'Platform logo' }, favicon: { label: 'Favicon' }, email: { label: 'Support email' }, phone: { label: 'Contact information' }, lang: { label: 'Default language' }, langs: { label: 'Supported languages' }, tz: { label: 'Time zone' }, dateFmt: { label: 'Date format' }, timeFmt: { label: 'Time format' }, cur: { label: 'Default currency', critical: true }, curs: { label: 'Supported currencies', critical: true } });
  const { settings } = useFin();
  const provider = ((settings.payment as Payment | undefined) ?? PAYMENT0).provider;
  const [touched, setTouched] = useState(false);
  const x = f.draft;
  const err = { name: x.name.trim().length < 3 ? 'Enter the platform name' : '', email: !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.email) ? 'Enter a valid email address' : '', lang: !x.langs.includes(x.lang) ? 'The default language must be one of the supported languages' : '', langs: !x.langs.length ? 'Choose at least one language' : '', cur: !x.curs.includes(x.cur) ? 'The default currency must be a supported currency' : '', curs: !x.curs.length ? 'Choose at least one currency' : '' };
  const E = (k: keyof typeof err) => (touched && err[k] ? err[k] : undefined);
  const unsupported = x.curs.filter((c) => !PROVIDER_CURS[provider]?.includes(c));
  const Upload = ({ id, label, file, onPick, hint }: { id: string; label: string; file: string; onPick: (n: string) => void; hint: string }) => (
    <Field label={label} htmlFor={id} hint={hint}><div className="flex items-center gap-3 rounded-control border border-line p-2"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand-dark text-[13px] font-bold text-white">VCS</span><span className="min-w-0 flex-1 truncate text-[13px]">{file}</span>
      <label htmlFor={id} className={cx('cursor-pointer rounded-control border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-surface-2', focusRing)}>Replace<input id={id} type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0].name)} /></label></div></Field>);
  return (
    <PageState section="set-general" title="General Settings" desc="Platform identity, contact details, language, time and currency defaults.">
      <div className="space-y-5">
        <Section title="Platform identity"><Row>
          <Field label="Platform name" htmlFor="gs-n" required error={E('name')}><TextInput id="gs-n" value={x.name} invalid={!!E('name')} onChange={(e) => f.set({ name: e.target.value })} /></Field>
          <Field label="Platform description" htmlFor="gs-d"><Textarea id="gs-d" rows={2} value={x.desc} onChange={(e) => f.set({ desc: e.target.value })} /></Field>
          <Upload id="gs-logo" label="Platform logo" file={x.logo} onPick={(logo) => f.set({ logo })} hint="SVG or PNG, at least 256 × 256. Preview only." />
          <Upload id="gs-fav" label="Favicon" file={x.favicon} onPick={(favicon) => f.set({ favicon })} hint="PNG, 32 × 32 or 64 × 64." />
        </Row></Section>
        <Section title="Support and contact"><Row>
          <Field label="Support email" htmlFor="gs-e" required error={E('email')}><TextInput id="gs-e" type="email" leftIcon="mail" value={x.email} invalid={!!E('email')} onChange={(e) => f.set({ email: e.target.value })} /></Field>
          <Field label="Contact information" htmlFor="gs-p" hint="Shown on invoices and the help page."><TextInput id="gs-p" value={x.phone} onChange={(e) => f.set({ phone: e.target.value })} /></Field>
        </Row></Section>
        <Section title="Language and region"><Row>
          <Field label="Supported languages" htmlFor="gs-ls" error={E('langs')}><MultiSelect id="gs-ls" value={x.langs} invalid={!!E('langs')} onChange={(langs) => f.set({ langs })} options={LANGS.map((l) => ({ value: l, label: l }))} /></Field>
          <Field label="Default language" htmlFor="gs-l" error={E('lang')}><Select id="gs-l" value={x.lang} invalid={!!E('lang')} onChange={(lang) => f.set({ lang })} options={LANGS.map((l) => ({ value: l, label: l, hint: x.langs.includes(l) ? undefined : 'Not supported' }))} /></Field>
          <Field label="Time zone" htmlFor="gs-tz" hint="Used for reports and payout cut-off times."><Select id="gs-tz" value={x.tz} onChange={(tz) => f.set({ tz })} options={['UTC', 'Europe/London', 'Asia/Dhaka', 'Asia/Dubai', 'America/New_York'].map((t) => ({ value: t, label: t }))} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Date format" htmlFor="gs-df"><Select id="gs-df" value={x.dateFmt} onChange={(dateFmt) => f.set({ dateFmt })} options={['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].map((t) => ({ value: t, label: t }))} /></Field><Field label="Time format" htmlFor="gs-tf"><Select id="gs-tf" value={x.timeFmt} onChange={(timeFmt) => f.set({ timeFmt })} options={['24-hour', '12-hour'].map((t) => ({ value: t, label: t }))} /></Field></div>
        </Row></Section>
        <Section title="Currency" desc="Changes to currencies require review because they affect checkout and reporting."><Row>
          <Field label="Supported currencies" htmlFor="gs-cs" error={E('curs')}><MultiSelect id="gs-cs" value={x.curs} invalid={!!E('curs')} onChange={(curs) => f.set({ curs })} options={CUR_ALL.map((c) => ({ value: c, label: c, hint: PROVIDER_CURS[provider]?.includes(c) ? undefined : `Not supported by ${provider}` }))} /></Field>
          <Field label="Default currency" htmlFor="gs-c" error={E('cur')}><Select id="gs-c" value={x.cur} invalid={!!E('cur')} onChange={(cur) => f.set({ cur })} options={CUR_ALL.map((c) => ({ value: c, label: c }))} /></Field>
          {unsupported.length > 0 && <div className="md:col-span-2"><Alert tone="warning" title="Not every currency is supported by the payment provider">{`${unsupported.join(', ')} ${unsupported.length === 1 ? 'is' : 'are'} not supported by ${provider}. Customers will not be able to pay in ${unsupported.length === 1 ? 'it' : 'them'} until a provider that supports ${unsupported.length === 1 ? 'it' : 'them'} is configured.`}</Alert></div>}
        </Row></Section>
      </div>
      <SaveFlow area="General settings" module="Settings" form={f} errors={Object.values(err).filter(Boolean).length} onTouched={() => setTouched(true)} critical="Currency changes affect checkout, reporting and Academy settlement. Existing transactions keep their original currency." />
    </PageState>
  );
}

/* ================= Screen 22 — payment settings ================= */
type ProvStatus = 'Connected' | 'Not configured' | 'Test mode' | 'Live mode';
const PROVIDERS: { id: string; kind: string; status: ProvStatus[]; pub?: string; keyUpdated?: string }[] = [
  { id: 'Provider A', kind: 'Card and wallet gateway', status: ['Connected', 'Live mode'], pub: 'pk_live_••••••••••••4f2a', keyUpdated: '2026-10-02' },
  { id: 'Provider B', kind: 'Card gateway', status: ['Connected', 'Test mode'], pub: 'pk_test_••••••••••••91c0', keyUpdated: '2026-11-18' },
  { id: 'Provider C', kind: 'Bank transfer and invoicing', status: ['Not configured'] },
];
const PSTATUS_TONE: Record<ProvStatus, 'success' | 'neutral' | 'warning' | 'brand'> = { Connected: 'success', 'Not configured': 'neutral', 'Test mode': 'warning', 'Live mode': 'brand' };
type Payment = { provider: string; methods: string[]; curs: string[]; cur: string; success: string; failure: string; refundDays: string; partial: boolean; feeOnRefund: string; notifyFail: boolean; notifyRefund: boolean; notifyDispute: boolean };
const PAYMENT0: Payment = { provider: 'Provider A', methods: ['Card', 'Digital wallet', 'Bank transfer', 'Invoice'], curs: ['USD', 'EUR', 'GBP'], cur: 'USD', success: 'https://vcs.example/checkout/success', failure: 'https://vcs.example/checkout/failed', refundDays: '7', partial: true, feeOnRefund: 'Platform', notifyFail: true, notifyRefund: true, notifyDispute: true };
export function PaymentSettings() {
  const f = useSettingsForm<Payment>('payment', PAYMENT0, { provider: { label: 'Payment provider', critical: true }, methods: { label: 'Enabled payment methods', critical: true }, curs: { label: 'Supported currencies', critical: true }, cur: { label: 'Default currency', critical: true }, success: { label: 'Payment success redirect' }, failure: { label: 'Payment failure redirect' }, refundDays: { label: 'Refund request window', fmt: (v) => `${v} days`, critical: true }, partial: { label: 'Partial refunds', critical: true }, feeOnRefund: { label: 'Processing fee on refunds' }, notifyFail: { label: 'Notify on failed payments' }, notifyRefund: { label: 'Notify on refund requests' }, notifyDispute: { label: 'Notify on chargebacks' } });
  const { logAudit } = useFin();
  const { toast } = useAdmin();
  const [touched, setTouched] = useState(false);
  const [replace, setReplace] = useState<string | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const { rdialog } = useFinNav();
  useEffect(() => { if (rdialog === 'review') f.set({ refundDays: '14', partial: false }); if (rdialog === 'unconfigured') f.set({ provider: 'Provider C' }); }, []);
  const x = f.draft;
  const prov = PROVIDERS.find((p) => p.id === x.provider)!;
  const url = (s: string) => (/^https:\/\/[^\s]+\.[^\s]+/.test(s) ? '' : 'Enter a full https:// address');
  const err = { provider: prov.status.includes('Not configured') ? `${prov.id} is not configured. Add its credentials before making it the active provider.` : '', methods: !x.methods.length ? 'Enable at least one payment method' : '', cur: !x.curs.includes(x.cur) ? 'The default currency must be supported' : '', success: url(x.success), failure: url(x.failure), refundDays: !(Number(x.refundDays) >= 0 && Number(x.refundDays) <= 60) ? 'Between 0 and 60 days' : '' };
  const E = (k: keyof typeof err) => (touched && err[k] ? err[k] : undefined);
  const unsupported = x.curs.filter((c) => !PROVIDER_CURS[x.provider]?.includes(c));
  return (
    <PageState section="set-payment" title="Payment Settings" desc="Payment provider, methods, currencies, redirects and refund policy. No gateway is connected in this prototype.">
      <div className="mb-4"><Alert tone="info" title="Credentials are never shown">Keys are stored by the payment service and appear here only as masked placeholders. Replacing a key never reveals the old or new value.</Alert></div>
      <div className="space-y-5">
        <Section title="Payment provider" desc="Choose the provider that processes checkout payments.">
          <fieldset><legend className="sr-only">Active payment provider</legend>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">{PROVIDERS.map((p) => { const on = x.provider === p.id; return (
              <label key={p.id} className={cx('flex cursor-pointer flex-col rounded-card border p-4', on ? 'border-brand ring-1 ring-brand bg-brand-50/40' : 'border-line hover:bg-surface-2')}>
                <span className="flex items-center gap-2"><input type="radio" name="ps-prov" checked={on} onChange={() => f.set({ provider: p.id })} className="accent-[var(--color-brand,#0D9488)]" /><span className="font-semibold">{p.id}</span></span>
                <span className="mt-0.5 text-[13px] text-ink-3">{p.kind}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">{p.status.map((s) => <Badge key={s} tone={PSTATUS_TONE[s]} dot>{s}</Badge>)}</span>
                <span className="mt-2 text-[12px] text-ink-3">Currencies: {PROVIDER_CURS[p.id].join(', ')}</span>
              </label>); })}</div></fieldset>
          {E('provider') && <div className="mt-3"><Alert tone="error" title="Payment provider not configured">{err.provider}</Alert></div>}
          {!E('provider') && prov.status.includes('Not configured') && <div className="mt-3"><Alert tone="warning" title="Payment provider not configured">{`${prov.id} has no credentials yet. Checkout cannot use it until it is configured.`}</Alert></div>}
          {prov.status.includes('Test mode') && <div className="mt-3"><Alert tone="warning" title="Test mode">Payments through this provider would be test transactions only. Switch the provider to live mode before using it for real customers.</Alert></div>}
        </Section>
        <Section title="Integration status" desc="Masked placeholders only.">
          <div className="relative overflow-x-auto"><table className="w-full min-w-[640px] text-[13px]"><thead className="border-b border-line"><tr>{['Provider', 'Status', 'Publishable key', 'Secret key', ''].map((h, i) => <th key={i} scope="col" className="py-2 pe-3 text-start font-semibold text-ink-3">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{PROVIDERS.map((p) => (
              <tr key={p.id}><td className="py-2.5 pe-3 font-medium">{p.id}</td><td className="pe-3"><span className="flex flex-wrap gap-1">{p.status.map((s) => <Badge key={s} tone={PSTATUS_TONE[s]}>{s}</Badge>)}</span></td>
                <td className="pe-3 font-mono text-[12px]">{p.pub ?? <span className="font-sans text-ink-3">Not set</span>}</td>
                <td className="pe-3"><span className="flex items-center gap-1.5 font-mono text-[12px]"><Icon name="lock" size={12} className="text-ink-3" />{p.pub ? '••••••••••••••••' : <span className="font-sans text-ink-3">Not set</span>}</span>{(keys[p.id] || p.keyUpdated) && <span className="block text-[11px] text-ink-3">Updated {keys[p.id] ?? new Date(`${p.keyUpdated}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>}</td>
                <td className="text-end"><Button size="sm" variant="outline" leftIcon="key" onClick={() => setReplace(p.id)}>{p.pub ? 'Replace keys' : 'Add keys'}</Button></td></tr>))}</tbody></table></div>
        </Section>
        <Section title="Methods and currencies"><Row>
          <fieldset><legend className="mb-2 text-[13px] font-medium">Enabled payment methods</legend><div className="flex flex-col items-start gap-2">{['Card', 'Digital wallet', 'Bank transfer', 'Invoice'].map((m) => <Checkbox key={m} checked={x.methods.includes(m)} onChange={(c) => f.set({ methods: c ? [...x.methods, m] : x.methods.filter((y) => y !== m) })} label={m} description={m === 'Invoice' ? 'Corporate customers only' : undefined} />)}</div>{E('methods') && <p className="mt-1 text-[13px] text-error-700" role="alert">{err.methods}</p>}</fieldset>
          <div className="space-y-4">
            <Field label="Supported currencies" htmlFor="ps-cs"><MultiSelect id="ps-cs" value={x.curs} onChange={(curs) => f.set({ curs })} options={CUR_ALL.map((c) => ({ value: c, label: c, hint: PROVIDER_CURS[x.provider]?.includes(c) ? undefined : `Not supported by ${x.provider}` }))} /></Field>
            <Field label="Default currency" htmlFor="ps-c" error={E('cur')}><Select id="ps-c" value={x.cur} invalid={!!E('cur')} onChange={(cur) => f.set({ cur })} options={x.curs.map((c) => ({ value: c, label: c }))} /></Field>
          </div>
          {unsupported.length > 0 && <div className="md:col-span-2"><Alert tone="warning" title="Currency not supported by provider">{`${x.provider} does not support ${unsupported.join(', ')}. Those currencies will not be offered at checkout.`}</Alert></div>}
        </Row></Section>
        <Section title="Redirects"><Row>
          <Field label="Payment success redirect" htmlFor="ps-s" error={E('success')}><TextInput id="ps-s" value={x.success} invalid={!!E('success')} onChange={(e) => f.set({ success: e.target.value })} /></Field>
          <Field label="Payment failure redirect" htmlFor="ps-f" error={E('failure')}><TextInput id="ps-f" value={x.failure} invalid={!!E('failure')} onChange={(e) => f.set({ failure: e.target.value })} /></Field>
        </Row></Section>
        <Section title="Refund policy"><Row>
          <Field label="Refund request window (days)" htmlFor="ps-r" error={E('refundDays')} hint="Days after purchase a customer can request a refund."><TextInput id="ps-r" type="number" value={x.refundDays} invalid={!!E('refundDays')} onChange={(e) => f.set({ refundDays: e.target.value })} className="max-w-[160px]" /></Field>
          <Field label="Processing fee on refunds" htmlFor="ps-fee"><Select id="ps-fee" value={x.feeOnRefund} onChange={(feeOnRefund) => f.set({ feeOnRefund })} options={[{ value: 'Platform', label: 'Absorbed by the platform' }, { value: 'Academy', label: 'Deducted from Academy earnings' }]} /></Field>
          <div className="md:col-span-2"><Toggle checked={x.partial} onChange={(partial) => f.set({ partial })} label="Allow partial refunds" description="Admins can refund part of a transaction, for example unused seats." /></div>
        </Row></Section>
        <Section title="Payment notifications"><div className="space-y-3">
          <Toggle checked={x.notifyFail} onChange={(notifyFail) => f.set({ notifyFail })} label="Failed payments" description="Alert finance admins when the failure rate rises above normal." />
          <Toggle checked={x.notifyRefund} onChange={(notifyRefund) => f.set({ notifyRefund })} label="Refund requests" />
          <Toggle checked={x.notifyDispute} onChange={(notifyDispute) => f.set({ notifyDispute })} label="Chargebacks and disputes" />
        </div></Section>
      </div>
      <SaveFlow autoReview={rdialog === 'review'} area="Payment settings" module="Settings" form={f} errors={Object.values(err).filter(Boolean).length} onTouched={() => setTouched(true)} critical="Payment settings affect checkout for every customer. Completed transactions and refunds are not changed." />
      {replace && <ReplaceKeys provider={replace} onClose={() => setReplace(null)} onDone={() => { const when = new Date(2026, 11, 18).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); setKeys({ ...keys, [replace]: `${when} (pending verification)` }); logAudit({ action: 'Replaced API credentials', module: 'Settings', target: `Payment settings · ${replace}`, result: 'Success', desc: 'Credentials replaced. Values are never recorded or displayed.', reason: 'Credential rotation' }); toast({ tone: 'success', title: `${replace} keys replaced`, body: `The new values are hidden. ${PROTO}` }); setReplace(null); }} />}
    </PageState>
  );
}
function ReplaceKeys({ provider, onClose, onDone }: { provider: string; onClose: () => void; onDone: () => void }) {
  const [pub, setPub] = useState(''); const [sec, setSec] = useState(''); const [ok, setOk] = useState(false); const [touched, setTouched] = useState(false); const [busy, setBusy] = useState(false);
  const err = !pub.trim() || !sec.trim() ? 'Enter both keys' : !ok ? 'Confirm the change' : '';
  return (
    <Modal open onClose={onClose} icon="key" tone="warning" title={`Replace ${provider} keys`} description="Keys are hidden as you type and are never shown again."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={async () => { if (err) { setTouched(true); return; } setBusy(true); await new Promise((r) => setTimeout(r, 700)); setBusy(false); onDone(); }}>Replace keys</Button></>}>
      <div className="space-y-4">
        <Alert tone="info" title="Prototype">Nothing is sent to {provider}. Do not paste real credentials into this prototype.</Alert>
        <Field label="Publishable key" htmlFor="rk-p" required><TextInput id="rk-p" type="password" autoComplete="off" value={pub} onChange={(e) => setPub(e.target.value)} placeholder="••••••••••••" /></Field>
        <Field label="Secret key" htmlFor="rk-s" required hint="Stored by the payment service. It cannot be viewed after saving."><TextInput id="rk-s" type="password" autoComplete="off" value={sec} onChange={(e) => setSec(e.target.value)} placeholder="••••••••••••" /></Field>
        <Checkbox checked={ok} onChange={setOk} label="Replace the current keys" description="The current keys stop working once the provider confirms the new ones." />
        {touched && err && <p className="text-[13px] text-error-700" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}

/* ================= Screen 23 — subscription & pricing ================= */
type Pricing = { trial: boolean; trialDays: string; upgrade: string; downgrade: string; cancel: string };
const PRICING0: Pricing = { trial: true, trialDays: '14', upgrade: 'immediate', downgrade: 'renewal', cancel: 'period-end' };
const POLICY_LABEL: Record<string, string> = { immediate: 'Immediately, prorated', renewal: 'At next renewal', 'period-end': 'At the end of the paid period', 'immediate-refund': 'Immediately with prorated refund' };
export function PricingSettings() {
  const { plans, setPlans, logAudit } = useFin();
  const { toast, dataMode } = useAdmin();
  const f = useSettingsForm<Pricing>('pricing', PRICING0, { trial: { label: 'Free trial' }, trialDays: { label: 'Trial length', fmt: (v) => `${v} days` }, upgrade: { label: 'Upgrade policy', fmt: (v) => POLICY_LABEL[v] }, downgrade: { label: 'Downgrade policy', fmt: (v) => POLICY_LABEL[v] }, cancel: { label: 'Cancellation policy', fmt: (v) => POLICY_LABEL[v] } });
  const [touched, setTouched] = useState(false);
  const [edit, setEdit] = useState<Plan | 'new' | null>(null);
  const x = f.draft;
  const err = { trialDays: x.trial && !(Number(x.trialDays) >= 1 && Number(x.trialDays) <= 90) ? 'Between 1 and 90 days' : '' };
  const list = dataMode === 'empty' ? [] : plans;
  return (
    <PageState section="set-pricing" title="Subscription & Pricing Settings" desc="Platform subscription plans for Academies and corporate customers.">
      <div className="mb-4"><Alert tone="info" title="Platform plans are not exam product prices">These plans are what Academies and corporate customers pay to use the platform. Exam product prices are set by each Academy in their own catalogue and are not managed here.</Alert></div>
      <div className="space-y-5">
        <Section title="Subscription plans" actions={<Button size="sm" leftIcon="plus" onClick={() => setEdit('new')}>Add plan</Button>}>
          {!list.length ? <EmptyState compact icon="tags" title="No plans yet" body="Add the first platform plan." /> : <>
            <div className="relative hidden overflow-x-auto md:block"><table className="w-full min-w-[900px] text-[13px]">
              <thead className="border-b border-line"><tr>{['Plan', 'For', 'Price', 'Billing cycle', 'Usage limits', 'Subscribers', 'Availability', 'Status', ''].map((h, i) => <th key={i} scope="col" className="whitespace-nowrap py-2 pe-3 text-start font-semibold text-ink-3">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{list.map((p) => (
                <tr key={p.id} className="align-top"><td className="max-w-[260px] py-2.5 pe-3"><span className="font-medium">{p.name}</span><span className="block text-[12px] text-ink-3">{p.desc}</span><span className="mt-1 block text-[12px] text-ink-2">{p.features.join(' · ')}</span></td>
                  <td className="pe-3 py-2.5">{p.audience}</td><td className="whitespace-nowrap pe-3 py-2.5 font-semibold tabular">{p.price === 0 ? (p.status === 'Draft' ? 'Custom' : 'Free') : money(p.price, 'USD')}</td><td className="pe-3 py-2.5">{p.cycle}</td><td className="pe-3 py-2.5 text-ink-2">{p.limits}</td><td className="pe-3 py-2.5 tabular">{p.subscribers}</td>
                  <td className="pe-3 py-2.5">{p.available ? <Badge tone="success">On sale</Badge> : <Badge tone="neutral">Hidden</Badge>}</td><td className="pe-3 py-2.5"><Badge tone={p.status === 'Active' ? 'success' : p.status === 'Draft' ? 'info' : 'neutral'} dot>{p.status}</Badge></td>
                  <td className="py-2"><Button size="sm" variant="ghost" onClick={() => setEdit(p)}>Edit</Button></td></tr>))}</tbody></table></div>
            <ul className="divide-y divide-line md:hidden">{list.map((p) => <li key={p.id} className="py-3"><span className="flex items-center justify-between gap-2"><span className="font-medium">{p.name}</span><Badge tone={p.status === 'Active' ? 'success' : 'info'} dot>{p.status}</Badge></span><span className="text-[13px] text-ink-2">{p.price ? money(p.price, 'USD') : 'Free'} · {p.cycle} · {p.subscribers} subscribers</span><Button size="sm" variant="ghost" className="mt-1" onClick={() => setEdit(p)}>Edit</Button></li>)}</ul>
          </>}
          <p className="mt-3 text-[12px] text-ink-3">Plan prices are in USD. Billing is not connected in this prototype.</p>
        </Section>
        <Section title="Free trial"><div className="space-y-3">
          <Toggle checked={x.trial} onChange={(trial) => f.set({ trial })} label="Offer a free trial on paid Academy plans" />
          {x.trial && <Field label="Trial length (days)" htmlFor="pp-t" error={touched && err.trialDays ? err.trialDays : undefined}><TextInput id="pp-t" type="number" value={x.trialDays} invalid={touched && !!err.trialDays} onChange={(e) => f.set({ trialDays: e.target.value })} className="max-w-[160px]" /></Field>}
        </div></Section>
        <Section title="Plan change and cancellation policies"><div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <fieldset><legend className="mb-2 text-[13px] font-medium">Upgrade policy</legend><RadioGroup name="pp-up" value={x.upgrade} onChange={(upgrade) => f.set({ upgrade })} options={[{ value: 'immediate', label: POLICY_LABEL.immediate }, { value: 'renewal', label: POLICY_LABEL.renewal }]} /></fieldset>
          <fieldset><legend className="mb-2 text-[13px] font-medium">Downgrade policy</legend><RadioGroup name="pp-down" value={x.downgrade} onChange={(downgrade) => f.set({ downgrade })} options={[{ value: 'immediate', label: POLICY_LABEL.immediate }, { value: 'renewal', label: POLICY_LABEL.renewal }]} /></fieldset>
          <fieldset><legend className="mb-2 text-[13px] font-medium">Cancellation policy</legend><RadioGroup name="pp-cancel" value={x.cancel} onChange={(cancel) => f.set({ cancel })} options={[{ value: 'period-end', label: POLICY_LABEL['period-end'] }, { value: 'immediate-refund', label: POLICY_LABEL['immediate-refund'] }]} /></fieldset>
        </div></Section>
      </div>
      <SaveFlow area="Subscription policies" module="Settings" form={f} errors={Object.values(err).filter(Boolean).length} onTouched={() => setTouched(true)} critical="" />
      {edit && <PlanDialog plan={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSave={(p, reason) => {
        const old = plans.find((y) => y.id === p.id);
        setPlans((ps) => (old ? ps.map((y) => (y.id === p.id ? p : y)) : [...ps, p]));
        logAudit({ action: old ? 'Updated subscription plan' : 'Created subscription plan', module: 'Settings', target: `${p.id} ${p.name}`, result: 'Success', desc: old && old.price !== p.price ? 'Price change applies to new subscriptions and renewals.' : 'Plan saved.', before: old ? `${money(old.price, 'USD')} ${old.cycle} · ${old.status}` : undefined, after: `${money(p.price, 'USD')} ${p.cycle} · ${p.status}`, reason: reason || undefined });
        toast({ tone: 'success', title: `${p.name} saved`, body: old && old.price !== p.price ? 'Existing subscribers keep their current price until renewal.' : PROTO }); setEdit(null);
      }} />}
    </PageState>
  );
}
function PlanDialog({ plan, onClose, onSave }: { plan?: Plan; onClose: () => void; onSave: (p: Plan, reason: string) => void }) {
  const [p, setP] = useState({ name: plan?.name ?? '', desc: plan?.desc ?? '', audience: plan?.audience ?? 'Academy', price: String(plan?.price ?? ''), cycle: plan?.cycle ?? 'Monthly', features: plan?.features.join('\n') ?? '', limits: plan?.limits ?? '', status: plan?.status ?? 'Draft', available: plan?.available ?? false });
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const priceChanged = !!plan && Number(p.price) !== plan.price;
  const err = { name: p.name.trim().length < 3 ? 'Enter a plan name' : '', price: !(Number(p.price) >= 0) || p.price.trim() === '' ? 'Enter a price (0 for free)' : '', features: !p.features.trim() ? 'List at least one feature' : '', reason: priceChanged && reason.trim().length < 10 ? 'A price change needs a reason (at least 10 characters)' : '', available: p.available && p.status !== 'Active' ? 'Only active plans can be on sale' : '' };
  const E = (k: keyof typeof err) => (touched && err[k] ? err[k] : undefined);
  return (
    <Modal open onClose={onClose} size="lg" icon="tags" title={plan ? `Edit ${plan.name}` : 'Add subscription plan'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { if (Object.values(err).some(Boolean)) { setTouched(true); return; } onSave({ id: plan?.id ?? `PL-${Date.now().toString().slice(-4)}`, subscribers: plan?.subscribers ?? 0, name: p.name.trim(), desc: p.desc.trim(), audience: p.audience as Plan['audience'], price: Number(p.price), cycle: p.cycle as Plan['cycle'], features: p.features.split('\n').map((s) => s.trim()).filter(Boolean), limits: p.limits.trim() || '—', status: p.status as Plan['status'], available: p.available }, reason.trim()); }}>Save plan</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Plan name" htmlFor="pd-n" required error={E('name')}><TextInput id="pd-n" value={p.name} invalid={!!E('name')} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="For" htmlFor="pd-a"><Select id="pd-a" value={p.audience} onChange={(audience) => setP({ ...p, audience: audience as Plan['audience'] })} options={[{ value: 'Academy', label: 'Academies' }, { value: 'Corporate', label: 'Corporate customers' }]} /></Field>
        <Field label="Description" htmlFor="pd-d" className="sm:col-span-2"><Textarea id="pd-d" rows={2} value={p.desc} onChange={(e) => setP({ ...p, desc: e.target.value })} /></Field>
        <Field label="Price (USD)" htmlFor="pd-p" required error={E('price')}><TextInput id="pd-p" type="number" value={p.price} invalid={!!E('price')} onChange={(e) => setP({ ...p, price: e.target.value })} /></Field>
        <Field label="Billing cycle" htmlFor="pd-c"><Select id="pd-c" value={p.cycle} onChange={(cycle) => setP({ ...p, cycle: cycle as Plan['cycle'] })} options={[{ value: 'Monthly', label: 'Monthly' }, { value: 'Annual', label: 'Annual' }]} /></Field>
        <Field label="Included features" htmlFor="pd-f" required hint="One per line." error={E('features')}><Textarea id="pd-f" rows={4} value={p.features} invalid={!!E('features')} onChange={(e) => setP({ ...p, features: e.target.value })} /></Field>
        <Field label="Usage limits" htmlFor="pd-l"><Textarea id="pd-l" rows={4} value={p.limits} onChange={(e) => setP({ ...p, limits: e.target.value })} /></Field>
        <Field label="Plan status" htmlFor="pd-s"><Select id="pd-s" value={p.status} onChange={(status) => setP({ ...p, status: status as Plan['status'] })} options={['Active', 'Draft', 'Retired'].map((s) => ({ value: s, label: s }))} /></Field>
        <div><Toggle checked={p.available} onChange={(available) => setP({ ...p, available })} label="Available for purchase" />{E('available') && <p className="mt-1 text-[13px] text-error-700" role="alert">{err.available}</p>}</div>
        {priceChanged && <div className="space-y-3 sm:col-span-2"><Alert tone="warning" title="Price change">{`${money(plan!.price, 'USD')} → ${money(Number(p.price) || 0, 'USD')}. Applies to new subscriptions and renewals; ${plan!.subscribers} existing subscriber${plan!.subscribers === 1 ? '' : 's'} keep their price until renewal.`}</Alert>
          <Field label="Reason for price change" htmlFor="pd-r" required error={E('reason')}><Textarea id="pd-r" rows={2} value={reason} invalid={!!E('reason')} onChange={(e) => setReason(e.target.value)} /></Field></div>}
      </div>
    </Modal>
  );
}

/* ================= Screen 24 — notification settings ================= */
const N_CATS: { k: string; label: string; desc: string; icon: IconName }[] = [
  { k: 'system', label: 'System alerts', desc: 'Outages, failed jobs and maintenance windows', icon: 'server' },
  { k: 'verify', label: 'Academy verification', desc: 'New applications, resubmissions and decisions', icon: 'shield-check' },
  { k: 'payment', label: 'Payments', desc: 'Failed payments, refunds and chargebacks', icon: 'credit-card' },
  { k: 'payout', label: 'Payouts', desc: 'New requests, approvals, failures and completions', icon: 'banknote' },
  { k: 'security', label: 'Security', desc: 'Sign-in failures, lockouts and settings changes', icon: 'lock' },
];
type Notify = Record<string, boolean | string>;
const NOTIFY0: Notify = { 'system.email': true, 'system.app': true, 'verify.email': true, 'verify.app': true, 'payment.email': true, 'payment.app': true, 'payout.email': true, 'payout.app': true, 'security.email': true, 'security.app': true, digest: 'daily', quiet: false };
const TEMPLATES = ['Payout approved (Academy)', 'Payout completed (Academy)', 'Refund decision (customer)', 'Verification decision (Academy)', 'Security alert (admin)', 'Payment failed (customer)'];
export function NotificationSettings() {
  const spec: Spec<Notify> = Object.fromEntries([...N_CATS.flatMap((c) => [[`${c.k}.email`, { label: `${c.label} · email` }], [`${c.k}.app`, { label: `${c.label} · in-app` }]]), ['digest', { label: 'Email digest' }], ['quiet', { label: 'Quiet hours' }]]);
  const f = useSettingsForm<Notify>('notify', NOTIFY0, spec);
  const x = f.draft;
  return (
    <PageState section="set-notify" title="Notification Settings" desc="Which events notify platform administrators, and how.">
      <div className="space-y-5">
        <Section title="Notification channels" desc="Email goes to the administrator’s account address; in-app appears in the notification bell.">
          <div className="relative overflow-x-auto"><table className="w-full min-w-[520px] text-[14px]">
            <thead className="border-b border-line"><tr><th scope="col" className="py-2 text-start text-[13px] font-semibold text-ink-3">Event category</th><th scope="col" className="w-28 py-2 text-center text-[13px] font-semibold text-ink-3">Email</th><th scope="col" className="w-28 py-2 text-center text-[13px] font-semibold text-ink-3">In-app</th></tr></thead>
            <tbody className="divide-y divide-line">{N_CATS.map((c) => (
              <tr key={c.k}><td className="py-3"><span className="flex items-start gap-2"><Icon name={c.icon} size={16} className="mt-0.5 text-ink-3" /><span><span className="font-medium">{c.label}</span><span className="block text-[12px] text-ink-3">{c.desc}</span></span></span></td>
                {(['email', 'app'] as const).map((ch) => <td key={ch} className="text-center"><span className="inline-flex"><Toggle size="sm" checked={!!x[`${c.k}.${ch}`]} onChange={(v) => f.set({ [`${c.k}.${ch}`]: v })} label={<span className="sr-only">{c.label} {ch === 'app' ? 'in-app' : 'email'}</span>} disabled={c.k === 'security' && ch === 'app'} /></span></td>)}</tr>))}</tbody></table></div>
          <p className="mt-2 text-[12px] text-ink-3">In-app security alerts are always on for administrators.</p>
        </Section>
        <Section title="Delivery"><Row>
          <Field label="Email digest" htmlFor="ns-d" hint="Non-urgent events are grouped into a digest."><Select id="ns-d" value={String(x.digest)} onChange={(digest) => f.set({ digest })} options={[{ value: 'off', label: 'Send each email immediately' }, { value: 'daily', label: 'Daily digest at 08:00' }, { value: 'weekly', label: 'Weekly digest on Monday' }]} /></Field>
          <div className="pt-6"><Toggle checked={!!x.quiet} onChange={(quiet) => f.set({ quiet })} label="Quiet hours (22:00–07:00)" description="Hold non-urgent email. Security and payout failures are always sent." /></div>
        </Row></Section>
        <Section title="Notification templates" desc="Template editing will be available in a later release.">
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{TEMPLATES.map((t) => <li key={t} className="flex items-center gap-2 rounded-control border border-dashed border-line-strong p-3 text-[13px]"><Icon name="mail" size={15} className="text-ink-3" /><span className="flex-1">{t}</span><Badge tone="neutral">Coming later</Badge></li>)}</ul>
        </Section>
      </div>
      <SaveFlow area="Notification settings" module="Settings" form={f} errors={0} onTouched={() => {}} critical="" />
    </PageState>
  );
}

/* ================= Screen 25 — security settings ================= */
type Security = { minLen: string; upper: boolean; number: boolean; symbol: boolean; expiry: string; mfa: string; timeout: string; attempts: string; lockout: string; alertNewDevice: boolean; alertSettings: boolean; alertLockout: boolean };
const SECURITY0: Security = { minLen: '12', upper: true, number: true, symbol: true, expiry: '90', mfa: 'admins', timeout: '30', attempts: '5', lockout: '15', alertNewDevice: true, alertSettings: true, alertLockout: true };
const MFA_LABEL: Record<string, string> = { all: 'Required for every user', admins: 'Required for administrators and finance roles', optional: 'Optional' };
export function SecuritySettings() {
  const f = useSettingsForm<Security>('security', SECURITY0, { minLen: { label: 'Minimum password length', fmt: (v) => `${v} characters`, critical: true }, upper: { label: 'Require uppercase letter', critical: true }, number: { label: 'Require number', critical: true }, symbol: { label: 'Require symbol', critical: true }, expiry: { label: 'Password expiry', fmt: (v) => (v === '0' ? 'Never' : `${v} days`), critical: true }, mfa: { label: 'MFA policy', fmt: (v) => MFA_LABEL[v], critical: true }, timeout: { label: 'Session timeout', fmt: (v) => `${v} minutes`, critical: true }, attempts: { label: 'Maximum login attempts', critical: true }, lockout: { label: 'Account lockout duration', fmt: (v) => `${v} minutes`, critical: true }, alertNewDevice: { label: 'Alert: new device sign-in' }, alertSettings: { label: 'Alert: critical settings changed' }, alertLockout: { label: 'Alert: account lockout' } });
  const { logAudit } = useFin();
  const { toast } = useAdmin();
  const [sessions, setSessions] = useState(ADMIN_SESSIONS);
  const [end, setEnd] = useState<(typeof ADMIN_SESSIONS)[number] | null>(null);
  const [touched, setTouched] = useState(false);
  const x = f.draft;
  const err = { minLen: !(Number(x.minLen) >= 8 && Number(x.minLen) <= 64) ? 'Between 8 and 64' : '', attempts: !(Number(x.attempts) >= 3 && Number(x.attempts) <= 10) ? 'Between 3 and 10' : '' };
  const E = (k: keyof typeof err) => (touched && err[k] ? err[k] : undefined);
  return (
    <PageState section="set-security" title="Security Settings" desc="Password, MFA, session and sign-in policies for the platform. Not enforced in this prototype.">
      <div className="space-y-5">
        <Section title="Password policy"><Row>
          <Field label="Minimum length" htmlFor="ss-l" error={E('minLen')}><TextInput id="ss-l" type="number" value={x.minLen} invalid={!!E('minLen')} onChange={(e) => f.set({ minLen: e.target.value })} className="max-w-[160px]" /></Field>
          <Field label="Password expiry" htmlFor="ss-e"><Select id="ss-e" value={x.expiry} onChange={(expiry) => f.set({ expiry })} options={[{ value: '0', label: 'Never' }, { value: '90', label: 'Every 90 days' }, { value: '180', label: 'Every 180 days' }]} /></Field>
          <div className="space-y-2 md:col-span-2"><Checkbox checked={x.upper} onChange={(upper) => f.set({ upper })} label="Require an uppercase letter" /><Checkbox checked={x.number} onChange={(number) => f.set({ number })} label="Require a number" /><Checkbox checked={x.symbol} onChange={(symbol) => f.set({ symbol })} label="Require a symbol" /></div>
        </Row></Section>
        <Section title="Multi-factor authentication"><RadioGroup name="ss-mfa" value={x.mfa} onChange={(mfa) => f.set({ mfa })} options={Object.entries(MFA_LABEL).map(([value, label]) => ({ value, label }))} />
          {x.mfa === 'optional' && <div className="mt-3"><Alert tone="warning" title="Weaker protection">Administrators with access to payouts and payment settings would be able to sign in without a second factor.</Alert></div>}</Section>
        <Section title="Sessions and sign-in"><div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="Session timeout" htmlFor="ss-t" hint="After inactivity."><Select id="ss-t" value={x.timeout} onChange={(timeout) => f.set({ timeout })} options={['15', '30', '60', '120'].map((v) => ({ value: v, label: `${v} minutes` }))} /></Field>
          <Field label="Maximum login attempts" htmlFor="ss-a" error={E('attempts')}><TextInput id="ss-a" type="number" value={x.attempts} invalid={!!E('attempts')} onChange={(e) => f.set({ attempts: e.target.value })} /></Field>
          <Field label="Account lockout duration" htmlFor="ss-lo"><Select id="ss-lo" value={x.lockout} onChange={(lockout) => f.set({ lockout })} options={['5', '15', '30', '60'].map((v) => ({ value: v, label: `${v} minutes` }))} /></Field>
        </div></Section>
        <Section title="IP restrictions" desc="Available in a later release.">
          <div className="space-y-3 opacity-70"><Toggle checked={false} onChange={() => {}} disabled label="Restrict administrator sign-in to approved IP ranges" />
            <Field label="Approved IP ranges" htmlFor="ss-ip" hint="One CIDR range per line, for example 203.0.113.0/24."><Textarea id="ss-ip" rows={2} disabled placeholder="Not available yet" /></Field></div>
        </Section>
        <Section title="Administrator sessions" desc="Signed-in platform administrators.">
          <div className="relative overflow-x-auto"><table className="w-full min-w-[720px] text-[13px]">
            <thead className="border-b border-line"><tr>{['Administrator', 'Role', 'Device', 'IP address', 'Location', 'Signed in', ''].map((h, i) => <th key={i} scope="col" className="whitespace-nowrap py-2 pe-3 text-start font-semibold text-ink-3">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{sessions.map((s) => <tr key={s.id}><td className="py-2.5 pe-3 font-medium">{s.admin}{s.current && <Badge tone="brand" className="ms-2">This session</Badge>}</td><td className="pe-3">{s.role}</td><td className="pe-3">{s.device}</td><td className="pe-3 font-mono text-[12px]">{s.ip}</td><td className="pe-3">{s.location}</td><td className="whitespace-nowrap pe-3 tabular">{fmtDT(s.started)}</td><td className="text-end">{!s.current && <Button size="sm" variant="ghost" onClick={() => setEnd(s)}>End session</Button>}</td></tr>)}</tbody></table></div>
        </Section>
        <Section title="Security alerts"><div className="space-y-3">
          <Toggle checked={x.alertNewDevice} onChange={(alertNewDevice) => f.set({ alertNewDevice })} label="Sign-in from a new device" />
          <Toggle checked={x.alertSettings} onChange={(alertSettings) => f.set({ alertSettings })} label="Payment, commission or security settings changed" />
          <Toggle checked={x.alertLockout} onChange={(alertLockout) => f.set({ alertLockout })} label="Account locked after failed sign-ins" />
        </div></Section>
      </div>
      <SaveFlow area="Security settings" module="Security" form={f} errors={Object.values(err).filter(Boolean).length} onTouched={() => setTouched(true)} critical="Security policies apply to every administrator at their next sign-in. In this prototype nothing is enforced." />
      <ConfirmDialog open={!!end} onClose={() => setEnd(null)} title={`End ${end?.admin}’s session?`} icon="lock" tone="warning" destructive confirmLabel="End session" reason="required" reasonLabel="Reason"
        body={<>{end?.device} · {end?.location}</>} consequences={['The administrator is signed out and must sign in again.', 'Recorded in the audit log.']} onConfirm={(reason) => { setSessions((ss) => ss.filter((s) => s.id !== end!.id)); logAudit({ action: 'Ended admin session', module: 'Security', target: end!.admin, result: 'Success', desc: `${end!.device} session ended.`, reason }); toast({ tone: 'success', title: 'Session ended', body: PROTO }); setEnd(null); }} />
    </PageState>
  );
}

/* ================= Screen 26 — audit logs ================= */
type AK = 'id' | 'at' | 'admin' | 'module';
const RESULT_TONE = { Success: 'success', Failed: 'error', Denied: 'warning' } as const;
export function AuditLogs() {
  const { audit } = useFin();
  const { dataMode } = useAdmin();
  const { goFin, rid } = useFinNav();
  const [q, setQ] = useState('');
  const [f, setF] = useState({ admin: '', module: '', action: '', result: '', range: 'all' });
  const [sort, setSort] = useState<Sort<AK>>({ k: 'at', d: -1 });
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<AuditEvent | null>(rid ? audit.find((a) => a.id === rid) ?? null : null);
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const loading = useLoading('audit');
  useEffect(() => setPage(1), [q, f]);
  const all = dataMode === 'empty' ? [] : audit;
  const opts = (k: 'admin' | 'module' | 'action') => [...new Set(all.map((a) => a[k]))].sort().map((v) => ({ value: v, label: v }));
  const R = f.range === 'all' ? { from: '0', to: '9' } : PERIODS[f.range as PeriodKey];
  const rows = useMemo(() => all.filter((a) => (!q.trim() || `${a.id} ${a.admin} ${a.action} ${a.target}`.toLowerCase().includes(q.trim().toLowerCase())) && (!f.admin || a.admin === f.admin) && (!f.module || a.module === f.module) && (!f.action || a.action === f.action) && (!f.result || a.result === f.result) && a.at.slice(0, 10) >= R.from && a.at.slice(0, 10) <= R.to).sort(cmp((a) => a[sort.k], sort.d)), [all, q, f, sort]);
  const fc = Object.entries(f).filter(([k, v]) => (k === 'range' ? v !== 'all' : v)).length;
  return (
    <>
      <AdminHeader title="Audit Logs" description="Read-only record of administrator actions. Entries cannot be edited or deleted." actions={<Button variant="outline" leftIcon="download" onClick={() => setDoc({ title: 'Audit log export', period: f.range === 'all' ? 'All dates' : PERIODS[f.range as PeriodKey].label, filters: Object.entries(f).filter(([k, v]) => v && !(k === 'range' && v === 'all')).map(([k, v]) => `${k}: ${v}`), summary: [{ k: 'Events', v: String(rows.length) }, { k: 'Failed', v: String(rows.filter((r) => r.result === 'Failed').length) }, { k: 'Denied', v: String(rows.filter((r) => r.result === 'Denied').length) }, { k: 'Administrators', v: String(new Set(rows.map((r) => r.admin)).size) }], head: ['Event', 'Administrator', 'Action', 'Module', 'Target', 'Time', 'IP', 'Result'], rows: rows.map((a) => [a.id, a.admin, a.action, a.module, a.target, fmtDT(a.at), a.ip, a.result]), note: 'IP addresses are masked.' })}>Export</Button>} />
      <SetTabs value="set-audit" />
      <div className="mb-4 flex items-center gap-2 rounded-card border border-line bg-surface-2 px-4 py-2.5 text-[13px] text-ink-2"><Icon name="lock" size={15} className="text-ink-3" />Immutable log · entries are append-only and visible to platform administrators only.</div>
      <section className="rounded-card border border-line bg-surface shadow-card">
        <div className="grid grid-cols-1 gap-3 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <div className="sm:col-span-2 lg:col-span-3 2xl:col-span-1 2xl:self-end"><SearchField value={q} onChange={setQ} placeholder="Search event, admin or target" /></div>
          <Field label="Administrator" htmlFor="al-a"><Select id="al-a" value={f.admin} onChange={(admin) => setF({ ...f, admin })} options={[{ value: '', label: 'All administrators' }, ...opts('admin')]} /></Field>
          <Field label="Module" htmlFor="al-m"><Select id="al-m" value={f.module} onChange={(module) => setF({ ...f, module })} options={[{ value: '', label: 'All modules' }, ...opts('module')]} /></Field>
          <Field label="Action" htmlFor="al-ac"><Select id="al-ac" value={f.action} onChange={(action) => setF({ ...f, action })} options={[{ value: '', label: 'All actions' }, ...opts('action')]} /></Field>
          <Field label="Date" htmlFor="al-d"><Select id="al-d" value={f.range} onChange={(range) => setF({ ...f, range })} options={[{ value: 'all', label: 'Any date' }, ...(Object.keys(PERIODS) as PeriodKey[]).map((k) => ({ value: k, label: PERIODS[k].label }))]} /></Field>
          <Field label="Result" htmlFor="al-r"><Select id="al-r" value={f.result} onChange={(result) => setF({ ...f, result })} options={[{ value: '', label: 'All results' }, ...['Success', 'Failed', 'Denied'].map((v) => ({ value: v, label: v }))]} /></Field>
        </div>
        {dataMode === 'error' ? <LoadError what="audit logs" onRetry={() => goFin('set-audit')} /> : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="clipboard" title="No audit events yet" body="Administrator actions appear here as they happen." />
          : !rows.length ? <NoResults q={q} filtered={fc > 0} onClear={() => { setQ(''); setF({ admin: '', module: '', action: '', result: '', range: 'all' }); }} />
          : <>
            <div className="relative hidden overflow-x-auto md:block"><table className="w-full min-w-[1080px]">
              <thead className="border-b border-line bg-surface-2"><tr><SortTh k="id" label="Event ID" sort={sort} setSort={setSort} /><SortTh k="admin" label="Administrator" sort={sort} setSort={setSort} /><SortTh label="Action" sort={sort} setSort={setSort} /><SortTh k="module" label="Module" sort={sort} setSort={setSort} /><SortTh label="Target" sort={sort} setSort={setSort} /><SortTh k="at" label="Timestamp" sort={sort} setSort={setSort} /><SortTh label="IP address" sort={sort} setSort={setSort} /><SortTh label="Result" sort={sort} setSort={setSort} /></tr></thead>
              <tbody className="divide-y divide-line">{rows.slice((page - 1) * 15, page * 15).map((a) => (
                <tr key={a.id} className={cx('cursor-pointer hover:bg-surface-2', sel?.id === a.id && 'bg-brand-50/50')} onClick={() => setSel(a)}>
                  <td className="px-3 py-2.5"><button onClick={(e) => { e.stopPropagation(); setSel(a); }} className={cx('font-mono text-[12px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{a.id}</button></td>
                  <td className="whitespace-nowrap px-3 text-[13px]">{a.admin}</td><td className="px-3 text-[13px] font-medium">{a.action}</td><td className="px-3 text-[13px]">{a.module}</td><td className="max-w-[260px] truncate px-3 text-[13px] text-ink-2" title={a.target}>{a.target}</td>
                  <td className="whitespace-nowrap px-3 text-[13px] tabular">{fmtDT(a.at)}</td><td className="px-3 font-mono text-[12px] text-ink-3">{a.ip}</td><td className="px-3"><Badge tone={RESULT_TONE[a.result]} dot>{a.result}</Badge></td>
                </tr>))}</tbody></table></div>
            <ul className="divide-y divide-line md:hidden">{rows.slice((page - 1) * 15, page * 15).map((a) => <li key={a.id}><button onClick={() => setSel(a)} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}><span className="flex items-center justify-between"><span className="font-mono text-[12px] text-ink-3">{a.id}</span><Badge tone={RESULT_TONE[a.result]} dot>{a.result}</Badge></span><span className="mt-1 block text-[14px] font-medium">{a.action}</span><span className="block truncate text-[13px] text-ink-2">{a.target}</span><span className="text-[12px] text-ink-3">{a.admin} · {fmtDT(a.at)}</span></button></li>)}</ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 15))} onPage={setPage} total={rows.length} pageSize={15} /></div>
          </>}
      </section>
      <Drawer open={!!sel} onClose={() => setSel(null)} title={sel?.action ?? ''} description={sel ? `${sel.id} · ${sel.module}` : ''} width="max-w-lg" footer={<Button variant="outline" onClick={() => setSel(null)}>Close</Button>}>
        {sel && <div className="space-y-5">
          <div className="flex items-center gap-2"><Badge tone={RESULT_TONE[sel.result]} dot>{sel.result}</Badge><span className="flex items-center gap-1 text-[12px] text-ink-3"><Icon name="lock" size={12} />Read-only</span></div>
          <p className="text-[14px]">{sel.desc}</p>
          <DL cols={1} rows={[['Actor', sel.admin], ['Timestamp', fmtDT(sel.at)], ['IP address', <span className="font-mono text-[13px]">{sel.ip}</span>], ['Module', sel.module], ['Related record', sel.target], ...(sel.reason ? [['Reason', sel.reason] as [string, string]] : [])]} />
          {(sel.before || sel.after) && <div><h3 className="mb-2 text-[13px] font-semibold">Change</h3><div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><div className="rounded-control border border-line bg-surface-2 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Before</p><p className="mt-1 text-[13px]">{sel.before ?? '—'}</p></div><div className="rounded-control border border-brand/30 bg-brand-50/50 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">After</p><p className="mt-1 text-[13px] font-medium">{sel.after ?? '—'}</p></div></div></div>}
          {sel.at.slice(0, 10) === TODAY && sel.admin !== 'System' && <p className="text-[12px] text-ink-3">Recorded during this session.</p>}
        </div>}
      </Drawer>
      {doc && <ReportPreview doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}
