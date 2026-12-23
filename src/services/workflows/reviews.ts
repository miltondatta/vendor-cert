/* Platform review workflows (Workflow 6), synchronised when a workspace opens:
   - Academy application: an application submitted in the public "Register your Academy" flow appears in Platform Admin →
     Academy verification (with its applicant organization). Approval there activates the applicant's Academy membership
     in the public account; other decisions are shown to the applicant as notifications.
   - Product listing review: a listing the Academy submits for marketplace review appears in Platform Admin → Content
     moderation. The moderator's decision (approve, request changes, reject) is applied to the Academy's listing.
     Approved listings can then be published by the Academy, which lists them in the public marketplace.
   The approval rules of the approved designs are unchanged: Academies cannot approve their own listings (the Academy-side
   "Simulate the VCS review outcome" prototype control is kept, and its result closes the matching admin case). */
import type { Application, ModCase, Outcome } from '@/data/domain/adminOperations';
import { APPS0, CASES0, ORGS_M5 } from '@/data/domain/adminOperations';
import type { Org } from '@/data/domain/admin';
import { COUNTRIES, MEMBERSHIPS, type AcademyApp } from '@/data/domain/authentication';
import { findPath } from '@/data/domain/marketplace';
import { PEOPLE } from '@/data/domain/personas';
import { PRODUCTS0 as VPRODUCTS0, type LEvent, type LStatus, type Product as VProduct } from '@/data/domain/vendorCommerce';
import { dataset } from '@/services/dataInitialization';
import { readKeep, writeKeep } from './keepRepository';
import { DEMO_NOW, logWorkflow, type Notice } from './events';

const DAY = DEMO_NOW.slice(0, 10);
const NO_APP: AcademyApp = { status: 'none', draft: null, ref: '', submitted: '' };
const APPLICANT_MEMBERSHIP = 'm-applicant';
const nameOf = (taxId: string | undefined) => (taxId ? findPath(taxId)?.slice(-1)[0]?.name ?? taxId : '—');
const countryOf = (code: string | null) => COUNTRIES.find((c) => c.value === code)?.label ?? code ?? '—';
const once = (key: string) => { const k = `wf:notified:${key}`; if (readKeep(k, () => false)) return false; writeKeep(k, true); return true; };

/* ---------------- Academy application: public → admin ---------------- */
export function syncApplicationsToAdmin(): Notice[] {
  const app = readKeep<AcademyApp>('pub:vendorApp', () => NO_APP);
  if (app.status === 'none' || !app.draft || !app.ref) return [];
  const apps = readKeep<Application[]>('adm:apps', () => APPS0);
  if (apps.some((a) => a.id === app.ref)) return [];
  const d = app.draft;
  const orgs = readKeep<Org[]>('adm:orgs', () => ORGS_M5);
  const orgId = `ORG-9${app.ref.replace(/\D/g, '').slice(-3).padStart(3, '0')}`;
  const applicant = PEOPLE.find((p) => p.id === 'amara'); // the public applicant persona in this prototype
  const name = d.display || d.legal;
  if (!orgs.some((o) => o.id === orgId)) {
    const org: Org = {
      id: orgId, name, initials: name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), tone: 'bg-brand-dark text-white', type: 'Academy',
      legal: d.legal, regNo: d.regNo, website: d.website.replace(/^https?:\/\//, ''), industry: nameOf(d.industries[0]), category: nameOf(d.categories[0]), country: countryOf(d.country),
      address: d.city, contactId: applicant?.userId ?? '', status: 'Pending', registered: DAY,
      verification: { status: 'In review', ref: app.ref, docs: d.doc ? [{ name: 'business-registration.pdf', size: '284 KB', uploaded: DAY }] : [] },
    };
    writeKeep('adm:orgs', [org, ...orgs]);
  }
  const none = dataset('platform/operations/none');
  const a: Application = {
    id: app.ref, orgId, industry: nameOf(d.industries[0]), category: nameOf(d.categories[0]), country: countryOf(d.country), applicantId: applicant?.userId ?? '',
    submitted: DAY, reviewer: null, status: 'Pending review', priority: 'Normal', deadline: '2026-12-23',
    description: d.about, operating: [countryOf(d.country)], services: d.categories.map(nameOf), experience: `Founded ${d.founded} · ${d.size} people`,
    targets: d.industries.map(nameOf), proposed: [],
    docs: d.doc ? [{ id: 'reg', name: 'Business registration certificate', category: 'Legal registration', uploaded: DAY, status: 'Pending check', pages: 2, size: '284 KB' }] : [],
    checklist: { ...none }, notes: [],
    history: [{ id: `${app.ref}-submitted`, at: DEMO_NOW, actor: applicant?.name ?? 'Applicant', kind: 'submitted', text: 'Application submitted from the public “Register your Academy” flow' }],
  };
  writeKeep('adm:apps', [a, ...apps]);
  logWorkflow('academy-application', `${app.ref} (${name}) added to the Academy verification queue`, [app.ref, orgId]);
  return [{ tone: 'info', title: 'New Academy application', body: `${name} (${app.ref}) is waiting in Academy verification.` }];
}

