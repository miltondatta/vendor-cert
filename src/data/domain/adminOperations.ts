/* VCS · Milestone 5 · Platform Admin – Operations — illustrative demonstration data only.
   Builds on the Milestone 4 records (organizations, users) and the Milestone 2 marketplace taxonomy, so every
   application, taxonomy item and moderation case links to something the earlier screens already show. */
/* Milestone 3: sample records are loaded from src/data/seed/platform/operations/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { AppEvent, Application, CheckKey, ModCase, ModEvent, Report, ReportCat, TaxChange, TaxItem, TaxKind } from '@/types/adminOperations';
export type * from '@/types/adminOperations';
import { ORGS0, USERS0, type AdminUser, type Org } from '@/data/domain/admin';
import { PRODUCTS, certOf, type TaxNode } from '@/data/domain/marketplace';

/* ================= people ================= */
export const REVIEWERS = dataset('platform/operations/reviewers');
/** Platform role of a VCS reviewer or moderator, and “Name · Role” for anywhere work is assigned to them. */
export const adminRole = (name: string): string => dataset('platform/finance/admin-sessions').find((s) => s.admin === name)?.role ?? 'Platform Admin';
export const adminWithRole = (name: string) => `${name} · ${adminRole(name)}`;
const EXTRA_USERS: AdminUser[] = dataset('platform/operations/extra-users');
export const USERS_M5: AdminUser[] = [...USERS0, ...EXTRA_USERS];

/* ================= organizations (M4 set + new Academy applicants) ================= */
const EXTRA_ORGS: Org[] = dataset('platform/operations/extra-orgs');
export const ORGS_M5: Org[] = [...ORGS0, ...EXTRA_ORGS];
export const CHECKLIST: { k: CheckKey; label: string; hint: string }[] = dataset('platform/operations/checklist');
const ALL_DONE: Record<CheckKey, boolean> = dataset('platform/operations/all-done');
const NONE: Record<CheckKey, boolean> = dataset('platform/operations/none');
const ev = (id: string, at: string, actor: string, kind: AppEvent['kind'], text: string, detail?: string): AppEvent => ({ id, at, actor, kind, text, detail });
export const APPS0: Application[] = dataset('platform/operations/apps');
export const VERIFY_SERIES = dataset('platform/operations/verify-series');
export const REVIEW_TARGET_DAYS = 5;
export const KIND_LABEL: Record<TaxKind, string> = dataset('platform/operations/kind-label');
export const KIND_PLURAL: Record<TaxKind, string> = dataset('platform/operations/kind-plural');
const KINDS: TaxKind[] = dataset('platform/operations/kinds');
const IND_CODE: Record<string, string> = dataset('platform/operations/ind-code');
const abbr = (s: string) => s.replace(/&/g, ' ').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 4) || 'X';
const usage = (n: TaxNode) => { const ids = (function d(x: TaxNode): string[] { return [x.id, ...(x.children ?? []).flatMap(d)]; })(n); return PRODUCTS.filter((p) => ids.includes(certOf(p.certId).categoryId)).length; };
export const TAX0: TaxItem[] = dataset('platform/operations/tax');
export const TAX_HISTORY0: TaxChange[] = dataset('platform/operations/tax-history');
export const REPORT_CATS: ReportCat[] = dataset('platform/operations/report-cats');
export const CASES0: ModCase[] = dataset('platform/operations/cases');
export const REPORTS0: Report[] = dataset('platform/operations/reports');
export const MOD_HISTORY0: ModEvent[] = dataset('platform/operations/mod-history');
export const MOD_SERIES = dataset('platform/operations/mod-series');
