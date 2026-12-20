/* VCS · Milestone 3 — ILLUSTRATIVE identity sample data. All people and organizations are fictional.
   In production every membership, role and status below is returned by the VCS backend; the UI never decides access. */
/* Milestone 3: sample records are loaded from src/data/seed/platform/identity/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Invitation, MemberStatus, Membership, Persona, VendorApp, VendorDraft } from '@/types/authentication';
export type * from '@/types/authentication';export const PERSONAS: { id: Persona; label: string; hint: string }[] = dataset('platform/identity/personas');

export const ME = dataset('platform/identity/me');

/** Masks an email for display: a••••••r@example.com */
export const maskEmail = (e: string) => {
  const [u, d] = e.split('@');
  if (!d) return e;
  return `${u[0]}${'•'.repeat(Math.max(2, Math.min(6, u.length - 2)))}${u.length > 2 ? u[u.length - 1] : ''}@${d}`;
};

export const MEMBERSHIPS: Record<Persona, Membership[]> = dataset('platform/identity/memberships');

export const INVITES: Record<Persona, Invitation[]> = dataset('platform/identity/invites');
export const SAMPLE_INVITE = INVITES.multi[0];

export const SESSIONS = dataset('platform/identity/sessions');

export const COUNTRIES = dataset('platform/identity/countries');
export const TIMEZONES = dataset('platform/identity/timezones');
export const PROFESSIONS = dataset('platform/identity/professions');
export const OBJECTIVES = dataset('platform/identity/objectives');export const EMPTY_DRAFT: VendorDraft = dataset('platform/identity/empty-draft');
export const SAMPLE_DRAFT: VendorDraft = dataset('platform/identity/sample-draft');export const ORG_TYPES = dataset('platform/identity/org-types');
export const ORG_SIZES = dataset('platform/identity/org-sizes');
export const CONTENT_LANGS = dataset('platform/identity/content-langs');