/* ---------------- Academy application: admin decision → applicant ---------------- */
export function syncApplicantFromAdmin(): Notice[] {
  const app = readKeep<AcademyApp>('pub:vendorApp', () => NO_APP);
  if (app.status !== 'pending') return [];
  const a = (readKeep<Application[]>('adm:apps', () => APPS0)).find((x) => x.id === app.ref);
  if (!a) return [];
  if (a.status === 'Approved') {
    writeKeep('pub:vendorApp', { ...app, status: 'approved' });
    const ms = readKeep('pub:memberships', () => MEMBERSHIPS.multi);
    writeKeep('pub:memberships', ms.map((m) => (m.id === APPLICANT_MEMBERSHIP ? { ...m, status: 'Active' as const, role: 'Owner' } : m)));
    logWorkflow('application-decision', `${app.ref} approved by Platform Admin; applicant membership activated`, [app.ref]);
    return [{ tone: 'success', title: 'Academy application approved', body: `VCS approved ${app.draft?.display ?? 'your organization'}. The Academy membership is now active.` }];
  }
  if ((a.status === 'Rejected' || a.status === 'More information required') && once(`${a.id}:${a.status}`)) {
    logWorkflow('application-decision', `${app.ref}: ${a.status.toLowerCase()} (Platform Admin)`, [app.ref]);
    return [{ tone: 'warning', title: a.status === 'Rejected' ? 'Academy application not approved' : 'More information needed', body: a.status === 'Rejected' ? 'VCS did not approve the Academy application. See the email sent to the applicant (simulated).' : 'VCS asked for more information about the Academy application (simulated email).' }];
  }
  return [];
}

/* ---------------- product listings: Academy ⇄ admin moderation ---------------- */
const PENDING: LStatus[] = ['Submitted', 'Under Review'];
const caseId = (p: VProduct) => `MOD-L-${p.id}-v${p.listing.version}`;
const parseCase = (id: string) => { const m = /^MOD-L-(.+)-v(\d+)$/.exec(id); return m ? { productId: m[1], version: Number(m[2]) } : null; };
const OUTCOME_OF: Partial<Record<LStatus, Outcome>> = { Approved: 'Approved', Published: 'Approved', 'Changes Requested': 'Changes requested', Rejected: 'Rejected' };
const STATUS_OF: Record<Outcome, LStatus> = { Approved: 'Approved', 'Changes requested': 'Changes Requested', Rejected: 'Rejected', 'Hidden temporarily': 'Changes Requested' };
const KIND_OF: Record<Outcome, LEvent['kind']> = { Approved: 'approved', 'Changes requested': 'changes', Rejected: 'rejected', 'Hidden temporarily': 'changes' };

