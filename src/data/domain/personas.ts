/* VCS Interactive Prototype · simulated identities.
   One account per person; a person can hold several memberships (workspaces). The ids on the right are the personas the
   approved milestone hosts already use, so each workspace shows that person's own data. Nothing here is authentication. */
/* Milestone 3: sample records are loaded from src/data/seed/platform/personas/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Person, PersonId, RoleEntry, WsId } from '@/types/personas';
export type * from '@/types/personas';
export const PEOPLE: Person[] = dataset('platform/personas/people');
export const personOf = (id: PersonId) => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];
export const ROLES: RoleEntry[] = dataset('platform/personas/roles');

export const WS_LABEL: Record<WsId, string> = dataset('platform/personas/ws-label');
export const WS_ICON = dataset('platform/personas/ws-icon');
/** Workspaces the person may open (public marketplace is open to everyone). */
export const workspacesOf = (p: Person): WsId[] => ['public', ...(['admin', 'academy', 'candidate', 'corporate'] as const).filter((w) => p.ws[w])];
export const orgLabel = (w: WsId) => (w === 'academy' ? 'Northwind Certification Co.' : w === 'corporate' ? 'Harbor Logistics Group' : w === 'admin' ? 'VCS Platform' : '');

/** Host persona → person (used when a reviewer jump inside a host needs a different role). */
export const personByHost = (w: Exclude<WsId, 'public'>, hostPersona: string): PersonId | undefined =>
  w === 'corporate' && hostPersona === 'amara' ? 'amara' : PEOPLE.find((p) => p.ws[w] === hostPersona)?.id;
