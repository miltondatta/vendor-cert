/* What the examination and question screens share: which Academy is open, what this person may do there, and dialogs. */
import { useState, type ReactNode } from 'react';
import type { IconName } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, ErrorState, Field, Modal, Select, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { TableSkeleton } from '@/features/admin/core/kit';
import type { Toast } from '@/features/organization-members/MembersModule';
import { errorText, useOrganization, useSend } from '@/features/organization-members/api';
import type { VRoute } from '@/features/vendor/organization/kit';
import { useRealAuth } from '@/services/auth/AuthProvider';
import type { Can } from '@/features/academy-exams/api';

export type ScreenProps = { route: VRoute; go: (r: VRoute) => void; toast: Toast };
export type Academy = ScreenProps & { id: string; path: string; can: Can; me: string; send: ReturnType<typeof useSend> };

/** Whether the person has a permission in any of their Academies. For the menu; a screen asks about the open Academy. */
export function useAnyAcademyCan(): Can {
  const { contexts } = useRealAuth();
  return (permission) => !!contexts?.academies.some((a) => a.permissions?.includes(permission));
}

export function AcademyScreen({ need, what, children, ...screen }: ScreenProps & { need: string; what: string; children: (a: Academy) => ReactNode }) {
  const { contexts, me } = useRealAuth();
  const { choices, organization, choose, data, error, reload } = useOrganization('academy');
  const send = useSend();
  if (!data) return error ? <ErrorState title="We couldn’t load your organizations" body={error.message} onRetry={() => void reload()} /> : <TableSkeleton />;
  if (!organization) return <EmptyState icon="building" title="No active Academy" body="You have no active membership in an Academy." />;
  const held = contexts?.academies.find((a) => a.academyId === organization.id)?.permissions ?? [];
  const can: Can = (permission) => held.includes(permission);
  const home = screen.route.page;
  return (
    <>
      {choices.length > 1 && <div className="mb-4 max-w-sm"><Field label="Academy" htmlFor="ax-org"><Select id="ax-org" value={organization.id} onChange={(id) => { choose(id); screen.go({ page: home, view: 'home' }); }} options={choices.map((o) => ({ value: o.id, label: o.name }))} /></Field></div>}
      {can(need)
        ? <div key={organization.id}>{children({ ...screen, id: organization.id, path: `/academies/${organization.id}`, can, me: me?.id ?? '', send })}</div>
        : <EmptyState icon="lock" title="Not available to your role" body={`Your role in ${organization.name} doesn’t include permission to ${what}. Ask an administrator if you need it.`} />}
    </>
  );
}

/** Runs a change, keeps the button busy, and shows the backend's own words if it is refused. */
export function useChange() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (change: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await change(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}

export type Confirmation = { title: string; body: ReactNode; label: string; icon: IconName; tone: 'success' | 'warning' | 'error' | 'info'; danger?: boolean; note?: 'optional' | 'required'; noteLabel?: string; blocked?: string | null };
export function ConfirmAction({ c, onConfirm, onClose }: { c: Confirmation; onConfirm: (note: string) => Promise<unknown>; onClose: () => void }) {
  const [note, setNote] = useState('');
  const { busy, error, run } = useChange();
  const missing = c.note === 'required' && !note.trim();
  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} title={c.title} icon={c.icon} tone={c.tone}
      footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button variant={c.danger ? 'destructive' : 'primary'} loading={busy} disabled={missing || !!c.blocked} onClick={() => void run(() => onConfirm(note.trim())).then((ok) => { if (ok) onClose(); })}>{c.label}</Button></>}>
      <div className="space-y-4 text-[14px] text-ink-2">
        <div>{c.body}</div>
        {c.blocked && <Alert tone="warning" title="This isn’t possible yet">{c.blocked}</Alert>}
        {c.note && !c.blocked && <Field label={c.noteLabel ?? 'Comment'} htmlFor="ax-note" required={c.note === 'required'} optional={c.note === 'optional'}><Textarea id="ax-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        {error && <Alert tone="error" title="Not done">{error}</Alert>}
      </div>
    </Modal>
  );
}

export const StatusBadge = ({ s }: { s: { label: string; tone: Tone } }) => <Badge tone={s.tone} dot>{s.label}</Badge>;
export const Table = ({ head, children, busy }: { head: string[]; children: ReactNode; busy?: boolean }) => (
  <div aria-busy={busy} className={cx('overflow-x-auto', busy && 'opacity-60')}><table className="w-full min-w-[720px]">
    <thead className="border-b border-line bg-surface-2"><tr>{head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-line text-[13px] text-ink-2">{children}</tbody>
  </table></div>
);
export const RowTitle = ({ title, sub, onClick }: { title: ReactNode; sub?: ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={cx('group block w-full max-w-[440px] cursor-pointer text-start', focusRing)}><span className="block truncate text-[14px] font-medium text-ink group-hover:text-brand-dark group-hover:underline">{title}</span>{sub && <span className="block truncate text-[12px] text-ink-3">{sub}</span>}</button>
);
export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="grid gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] text-ink-3">{k}</dt><dd className="break-words font-medium text-ink">{v}</dd></div>)}</dl>
);
/** A figure that opens the list behind it. */
export const Figure = ({ label, value, hint, onClick }: { label: string; value: number | undefined; hint?: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={cx('flex h-full cursor-pointer flex-col rounded-card border border-line bg-surface p-4 text-start shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-pop', focusRing)}>
    <span className="text-[13px] font-medium text-ink-2">{label}</span><span className="mt-1 text-[28px] font-semibold leading-tight tabular">{value ?? '–'}</span>{hint && <span className="mt-1 text-[12px] text-ink-3">{hint}</span>}
  </button>
);
/** Marks a screen that still works on sample data, so that nobody takes it for the Academy's own. */
export const SampleOnly = ({ what, children }: { what: string; children: ReactNode }) => (
  <><div className="mb-4"><Alert tone="warning" title="Sample data">{what}</Alert></div>{children}</>
);
export const query = (params: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]]))).toString();
