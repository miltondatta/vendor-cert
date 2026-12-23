/* Types for the academyFinance demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { Cur, Payout, PayoutEvent, PayoutMethod, PayoutStatus, Txn } from '@/types/platformFinance';

/* ---------------- periods ---------------- */
export type Gran = 'day' | 'week' | 'month' | 'quarter' | 'year';
export type Range = { preset: string; from: string; to: string };
/* ---------------- payouts ---------------- */
export type VStatus = PayoutStatus | 'Cancelled';
export type VPayout = Omit<Payout, 'status' | 'history'> & { status: VStatus; history: (Omit<PayoutEvent, 'status'> & { status: VStatus | 'Note' })[]; destination?: string };
export type DStatus = 'Needs response' | 'Under review' | 'Won' | 'Lost';
export type Dispute = { id: string; txnId: string; amount: number; currency: Cur; reason: string; opened: string; due?: string; status: DStatus; resolution?: string; events: { at: string; by: string; text: string }[]; evidence?: string };
/* ---------------- customers ---------------- */
export type Cust = { key: string; name: string; email: string; type: 'Candidate' | 'Corporate'; country: string; txs: Txn[]; first: string; last: string; spend: number; purchases: number; refunds: number };
/* ---------------- exam performance (demonstration, NOT purchases) ---------------- */
export type ExamPerf = { examId: string; title: string; product: string; category: string; months: string[]; attempts: number[]; completedPct: number; avg: number[]; pass: number; minutes: number; rating: number; ratings: number; feedback: string[]; candidates: number };
/* ---------------- activity ---------------- */
export type FAct = { id: string; at: string; kind: 'purchase' | 'refund' | 'commission' | 'payout-req' | 'payout-paid' | 'adjustment' | 'dispute'; text: string; amount?: number; currency?: Cur; ref?: string };

/* ---------------- seed dataset shapes ---------------- */
/** `CURS` · vendor/finance/curs.json */
export type CursSeed = Cur[];
/** `PRD` · vendor/finance/prd.json */
export type PrdSeed = Record<string, string>;
/** `GRANS` · vendor/finance/grans.json */
export type GransSeed = { value: Gran; label: string }[];
/** `PRESETS` · vendor/finance/presets.json */
export type PresetsSeed = { value: string; label: string; }[];
/** `ILLUSTRATION` · vendor/finance/illustration.json */
export type IllustrationSeed = { gross: number; discounts: number; refunds: number; rate: number; };
/** `DESTINATIONS` · vendor/finance/destinations.json */
export type DestinationsSeed = Record<string, { id: string; method: PayoutMethod; currency: Cur; verified: boolean }[]>;
/** `REGION` · vendor/finance/region.json */
export type RegionSeed = Record<string, string>;
/** `EXAM_PERF` · vendor/finance/exam-perf.json */
export type ExamPerfSeed = Record<string, ExamPerf[]>;
