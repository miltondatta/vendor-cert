/* Types for the personas demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */

export type WsId = 'public' | 'admin' | 'academy' | 'candidate' | 'corporate';
export type PersonId =
  | 'visitor' | 'farida'
  | 'oliver' | 'amara' | 'lucia' | 'daniel' | 'elena' | 'sophie' | 'tomasz'
  | 'pieter' | 'ravi' | 'lotte' | 'sanne' | 'willem' | 'marloes' | 'emma' | 'hendrik' | 'farah';
export type Person = {
  id: PersonId; name: string; email: string; userId?: string;
  /** Host persona per workspace the person belongs to (Academy: M11 persona, corporate: M14 persona, candidate: M12/M13 candidate). */
  ws: Partial<Record<Exclude<WsId, 'public'>, string>>;
  home: WsId;
};
/** Entries of the "Prototype Persona – Simulated User" selector: a role entry point = person + workspace. */
export type RoleEntry = { key: string; label: string; role: string; person: PersonId; ws: WsId; group: 'Main personas' | 'More personas' };

/* ---------------- seed dataset shapes ---------------- */
/** `PEOPLE` · platform/personas/people.json */
export type PeopleSeed = Person[];
/** `ROLES` · platform/personas/roles.json */
export type RolesSeed = RoleEntry[];
/** `WS_LABEL` · platform/personas/ws-label.json */
export type WsLabelSeed = Record<WsId, string>;
/** `WS_ICON` · platform/personas/ws-icon.json */
export type WsIconSeed = { readonly public: 'store'; readonly admin: 'shield'; readonly academy: 'building'; readonly candidate: 'user'; readonly corporate: 'briefcase'; };
