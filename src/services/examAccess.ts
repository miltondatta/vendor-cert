/* VCS · Academy exam → candidate access. A published examination whose eligibility is "Free", "Available to all
   eligible candidates" or "Invitation-based access" becomes a free product candidates can open; invitation-based exams are unlisted and reached
   only through their invitation link. The token is derived from the exam id, so every published invitation exam has a link
   (including exams published before links existed) and the link stays the same across sessions. */
import type { Eligibility } from '@/types/vendorExaminations';

/** Candidates get the examination without buying a marketplace product. */
export const isDirectAccess = (mode: Eligibility['mode']) => mode === 'free' || mode === 'all' || mode === 'invite';
export const examProductId = (examId: string) => `p-exam-${examId.toLowerCase()}`;
export function inviteToken(examId: string): string {
  let h = 2166136261;
  for (const ch of `vcs-invite:${examId}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let g = 5381;
  for (const ch of `${examId}:vcs`) g = (Math.imul(g, 33) ^ ch.charCodeAt(0)) >>> 0;
  return `${(h >>> 0).toString(36)}${g.toString(36)}`;
}
export const invitePath = (examId: string) => `/candidate/explore/${examProductId(examId)}?invite=${inviteToken(examId)}`;
export const inviteUrl = (examId: string) => `${typeof location !== 'undefined' ? location.origin : ''}${invitePath(examId)}`;
