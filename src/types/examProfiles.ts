/* Types for the examProfiles demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { Rules, Scoring } from '@/types/vendorExaminations';
import type { QType } from '@/types/vendorQuestions';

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
  /** Shown only in the answer review after submission: the Academy's justification, sources and model answers. */
  explanation?: string; references?: string[]; keyText?: string[]; expected?: string;
};
export type Profile = { id: 'cma' | 'idp' | 'aml' | (string & {}); productId: string; /** Academy examination version delivered. */ version?: number; entId: string; label: string; scoring: Pick<Scoring, 'negative' | 'penalty' | 'partial' | 'msq'>; policy: Policy; authored: Item[]; sectionNotes: string[]; prior?: { upTo: number; credit: number[] } };
export type Q = Item & { section: number };
export type Resp = number | number[] | boolean | string[] | string | Record<string, string> | null;

/* ---------------- seed dataset shapes ---------------- */
/** `PROFILES` · examination/profiles.json */
export type ProfilesSeed = Profile[];
/** `NAV_TEXT` · examination/nav-text.json */
export type NavTextSeed = Record<Policy['navigation'], string>;
