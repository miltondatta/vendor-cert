import type {
  OrganizationApplication,
  OrganizationApplicationDocument,
  OrganizationApplicationStatus as Status,
  OrganizationKind,
} from '@prisma/client';

/**
 * The only status changes there are. Every change goes through
 * `ApplicationRecords.move`, which checks this table under a row lock.
 */
const TRANSITIONS: Record<Status, readonly Status[]> = {
  draft: ['pending_review', 'withdrawn'],
  pending_review: ['under_review', 'withdrawn'],
  under_review: ['more_info_required', 'approved', 'rejected'],
  more_info_required: ['resubmitted'],
  resubmitted: ['under_review'],
  approved: [],
  rejected: [],
  withdrawn: [],
};

export const canMove = (from: Status, to: Status): boolean => TRANSITIONS[from].includes(to);

/** What people see, on screens and in error messages. */
export const STATUS_LABEL: Record<Status, string> = {
  draft: 'Draft',
  pending_review: 'Submitted',
  under_review: 'Under review',
  more_info_required: 'Information requested',
  resubmitted: 'Resubmitted',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** The applicant may change details and documents only while the application is in their hands. */
export const EDITABLE: readonly Status[] = ['draft', 'more_info_required'];
export const AWAITING_REVIEWER: readonly Status[] = [
  'pending_review',
  'under_review',
  'resubmitted',
];

export const DOCUMENT_CATEGORIES = {
  registration: 'Business registration',
  tax: 'Tax registration',
  accreditation: 'Accreditation or licence',
  address: 'Proof of address',
  other: 'Other',
} as const;
export type DocumentCategory = keyof typeof DOCUMENT_CATEGORIES;
const REQUIRED_CATEGORIES: readonly DocumentCategory[] = ['registration'];

/** What the applicant fills in; also what each submission keeps a copy of. */
export const DETAIL_FIELDS = [
  'organizationName',
  'organizationCode',
  'academyType',
  'organizationSize',
  'contactName',
  'contactEmail',
  'contactPhone',
  'addressLine',
  'city',
  'region',
  'country',
  'postalCode',
  'website',
  'businessRegistrationRef',
  'taxIdRef',
  'registrationNotes',
] as const satisfies readonly (keyof OrganizationApplication)[];
export type DetailField = (typeof DETAIL_FIELDS)[number];
export type ApplicationDetails = Partial<Record<DetailField, string>>;

const REQUIRED: Record<OrganizationKind, Partial<Record<DetailField, string>>> = {
  academy: {
    organizationName: 'Organization name',
    contactName: 'Contact name',
    contactEmail: 'Contact email',
    contactPhone: 'Contact phone',
    addressLine: 'Address',
    country: 'Country',
    businessRegistrationRef: 'Business registration number',
  },
  corporate: {
    organizationName: 'Legal name',
    organizationCode: 'Corporate code',
    contactName: 'Contact name',
    contactEmail: 'Contact email',
    contactPhone: 'Contact phone',
    addressLine: 'Address',
    country: 'Country',
    businessRegistrationRef: 'Business registration number',
  },
};

type DocumentState = Pick<
  OrganizationApplicationDocument,
  'name' | 'category' | 'status' | 'supersededAt'
>;

/** What stops this application from being submitted, or later from being approved, in words for the reader. */
export function missingItems(
  application: OrganizationApplication,
  documents: readonly DocumentState[],
): string[] {
  const fields = Object.entries(REQUIRED[application.kind])
    .filter(([field]) => !application[field as DetailField]?.trim())
    .map(([, label]) => label);
  const current = documents.filter((d) => !d.supersededAt && d.status !== 'needs_replacement');
  const files = REQUIRED_CATEGORIES.filter(
    (category) => !current.some((d) => d.category === category),
  ).map((category) => `Document: ${DOCUMENT_CATEGORIES[category]}`);
  const rejected = documents
    .filter((d) => !d.supersededAt && d.status === 'needs_replacement')
    .map((d) => `Replace or remove the document "${d.name}"`);
  return [...fields, ...files, ...rejected];
}

export const snapshot = (application: OrganizationApplication): ApplicationDetails =>
  Object.fromEntries(
    DETAIL_FIELDS.flatMap((field) => {
      const value = application[field];
      return value ? [[field, value]] : [];
    }),
  );
