/* Certification Blueprint Catalogue — typed entities (Milestone 1 of the blueprint initiative).

   A blueprint describes the OFFICIAL structure of a certification exam: identity, parameters, domains and rules.
   It never contains exam questions, answer options or answer keys. Questions and question banks stay Academy-owned
   (Question Management is unchanged).

   Every extracted value is a BlueprintField: it carries a distinct state (known / unknown / not disclosed /
   not applicable / needs verification), the ids of the source evidence that supports it, how it was produced
   and its verification status. A "known" value without evidence is invalid (see services/blueprints/validation.ts). */

/* ---------------- field-level provenance ---------------- */

/** Distinct states for a blueprint value. Only `known` carries a value; the others record why there is none. */
export type FieldState = 'known' | 'unknown' | 'not-disclosed' | 'not-applicable' | 'needs-verification';

/** How the value got into the blueprint. */
export type FieldOrigin =
  | 'ai-extraction'   // proposed by the AI Blueprint Discovery service from a retrieved source
  | 'admin-entry'     // entered or corrected by a Platform Admin
  | 'derived';        // calculated by the platform (e.g. recommended mock question count) — never an official fact

/** Review status of a value (or of a piece of evidence). */
export type VerificationStatus =
  | 'unverified'       // nobody has checked it yet
  | 'source-matched'   // the cited source statement was checked and supports the value; still needs a human sign-off
  | 'human-verified'   // a Platform Admin verified it against the official source
  | 'rejected'         // a Platform Admin rejected it
  | 'conflict';        // sources disagree; resolution required before verification

export type FieldConflict<T> = {
  note: string;
  candidates: { value: T | null; state: FieldState; evidenceId: string }[];
  resolvedAt?: string;
  resolvedBy?: string;
};

export type BlueprintField<T> = {
  state: FieldState;
  value: T | null;
  evidenceIds: string[];
  origin: FieldOrigin;
  verification: VerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  /** Free-text explanation, e.g. why a value is not disclosed. */
  note?: string;
  conflict?: FieldConflict<T>;
};

/* ---------------- 2 · Certification Provider ---------------- */
export type ProviderType = 'Professional body' | 'Technology vendor' | 'Certification body' | 'Standards organization';
export type CatalogueStatus = 'Active' | 'Announced' | 'Retiring' | 'Retired' | 'Inactive';

export type CertificationProvider = {
  id: string;
  name: string;
  shortName: string;
  type: ProviderType;
  officialWebsite: string;
  description: string;
  status: CatalogueStatus;
};

/* ---------------- 1 · Certification ---------------- */
export type CertificationCategory =
  | 'Project Management' | 'Networking' | 'Cloud Computing' | 'Cybersecurity' | 'IT Service Management' | 'Data & AI' | 'Other';

export type Certification = {
  id: string;
  providerId: string;
  name: string;
  /** Provider's exam or certification code. `codeVerification` says whether it was checked against an official source. */
  code: string;
  codeVerification: VerificationStatus;
  category: CertificationCategory;
  level: string;
  description: string;
  officialWebsite: string;
  status: CatalogueStatus;
  /** The blueprint (version family) of this certification, when one exists. */
  blueprintId: string | null;
  tags: string[];
};

/* ---------------- 6 · Source Evidence ---------------- */
export type SourceType = 'Exam content outline' | 'Exam topics' | 'Official web page' | 'Candidate handbook' | 'Announcement';

export type SourceEvidence = {
  id: string;
  /** Source documents are shared by several evidence items; `sourceId` groups them. */
  sourceId: string;
  certificationId: string;
  title: string;
  url: string;
  organization: string;
  sourceType: SourceType;
  /** Page number or section reference inside the source. */
  reference: string;
  /** Short statement extracted from the source (kept brief; the source remains the authority). */
  statement: string;
  /** Date the statement was extracted (ISO date). */
  extractedAt: string;
  /** Document revision label as printed on the source, when it has one. */
  documentRevision?: string;
  verification: Exclude<VerificationStatus, 'conflict'>;
  retrievedBy: 'ai-discovery' | 'admin';
  reviewedBy?: string;
  reviewedAt?: string;
};

/* ---------------- 5 · Blueprint Domain ---------------- */
export type BlueprintTopic = { id: string; code: string; title: string };

export type BlueprintDomain = {
  id: string;
  code: string;
  name: string;
  description: BlueprintField<string>;
  /** Official weight percentage (0–100). */
  weight: BlueprintField<number>;
  topics: BlueprintTopic[];
  topicsEvidenceIds: string[];
  /** Platform recommendation for a mock exam, derived from the weight. Not an official number. */
  recommendedMockQuestionCount: BlueprintField<number>;
};

/* ---------------- Blueprint content ---------------- */
export type DeliveryMode = 'Test center (computer-based)' | 'Test center (paper-based)' | 'Online proctored';

export type BlueprintIdentity = {
  examCode: BlueprintField<string>;
  examName: BlueprintField<string>;
  issuingOrganization: BlueprintField<string>;
  effectiveFrom: BlueprintField<string>;
  effectiveTo: BlueprintField<string>;
  documentRevision: BlueprintField<string>;
};

