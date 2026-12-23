/* Types for the corporate demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { IconName } from '@/components/icons';

export type OrgInfo = { id: string; name: string; legal: string; type: string; industry: string; country: string; website: string; email: string; phone: string; size: string; address: string; regNo: string; taxId: string; contact: string; designation: string; status: 'Active' | 'Pending verification' | 'New'; created: string; initials: string; logo: boolean; brandOnCertificates: boolean; brandInEmails: boolean };
/* ---------------- roles (organization-scoped; independent of Academy roles) ---------------- */
export type Perm = 'org.settings' | 'admins' | 'emp.view' | 'emp.manage' | 'dept.manage' | 'buy' | 'assign' | 'campaign' | 'monitor' | 'analytics' | 'reports' | 'fin.view' | 'fin.manage' | 'audit';
export type RoleId = 'owner' | 'admin' | 'hr' | 'training' | 'finance' | 'dept' | 'analyst' | 'employee' | 'readonly';
export type CRole = { id: RoleId; name: string; desc: string; perms: Perm[]; scoped?: boolean; icon: IconName };
/* ---------------- departments ---------------- */
export type Dept = { id: string; code: string; name: string; managerId: string | null; status: 'Active' | 'Archived'; created: string; desc: string };
/* ---------------- members (membership ≠ global identity) ---------------- */
export type Employment = 'Full-time' | 'Part-time' | 'Contractor' | 'On leave';
export type MStatus = 'Active' | 'Invited' | 'Deactivated';
export type Member = { id: string; userId: string | null; first: string; last: string; email: string; empId: string; deptId: string; title: string; managerId: string | null; location: string; roleId: RoleId; employment: Employment; status: MStatus; joined: string | null; invited: string; lastActive: string | null; accountSince?: string };
export type PayStatus = 'Paid' | 'Pending' | 'Failed';
export type COrder = { id: string; at: string; productId: string; qty: number; unit: number; subtotal: number; tax: number; total: number; status: PayStatus; method: string; txn: string; invoice: string; due?: string; buyer: string; window: string };
export type UStatus = 'Available' | 'Assigned' | 'In use' | 'Used' | 'Expired' | 'Awaiting payment';
export type Unit = { id: string; orderId: string; productId: string; version: { id: string; v: number }; status: UStatus; assignmentId: string | null; expires: string };
/* ---------------- assignments ---------------- */
export type AStatus = 'Not started' | 'In progress' | 'Completed' | 'Expired' | 'Revoked' | 'Awaiting acceptance';
export type Assignment = { id: string; unitId: string; memberId: string; productId: string; version: { id: string; v: number }; assigned: string; by: string; accessStart: string; accessEnd: string; deadline: string; attempts: number; notify: 'email-app' | 'app' | 'none'; instructions: string; status: AStatus; started?: string; completed?: string; score?: number; domains?: number[]; campaignId?: string; attemptId?: string; entId?: string };
export type AS = [string, string, AStatus, string, string, number | undefined, string | undefined, string | undefined];
/* ---------------- campaigns ---------------- */
export type CStatus = 'Planned' | 'Active' | 'Completed' | 'Archived';
export type Campaign = { id: string; name: string; desc: string; deptIds: string[]; group: string; productIds: string[]; start: string; end: string; objectives: string; managerId: string; reminders: 'weekly' | 'fortnightly' | 'before-deadline' | 'none'; status: CStatus; created: string; participants: string[] };
/* ---------------- activity & audit ---------------- */
export type Act = { id: string; at: string; actor: string; text: string; icon: IconName; tone: 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral'; kind: 'invite' | 'join' | 'purchase' | 'assign' | 'start' | 'complete' | 'report' | 'other'; memberId?: string };
export type Audit = { id: string; at: string; actor: string; action: string; target: string; result: 'Success' | 'Denied' | 'Failed'; ip: string };
/* ---------------- reports ---------------- */
export type ReportId = 'directory' | 'dept' | 'assign' | 'complete' | 'perf' | 'ready' | 'campaign' | 'purchase' | 'util' | 'analytics';

/* ---------------- seed dataset shapes ---------------- */
/** `ORG_TYPES` · corporate/org-types.json */
export type OrgTypesSeed = string[];
/** `ORG_SIZES` · corporate/org-sizes.json */
export type OrgSizesSeed = string[];
/** `CORP_INDUSTRIES` · corporate/corp-industries.json */
export type CorpIndustriesSeed = string[];
/** `PERM_LABEL` · corporate/perm-label.json */
export type PermLabelSeed = Record<Perm, string>;
/** `CROLES` · corporate/croles.json */
export type CrolesSeed = CRole[];
/** `DEPTS0` · corporate/depts.json */
export type DeptsSeed = Dept[];
/** `MEMBERS0` · corporate/members.json */
export type MembersSeed = Member[];
/** `KNOWN_ACCOUNTS` · corporate/known-accounts.json */
export type KnownAccountsSeed = { email: string; name: string; userId: string; since: string }[];
/** `ORDERS0` · corporate/orders.json */
export type OrdersSeed = COrder[];
/** `CAMPAIGNS0` · corporate/campaigns.json */
export type CampaignsSeed = Campaign[];
/** `ACTS0` · corporate/acts.json */
export type ActsSeed = Act[];
/** `AUDIT0` · corporate/audit.json */
export type AuditSeed = Audit[];
/** `SESSIONS` · corporate/sessions.json */
export type SessionsSeed = { id: string; device: string; at: string; current: boolean; }[];
/** `LOGINS` · corporate/logins.json */
export type LoginsSeed = { at: string; where: string; ok: boolean; }[];
/** `REPORTS` · corporate/reports.json */
export type ReportsSeed = { id: ReportId; name: string; desc: string; icon: IconName; perm: Perm[]; personal: boolean }[];
/** `NOTIF_SETTINGS0` · corporate/notif-settings.json */
export type NotifSettingsSeed = { key: string; label: string; desc: string; email: boolean; app: boolean; }[];
/** `CSV_HEADERS` · corporate/csv-headers.json */
export type CsvHeadersSeed = string[];
/** `CSV_ROWS` · corporate/csv-rows.json */
export type CsvRowsSeed = string[][];
/** `MONTHS` · corporate/months.json */
export type MonthsSeed = string[];
