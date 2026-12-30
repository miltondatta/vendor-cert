/* VCS Interactive Prototype · client-side routing (History API, no dependency).
   Each workspace keeps the typed route object its milestone host already uses; this file only maps those objects to readable
   URLs and back, so browser back/forward, refresh and direct links work. No server routes exist. */
import { useEffect, useState } from 'react';
import type { WsId } from '@/data/domain/personas';
import { normalizeAcademyData } from '@/data/migrations/academyTerminology';

type R = Record<string, unknown>;
/** [path pattern, route template]. ':x' segments fill route field x; remaining route fields travel in the query string. */
type Entry = [string, R];

const ext = (base: string, section: string, home?: string): Entry[] => [
  ...(home ? [[base, { name: 'ext', section, view: home }] as Entry] : []),
  [`${base}/:view/:id`, { name: 'ext', section }], [`${base}/:view`, { name: 'ext', section }], [base, { name: 'ext', section }],
];
const page = (base: string, p: string, home?: string): Entry[] => [
  ...(home ? [[base, { page: p, view: home }] as Entry] : []),
  [`${base}/:view/:id`, { page: p }], [`${base}/:view`, { page: p }], [base, { page: p }],
];

export const TABLES: Record<Exclude<WsId, 'public'> | 'market' | 'auth', Entry[]> = {
  market: [
    ['/marketplace', { name: 'home' }], ['/marketplace/industries', { name: 'industries' }], ['/marketplace/categories/:id', { name: 'category' }],
    ['/marketplace/categories', { name: 'industries' }], ['/marketplace/search', { name: 'search' }], ['/marketplace/academies/:id', { name: 'academy' }],
    ['/marketplace/academies', { name: 'academies' }], ['/marketplace/products/:id', { name: 'product' }], ['/marketplace/products', { name: 'search' }],
    ['/marketplace/cart', { name: 'cart' }], ['/marketplace/checkout/:status', { name: 'confirmation' }],
  ],
  auth: [
    ['/auth/sign-in', { name: 'login' }], ['/auth/sign-up', { name: 'signup' }],
    ['/auth/candidate-registration', { name: 'register', intent: 'candidate' }], ['/auth/academy-registration', { name: 'register', intent: 'academy' }],
    ['/auth/register', { name: 'register' }], ['/auth/academy-application/status', { name: 'academy-status' }], ['/auth/academy-application', { name: 'academy-apply' }],
    ['/auth/two-step', { name: 'mfa' }], ['/auth/workspaces', { name: 'orgs' }], ['/auth/preferences', { name: 'prefs' }], ['/auth/account-state', { name: 'state', kind: 'session-expired' }],
    ['/auth/profile-setup', { name: 'profile' }], ['/auth/:name', {}],
  ],
  admin: [
    ['/admin/dashboard', { name: 'dashboard' }], ['/admin/users/new', { name: 'user-new' }],
    ['/admin/users/:id', { name: 'user' }], ['/admin/users', { name: 'users' }], ...ext('/admin/roles', 'roles', 'home'),
    ['/admin/organizations/new', { name: 'org-new' }], ['/admin/organizations/:id', { name: 'org' }], ['/admin/organizations', { name: 'orgs' }],
    ...ext('/admin/authorities', 'bp-authorities'), ...ext('/admin/examination-templates', 'bp-templates'),
    ...ext('/admin/official-templates', 'tpl-library'), ...ext('/admin/template-verification', 'tpl-verify'),
    ...ext('/admin/template-reviews', 'tpl-reviews'), ...ext('/admin/template-change-reports', 'tpl-reports'),
    ...ext('/admin/source-monitoring', 'tpl-sources'),
    ...ext('/admin/certifications/discovery', 'bp-discovery'), ...ext('/admin/certifications', 'bp-catalog'),
    // The second address keeps old links working.
    ...ext('/admin/applications', 'verify'), ...ext('/admin/academies', 'verify'), ...ext('/admin/taxonomy', 'taxonomy'), ...ext('/admin/moderation', 'moderation'),
    ...ext('/admin/finance/transactions', 'fin-tx'), ...ext('/admin/finance/commission', 'fin-commission'), ...ext('/admin/finance/payouts', 'fin-payouts'),
    ...ext('/admin/finance/reports', 'fin-reports'), ...ext('/admin/finance', 'fin-home'),
    ...ext('/admin/settings/payment', 'set-payment'), ...ext('/admin/settings/pricing', 'set-pricing'), ...ext('/admin/settings/notifications', 'set-notify'),
    ...ext('/admin/settings/security', 'set-security'), ...ext('/admin/settings/audit-log', 'set-audit'), ...ext('/admin/settings', 'set-general'),
  ],
  academy: [
    ['/academy/dashboard', { page: 'dashboard' }], ...page('/academy/organization', 'org'), ...page('/academy/team', 'team'), ...page('/academy/roles', 'roles'),
    ['/academy/settings', { page: 'ws-settings' }], ['/academy/account', { page: 'account' }], ['/academy/notifications', { page: 'notify' }], ['/academy/activity', { page: 'activity' }],
    ...page('/academy/questions', 'qm', 'home'), ...page('/academy/examinations', 'em', 'home'),
    ['/academy/listings', { page: 'mk', view: 'listings' }], ['/academy/storefront', { page: 'wl', view: 'sf-home' }],
    ...page('/academy/products', 'mk', 'home'), ...page('/academy/white-label', 'wl', 'wl-home'),
    ...page('/academy/finance', 'fin', 'home'), ...page('/academy/analytics', 'an', 'sales'),
  ],
  candidate: [
    ['/candidate/dashboard', { page: 'dashboard' }], ['/candidate/explore/search', { page: 'search' }], ['/candidate/explore/:id', { page: 'product' }],
    ['/candidate/explore', { page: 'explore' }], ['/candidate/wishlist', { page: 'wishlist' }],
    ['/candidate/exams/:id/start', { page: 'instructions' }], ['/candidate/exams/:id/resume', { page: 'exam-resume' }], ['/candidate/exams/:id', { page: 'exam' }],
    ['/candidate/exams', { page: 'my-exams' }], ['/candidate/examination/:id/submitted', { page: 'exam-done' }], ['/candidate/examination/:id', { page: 'take' }],
    ['/candidate/examination', { page: 'my-exams' }],
    ['/candidate/learning', { page: 'learning' }], ['/candidate/study-planner/calendar', { page: 'calendar' }], ['/candidate/study-planner/goals', { page: 'goals' }],
    ['/candidate/study-planner/sessions/new', { page: 'session-new' }], ['/candidate/study-planner/sessions/:id/edit', { page: 'session-edit' }],
    ['/candidate/study-planner/sessions/:id', { page: 'session' }], ['/candidate/study-planner', { page: 'planner' }],
    ['/candidate/performance', { page: 'performance' }], ['/candidate/results/:id', { page: 'result' }], ['/candidate/results', { page: 'results' }],
    ['/candidate/readiness/:id', { page: 'readiness' }], ['/candidate/readiness', { page: 'readiness' }],
    ['/candidate/purchases/:id/invoice', { page: 'invoice' }], ['/candidate/purchases/:id', { page: 'purchase' }], ['/candidate/purchases', { page: 'purchases' }],
    ['/candidate/billing', { page: 'billing' }], ['/candidate/profile', { page: 'profile' }], ['/candidate/certification-goals', { page: 'cert-goals' }],
    ['/candidate/preferences', { page: 'preferences' }], ['/candidate/notifications', { page: 'notifications' }], ['/candidate/security', { page: 'security' }],
    ['/candidate/help', { page: 'help' }], ['/candidate/workspaces/:id/opened', { page: 'workspace-done' }], ['/candidate/workspaces/:id', { page: 'workspace' }],
    ['/candidate/register-academy', { page: 'become-academy' }],
  ],
  corporate: [
    ['/corporate/dashboard', { page: 'dashboard' }], ['/corporate/my-assignments', { page: 'my-assignments' }], ['/corporate/pending-verification', { page: 'pending' }],
    ['/corporate/employees/new', { page: 'employee-new' }], ['/corporate/employees/import', { page: 'import' }], ['/corporate/employees/:id/edit', { page: 'employee-edit' }],
    ['/corporate/employees/:id', { page: 'employee' }], ['/corporate/employees', { page: 'employees' }],
    ['/corporate/departments/new', { page: 'dept-new' }], ['/corporate/departments/:id', { page: 'department' }], ['/corporate/departments', { page: 'departments' }],
    ['/corporate/roles', { page: 'roles' }], ['/corporate/marketplace/cart', { page: 'cart' }], ['/corporate/marketplace/:id', { page: 'product' }], ['/corporate/marketplace', { page: 'market' }],
    ['/corporate/purchases/:id', { page: 'purchase' }], ['/corporate/purchases', { page: 'purchases' }],
    ['/corporate/entitlements/:id', { page: 'entitlement' }], ['/corporate/entitlements', { page: 'entitlements' }],
    ['/corporate/assignments/new', { page: 'assign' }], ['/corporate/assignments/bulk', { page: 'bulk-assign' }], ['/corporate/assignments/:id', { page: 'assignment' }],
    ['/corporate/assignments', { page: 'assignments' }], ['/corporate/campaigns/new', { page: 'campaign-new' }], ['/corporate/campaigns/:id', { page: 'campaign' }],
    ['/corporate/campaigns', { page: 'campaigns' }], ['/corporate/monitoring', { page: 'monitoring' }], ['/corporate/analytics', { page: 'analytics' }],
    ['/corporate/reports/:id/configure', { page: 'report-config' }], ['/corporate/reports/:id', { page: 'report' }], ['/corporate/reports', { page: 'reports' }],
    ['/corporate/finance/invoices/:id', { page: 'invoice' }], ['/corporate/finance', { page: 'finance' }], ['/corporate/settings', { page: 'settings' }],
    ['/auth/corporate-registration', { page: 'register' }],
  ],
};