export type BlueprintParameters = {
  durationMinutes: BlueprintField<number>;
  totalQuestions: BlueprintField<number>;
  scoredQuestions: BlueprintField<number>;
  unscoredQuestions: BlueprintField<number>;
  deliveryModes: BlueprintField<DeliveryMode[]>;
  breakPolicy: BlueprintField<string>;
  languages: BlueprintField<string[]>;
  sectionCount: BlueprintField<number>;
};

export type BlueprintRules = {
  questionFormats: BlueprintField<string[]>;
  approachMix: BlueprintField<string>;
  navigationRules: BlueprintField<string>;
  scoringMethod: BlueprintField<string>;
  passingScore: BlueprintField<string>;
  sectionRestrictions: BlueprintField<string>;
  breakRestrictions: BlueprintField<string>;
};

/* ---------------- 7 · Blueprint Verification ---------------- */
export type BlueprintStatus = 'Draft' | 'AI Research Completed' | 'Needs Review' | 'Verified' | 'Published' | 'Rejected' | 'Superseded';

export type VerificationDecision = {
  id: string;
  at: string;
  by: string;
  action: 'submitted-for-review' | 'verified' | 'published' | 'rejected' | 'returned-to-draft';
  note?: string;
};

export type BlueprintVerification = {
  reviewer: string | null;
  verifiedAt: string | null;
  publishedAt: string | null;
  rejectedReason: string | null;
  decisions: VerificationDecision[];
};

/* ---------------- 8 · Blueprint Change History ---------------- */
export type ChangeKind =
  | 'created' | 'ai-research' | 'field-verified' | 'field-corrected' | 'field-rejected' | 'conflict-resolved'
  | 'evidence-attached' | 'source-reviewed' | 'status-changed' | 'version-created';

export type BlueprintChange = {
  id: string;
  at: string;
  actor: string;
  kind: ChangeKind;
  /** Dotted path of the field, e.g. "parameters.durationMinutes" or "domains.DOM-PMP26-1.weight". */
  field?: string;
  from?: string;
  to?: string;
  note?: string;
};

/* ---------------- 4 · Blueprint Version ---------------- */
export type BlueprintVersion = {
  id: string;
  blueprintId: string;
  /** Human label, e.g. "2026 (July 2026 ECO, rev. 11 Aug 2026)". */
  label: string;
  versionNumber: string;
  status: BlueprintStatus;
  supersedesVersionId: string | null;
  discoveryJobId: string | null;
  createdAt: string;
  updatedAt: string;
  identity: BlueprintIdentity;
  parameters: BlueprintParameters;
  domains: BlueprintDomain[];
  domainsEvidenceIds: string[];
  rules: BlueprintRules;
  verification: BlueprintVerification;
  history: BlueprintChange[];
};

/* ---------------- 3 · Certification Blueprint ---------------- */
export type CertificationBlueprint = {
  id: string;
  certificationId: string;
  title: string;
  /** Version currently published to Academies (null until one is published). */
  publishedVersionId: string | null;
  versions: BlueprintVersion[];
};

/* ---------------- AI Blueprint Discovery ---------------- */
export type DiscoveryStepKey =
  | 'identify-sources' | 'retrieve-guides' | 'extract-parameters' | 'domains-weights' | 'question-formats'
  | 'timing-breaks' | 'navigation' | 'scoring' | 'version-changes' | 'structured-draft';

export type DiscoveryStep = {
  key: DiscoveryStepKey;
  label: string;
  status: 'pending' | 'running' | 'done' | 'warning' | 'skipped';
  summary: string;
};

export type DiscoveryJobStatus = 'Queued' | 'Researching' | 'AI Research Completed' | 'Approved for review' | 'Rejected' | 'Failed';

export type DiscoveredSource = {
  id: string;
  title: string;
  url: string;
  organization: string;
  sourceType: SourceType;
  official: boolean;
  retrieval: 'retrieved' | 'blocked' | 'not-readable';
  note?: string;
};

export type DiscoveryConflict = { id: string; field: string; summary: string; evidenceIds: string[] };

export type VersionChange = {
  id: string;
  area: 'parameter' | 'domain' | 'rule' | 'identity';
  field: string;
  previous: string;
  current: string;
  evidenceIds: string[];
};

export type BlueprintDiscoveryJob = {
  id: string;
  providerId: string;
  certificationId: string | null;
  certificationName: string;
  certificationCode: string;
  officialWebsite: string;
  instructions: string;
  status: DiscoveryJobStatus;
  requestedBy: string;
  requestedAt: string;
  completedAt: string | null;
  steps: DiscoveryStep[];
  sources: DiscoveredSource[];
  /** Evidence produced by this job (ids in blueprint-sources.json). */
  evidenceIds: string[];
  resultVersionId: string | null;
  comparedWithVersionId: string | null;
  conflicts: DiscoveryConflict[];
  versionChanges: VersionChange[];
  reviewNote?: string;
};

/* ---------------- seed collection shapes ---------------- */
export type ProvidersSeed = CertificationProvider[];
export type CertificationsSeed = Certification[];
export type BlueprintsSeed = CertificationBlueprint[];
export type BlueprintSourcesSeed = SourceEvidence[];
export type BlueprintDiscoveryJobsSeed = BlueprintDiscoveryJob[];