/** Before Platform Admin opens: submitted listings are in the moderation queue; listings decided elsewhere close their case. */
export function syncListingsToAdmin(): Notice[] {
  const vps = readKeep<VProduct[]>('ven:products', () => VPRODUCTS0);
  const orgs = readKeep<Org[]>('adm:orgs', () => ORGS_M5);
  const cases = readKeep<ModCase[]>('adm:cases', () => CASES0);
  let next = cases; const added: ModCase[] = [];
  for (const p of vps) {
    const L = p.listing; const id = caseId(p);
    const existing = next.find((c) => c.id === id);
    if (PENDING.includes(L.status) && !existing && orgs.some((o) => o.id === p.orgId)) {
      added.push({
        id, type: 'Product Listing', title: L.title || p.name, orgId: p.orgId, submitted: L.submitted ?? DAY, priority: 'Normal',
        status: L.status === 'Under Review' ? 'Under review' : 'Pending', moderator: null, source: 'New submission',
        reason: `New product listing (version ${L.version}) submitted for marketplace review from the Academy workspace.`,
        content: { heading: L.title || p.name, body: [L.short, L.detail].filter(Boolean), claims: L.highlights ?? [] }, decisions: [],
      });
    } else if (existing && existing.status !== 'Resolved' && !PENDING.includes(L.status)) {
      const outcome = OUTCOME_OF[L.status];
      next = next.map((c) => (c.id === id ? { ...c, status: 'Resolved', outcome, decisions: [{ at: DEMO_NOW, by: 'Academy workspace', action: outcome ?? `Listing ${L.status.toLowerCase()}`, reason: `Closed: the listing is now “${L.status}” (Academy-side simulated review outcome or withdrawal).` }, ...c.decisions] } : c));
    }
  }
  if (!added.length && next === cases) return [];
  writeKeep('adm:cases', [...added, ...next]);
  added.forEach((c) => logWorkflow('listing-review', `${c.id} (${c.title}) added to content moderation`, [c.id]));
  return added.length ? [{ tone: 'info', title: `${added.length} product listing${added.length > 1 ? 's' : ''} to review`, body: added.map((c) => c.title).join(', ') }] : [];
}

/** Before the Academy workspace opens: moderation decisions are applied to the Academy's listings. */
export function syncListingDecisionsToAcademy(): Notice[] {
  const cases = readKeep<ModCase[] | null>('adm:cases', () => null);
  if (!cases) return [];
  const vps = readKeep<VProduct[]>('ven:products', () => VPRODUCTS0);
  const notices: Notice[] = []; let changed = false;
  const next = vps.map((p) => {
    const c = cases.find((x) => x.id === caseId(p));
    if (!c || !parseCase(c.id) || !PENDING.includes(p.listing.status)) return p;
    const reviewer = `VCS Marketplace Review · ${c.moderator ?? 'Platform Admin'}`;
    if (c.status === 'Resolved' && c.outcome) {
      const d = c.decisions[0];
      const status = STATUS_OF[c.outcome];
      const ev: LEvent = { id: `LE-${c.id}-${KIND_OF[c.outcome]}`, at: d?.at ?? DEMO_NOW, kind: KIND_OF[c.outcome], by: reviewer, note: d?.reason };
      changed = true;
      logWorkflow('listing-decision', `${p.id} listing ${status.toLowerCase()} by Platform Admin (${c.id})`, [p.id, c.id]);
      notices.push({ tone: c.outcome === 'Approved' ? 'success' : 'warning', title: `Listing ${c.outcome === 'Approved' ? 'approved' : status === 'Rejected' ? 'rejected' : 'returned with changes requested'}`, body: `${p.listing.title || p.name} — decided by the VCS marketplace review team.${c.outcome === 'Approved' ? ' You can publish it now.' : ''}` });
      return { ...p, listing: { ...p.listing, status, reviewer, reviewed: DAY, feedback: c.outcome === 'Approved' ? p.listing.feedback : d?.reason, events: [ev, ...p.listing.events] } };
    }
    if (c.status === 'Under review' && p.listing.status === 'Submitted') {
      changed = true;
      const ev: LEvent = { id: `LE-${c.id}-review`, at: DEMO_NOW, kind: 'review', by: reviewer };
      return { ...p, listing: { ...p.listing, status: 'Under Review' as const, reviewer, events: [ev, ...p.listing.events] } };
    }
    return p;
  });
  if (changed) writeKeep('ven:products', next);
  return notices;
}
