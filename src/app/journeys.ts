/* VCS Interactive Prototype · end-to-end demonstration journeys.
   Each step names the prototype persona (role entry) and the screen to open; the reviewer performs the action on that screen.
   Steps without a screen change keep the current page. All workflows are simulated in the browser. */
import { FARAH_ENT } from '@/data/domain/corporate';
import { demo } from '@/services/demoStore';

export type JStep = { title: string; hint: string; role?: string; url?: string | (() => string) };
export type Journey = { id: string; title: string; summary: string; steps: JStep[] };

const lastPurchase = (cid: string) => () => {
  const e = demo.get(`bridge:lastPurchase:${cid}`) as { entId: string } | undefined;
  return e ? `/candidate/exams/${e.entId}/start` : '/candidate/exams';
};
const lastResult = (cid: string) => () => {
  const e = demo.get(`bridge:lastPurchase:${cid}`) as { entId: string } | undefined;
  return e ? `/candidate/exams/${e.entId}` : '/candidate/results';
};

export const JOURNEYS: Journey[] = [
  {
    id: 'j1', title: 'Journey 1 · Candidate purchase and examination',
    summary: 'Amara buys a Northwind mock exam in the public marketplace, takes it in the exam environment and reads her result and readiness report.',
    steps: [
      { title: 'Open the public marketplace', hint: 'Signed in as Amara Okafor (candidate). The marketplace is the same catalogue every workspace uses.', role: 'cand', url: '/marketplace' },
      { title: 'Search for a certification exam', hint: 'Results for “Cloud Security”. Try the filters on the left.', url: '/marketplace/search?q=Cloud%20Security' },
      { title: 'View product details', hint: 'Cloud Security Associate – Full Mock Examination by Northwind (the Academy product PRD-NW-001).', url: '/marketplace/products/p-csa-mock' },
      { title: 'Add the product to the cart', hint: 'Select “Add to cart” on the product page.' },
      { title: 'Complete the simulated checkout', hint: 'In the cart choose “Checkout”, accept the terms and pay (simulated). Wait for “Order confirmed”. No payment is taken.', url: '/marketplace/cart' },
      { title: 'Open the Candidate Workspace', hint: 'The confirmed order created a purchase record and an exam entitlement for Amara.', url: '/candidate/dashboard' },
      { title: 'Open My Exams', hint: 'The new exam is listed with its access period and attempts.', url: '/candidate/exams' },
      { title: 'Start the examination', hint: 'Read the exam start screen, confirm the declarations and select “Start examination”.', url: lastPurchase('amara') },
      { title: 'Answer questions', hint: 'Answer, flag and move between questions. Answers autosave (simulated). The questions come from Northwind’s approved question bank.' },
      { title: 'Submit the examination', hint: 'Open “Review”, then “Submit examination” and confirm.' },
      { title: 'View the result', hint: 'The attempt is evaluated automatically; open its result from the exam details page.', url: lastResult('amara') },
      { title: 'Open the readiness report', hint: 'Indicative practice assessment with the standard disclaimer.', url: '/candidate/readiness' },
    ],
  },
  {
    id: 'j2', title: 'Journey 2 · Academy creates and publishes an exam',
    summary: 'Northwind authors a question, a reviewer approves it, the exam manager builds and publishes an examination, and a product listing goes live in the marketplace.',
    steps: [
      { title: 'Switch to the Academy Owner', hint: 'Oliver Whitfield, Northwind Certification Co.', role: 'v-owner', url: '/academy/dashboard' },
      { title: 'Open Question Management', hint: 'Question banks, review queue and analytics.', url: '/academy/questions' },
      { title: 'Create a question', hint: 'Choose a question type, then write the question, options and the correct answer.', url: '/academy/questions/new' },
      { title: 'Submit it for review', hint: 'In the editor choose “Submit for review” and pick a reviewer (Daniel Mensah).' },
      { title: 'Switch to the Reviewer', hint: 'Daniel Mensah, Question Reviewer.', role: 'v-review', url: '/academy/questions/review-queue' },
      { title: 'Approve the question', hint: 'Open the question in the review workspace and approve it.' },
      { title: 'Switch to the Exam Manager', hint: 'Amara Okafor, Exam Manager at Northwind (the same account as the candidate).', role: 'v-exam', url: '/academy/examinations' },
      { title: 'Create an examination', hint: 'Start the seven-step examination wizard.', url: '/academy/examinations/new' },
      { title: 'Add questions', hint: 'Select approved questions; versions are pinned.' },
      { title: 'Configure evaluation', hint: 'Choose the evaluation method and pass rules.' },
      { title: 'Submit for approval', hint: 'Validate and submit the examination for review.' },
      { title: 'Publish the examination', hint: 'Approved examinations are published from the publish page (simulated).', url: '/academy/examinations/review' },
      { title: 'Create a product', hint: 'Products reference a published examination version.', url: '/academy/products/new' },
      { title: 'Publish the product listing', hint: 'Submit the listing for review and publish it. Published USD-priced Northwind products appear in the public marketplace with a “Published from the Academy Portal” note. The marketplace lists USD prices only, so GBP or EUR listings stay in the Academy Portal (no conversion is invented).', url: '/academy/listings' },
    ],
  },
  {
    id: 'j3', title: 'Journey 3 · Corporate exam assignment',
    summary: 'Harbor Logistics adds an employee, buys exam entitlements, assigns one to Farah, who takes it in her own candidate workspace; the result flows back to corporate monitoring.',
    steps: [
      { title: 'Switch to the Corporate Owner', hint: 'Pieter de Vries, Harbor Logistics Group.', role: 'c-owner', url: '/corporate/dashboard' },
      { title: 'Open Employee Management', hint: 'Memberships point to global VCS accounts.', url: '/corporate/employees' },
      { title: 'Add an employee', hint: 'Fill in the form and send the (simulated) invitation.', url: '/corporate/employees/new' },
      { title: 'Open the Corporate Marketplace', hint: 'The same catalogue as the public marketplace, with corporate quantities.', url: '/corporate/marketplace' },
      { title: 'Purchase a mock exam package', hint: 'Review the cart and complete the simulated checkout.', url: '/corporate/marketplace/cart' },
      { title: 'Open Entitlements', hint: 'Purchased units appear as available entitlements.', url: '/corporate/entitlements' },
      { title: 'Assign an exam to an employee', hint: 'Choose a product, then Farah Siddiqui (Finance). Over-assignment is blocked.', url: '/corporate/assignments/new' },
      { title: 'Switch to the Corporate Employee', hint: 'Farah Siddiqui sees her assigned exams.', role: 'c-emp', url: '/corporate/my-assignments' },
      { title: 'Open the Candidate Workspace', hint: 'Same account, her own candidate workspace. The assignment appears once, marked as assigned by Harbor Logistics.', role: 'cand-new', url: '/candidate/exams' },
      { title: 'Take the assigned examination', hint: 'Start the exam and answer some questions.', url: `/candidate/exams/${FARAH_ENT}/start` },
      { title: 'Submit the attempt', hint: 'Review and submit.' },
      { title: 'Return to the Corporate Owner', hint: 'The attempt status flows back to the assignment record.', role: 'c-owner', url: '/corporate/dashboard' },
      { title: 'View employee monitoring and analytics', hint: 'Monitoring shows the attempt; analytics aggregate results.', url: '/corporate/monitoring' },
    ],
  },
  {
    id: 'j4', title: 'Journey 4 · Platform administration',
    summary: 'The platform administrator reviews and approves an Academy application, inspects taxonomy, moderates content and checks commission and payouts.',
    steps: [
      { title: 'Switch to the Platform Admin', hint: 'Farida Rahman, Platform Administrator. Every action is audited (simulated).', role: 'admin', url: '/admin/dashboard' },
      { title: 'Open Academy applications', hint: 'Academy Verification queue.', url: '/admin/academies/list' },
      { title: 'Review an Academy application', hint: 'Documents, checklist and history.', url: '/admin/academies/app/VAP-2026-0998' },
      { title: 'Approve the Academy', hint: 'Complete the checklist, then Approve. Approve stays disabled until the checklist is confirmed.' },
      { title: 'Open Taxonomy', hint: 'Industry & Taxonomy overview.', url: '/admin/taxonomy' },
      { title: 'View industries and categories', hint: 'Industries list; categories are one tab away.', url: '/admin/taxonomy/industries' },
      { title: 'Open Moderation', hint: 'Content moderation overview.', url: '/admin/moderation' },
      { title: 'Review content', hint: 'Open a case and take a decision.', url: '/admin/moderation/case/MOD-3101' },
      { title: 'Open Platform Finance', hint: 'Finance dashboard.', url: '/admin/finance' },
      { title: 'Review commission and payouts', hint: 'Commission rules here; payouts under Academy Payouts.', url: '/admin/finance/commission' },
    ],
  },
  {
    id: 'j5', title: 'Journey 5 · Academy finance',
    summary: 'Northwind reviews its sales, a transaction, commission and earnings, then submits a simulated payout request and follows its status.',
    steps: [
      { title: 'Switch to the Academy Owner', hint: 'Oliver Whitfield has full finance access.', role: 'v-owner', url: '/academy/finance' },
      { title: 'Open the finance overview', hint: 'Balances reconcile with the Platform Admin ledger.', url: '/academy/finance' },
      { title: 'View sales', hint: 'Sales analytics for the selected period.', url: '/academy/analytics' },
      { title: 'Open transaction details', hint: 'Choose a transaction in the list.', url: '/academy/finance/transactions' },
      { title: 'Review the commission breakdown', hint: 'Commission by rule and period.', url: '/academy/finance/commission' },
      { title: 'View earnings', hint: 'Available, pending and paid earnings.', url: '/academy/finance/earnings' },
      { title: 'Open the payout request', hint: 'Payout request form (masked bank account).', url: '/academy/finance/payout-request' },
      { title: 'Submit a simulated payout request', hint: 'Confirm the amount and submit. No money moves.' },
      { title: 'View the updated payout status', hint: 'The new request appears with status “Requested”.', url: '/academy/finance/payouts' },
    ],
  },
];
export const journeyOf = (id?: string) => JOURNEYS.find((j) => j.id === id);
