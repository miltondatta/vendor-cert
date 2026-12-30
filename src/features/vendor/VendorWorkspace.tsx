/* VCS · Academy workspace — Finance & Analytics.
   Reached only after a real Keycloak sign-in with an Academy role (see src/app/App.tsx);
   which Academy and which person is read from the backend's real roles for the account.
   Business data (exams, products, orders, payouts, reports…) is still sample data held in
   browser storage, not the backend's — see src/app/App.tsx's own header comment. No payment,
   refund, payout, transfer or report export is real here, because none of it is real anywhere
   yet: this reconciles records already recorded in that same sample ledger. */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import type { Notif } from '@/layouts/AppShell';
import { ACTIVITY0, CUSTOM_ROLES0, GLOBAL_USERS, INVITES0, MEMBERS0, NOW, ORGS0, ROLE_HISTORY0, type Activity, type Invite, type Member, type OrgProfile, type Persona, type Role, type RoleEvent, type WsSettings } from '@/data/domain/vendorIdentity';
import { PageHead, AcademyCtx, AcademyShell, type Account, type DataMode, type NavExt, type NotifPrefs, type VRoute, type AcademyCtxT } from '@/features/vendor/organization/kit';
import { DashboardPage } from '@/features/vendor/organization/dashboard';
import { CompletionPage, OrgEdit, OrgOverview, OrgPreviewPage, VerificationPage } from '@/features/vendor/organization/org';
import { MembersModule, type MembersView } from '@/features/organization-members/MembersModule';
import { AccountSettings, ActivityLog, NOTIF_DEFAULT, NotificationPrefs, WorkspaceSettings } from '@/features/vendor/organization/settings';
import { BANKS0, IMPORTS0, QACTIVITY0, QUESTIONS0, type Bank, type ImportRec, type QAct, type Question } from '@/data/domain/vendorQuestions';
import { QGate, QmCtx, useQm, type QmCtxT } from '@/features/vendor/questions/kit';
import { BankDetails, BankForm, BankList, QmDashboard } from '@/features/vendor/questions/home';
import { AllQuestions, ComparePage, QuestionDetails, RestorePage, VersionsPage } from '@/features/vendor/questions/questions';
import { PreviewPage, QuestionEditor, TypeSelect } from '@/features/vendor/questions/editor';
import { ExportPage, ImportCenter, ImportHistory, ImportWizard, TemplatesPage } from '@/features/vendor/questions/io';
import { ReviewDashboard, ReviewHistory, ReviewQueue, ReviewWorkspace } from '@/features/vendor/questions/review';
import { AnalyticsPage, QualityPage, UsagePage } from '@/features/vendor/questions/analytics';
import { EACT0, EXAMS0, type EAct, type Exam } from '@/data/domain/vendorExaminations';
import { EGate, EmCtx, useEm, type EmCtxT } from '@/features/vendor/examinations/kit';
import { EvalSettingsPage, ExamDashboard, ExamDetails, ExamList, TemplatesPage as ExamTemplates } from '@/features/vendor/examinations/home';
import { OfficialTemplates } from '@/features/vendor/examinations/officialTemplates';
import { BlueprintStep } from '@/features/vendor/examinations/standard';
import { StandardCreate } from '@/features/vendor/examinations/standardCreate';
import { DomainsStep } from '@/features/vendor/examinations/domains';
import { BankStep, SummaryStep } from '@/features/vendor/examinations/questionIntegration';
import { isBlueprintExam } from '@/services/examCreation';
import { ecur as ecurOf } from '@/data/domain/vendorExaminations';
import { BasicStep as EBasic, PoolStep, RandomStep, RulesStep, SectionsStep, SelectStep, SnapshotStep, StructureStep, WizardIntro } from '@/features/vendor/examinations/wizard';
import { EvalStep, ScoringStep } from '@/features/vendor/examinations/evaluation';
import { AccessStep, AttemptsStep, AvailabilityStep, EligibilityStep, ExamPreview, SimSummary, SubmitStep, ValidateStep } from '@/features/vendor/examinations/availability';
import { ExamCompare, ExamReviewDashboard, ExamReviewHistory, ExamReviewQueue, ExamReviewWorkspace, ExamVersions, NewVersionPage, PublishPage } from '@/features/vendor/examinations/review';
import { DOMAINS0, DOMAIN_EVENTS0, MACT0, PRODUCTS0, PROMOS0, STOREFRONT0, WHITELABEL0, type DEvent, type Domain, type MAct, type Product, type Promo, type Storefront, type WhiteLabel } from '@/data/domain/vendorCommerce';
import { MGate, MkCtx, useMk, type MkCtxT } from '@/features/vendor/commerce/kit';
import { BasicStep, ExamSelection, PreviewStep, ProductDashboard, ProductDetails, ProductExamStep, ProductList, TypeStep } from '@/features/vendor/commerce/products';
import { DiscountConfig, PricingHistory, PricingHome, PricingStep, PromotionPerformance, PromotionWizard, PromotionsPage } from '@/features/vendor/commerce/pricing';
import { ListingEditor, ListingList, ListingPublish, ListingReview, ListingsDashboard } from '@/features/vendor/commerce/listings';
import { StorefrontBranding, StorefrontBuilder, StorefrontContent, StorefrontDashboard, StorefrontNavigation, StorefrontPreview } from '@/features/vendor/commerce/storefront';
import { LegalSupport, PortalDomain, PortalFeatures, PortalIdentity, PortalPreview, PortalTheme, PublicationChecklist, PublishConfirm, VersionHistory, WhiteLabelDashboard, WhiteLabelSetup } from '@/features/vendor/commerce/whitelabel';
import { AddDomain, DnsInstructions, DomainDashboard, DomainHistory, DomainStatus } from '@/features/vendor/commerce/domains';
import { useOrg, VLoadError } from '@/features/vendor/organization/kit';
import { FaCtx, type FaCtxT, type ReportRun } from '@/features/vendor/finance/kit';
import { PAYOUTS_ALL, rangeOf, type Range, type VPayout } from '@/data/domain/vendorFinance';
import { CustomerHistory, FinanceOverview, OrderDetails, Orders, Transactions } from '@/features/vendor/finance/finance';
import { CommissionHistory, CommissionOverview, CommissionTxnDetails, EarningsHistory, EarningsOverview } from '@/features/vendor/finance/earnings';
import { PayoutDetails, PayoutRequest, Payouts, RefundDetails, Refunds } from '@/features/vendor/finance/payouts';
import { CustomerAnalytics, ExamPerformance, ProductComparison, ProductDetails as AnProductDetails, ProductPerformance, SalesAnalytics, SalesBreakdown } from '@/features/vendor/finance/analytics';
import { REPORTS0, ReportConfig, ReportPreview, ReportsCenter } from '@/features/vendor/finance/reports';

