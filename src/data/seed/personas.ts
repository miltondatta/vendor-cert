/* VCS Interactive Prototype · simulated identities.
   One account per person; a person can hold several memberships (workspaces). The ids on the right are the personas the
   approved milestone hosts already use, so each workspace shows that person's own data. Nothing here is authentication. */
export type WsId = 'public' | 'admin' | 'vendor' | 'candidate' | 'corporate';
export type PersonId =
  | 'visitor' | 'farida'
  | 'oliver' | 'amara' | 'lucia' | 'daniel' | 'elena' | 'sophie' | 'tomasz'
  | 'pieter' | 'ravi' | 'lotte' | 'sanne' | 'willem' | 'marloes' | 'emma' | 'hendrik' | 'farah';

export type Person = {
  id: PersonId; name: string; email: string; userId?: string;
  /** Host persona per workspace the person belongs to (vendor: M11 persona, corporate: M14 persona, candidate: M12/M13 candidate). */
  ws: Partial<Record<Exclude<WsId, 'public'>, string>>;
  home: WsId;
};

export const PEOPLE: Person[] = [
  { id: 'visitor', name: 'Public visitor', email: '', ws: {}, home: 'public' },
  { id: 'farida', name: 'Farida Rahman', email: 'farida.rahman@vcs.example', userId: 'USR-10002', ws: { admin: 'admin' }, home: 'admin' },
  { id: 'oliver', name: 'Oliver Whitfield', email: 'oliver.whitfield@northwind-cert.example', userId: 'USR-10011', ws: { vendor: 'oliver' }, home: 'vendor' },
  { id: 'amara', name: 'Amara Okafor', email: 'amara.okafor@example.com', userId: 'USR-10004', ws: { candidate: 'amara', vendor: 'amara' }, home: 'candidate' },
  { id: 'lucia', name: 'Lucía Romero', email: 'lucia.romero@northwind-cert.example', userId: 'USR-10105', ws: { vendor: 'lucia' }, home: 'vendor' },
  { id: 'daniel', name: 'Daniel Mensah', email: 'daniel.mensah@northwind-cert.example', userId: 'USR-10013', ws: { vendor: 'daniel' }, home: 'vendor' },
  { id: 'elena', name: 'Elena Petrova', email: 'elena.petrova@northwind-cert.example', userId: 'USR-10103', ws: { vendor: 'elena' }, home: 'vendor' },
  { id: 'sophie', name: 'Sophie Laurent', email: 'sophie.laurent@northwind-cert.example', userId: 'USR-10101', ws: { vendor: 'sophie' }, home: 'vendor' },
  { id: 'tomasz', name: 'Tomasz Nowak', email: 'tomasz.nowak@northwind-cert.example', userId: 'USR-10104', ws: { vendor: 'tomasz' }, home: 'vendor' },
  { id: 'pieter', name: 'Pieter de Vries', email: 'pieter.devries@harbor-logistics.example', userId: 'USR-10040', ws: { corporate: 'owner' }, home: 'corporate' },
  { id: 'ravi', name: 'Ravi Menon', email: 'ravi.menon@harbor-logistics.example', ws: { corporate: 'admin' }, home: 'corporate' },
  { id: 'lotte', name: 'Lotte Mulder', email: 'lotte.mulder@harbor-logistics.example', ws: { corporate: 'training' }, home: 'corporate' },
  { id: 'sanne', name: 'Sanne Visser', email: 'sanne.visser@harbor-logistics.example', userId: 'USR-10301', ws: { corporate: 'finance' }, home: 'corporate' },
  { id: 'willem', name: 'Willem de Groot', email: 'willem.degroot@harbor-logistics.example', ws: { corporate: 'dept' }, home: 'corporate' },
  { id: 'marloes', name: 'Marloes Kuipers', email: 'marloes.kuipers@harbor-logistics.example', ws: { corporate: 'hr' }, home: 'corporate' },
  { id: 'emma', name: 'Emma de Wit', email: 'emma.dewit@harbor-logistics.example', ws: { corporate: 'analyst' }, home: 'corporate' },
  { id: 'hendrik', name: 'Hendrik Vos', email: 'hendrik.vos@harbor-logistics.example', ws: { corporate: 'readonly' }, home: 'corporate' },
  { id: 'farah', name: 'Farah Siddiqui', email: 'farah.siddiqui@example.com', userId: 'USR-10240', ws: { corporate: 'employee', candidate: 'farah' }, home: 'candidate' },
];
export const personOf = (id: PersonId) => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];

