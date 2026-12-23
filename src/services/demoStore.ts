/* VCS Interactive Prototype · demonstration-data store.
   Holds every workspace's prototype state so it survives switching workspace, persona and page refresh.
   Browser storage only (localStorage); nothing leaves the browser. "Reset demo data" clears it.

   Versioned (Milestone 6): the saved value is an envelope { schema, seedVersion, savedAt, data }.
   - schema 1 (the bare object saved before Milestone 6, key ...:v1) is migrated on first load;
   - schema 2 data still uses the old Vendor names; it is rewritten to the Academy names whenever it is read;
   - a damaged or newer-schema value is kept aside as a backup and the prototype starts from the sample data;
   - data saved from another version of the seed files is kept, and the app offers a reset;
   - save failures (storage full or blocked) are reported once; the data stays in memory for this session. */
import type { KeepStore } from '@/app/unified/embed';
import { PRE_SAMPLES_SEED_VERSION, PRE_TEMPLATES_SEED_VERSION } from '@/data/migrations/examTemplates';
import { PRE_EXAMPLES_SEED_VERSION } from '@/data/migrations/standardExamples';
import { PRE_ACADEMY_SEED_VERSION, normalizeAcademyState } from '@/data/migrations/academyTerminology';
import { SEED_VERSION } from '@/data/seed';

export const STORE_SCHEMA = 3;
const KEY = 'vcs-prototype:data:v2';
const LEGACY_KEY = 'vcs-prototype:data:v1';
const BACKUP_KEY = 'vcs-prototype:data:backup';
const META = 'vcs-prototype:meta:v1';
/** Every browser-storage key this prototype uses starts with one of these. */
export const STORAGE_PREFIXES = ['vcs-prototype:', 'vcs-demo:'];

type Envelope = { schema: number; seedVersion: string; savedAt: string; data: Record<string, unknown> };

const replacer = (_k: string, v: unknown) => (v instanceof Set ? { __set: [...v] } : v instanceof Map ? { __map: [...v] } : v);
const reviver = (_k: string, v: unknown) => {
  if (v && typeof v === 'object' && '__set' in (v as object)) return new Set((v as { __set: unknown[] }).__set);
  if (v && typeof v === 'object' && '__map' in (v as object)) return new Map((v as { __map: [unknown, unknown][] }).__map);
  return v;
};
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Something the store or the collection loader had to repair or could not do. Shown to the user by the app. */
export type StorageIssue = {
  kind: 'migrated' | 'damaged' | 'newer-version' | 'seed-changed' | 'unsaved' | 'unavailable';
  detail: string;
};
const issues: StorageIssue[] = [];
export const reportIssue = (i: StorageIssue) => { if (!issues.some((x) => x.kind === i.kind && x.detail === i.detail)) issues.push(i); };
export const storageIssues = (): readonly StorageIssue[] => issues;

type Listener = (key: string) => void;
type ErrorListener = (e: unknown) => void;

const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const safeRemove = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

