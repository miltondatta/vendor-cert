/* Vendor → Academy terminology migration (Academy initiative · Milestone 2).
   Data saved in the browser before this migration uses the old names. normalizeAcademyData() rewrites it to the
   current names whenever saved data or an old link is read; writes always use the current names.

   Only names listed here change. Record ids, ownership values, storage keys ('ven:exams', 'pub:vendorApp', …) and
   dataset keys ('vendor/questions/questions', …) stay as they are. Sample-data sentences are updated once, only in data
   saved before the migration (schema < 3), and never in questions, banks or examinations, so text typed by a user stays.
   The function is safe to run again on data that is already current. */

/** Seed version of the sample data before the migration. Saved data of this version matches the current seed once normalized. */
export const PRE_ACADEMY_SEED_VERSION = 'f68697160326d1aa';

/** Record fields and lookup keys. */
const KEYS: Record<string, string> = {
  vendors: 'academies',
  vendorId: 'academyId',
  vendor: 'academy',
  activeVendors: 'activeAcademies',
  pendingVendors: 'pendingAcademies',
  Vendor: 'Academy',
  vendorEarn: 'academyEarn',
  marketVendorId: 'marketAcademyId',
  vendorName: 'academyName',
  vendorPass: 'academyPass',
};

/** Fixed values, by the field that holds them. The same word in any other field is left alone. */
const VALUES: Record<string, Record<string, string>> = {
  type: { Vendor: 'Academy', 'Vendor Member': 'Academy Member', 'Vendor Profile': 'Academy Profile' },
  audience: { Vendor: 'Academy' },
  scope: { Vendor: 'Academy' },
  source: { 'Vendor access code': 'Academy access code', vendor: 'academy' },
  method: { 'Vendor access code': 'Academy access code' },
  kind: { vendor: 'academy', 'vendor-response': 'academy-response', 'vendor-application': 'academy-application' },
  home: { vendor: 'academy' },
  ws: { vendor: 'academy' },
  intent: { vendor: 'academy' },
  reason: { vendor: 'academy' },
  name: { 'vendor-apply': 'academy-apply', 'vendor-status': 'academy-status' },
  page: { 'become-vendor': 'become-academy' },
};