/** Entries of the "Prototype Persona – Simulated User" selector: a role entry point = person + workspace. */
export type RoleEntry = { key: string; label: string; role: string; person: PersonId; ws: WsId; group: 'Main personas' | 'More personas' };
export const ROLES: RoleEntry[] = [
  { key: 'visitor', label: 'Public Visitor', role: 'Not signed in', person: 'visitor', ws: 'public', group: 'Main personas' },
  { key: 'admin', label: 'Platform Administrator', role: 'Farida Rahman', person: 'farida', ws: 'admin', group: 'Main personas' },
  { key: 'v-owner', label: 'Vendor Owner', role: 'Oliver Whitfield · Northwind', person: 'oliver', ws: 'vendor', group: 'Main personas' },
  { key: 'v-exam', label: 'Vendor Exam Manager', role: 'Amara Okafor · Northwind', person: 'amara', ws: 'vendor', group: 'Main personas' },
  { key: 'v-author', label: 'Vendor Question Author', role: 'Lucía Romero · Content Lead', person: 'lucia', ws: 'vendor', group: 'Main personas' },
  { key: 'v-review', label: 'Vendor Reviewer', role: 'Daniel Mensah · Question Reviewer', person: 'daniel', ws: 'vendor', group: 'Main personas' },
  { key: 'v-finance', label: 'Vendor Finance Manager', role: 'Elena Petrova · Northwind', person: 'elena', ws: 'vendor', group: 'Main personas' },
  { key: 'cand', label: 'Candidate', role: 'Amara Okafor', person: 'amara', ws: 'candidate', group: 'Main personas' },
  { key: 'c-owner', label: 'Corporate Owner', role: 'Pieter de Vries · Harbor Logistics', person: 'pieter', ws: 'corporate', group: 'Main personas' },
  { key: 'c-admin', label: 'Corporate Admin', role: 'Ravi Menon · Harbor Logistics', person: 'ravi', ws: 'corporate', group: 'Main personas' },
  { key: 'c-emp', label: 'Corporate Employee', role: 'Farah Siddiqui · Harbor Logistics', person: 'farah', ws: 'corporate', group: 'Main personas' },
  { key: 'cand-new', label: 'New Candidate', role: 'Farah Siddiqui (own candidate workspace)', person: 'farah', ws: 'candidate', group: 'More personas' },
  { key: 'v-admin', label: 'Vendor Admin', role: 'Sophie Laurent · Northwind', person: 'sophie', ws: 'vendor', group: 'More personas' },
  { key: 'v-analyst', label: 'Vendor Analyst', role: 'Tomasz Nowak · Northwind', person: 'tomasz', ws: 'vendor', group: 'More personas' },
  { key: 'c-training', label: 'Corporate Training Manager', role: 'Lotte Mulder', person: 'lotte', ws: 'corporate', group: 'More personas' },
  { key: 'c-finance', label: 'Corporate Finance Manager', role: 'Sanne Visser', person: 'sanne', ws: 'corporate', group: 'More personas' },
  { key: 'c-hr', label: 'Corporate HR Manager', role: 'Marloes Kuipers', person: 'marloes', ws: 'corporate', group: 'More personas' },
  { key: 'c-dept', label: 'Department Manager', role: 'Willem de Groot · Operations', person: 'willem', ws: 'corporate', group: 'More personas' },
  { key: 'c-analyst', label: 'Corporate Analyst', role: 'Emma de Wit', person: 'emma', ws: 'corporate', group: 'More personas' },
  { key: 'c-readonly', label: 'Corporate Read-only', role: 'Hendrik Vos', person: 'hendrik', ws: 'corporate', group: 'More personas' },
];

export const WS_LABEL: Record<WsId, string> = { public: 'Public Marketplace', admin: 'Platform Admin', vendor: 'Vendor Workspace', candidate: 'Candidate Workspace', corporate: 'Corporate Workspace' };
export const WS_ICON = { public: 'store', admin: 'shield', vendor: 'building', candidate: 'user', corporate: 'briefcase' } as const;
/** Workspaces the person may open (public marketplace is open to everyone). */
export const workspacesOf = (p: Person): WsId[] => ['public', ...(['admin', 'vendor', 'candidate', 'corporate'] as const).filter((w) => p.ws[w])];
export const orgLabel = (w: WsId) => (w === 'vendor' ? 'Northwind Certification Co.' : w === 'corporate' ? 'Harbor Logistics Group' : w === 'admin' ? 'VCS Platform' : '');

/** Host persona → person (used when a reviewer jump inside a host needs a different role). */
export const personByHost = (w: Exclude<WsId, 'public'>, hostPersona: string): PersonId | undefined =>
  w === 'corporate' && hostPersona === 'amara' ? 'amara' : PEOPLE.find((p) => p.ws[w] === hostPersona)?.id;
