/* VCS · Milestone 10 · Vendor Portal – Marketplace & White-Label — interactive prototype.
   Builds on the approved Milestone 7 Vendor Portal (shell, organization, RBAC), Milestone 8 questions and Milestone 9 examinations.
   Adds products built on published examination versions, pricing and discounts, promotions, marketplace listings and review,
   the vendor storefront, the white-label portal, custom domains, legal and support settings, and versioned publishing.
   Demonstration data only: no product, listing, storefront or portal is published, no payment is possible, and no DNS record,
   domain or certificate is checked or provisioned. DNS values are illustrative placeholders. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import type { Notif } from './vcs/shell';
import { ACTIVITY0, CUSTOM_ROLES0, GLOBAL_USERS, INVITES0, MEMBERS0, NOW, ORGS0, ROLE_HISTORY0, type Activity, type Invite, type Member, type OrgProfile, type Persona, type Role, type RoleEvent, type WsSettings } from './vp/data';
import { PageHead, VendorCtx, VendorShell, type Account, type DataMode, type NavExt, type NotifPrefs, type VRoute, type VendorCtxT } from './vp/kit';
import { DashboardPage } from './vp/dashboard';
import { CompletionPage, OrgEdit, OrgOverview, OrgPreviewPage, VerificationPage } from './vp/org';
import { InvitationsPage, MemberList, MemberPage, TeamHome } from './vp/team';
import { AssignPage, HistoryPage, MatrixPage, RoleEditor, RoleList, RolePage, RolesHome } from './vp/roles';
import { AccountSettings, ActivityLog, NOTIF_DEFAULT, NotificationPrefs, WorkspaceSettings } from './vp/settings';
import { BANKS0, IMPORTS0, QACTIVITY0, QUESTIONS0, type Bank, type ImportRec, type QAct, type Question } from './qm/data';
import { QmCtx, useQm, type QmCtxT } from './qm/kit';
import { BankDetails, BankForm, BankList, QmDashboard } from './qm/home';
import { AllQuestions, ComparePage, QuestionDetails, RestorePage, VersionsPage } from './qm/questions';
import { PreviewPage, QuestionEditor, TypeSelect } from './qm/editor';
import { ExportPage, ImportCenter, ImportHistory, ImportWizard, TemplatesPage } from './qm/io';
import { ReviewDashboard, ReviewHistory, ReviewQueue, ReviewWorkspace } from './qm/review';
import { AnalyticsPage, QualityPage, UsagePage } from './qm/analytics';
import { EACT0, EXAMS0, type EAct, type Exam } from './em/data';
import { EGate, EmCtx, useEm, type EmCtxT } from './em/kit';
import { EvalSettingsPage, ExamDashboard, ExamDetails, ExamList, TemplatesPage as ExamTemplates } from './em/home';
import { BasicStep as EBasic, PoolStep, RandomStep, RulesStep, SectionsStep, SelectStep, SnapshotStep, StructureStep, WizardIntro } from './em/wizard';
import { EvalStep, ScoringStep } from './em/evaluation';
import { AccessStep, AttemptsStep, AvailabilityStep, EligibilityStep, ExamPreview, SimSummary, SubmitStep, ValidateStep } from './em/availability';
import { ExamCompare, ExamReviewDashboard, ExamReviewHistory, ExamReviewQueue, ExamReviewWorkspace, ExamVersions, NewVersionPage, PublishPage } from './em/review';
import { DOMAINS0, DOMAIN_EVENTS0, MACT0, PRODUCTS0, PROMOS0, STOREFRONT0, WHITELABEL0, type DEvent, type Domain, type MAct, type Product, type Promo, type Storefront, type WhiteLabel } from './mk/data';
import { MGate, MkCtx, useMk, type MkCtxT } from './mk/kit';
import { BasicStep, ExamSelection, PreviewStep, ProductDashboard, ProductDetails, ProductExamStep, ProductList, TypeStep } from './mk/products';
import { DiscountConfig, PricingHistory, PricingHome, PricingStep, PromotionPerformance, PromotionWizard, PromotionsPage } from './mk/pricing';
import { ListingEditor, ListingList, ListingPublish, ListingReview, ListingsDashboard } from './mk/listings';
import { StorefrontBranding, StorefrontBuilder, StorefrontContent, StorefrontDashboard, StorefrontNavigation, StorefrontPreview } from './mk/storefront';
import { LegalSupport, PortalDomain, PortalFeatures, PortalIdentity, PortalPreview, PortalTheme, PublicationChecklist, PublishConfirm, VersionHistory, WhiteLabelDashboard, WhiteLabelSetup } from './mk/whitelabel';
import { AddDomain, DnsInstructions, DomainDashboard, DomainHistory, DomainStatus } from './mk/domains';

/* ---------------- personas (Milestone 7 members, chosen to show marketplace permissions) ---------------- */
const PERSONAS: { id: Persona; userId: string; label: string; hint: string }[] = [
  { id: 'oliver', userId: 'USR-10011', label: 'Oliver Whitfield', hint: 'Owner · full access' },
  { id: 'sophie', userId: 'USR-10101', label: 'Sophie Laurent', hint: 'Admin · products, white-label & domains' },
  { id: 'elena', userId: 'USR-10103', label: 'Elena Petrova', hint: 'Finance Manager · pricing only' },
  { id: 'amara', userId: 'USR-10004', label: 'Amara Okafor', hint: 'Exam Manager · view products' },
  { id: 'tomasz', userId: 'USR-10104', label: 'Tomasz Nowak', hint: 'Analyst · view only' },
  { id: 'lucia', userId: 'USR-10105', label: 'Lucía Romero', hint: 'Content Lead · no marketplace access' },
  { id: 'daniel', userId: 'USR-10013', label: 'Daniel Mensah', hint: 'Question Reviewer · no marketplace access' },
];

