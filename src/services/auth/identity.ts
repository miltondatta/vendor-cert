/* Puts the signed-in account into the records the workspaces read "me" from.
   Business data is still sample data, and each workspace finds its current user inside it (an administrator, an
   Academy member, a corporate member, a candidate). After the data loads and before any workspace module does,
   those records take the real account's name and email, so every screen and log entry shows who is signed in.
   Only the in-memory copy changes; the saved sample collections are not rewritten. */
import type { Me } from '@/services/auth/AuthProvider';
import { nameParts, type Access } from '@/services/auth/access';
import { dataset } from '@/services/dataInitialization';
import { demo } from '@/services/demoStore';
import { CORPORATE_MEMBER_OF_PROFILE } from '@/features/corporate/profiles';

const OWNER_KEY = 'acct:current';
/** Screen state that belongs to one person. Everything else is shared by the workspace. */
const PERSONAL = ['cand:farah:', 'bridge:lastPurchase:farah', 'pub:', 'ven:orgId', 'ven:account'];
type Named = { first: string; last: string; email: string };

/** Sets the previous account's personal screen state aside and brings this account's back. */
function switchPersonalState(accountId: string) {
  const owner = demo.get(OWNER_KEY) as string | undefined;
  if (owner === accountId) return;
  const move = (from: string, to: string) => { for (const k of demo.keys(from)) { demo.set(to + k.slice(from.length), demo.get(k)); demo.delete(k); } };
  for (const p of PERSONAL) {
    move(p, `acct:${owner ?? 'before-sign-in'}:${p}`);
    move(`acct:${accountId}:${p}`, p);
  }
  demo.set(OWNER_KEY, accountId);
}

export function applyIdentity(me: Me, access: Access) {
  const { first, last, full } = nameParts(me);
  const mine: Named = { first, last, email: me.email };
  switchPersonalState(me.id);

  // A simulated loading or error state left over from the removed reviewer tools would have no control to clear it.
  for (const ns of ['pub:', 'adm:', 'ven:', 'corp:', 'cand:']) for (const k of demo.keys(ns)) if (k.endsWith(':dataMode')) demo.delete(k);

  Object.assign(dataset('platform/admin/admin'), { id: me.id, name: full, email: me.email, role: access.roles.admin ?? '' });
  Object.assign(dataset('candidate/farah'), mine, { country: '' });

  if (access.profiles.academy) {
    const userId = dataset('platform/personas/people').find((p) => p.ws.academy === access.profiles.academy)?.userId;
    const user = dataset('vendor/organization/global-users').find((u) => u.id === userId);
    if (user) Object.assign(user, mine);
  }

  const members = dataset('corporate/members');
  const profileMembers = Object.values(CORPORATE_MEMBER_OF_PROFILE);
  const memberId = access.profiles.corporate && CORPORATE_MEMBER_OF_PROFILE[access.profiles.corporate];
  const member = members.find((m) => m.id === memberId);
  if (member) Object.assign(member, mine);
  // The saved member list may still name whoever used this profile before.
  const saved = demo.get('corp:members') as typeof members | undefined;
  if (Array.isArray(saved)) {
    demo.set('corp:members', saved.map((m) => {
      const current = profileMembers.includes(m.id) ? members.find((x) => x.id === m.id) : undefined;
      return current ? { ...m, first: current.first, last: current.last, email: current.email } : m;
    }));
  }

  for (const key of ['cand:farah:profile', 'ven:account']) {
    const saved = demo.get(key) as object | undefined;
    if (saved) demo.set(key, { ...saved, ...mine });
  }
}