/** Sample-data sentences and labels, matched as a whole. */
const SEED_TEXT: Record<string, string> = {
  'Prices are set by vendors in USD.':
    'Prices are set by Academies in USD.',
  'No. VCS products are independent practice exams created by vendors on the marketplace. They don’t award certifications, and practice results don’t guarantee an official result.':
    'No. VCS products are independent practice exams created by Academies on the marketplace. They don’t award certifications, and practice results don’t guarantee an official result.',
  'Each vendor decides when answers and explanations are shown. Some secure items are never shown.':
    'Each Academy decides when answers and explanations are shown. Some secure items are never shown.',
  'Refunds are reviewed by VCS. Requests are usually accepted within 14 days if no attempt has been started. Vendor-specific terms are shown on each product.':
    'Refunds are reviewed by VCS. Requests are usually accepted within 14 days if no attempt has been started. Academy-specific terms are shown on each product.',
  'Lumen workshop access code (vendor-issued)':
    'Lumen workshop access code (Academy-issued)',
  'Replaced by the July 2026 exam update. Kept for historical comparison only; never selectable by vendors.':
    'Replaced by the July 2026 exam update. Kept for historical comparison only; never selectable by Academies.',
  'submitted a vendor application for Brightpath Learning':
    'submitted an Academy application for Brightpath Learning',
  'submitted a vendor application for Ledgerline Finance Institute':
    'submitted an Academy application for Ledgerline Finance Institute',
  'Suspended: copyright complaint from a certification body regarding 2 published exams. Awaiting vendor response.':
    'Suspended: copyright complaint from a certification body regarding 2 published exams. Awaiting Academy response.',
  'Organization Owner':
    'Academy Owner',
  'Organization Administrator':
    'Academy Admin',
  'Vendor members':
    'Academy members',
  'Correction — vendor earnings recorded twice on a corporate order':
    'Correction — Academy earnings recorded twice on a corporate order',
  'Scheduled vendor-specific rule.':
    'Scheduled Academy-specific rule.',
  'Vendor balance adjustment with reason.':
    'Academy balance adjustment with reason.',
  'Vendor earnings report · Oct 2026':
    'Academy earnings report · Oct 2026',
  'Re-issued after PO-2610-02 failed; vendor confirmed corrected beneficiary name':
    'Re-issued after PO-2610-02 failed; Academy confirmed corrected beneficiary name',
  'Beneficiary bank rejected the transfer: account name mismatch. Funds returned to the vendor balance.':
    'Beneficiary bank rejected the transfer: account name mismatch. Funds returned to the Academy balance.',
  'Vendor Starter':
    'Academy Starter',
  'Vendor Professional':
    'Academy Professional',
  'For established vendors with larger catalogues.':
    'For established Academies with larger catalogues.',
  'Vendor Enterprise':
    'Academy Enterprise',
  'Default commission on every marketplace sale when no industry or vendor rule applies.':
    'Default commission on every marketplace sale when no industry or Academy rule applies.',
  'Negotiated vendor rate under the 2026 partner agreement.':
    'Negotiated Academy rate under the 2026 partner agreement.',
  'Vendor member (1 org)':
    'Academy member (1 org)',
  'One active vendor membership':
    'One active Academy membership',
  '2 vendor · 2 corporate · 2 invitations':
    '2 Academy · 2 corporate · 2 invitations',
  'submitted the vendor application for Brightpath Learning':
    'submitted the Academy application for Brightpath Learning',
  'submitted the vendor application for Ledgerline Finance Institute':
    'submitted the Academy application for Ledgerline Finance Institute',
  'submitted the vendor application for SkyBridge Aviation Training':
    'submitted the Academy application for SkyBridge Aviation Training',
  'submitted the vendor application for Nimbus Cloud Academy':
    'submitted the Academy application for Nimbus Cloud Academy',
  'submitted the vendor application for CareBridge Nursing Institute':
    'submitted the Academy application for CareBridge Nursing Institute',
  'submitted the vendor application for Ironclad Safety Training':
    'submitted the Academy application for Ironclad Safety Training',
  'submitted the vendor application for Vertex Data Labs':
    'submitted the Academy application for Vertex Data Labs',
  'submitted the vendor application for Forge Manufacturing Skills':
    'submitted the Academy application for Forge Manufacturing Skills',
  'submitted the vendor application for Sentinel Cyber Academy':
    'submitted the Academy application for Sentinel Cyber Academy',
  'Organization moved to Active · vendor workspace enabled':
    'Organization moved to Active · Academy workspace enabled',
  'submitted the vendor application for EduPath Teacher Prep':
    'submitted the Academy application for EduPath Teacher Prep',
  'submitted the vendor application for Rapid Cert Answers':
    'submitted the Academy application for Rapid Cert Answers',
  'submitted the vendor application for Summit Finance Academy':
    'submitted the Academy application for Summit Finance Academy',
  'submitted the vendor application for Northwind Certification Co.':
    'submitted the Academy application for Northwind Certification Co.',
  'submitted the vendor application for Meridian Health Academy':
    'submitted the Academy application for Meridian Health Academy',
  'submitted the vendor application for Atlas Engineering Group':
    'submitted the Academy application for Atlas Engineering Group',
  'submitted the vendor application for Quantia Data School':
    'submitted the Academy application for Quantia Data School',
  'submitted the vendor application for Cornerstone PM Partners':
    'submitted the Academy application for Cornerstone PM Partners',
  'Brightpath Learning — public vendor profile':
    'Brightpath Learning — public Academy profile',
  'New vendor profile submitted with the vendor application. Publishes only after verification approval.':
    'New Academy profile submitted with the Academy application. Publishes only after verification approval.',
  'EduPath Teacher Prep — public vendor profile':
    'EduPath Teacher Prep — public Academy profile',
  'Cornerstone PM Partners — public vendor profile':
    'Cornerstone PM Partners — public Academy profile',
  'Report was about a display bug (fixed by vendor). No policy issue.':
    'Report was about a display bug (fixed by Academy). No policy issue.',
  'Vendor profile reviewed':
    'Academy profile reviewed',
  'RPT-5509: display bug, fixed by vendor. No violation found.':
    'RPT-5509: display bug, fixed by Academy. No violation found.',
  'Vendor member':
    'Academy member',
  'Vendor replied to a review with abusive language.':
    'Academy replied to a review with abusive language.',
  'Ship operations and port logistics. Deactivated pending vendor demand.':
    'Ship operations and port logistics. Deactivated pending Academy demand.',
  'Vendor Owner':
    'Academy Owner',
  'Vendor Exam Manager':
    'Academy Exam Manager',
  'Vendor Question Author':
    'Academy Question Author',
  'Vendor Reviewer':
    'Academy Reviewer',
  'Vendor Finance Manager':
    'Academy Finance Manager',
  'Vendor Admin':
    'Academy Admin',
  'Vendor Analyst':
    'Academy Analyst',
  'Vendor Workspace':
    'Academy Workspace',
  'Shows the Sample Cloud Security Council logo. Vendors can’t use another organization’s marks.':
    'Shows the Sample Cloud Security Council logo. Academies can’t use another organization’s marks.',
  'Payments are processed by VCS through its payment provider. Card details are never shared with the vendor.':
    'Payments are processed by VCS through its payment provider. Card details are never shared with the Academy.',
  'First purchase from this vendor only':
    'First purchase from this Academy only',
  'About the vendor':
    'About the Academy',
  'updated the public vendor description':
    'updated the public Academy description',
  'Change profile, business, contact and public vendor information.':
    'Change profile, business, contact and public Academy information.',
  'View vendor earnings':
    'View Academy earnings',
  'Approve or reject vendor verification':
    'Approve or reject Academy verification',
  'Approve and process vendor payouts':
    'Approve and process Academy payouts',
};