/* ---------------- navigation ---------------- */
const QSEC: Record<string, string> = { home: 'qb', banks: 'qb', 'bank-new': 'qb', bank: 'qb', 'bank-edit': 'qb', questions: 'all', question: 'all', edit: 'all', preview: 'all', versions: 'all', compare: 'all', restore: 'all', new: 'create', create: 'create', import: 'io', templates: 'io', 'import-upload': 'io', 'import-history': 'io', export: 'io', review: 'review', 'review-queue': 'review', 'review-ws': 'review', 'review-history': 'review', analytics: 'an', quality: 'an', usage: 'an' };
const ESEC: Record<string, string> = { home: 'e-home', list: 'e-list', exam: 'e-list', edit: 'e-list', preview: 'e-list', sim: 'e-list', versions: 'e-list', compare: 'e-list', 'new-version': 'e-list', publish: 'e-list', new: 'e-new', templates: 'e-tpl', 'eval-settings': 'e-eval', review: 'e-rev', 'review-queue': 'e-rev', 'review-ws': 'e-rev', 'review-history': 'e-rev' };
const MSEC: Record<string, string> = { home: 'm-home', list: 'm-list', product: 'm-list', edit: 'm-list', new: 'm-new', pricing: 'm-price', 'price-history': 'm-price', discount: 'm-price', listings: 'm-listings', 'listing-list': 'm-listings', 'listing-edit': 'm-listings', 'listing-review': 'm-listings', 'listing-publish': 'm-listings', promotions: 'm-promo', promo: 'm-promo', 'promo-new': 'm-promo' };
const WSEC: Record<string, string> = { 'sf-home': 'w-sf', 'sf-builder': 'w-sf', 'sf-nav': 'w-sf', 'sf-content': 'w-sf', 'sf-brand': 'w-brand', 'wl-theme': 'w-brand', domains: 'w-dom', 'domain-add': 'w-dom', 'domain-dns': 'w-dom', domain: 'w-dom', 'domain-history': 'w-dom', 'sf-preview': 'w-prev', 'wl-preview': 'w-prev' };
const QLABEL: Record<string, string> = { home: 'Dashboard', banks: 'Question banks', questions: 'All questions', new: 'Create question', import: 'Import', review: 'Review', analytics: 'Analytics' };
const ELABEL: Record<string, string> = { home: 'Dashboard', list: 'All examinations', new: 'Create examination', templates: 'Exam templates', 'eval-settings': 'Evaluation settings', review: 'Exam review' };
const MLABEL: Record<string, string> = { list: 'All products', new: 'Create product', edit: 'Edit product', pricing: 'Pricing & discounts', 'price-history': 'Pricing history', discount: 'Discount configuration', listings: 'Marketplace listings', 'listing-list': 'All listings', 'listing-edit': 'Listing editor', 'listing-review': 'Listing review', 'listing-publish': 'Publish listing', promotions: 'Promotions', promo: 'Promotion performance', 'promo-new': 'Create promotion' };
const WLABEL: Record<string, string> = { 'wl-home': 'White-Label', 'wl-setup': 'Portal setup', 'wl-identity': 'Portal identity', 'wl-theme': 'Portal theme', 'wl-features': 'Features & navigation', 'wl-domain': 'Portal domain', 'wl-legal': 'Legal & support', 'wl-preview': 'Portal preview', 'wl-checklist': 'Publication checklist', 'wl-publish': 'Publish portal', 'wl-versions': 'Version history', 'sf-home': 'Storefront', 'sf-builder': 'Storefront builder', 'sf-brand': 'Storefront branding', 'sf-nav': 'Storefront navigation', 'sf-content': 'Storefront content', 'sf-preview': 'Storefront preview', domains: 'Custom domains', 'domain-add': 'Add domain', 'domain-dns': 'DNS configuration', domain: 'Domain status', 'domain-history': 'Domain history' };
function useNav(): NavExt {
  const { can } = useQm();
  const em = useEm();
  const mk = useMk();
  const q = (view: string): VRoute => ({ page: 'qm', view });
  const e = (view: string): VRoute => ({ page: 'em', view });
  const m = (view: string): VRoute => ({ page: 'mk', view });
  const w = (view: string): VRoute => ({ page: 'wl', view });
  const pendingL = mk.products.filter((p) => p.listing.status === 'Changes Requested' || p.listing.status === 'Approved').length;
  return {
    groups: [
      ...(can.view ? [{ title: 'Question Management', items: [
        { key: 'qb', label: 'Question Bank', icon: 'book' as const, route: q('home') },
        { key: 'all', label: 'All Questions', icon: 'list' as const, route: q('questions') },
        { key: 'create', label: 'Create Question', icon: 'plus' as const, route: q('new'), hidden: !can.create },
        { key: 'io', label: 'Import Questions', icon: 'upload' as const, route: q('import'), hidden: !can.io },
        { key: 'review', label: 'Review Queue', icon: 'inbox' as const, route: q('review'), hidden: !can.approve },
        { key: 'an', label: 'Question Analytics', icon: 'chart' as const, route: q('analytics') },
      ] }] : []),
      ...(em.can.view ? [{ title: 'Examination Management', items: [
        { key: 'e-home', label: 'Exam Dashboard', icon: 'dashboard' as const, route: e('home') },
        { key: 'e-list', label: 'All Examinations', icon: 'clipboard' as const, route: e('list') },
        { key: 'e-new', label: 'Create Examination', icon: 'plus' as const, route: e('new'), hidden: !em.can.create },
        { key: 'e-tpl', label: 'Exam Templates', icon: 'layers' as const, route: e('templates') },
        { key: 'e-eval', label: 'Evaluation Settings', icon: 'sliders' as const, route: e('eval-settings') },
        { key: 'e-rev', label: 'Exam Review Queue', icon: 'inbox' as const, route: e('review'), hidden: !em.can.publish },
      ] }] : []),
      ...(mk.can.view ? [{ title: 'Marketplace', items: [
        { key: 'm-home', label: 'Product Dashboard', icon: 'dashboard' as const, route: m('home') },
        { key: 'm-list', label: 'All Products', icon: 'store' as const, route: m('list') },
        { key: 'm-new', label: 'Create Product', icon: 'plus' as const, route: m('new'), hidden: !mk.can.create },
        { key: 'm-price', label: 'Pricing & Discounts', icon: 'tags' as const, route: m('pricing') },
        { key: 'm-listings', label: 'Marketplace Listings', icon: 'badge-check' as const, route: m('listings'), badge: pendingL || undefined },
        { key: 'm-promo', label: 'Promotions', icon: 'ticket' as const, route: m('promotions') },
      ] }] : []),
      ...(mk.can.wlView ? [{ title: 'White-Label', items: [
        { key: 'w-sf', label: 'Storefront Builder', icon: 'layout' as const, route: w('sf-home') },
        { key: 'w-brand', label: 'Branding & Theme', icon: 'palette' as const, route: w('sf-brand') },
        { key: 'w-dom', label: 'Custom Domains', icon: 'globe' as const, route: w('domains') },
        { key: 'w-portal', label: 'Portal Settings', icon: 'settings' as const, route: w('wl-home') },
        { key: 'w-prev', label: 'Storefront Preview', icon: 'eye' as const, route: w('sf-preview') },
      ] }] : []),
    ],
    future: [{ title: 'Future modules', items: [{ id: 'sales', label: 'Sales & Analytics', icon: 'trending-up', milestone: 'Later milestone' }, { id: 'finance', label: 'Finance & Payouts', icon: 'wallet', milestone: 'Later milestone' }] }],
    activeKey: (r) => (r.page === 'qm' ? QSEC[r.view ?? 'home'] ?? 'qb' : r.page === 'em' ? ESEC[r.view ?? 'home'] ?? 'e-home' : r.page === 'mk' ? MSEC[r.view ?? 'home'] ?? 'm-home' : r.page === 'wl' ? WSEC[r.view ?? ''] ?? 'w-portal' : null),
  };
}

