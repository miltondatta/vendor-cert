/* Types for the candidate demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { Resp } from '@/types/examProfiles';
import type { Product } from '@/types/marketplace';
import type { GUser } from '@/types/vendorIdentity';

/** Academy answer-review settings (Milestone 9 evaluation configuration). */
export type ReviewPolicy = { mode: 'after-submit' | 'after-final' | 'none'; duringAccessOnly: boolean; restricted: number; label: string };
/* ---------------- accounts (one global identity per person) ---------------- */
export type CandidateId = 'amara' | 'farah';
/* ---------------- subscription ---------------- */
export type PlanId = 'free' | 'plus' | 'pro';
/* ---------------- entitlements, attempts, orders ---------------- */
export type Source = 'Purchase' | 'Subscription' | 'Academy access code' | 'Organization';
export type Attempt = { id: string; n: number; started: string; submitted?: string; minutes: number; answered: number; correct: number[]; status: 'Submitted' | 'In progress'; /** Set by the exam environment (M13) while a submitted attempt awaits manual review or is held. */ review?: 'pending' | 'failed'; /** The candidate's answers by question number, and reviewer marks for written answers (kept for the answer review). */ responses?: Record<number, Resp>; marked?: Record<number, number> };
export type Entitlement = { id: string; productId: string; orderId?: string; source: Source; /** Set when an organization assigned this entitlement (Milestone 14): the employer's name, assignment and deadline. */ org?: { name: string; assignment: string; deadline: string; instructions?: string }; purchased: string; expires: string; version: { id: string; v: number }; attempts: number; history: Attempt[]; lastAccess: string; scheduled?: { date: string; from: string; to: string } };
export type OrderLine = { productId: string; qty: number; price: number };
export type Order = { id: string; at: string; lines: OrderLine[]; subtotal: number; discount: number; discountNote?: string; tax: number; taxNote: string; total: number; status: 'Paid' | 'Free' | 'Refunded' | 'Pending' | 'Failed'; method: string; ref: string; invoice?: string };
export type EStatus = 'Not started' | 'In progress' | 'Completed' | 'Expired';
/* ---------------- question review samples (original practice items) ---------------- */
export type QItem = { n: number; domain: number; text: string; options: string[]; answer: number; response: number | null; explanation: string; restricted?: boolean };
/* ---------------- study planner ---------------- */
export type Session = { id: string; title: string; productId: string | ''; domain: string; date: string; start: string; minutes: number; notes: string; reminder: string; done: boolean; actual?: number };
export type Goal = { examId: string; date: string; hours: number; target: number; domains: string[] };
export type Ticket = { id: string; subject: string; category: string; related: string; status: 'Open' | 'Awaiting your reply' | 'Resolved'; opened: string; updated: string; desc: string };

/* ---------------- seed dataset shapes ---------------- */
/** `COVER` · candidate/cover.json */
export type CoverSeed = Record<string, string[]>;
/** `VERSION` · candidate/version.json */
export type VersionSeed = Record<string, { id: string; v: number; published: string }>;
/** `EVAL` · candidate/eval.json */
export type EvalSeed = Record<Product['type'], string>;
/** `REVIEW` · candidate/review.json */
export type ReviewSeed = Record<string, ReviewPolicy>;
/** `RECENT` · candidate/recent.json */
export type RecentSeed = string[];
/** `FARAH` · candidate/farah.json */
export type FarahSeed = GUser;
/** `PLANS` · candidate/plans.json */
export type PlansSeed = { id: PlanId; name: string; price: number; blurb: string; benefits: string[]; allowance: number; limits: [string, string][] }[];
/** `SUBSCRIPTION` · candidate/subscription.json */
export type SubscriptionSeed = { plan: PlanId; status: string; since: string; renews: string; used: number; method: string; };
/** `ENTITLEMENTS0` · candidate/entitlements.json */
export type EntitlementsSeed = Record<CandidateId, Entitlement[]>;
/** `ORDERS0` · candidate/orders.json */
export type OrdersSeed = Record<CandidateId, Order[]>;
/** `SUB_INVOICES` · candidate/sub-invoices.json */
export type SubInvoicesSeed = Record<CandidateId, { id: string; at: string; amount: number; period: string; status: 'Paid' }[]>;
/** `REFUND_NOTE` · candidate/refund-note.json */
export type RefundNoteSeed = Record<string, string>;
/** `QUESTIONS` · candidate/questions.json */
export type QuestionsSeed = Record<string, QItem[]>;
/** `REVIEWS` · candidate/reviews.json */
export type ReviewsSeed = Record<string, { dist: number[]; items: { by: string; at: string; stars: number; text: string; attempts: number }[] }>;
/** `SESSIONS0` · candidate/sessions.json */
export type SessionsSeed = Record<CandidateId, Session[]>;
/** `GOAL0` · candidate/goal.json */
export type GoalSeed = Record<CandidateId, Goal | null>;
/** `CERT_GOALS0` · candidate/cert-goals.json */
export type CertGoalsSeed = Record<CandidateId, { certs: string[]; date: string; academies: string[]; priorities: string; career: string }>;
/** `WISHLIST0` · candidate/wishlist.json */
export type WishlistSeed = Record<CandidateId, { productId: string; added: string }[]>;
/** `NOTIF_PREFS0` · candidate/notif-prefs.json */
export type NotifPrefsSeed = ({ key: string; label: string; desc: string; email: boolean; inApp: boolean; locked?: undefined; } | { key: string; label: string; desc: string; email: boolean; inApp: boolean; locked: boolean; })[];
/** `SESSIONS_SEC` · candidate/sessions-sec.json */
export type SessionsSecSeed = { id: string; device: string; where: string; last: string; current: boolean; }[];
/** `LOGINS` · candidate/logins.json */
export type LoginsSeed = { at: string; device: string; where: string; result: string; }[];
/** `TICKETS0` · candidate/tickets.json */
export type TicketsSeed = Record<CandidateId, Ticket[]>;
/** `FAQ` · candidate/faq.json */
export type FaqSeed = { cat: string; q: string; a: string; }[];
