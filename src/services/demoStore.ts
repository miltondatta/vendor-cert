/* VCS Interactive Prototype · demonstration-data store.
   Holds every workspace's prototype state so it survives switching workspace, persona and page refresh.
   Browser storage only (localStorage); nothing leaves the browser. "Reset demo data" clears it. */
import type { KeepStore } from '@/app/unified/embed';

const KEY = 'vcs-prototype:data:v1';
const META = 'vcs-prototype:meta:v1';

const replacer = (_k: string, v: unknown) => (v instanceof Set ? { __set: [...v] } : v instanceof Map ? { __map: [...v] } : v);
const reviver = (_k: string, v: unknown) => {
  if (v && typeof v === 'object' && '__set' in (v as object)) return new Set((v as { __set: unknown[] }).__set);
  if (v && typeof v === 'object' && '__map' in (v as object)) return new Map((v as { __map: [unknown, unknown][] }).__map);
  return v;
};

type Listener = (key: string) => void;

class DemoStore implements KeepStore {
  private m = new Map<string, unknown>();
  private ls = new Set<Listener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor() {
    try { const raw = localStorage.getItem(KEY); if (raw) for (const [k, v] of Object.entries(JSON.parse(raw, reviver) as Record<string, unknown>)) this.m.set(k, v); } catch { /* fresh start */ }
  }
  has = (k: string) => this.m.has(k);
  get = (k: string) => this.m.get(k);
  set = (k: string, v: unknown) => { this.m.set(k, v); this.ls.forEach((f) => f(k)); this.save(); };
  delete = (k: string) => { this.m.delete(k); this.save(); };
  keys = (prefix: string) => [...this.m.keys()].filter((k) => k.startsWith(prefix));
  subscribe = (f: Listener) => { this.ls.add(f); return () => { this.ls.delete(f); }; };
  clear = () => { this.m.clear(); try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
  private save() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(this.m), replacer)); } catch { /* storage full or blocked: keep in memory */ }
    }, 250);
  }
}
export const demo = new DemoStore();

/** Prototype session (who is simulated, which workspace, toolbar state) — kept apart from demo data. */
export type Meta = { role: string; person: string; toolbar: 'open' | 'min'; journey?: { id: string; step: number } | null };
export const readMeta = (): Meta | null => { try { const r = localStorage.getItem(META); return r ? JSON.parse(r) as Meta : null; } catch { return null; } };
export const writeMeta = (m: Meta) => { try { localStorage.setItem(META, JSON.stringify(m)); } catch { /* ignore */ } };