function QmRoutes({ r }: { r: VRoute }) {
  const v = r.view ?? 'home';
  const M: Record<string, ReactNode> = {
    home: <QmDashboard />, banks: <BankList />, 'bank-new': <BankForm mode="new" />, 'bank-edit': <BankForm mode="edit" id={r.id} />, bank: <BankDetails id={r.id} />,
    questions: <AllQuestions />, question: <QuestionDetails id={r.id} />, versions: <VersionsPage id={r.id} />, compare: <ComparePage id={r.id} />, restore: <RestorePage id={r.id} />,
    new: <TypeSelect />, create: <QuestionEditor mode="create" />, edit: <QuestionEditor mode="edit" id={r.id} />, preview: <PreviewPage id={r.id} />,
    import: <ImportCenter />, templates: <TemplatesPage />, 'import-upload': <ImportWizard />, 'import-history': <ImportHistory />, export: <ExportPage />,
    review: <ReviewDashboard />, 'review-queue': <ReviewQueue />, 'review-ws': <ReviewWorkspace id={r.id} />, 'review-history': <ReviewHistory />,
    analytics: <AnalyticsPage />, quality: <QualityPage />, usage: <UsagePage />,
  };
  return <>{M[v] ?? <QmDashboard />}</>;
}
function ExamEdit({ r }: { r: VRoute }) {
  const { examById } = useEm();
  const e = examById(r.id);
  if (!e) return <PageHead title="Examination not found" />;
  const S: Record<string, ReactNode> = {
    basic: <EBasic e={e} />, structure: <StructureStep e={e} />, rules: <RulesStep e={e} />, pool: <PoolStep e={e} />, select: <SelectStep e={e} />, random: <RandomStep e={e} />, sections: <SectionsStep e={e} />, snapshot: <SnapshotStep e={e} />,
    eval: <EvalStep e={e} />, scoring: <ScoringStep e={e} />, availability: <AvailabilityStep e={e} />, attempts: <AttemptsStep e={e} />, access: <AccessStep e={e} />, eligibility: <EligibilityStep e={e} />, validate: <ValidateStep e={e} />, submit: <SubmitStep e={e} />,
  };
  return <>{S[r.filter?.step ?? 'basic'] ?? S.basic}</>;
}
function EmRoutes({ r }: { r: VRoute }) {
  const v = r.view ?? 'home';
  const M: Record<string, ReactNode> = {
    home: <ExamDashboard />, list: <ExamList />, exam: <ExamDetails id={r.id} />, templates: <ExamTemplates />, 'eval-settings': <EvalSettingsPage />,
    new: <EGate need="create" what="create examinations"><WizardIntro /></EGate>, edit: <ExamEdit r={r} />, preview: <ExamPreview id={r.id} />, sim: <SimSummary id={r.id} />,
    review: <ExamReviewDashboard />, 'review-queue': <ExamReviewQueue />, 'review-ws': <ExamReviewWorkspace id={r.id} />, 'review-history': <ExamReviewHistory />,
    publish: <PublishPage id={r.id} />, versions: <ExamVersions id={r.id} />, compare: <ExamCompare id={r.id} />, 'new-version': <NewVersionPage id={r.id} />,
  };
  return <EGate need="view" what="view examinations">{M[v] ?? <ExamDashboard />}</EGate>;
}