/** Route names each host can render (anything else is a Not Found). */
const KNOWN: Record<string, string[]> = {
  auth: ['signup', 'register', 'login', 'academy-apply', 'academy-status', 'onboarded', 'verify', 'forgot', 'reset', 'mfa', 'redirect', 'profile', 'orgs', 'invite', 'prefs', 'state', 'handoff'],
};

/* ---------------- old links (before the Academy terminology) ---------------- */
/** Old path prefix → current one. Bookmarks and shared links keep working; App.tsx shows the current address. */
const OLD_PATHS: [string, string][] = [
  ['/vendor', '/academy'], ['/admin/vendors', '/admin/academies'], ['/admin/finance/reports/vendors', '/admin/finance/reports/academies'],
  ['/marketplace/vendors', '/marketplace/academies'], ['/candidate/become-vendor', '/candidate/register-academy'],
  ['/auth/vendor-registration', '/auth/academy-registration'], ['/auth/vendor-application', '/auth/academy-application'],
  ['/auth/vendor-apply', '/auth/academy-apply'], ['/auth/vendor-status', '/auth/academy-status'],
];
const currentPath = (path: string) => {
  const hit = OLD_PATHS.find(([old]) => path === old || path.startsWith(`${old}/`));
  return hit ? hit[1] + path.slice(hit[0].length) : path;
};

