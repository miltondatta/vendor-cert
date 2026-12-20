/* VCS · M13 · Examination environment — demonstration exam configurations and attempt content.
   Question types are the Milestone 8 types; policy fields mirror the Milestone 9 exam configuration (Rules / Scoring / Evaluation).
   Answer keys live here only to simulate evaluation after submission. They are never rendered during an active attempt.
   All content is original sample material. Nothing here is a real exam, timer, autosave or result. */
import type { QType } from '@/data/legacy/vendorQuestions';
import type { Rules, Scoring } from '@/data/legacy/vendorExaminations';
import { productOf, sectionCounts, sectionsOf, type Product } from '@/data/legacy/candidate';

export type Policy = Pick<Rules, 'navigation' | 'prevNext' | 'markReview' | 'changeAnswers' | 'showMarks' | 'timer' | 'autoSubmit'> & {
  unansweredAllowed: boolean;
  pause: 'none' | 'between-sections'; breakMin: number;
  exit: 'warn' | 'prohibited'; timerOnLeave: 'continues' | 'stops';
  resume: 'while-time-remains' | 'within-hours'; resumeHours?: number;
  confirmStart: boolean; fullscreen: boolean;
  calculator: string; references: string;
  reviewAfter: string; evaluation: 'auto' | 'hybrid'; reviewTarget?: string; accommodations: string;
  scheduled: boolean;
};
export type Item = {
  n: number; type: QType; text: string; instructions?: string; image?: string;
  options?: string[]; select?: number;
  blanks?: { before: string; after?: string; width?: number }[];
  chars?: number; words?: number;
  scenario?: { id: string; title: string; body: string; info?: string };
  pairs?: { id: string; left: string }[]; rights?: { id: string; text: string }[];
  order?: { id: string; text: string }[];
  marks: number; manual?: boolean; placeholder?: boolean;
  key?: number | number[] | boolean | string[] | Record<string, string>;
};
export type Profile = { id: 'cma' | 'idp' | 'aml' | (string & {}); productId: string; entId: string; label: string; scoring: Pick<Scoring, 'negative' | 'penalty' | 'partial' | 'msq'>; policy: Policy; authored: Item[]; sectionNotes: string[]; prior?: { upTo: number; credit: number[] } };

const MC = (n: number, text: string, options: string[], key: number, x: Partial<Item> = {}): Item => ({ n, type: 'mcq', text, options, key, marks: 1, ...x });

