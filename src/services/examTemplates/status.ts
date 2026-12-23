/* Status vocabulary of the template model. These values are calculated from the stored records, never stored
   themselves, so they cannot disagree with them. */
import { publishedVersionOf } from '@/services/blueprints/validation';
import type { BlueprintField, BlueprintStatus, CertificationBlueprint } from '@/types/certifications';

/* ---------------- disclosure of one official value ---------------- */
export type DisclosureStatus = 'officially_disclosed' | 'not_disclosed' | 'not_applicable' | 'requires_verification';

/** A missing field, and one recorded as "unknown", are both open questions: they never mean zero, "no" or "no limit". */
export function disclosureOf(f: BlueprintField<unknown> | undefined): DisclosureStatus {
  if (f?.state === 'known') return 'officially_disclosed';
  if (f?.state === 'not-disclosed') return 'not_disclosed';
  if (f?.state === 'not-applicable') return 'not_applicable';
  return 'requires_verification';
}

/* ---------------- verification of one official value ---------------- */
export type FieldVerification = 'verified' | 'unverified' | 'conflicting_sources' | 'not_disclosed' | 'requires_review';

export function fieldVerificationOf(f: BlueprintField<unknown> | undefined): FieldVerification {
  if (!f) return 'requires_review';
  if (f.verification === 'conflict' || (f.conflict && !f.conflict.resolvedAt)) return 'conflicting_sources';
  if (f.verification === 'rejected' || f.state === 'needs-verification') return 'requires_review';
  if (f.verification !== 'human-verified') return 'unverified';
  return f.state === 'not-disclosed' ? 'not_disclosed' : 'verified';
}

/* ---------------- template and version status ---------------- */
export type TemplateStatus = 'draft' | 'under_review' | 'approved' | 'published' | 'archived';
export type TemplateVersionStatus = TemplateStatus | 'rejected' | 'superseded';

const VERSION_STATUS: Record<BlueprintStatus, TemplateVersionStatus> = {
  Draft: 'draft', 'AI Research Completed': 'draft', 'Needs Review': 'under_review', Verified: 'approved', Published: 'published', Rejected: 'rejected', Superseded: 'superseded',
};
export const versionStatusOf = (s: BlueprintStatus): TemplateVersionStatus => VERSION_STATUS[s];

/** Archived, else published when a version is published, else the most advanced version still in progress. */
export function templateStatusOf(t: CertificationBlueprint): TemplateStatus {
  if (t.archivedAt) return 'archived';
  if (publishedVersionOf(t)) return 'published';
  const have = t.versions.map((v) => versionStatusOf(v.status));
  return (['approved', 'under_review'] as const).find((s) => have.includes(s)) ?? 'draft';
}