/* ---------------- value encoding ---------------- */
const LOOKS_TYPED = /^([[{"\d-]|true$|false$|null$)/;
const enc = (v: unknown) => (typeof v === 'string' && !LOOKS_TYPED.test(v) ? v : JSON.stringify(v));
const dec = (s: string): unknown => { if (!LOOKS_TYPED.test(s)) return s; try { return JSON.parse(s); } catch { return s; } };

function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) out[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return out;
}

/** Query values as route fields, with the current names. */
const queryRoute = (search: string): R => { const r: R = {}; new URLSearchParams(search).forEach((v, k) => { r[k] = dec(v); }); return normalizeAcademyData(r, false); };
/** The current address for an old link, or null when the address is already current. */
export function currentUrl(pathname: string, search: string): string | null {
  if (!/vendor/i.test(pathname + search)) return null;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(queryRoute(search))) q.set(k, enc(v));
  const url = currentPath(pathname) + (q.toString() ? `?${q}` : '');
  return url === pathname + search ? null : url;
}

export type Loc = { ws: WsId; route: R } | { ws: 'landing' } | { ws: 'notfound'; path: string };

/** Sample sign-in, sign-up and registration screens, which Keycloak and /apply/organization replace. */
export const isAccountRoute = (l: Loc): boolean => 'route' in l && (
  (l.ws === 'public' && KNOWN.auth.includes(String(l.route.name))) || (l.ws === 'corporate' && l.route.page === 'register') || (l.ws === 'candidate' && l.route.page === 'become-academy'));

export function decode(pathname: string, search: string): Loc {
  const path = currentPath(pathname.replace(/\/+$/, '') || '/');
  if (path === '/' || path === '/index.html') return { ws: 'landing' };
  const q = queryRoute(search);
  const groups: [WsId, Entry[]][] = path.startsWith('/marketplace') ? [['public', TABLES.market]]
    : path === '/auth/corporate-registration' ? [['corporate', TABLES.corporate]]
    : path.startsWith('/auth') ? [['public', TABLES.auth]]
    : (['admin', 'academy', 'candidate', 'corporate'] as const).filter((w) => path.startsWith(`/${w}`)).map((w) => [w, TABLES[w]] as [WsId, Entry[]]);
  for (const [ws, table] of groups) for (const [pat, tpl] of table) {
    const m = match(pat, path); if (!m) continue;
    const route: R = { ...tpl, ...m };
    for (const [k, v] of Object.entries(q)) if (k !== 'b') route[k] = v;
    if (table === TABLES.auth && !KNOWN.auth.includes(String(route.name))) continue;
    return { ws, route };
  }
  return { ws: 'notfound', path };
}

export function encode(ws: WsId, route: R): string {
  const tables = ws === 'public' ? [TABLES.market, TABLES.auth] : [TABLES[ws]];
  for (const table of tables) for (const [pat, tpl] of table) {
    if (!Object.entries(tpl).every(([k, v]) => route[k] === v)) continue;
    const params = pat.split('/').filter((s) => s.startsWith(':')).map((s) => s.slice(1));
    if (params.some((p) => route[p] === undefined || route[p] === null || route[p] === '')) continue;
    if (table === TABLES.auth && params.includes('name') && !KNOWN.auth.includes(String(route.name))) continue;
    if (table === TABLES.market && !String(route.name ?? '').length) continue;
    if (table === TABLES.market && TABLES.auth.some(([, t]) => t.name === route.name)) continue;
    const path = pat.split('/').map((s) => (s.startsWith(':') ? encodeURIComponent(String(route[s.slice(1)])) : s)).join('/');
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(route)) if (!(k in tpl) && !params.includes(k) && v !== undefined) q.set(k, enc(v));
    const qs = q.toString();
    return qs ? `${path}?${qs}` : path;
  }
  return ws === 'public' ? '/marketplace' : `/${ws}/dashboard`;
}

/* ---------------- history ---------------- */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
export function navigate(url: string, replace = false) {
  const cur = location.pathname + location.search;
  if (url === cur) return;
  if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
  notify();
}
export function useLocationKey() {
  const [k, setK] = useState(() => location.pathname + location.search);
  useEffect(() => {
    const f = () => setK(location.pathname + location.search);
    listeners.add(f); window.addEventListener('popstate', f);
    return () => { listeners.delete(f); window.removeEventListener('popstate', f); };
  }, []);
  return k;
}