export const PROFILES: Profile[] = [
  {
    id: 'cma', productId: 'p-cma', entId: 'ENT-30418', label: 'Free navigation · objective · automatic evaluation',
    scoring: { negative: false, penalty: 0, partial: false, msq: 'all-or-nothing' },
    policy: { navigation: 'free', prevNext: true, markReview: true, changeAnswers: true, showMarks: true, timer: true, autoSubmit: true, unansweredAllowed: true, pause: 'none', breakMin: 0, exit: 'warn', timerOnLeave: 'continues', resume: 'while-time-remains', confirmStart: true, fullscreen: false, calculator: 'Personal non-programmable calculator permitted', references: 'No reference materials', reviewAfter: 'Answers and explanations after submission, while access is valid. Secure scenario items are never shown.', evaluation: 'auto', accommodations: 'None configured for this attempt', scheduled: false },
    sectionNotes: ['Budgeting, forecasting and planning questions.', 'Variance analysis and performance measures.', 'Costing methods and internal controls.'],
    authored: [
      MC(1, 'A company prepares a budget that is restated at the actual level of activity achieved. What is this budget called?', ['Fixed budget', 'Flexible budget', 'Zero-based budget', 'Rolling budget'], 1),
      { n: 2, type: 'msq', text: 'Which TWO of the following are limitations of traditional annual budgeting?', instructions: 'Select TWO answers.', select: 2, options: ['It can encourage spending to protect next year’s allocation', 'It always includes non-financial measures', 'It may be out of date soon after approval', 'It removes the need for variance analysis'], key: [0, 2], marks: 1 },
      { n: 3, type: 'tf', text: 'Sunk costs should be included when evaluating a future investment decision.', key: false, marks: 1 },
      { n: 4, type: 'fib', text: 'Complete the statement.', instructions: 'Type one word in each blank.', blanks: [{ before: 'Contribution equals sales revenue minus', after: 'costs,' }, { before: 'and the break-even point is where total contribution equals total', after: 'costs.' }], key: ['variable', 'fixed'], marks: 1 },
      { n: 5, type: 'scenario', scenario: { id: 'sc1', title: 'Kestrel Components', body: 'Kestrel Components makes one product. Budgeted output for March was 10,000 units at a standard material cost of $4.00 per unit. Actual output was 11,000 units, and actual material cost was $46,200.', info: 'Exhibit 1 — March production summary (sample data)' }, text: 'What is the total material cost variance for March?', options: ['$2,200 favourable', '$2,200 adverse', '$6,200 adverse', '$4,000 adverse'], key: 1, marks: 1, instructions: 'Questions 5 and 6 refer to this scenario.' },
      { n: 6, type: 'scenario', scenario: { id: 'sc1', title: 'Kestrel Components', body: 'Kestrel Components makes one product. Budgeted output for March was 10,000 units at a standard material cost of $4.00 per unit. Actual output was 11,000 units, and actual material cost was $46,200.', info: 'Exhibit 1 — March production summary (sample data)' }, text: 'Which budget should Kestrel use to compare against the actual material cost?', options: ['The original budget for 10,000 units', 'A flexed budget for 11,000 units', 'Last year’s actual costs', 'A zero-based budget'], key: 1, marks: 1 },
      { n: 7, type: 'match', text: 'Match each performance measure to what it shows.', instructions: 'Choose one description for every measure. Each description is used once.', pairs: [{ id: 'm1', left: 'Return on investment' }, { id: 'm2', left: 'Residual income' }, { id: 'm3', left: 'Gross margin' }, { id: 'm4', left: 'Inventory days' }], rights: [{ id: 'r1', text: 'Profit relative to capital employed' }, { id: 'r2', text: 'Profit after a charge for capital' }, { id: 'r3', text: 'Profit after cost of sales, as a % of revenue' }, { id: 'r4', text: 'How long stock is held before sale' }], key: { m1: 'r1', m2: 'r2', m3: 'r3', m4: 'r4' }, marks: 1 },
      { n: 8, type: 'order', text: 'Put the steps of the budgeting process in the correct order.', instructions: 'Drag the items, or use the move buttons. The first item is the first step.', order: [{ id: 'o3', text: 'Prepare functional budgets' }, { id: 'o1', text: 'Identify the principal budget factor' }, { id: 'o4', text: 'Prepare the master budget' }, { id: 'o2', text: 'Communicate budget guidelines' }], key: ['o2', 'o1', 'o3', 'o4'], marks: 1 },
      MC(41, 'Which variance shows the effect of selling more or fewer units than budgeted?', ['Sales price variance', 'Sales volume variance', 'Material usage variance', 'Fixed overhead expenditure variance'], 1, { image: 'Chart: budgeted vs actual units sold, Jan–Jun (placeholder)' }),
      MC(76, 'Which control best prevents one employee from both approving and paying supplier invoices?', ['Physical security', 'Segregation of duties', 'Budgetary control', 'Internal audit sampling'], 1),
    ],
  },
  {
    id: 'idp', productId: 'p-idp', entId: 'ENT-30533', label: 'Sequential · locked questions · hybrid evaluation',
    scoring: { negative: false, penalty: 0, partial: false, msq: 'all-or-nothing' },
    policy: { navigation: 'linear', prevNext: false, markReview: false, changeAnswers: false, showMarks: false, timer: true, autoSubmit: true, unansweredAllowed: true, pause: 'none', breakMin: 0, exit: 'warn', timerOnLeave: 'stops', resume: 'within-hours', resumeHours: 24, confirmStart: true, fullscreen: false, calculator: 'Not permitted', references: 'No reference materials', reviewAfter: 'Answer review opens after your final attempt. Domain feedback after every attempt.', evaluation: 'hybrid', reviewTarget: 'Lumen’s configured review target: 5 business days (a target, not a guarantee)', accommodations: 'None configured for this attempt', scheduled: false },
    sectionNotes: ['Analysis and design.', 'Development and delivery, including written responses.', 'Evaluation and improvement.'],
    prior: { upTo: 34, credit: [22, 5, 0] },
    authored: [
      { n: 35, type: 'short', text: 'Name the four levels of Kirkpatrick’s training evaluation model, in order.', instructions: 'Answer in one or two sentences.', chars: 200, marks: 1, manual: true, key: ['reaction', 'learning', 'behaviour', 'results'] },
      { n: 36, type: 'essay', text: 'A company wants to move a two-day classroom induction online for staff in three countries. Describe how you would design and evaluate the new programme.', instructions: 'Write 150–300 words. You’re marked on needs analysis, design choices, accessibility and evaluation.', words: 300, marks: 1, manual: true },
      MC(37, 'Which activity belongs to the “Develop” phase of the ADDIE model?', ['Identifying the performance gap', 'Building storyboards and learning materials', 'Running the pilot with learners', 'Measuring behaviour change after 3 months'], 1),
      { n: 38, type: 'tf', text: 'Formative evaluation takes place while a programme is still being developed or delivered.', key: true, marks: 1 },
    ],
  },
  {
    id: 'aml', productId: 'p-aml', entId: 'ENT-30642', label: 'Section-based · scheduled · break between sections',
    scoring: { negative: false, penalty: 0, partial: true, msq: 'proportional' },
    policy: { navigation: 'section', prevNext: true, markReview: true, changeAnswers: true, showMarks: true, timer: true, autoSubmit: true, unansweredAllowed: true, pause: 'between-sections', breakMin: 10, exit: 'prohibited', timerOnLeave: 'continues', resume: 'while-time-remains', confirmStart: true, fullscreen: true, calculator: 'Not permitted', references: 'No reference materials', reviewAfter: 'Explanations unlock after submission.', evaluation: 'auto', accommodations: 'None configured for this attempt', scheduled: true },
    sectionNotes: ['AML/CFT frameworks. You can move freely within this section.', 'Customer due diligence. Once you leave a section you can’t return to it.', 'Monitoring and reporting.'],
    authored: [
      MC(1, 'Which stage of money laundering involves introducing illicit cash into the financial system?', ['Placement', 'Layering', 'Integration', 'Structuring review'], 0, { image: 'Diagram: the three stages of money laundering (placeholder)' }),
      { n: 2, type: 'msq', text: 'Which of the following are typical red flags for structuring?', instructions: 'Select ALL that apply. Partial credit is given.', options: ['Repeated cash deposits just below the reporting threshold', 'A single large salary payment', 'Deposits split across several branches on the same day', 'A customer updating their address'], key: [0, 2], marks: 1 },
      { n: 3, type: 'fib', text: 'Complete the term.', instructions: 'Type one word.', blanks: [{ before: 'A risk-based approach means applying enhanced measures where the money-laundering risk is', after: '.' }], key: ['higher'], marks: 1 },
      MC(49, 'What is the main purpose of customer due diligence?', ['To set product prices', 'To verify identity and understand the nature of the business relationship', 'To approve credit limits', 'To file annual accounts'], 1),
      { n: 50, type: 'match', text: 'Match each due-diligence level to when it applies.', pairs: [{ id: 'm1', left: 'Simplified due diligence' }, { id: 'm2', left: 'Standard due diligence' }, { id: 'm3', left: 'Enhanced due diligence' }], rights: [{ id: 'r1', text: 'Demonstrably low-risk relationships' }, { id: 'r2', text: 'Most new customers' }, { id: 'r3', text: 'Higher-risk customers or jurisdictions' }], key: { m1: 'r1', m2: 'r2', m3: 'r3' }, marks: 1 },
      { n: 91, type: 'order', text: 'Put the steps for handling an internal suspicion report in order.', order: [{ id: 'o2', text: 'Nominated officer reviews the report' }, { id: 'o4', text: 'Record the decision and reasons' }, { id: 'o1', text: 'Employee raises an internal report' }, { id: 'o3', text: 'Decide whether to file an external report' }], key: ['o1', 'o2', 'o3', 'o4'], marks: 1 },
    ],
  },
];
export const profileByEnt = (entId?: string) => PROFILES.find((p) => p.entId === entId);

