/* VCS · M13 · Attempt session state (prototype only). In production the attempt, timer and responses live on the server. */
import { createContext, useContext } from 'react';
import { productAt, sectionCounts, type Attempt, type Entitlement } from '@/data/domain/candidate';
import { PROFILES, creditOf, isAnswered, questionsOf, type Profile, type Q, type Resp } from '@/data/domain/examProfiles';

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'offline' | 'reconnecting' | 'syncing' | 'pending';
export type Stage = 'processing' | 'received' | 'auto' | 'manual' | 'completed' | 'failed';
export type Session = {
  entId: string; attemptId: string; n: number; profileId: Profile['id'];
  total: number; remaining: number; elapsed: number; startedAt: string;
  answers: Record<number, Resp>; visited: number[]; flags: number[];
  current: number; section: number; lockedUpTo: number;
  save: SaveState; saveSeq: number; lastSaved: string | null; pending: number[];
  net: 'online' | 'offline'; failNext: boolean; syncFail: boolean; slow: boolean; lossSeen: boolean;
  status: 'active' | 'expired' | 'submitted'; onBreak: number | null; breakUsed: boolean;
  submittedAt?: string; auto?: boolean; stage?: Stage; stageFail?: boolean; manualScores?: Record<number, number>;
  awaySec?: number;
};
export type ExCtxT = { sessions: Record<string, Session>; setS: (entId: string, f: (s: Session) => Session) => void; putS: (s: Session) => void };
export const ExCtx = createContext<ExCtxT | null>(null);
export const useEx = () => useContext(ExCtx)!;

export const profileOf = (s: Session) => PROFILES.find((p) => p.id === s.profileId)!;
const pad = (n: number) => String(n).padStart(2, '0');
export const addSec = (iso: string, sec: number) => { const d = new Date(`${iso.length === 16 ? `${iso}:00` : iso}Z`); d.setUTCSeconds(d.getUTCSeconds() + Math.round(sec)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
/** Simulated wall-clock for the attempt: start time + seconds elapsed in the prototype. */
export const clockOf = (s: Session) => addSec(s.startedAt, s.elapsed);
export const hms = (iso?: string | null) => (iso ? iso.slice(11, 19) : '—');

const cache: Record<string, Q[]> = {};
export const qsOf = (s: Session) => (cache[s.profileId] ??= questionsOf(profileOf(s)));

/** Questions answered in an earlier session of a resumed attempt are locked and count as answered. */
export const answered = (s: Session, q: Q) => (profileOf(s).prior && q.n <= profileOf(s).prior!.upTo) || isAnswered(q, s.answers[q.n]);

export function newSession(pr: Profile, ent: Entitlement, att: Attempt): Session {
  const p = productAt(pr.productId, pr.version); const total = p.duration * 60; const prior = pr.prior;
  const resumed = att.minutes > 0 && prior;
  const visited = resumed ? Array.from({ length: prior!.upTo }, (_, i) => i + 1) : [];
  const first = resumed ? prior!.upTo + 1 : 1;
  const counts = sectionCounts(p); let acc = 0; let section = 0; for (let i = 0; i < counts.length; i++) { acc += counts[i]; if (first <= acc) { section = i; break; } }
  return {
    entId: ent.id, attemptId: att.id, n: att.n, profileId: pr.id, total, remaining: total - att.minutes * 60, elapsed: att.minutes * 60, startedAt: att.started,
    answers: {}, visited: [...visited, first], flags: [], current: first, section, lockedUpTo: resumed ? prior!.upTo : 0,
    save: resumed ? 'saved' : 'idle', saveSeq: 0, lastSaved: resumed ? addSec(att.started, att.minutes * 60) : null, pending: [],
    net: 'online', failNext: false, syncFail: false, slow: false, lossSeen: false, status: 'active', onBreak: null, breakUsed: false,
  };
}

/** Attempt references are unique across the candidate's exams, so a result link always opens the right one. */
export function newAttemptId(ents: Entitlement[], n: number): string {
  const used = new Set(ents.flatMap((e) => e.history.map((a) => a.id))); let k = 73100 + n;
  while (used.has(`ATT-${k}`)) k++;
  return `ATT-${k}`;
}

/** Whether the candidate may open a question, and why not. */
export function canGo(s: Session, q: Q): { ok: boolean; why: string } {
  const pol = profileOf(s).policy;
  if (s.status !== 'active') return { ok: false, why: 'The attempt is closed.' };
  if (q.n === s.current) return { ok: true, why: '' };
  if (pol.navigation === 'linear') return q.n < s.current ? { ok: false, why: 'Locked — this exam doesn’t allow returning to earlier questions.' } : { ok: false, why: 'Questions appear in order. Use Next to continue.' };
  if (pol.navigation === 'section') return q.section === s.section ? { ok: true, why: '' } : q.section < s.section ? { ok: false, why: 'Locked — you’ve finished this section.' } : { ok: false, why: 'Finish the current section to unlock this one.' };
  return { ok: true, why: '' };
}
export function canEdit(s: Session, q: Q) {
  if (s.status !== 'active' || s.onBreak != null) return false;
  if (profileOf(s).prior && q.n <= profileOf(s).prior!.upTo) return false;
  if (q.n <= s.lockedUpTo) return false;
  return canGo(s, q).ok;
}

/** Converts the finished session into the Milestone 12 attempt record (credit per section; manual items need review first). */
export function toAttempt(s: Session, base: Attempt): Attempt {
  const pr = profileOf(s); const p = productAt(pr.productId, pr.version); const qs = qsOf(s); const counts = sectionCounts(p);
  const credit = counts.map((_, i) => (pr.prior ? pr.prior.credit[i] : 0));
  let answeredN = pr.prior ? pr.prior.upTo : 0; let pendingManual = false;
  for (const q of qs) {
    if (pr.prior && q.n <= pr.prior.upTo) continue;
    if (isAnswered(q, s.answers[q.n])) answeredN++;
    const c = creditOf(q, s.answers[q.n], pr.scoring);
    if (c == null) { if (!isAnswered(q, s.answers[q.n])) continue; const m = s.manualScores?.[q.n]; if (m == null) pendingManual = true; else credit[q.section] += m; }
    else credit[q.section] += c;
  }
  const review: Attempt['review'] = s.stage === 'failed' ? 'failed' : pendingManual ? 'pending' : undefined;
  return { ...base, status: 'Submitted', submitted: (s.submittedAt ?? clockOf(s)).slice(0, 16), minutes: Math.round((s.total - Math.max(0, s.remaining)) / 60), answered: answeredN, correct: credit.map((c) => Math.round(c * 10) / 10), review, responses: s.answers, marked: s.manualScores };
}
export const hasManual = (s: Session) => qsOf(s).some((q) => q.manual && isAnswered(q, s.answers[q.n]));