/** Product wizard steps (exam, basic, type, pricing, preview) for one product. */
function ProductEdit({ r }: { r: VRoute }) {
  const { productById, org, go } = useMk();
  const p = productById(r.id);
  if (!p || p.orgId !== org.id) return <PageHead title="Product not found" back={{ label: 'All products', onClick: () => go({ page: 'mk', view: 'list' }) }} />;
  const S: Record<string, ReactNode> = { exam: <ProductExamStep p={p} />, basic: <BasicStep p={p} />, type: <TypeStep p={p} />, pricing: <PricingStep p={p} />, preview: <PreviewStep p={p} /> };
  return <>{S[r.filter?.step ?? 'basic'] ?? S.basic}</>;
}
function MkRoutes({ r }: { r: VRoute }) {
  const v = r.view ?? 'home';
  const M: Record<string, ReactNode> = {
    home: <ProductDashboard />, list: <ProductList />, product: <ProductDetails id={r.id} />, new: <MGate need="create" what="create products"><ExamSelection /></MGate>, edit: <ProductEdit r={r} />,
    pricing: <PricingHome />, 'price-history': <PricingHistory id={r.id} />, discount: <DiscountConfig id={r.id} />,
    promotions: <PromotionsPage />, promo: <PromotionPerformance id={r.id} />, 'promo-new': <PromotionWizard id={r.id} />,
    listings: <ListingsDashboard />, 'listing-list': <ListingList />, 'listing-edit': <ListingEditor id={r.id} />, 'listing-review': <ListingReview id={r.id} />, 'listing-publish': <ListingPublish id={r.id} />,
  };
  return <MGate need="view" what="view marketplace products">{M[v] ?? <ProductDashboard />}</MGate>;
}
function WlRoutes({ r }: { r: VRoute }) {
  const v = r.view ?? 'wl-home';
  const M: Record<string, ReactNode> = {
    'sf-home': <StorefrontDashboard />, 'sf-builder': <StorefrontBuilder />, 'sf-brand': <StorefrontBranding />, 'sf-nav': <StorefrontNavigation />, 'sf-content': <StorefrontContent />, 'sf-preview': <StorefrontPreview />,
    'wl-home': <WhiteLabelDashboard />, 'wl-setup': <WhiteLabelSetup />, 'wl-identity': <PortalIdentity />, 'wl-theme': <PortalTheme />, 'wl-features': <PortalFeatures />, 'wl-domain': <PortalDomain />,
    'wl-legal': <LegalSupport />, 'wl-preview': <PortalPreview />, 'wl-checklist': <PublicationChecklist />, 'wl-publish': <PublishConfirm />, 'wl-versions': <VersionHistory />,
    domains: <DomainDashboard />, 'domain-add': <AddDomain />, 'domain-dns': <DnsInstructions id={r.id} />, domain: <DomainStatus id={r.id} />, 'domain-history': <DomainHistory />,
  };
  return <MGate need="wlView" what="view the storefront and white-label settings">{M[v] ?? <WhiteLabelDashboard />}</MGate>;
}
function Shell({ crumbs, notifs, children }: { crumbs: { label: string; onClick?: () => void }[]; notifs: Notif[]; children: ReactNode }) {
  const ext = useNav();
  return <VendorShell crumbs={crumbs} notifs={notifs} ext={ext}>{children}</VendorShell>;
}

