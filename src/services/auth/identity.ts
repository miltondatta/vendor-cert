/* Puts the signed-in account into the records the workspaces read "me" from.
   Each workspace finds its current user inside its own records (an administrator, an Academy member, a corporate
   member, a candidate). The bundled data has no people or organizations, so after it loads and before any workspace
   module does, the records of the signed-in account are created here with its real name and email.
   Only the in-memory copy changes; the saved sample collections are not rewritten. */
import type { Me } from '@/services/auth/AuthProvider';
import { nameParts, type Access } from '@/services/auth/access';
import { dataset } from '@/services/dataInitialization';
import { demo } from '@/services/demoStore';
import { CORPORATE_MEMBER_OF_PROFILE } from '@/features/corporate/profiles';
import type { RoleId } from '@/types/corporate';

const OWNER_KEY = 'acct:current';
/** Screen state that belongs to one person. Everything else is shared by the workspace. */
const PERSONAL = ['cand:farah:', 'bridge:lastPurchase:farah', 'pub:', 'ven:orgId', 'ven:account'];
/** Academy workspace profile → the user and role it opens with. */
const ACADEMY_USER_OF_PROFILE: Record<string, [userId: string, roleId: string]> = {
  oliver: ['USR-10011', 'owner'], sophie: ['USR-10101', 'admin'], amara: ['USR-10004', 'exam-mgr'],
  elena: ['USR-10103', 'finance'], lucia: ['USR-10105', 'c-content-lead'], daniel: ['USR-10013', 'reviewer'],
};
const ACADEMY_ORG = 'ORG-2001';
const TODAY = '2026-12-18';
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

  const academyUser = access.profiles.academy ? ACADEMY_USER_OF_PROFILE[access.profiles.academy] : undefined;
  if (academyUser) {
    const [userId, roleId] = academyUser;
    const users = dataset('vendor/organization/global-users');
    const account = { ...mine, country: '', status: 'Active' as const, mfa: false, since: TODAY };
    const user = users.find((u) => u.id === userId);
    if (user) Object.assign(user, mine); else users.push({ id: userId, ...account });
    const orgs = dataset('vendor/organization/orgs');
    if (!orgs.some((o) => o.id === ACADEMY_ORG)) orgs.push({
      id: ACADEMY_ORG, name: 'My academy', legal: 'My academy', type: 'Training company', initials: 'MA', tone: 'bg-brand-dark text-white', banner: 'bg-nav', website: '', desc: '',
      industry: '', category: '', subcategory: null, domains: [], regNo: '', country: '', state: '', city: '', postal: '', address: '',
      contactName: full, contactEmail: me.email, contactPhone: '', supportEmail: '', publicDesc: '', specializations: [], experience: '', coverage: [], showPublicEmail: false,
      registered: TODAY, vstatus: 'Approved', appId: '',
    });
    const member = { id: `MBR-${userId.slice(4)}`, orgId: ACADEMY_ORG, userId, roleId, status: 'Active' as const, joined: TODAY, lastActive: null, title: '' };
    const list = dataset('vendor/organization/members');
    if (!list.some((m) => m.userId === userId)) list.push(member);
    // The saved member list may have been started by another account of this browser.
    const kept = demo.get('ven:members') as typeof list | undefined;
    if (Array.isArray(kept)) {
      if (!kept.some((m) => m.userId === userId && m.status === 'Active')) demo.set('ven:members', [...kept, member]);
      for (const m of kept) if (!users.some((u) => u.id === m.userId)) users.push({ ...account, id: m.userId, first: 'Team', last: 'member', email: '' });
    }
  }

  const members = dataset('corporate/members');
  const profileMembers = Object.values(CORPORATE_MEMBER_OF_PROFILE);
  const memberId = access.profiles.corporate && CORPORATE_MEMBER_OF_PROFILE[access.profiles.corporate];
  const member = members.find((m) => m.id === memberId);
  if (member) Object.assign(member, mine);
  else if (memberId) members.push({
    id: memberId, userId: 'USR-ME', ...mine, empId: '', deptId: '', title: '', managerId: null, location: '', roleId: access.profiles.corporate as RoleId,
    employment: 'Full-time', status: 'Active', joined: TODAY, invited: TODAY, lastActive: null,
  });
  // The saved member list may still name whoever used this profile before.
  const saved = demo.get('corp:members') as typeof members | undefined;
  if (Array.isArray(saved)) {
    const all = member || !memberId || saved.some((m) => m.id === memberId) ? saved : [...saved, members[members.length - 1]];
    demo.set('corp:members', all.map((m) => {
      const current = profileMembers.includes(m.id) ? members.find((x) => x.id === m.id) : undefined;
      return current ? { ...m, first: current.first, last: current.last, email: current.email } : m;
    }));
  }

  for (const key of ['cand:farah:profile', 'ven:account']) {
    const saved = demo.get(key) as object | undefined;
    if (saved) demo.set(key, { ...saved, ...mine });
  }
}