const own = (o: Record<string, string> | undefined, k: string) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
export const currentName = (name: string) => own(KEYS, name) ?? name;

/** Returns `value` with the current names (and current sample sentences when `sampleText`). Unchanged values keep their identity. */
export function normalizeAcademyData<T>(value: T, sampleText = true): T {
  return walk(value, '', sampleText) as T;
}
function walk(v: unknown, field: string, text: boolean): unknown {
  if (typeof v === 'string') return own(VALUES[field], v) ?? (text ? own(SEED_TEXT, v) : undefined) ?? v;
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) { const out = v.map((x) => walk(x, field, text)); return out.some((x, i) => x !== v[i]) ? out : v; }
  if (v instanceof Set) { const a = [...v]; const out = walk(a, field, text) as unknown[]; return out === a ? v : new Set(out); }
  if (v instanceof Map) { const a = [...v]; const out = a.map(([k, x]) => [k, walk(x, typeof k === 'string' ? k : '', text)] as const); return out.some(([, x], i) => x !== a[i][1]) ? new Map(out) : v; }
  const proto = Object.getPrototypeOf(v); if (proto !== Object.prototype && proto !== null) return v;
  const src = v as Record<string, unknown>;
  const out: Record<string, unknown> = {}; let changed = false;
  for (const [k, x] of Object.entries(src)) {
    const name = currentName(k);
    // A record that somehow holds both names keeps the current one, so an owner is never stored twice.
    if (name !== k && name in src) { changed = true; continue; }
    const y = walk(x, k, text);
    if (name !== k || y !== x) changed = true;
    out[name] = y;
  }
  return changed ? out : v;
}

/** Saved screen state: { 'pub:intent': …, 'ven:exams': … }. The store keys themselves are kept. */
const AUTHORED = /^ven:(questions|banks|exams)$/;
export function normalizeAcademyState(data: Record<string, unknown>, sampleText = true): { data: Record<string, unknown>; changed: boolean } {
  let changed = false;
  const out = Object.fromEntries(Object.entries(data).map(([k, v]) => { const y = walk(v, k.slice(k.lastIndexOf(':') + 1), sampleText && !AUTHORED.test(k)); if (y !== v) changed = true; return [k, y]; }));
  return { data: changed ? out : data, changed };
}