/* ---------------- jump list ---------------- */
type Fx = 'wl-off' | 'no-domain' | 'sf-incomplete' | 'brand-warn' | 'wl-ready' | 'domain-active';
type Jump = { g: string; label: string; r: VRoute; p?: Persona; org?: string; mode?: DataMode; fx?: Fx };
const J = (g: string, label: string, r: VRoute, x: Partial<Jump> = {}): Jump => ({ g, label, r, ...x });
const M = (view: string, x: Partial<VRoute> = {}): VRoute => ({ page: 'mk', view, ...x });
const P = (id: string, step: string): VRoute => ({ page: 'mk', view: 'edit', id, filter: { step } });
const Wl = (view: string, x: Partial<VRoute> = {}): VRoute => ({ page: 'wl', view, ...x });
const G1 = 'Products', G2 = 'Product creation', G3 = 'Pricing & promotions', G4 = 'Marketplace listings', G5 = 'Storefront', G6 = 'White-label portal', G7 = 'Custom domains', G8 = 'White-label publishing', G9 = 'States & permissions';
const JUMP: Jump[] = [
  J(G1, '1 · Product dashboard', M('home')),
  J(G1, '2 · All products', M('list')),
  J(G1, '2b · Products · published filter', M('list', { filter: { status: 'Published' } })),
  J(G1, '2c · Bulk · submit for review', M('list', { select: ['PRD-NW-006', 'PRD-NW-007', 'PRD-NW-001'], dialog: 'submit' })),
  J(G1, '2d · Bulk · unpublish', M('list', { select: ['PRD-NW-001', 'PRD-NW-003', 'PRD-NW-006'], dialog: 'unpublish' })),
  J(G1, '2e · Export (visual only)', M('list', { dialog: 'export' })),
  J(G1, '3 · Product details · published', M('product', { id: 'PRD-NW-001' })),
  J(G1, '3b · Details · bundle', M('product', { id: 'PRD-NW-002' })),
  J(G1, '3c · Details · pending review', M('product', { id: 'PRD-NW-004' })),
  J(G1, '3d · Details · examination version outdated', M('product', { id: 'PRD-NW-005' })),
  J(G1, '3e · Details · invalid pricing', M('product', { id: 'PRD-NW-006' })),
  J(G1, '3f · Details · missing examination', M('product', { id: 'PRD-NW-007' })),
  J(G1, '3g · Details · archived', M('product', { id: 'PRD-NW-008' })),
  J(G1, '3h · Details · examination tab (read-only)', M('product', { id: 'PRD-NW-001', filter: { tab: 'exam' } })),
  J(G1, '3i · Details · activity history', M('product', { id: 'PRD-NW-001', filter: { tab: 'activity' } })),
  J(G2, '4 · Examination selection', M('new')),
  J(G2, '4b · Examination selection · bundle', M('new', { filter: { bundle: '1' } })),
  J(G2, '5 · Product basic information', P('PRD-NW-006', 'basic')),
  J(G2, '6 · Product type selection', P('PRD-NW-009', 'type')),
  J(G2, '7 · Product preview & submit', P('PRD-NW-006', 'preview')),
  J(G2, '7b · Product preview · ready to submit', P('PRD-NW-009', 'preview')),
  J(G3, 'P · Pricing & discounts overview', M('pricing')),
  J(G3, '8 · Product pricing', P('PRD-NW-001', 'pricing')),
  J(G3, '8b · Product pricing · invalid', P('PRD-NW-006', 'pricing')),
  J(G3, '9 · Pricing history', M('price-history', { id: 'PRD-NW-001' })),
  J(G3, '10 · Discount configuration', M('discount')),
  J(G3, '10b · Discount · draft (GBP)', M('discount', { id: 'PROMO-206' })),
  J(G3, '11 · Promotion management', M('promotions')),
  J(G3, '11b · Promotion scheduled', M('promotions', { filter: { status: 'Scheduled' } })),
  J(G3, '11c · Promotion expired', M('promotions', { filter: { status: 'Expired' } })),
  J(G3, '12 · Create promotion wizard', M('promo-new')),
  J(G3, '12b · Promotion wizard · review step', M('promo-new', { id: 'PROMO-202', filter: { step: '5' } })),
  J(G3, '13 · Promotion performance preview', M('promo', { id: 'PROMO-201' })),
  J(G4, '14 · Listings dashboard', M('listings')),
  J(G4, '15 · Listing list', M('listing-list')),
  J(G4, '16 · Listing editor', M('listing-edit', { id: 'PRD-NW-009' })),
  J(G4, '16b · Listing editor · published (locked)', M('listing-edit', { id: 'PRD-NW-001' })),
  J(G4, '17 · Listing review · under review', M('listing-review', { id: 'PRD-NW-004' })),
  J(G4, '17b · Listing changes requested', M('listing-review', { id: 'PRD-NW-009' })),
  J(G4, '17c · Listing rejected', M('listing-review', { id: 'PRD-NW-010' })),
  J(G4, '18 · Listing publication confirmation', M('listing-publish', { id: 'PRD-NW-011', dialog: 'publish' })),
  J(G4, '18b · Publication blocked (review incomplete)', M('listing-publish', { id: 'PRD-NW-012' })),
  J(G5, '19 · Storefront dashboard', Wl('sf-home')),
  J(G5, '20 · Storefront builder', Wl('sf-builder')),
  J(G5, '21 · Storefront branding', Wl('sf-brand')),
  J(G5, '21b · Branding validation warning', Wl('sf-brand'), { fx: 'brand-warn' }),
  J(G5, '22 · Storefront navigation', Wl('sf-nav')),
  J(G5, '23 · Storefront content', Wl('sf-content')),
  J(G5, '24 · Storefront preview', Wl('sf-preview')),
  J(G5, '24b · Storefront incomplete', Wl('sf-home'), { fx: 'sf-incomplete' }),
  J(G6, '25 · White-label dashboard', Wl('wl-home')),
  J(G6, '26 · White-label portal setup', Wl('wl-setup')),
  J(G6, '27 · Portal identity', Wl('wl-identity')),
  J(G6, '28 · Portal theme configuration', Wl('wl-theme')),
  J(G6, '29 · Portal feature configuration', Wl('wl-features')),
  J(G6, '29b · Portal domain step', Wl('wl-domain')),
  J(G6, '30 · White-label portal preview', Wl('wl-preview')),
  J(G6, '30b · White-label not enabled', Wl('wl-home'), { fx: 'wl-off' }),
  J(G7, '31 · Custom domain dashboard', Wl('domains')),
  J(G7, '31b · Domain not configured', Wl('domains'), { fx: 'no-domain' }),
  J(G7, '32 · Add custom domain', Wl('domain-add')),
  J(G7, '33 · DNS configuration instructions', Wl('domain-dns', { id: 'DOM-303' })),
  J(G7, '34 · Verification · DNS pending', Wl('domain', { id: 'DOM-303' })),
  J(G7, '34b · Verification · DNS misconfigured', Wl('domain', { id: 'DOM-304' })),
  J(G7, '34c · Verification · SSL pending', Wl('domain', { id: 'DOM-302' })),
  J(G7, '34d · Verification · domain active', Wl('domain', { id: 'DOM-301' })),
  J(G7, '34e · Verification · failed', Wl('domain', { id: 'DOM-305' })),
  J(G7, '35 · Domain management history', Wl('domain-history')),
  J(G8, '36 · Legal & support configuration', Wl('wl-legal')),
  J(G8, '37 · Publication checklist · blocked', Wl('wl-checklist')),
  J(G8, '37b · Publication checklist · ready', Wl('wl-checklist'), { fx: 'wl-ready' }),
  J(G8, '38 · White-label publish confirmation', Wl('wl-publish', { dialog: 'publish' }), { fx: 'wl-ready' }),
  J(G8, '38b · Publish blocked', Wl('wl-publish')),
  J(G8, '39 · White-label version history', Wl('wl-versions')),
  J(G9, 'S · Loading', M('home'), { mode: 'loading' }),
  J(G9, 'S · No products', M('list'), { mode: 'empty' }),
  J(G9, 'S · Error loading products', M('home'), { mode: 'error' }),
  J(G9, 'S · Finance · pricing only', M('pricing'), { p: 'elena' }),
  J(G9, 'S · Finance · can’t edit listing', M('listing-edit', { id: 'PRD-NW-009' }), { p: 'elena' }),
  J(G9, 'S · Exam Manager · products view only', M('list'), { p: 'amara' }),
  J(G9, 'S · Analyst · permission denied to create', M('new'), { p: 'tomasz' }),
  J(G9, 'S · Analyst · white-label view only', Wl('wl-identity'), { p: 'tomasz' }),
  J(G9, 'S · Admin · white-label & domains', Wl('domains'), { p: 'sophie' }),
  J(G9, 'S · Content Lead · no marketplace access', M('home'), { p: 'lucia' }),
  J(G9, 'S · Another organization (Atlas)', M('home'), { p: 'daniel', org: 'ORG-2003' }),
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];
const firstOrg = (p: Persona, members: Member[]) => { const uid = PERSONAS.find((x) => x.id === p)!.userId; return members.find((m) => m.userId === uid && m.status === 'Active')!.orgId; };
const accountOf = (p: Persona): Account => { const u = GLOBAL_USERS.find((x) => x.id === PERSONAS.find((y) => y.id === p)!.userId)!; return { first: u.first, last: u.last, email: u.email, phone: u.id === 'USR-10011' ? '+44 7700 900123' : '', photo: null, title: '' }; };
const NOTIFS: Record<string, Notif[]> = {
  'ORG-2001': [
    { id: 1, icon: 'check-circle', tone: 'text-success', title: 'VCS approved the PRD-NW-011 listing — ready to publish', time: '1 day ago', unread: true },
    { id: 2, icon: 'refresh', tone: 'text-warning', title: 'VCS requested changes to the PRD-NW-009 listing', time: '2 days ago', unread: true },
    { id: 3, icon: 'globe', tone: 'text-info', title: 'learn.northwind-cert.example verified — certificate pending (simulated)', time: 'Today', unread: false },
  ] as Notif[],
  'ORG-2003': [] as Notif[], 'ORG-2004': [] as Notif[], 'ORG-2002': [] as Notif[],
};
let seq = 0;

