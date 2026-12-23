/* ILLUSTRATIVE SAMPLE DATA — stands in for the marketplace API (NestJS → PostgreSQL).
   The taxonomy is a recursive tree of unlimited depth owned by the Platform Admin;
   the UI walks it generically and never hardcodes industries or categories.
   Organizations, certification names and figures are fictional. */
/* Milestone 3: sample records are loaded from src/data/seed/marketplace/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Cert, Product, TaxNode, Academy } from '@/types/marketplace';
export type * from '@/types/marketplace';
export const TAXONOMY: TaxNode[] = dataset('marketplace/taxonomy');

/* generic tree helpers — work at any depth */
export const findPath = (id: string, nodes = TAXONOMY, trail: TaxNode[] = []): TaxNode[] | null => {
  for (const n of nodes) { const t = [...trail, n]; if (n.id === id) return t; if (n.children) { const r = findPath(id, n.children, t); if (r) return r; } }
  return null;
};
export const descendants = (n: TaxNode): string[] => [n.id, ...(n.children ?? []).flatMap(descendants)];
export const countNodes = (n: TaxNode): number => (n.children ?? []).reduce((a, c) => a + 1 + countNodes(c), 0);
export const ACADEMIES: Academy[] = dataset('marketplace/vendors');
export const CERTS: Cert[] = dataset('marketplace/certs');
export const PRODUCTS: Product[] = dataset('marketplace/products');

export const academyOf = (id: string) => ACADEMIES.find((v) => v.id === id)!;
export const certOf = (id: string) => CERTS.find((c) => c.id === id)!;
/* Products of Academy examinations at every version that was published (Academy initiative · Milestone 8). They are not listed;
   candidates who hold an earlier version, or an examination that is no longer offered, still see what they took. */
const HELD = new Map<string, Product>();
export const holdProduct = (p: Product, v: number, latest: boolean) => { HELD.set(`${p.id}@${v}`, p); if (latest || !HELD.has(p.id)) HELD.set(p.id, p); };
export const productOf = (id: string) => (PRODUCTS.find((p) => p.id === id) ?? HELD.get(id))!;
/** The product as it was at an examination version; the current product when that version is not known. */
export const productAt = (id: string, v?: number) => (v != null ? HELD.get(`${id}@${v}`) : undefined) ?? productOf(id);
/** Products shown in catalogue browse lists (invitation-only exam products are left out). */
export const listedProducts = () => PRODUCTS.filter((p) => !p.unlisted);
export const industryOfCert = (c: Cert) => findPath(c.categoryId)![0];
export const categoryOfCert = (c: Cert) => { const p = findPath(c.categoryId)!; return p[p.length - 1]; };
export const certCountUnder = (n: TaxNode) => { const ids = descendants(n); return CERTS.filter((c) => ids.includes(c.categoryId)).length; };
export const productCountUnder = (n: TaxNode) => { const ids = descendants(n); return listedProducts().filter((p) => ids.includes(certOf(p.certId).categoryId)).length; };
export const fmtPrice = (n: number, cur = 'USD') => (n === 0 ? 'Free' : new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n));
export const fmtDuration = (m: number) => (m === 0 ? 'Untimed' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const ALL_LANGS = dataset('marketplace/all-langs');
