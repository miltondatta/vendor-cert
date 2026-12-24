/* VCS · M5 · Module B — Industry & Certification Taxonomy Management.
   One flat, parent-linked item model (industry → category → subcategory → certification domain) so new levels or
   industries never need a redesign. Items are activated/deactivated, never cascade-deleted; historical references stay. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, Field, Menu, Modal, Pagination, RadioGroup, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, LoadError, NoResults, Panel, TableSkeleton, useAdmin, useLoading } from '@/features/admin/core/kit';
import { ADMIN, fmtD } from '@/data/domain/admin';
import { HBarList } from '@/features/admin/core/charts';
import { KpiTile, ModuleTabs, PROTO_NOTE, SortTh, TaxStatusBadge, cmp, useOps, useOpsNav, type Sort } from '@/features/admin/operations/kit';
import { KIND_LABEL, KIND_PLURAL, REVIEWERS, type TaxChange, type TaxItem, type TaxKind } from '@/data/domain/adminOperations';

type View = 'home' | 'industries' | 'categories' | 'subcategories' | 'domains' | 'explorer' | 'history';
const KIND_ICON: Record<TaxKind, IconName> = { industry: 'building', category: 'folder', subcategory: 'layers', domain: 'target' };
const ICONS: IconName[] = ['cpu', 'heart', 'wrench', 'calculator', 'target', 'grad-cap', 'briefcase', 'hardhat', 'plane', 'scale', 'shield', 'layers', 'globe', 'book', 'chart', 'folder'];
const now = () => { const d = new Date(); return `2026-12-18T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/* ---------------- tree helpers (work at any depth) ---------------- */
export const kidsOf = (tax: TaxItem[], id: string | null) => tax.filter((t) => t.parentId === id).sort((a, b) => a.order - b.order);
export const pathOf = (tax: TaxItem[], id: string): TaxItem[] => { const out: TaxItem[] = []; let cur = tax.find((t) => t.id === id); while (cur) { out.unshift(cur); cur = cur.parentId ? tax.find((t) => t.id === cur!.parentId) : undefined; } return out; };
const descOf = (tax: TaxItem[], id: string): TaxItem[] => kidsOf(tax, id).flatMap((k) => [k, ...descOf(tax, k.id)]);
const pathText = (tax: TaxItem[], id: string) => pathOf(tax, id).map((t) => t.name).join(' → ');
const inactiveAncestor = (tax: TaxItem[], it: TaxItem) => pathOf(tax, it.id).slice(0, -1).find((p) => p.status === 'Inactive');

function TaxTabs({ value }: { value: View }) {
  const { goOps } = useOpsNav();
  return <ModuleTabs label="Industry and taxonomy" value={value} onChange={(v) => goOps('taxonomy', v)} tabs={[
    { value: 'home', label: 'Overview', icon: 'dashboard' }, { value: 'industries', label: 'Industries', icon: 'building' }, { value: 'categories', label: 'Categories', icon: 'folder' },
    { value: 'subcategories', label: 'Subcategories', icon: 'layers' }, { value: 'domains', label: 'Certification domains', icon: 'target' }, { value: 'explorer', label: 'Hierarchy explorer', icon: 'list' }, { value: 'history', label: 'Change history', icon: 'clock' }]} />;
}
const Header = ({ actions }: { actions?: ReactNode }) => <AdminHeader title="Industry & Taxonomy" meta={<Badge tone="warning">Demonstration data</Badge>} description="The classification Academies choose from when they register and create products, and candidates browse in the marketplace. Items are deactivated, never deleted." actions={actions} />;

/* ---------------- shared actions: status change + reorder ---------------- */
export function useTaxActions() {
  const { tax, setTax, logTax } = useOps();
  const { toast } = useAdmin();
  const [pending, setPending] = useState<TaxItem | null>(null);
  const move = (it: TaxItem, dir: -1 | 1) => {
    const sib = kidsOf(tax, it.parentId).filter((s) => s.kind === it.kind); const i = sib.findIndex((s) => s.id === it.id); const j = i + dir;
    if (j < 0 || j >= sib.length) return;
    const other = sib[j];
    setTax((ts) => ts.map((t) => (t.id === it.id ? { ...t, order: other.order, updated: '2026-12-18', updatedBy: ADMIN.name } : t.id === other.id ? { ...t, order: it.order } : t)));
    logTax({ action: 'Reordered', itemId: it.id, kind: it.kind, name: it.name, field: 'Display order', before: String(it.order), after: String(other.order) });
    toast({ tone: 'success', title: `${it.name} moved ${dir < 0 ? 'up' : 'down'}`, body: PROTO_NOTE });
  };
  const canMove = (it: TaxItem, dir: -1 | 1) => { const sib = kidsOf(tax, it.parentId).filter((s) => s.kind === it.kind); const i = sib.findIndex((s) => s.id === it.id); return dir < 0 ? i > 0 : i < sib.length - 1; };
  const dialog = pending && <StatusDialog it={pending} onClose={() => setPending(null)} />;
  return { move, canMove, askStatus: setPending, statusDialog: dialog };
}
function StatusDialog({ it, onClose }: { it: TaxItem; onClose: () => void }) {
  const { tax, setTax, logTax } = useOps();
  const { toast } = useAdmin();
  const activating = it.status === 'Inactive';
  const desc = descOf(tax, it.id);
  const activeDesc = desc.filter((d) => d.status === 'Active');
  const products = it.products + desc.reduce((a, d) => a + d.products, 0);
  const inUse = products > 0 || it.academies > 0;
  const blockedBy = activating ? inactiveAncestor(tax, it) : undefined;
  const apply = (reason: string) => {
    setTax((ts) => ts.map((t) => (t.id === it.id ? { ...t, status: activating ? 'Active' : 'Inactive', updated: '2026-12-18', updatedBy: ADMIN.name } : t)));
    logTax({ action: activating ? 'Activated' : 'Deactivated', itemId: it.id, kind: it.kind, name: it.name, field: 'Status', before: it.status, after: activating ? 'Active' : `Inactive${reason ? ` — “${reason}”` : ''}` });
    toast({ tone: 'success', title: `${it.name} ${activating ? 'activated' : 'deactivated'}`, body: PROTO_NOTE });
    onClose();
  };
  if (activating) return <ConfirmDialog open onClose={onClose} title={`Activate ${it.name}?`} icon="check-circle" tone="success" confirmLabel="Activate" reason="optional" reasonLabel="Note"
    body={<>{KIND_LABEL[it.kind]} · {pathText(tax, it.id)}</>}
    consequences={[blockedBy ? `Its parent “${blockedBy.name}” is inactive, so this item stays hidden from Academies until the parent is activated.` : 'Academies can select it again when registering and creating products.', 'Child items keep their own status.', 'Recorded in the taxonomy change history.']} onConfirm={apply} />;
  return <ConfirmDialog open onClose={onClose} title={`Deactivate ${it.name}?`} icon="alert" tone="warning" destructive confirmLabel="Deactivate" reason={inUse ? 'required' : 'optional'} reasonLabel="Reason for deactivation"
    body={inUse ? <Alert tone="warning" title="This item is in use">{products} published product{products === 1 ? '' : 's'} and {it.academies} {it.academies === 1 ? 'Academy' : 'Academies'} are classified under it.</Alert> : <>{KIND_LABEL[it.kind]} · {pathText(tax, it.id)}. Not used by any product or Academy.</>}
    consequences={['Hidden from new Academy registrations, new products and marketplace filters.', 'Existing products, exams and Academy profiles keep their classification — historical references are preserved.', activeDesc.length ? `${activeDesc.length} active child item${activeDesc.length === 1 ? '' : 's'} will be hidden too (their own status is not changed).` : 'No active child items.', 'Nothing is deleted. You can reactivate at any time.']} onConfirm={apply} />;
}