export type Q = Item & { section: number };
/** Full question list for an attempt: authored items at their numbers, generated sample items elsewhere (content not authored in the prototype). */
export function questionsOf(pr: Profile): Q[] {
  const p = productOf(pr.productId); const counts = sectionCounts(p); const names = sectionsOf(p).map((s) => s.name);
  const secOf = (n: number) => { let acc = 0; for (let i = 0; i < counts.length; i++) { acc += counts[i]; if (n <= acc) return i; } return counts.length - 1; };
  return Array.from({ length: p.questions }, (_, i) => {
    const n = i + 1; const a = pr.authored.find((x) => x.n === n);
    if (a) return { ...a, section: secOf(n) };
    return { n, type: 'mcq', placeholder: true, text: `Sample item ${n} · ${names[secOf(n)]}`, instructions: 'Question content for this number isn’t authored in the prototype. Choose any option to see how answering works.', options: ['Option A', 'Option B', 'Option C', 'Option D'], key: (n * 7) % 4, marks: 1, section: secOf(n) } as Q;
  });
}
export const sectionRanges = (p: Product) => { const c = sectionCounts(p); let s = 0; return c.map((k) => { const r = { from: s + 1, to: s + k }; s += k; return r; }); };

export type Resp = number | number[] | boolean | string[] | string | Record<string, string> | null;
export function isAnswered(q: Q, r: Resp | undefined): boolean {
  if (r == null) return false;
  switch (q.type) {
    case 'mcq': case 'scenario': return typeof r === 'number';
    case 'msq': return Array.isArray(r) && r.length > 0;
    case 'tf': return typeof r === 'boolean';
    case 'fib': return Array.isArray(r) && (r as string[]).every((x) => String(x).trim());
    case 'short': case 'essay': return typeof r === 'string' && r.trim().length > 0;
    case 'match': return typeof r === 'object' && !Array.isArray(r) && (q.pairs ?? []).every((p) => (r as Record<string, string>)[p.id]);
    case 'order': return Array.isArray(r) && r.length === (q.order ?? []).length;
  }
}
/** Credit 0..1 for one objective response, following the configured scoring. Manual items return null until reviewed. */
export function creditOf(q: Q, r: Resp | undefined, sc: Profile['scoring']): number | null {
  if (q.manual) return null;
  if (!isAnswered(q, r)) return 0;
  switch (q.type) {
    case 'mcq': case 'scenario': return r === q.key ? 1 : 0;
    case 'tf': return r === q.key ? 1 : 0;
    case 'msq': { const k = q.key as number[]; const s = r as number[]; if (sc.msq === 'all-or-nothing' || !sc.partial) return s.length === k.length && k.every((x) => s.includes(x)) ? 1 : 0; const good = s.filter((x) => k.includes(x)).length, bad = s.length - good; return Math.max(0, (good - bad) / k.length); }
    case 'fib': return (q.key as string[]).every((k, i) => (r as string[])[i].trim().toLowerCase() === k) ? 1 : 0;
    case 'match': { const k = q.key as Record<string, string>; return Object.keys(k).every((x) => (r as Record<string, string>)[x] === k[x]) ? 1 : 0; }
    case 'order': return (q.key as string[]).every((x, i) => (r as string[])[i] === x) ? 1 : 0;
    default: return 0;
  }
}
export const fmtClock = (s: number) => { const t = Math.max(0, Math.floor(s)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
export const timeWords = (s: number) => { const t = Math.max(0, Math.round(s)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return [h && `${h} h`, m && `${m} min`, !h && x && `${x} s`].filter(Boolean).join(' ') || '0 s'; };
/** Low-time thresholds: warning at 10% of the duration (max 10 min), critical at the last 2 minutes. */
export const timeState = (remaining: number, total: number) => remaining <= 0 ? 'expired' : remaining <= 120 ? 'critical' : remaining <= Math.min(600, total * 0.1) ? 'warning' : 'normal';
export const NAV_TEXT: Record<Policy['navigation'], string> = { free: 'Free navigation — move to any question and change answers until you submit.', linear: 'Sequential — questions appear in order. Once you move on, you can’t go back or change that answer.', section: 'Section-based — move freely within the current section. When you finish a section you can’t return to it.' };
export const PROD_NOTE = 'In the live service, the server’s clock is authoritative for exam time and every answer is saved on the server. This prototype simulates both in your browser.';