/* ---------------- personas (Milestone 7 members, chosen to show marketplace permissions) ---------------- */
const PERSONAS: { id: Persona; userId: string; label: string; hint: string }[] = [
  { id: 'oliver', userId: 'USR-10011', label: 'Academy Owner', hint: 'Owner · full finance & analytics' },
  { id: 'sophie', userId: 'USR-10101', label: 'Academy Admin', hint: 'Admin · all permissions granted' },
  { id: 'elena', userId: 'USR-10103', label: 'Finance Manager', hint: 'Finance Manager · finance, payouts, reports' },
  { id: 'tomasz', userId: 'USR-10104', label: 'Analyst', hint: 'Analyst · analytics, no payouts' },
  { id: 'amara', userId: 'USR-10004', label: 'Exam Manager', hint: 'Exam Manager · exam & product analytics' },
  { id: 'daniel', userId: 'USR-10013', label: 'Question Reviewer', hint: 'Question Reviewer · exam performance only' },
  { id: 'lucia', userId: 'USR-10105', label: 'Content Lead', hint: 'Content Lead · no finance access' },
];

/* ---------------- navigation ---------------- */
const QSEC: Record<string, string> = { home: 'qb', banks: 'qb', 'bank-new': 'qb', bank: 'qb', 'bank-edit': 'qb', questions: 'all', question: 'all', edit: 'all', preview: 'all', versions: 'all', compare: 'all', restore: 'all', new: 'create', create: 'create', import: 'io', templates: 'io', 'import-upload': 'io', 'import-history': 'io', export: 'io', review: 'review', 'review-queue': 'review', 'review-ws': 'review', 'review-history': 'review', analytics: 'an', quality: 'an', usage: 'an' };
const ESEC: Record<string, string> = { home: 'e-home', list: 'e-list', exam: 'e-list', edit: 'e-list', preview: 'e-list', sim: 'e-list', versions: 'e-list', compare: 'e-list', 'new-version': 'e-list', publish: 'e-list', new: 'e-new', standard: 'e-new', blueprint: 'e-new', templates: 'e-tpl', official: 'e-official', 'eval-settings': 'e-eval', review: 'e-rev', 'review-queue': 'e-rev', 'review-ws': 'e-rev', 'review-history': 'e-rev' };
const MSEC: Record<string, string> = { home: 'm-home', list: 'm-list', product: 'm-list', edit: 'm-list', new: 'm-new', pricing: 'm-price', 'price-history': 'm-price', discount: 'm-price', listings: 'm-listings', 'listing-list': 'm-listings', 'listing-edit': 'm-listings', 'listing-review': 'm-listings', 'listing-publish': 'm-listings', promotions: 'm-promo', promo: 'm-promo', 'promo-new': 'm-promo' };
const WSEC: Record<string, string> = { 'sf-home': 'w-sf', 'sf-builder': 'w-sf', 'sf-nav': 'w-sf', 'sf-content': 'w-sf', 'sf-brand': 'w-brand', 'wl-theme': 'w-brand', domains: 'w-dom', 'domain-add': 'w-dom', 'domain-dns': 'w-dom', domain: 'w-dom', 'domain-history': 'w-dom', 'sf-preview': 'w-prev', 'wl-preview': 'w-prev' };
const FSEC: Record<string, string> = { home: 'f-home', transactions: 'f-tx', orders: 'f-orders', order: 'f-orders', customers: 'f-orders', earnings: 'f-earn', 'earnings-history': 'f-earn', commission: 'f-com', 'commission-history': 'f-com', 'commission-txn': 'f-com', payouts: 'f-pay', payout: 'f-pay', 'payout-request': 'f-pay', refunds: 'f-ref', refund: 'f-ref' };
const ASEC: Record<string, string> = { sales: 'a-sales', breakdown: 'a-sales', products: 'a-prod', product: 'a-prod', compare: 'a-prod', exams: 'a-exam', customers: 'a-cust', reports: 'a-rep', 'report-new': 'a-rep', report: 'a-rep' };
const FLABEL: Record<string, string> = { transactions: 'Transactions', orders: 'Orders', order: 'Order details', customers: 'Customer purchase history', earnings: 'Earnings', 'earnings-history': 'Earnings history', commission: 'Commission breakdown', 'commission-history': 'Commission history', 'commission-txn': 'Commission details', payouts: 'Payouts', payout: 'Payout details', 'payout-request': 'Request payout', refunds: 'Refunds & disputes', refund: 'Refund details' };
const ALABEL: Record<string, string> = { sales: 'Sales analytics', breakdown: 'Sales breakdown', products: 'Product performance', product: 'Product details', compare: 'Product comparison', exams: 'Exam performance', customers: 'Customer analytics', reports: 'Reports', 'report-new': 'Configure report', report: 'Report preview' };
const QLABEL: Record<string, string> = { home: 'Dashboard', banks: 'Question banks', questions: 'All questions', new: 'Create question', import: 'Import', review: 'Review', analytics: 'Analytics' };
const ELABEL: Record<string, string> = { home: 'Dashboard', list: 'All examinations', new: 'Create examination', standard: 'Standard Certification', blueprint: 'Standard Certification', templates: 'Exam templates', official: 'Official templates', 'eval-settings': 'Evaluation settings', review: 'Exam review' };
const MLABEL: Record<string, string> = { list: 'All products', new: 'Create product', edit: 'Edit product', pricing: 'Pricing & discounts', 'price-history': 'Pricing history', discount: 'Discount configuration', listings: 'Marketplace listings', 'listing-list': 'All listings', 'listing-edit': 'Listing editor', 'listing-review': 'Listing review', 'listing-publish': 'Publish listing', promotions: 'Promotions', promo: 'Promotion performance', 'promo-new': 'Create promotion' };
const WLABEL: Record<string, string> = { 'wl-home': 'White-Label', 'wl-setup': 'Portal setup', 'wl-identity': 'Portal identity', 'wl-theme': 'Portal theme', 'wl-features': 'Features & navigation', 'wl-domain': 'Portal domain', 'wl-legal': 'Legal & support', 'wl-preview': 'Portal preview', 'wl-checklist': 'Publication checklist', 'wl-publish': 'Publish portal', 'wl-versions': 'Version history', 'sf-home': 'Storefront', 'sf-builder': 'Storefront builder', 'sf-brand': 'Storefront branding', 'sf-nav': 'Storefront navigation', 'sf-content': 'Storefront content', 'sf-preview': 'Storefront preview', domains: 'Custom domains', 'domain-add': 'Add domain', 'domain-dns': 'DNS configuration', domain: 'Domain status', 'domain-history': 'Domain history' };
function useNav(): NavExt {
  const { can } = useQm();
  const em = useEm();
  const mk = useMk();
  const { can: oc } = useOrg();
  const fv = (view: string): VRoute => ({ page: 'fin', view });
  const av = (view: string): VRoute => ({ page: 'an', view });
  const finItems = [
    { key: 'f-home', label: 'Finance Overview', icon: 'dashboard' as const, route: fv('home'), hidden: !oc('fin.dash') },
    { key: 'f-tx', label: 'Transactions', icon: 'list' as const, route: fv('transactions'), hidden: !oc('fin.tx') },
    { key: 'f-orders', label: 'Orders', icon: 'cart' as const, route: fv('orders'), hidden: !oc('fin.tx') },
    { key: 'f-earn', label: 'Earnings', icon: 'wallet' as const, route: fv('earnings'), hidden: !oc('fin.earn') },
    { key: 'f-com', label: 'Commission Breakdown', icon: 'percent' as const, route: fv('commission'), hidden: !oc('fin.earn') },
    { key: 'f-pay', label: 'Payouts', icon: 'banknote' as const, route: fv('payouts'), hidden: !oc('fin.earn') },
    { key: 'f-ref', label: 'Refunds & Disputes', icon: 'refresh' as const, route: fv('refunds'), hidden: !oc('fin.tx') },
  ];
  const anItems = [
    { key: 'a-sales', label: 'Sales Analytics', icon: 'trending-up' as const, route: av('sales'), hidden: !(oc('an.view') && oc('fin.dash')) },
    { key: 'a-prod', label: 'Product Performance', icon: 'store' as const, route: av('products'), hidden: !oc('an.view') },
    { key: 'a-exam', label: 'Exam Performance', icon: 'clipboard' as const, route: av('exams'), hidden: !(oc('an.view') && oc('exam.view')) },
    { key: 'a-cust', label: 'Customer Analytics', icon: 'users' as const, route: av('customers'), hidden: !(oc('an.view') && oc('fin.dash')) },
    { key: 'a-rep', label: 'Reports', icon: 'file' as const, route: av('reports'), hidden: !oc('an.view') },
  ];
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
        { key: 'e-official', label: 'Official Templates', icon: 'badge-check' as const, route: e('official') },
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
      ...(finItems.some((i) => !i.hidden) ? [{ title: 'Finance', items: finItems }] : []),
      ...(anItems.some((i) => !i.hidden) ? [{ title: 'Analytics', items: anItems }] : []),
    ],
    future: [],
    activeKey: (r) => (r.page === 'qm' ? QSEC[r.view ?? 'home'] ?? 'qb' : r.page === 'em' ? ESEC[r.view ?? 'home'] ?? 'e-home' : r.page === 'mk' ? MSEC[r.view ?? 'home'] ?? 'm-home' : r.page === 'wl' ? WSEC[r.view ?? ''] ?? 'w-portal' : r.page === 'fin' ? FSEC[r.view ?? 'home'] ?? 'f-home' : r.page === 'an' ? ASEC[r.view ?? 'sales'] ?? 'a-sales' : null),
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
  // Every question screen needs “View question bank”; write actions keep their own gates inside the screens.
  return <QGate need="view" what="view the question bank">{M[v] ?? <QmDashboard />}</QGate>;
}
function ExamEdit({ r }: { r: VRoute }) {
  const { examById, go } = useEm();
  const e = examById(r.id);
  if (!e) return <PageHead title="Examination not found" description="It doesn’t exist or belongs to another organization." back={{ label: 'All examinations', onClick: () => go({ page: 'em', view: 'list' }) }} />;
  const S: Record<string, ReactNode> = {
    basic: <EBasic e={e} />, blueprint: <BlueprintStep e={e} />, structure: <StructureStep e={e} />, rules: <RulesStep e={e} />, domains: <DomainsStep e={e} />, pool: isBlueprintExam(ecurOf(e).cfg) ? <BankStep e={e} /> : <PoolStep e={e} />, summary: <SummaryStep e={e} />, select: <SelectStep e={e} />, random: <RandomStep e={e} />, sections: <SectionsStep e={e} />, snapshot: <SnapshotStep e={e} />,
    eval: <EvalStep e={e} />, scoring: <ScoringStep e={e} />, availability: <AvailabilityStep e={e} />, attempts: <AttemptsStep e={e} />, access: <AccessStep e={e} />, eligibility: <EligibilityStep e={e} />, validate: <ValidateStep e={e} />, submit: <SubmitStep e={e} />,
  };
  return <>{S[r.filter?.step ?? 'basic'] ?? S.basic}</>;
}
function EmRoutes({ r }: { r: VRoute }) {
  const v = r.view ?? 'home';
  const M: Record<string, ReactNode> = {
    home: <ExamDashboard />, list: <ExamList />, exam: <ExamDetails id={r.id} />, templates: <ExamTemplates />, official: <OfficialTemplates id={r.id} />, 'eval-settings': <EvalSettingsPage />,
    new: <EGate need="create" what="create examinations"><WizardIntro /></EGate>, standard: <EGate need="create" what="create examinations"><StandardCreate /></EGate>, blueprint: <EGate need="create" what="create examinations"><StandardCreate /></EGate>, edit: <ExamEdit r={r} />, preview: <ExamPreview id={r.id} />, sim: <SimSummary id={r.id} />,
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
function FinRoutes({ r }: { r: VRoute }) {
  const { dataMode, toast } = useOrg();
  if (dataMode === 'error') return <><PageHead title={FLABEL[r.view ?? ''] ?? 'Finance Overview'} /><VLoadError what="finance data" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  const M: Record<string, ReactNode> = {
    home: <FinanceOverview />, transactions: <Transactions />, orders: <Orders />, order: <OrderDetails id={r.id} />, customers: <CustomerHistory id={r.id} />,
    earnings: <EarningsOverview />, 'earnings-history': <EarningsHistory />, commission: <CommissionOverview />, 'commission-history': <CommissionHistory />, 'commission-txn': <CommissionTxnDetails id={r.id} />,
    payouts: <Payouts />, payout: <PayoutDetails id={r.id} />, 'payout-request': <PayoutRequest />, refunds: <Refunds />, refund: <RefundDetails id={r.id} />,
  };
  return <>{M[r.view ?? 'home'] ?? <FinanceOverview />}</>;
}
function AnRoutes({ r }: { r: VRoute }) {
  const { dataMode, toast } = useOrg();
  if (dataMode === 'error') return <><PageHead title={ALABEL[r.view ?? ''] ?? 'Analytics'} /><VLoadError what="analytics" onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /></>;
  const M: Record<string, ReactNode> = {
    sales: <SalesAnalytics />, breakdown: <SalesBreakdown />, products: <ProductPerformance />, product: <AnProductDetails id={r.id} />, compare: <ProductComparison />,
    exams: <ExamPerformance />, customers: <CustomerAnalytics />, reports: <ReportsCenter />, 'report-new': <ReportConfig />, report: <ReportPreview id={r.id} />,
  };
  return <>{M[r.view ?? 'sales'] ?? <SalesAnalytics />}</>;
}
function Shell({ crumbs, notifs, children }: { crumbs: { label: string; onClick?: () => void }[]; notifs: Notif[]; children: ReactNode }) {
  const ext = useNav();
  return <AcademyShell crumbs={crumbs} notifs={notifs} ext={ext}>{children}</AcademyShell>;
}

const firstOrg = (p: Persona, members: Member[]) => { const uid = PERSONAS.find((x) => x.id === p)!.userId; return members.find((m) => m.userId === uid && m.status === 'Active')!.orgId; };
const accountOf = (p: Persona): Account => { const u = GLOBAL_USERS.find((x) => x.id === PERSONAS.find((y) => y.id === p)!.userId)!; return { first: u.first, last: u.last, email: u.email, phone: '', photo: null, title: '' }; };
const NOTIFS: Record<string, Notif[]> = {};
let seq = 0;

export const AcademyHost = ({ embed }: { embed?: Embed<VRoute, Persona> } = {}) => {
  const [persona0, setPersona0] = useState<Persona>('oliver');
  const persona = embed ? embed.persona : persona0; const setPersona = embed ? embed.setPersona : setPersona0;
  const [members, setMembers] = useKeep<Member[]>('members', MEMBERS0);
  const [orgId, setOrgId] = useKeep('orgId', embed ? firstOrg(embed.persona, members) : 'ORG-2001');
  const [route0, setRoute0] = useState<VRoute>({ page: 'fin', view: 'home' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [orgs, setOrgs] = useKeep<OrgProfile[]>('orgs', ORGS0);
  const [invites, setInvites] = useKeep<Invite[]>('invites', INVITES0);
  const [custom, setCustom] = useKeep<Record<string, Role[]>>('custom', CUSTOM_ROLES0);
  const [activity, setActivity] = useKeep<Activity[]>('activity', ACTIVITY0);
  const [roleHistory, setRoleHistory] = useKeep<RoleEvent[]>('roleHistory', ROLE_HISTORY0);
  const [ws, setWsAll] = useKeep<Record<string, WsSettings>>('ws', {});
  const [account, setAccount] = useKeep<Account>('account', accountOf(embed ? embed.persona : 'oliver'));
  const [notif, setNotif] = useKeep<NotifPrefs>('notif', NOTIF_DEFAULT);
  const [dataMode] = useKeep<DataMode>('dataMode', 'ready');
  const [questions, setQuestions] = useKeep<Question[]>('questions', QUESTIONS0);
  const [banks, setBanks] = useKeep<Bank[]>('banks', BANKS0);
  const [imports, setImports] = useKeep<ImportRec[]>('imports', IMPORTS0);
  const [qact, setQact] = useKeep<QAct[]>('qact', QACTIVITY0);
  const [exams, setExams] = useKeep<Exam[]>('exams', EXAMS0);
  const [eact, setEact] = useKeep<EAct[]>('eact', EACT0);
  const [products, setProducts] = useKeep<Product[]>('products', PRODUCTS0);
  const [promos, setPromos] = useKeep<Promo[]>('promos', PROMOS0);
  const [sf, setSf] = useKeep<Storefront>('sf', STOREFRONT0);
  const [wl, setWl] = useKeep<WhiteLabel>('wl', WHITELABEL0);
  const [domains, setDomains] = useKeep<Domain[]>('domains', DOMAINS0);
  const [devents, setDevents] = useKeep<DEvent[]>('devents', DOMAIN_EVENTS0);
  const [mact, setMact] = useKeep<MAct[]>('mact', MACT0);
  const [payouts, setPayouts] = useKeep<VPayout[]>('payouts', PAYOUTS_ALL);
  const [range, setRange] = useKeep<Range>('range', rangeOf('90d'));
  const [reports, setReports] = useKeep<ReportRun[]>('reports', REPORTS0);
  const [evidence, setEvidence] = useKeep<Record<string, string>>('evidence', {});
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const me = GLOBAL_USERS.find((u) => u.id === PERSONAS.find((p) => p.id === persona)!.userId)!;
  const actor = `${account.first} ${account.last}`;
  const go = (r: VRoute) => { setRoute(r); top.current?.scrollIntoView({ block: 'start' }); };
  const ctx: AcademyCtxT = {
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
  const fctx: FaCtxT = { payouts, setPayouts, range, setRange, reports, setReports, evidence, setEvidence };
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
      return v === 'wl-home' ? [Wk, { label: 'White-Label' }] : [Wk, WL, { label: v === 'domain' || v === 'domain-dns' ? `${domains.find((d) => d.id === r.id)?.host ?? r.id ?? 'Domain'}${v === 'domain-dns' ? ' · DNS' : ''}` : WLABEL[v] ?? v }]; }
    if (r.page === 'fin') { const v = r.view ?? 'home'; return v === 'home' ? [Wk, { label: 'Finance' }] : [Wk, { label: 'Finance', onClick: () => go({ page: 'fin', view: 'home' }) }, { label: FLABEL[v] ?? v }]; }
    if (r.page === 'an') return [Wk, { label: 'Analytics', onClick: () => go({ page: 'an', view: 'sales' }) }, { label: ALABEL[r.view ?? 'sales'] ?? r.view ?? '' }];
    if (r.page === 'em') return [Wk, { label: 'Examination Management', onClick: () => go({ page: 'em', view: 'home' }) }, { label: ELABEL[r.view ?? 'home'] ?? r.view ?? '' }];
    if (r.page === 'qm') return [Wk, { label: 'Question Management', onClick: () => go({ page: 'qm', view: 'home' }) }, { label: QLABEL[r.view ?? 'home'] ?? r.view ?? '' }];
    const TEAM_LABEL: Record<string, string> = { members: 'Members', member: 'Member', invitations: 'Invitations', ownership: 'Ownership' };
    const L: Record<string, string> = { dashboard: 'Dashboard', org: 'Organization profile', team: 'Team management', roles: 'Roles & permissions', 'ws-settings': 'Workspace settings', account: 'Account settings', notify: 'Notification preferences', activity: 'Activity log' };
    return r.view ? [Wk, { label: L[r.page], onClick: () => go({ page: r.page }) }, { label: r.page === 'team' ? TEAM_LABEL[r.view] ?? r.view : r.view }] : [Wk, { label: L[r.page] }];
  }, [r, org.name, products, domains]);
  const keyOf = `${r.page}-${r.view ?? ''}-${r.id ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${(r.select ?? []).join()}-${orgId}-${persona}-${dataMode}`;
  return (
    <AcademyCtx.Provider value={ctx}>
      <QmCtx.Provider value={qctx}>
        <EmCtx.Provider value={ectx}>
          <MkCtx.Provider value={mctx}>
          <FaCtx.Provider value={fctx}>
            <div ref={top} className={cx('flex w-full flex-col overflow-hidden bg-app text-ink', embed ? 'min-h-0 flex-1' : 'h-screen min-h-[600px]')} style={{ fontFamily: 'var(--font-body)' }}>
              <Shell crumbs={crumbs} notifs={NOTIFS[orgId] ?? []}>
                <div key={keyOf}>
                  {r.page === 'fin' && <FinRoutes r={r} />}
                  {r.page === 'an' && <AnRoutes r={r} />}
                  {r.page === 'mk' && <MkRoutes r={r} />}
                  {r.page === 'wl' && <WlRoutes r={r} />}
                  {r.page === 'em' && <EmRoutes r={r} />}
                  {r.page === 'qm' && <QmRoutes r={r} />}
                  {r.page === 'dashboard' && <DashboardPage />}
                  {r.page === 'org' && ({ edit: <OrgEdit />, preview: <OrgPreviewPage />, verification: <VerificationPage />, completion: <CompletionPage /> }[r.view ?? ''] ?? <OrgOverview />)}
                  {(r.page === 'team' || r.page === 'roles') && <MembersModule kind="academy" view={r.page === 'roles' ? 'roles' : (r.view as MembersView | undefined) ?? 'members'} id={r.id} adding={r.dialog === 'invite'} toast={push}
                    go={(view, id) => go(view === 'roles' ? { page: 'roles' } : { page: 'team', view, id })} />}
                  {r.page === 'ws-settings' && <WorkspaceSettings />}
                  {r.page === 'account' && <AccountSettings />}
                  {r.page === 'notify' && <NotificationPrefs />}
                  {r.page === 'activity' && <ActivityLog />}
                </div>
              </Shell>
              <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
            </div>
          </FaCtx.Provider>
          </MkCtx.Provider>
        </EmCtx.Provider>
      </QmCtx.Provider>
    </AcademyCtx.Provider>
  );
};
