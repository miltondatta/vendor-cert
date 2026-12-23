/* Types for the adminOperations demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { IconName } from '@/components/icons';
import type { AdminUser, Org } from '@/types/admin';

/* ================= Module A — Academy applications ================= */
export type AppStatus = 'Pending review' | 'Under review' | 'More information required' | 'Approved' | 'Rejected';
export type Priority = 'Normal' | 'High' | 'Urgent';
export type DocStatus = 'Verified' | 'Pending check' | 'Missing' | 'Needs replacement';
export type AppDoc = { id: string; name: string; category: string; uploaded: string | null; status: DocStatus; pages: number; size?: string };
export type CheckKey = 'identity' | 'registration' | 'contact' | 'website' | 'documents' | 'industry' | 'profile';
export type AppEvent = { id: string; at: string; actor: string; kind: 'submitted' | 'assigned' | 'documents' | 'info-request' | 'academy-response' | 'status' | 'decision' | 'note'; text: string; detail?: string };
export type AppNote = { id: string; at: string; author: string; text: string };
export type Application = {
  id: string; orgId: string; industry: string; category: string; country: string; applicantId: string; submitted: string;
  reviewer: string | null; status: AppStatus; priority: Priority; deadline: string | null; decided?: string;
  description: string; operating: string[]; services: string[]; experience: string; targets: string[]; proposed: string[];
  docs: AppDoc[]; checklist: Record<CheckKey, boolean>; notes: AppNote[]; history: AppEvent[]; infoRequest?: { items: string[]; due: string; message: string };
};
export type Seed = Pick<Application, 'id' | 'orgId' | 'submitted' | 'reviewer' | 'status' | 'priority' | 'deadline'> & Partial<Application>;
/* ================= Module B — taxonomy (flat, extensible; seeded from the M2 marketplace tree) ================= */
export type TaxKind = 'industry' | 'category' | 'subcategory' | 'domain';
export type TaxStatus = 'Active' | 'Inactive';
export type TaxItem = { id: string; kind: TaxKind; parentId: string | null; name: string; code: string; desc: string; icon?: IconName; order: number; status: TaxStatus; updated: string; updatedBy: string; academies: number; products: number };
export type TaxChange = { id: string; at: string; admin: string; action: 'Created' | 'Updated' | 'Reordered' | 'Activated' | 'Deactivated'; itemId: string; kind: TaxKind; name: string; field?: string; before?: string; after?: string };
/* ================= Module C — content moderation ================= */
export type ContentType = 'Academy Profile' | 'Product Listing' | 'Public Description';
export type CaseStatus = 'Pending' | 'Under review' | 'Resolved';
export type Outcome = 'Approved' | 'Changes requested' | 'Hidden temporarily' | 'Rejected';
export type CaseSource = 'New submission' | 'User reports' | 'Automated flag';
export type ModCase = {
  id: string; type: ContentType; title: string; orgId: string; submitted: string; priority: Priority; status: CaseStatus; moderator: string | null; source: CaseSource;
  reason: string; escalated?: { to: string; at: string; why: string }; outcome?: Outcome; hidden?: boolean;
  content: { heading: string; body: string[]; claims: string[]; flagged?: string[] }; decisions: { at: string; by: string; action: string; reason: string }[];
};
export type ReportCat = 'Misleading information' | 'Copyright concern' | 'Inappropriate content' | 'False certification claim' | 'Misrepresentation of vendor affiliation' | 'Other';
export type ReportStatus = 'Open' | 'Under review' | 'Upheld' | 'No violation found';
export type Report = { id: string; caseId: string; reporter: { name: string; role: string; userId?: string }; category: ReportCat; description: string; at: string; status: ReportStatus };
export type ModEvent = { id: string; at: string; moderator: string; action: 'Approved' | 'Rejected' | 'Hidden temporarily' | 'Changes requested' | 'Report resolved' | 'Escalated' | 'Assigned' | 'Restored'; caseId: string; title: string; reason: string };

/* ---------------- seed dataset shapes ---------------- */
/** `REVIEWERS` · platform/operations/reviewers.json */
export type ReviewersSeed = string[];
/** `EXTRA_USERS` · platform/operations/extra-users.json */
export type ExtraUsersSeed = AdminUser[];
/** `EXTRA_ORGS` · platform/operations/extra-orgs.json */
export type ExtraOrgsSeed = Org[];
/** `CHECKLIST` · platform/operations/checklist.json */
export type ChecklistSeed = { k: CheckKey; label: string; hint: string }[];
/** `ALL_DONE` · platform/operations/all-done.json */
export type AllDoneSeed = Record<CheckKey, boolean>;
/** `NONE` · platform/operations/none.json */
export type NoneSeed = Record<CheckKey, boolean>;
/** `APPS0` · platform/operations/apps.json */
export type AppsSeed = Application[];
/** `VERIFY_SERIES` · platform/operations/verify-series.json */
export type VerifySeriesSeed = { labels: string[]; received: number[]; approved: number[]; rejected: number[]; reviewDays: number[]; };
/** `KIND_LABEL` · platform/operations/kind-label.json */
export type KindLabelSeed = Record<TaxKind, string>;
/** `KIND_PLURAL` · platform/operations/kind-plural.json */
export type KindPluralSeed = Record<TaxKind, string>;
/** `KINDS` · platform/operations/kinds.json */
export type KindsSeed = TaxKind[];
/** `IND_CODE` · platform/operations/ind-code.json */
export type IndCodeSeed = Record<string, string>;
/** `TAX0` · platform/operations/tax.json */
export type TaxSeed = TaxItem[];
/** `TAX_HISTORY0` · platform/operations/tax-history.json */
export type TaxHistorySeed = TaxChange[];
/** `REPORT_CATS` · platform/operations/report-cats.json */
export type ReportCatsSeed = ReportCat[];
/** `CASES0` · platform/operations/cases.json */
export type CasesSeed = ModCase[];
/** `REPORTS0` · platform/operations/reports.json */
export type ReportsSeed = Report[];
/** `MOD_HISTORY0` · platform/operations/mod-history.json */
export type ModHistorySeed = ModEvent[];
/** `MOD_SERIES` · platform/operations/mod-series.json */
export type ModSeriesSeed = { labels: string[]; opened: number[]; resolved: number[]; hours: number[]; };
