/* Academy and Corporate applications: the shapes and calls of the backend's /me/organization-applications and
   /platform-admin/organization-applications. The backend decides who may do what; screens only show it. */
import { useCallback } from 'react';
import type { Tone } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiDownload, apiPostForm } from '@/services/auth/apiClient';

export type Kind = 'academy' | 'corporate';
export type AppStatus = 'draft' | 'pending_review' | 'under_review' | 'more_info_required' | 'resubmitted' | 'approved' | 'rejected' | 'withdrawn';
export const STATUS: Record<AppStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' }, pending_review: { label: 'Submitted', tone: 'info' }, under_review: { label: 'Under review', tone: 'brand' },
  more_info_required: { label: 'Information requested', tone: 'warning' }, resubmitted: { label: 'Resubmitted', tone: 'info' },
  approved: { label: 'Approved', tone: 'success' }, rejected: { label: 'Rejected', tone: 'error' }, withdrawn: { label: 'Withdrawn', tone: 'neutral' },
};
export const KIND: Record<Kind, string> = { academy: 'Academy', corporate: 'Corporate' };

export const CATEGORIES = { registration: 'Business registration', tax: 'Tax registration', accreditation: 'Accreditation or licence', address: 'Proof of address', other: 'Other' } as const;
export type Category = keyof typeof CATEGORIES;
export const categoryLabel = (c: string | null) => CATEGORIES[c as Category] ?? 'Other';

/** In the order they are asked and shown. `only` limits a field to one kind; the backend has the same list of required ones. */
export const FIELDS: { key: string; label: string; required?: boolean; only?: Kind; type?: 'email' | 'tel' | 'url'; hint?: string; long?: boolean }[] = [
  { key: 'organizationName', label: 'Legal name', required: true },
  { key: 'organizationCode', label: 'Corporate code', required: true, only: 'corporate', hint: 'A short code of your choice, for example ACME-NL. Letters, digits, “-” and “_”.' },
  { key: 'academyType', label: 'Type of Academy', only: 'academy', hint: 'For example training provider, university or vendor.' },
  { key: 'organizationSize', label: 'Number of employees', only: 'corporate' },
  { key: 'businessRegistrationRef', label: 'Business registration number', required: true },
  { key: 'taxIdRef', label: 'Tax number' },
  { key: 'website', label: 'Website', type: 'url', hint: 'Starts with https://' },
  { key: 'addressLine', label: 'Address', required: true },
  { key: 'postalCode', label: 'Postal code' },
  { key: 'city', label: 'City' },
  { key: 'region', label: 'State or region' },
  { key: 'country', label: 'Country', required: true },
  { key: 'contactName', label: 'Contact name', required: true },
  { key: 'contactEmail', label: 'Contact email', required: true, type: 'email' },
  { key: 'contactPhone', label: 'Contact phone', required: true, type: 'tel' },
  { key: 'registrationNotes', label: 'Notes for the reviewer', long: true },
];
export const fieldsOf = (kind: Kind) => FIELDS.filter((f) => !f.only || f.only === kind);
export type Details = Record<string, string | null>;
/** Label and value of everything the applicant filled in, for reading. */
export const detailRows = (kind: Kind, d: Details): [string, string | null][] => fieldsOf(kind).map((f) => [f.label, d[f.key] ?? null]);

type Summary = { id: string; reference: string; kind: Kind; organizationName: string; status: AppStatus; version: number; submittedAt: string | null; updatedAt: string };
export type MyApplication = Summary & { decidedAt: string | null; activationPending: boolean };
export type MyApplicationDetail = MyApplication & Record<string, unknown> & {
  decisionReason: string | null; editable: boolean; missing: string[];
  documents: { id: string; name: string; category: string | null; sizeBytes: number | null; uploadedAt: string; submitted: boolean; needsReplacement: boolean; note: string | null }[];
  submissions: { version: number; submittedAt: string; message: string | null; documents: string[] }[];
  history: { id: string; kind: string; text: string | null; at: string; byYou: boolean }[];
};

export type Person = { id: string; name: string; email: string };
export type Activation = { status: 'not_started' | 'pending' | 'completed'; attempts: number; error: string | null; activatedAt: string | null };
export type QueueItem = Summary & { applicant: Person | null; reviewer: Person | null; activationStatus: Activation['status'] };
export type ReviewDocument = { id: string; name: string; category: string | null; sizeBytes: number | null; uploadedAt: string; status: 'pending_check' | 'verified' | 'needs_replacement'; reviewNote: string | null; submittedInVersion: number | null; superseded: boolean };
export type ReviewDetail = Omit<QueueItem, 'applicant'> & {
  details: Details; applicant: (Person & { status: string; emailVerified: boolean; registeredAt: string }) | null;
  organization: { id: string; status: string } | null; reviewStartedAt: string | null; decidedAt: string | null; decidedBy: Person | null; decisionReason: string | null;
  documents: ReviewDocument[]; submissions: { version: number; submittedAt: string; message: string | null; data: Details; documents: { id: string; name: string; category: string | null }[] }[];
  activation: Activation; approvalBlockers: string[]; conflictOfInterest: boolean; canDecide: boolean;
};
export type ReviewHistory = {
  events: { id: string; kind: string; text: string | null; internal: boolean; previousStatus: AppStatus | null; newStatus: AppStatus | null; at: string; actor: Person | null }[];
  audit: { id: string; action: string; at: string; actor: Person | null; metadata: Record<string, unknown> | null }[];
};
export type QueueSummary = { byStatus: Partial<Record<AppStatus, number>>; waitingForActivation: number };

export const EVENT: Record<string, string> = {
  submitted: 'Application submitted', review_started: 'Review started', information_requested: 'More information requested', resubmitted: 'Application sent again',
  approved: 'Application approved', rejected: 'Application rejected', withdrawn: 'Application withdrawn', activated: 'Workspace opened',
  note: 'Internal note', activation_delayed: 'Opening the workspace was delayed',
};
export const eventLabel = (kind: string) => EVENT[kind] ?? kind.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const ACTIVATION_ERROR: Record<string, string> = {
  keycloak_unavailable: 'Keycloak has not confirmed the Owner’s access yet.', owner_not_active: 'The applicant’s account is not active.',
  membership_missing: 'The applicant has no active membership in this organization any more.', unexpected: 'An unexpected error stopped it. See the server log.',
};
export const fileSize = (bytes: number | null) => (bytes == null ? '' : bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

export const MY_APPLICATIONS = '/me/organization-applications';
export const REVIEW = '/platform-admin/organization-applications';

/** Uploads and downloads. Both reject with the backend's own message. */
export function useFiles() {
  const { user } = useRealAuth();
  const token = user?.access_token;
  const upload = useCallback(<T,>(path: string, fields: Record<string, string>, file: File): Promise<T> => {
    if (!token) return Promise.reject(new Error('Sign in again to continue.'));
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', file);
    return apiPostForm<T>(path, token, form);
  }, [token]);
  const download = useCallback(async (path: string, name: string): Promise<void> => {
    if (!token) throw new Error('Sign in again to continue.');
    const url = URL.createObjectURL(await apiDownload(path, token));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, [token]);
  return { upload, download };
}