/* ---------------- create / edit form (screens 11, 13, 15, 17) ---------------- */
export function TaxForm({ kind, item, parentId, onClose, onSaved }: { kind: TaxKind; item?: TaxItem; parentId?: string | null; onClose: () => void; onSaved?: (it: TaxItem) => void }) {
  const { tax, setTax, logTax } = useOps();
  const { toast } = useAdmin();
  const init = item ? pathOf(tax, item.id).slice(0, -1) : parentId ? pathOf(tax, parentId) : [];
  const [ind, setInd] = useState<string | null>(init.find((t) => t.kind === 'industry')?.id ?? null);
  const [cat, setCat] = useState<string | null>(init.find((t) => t.kind === 'category')?.id ?? null);
  const [sub, setSub] = useState<string | null>(init.find((t) => t.kind === 'subcategory')?.id ?? null);
  const parent = kind === 'industry' ? null : kind === 'category' ? ind : kind === 'subcategory' ? cat : sub ?? cat;
  const siblings = kidsOf(tax, parent).filter((s) => s.kind === kind && s.id !== item?.id);
  const [f, setF] = useState({ name: item?.name ?? '', code: item?.code ?? '', desc: item?.desc ?? '', icon: item?.icon ?? (kind === 'industry' ? 'briefcase' : undefined) as IconName | undefined, order: String(item?.order ?? siblings.length + 1), status: item?.status ?? 'Active' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const parentItem = parent ? tax.find((t) => t.id === parent) : undefined;
  useEffect(() => { if (!item && !f.code && parentItem && f.name.length > 2) setF((x) => ({ ...x, code: `${parentItem.code}-${x.name.replace(/&/g, ' ').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 4)}` })); }, [f.name]);
  const dupCode = tax.find((t) => t.code.toUpperCase() === f.code.trim().toUpperCase() && t.id !== item?.id);
  const dupName = siblings.find((s) => s.name.toLowerCase() === f.name.trim().toLowerCase());
  const inUse = item && (item.products > 0 || item.academies > 0);
  const e: Record<string, string> = {
    ind: kind !== 'industry' && !ind ? 'Choose the parent industry' : '',
    cat: (kind === 'subcategory' || kind === 'domain') && !cat ? 'Choose the parent category' : '',
    name: f.name.trim().length < 2 ? `Enter the ${KIND_LABEL[kind].toLowerCase()} name` : dupName ? `“${dupName.name}” already exists under ${parentItem?.name}` : '',
    code: !f.code.trim() ? 'Enter a unique code' : !/^[A-Z0-9-]{2,24}$/.test(f.code.trim()) ? 'Use 2–24 capital letters, numbers or hyphens' : dupCode ? `Code already used by “${dupCode.name}” (${KIND_LABEL[dupCode.kind]})` : '',
    desc: f.desc.trim().length < 10 ? 'Describe it in at least 10 characters' : '',
    order: !/^\d+$/.test(f.order) || Number(f.order) < 1 ? 'Enter a whole number from 1' : '',
  };
  const t = (k: string) => (touched && e[k] ? e[k] : undefined);
  const save = async () => {
    if (Object.values(e).some(Boolean)) { setTouched(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 650)); setBusy(false);
    const base = { name: f.name.trim(), code: f.code.trim(), desc: f.desc.trim(), icon: f.icon, order: Number(f.order), status: f.status as TaxItem['status'], parentId: parent, updated: '2026-12-18', updatedBy: ADMIN.name };
    if (item) {
      const changed = (['name', 'code', 'desc', 'order', 'status', 'parentId'] as const).filter((k) => String(item[k] ?? '') !== String(base[k] ?? ''));
      setTax((ts) => ts.map((x) => (x.id === item.id ? { ...x, ...base } : x)));
      const label: Record<string, string> = { name: 'Name', code: 'Code', desc: 'Description', order: 'Display order', status: 'Status', parentId: 'Parent' };
      const show = (k: string, v: unknown) => (k === 'parentId' ? pathText(tax, String(v)) : String(v));
      changed.forEach((k) => logTax({ action: k === 'status' ? (base.status === 'Active' ? 'Activated' : 'Deactivated') : 'Updated', itemId: item.id, kind, name: base.name, field: label[k], before: show(k, item[k]), after: show(k, base[k]) }));
      toast({ tone: 'success', title: `${KIND_LABEL[kind]} updated`, body: changed.length ? `${base.name}: ${changed.length} field${changed.length === 1 ? '' : 's'} changed and saved.` : 'No changes.' });
      onSaved?.({ ...item, ...base });
    } else {
      const it: TaxItem = { id: `new-${Date.now()}`, kind, academies: 0, products: 0, ...base };
      setTax((ts) => [...ts, it]);
      logTax({ action: 'Created', itemId: it.id, kind, name: it.name, after: `${parent ? `${pathText(tax, parent)} → ` : ''}${it.name} · ${it.code} · ${it.status}` });
      toast({ tone: 'success', title: `${KIND_LABEL[kind]} created`, body: `${it.name} was saved${it.status === 'Active' ? ' and is available to Academies' : ' as inactive'}.` });
      onSaved?.(it);
    }
    onClose();
  };
  const opts = (k: TaxKind, p: string | null) => tax.filter((x) => x.kind === k && (p == null || x.parentId === p)).sort((a, b) => a.order - b.order).map((x) => ({ value: x.id, label: x.name, hint: x.status === 'Inactive' ? 'Inactive' : undefined }));
  return (
    <Modal open onClose={onClose} title={`${item ? 'Edit' : 'Create'} ${KIND_LABEL[kind].toLowerCase()}`} icon={KIND_ICON[kind]} tone="brand" size="lg"
      description={parentItem ? `Parent: ${pathText(tax, parentItem.id)}` : kind === 'industry' ? 'Top level of the classification' : undefined}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={save}>{item ? 'Save changes' : `Create ${KIND_LABEL[kind].toLowerCase()}`}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {kind !== 'industry' && (
          <div className="rounded-card border border-brand-100 bg-brand-50/60 p-3 sm:col-span-2">
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-brand-dark"><Icon name="layers" size={13} />Position in the hierarchy</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Parent industry" htmlFor="tf-ind" required error={t('ind')}><Select id="tf-ind" value={ind} onChange={(v) => { setInd(v); setCat(null); setSub(null); }} options={opts('industry', null)} placeholder="Choose industry" invalid={!!t('ind')} /></Field>
              {(kind === 'subcategory' || kind === 'domain') && <Field label="Parent category" htmlFor="tf-cat" required error={t('cat')}><Select id="tf-cat" value={cat} onChange={(v) => { setCat(v); setSub(null); }} options={opts('category', ind)} placeholder={ind ? 'Choose category' : 'Choose an industry first'} disabled={!ind} invalid={!!t('cat')} /></Field>}
              {kind === 'domain' && <Field label="Parent subcategory" htmlFor="tf-sub" optional><Select id="tf-sub" value={sub ?? ''} onChange={(v) => setSub(v || null)} options={[{ value: '', label: 'None — link to the category' }, ...opts('subcategory', cat)]} disabled={!cat} /></Field>}
            </div>
            {parentItem && <p className="mt-2 text-[13px] text-ink-2"><Icon name="chevron-right" size={12} className="me-1 inline" />{pathText(tax, parentItem.id)} → <b className="font-semibold text-ink">{f.name || `New ${KIND_LABEL[kind].toLowerCase()}`}</b>{parentItem.status === 'Inactive' && <Badge tone="neutral" className="ms-2">Parent inactive</Badge>}</p>}
          </div>
        )}
        <Field label={`${KIND_LABEL[kind]} name`} htmlFor="tf-name" required error={t('name')}><TextInput id="tf-name" value={f.name} invalid={!!t('name')} onChange={(x) => setF({ ...f, name: x.target.value })} /></Field>
        <Field label="Unique code" htmlFor="tf-code" required error={t('code')} hint={dupCode && !touched ? undefined : 'Used in exports and integrations. Capitals, numbers, hyphens.'}>
          <TextInput id="tf-code" dir="ltr" value={f.code} invalid={!!t('code') || !!dupCode} onChange={(x) => setF({ ...f, code: x.target.value.toUpperCase() })} className="font-mono" /></Field>
        {dupCode && !touched && <div className="sm:col-span-2"><Alert tone="warning" title="Duplicate code">“{f.code}” is already used by {dupCode.name} ({pathText(tax, dupCode.id)}). Codes must be unique across the whole taxonomy.</Alert></div>}
        <Field label="Description" htmlFor="tf-desc" required className="sm:col-span-2" error={t('desc')} hint="Shown to Academies when they classify products."><Textarea id="tf-desc" rows={3} maxLength={300} value={f.desc} invalid={!!t('desc')} onChange={(x) => setF({ ...f, desc: x.target.value })} /></Field>
        {(kind === 'industry' || kind === 'category') && (
          <fieldset className="sm:col-span-2"><legend className="mb-1.5 text-[13px] font-medium">Icon <span className="font-normal text-ink-3">(optional)</span></legend>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Icon">{ICONS.map((ic) => <button key={ic} type="button" role="radio" aria-checked={f.icon === ic} aria-label={ic} onClick={() => setF({ ...f, icon: ic })} className={cx('flex h-10 w-10 items-center justify-center rounded-control border cursor-pointer', focusRing, f.icon === ic ? 'border-brand bg-brand-50 text-brand-dark ring-1 ring-brand/30' : 'border-line text-ink-2 hover:border-line-strong')}><Icon name={ic} size={18} /></button>)}</div>
          </fieldset>
        )}
        <Field label="Display order" htmlFor="tf-order" required error={t('order')} hint={`Position among ${siblings.length + 1} sibling${siblings.length ? 's' : ''}`}><TextInput id="tf-order" type="number" min={1} value={f.order} invalid={!!t('order')} onChange={(x) => setF({ ...f, order: x.target.value })} /></Field>
        <fieldset><legend className="mb-1.5 text-[13px] font-medium">Status</legend><RadioGroup name="tf-status" inline value={f.status} onChange={(v) => setF({ ...f, status: v as 'Active' | 'Inactive' })} options={[{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]} /></fieldset>
        {item && f.status === 'Inactive' && item.status === 'Active' && inUse && <div className="sm:col-span-2"><Alert tone="warning" title="This item is in use">{item.products} published products and {item.academies} Academies use it. They keep their classification; the item is only hidden from new selections.</Alert></div>}
        {item && <p className="text-[12px] text-ink-3 sm:col-span-2"><Icon name="lock" size={12} className="me-1 inline" />Internal ID {item.id} never changes, so products and exams keep their historical classification even if the name or code is edited.</p>}
      </div>
    </Modal>
  );
}

/* ---------------- Screen 9 — taxonomy dashboard ---------------- */
export function TaxonomyHome() {
  const { tax, taxHistory } = useOps();
  const { dataMode } = useAdmin();
  const { goOps } = useOpsNav();
  const loading = useLoading('tax-home');
  if (dataMode === 'error') return <><Header /><TaxTabs value="home" /><LoadError what="the taxonomy" onRetry={() => goOps('taxonomy', 'home')} /></>;
  const list = dataMode === 'empty' ? [] : tax;
  const c = (k: TaxKind) => list.filter((t) => t.kind === k).length;
  const inds = kidsOf(list, null);
  const levels: { k: TaxKind; n: number; a: number }[] = (['industry', 'category', 'subcategory', 'domain'] as TaxKind[]).map((k) => ({ k, n: c(k), a: list.filter((t) => t.kind === k && t.status === 'Active').length }));
  return (
    <>
      <Header actions={<Button leftIcon="plus" onClick={() => goOps('taxonomy', 'industries', { dialog: 'new' })}>Create industry</Button>} />
      <TaxTabs value="home" />
      {dataMode === 'empty' && <div className="mb-4"><Alert tone="info" title="No taxonomy yet">Create the first industry to start the classification. Academies can’t register until at least one industry is active.</Alert></div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile loading={loading} label="Total industries" value={c('industry')} icon="building" onClick={() => goOps('taxonomy', 'industries')} />
        <KpiTile loading={loading} label="Active industries" value={list.filter((t) => t.kind === 'industry' && t.status === 'Active').length} icon="check-circle" tone="success" onClick={() => goOps('taxonomy', 'industries', { filter: { status: 'Active' } })} />
        <KpiTile loading={loading} label="Total categories" value={c('category')} icon="folder" tone="info" onClick={() => goOps('taxonomy', 'categories')} />
        <KpiTile loading={loading} label="Total subcategories" value={c('subcategory')} icon="layers" tone="info" onClick={() => goOps('taxonomy', 'subcategories')} />
        <KpiTile loading={loading} label="Certification domains" value={c('domain')} icon="target" tone="brand" onClick={() => goOps('taxonomy', 'domains')} />
        <KpiTile loading={loading} label="Inactive taxonomy items" value={list.filter((t) => t.status === 'Inactive').length} icon="eye" tone="neutral" hint="Hidden, history kept" onClick={() => goOps('taxonomy', 'explorer', { filter: { status: 'Inactive' } })} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Classification structure" actions={<Button size="sm" variant="outline" leftIcon="list" onClick={() => goOps('taxonomy', 'explorer')}>Open explorer</Button>}>
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-4" aria-label="Hierarchy levels">
            {levels.map((l, i) => (
              <li key={l.k} className="relative">
                <button onClick={() => goOps('taxonomy', l.k === 'industry' ? 'industries' : l.k === 'category' ? 'categories' : l.k === 'subcategory' ? 'subcategories' : 'domains')} className={cx('flex w-full flex-col items-start rounded-card border border-line bg-surface-2 p-3 text-start cursor-pointer hover:border-brand-200', focusRing)}>
                  <span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={KIND_ICON[l.k]} size={16} /></span>
                  <span className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Level {i + 1}</span>
                  <span className="text-[14px] font-semibold">{KIND_PLURAL[l.k]}</span>
                  <span className="text-[13px] text-ink-2 tabular">{l.n} · {l.a} active</span>
                </button>
                {i < 3 && <Icon name="arrow-right" size={16} className="absolute -end-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-surface text-ink-3 sm:block rtl:-scale-x-100" />}
              </li>))}
          </ol>
          <p className="mt-3 text-[12px] text-ink-3">Every category belongs to an industry and every subcategory to a category. Certification domains attach to a category or a subcategory. The model is parent-linked, so further levels can be added later without changing existing items.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px]">
              <thead className="border-b border-line"><tr>{['Industry', 'Categories', 'Subcategories', 'Domains', 'Products', 'Status'].map((h) => <th key={h} scope="col" className="px-2 py-2 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{inds.map((i) => { const d = descOf(list, i.id); return (
                <tr key={i.id} className={cx(i.status === 'Inactive' && 'text-ink-3')}>
                  <td className="px-2 py-2"><button onClick={() => goOps('taxonomy', 'categories', { id: i.id })} className={cx('flex items-center gap-2 text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing)}><Icon name={i.icon ?? 'building'} size={15} className="text-ink-3" />{i.name}</button></td>
                  {(['category', 'subcategory', 'domain'] as TaxKind[]).map((k) => <td key={k} className="px-2 text-[13px] tabular">{d.filter((x) => x.kind === k).length}</td>)}
                  <td className="px-2 text-[13px] tabular">{i.products + d.reduce((a, x) => a + x.products, 0)}</td><td className="px-2"><TaxStatusBadge s={i.status} /></td>
                </tr>); })}</tbody>
            </table>
          </div>
        </Panel>
        <div className="space-y-5">
          <Panel title="Products by industry"><HBarList items={inds.filter((i) => i.status === 'Active').map((i) => ({ k: i.name, v: i.products + descOf(list, i.id).reduce((a, x) => a + x.products, 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)} /></Panel>
          <Panel title="Recent taxonomy changes" actions={<Button size="sm" variant="ghost" onClick={() => goOps('taxonomy', 'history')}>All changes</Button>}>
            <ul className="space-y-3">{taxHistory.slice(0, 5).map((h) => <li key={h.id} className="text-[13px]"><p><b className="font-semibold">{h.admin}</b> <span className="text-ink-2">{h.action.toLowerCase()} {KIND_LABEL[h.kind].toLowerCase()}</span> <b className="font-medium">{h.name}</b></p><p className="text-[12px] text-ink-3">{fmtD(h.at)} · {h.at.slice(11, 16)}{h.field ? ` · ${h.field}` : ''}</p></li>)}</ul>
          </Panel>
        </div>
      </div>
    </>
  );
}

/* ---------------- generic level table (screens 10, 12, 14, 17) ---------------- */
type SK = 'order' | 'name' | 'code' | 'products' | 'updated';
function LevelTable({ kind, items, showPath, emptyTitle, emptyBody, onCreate }: { kind: TaxKind; items: TaxItem[]; showPath?: boolean; emptyTitle: string; emptyBody: string; onCreate?: () => void }) {
  const { tax } = useOps();
  const { goOps } = useOpsNav();
  const { move, canMove, askStatus, statusDialog } = useTaxActions();
  const [edit, setEdit] = useState<TaxItem | null>(null);
  const [sort, setSort] = useState<Sort<SK>>({ k: 'order', d: 1 });
  const [page, setPage] = useState(1);
  const rows = [...items].sort(cmp((t) => (sort.k === 'order' ? (showPath ? pathText(tax, t.id) : t.order) : sort.k === 'products' ? t.products + descOf(tax, t.id).reduce((a, x) => a + x.products, 0) : t[sort.k]), sort.d));
  useEffect(() => setPage(1), [items.length]);
  // A newly created item is added at the end of the list, often on a later page: open the page that shows it.
  const knownIds = useRef(new Set(tax.map((t) => t.id)));
  useEffect(() => {
    const created = rows.findIndex((t) => !knownIds.current.has(t.id));
    knownIds.current = new Set(tax.map((t) => t.id));
    if (created >= 0) setPage(Math.floor(created / 12) + 1);
  }, [tax.length]);
  const visible = rows.slice((page - 1) * 12, page * 12);
  const childKind: Partial<Record<TaxKind, TaxKind>> = { industry: 'category', category: 'subcategory', subcategory: 'domain' };
  const childCount = (t: TaxItem) => kidsOf(tax, t.id).length;
  const reorderable = !showPath && sort.k === 'order';
  if (!items.length) return <EmptyState icon={KIND_ICON[kind]} title={emptyTitle} body={emptyBody} action={onCreate && <Button leftIcon="plus" onClick={onCreate}>Create {KIND_LABEL[kind].toLowerCase()}</Button>} />;
  return (
    <>
      <div className="relative hidden overflow-x-auto md:block">
        <table className="w-full min-w-[980px]">
          <thead className="border-b border-line bg-surface-2"><tr>
            <SortTh k="order" label={showPath ? 'Path' : 'Order'} sort={sort} setSort={setSort} className="w-20" /><SortTh k="name" label={`${KIND_LABEL[kind]} name`} sort={sort} setSort={setSort} /><SortTh k="code" label="Code" sort={sort} setSort={setSort} />
            <SortTh label="Description" sort={sort} setSort={setSort} />{childKind[kind] && <SortTh label={KIND_PLURAL[childKind[kind]!]} sort={sort} setSort={setSort} className="text-end" />}
            {kind === 'industry' && <SortTh label="Academies" sort={sort} setSort={setSort} className="text-end" />}<SortTh k="products" label="Products" sort={sort} setSort={setSort} className="text-end" />
            <SortTh label="Status" sort={sort} setSort={setSort} /><SortTh k="updated" label="Last updated" sort={sort} setSort={setSort} /><th className="w-28"><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody className="divide-y divide-line">{visible.map((t) => { const off = t.status === 'Inactive' || !!inactiveAncestor(tax, t); return (
            <tr key={t.id} className={cx('hover:bg-surface-2', off && 'bg-surface-2/60')}>
              <td className="px-3 py-2.5">{showPath ? <span className="text-[12px] text-ink-3">{pathOf(tax, t.id).slice(0, -1).map((p) => p.name).join(' → ')}</span>
                : <span className="flex items-center gap-1"><span className="w-5 text-[13px] tabular text-ink-3">{t.order}</span>
                  <button aria-label={`Move ${t.name} up`} disabled={!reorderable || !canMove(t, -1)} onClick={() => move(t, -1)} className={cx('flex h-7 w-7 items-center justify-center rounded-control text-ink-3 hover:bg-surface disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed', focusRing)}><Icon name="arrow-up" size={14} /></button>
                  <button aria-label={`Move ${t.name} down`} disabled={!reorderable || !canMove(t, 1)} onClick={() => move(t, 1)} className={cx('flex h-7 w-7 items-center justify-center rounded-control text-ink-3 hover:bg-surface disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed', focusRing)}><Icon name="arrow-down" size={14} /></button></span>}</td>
              <td className="px-3"><button onClick={() => goOps('taxonomy', 'explorer', { id: t.id })} className={cx('flex items-center gap-2 text-start text-[14px] font-medium hover:text-brand-dark hover:underline cursor-pointer', focusRing, off && 'text-ink-3')}>{t.icon && <Icon name={t.icon} size={15} className="text-ink-3" />}{t.name}</button></td>
              <td className="whitespace-nowrap px-3 font-mono text-[12px] text-ink-2">{t.code}</td>
              <td className="max-w-[280px] px-3 text-[13px] text-ink-2"><span className="line-clamp-2">{t.desc}</span></td>
              {childKind[kind] && <td className="px-3 text-end text-[13px] tabular">{childCount(t)}</td>}
              {kind === 'industry' && <td className="px-3 text-end text-[13px] tabular">{t.academies}</td>}
              <td className="px-3 text-end text-[13px] tabular">{t.products + descOf(tax, t.id).reduce((a, x) => a + x.products, 0)}</td>
              <td className="px-3"><span className="flex flex-col items-start gap-0.5"><TaxStatusBadge s={t.status} />{t.status === 'Active' && inactiveAncestor(tax, t) && <span className="text-[11px] text-ink-3">Hidden · parent inactive</span>}</span></td>
              <td className="whitespace-nowrap px-3 text-[12px] text-ink-3">{fmtD(t.updated)}<br />{t.updatedBy}</td>
              <td className="px-2"><div className="flex items-center justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEdit(t)}>Edit</Button>
                <Menu items={[
                  ...(childKind[kind] ? [{ label: kind === 'industry' ? 'View categories' : kind === 'category' ? 'View subcategories' : 'View in explorer', icon: 'eye' as const, onSelect: () => (kind === 'industry' ? goOps('taxonomy', 'categories', { id: t.id }) : kind === 'category' ? goOps('taxonomy', 'subcategories', { filter: { industry: t.parentId!, category: t.id } }) : goOps('taxonomy', 'explorer', { id: t.id })) }] : []),
                  { label: 'Show in hierarchy', icon: 'list' as const, onSelect: () => goOps('taxonomy', 'explorer', { id: t.id }) },
                  { label: '', divider: true },
                  t.status === 'Active' ? { label: 'Deactivate', icon: 'eye' as const, danger: true, onSelect: () => askStatus(t) } : { label: 'Activate', icon: 'check-circle' as const, onSelect: () => askStatus(t) },
                ]} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`More actions for ${t.name}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} />
              </div></td>
            </tr>); })}</tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">{visible.map((t) => (
        <li key={t.id} className="flex items-start gap-3 p-3">
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', t.status === 'Active' ? 'bg-brand-50 text-brand-dark' : 'bg-surface-2 text-ink-3')}><Icon name={t.icon ?? KIND_ICON[kind]} size={17} /></span>
          <button onClick={() => setEdit(t)} className={cx('min-w-0 flex-1 text-start cursor-pointer', focusRing)}><span className="block truncate text-[14px] font-semibold">{t.name}</span><span className="block text-[12px] text-ink-3">{showPath ? pathOf(tax, t.id).slice(0, -1).map((p) => p.name).join(' → ') : `#${t.order}`} · {t.code}</span><span className="mt-1 inline-block"><TaxStatusBadge s={t.status} /></span></button>
          {reorderable && <span className="flex flex-col"><button aria-label={`Move ${t.name} up`} disabled={!canMove(t, -1)} onClick={() => move(t, -1)} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 disabled:opacity-30', focusRing)}><Icon name="arrow-up" size={15} /></button><button aria-label={`Move ${t.name} down`} disabled={!canMove(t, 1)} onClick={() => move(t, 1)} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 disabled:opacity-30', focusRing)}><Icon name="arrow-down" size={15} /></button></span>}
        </li>))}</ul>
      <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 12))} onPage={setPage} total={rows.length} pageSize={12} /></div>
      {edit && <TaxForm kind={edit.kind} item={edit} onClose={() => setEdit(null)} />}
      {statusDialog}
    </>
  );
}

function ListShell({ view, title, toolbar, children, actions, intro }: { view: View; title: string; toolbar: ReactNode; children: ReactNode; actions?: ReactNode; intro?: ReactNode }) {
  const { dataMode } = useAdmin();
  const { goOps } = useOpsNav();
  const loading = useLoading(`tax-${view}`);
  return (
    <>
      <Header actions={actions} /><TaxTabs value={view} />
      {intro}
      <section className="rounded-card border border-line bg-surface shadow-card" aria-label={title}>
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:flex-wrap lg:items-end">{toolbar}</div>
        {dataMode === 'error' ? <LoadError what={title.toLowerCase()} onRetry={() => goOps('taxonomy', view)} /> : loading ? <TableSkeleton /> : children}
      </section>
    </>
  );
}
const useListFilter = (init?: Record<string, string>) => { const [q, setQ] = useState(''); const [status, setStatus] = useState(init?.status ?? ''); return { q, setQ, status, setStatus, match: (t: TaxItem) => (!q.trim() || `${t.name} ${t.code} ${t.desc}`.toLowerCase().includes(q.trim().toLowerCase())) && (!status || t.status === status) }; };
const StatusSelect = ({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) => <Field label="Status" htmlFor={id} className="lg:w-44"><Select id={id} value={value} onChange={onChange} options={[{ value: '', label: 'All statuses' }, { value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]} /></Field>;

/* ---------------- Screen 10 — industries ---------------- */
export function IndustriesPage() {
  const { tax } = useOps();
  const { dataMode } = useAdmin();
  const { rfilter, rdialog } = useOpsNav();
  const lf = useListFilter(rfilter);
  const [create, setCreate] = useState(rdialog === 'new');
  const [edit] = useState(rdialog === 'edit' && rfilter?.item ? tax.find((t) => t.id === rfilter.item) : undefined);
  const [showEdit, setShowEdit] = useState(!!edit);
  const all = dataMode === 'empty' ? [] : tax.filter((t) => t.kind === 'industry');
  const items = all.filter(lf.match);
  return (
    <ListShell view="industries" title="Industries" actions={<Button leftIcon="plus" onClick={() => setCreate(true)}>Create industry</Button>}
      toolbar={<><SearchField value={lf.q} onChange={lf.setQ} placeholder="Search industry name, code or description" className="lg:max-w-sm lg:flex-1" /><StatusSelect id="ind-st" value={lf.status} onChange={lf.setStatus} /><p className="text-[12px] text-ink-3 lg:ms-auto lg:pb-2">{items.length} of {all.length} industries · examples, not a fixed list</p></>}>
      {all.length && !items.length ? <NoResults q={lf.q} filtered={!!lf.status} onClear={() => { lf.setQ(''); lf.setStatus(''); }} />
        : <LevelTable kind="industry" items={items} emptyTitle="No industries yet" emptyBody="Create the first industry. Academies choose from active industries when they register." onCreate={() => setCreate(true)} />}
      {create && <TaxForm kind="industry" onClose={() => setCreate(false)} />}
      {showEdit && edit && <TaxForm kind="industry" item={edit} onClose={() => setShowEdit(false)} />}
    </ListShell>
  );
}

/* ---------------- Screen 12 — categories (under a selected industry) ---------------- */
export function CategoriesPage() {
  const { tax } = useOps();
  const { dataMode } = useAdmin();
  const { goOps, rid, rdialog } = useOpsNav();
  const inds = kidsOf(tax, null);
  const ind = tax.find((t) => t.id === rid && t.kind === 'industry') ?? inds[0];
  const lf = useListFilter();
  const [create, setCreate] = useState(rdialog === 'new');
  const { askStatus, statusDialog } = useTaxActions();
  const all = dataMode === 'empty' || !ind ? [] : kidsOf(tax, ind.id).filter((t) => t.kind === 'category');
  const items = all.filter(lf.match);
  return (
    <ListShell view="categories" title="Categories" actions={<Button leftIcon="plus" disabled={!ind} onClick={() => setCreate(true)}>Add category</Button>}
      intro={ind && <div className={cx('mb-4 flex flex-wrap items-center gap-3 rounded-card border p-4', ind.status === 'Inactive' ? 'border-line bg-surface-2' : 'border-brand-100 bg-brand-50/60')}>
        <span className="flex h-11 w-11 items-center justify-center rounded-control bg-surface text-brand-dark ring-1 ring-line"><Icon name={ind.icon ?? 'building'} size={22} /></span>
        <div className="min-w-0 flex-1"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Parent industry</p><p className="text-[17px] font-semibold">{ind.name} <span className="font-mono text-[12px] font-normal text-ink-3">{ind.code}</span></p><p className="text-[13px] text-ink-2">{ind.desc}</p></div>
        <TaxStatusBadge s={ind.status} />
        {ind.status === 'Inactive' && <Button size="sm" variant="outline" onClick={() => askStatus(ind)}>Activate industry</Button>}
      </div>}
      toolbar={<><Field label="Industry" htmlFor="cat-ind" className="lg:w-72"><Select id="cat-ind" value={ind?.id ?? null} onChange={(v) => goOps('taxonomy', 'categories', { id: v })} options={inds.map((i) => ({ value: i.id, label: i.name, hint: i.status === 'Inactive' ? 'Inactive' : undefined }))} /></Field>
        <SearchField value={lf.q} onChange={lf.setQ} placeholder="Search categories" className="lg:max-w-xs lg:flex-1" /><StatusSelect id="cat-st" value={lf.status} onChange={lf.setStatus} />
        <p className="text-[12px] text-ink-3 lg:ms-auto lg:pb-2">Use the arrows to reorder. Order sets how Academies and candidates see the list.</p></>}>
      {all.length && !items.length ? <NoResults q={lf.q} filtered={!!lf.status} onClear={() => { lf.setQ(''); lf.setStatus(''); }} />
        : <LevelTable kind="category" items={items} emptyTitle={`No categories in ${ind?.name ?? 'this industry'}`} emptyBody="Add the first category. Every category belongs to exactly one industry." onCreate={() => setCreate(true)} />}
      {create && ind && <TaxForm kind="category" parentId={ind.id} onClose={() => setCreate(false)} />}
      {statusDialog}
    </ListShell>
  );
}

/* ---------------- Screen 14 — subcategories ---------------- */
export function SubcategoriesPage() {
  const { tax } = useOps();
  const { dataMode } = useAdmin();
  const { rfilter, rdialog } = useOpsNav();
  const [ind, setInd] = useState<string>(rfilter?.industry ?? 'it');
  const [cat, setCat] = useState<string>(rfilter?.category ?? 'it-cloud');
  const lf = useListFilter();
  const [create, setCreate] = useState(rdialog === 'new');
  const cats = tax.filter((t) => t.kind === 'category' && (!ind || t.parentId === ind)).sort((a, b) => a.order - b.order);
  const all = dataMode === 'empty' ? [] : tax.filter((t) => t.kind === 'subcategory' && (cat ? t.parentId === cat : !ind || pathOf(tax, t.id)[0].id === ind));
  const items = all.filter(lf.match);
  const catItem = tax.find((t) => t.id === cat);
  return (
    <ListShell view="subcategories" title="Subcategories" actions={<Button leftIcon="plus" onClick={() => setCreate(true)}>Add subcategory</Button>}
      intro={catItem && <p className="mb-3 flex flex-wrap items-center gap-1.5 text-[14px] text-ink-2"><Icon name="layers" size={15} className="text-ink-3" />Showing subcategories of <b className="font-semibold text-ink">{pathText(tax, catItem.id)}</b></p>}
      toolbar={<><Field label="Industry" htmlFor="sub-ind" className="lg:w-60"><Select id="sub-ind" value={ind} onChange={(v) => { setInd(v); setCat(''); }} options={[{ value: '', label: 'All industries' }, ...kidsOf(tax, null).map((i) => ({ value: i.id, label: i.name }))]} /></Field>
        <Field label="Category" htmlFor="sub-cat" className="lg:w-60"><Select id="sub-cat" value={cat} onChange={setCat} options={[{ value: '', label: 'All categories' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} /></Field>
        <SearchField value={lf.q} onChange={lf.setQ} placeholder="Search subcategories" className="lg:max-w-xs lg:flex-1" /><StatusSelect id="sub-st" value={lf.status} onChange={lf.setStatus} /></>}>
      {all.length && !items.length ? <NoResults q={lf.q} filtered={!!lf.status} onClear={() => { lf.setQ(''); lf.setStatus(''); }} />
        : <LevelTable kind="subcategory" items={items} showPath={!cat} emptyTitle="No subcategories here" emptyBody="Subcategories are optional. Add one when a category needs a finer split." onCreate={() => setCreate(true)} />}
      {create && <TaxForm kind="subcategory" parentId={cat || null} onClose={() => setCreate(false)} />}
    </ListShell>
  );
}

/* ---------------- Screen 17 — certification domains ---------------- */
export function DomainsPage() {
  const { tax } = useOps();
  const { dataMode } = useAdmin();
  const { rdialog } = useOpsNav();
  const [ind, setInd] = useState('');
  const lf = useListFilter();
  const [create, setCreate] = useState(rdialog === 'new');
  const all = dataMode === 'empty' ? [] : tax.filter((t) => t.kind === 'domain' && (!ind || pathOf(tax, t.id)[0].id === ind));
  const items = all.filter(lf.match);
  return (
    <ListShell view="domains" title="Certification domains" actions={<Button leftIcon="plus" onClick={() => setCreate(true)}>Add certification domain</Button>}
      intro={<div className="mb-4"><Alert tone="info" title="What is a certification domain?">A subject area or competency inside a category or subcategory — for example Identity & Access Management under Cloud Security. Academies map products and question sections to domains. VCS does not issue certifications.</Alert></div>}
      toolbar={<><Field label="Industry" htmlFor="dom-ind" className="lg:w-60"><Select id="dom-ind" value={ind} onChange={setInd} options={[{ value: '', label: 'All industries' }, ...kidsOf(tax, null).map((i) => ({ value: i.id, label: i.name }))]} /></Field>
        <SearchField value={lf.q} onChange={lf.setQ} placeholder="Search domains" className="lg:max-w-xs lg:flex-1" /><StatusSelect id="dom-st" value={lf.status} onChange={lf.setStatus} /></>}>
      {all.length && !items.length ? <NoResults q={lf.q} filtered={!!lf.status} onClear={() => { lf.setQ(''); lf.setStatus(''); }} />
        : <LevelTable kind="domain" items={items} showPath emptyTitle="No certification domains" emptyBody="Add a domain under a category or subcategory." onCreate={() => setCreate(true)} />}
      {create && <TaxForm kind="domain" parentId="it-cloud-sec" onClose={() => setCreate(false)} />}
    </ListShell>
  );
}

/* ---------------- Screen 16 — hierarchy explorer ---------------- */
export function ExplorerPage() {
  const { tax } = useOps();
  const { dataMode } = useAdmin();
  const { rid, rfilter, goOps } = useOpsNav();
  const [sel, setSel] = useState<string | null>(rid ?? 'it-cloud-sec');
  const [open, setOpen] = useState<Set<string>>(() => new Set(rid ? pathOf(tax, rid).map((p) => p.id) : ['it', 'it-cloud', 'it-cloud-sec']));
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(rfilter?.status ?? '');
  const [form, setForm] = useState<{ kind: TaxKind; item?: TaxItem; parentId?: string | null } | null>(null);
  const { move, canMove, askStatus, statusDialog } = useTaxActions();
  const loading = useLoading('tax-explorer');
  const list = dataMode === 'empty' ? [] : tax;
  const ql = q.trim().toLowerCase();
  const matchIds = useMemo(() => {
    if (!ql && !status) return null;
    const hits = list.filter((t) => (!ql || `${t.name} ${t.code}`.toLowerCase().includes(ql)) && (!status || t.status === status));
    return new Set(hits.flatMap((h) => pathOf(list, h.id).map((p) => p.id)));
  }, [ql, status, list]);
  const isHit = (t: TaxItem) => (!ql || `${t.name} ${t.code}`.toLowerCase().includes(ql)) && (!status || t.status === status) && !!(ql || status);
  const item = sel ? list.find((t) => t.id === sel) : undefined;
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const renderNode = (t: TaxItem, depth: number): ReactNode => {
    const kids = kidsOf(list, t.id).filter((k) => !matchIds || matchIds.has(k.id));
    const expanded = !!matchIds || open.has(t.id);
    const off = t.status === 'Inactive';
    return (
      <li key={t.id} role="treeitem" aria-expanded={kids.length ? expanded : undefined} aria-selected={sel === t.id} aria-level={depth + 1}>
        <div className={cx('group flex items-center gap-1 rounded-control pe-2', sel === t.id ? 'bg-brand-50 ring-1 ring-brand/30' : 'hover:bg-surface-2')} style={{ paddingInlineStart: depth * 18 + 4 }}>
          {kids.length ? <button onClick={() => toggle(t.id)} aria-label={`${expanded ? 'Collapse' : 'Expand'} ${t.name}`} className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-ink-3 hover:text-ink cursor-pointer', focusRing)}><Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={15} className="rtl:-scale-x-100" /></button> : <span className="w-7 shrink-0" />}
          <button onClick={() => setSel(t.id)} className={cx('flex min-w-0 flex-1 items-center gap-2 py-1.5 text-start cursor-pointer', focusRing)}>
            <Icon name={t.icon ?? KIND_ICON[t.kind]} size={15} className={off ? 'text-ink-3' : 'text-brand-dark'} />
            <span className={cx('truncate text-[14px]', off && 'text-ink-3 line-through decoration-ink-3/40', isHit(t) && 'rounded bg-warning-50 px-1 font-semibold text-ink no-underline')}>{t.name}</span>
            <span className="hidden shrink-0 text-[11px] text-ink-3 sm:inline">{KIND_LABEL[t.kind]}</span>
            {off && <Badge tone="neutral" className="shrink-0">Inactive</Badge>}
          </button>
        </div>
        {kids.length > 0 && expanded && <ul role="group">{kids.map((k) => renderNode(k, depth + 1))}</ul>}
      </li>
    );
  };
  const roots = kidsOf(list, null).filter((r) => !matchIds || matchIds.has(r.id));
  const childOptions: TaxKind[] = !item ? [] : item.kind === 'industry' ? ['category'] : item.kind === 'category' ? ['subcategory', 'domain'] : item.kind === 'subcategory' ? ['domain'] : [];
  return (
    <>
      <Header actions={<Button leftIcon="plus" onClick={() => setForm({ kind: 'industry' })}>Create industry</Button>} />
      <TaxTabs value="explorer" />
      {dataMode === 'error' ? <LoadError what="the taxonomy" onRetry={() => goOps('taxonomy', 'explorer')} /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="rounded-card border border-line bg-surface shadow-card">
            <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
              <SearchField value={q} onChange={setQ} placeholder="Search the hierarchy (name or code)" className="sm:max-w-sm sm:flex-1" />
              <Select id="ex-st" value={status} onChange={setStatus} options={[{ value: '', label: 'All statuses' }, { value: 'Active', label: 'Active only' }, { value: 'Inactive', label: 'Inactive only' }]} />
              <span className="flex gap-1 sm:ms-auto"><Button size="sm" variant="ghost" onClick={() => setOpen(new Set(list.map((t) => t.id)))}>Expand all</Button><Button size="sm" variant="ghost" onClick={() => setOpen(new Set())}>Collapse all</Button></span>
            </div>
            <div className="max-h-[640px] overflow-y-auto p-2">
              {loading ? <TableSkeleton rows={8} cols={2} /> : !list.length ? <EmptyState icon="list" title="The taxonomy is empty" body="Create an industry to start the hierarchy." />
                : !roots.length ? <NoResults q={q} filtered={!!status && !q} onClear={() => { setQ(''); setStatus(''); }} />
                : <ul role="tree" aria-label="Taxonomy hierarchy">{roots.map((r) => renderNode(r, 0))}</ul>}
            </div>
            <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">Industry → Category → Subcategory → Certification domain. {matchIds ? `${[...matchIds].length} items shown with their parents.` : `${list.length} items.`}</p>
          </section>
          <aside className="xl:sticky xl:top-20 xl:self-start">
            {!item ? <Panel><EmptyState compact icon="list" title="Select an item" body="Choose any item in the tree to see its details and actions." /></Panel> : (
              <Panel title={<span className="flex items-center gap-2"><Icon name={item.icon ?? KIND_ICON[item.kind]} size={18} className="text-brand-dark" />{item.name}</span>} actions={<TaxStatusBadge s={item.status} />}>
                <nav aria-label="Hierarchy breadcrumb" className="mb-3 flex flex-wrap items-center gap-1 text-[12px] text-ink-3">{pathOf(list, item.id).map((p, i, a) => <span key={p.id} className="flex items-center gap-1">{i < a.length - 1 ? <button onClick={() => setSel(p.id)} className={cx('hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{p.name}</button> : <span className="font-medium text-ink">{p.name}</span>}{i < a.length - 1 && <Icon name="chevron-right" size={11} className="rtl:-scale-x-100" />}</span>)}</nav>
                <dl className="grid grid-cols-2 gap-3 text-[13px]">
                  <div><dt className="text-[11px] uppercase tracking-wide text-ink-3">Level</dt><dd>{KIND_LABEL[item.kind]}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wide text-ink-3">Code</dt><dd className="font-mono">{item.code}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wide text-ink-3">Products</dt><dd className="tabular">{item.products + descOf(list, item.id).reduce((a, x) => a + x.products, 0)}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wide text-ink-3">Display order</dt><dd className="tabular">{item.order}</dd></div>
                  <div className="col-span-2"><dt className="text-[11px] uppercase tracking-wide text-ink-3">Description</dt><dd className="text-ink-2">{item.desc}</dd></div>
                  <div className="col-span-2"><dt className="text-[11px] uppercase tracking-wide text-ink-3">Last updated</dt><dd className="text-ink-2">{fmtD(item.updated)} by {item.updatedBy}</dd></div>
                </dl>
                {inactiveAncestor(list, item) && item.status === 'Active' && <div className="mt-3"><Alert tone="info" title="Hidden by an inactive parent">{inactiveAncestor(list, item)!.name} is inactive, so this item isn’t offered to Academies.</Alert></div>}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {childOptions.length > 0 ? childOptions.map((k) => <Button key={k} size="sm" variant="outline" leftIcon="plus" className="col-span-2" onClick={() => setForm({ kind: k, parentId: item.id })}>Add {KIND_LABEL[k].toLowerCase()}</Button>)
                    : <p className="col-span-2 text-[12px] text-ink-3">Certification domains are the deepest level in use today. The model is parent-linked, so a further level can be introduced later.</p>}
                  <Button size="sm" variant="outline" leftIcon="edit" onClick={() => setForm({ kind: item.kind, item })}>Edit</Button>
                  <Button size="sm" variant={item.status === 'Active' ? 'outline' : 'primary'} leftIcon={item.status === 'Active' ? 'eye' : 'check-circle'} onClick={() => askStatus(item)}>{item.status === 'Active' ? 'Deactivate' : 'Activate'}</Button>
                  <Button size="sm" variant="ghost" leftIcon="arrow-up" disabled={!canMove(item, -1)} onClick={() => move(item, -1)}>Move up</Button>
                  <Button size="sm" variant="ghost" leftIcon="arrow-down" disabled={!canMove(item, 1)} onClick={() => move(item, 1)}>Move down</Button>
                </div>
                {kidsOf(list, item.id).length > 0 && <div className="mt-4 border-t border-line pt-3"><p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Children</p><ul className="space-y-1">{kidsOf(list, item.id).map((k) => <li key={k.id}><button onClick={() => { setSel(k.id); setOpen((s) => new Set([...s, item.id])); }} className={cx('flex w-full items-center justify-between gap-2 rounded-control px-2 py-1 text-start text-[13px] hover:bg-surface-2 cursor-pointer', focusRing)}><span className={cx(k.status === 'Inactive' && 'text-ink-3')}>{k.name}</span><span className="text-[11px] text-ink-3">{KIND_LABEL[k.kind]}</span></button></li>)}</ul></div>}
              </Panel>
            )}
          </aside>
        </div>
      )}
      {form && <TaxForm kind={form.kind} item={form.item} parentId={form.parentId} onClose={() => setForm(null)} onSaved={(it) => { setSel(it.id); setOpen((s) => new Set([...s, ...pathOf([...list, it], it.id).map((p) => p.id)])); }} />}
      {statusDialog}
    </>
  );
}

/* ---------------- Screen 18 — change history ---------------- */
const ACTION_TONE: Record<TaxChange['action'], 'success' | 'info' | 'brand' | 'neutral' | 'warning'> = { Created: 'success', Updated: 'info', Reordered: 'brand', Activated: 'success', Deactivated: 'warning' };
export function TaxHistoryPage() {
  const { taxHistory } = useOps();
  const { dataMode } = useAdmin();
  const { goOps } = useOpsNav();
  const [level, setLevel] = useState('');
  const [admin, setAdmin] = useState('');
  const [range, setRange] = useState('any');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const all = dataMode === 'empty' ? [] : taxHistory;
  const rows = all.filter((h) => (!level || h.kind === level) && (!admin || h.admin === admin) && (range === 'any' || (Date.parse('2026-12-18') - Date.parse(h.at.slice(0, 10))) / 864e5 <= Number(range)) && (!q.trim() || `${h.name} ${h.before ?? ''} ${h.after ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  useEffect(() => setPage(1), [level, admin, range, q]);
  const fc = [level, admin].filter(Boolean).length + (range !== 'any' ? 1 : 0);
  return (
    <ListShell view="history" title="Taxonomy change history"
      toolbar={<><SearchField value={q} onChange={setQ} placeholder="Search item or value" className="lg:max-w-xs lg:flex-1" />
        <Field label="Taxonomy level" htmlFor="th-l" className="lg:w-52"><Select id="th-l" value={level} onChange={setLevel} options={[{ value: '', label: 'All levels' }, ...(['industry', 'category', 'subcategory', 'domain'] as TaxKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))]} /></Field>
        <Field label="Administrator" htmlFor="th-a" className="lg:w-48"><Select id="th-a" value={admin} onChange={setAdmin} options={[{ value: '', label: 'Anyone' }, ...REVIEWERS.map((r) => ({ value: r, label: r }))]} /></Field>
        <Field label="Date" htmlFor="th-d" className="lg:w-44"><Select id="th-d" value={range} onChange={setRange} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }]} /></Field></>}>
      {!all.length ? <EmptyState icon="clock" title="No changes recorded" body="Every create, edit, reorder and status change is recorded here automatically." />
        : !rows.length ? <NoResults q={q} filtered={fc > 0} onClear={() => { setLevel(''); setAdmin(''); setRange('any'); setQ(''); }} />
        : <>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="border-b border-line bg-surface-2"><tr>{['When', 'Administrator', 'Action', 'Level', 'Item', 'Previous value', 'Updated value'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.slice((page - 1) * 10, page * 10).map((h) => (
                <tr key={h.id} className="align-middle hover:bg-surface-2">
                  <td className="whitespace-nowrap px-3 py-2.5 text-[13px] tabular text-ink-2">{fmtD(h.at)}<br /><span className="text-ink-3">{h.at.slice(11, 16)}</span></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[13px]">{h.admin}</td>
                  <td className="px-3 py-2.5"><Badge tone={ACTION_TONE[h.action]}>{h.action}</Badge>{h.field && <p className="mt-1 text-[12px] text-ink-3">{h.field}</p>}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[13px] text-ink-2">{KIND_LABEL[h.kind]}</td>
                  <td className="px-3 py-2.5"><button onClick={() => goOps('taxonomy', 'explorer', { id: h.itemId })} className={cx('text-start text-[14px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{h.name}</button></td>
                  <td className="max-w-[220px] px-3 py-2.5 text-[13px] text-ink-3">{h.before ? <span className="line-through decoration-ink-3/40">{h.before}</span> : '—'}</td>
                  <td className="max-w-[260px] px-3 py-2.5 text-[13px] text-ink">{h.after ?? '—'}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <div className="border-t border-line"><Pagination page={page} pageCount={Math.max(1, Math.ceil(rows.length / 10))} onPage={setPage} total={rows.length} pageSize={10} /></div>
        </>}
    </ListShell>
  );
}
