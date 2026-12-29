/* What can be done with a template request in its current state, by the person
   looking at it. This only decides what the screen offers: the backend checks
   permission, state and identity again on every request. */
import { ApiError } from '@/services/auth/apiClient';
import type { BlueprintApiStatus } from './kit';

export type SourceType = 'official' | 'customer_provided' | 'platform_reference' | 'unverified';
export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  official: 'Official document of the authority',
  customer_provided: 'Provided by an Academy or customer',
  platform_reference: 'Platform reference material',
  unverified: 'Other or not verified',
};

export const STATE_HELP: Record<BlueprintApiStatus, string> = {
  draft: 'Being prepared. Source documents can be added.',
  processing: 'Research is running. Nothing can be changed until it ends.',
  generated: 'A result is ready. It can be submitted for review.',
  under_review: 'Waiting for a reviewer who had no part in preparing it.',
  approved: 'Verified by an independent reviewer. This does not publish it.',
  rejected: 'The reviewer rejected it. Sources can be added before another attempt.',
  failed: 'Research did not finish. Earlier versions are unchanged, and sources can be added.',
  archived: 'No version is in use. Earlier versions stay here for reference.',
};

export type Viewer = { userId: string | undefined; permissions: readonly string[] };
type Request = { status: BlueprintApiStatus; sources?: unknown[]; sourcePolicy?: { processing: string; reason: string } };
type Version = { status: BlueprintApiStatus; preparedByUserIds?: string[] };

export const can = (v: Viewer, action: 'view' | 'create' | 'verify' | 'publish') => v.permissions.includes(`certification.template.${action}`);

/** The research button for this request, and why it can’t be used yet; null when there is nothing to run. */
export function researchAction(r: Request, viewer: Viewer): { path: 'start' | 'regenerate'; label: string; blocked?: string } | null {
  if (!can(viewer, 'create')) return null;
  const action = r.status === 'draft' ? { path: 'start', label: 'Start research' } as const
    : r.status === 'generated' ? { path: 'regenerate', label: 'Regenerate' } as const
    : r.status === 'failed' || r.status === 'rejected' ? { path: 'regenerate', label: 'Retry research' } as const
    : null;
  if (!action) return null;
  if (r.sourcePolicy && r.sourcePolicy.processing !== 'automated') return { ...action, blocked: r.sourcePolicy.reason };
  if (!r.sources?.length) return { ...action, blocked: 'Upload at least one source document first.' };
  return action;
}

export const canUpload = (r: Request, viewer: Viewer) => can(viewer, 'create') && ['draft', 'generated', 'rejected', 'failed'].includes(r.status);

export function versionActions(r: Request, v: Version, viewer: Viewer): { submit: boolean; review: boolean; archive: boolean; note?: string } {
  const idle = r.status !== 'processing';
  const prepared = !!viewer.userId && !!v.preparedByUserIds?.includes(viewer.userId);
  const reviewing = v.status === 'under_review';
  return {
    submit: idle && v.status === 'generated' && can(viewer, 'create'),
    review: idle && reviewing && can(viewer, 'verify') && !prepared,
    archive: idle && v.status === 'approved' && can(viewer, 'verify'),
    note: !reviewing ? undefined : prepared ? 'You prepared this version, so another reviewer must verify it.' : !can(viewer, 'verify') ? 'Waiting for a template reviewer.' : undefined,
  };
}

export const APPROVAL_CHECKS = [
  'I compared the domains and topics with the source documents.',
  'The weights are correct, and anything inferred or incomplete is acceptable.',
  'Each source document has the right type, and its use is permitted.',
  'I had no part in preparing this version.',
];

/** A refusal in words the person can act on. The backend’s own messages are already written for people. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.message.startsWith('Missing permission')) return 'Your role does not allow this action. Ask a Super Admin if you need it.';
    if (e.status >= 500 && e.status !== 503) return 'The server could not complete this. Nothing was changed; try again.';
    return e.message;
  }
  return 'The server could not be reached. Check your connection and try again.';
}