export const GeneratedComponent = () => {
  const [persona, setPersona] = useState<Persona>('oliver');
  const [members, setMembers] = useState<Member[]>(MEMBERS0);
  const [orgId, setOrgId] = useState('ORG-2001');
  const [route, setRoute] = useState<VRoute>({ page: 'mk', view: 'home' });
  const [jump, setJump] = useState('');
  const [orgs, setOrgs] = useState<OrgProfile[]>(ORGS0);
  const [invites, setInvites] = useState<Invite[]>(INVITES0);
  const [custom, setCustom] = useState<Record<string, Role[]>>(CUSTOM_ROLES0);
  const [activity, setActivity] = useState<Activity[]>(ACTIVITY0);
  const [roleHistory, setRoleHistory] = useState<RoleEvent[]>(ROLE_HISTORY0);
  const [ws, setWsAll] = useState<Record<string, WsSettings>>({});
  const [account, setAccount] = useState<Account>(accountOf('oliver'));
  const [notif, setNotif] = useState<NotifPrefs>(NOTIF_DEFAULT);
  const [dataMode, setDataMode] = useState<DataMode>('ready');
  const [questions, setQuestions] = useState<Question[]>(QUESTIONS0);
  const [banks, setBanks] = useState<Bank[]>(BANKS0);
  const [imports, setImports] = useState<ImportRec[]>(IMPORTS0);
  const [qact, setQact] = useState<QAct[]>(QACTIVITY0);
  const [exams, setExams] = useState<Exam[]>(EXAMS0);
  const [eact, setEact] = useState<EAct[]>(EACT0);
  const [products, setProducts] = useState<Product[]>(PRODUCTS0);
  const [promos, setPromos] = useState<Promo[]>(PROMOS0);
  const [sf, setSf] = useState<Storefront>(STOREFRONT0);
  const [wl, setWl] = useState<WhiteLabel>(WHITELABEL0);
  const [domains, setDomains] = useState<Domain[]>(DOMAINS0);
  const [devents, setDevents] = useState<DEvent[]>(DOMAIN_EVENTS0);
  const [mact, setMact] = useState<MAct[]>(MACT0);
  const [nonce, setNonce] = useState(0);
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const me = GLOBAL_USERS.find((u) => u.id === PERSONAS.find((p) => p.id === persona)!.userId)!;
  const actor = `${account.first} ${account.last}`;
  const go = (r: VRoute) => { setRoute(r); setJump(''); top.current?.scrollIntoView({ block: 'start' }); };
  const ctx: VendorCtxT = {
    route, go, toast: push, persona, me, orgId, setOrgId, dataMode, orgs, setOrgs, members, setMembers, invites, setInvites, custom, setCustom,
    activity, log: (a) => setActivity((xs) => [{ ...a, id: `ACT-${5102 + ++seq}`, at: NOW, orgId, actor }, ...xs]),
    roleHistory, logRole: (e) => setRoleHistory((xs) => [{ ...e, id: `RH-${400 + ++seq}`, at: NOW, orgId, admin: actor }, ...xs]),
    ws, setWs: (id, s) => setWsAll((w) => ({ ...w, [id]: s })), account, setAccount, notif, setNotif,
  };
  const qctx: QmCtxT = { questions, setQuestions, banks, setBanks, imports, setImports, qact, logQ: (a) => setQact((xs) => [{ ...a, id: `QA-${910 + ++seq}`, at: NOW, orgId, who: actor }, ...xs]) };
  const ectx: EmCtxT = { exams, setExams, eact, logE: (a) => setEact((xs) => [{ ...a, id: `EA-${400 + ++seq}`, at: NOW, orgId, who: actor }, ...xs]) };
  const mctx: MkCtxT = {
    products, setProducts, promos, setPromos, sf, setSf, wl, setWl, domains, setDomains,
    devents, logD: ({ by, ...e }) => setDevents((xs) => [{ ...e, id: `DE-${420 + ++seq}`, at: NOW, by: by ?? actor }, ...xs]),
    mact, logM: ({ who, ...a }) => setMact((xs) => [{ ...a, id: `MA-${340 + ++seq}`, at: NOW, orgId, who: who ?? actor }, ...xs]),
  };
  const switchPersona = (p: Persona, ms = members) => { setPersona(p); setOrgId(firstOrg(p, ms)); setAccount(accountOf(p)); };
  const resetData = () => {
    setMembers(MEMBERS0); setInvites(INVITES0); setCustom(CUSTOM_ROLES0); setOrgs(ORGS0); setQuestions(QUESTIONS0); setBanks(BANKS0); setImports(IMPORTS0); setQact(QACTIVITY0); setExams(EXAMS0); setEact(EACT0);
    setProducts(PRODUCTS0); setPromos(PROMOS0); setSf(STOREFRONT0); setWl(WHITELABEL0); setDomains(DOMAINS0); setDevents(DOMAIN_EVENTS0); setMact(MACT0);
  };
  /** Demonstration states that need different sample data than the default. */
  const applyFx = (fx?: Fx) => {
    if (fx === 'wl-off') setWl({ ...WHITELABEL0, enabled: false, status: 'Not started' });
    if (fx === 'no-domain') { setDomains(DOMAINS0.map((d) => ({ ...d, removed: true }))); setWl({ ...WHITELABEL0, draft: { ...WHITELABEL0.draft, domainId: null } }); }
    if (fx === 'sf-incomplete') setSf({ ...STOREFRONT0, status: 'Draft changes', brand: { ...STOREFRONT0.brand, logo: false }, content: { ...STOREFRONT0.content, about: 'Practice exams.', email: '' }, featured: [] });
    if (fx === 'brand-warn') setSf({ ...STOREFRONT0, brand: { ...STOREFRONT0.brand, primary: '#5EEAD4', secondary: '#99F6E4', accent: '#CCFBF1', preset: 'custom' } });
    if (fx === 'wl-ready') setWl({ ...WHITELABEL0, draft: { ...WHITELABEL0.draft, previewed: true } });
  };
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    resetData(); applyFx(j.fx);
    const p = j.p ?? 'oliver'; setPersona(p); setOrgId(j.org ?? firstOrg(p, MEMBERS0)); setAccount(accountOf(p));
    setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); setNonce((n) => n + 1); top.current?.scrollIntoView({ block: 'start' });
  };
  const reset = () => { resetData(); setActivity(ACTIVITY0); setRoleHistory(ROLE_HISTORY0); setWsAll({}); setNotif(NOTIF_DEFAULT); setDataMode('ready'); switchPersona('oliver', MEMBERS0); go({ page: 'mk', view: 'home' }); };
  useEffect(() => { setJump(''); }, []);
  const org = orgs.find((o) => o.id === orgId)!;
  const r = route;
  const crumbs = useMemo(() => {
    const Wk = { label: org.name, onClick: () => go({ page: 'dashboard' }) };
    if (r.page === 'mk') { const v = r.view ?? 'home'; const MK = { label: 'Marketplace', onClick: () => go({ page: 'mk', view: 'home' }) };
      if (v === 'home') return [Wk, { label: 'Marketplace' }];
      const perProduct = ['product', 'edit', 'price-history', 'listing-edit', 'listing-review', 'listing-publish'].includes(v) && r.id;
      const mid = perProduct ? [{ label: 'All products', onClick: () => go({ page: 'mk', view: 'list' }) }, ...(v !== 'product' ? [{ label: r.id!, onClick: () => go({ page: 'mk', view: 'product', id: r.id }) }] : [])] : [];
      return [Wk, MK, ...mid, { label: v === 'product' ? products.find((p) => p.id === r.id)?.name ?? r.id ?? '' : MLABEL[v] ?? v }]; }
    if (r.page === 'wl') { const v = r.view ?? 'wl-home'; const WL = { label: 'White-Label', onClick: () => go({ page: 'wl', view: 'wl-home' }) };
      return v === 'wl-home' ? [Wk, { label: 'White-Label' }] : [Wk, WL, { label: v === 'domain' || v === 'domain-dns' ? `${domains.find((d) => d.id === r.id)?.host ?? r.id}${v === 'domain-dns' ? ' · DNS' : ''}` : WLABEL[v] ?? v }]; }
    if (r.page === 'em') return [Wk, { label: 'Examination Management', onClick: () => go({ page: 'em', view: 'home' }) }, { label: ELABEL[r.view ?? 'home'] ?? r.view ?? '' }];
    if (r.page === 'qm') return [Wk, { label: 'Question Management', onClick: () => go({ page: 'qm', view: 'home' }) }, { label: QLABEL[r.view ?? 'home'] ?? r.view ?? '' }];
    const L: Record<string, string> = { dashboard: 'Dashboard', org: 'Organization profile', team: 'Team management', roles: 'Roles & permissions', 'ws-settings': 'Workspace settings', account: 'Account settings', notify: 'Notification preferences', activity: 'Activity log' };
    return r.view ? [Wk, { label: L[r.page], onClick: () => go({ page: r.page }) }, { label: r.view }] : [Wk, { label: L[r.page] }];
  }, [r, org.name, products, domains]);
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${r.page}-${r.view ?? ''}-${r.id ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${(r.select ?? []).join()}-${orgId}-${persona}-${dataMode}-${nonce}`;
  return (
    <VendorCtx.Provider value={ctx}>
      <QmCtx.Provider value={qctx}>
        <EmCtx.Provider value={ectx}>
          <MkCtx.Provider value={mctx}>
            <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
              <div className="bg-brand-dark text-white">
                <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
                  <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="store" size={13} /><span className="hidden sm:inline">VCS Marketplace & White-Label prototype</span><span className="sm:hidden">Prototype</span></span>
                  <span className="hidden text-white/70 2xl:inline">Milestone 10 · sample data · nothing is published, sold or provisioned</span>
                  <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
                    <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[140px] sm:max-w-[260px]')}>
                      <option value="">Current screen</option>
                      {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
                    </select></label>
                  <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
                    <select aria-label="Signed-in person" value={persona} onChange={(e) => { switchPersona(e.target.value as Persona); go({ page: 'mk', view: 'home' }); }} className={cx(sel, 'max-w-[120px] sm:max-w-[230px]')}>{PERSONAS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.hint}</option>)}</select></label>
                  <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Data</span>
                    <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
                  <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>
                </div>
              </div>
              <Shell crumbs={crumbs} notifs={NOTIFS[orgId] ?? []}>
                <div key={keyOf}>
                  {r.page === 'mk' && <MkRoutes r={r} />}
                  {r.page === 'wl' && <WlRoutes r={r} />}
                  {r.page === 'em' && <EmRoutes r={r} />}
                  {r.page === 'qm' && <QmRoutes r={r} />}
                  {r.page === 'dashboard' && <DashboardPage />}
                  {r.page === 'org' && ({ edit: <OrgEdit />, preview: <OrgPreviewPage />, verification: <VerificationPage />, completion: <CompletionPage /> }[r.view ?? ''] ?? <OrgOverview />)}
                  {r.page === 'team' && ({ members: <MemberList />, invitations: <InvitationsPage />, member: <MemberPage id={r.id} /> }[r.view ?? ''] ?? <TeamHome />)}
                  {r.page === 'roles' && ({ list: <RoleList />, role: <RolePage id={r.id} />, new: <RoleEditor mode="new" id={r.id} />, edit: <RoleEditor mode="edit" id={r.id} />, matrix: <MatrixPage />, assign: <AssignPage />, history: <HistoryPage /> }[r.view ?? ''] ?? <RolesHome />)}
                  {r.page === 'ws-settings' && <WorkspaceSettings />}
                  {r.page === 'account' && <AccountSettings />}
                  {r.page === 'notify' && <NotificationPrefs />}
                  {r.page === 'activity' && <ActivityLog />}
                </div>
              </Shell>
              <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
            </div>
          </MkCtx.Provider>
        </EmCtx.Provider>
      </QmCtx.Provider>
    </VendorCtx.Provider>
  );
};
