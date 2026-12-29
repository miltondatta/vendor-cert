/* Members, invitations and ownership of one Academy or Corporate organization: the shapes and calls of the
   backend's /team endpoints. Everything here is real data; every action is decided again by the backend. */
import { useCallback, useEffect, useState } from 'react';
import type { IconName } from '@/components/icons';
import type { Tone } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiDelete, apiPatch, apiPost } from '@/services/auth/apiClient';
import type { IdentityProviderOutcome } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';

export type OrgKind = 'academy' | 'corporate';
export type MyOrganization = { type: OrgKind; id: string; name: string; roles: string[] };
export type MemberStatus = 'active' | 'suspended' | 'deactivated' | 'invited' | 'removed';
export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';
export type Member = {
  membershipId: string; userId: string; name: string; email: string; title: string | null; status: MemberStatus; accountActive: boolean;
  roles: { id: string; name: string }[]; provisioning: { status: 'not_required' | 'pending' | 'confirmed'; failedAttempts: number };
  statusReason: string | null; addedBy: string | null; updatedBy: string | null; createdAt: string; updatedAt: string; activatedAt: string | null; deactivatedAt: string | null;
  /** Whether the signed-in person may act on this member. */
  manageable: boolean;
};
export type Invitation = { userId: string; name: string | null; email: string; roles: string[]; status: InvitationStatus; invitedBy: string | null; createdAt: string; expiresAt: string | null; sentAt: string | null; sendCount: number };
export type RoleCatalogue = {
  roles: { id: string; name: string; isOwner: boolean; permissions: string[]; grantable: boolean }[];
  permissions: { id: string; label: string; category: string }[]; callerRoles: string[];
};
export type HistoryEntry = { id: string; at: string; action: string; actor: string | null; result: string; reason: string | null; previous: Record<string, unknown> | null; next: Record<string, unknown> | null };
export type Transfer = { id: string; organization: { type: OrgKind; id: string; name: string }; from: { id: string; name: string }; to: { id: string; name: string }; status: string; reason: string | null; createdAt: string; expiresAt: string; failedAttempts: number };
export type PendingInvitation = { id: string; organizationName: string; roles: string[]; invitedBy: string | null; expiresAt: string | null };
export type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
export type MemberChange = { member: Member; identityProvider: IdentityProviderOutcome };

export const MEMBER_STATUS: Record<MemberStatus, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'success' }, suspended: { label: 'Suspended', tone: 'error' }, deactivated: { label: 'Deactivated', tone: 'neutral' },
  invited: { label: 'Invited', tone: 'warning' }, removed: { label: 'Removed', tone: 'neutral' },
};
export const INVITATION_STATUS: Record<InvitationStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'warning' }, accepted: { label: 'Accepted', tone: 'success' }, expired: { label: 'Expired', tone: 'neutral' }, revoked: { label: 'Revoked', tone: 'neutral' },
};

export type StatusAction = 'suspend' | 'reactivate' | 'deactivate' | 'remove';
export const STATUS_ACTIONS: Record<StatusAction, { label: string; icon: IconName; tone: 'error' | 'warning' | 'success'; danger?: boolean; from: MemberStatus[]; question: string; done: string; consequences: string[] }> = {
  suspend: { label: 'Suspend', icon: 'lock', tone: 'error', danger: true, from: ['active'], question: 'Suspend this membership?', done: 'Membership suspended', consequences: ['The person loses access to this organization at once.', 'Their VCS account and other organizations are not affected.', 'The role is kept and returns when you reactivate them.'] },
  deactivate: { label: 'Deactivate', icon: 'x-circle', tone: 'warning', from: ['active', 'suspended'], question: 'Deactivate this membership?', done: 'Membership deactivated', consequences: ['Use this for someone who is away for a long time.', 'They lose access to this organization at once; you can reactivate them later.', 'Their VCS account and other organizations are not affected.'] },
  reactivate: { label: 'Reactivate', icon: 'refresh', tone: 'success', from: ['suspended', 'deactivated'], question: 'Reactivate this membership?', done: 'Membership reactivated', consequences: ['The person can work in this organization again, with the role they had.'] },
  remove: { label: 'Remove from organization', icon: 'trash', tone: 'error', danger: true, from: ['active', 'suspended', 'deactivated'], question: 'Remove this person?', done: 'Member removed', consequences: ['The membership ends and the role is taken away at once.', 'Their VCS account, certificates and other organizations are kept.', 'To bring them back, you invite them again.'] },
};

/** Which organization of this kind is open. Kept per browser tab; most people only have one. */
export function useOrganization(kind: OrgKind) {
  const mine = useApi<MyOrganization[]>('/me/organizations');
  const key = `vcs:organization:${kind}`;
  const [chosen, setChosen] = useState(() => { try { return sessionStorage.getItem(key); } catch { return null; } });
  const choices = (mine.data ?? []).filter((o) => o.type === kind);
  const choose = (id: string) => { setChosen(id); try { sessionStorage.setItem(key, id); } catch { /* only the choice is lost */ } };
  return { ...mine, choices, organization: choices.find((o) => o.id === chosen) ?? choices[0] ?? null, choose };
}

export const teamPath = (o: MyOrganization) => (o.type === 'academy' ? `/academies/${o.id}/team` : `/corporate/${o.id}/team`);

/** Changes something. Rejects with the backend's own message. */
export function useSend() {
  const { user } = useRealAuth();
  return useCallback(<T,>(method: 'post' | 'patch' | 'delete', path: string, body?: unknown): Promise<T> => {
    if (!user) return Promise.reject(new Error('Sign in again to continue.'));
    return { post: apiPost, patch: apiPatch, delete: apiDelete }[method]<T>(path, user.access_token, body);
  }, [user]);
}

/** Wording for organization administrators: whether the change has taken effect, not how. */
export const accessNote = (outcome: IdentityProviderOutcome) =>
  outcome === 'pending' ? { tone: 'warning' as const, body: 'Any access that was taken away is already gone. New access starts as soon as the sign-in service confirms it; VCS keeps retrying.' } : { tone: 'success' as const, body: undefined };

export function useDebounced<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return settled;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'The action could not be completed.');
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
