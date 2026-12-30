/* What a person may do with a template version, and why not. This only decides what the screen offers: the backend
   checks permission, state and identity again on every request. */
import { can, type Viewer } from '@/features/admin/blueprints/workflow';
import type { Readiness, TplVersionStatus } from './kit';

export type TplAction = 'submit' | 'verify' | 'request-changes' | 'reject' | 'publish' | 'return' | 'suspend' | 'reinstate' | 'retire' | 'new-version' | 'archive' | 'restore';
export type OfferedAction = { action: TplAction; /** Shown, but not usable yet, for this reason. */ blocked?: string };

const NOT_REVIEWER = 'You worked on this version, so another reviewer must decide on it.';
const NOT_PUBLISHER = 'You worked on or verified this version, so another publisher must do this.';

export const isEditable = (templateStatus: string, status: TplVersionStatus, viewer: Viewer) =>
  templateStatus === 'active' && (status === 'draft' || status === 'changes_requested') && can(viewer, 'create');

export function actionsFor(template: { status: string; versions: { status: TplVersionStatus }[] }, status: TplVersionStatus, readiness: Readiness | null, viewer: Viewer): OfferedAction[] {
  const publisher = can(viewer, 'publish');
  if (template.status === 'archived') return publisher ? [{ action: 'restore' }] : [];
  const out: OfferedAction[] = [];
  const add = (action: TplAction, blocked?: string | false) => out.push(blocked ? { action, blocked } : { action });
  const g = readiness?.governance;
  const pending = !readiness ? 'Checking what this version needs…' : readiness.blockers.length > 0 && 'Resolve the points listed above first.';

  if (status === 'draft' && can(viewer, 'create')) add('submit', pending);
  if (status === 'in_review' && can(viewer, 'verify')) {
    const conflict = g && !g.youMayReview && NOT_REVIEWER;
    add('verify', conflict || pending);
    add('request-changes', conflict);
    add('reject', conflict);
  }
  if (publisher) {
    const conflict = g && !g.youMayPublish && NOT_PUBLISHER;
    if (status === 'verified') { add('publish', conflict || pending); add('return', g && !g.youMayReview && NOT_REVIEWER); }
    if (status === 'published') add('suspend');
    if (status === 'suspended') add('reinstate', conflict);
    if (['published', 'suspended', 'superseded'].includes(status)) add('retire');
  }
  if (can(viewer, 'create') && !['draft', 'in_review', 'changes_requested'].includes(status)) add('new-version');
  if (publisher && !template.versions.some((v) => ['in_review', 'verified', 'published', 'suspended'].includes(v.status))) add('archive');
  return out;
}
