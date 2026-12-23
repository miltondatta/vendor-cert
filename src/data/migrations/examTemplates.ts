/* Certification catalogue upgrade (Academy initiative · Milestone 3). Runs once, on data saved before collections
   schema 4: adds the new catalogue records and the fields older records don't have. Saved values always win, no record
   is removed, and versions that are verified, published or superseded are left exactly as they were saved. */
import { completeDraft } from '@/services/blueprints/model';
import type { BlueprintVersion, Certification, CertificationAuthority, CertificationBlueprint } from '@/types/certifications';

/** Sample-data version before this upgrade. */
export const PRE_TEMPLATES_SEED_VERSION = '52ddfebcdd8ed70c';

/** Saved collection → the screen-state key where Platform Admin's changes to it are kept. */
export const CATALOGUE_STORE = {
  'certifications/providers': 'adm:bp:providers',
  'certifications/certifications': 'adm:bp:certifications',
  'certifications/blueprints': 'adm:bp:blueprints',
} as const;
export type CatalogueKey = keyof typeof CATALOGUE_STORE;
export const isCatalogueKey = (k: string): k is CatalogueKey => k in CATALOGUE_STORE;

const IN_PROGRESS = ['Draft', 'AI Research Completed', 'Needs Review'];
const version = (v: BlueprintVersion) => (IN_PROGRESS.includes(v.status) ? completeDraft(v) : v);

const DEFAULTS: { [K in CatalogueKey]: (row: never) => object } = {
  'certifications/providers': (a: CertificationAuthority) => ({ code: a.id.replace(/^PRV-/, ''), officialDomains: [], logo: null, createdAt: null, updatedAt: null }),
  'certifications/certifications': () => ({ officialExamGuideUrl: null, createdAt: null, updatedAt: null }),
  'certifications/blueprints': (t: CertificationBlueprint) => ({ templateCode: t.id.replace(/^BP-/, 'TPL-'), description: '', createdAt: null, updatedAt: null, createdBy: null, updatedBy: null }),
};

export function upgradeCatalogue<T>(key: CatalogueKey, saved: T, seed: unknown): T {
  type Row = { id: string };
  const rows = saved as Row[], base = seed as Row[];
  const out = rows.map((r) => {
    const s = base.find((x) => x.id === r.id);
    const row = { ...DEFAULTS[key](r as never), ...s, ...r };
    if (key === 'certifications/blueprints') return { ...row, versions: (r as CertificationBlueprint).versions.map(version) };
    // A certification that had no template gets the link to its new draft template.
    if (key === 'certifications/certifications') return { ...row, blueprintId: (r as Certification).blueprintId ?? (s as Certification | undefined)?.blueprintId ?? null };
    return row;
  });
  return [...out, ...structuredClone(base.filter((s) => !rows.some((r) => r.id === s.id)))] as T;
}