class DemoStore implements KeepStore {
  private m = new Map<string, unknown>();
  private ls = new Set<Listener>();
  private errs = new Set<ErrorListener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failed = false;
  /** Keys this tab changed or removed since its last write. Every other key is taken from what other tabs saved,
      so two tabs (e.g. Platform Admin and an Academy) never overwrite each other's changes. */
  private dirty = new Set<string>();
  private removed = new Set<string>();
  constructor() {
    this.load();
    if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue !== null) this.adopt(e.newValue); });
  }

  /** The data currently saved in browser storage (by any tab), or null when there is none or it cannot be read. */
  private readSaved(raw = safeGet(KEY)): Record<string, unknown> | null {
    if (raw === null) return null;
    try { const env: unknown = JSON.parse(raw, reviver); return isRecord(env) && isRecord(env.data) ? normalizeAcademyState(env.data, !(Number(env.schema) >= STORE_SCHEMA)).data : null; } catch { return null; }
  }
  /** Takes over what another tab saved, except keys this tab has changed and not written yet. Listeners are told. */
  private adopt(raw: string) {
    const data = this.readSaved(raw); if (!data) return;
    const changed: string[] = [];
    const same = (a: unknown, b: unknown) => { try { return JSON.stringify(a, replacer) === JSON.stringify(b, replacer); } catch { return false; } };
    for (const [k, v] of Object.entries(data)) {
      if (this.dirty.has(k) || this.removed.has(k)) continue;
      if (!this.m.has(k) || !same(this.m.get(k), v)) { this.m.set(k, v); changed.push(k); }
    }
    for (const k of [...this.m.keys()]) if (!(k in data) && !this.dirty.has(k)) { this.m.delete(k); changed.push(k); }
    changed.forEach((k) => this.ls.forEach((f) => f(k)));
  }

  private load() {
    const raw = safeGet(KEY);
    if (raw !== null) {
      let env: unknown;
      try { env = JSON.parse(raw, reviver); } catch { env = undefined; }
      if (!isRecord(env) || typeof env.schema !== 'number' || !isRecord(env.data)) {
        safeSet(BACKUP_KEY, raw); safeRemove(KEY);
        reportIssue({ kind: 'damaged', detail: 'Saved screen data was damaged and could not be read. The workspaces started from the sample data; a copy of the damaged data was kept in this browser.' });
        return;
      }
      if (env.schema > STORE_SCHEMA) {
        safeSet(BACKUP_KEY, raw); safeRemove(KEY);
        reportIssue({ kind: 'newer-version', detail: 'Saved screen data comes from a newer version of the prototype and cannot be used by this one. The workspaces started from the sample data; the newer data was kept aside.' });
        return;
      }
      const { data, changed } = normalizeAcademyState(env.data, env.schema < STORE_SCHEMA);
      this.fill(data);
      if (changed || env.schema < STORE_SCHEMA) {
        this.writeNow();
        reportIssue({ kind: 'migrated', detail: 'Saved screen data was updated to the Academy terminology. No records were removed.' });
      }
      if (![SEED_VERSION, PRE_ACADEMY_SEED_VERSION, PRE_TEMPLATES_SEED_VERSION, PRE_SAMPLES_SEED_VERSION, PRE_EXAMPLES_SEED_VERSION].includes(String(env.seedVersion))) reportIssue({ kind: 'seed-changed', detail: 'Saved screen data was created with a different version of the sample data. Some screens may not match until you reset the demo data.' });
      return;
    }
    const legacy = safeGet(LEGACY_KEY);
    if (legacy === null) return;
    try {
      const data: unknown = JSON.parse(legacy, reviver);
      if (!isRecord(data)) throw new Error('not an object');
      this.fill(normalizeAcademyState(data).data);
      this.writeNow();
      safeRemove(LEGACY_KEY);
      reportIssue({ kind: 'migrated', detail: 'Saved screen data was upgraded to the current storage format.' });
    } catch {
      safeSet(BACKUP_KEY, legacy); safeRemove(LEGACY_KEY);
      reportIssue({ kind: 'damaged', detail: 'Saved screen data from an earlier version was damaged. The workspaces started from the sample data.' });
    }
  }
  private fill(data: Record<string, unknown>) { for (const [k, v] of Object.entries(data)) this.m.set(k, v); }

  has = (k: string) => this.m.has(k);
  get = (k: string) => this.m.get(k);
  set = (k: string, v: unknown) => { this.m.set(k, v); this.dirty.add(k); this.removed.delete(k); this.ls.forEach((f) => f(k)); this.save(); };
  delete = (k: string) => { if (!this.m.delete(k)) return; this.removed.add(k); this.dirty.delete(k); this.ls.forEach((f) => f(k)); this.save(); };
  /** Removes several keys with one save (workspace reset). */
  deleteMany = (ks: string[]) => { let any = false; for (const k of ks) if (this.m.delete(k)) { any = true; this.removed.add(k); this.dirty.delete(k); } if (any) { ks.forEach((k) => this.ls.forEach((f) => f(k))); this.save(); } };
  keys = (prefix: string) => [...this.m.keys()].filter((k) => k.startsWith(prefix));
  subscribe = (f: Listener) => { this.ls.add(f); return () => { this.ls.delete(f); }; };
  /** Called once per session when saving fails (storage full or blocked). */
  onSaveError = (f: ErrorListener) => { this.errs.add(f); return () => { this.errs.delete(f); }; };
  clear = () => { if (this.timer) clearTimeout(this.timer); this.timer = null; this.m.clear(); this.dirty.clear(); this.removed.clear(); [KEY, LEGACY_KEY, BACKUP_KEY].forEach(safeRemove); };
  /** Writes pending changes immediately (before a reload). */
  flush = () => { if (this.timer) { clearTimeout(this.timer); this.timer = null; this.writeNow(); } };

  private writeNow() {
    // Merge first: keep what other tabs saved for every key this tab did not change.
    const saved = this.readSaved();
    if (saved) for (const [k, v] of Object.entries(saved)) if (!this.dirty.has(k) && !this.removed.has(k)) this.m.set(k, v);
    const env: Envelope = { schema: STORE_SCHEMA, seedVersion: SEED_VERSION, savedAt: new Date().toISOString(), data: Object.fromEntries(this.m) };
    let ok = false; let err: unknown;
    try { localStorage.setItem(KEY, JSON.stringify(env, replacer)); ok = true; } catch (e) { err = e; }
    if (!ok && !this.failed) {
      this.failed = true;
      reportIssue({ kind: 'unsaved', detail: 'Changes could not be saved in this browser (storage full or blocked). They are kept until the page is closed.' });
      this.errs.forEach((f) => f(err));
    }
    if (ok) { this.failed = false; this.dirty.clear(); this.removed.clear(); }
  }
  private save() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; this.writeNow(); }, 250);
  }
}
export const demo = new DemoStore();
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => demo.flush());

/** Prototype session (who is simulated, which workspace, toolbar state) — kept apart from demo data. */
export type Meta = { role: string; person: string; toolbar: 'open' | 'min'; journey?: { id: string; step: number } | null };
export const readMeta = (): Meta | null => {
  try {
    const r = localStorage.getItem(META); if (!r) return null;
    const m: unknown = JSON.parse(r);
    if (!isRecord(m) || typeof m.role !== 'string' || typeof m.person !== 'string') return null;
    return { role: m.role, person: m.person, toolbar: m.toolbar === 'min' ? 'min' : 'open', journey: isRecord(m.journey) && typeof m.journey.id === 'string' && typeof m.journey.step === 'number' ? { id: m.journey.id, step: m.journey.step } : null };
  } catch { return null; }
};
export const writeMeta = (m: Meta) => { safeSet(META, JSON.stringify(m)); };
