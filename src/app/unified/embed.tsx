/* VCS · Interactive prototype integration layer.
   Lets a milestone host (public, admin, Academy, candidate, corporate) run inside the unified prototype shell.
   Every export here is inert when no unified provider is present, so each milestone build behaves exactly as approved. */
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { IconName } from '@/components/icons';
import type { MenuItem } from '@/components/ui';

/* ---------------- demo-state store ---------------- */
/** Key/value store that keeps a host's demonstration state across workspace switches and page refreshes (browser storage only). */
export type KeepStore = { has: (k: string) => boolean; get: (k: string) => unknown; set: (k: string, v: unknown) => void };
export const KeepCtx = createContext<{ store: KeepStore; ns: string } | null>(null);

type Init<T> = T | (() => T);
type Update<T> = T | ((prev: T) => T);

/** Drop-in replacement for useState. Inside the unified prototype the value is read from and written to the demo store
 *  under `<namespace>:<key>`; standalone it is plain component state. */
export function useKeep<T>(key: string, init: Init<T>) {
  const k = useContext(KeepCtx);
  const full = k ? `${k.ns}:${key}` : key;
  const [v, setV] = useState<T>(() => (k && k.store.has(full) ? (k.store.get(full) as T) : typeof init === 'function' ? (init as () => T)() : init));
  const ref = useRef(v);
  ref.current = v;
  const set = useCallback((u: Update<T>) => {
    const n = typeof u === 'function' ? (u as (p: T) => T)(ref.current) : u;
    ref.current = n;
    k?.store.set(full, n);
    setV(n);
  }, [k, full]);
  return [v, set] as const;
}

/* ---------------- embedding contract ---------------- */
/** What the unified prototype hands a host. Route and persona are owned by the unified app (URL + persona selector). */
export type Embed<R, P = string> = {
  route: R;
  setRoute: (r: R) => void;
  persona: P;
  /** Host-initiated persona change (e.g. a reviewer jump that needs another role). */
  setPersona: (p: P) => void;
  /** Toolbar slot where the host renders its reviewer tools (jump list, simulators). */
  tools: HTMLElement | null;
};

/* ---------------- unified workspace menu ---------------- */
export type UnifiedWs = { id: string; label: string; icon: IconName; current: boolean; onSelect: () => void };
/** The signed-in account and what its menu offers in every workspace. */
export type UnifiedT = {
  workspaces: UnifiedWs[]; signOut: () => void; manageAccount: () => void;
  who: string; email: string;
  /** The account's real role in the current workspace. */
  role?: string;
  /** Entries only this account gets (e.g. role administration). */
  extra: MenuItem[];
};
export const UnifiedCtx = createContext<UnifiedT | null>(null);
export const useUnified = () => useContext(UnifiedCtx);

const WS_ITEM = /^(Candidate workspace|Academy workspace|Corporate workspace|Switch workspace|Sign out|Log out|Workspaces)/;
/** Replaces a portal's own workspace and sign-out entries with the signed-in account's (only the workspaces it has a role in). */
export function unifyMenu(items: MenuItem[], u: UnifiedT | null): MenuItem[] {
  if (!u) return items;
  const rest = items.filter((i) => i.divider || !WS_ITEM.test(i.label));
  const out: MenuItem[] = [
    ...u.workspaces.map((w) => ({ label: w.label, icon: w.icon, checked: w.current, onSelect: w.onSelect })),
    { label: '', divider: true },
    ...rest,
    ...u.extra,
    { label: '', divider: true },
    { label: 'Sign out', icon: 'logout', onSelect: u.signOut },
  ];
  return out.filter((i, n, a) => !(i.divider && (n === 0 || a[n - 1].divider || n === a.length - 1)));
}
