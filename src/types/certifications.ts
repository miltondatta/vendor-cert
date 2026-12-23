/* Certification Blueprint Catalogue — typed entities (Milestone 1 of the blueprint initiative).

   A blueprint describes the OFFICIAL structure of a certification exam: identity, parameters, domains and rules.
   It never contains exam questions, answer options or answer keys. Questions and question banks stay Academy-owned
   (Question Management is unchanged).

   Every extracted value is a BlueprintField: it carries a distinct state (known / unknown / not disclosed /
   not applicable / needs verification), the ids of the source evidence that supports it, how it was produced
   and its verification status. A "known" value without evidence is invalid (see services/blueprints/validation.ts).

   Academy initiative · Milestone 3: these records are also the Certification Authority and Standard Examination
   Template model. The canonical names are CertificationAuthority, StandardExamTemplate and
   StandardExamTemplateVersion; CertificationProvider, CertificationBlueprint and BlueprintVersion are their former
   names, kept as aliases. See docs/MILESTONE_3_DATA_MODEL.md for the field mapping.
   Fields marked "absent = not recorded" are optional: when absent they read as "requires verification", never as
   zero, false or unrestricted. */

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

/* ---------------- 2 · Certification Authority ---------------- */
export type ProviderType = 'Professional body' | 'Technology vendor' | 'Certification body' | 'Standards organization';
export type CatalogueStatus = 'Active' | 'Announced' | 'Retiring' | 'Retired' | 'Inactive';

export type CertificationAuthority = {
  id: string;
  /** Stable platform code, unique across authorities. */
  code: string;
  name: string;
  shortName: string;
  type: ProviderType;
  officialWebsite: string;
  /** Domains whose pages count as official documentation of this authority (subdomains included). */
  officialDomains: string[];
  /** Image address, or null. No logo is stored until its use is cleared with the authority. */
  logo: string | null;
  description: string;
  status: CatalogueStatus;
  /** Fictional sample authority. Everything below it is made up for demonstration: never official, never offered to Academies. */
  illustrative?: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};
/** Former name of CertificationAuthority. */
export type CertificationProvider = CertificationAuthority;

/* ---------------- 1 · Certification ---------------- */
export type CertificationCategory =
  | 'IT Governance & Risk' | 'Project Management' | 'Networking' | 'Cloud Computing' | 'Cybersecurity' | 'IT Service Management' | 'Data & AI' | 'Other';

export type Certification = {
  id: string;
  /** The Certification Authority (authorityId). */
  providerId: string;
  name: string;
  /** Provider's exam or certification code; empty until one is recorded. `codeVerification` says whether it was checked against an official source. */
  code: string;
  codeVerification: VerificationStatus;
  category: CertificationCategory;
  level: string;
  description: string;
  officialWebsite: string;
  /** The authority's exam guide or content outline; null until it is recorded. */
  officialExamGuideUrl: string | null;
  status: CatalogueStatus;
  createdAt: string | null;
  updatedAt: string | null;
  /** The template (version family) of this certification, when one exists. */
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
  /** Page and section, when recorded separately from `reference`. */
  pageNumber?: number;
  sectionReference?: string;
  /** Date printed on the source, when it has one. */
  publicationDate?: string;
  notes?: string;
  verification: Exclude<VerificationStatus, 'conflict'>;
  retrievedBy: 'ai-discovery' | 'admin';
  reviewedBy?: string;
  reviewedAt?: string;
};

/* ---------------- 5 · Blueprint Domain ---------------- */
export type BlueprintTopic = { id: string; code: string; title: string };

/** For authorities that publish a range or a maximum instead of one number (e.g. a weight of 20–25%). */
export type NumberRange = { min: number | null; max: number | null };

export type BlueprintDomain = {
  id: string;
  code: string;
  name: string;
  description: BlueprintField<string>;
  /** Official weight percentage (0–100). */
  weight: BlueprintField<number>;
  /** Official weight published as a range. Absent = not recorded. */
  weightRange?: BlueprintField<NumberRange>;
  /** Official number of questions for the domain. Absent = not recorded. */
  questionAllocation?: BlueprintField<number>;
  topics: BlueprintTopic[];
  topicsEvidenceIds: string[];
  /** Platform recommendation for a mock exam, derived from the weight. Not an official number. */
  recommendedMockQuestionCount: BlueprintField<number>;
};

/** An official examination section. Used only when the authority defines sections. */
export type TemplateSection = {
  id: string;
  name: string;
  order: number;
  durationMinutes: BlueprintField<number>;
  /** Domains examined in this section; empty when the authority doesn't tie sections to domains. */
  domainIds: string[];
  evidenceIds: string[];
};

/** An official rule that applies to one question format. */
export type FormatRule = { format: string; rule: string };

/* ---------------- Blueprint content ---------------- */
export type DeliveryMode = 'Test center (computer-based)' | 'Test center (paper-based)' | 'Online proctored';

export type BlueprintIdentity = {
  examCode: BlueprintField<string>;
  examName: BlueprintField<string>;
  issuingOrganization: BlueprintField<string>;
  effectiveFrom: BlueprintField<string>;
  effectiveTo: BlueprintField<string>;
  documentRevision: BlueprintField<string>;
  /** Date the authority published this standard. Absent = not recorded. */
  publicationDate?: BlueprintField<string>;
};

export type BlueprintParameters = {
  durationMinutes: BlueprintField<number>;
  totalQuestions: BlueprintField<number>;
  /** Official total published as a range or maximum. Absent = not recorded. */
  totalQuestionsRange?: BlueprintField<NumberRange>;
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
  /* Added in Academy initiative M3. Absent = not recorded (versions made before it). */
  reviewRules?: BlueprintField<string>;
  sectionProgression?: BlueprintField<string>;
  negativeMarking?: BlueprintField<string>;
  randomizationRestrictions?: BlueprintField<string>;
  formatRestrictions?: BlueprintField<string>;
  otherConditions?: BlueprintField<string>;
  formatRules?: BlueprintField<FormatRule[]>;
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
  /** Absent on versions published before it was recorded; the publishing decision still names the person. */
  publishedBy?: string | null;
  rejectedReason: string | null;
  decisions: VerificationDecision[];
};

/* ---------------- 8 · Blueprint Change History ---------------- */
export type ChangeKind =
  | 'created' | 'ai-research' | 'field-verified' | 'field-corrected' | 'field-rejected' | 'conflict-resolved'
  | 'evidence-attached' | 'source-reviewed' | 'status-changed' | 'version-created'
  | 'field-reopened' | 'structure-changed' | 'info-changed' | 'review-note';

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

/* ---------------- 4 · Standard Examination Template Version ----------------
   Immutable once Published or Superseded (services/blueprints/immutability.ts). */
export type StandardExamTemplateVersion = {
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
  /** Official sections. Absent or empty: `parameters.sectionCount` says why. */
  sections?: TemplateSection[];
  rules: BlueprintRules;
  /** What changed compared with the previous version. */
  changeSummary?: string;
  /** Copy of the cited source evidence, frozen at publication. Drafts read the live evidence records. */
  sourceReferences?: SourceEvidence[];
  verification: BlueprintVerification;
  history: BlueprintChange[];
};
/** Former name of StandardExamTemplateVersion. */
export type BlueprintVersion = StandardExamTemplateVersion;

/* ---------------- 3 · Standard Examination Template ----------------
   Its status is calculated from its versions (templateStatusOf), so it can't disagree with them, and its authority is
   that of its certification. */
export type StandardExamTemplate = {
  id: string;
  certificationId: string;
  /** Stable code, unique across templates. */
  templateCode: string;
  title: string;
  description: string;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  /** Set when the template is archived: it is then not available for new examinations. */
  archivedAt?: string | null;
  /** Version currently published to Academies (null until one is published). */
  publishedVersionId: string | null;
  versions: BlueprintVersion[];
};
/** Former name of StandardExamTemplate. */
export type CertificationBlueprint = StandardExamTemplate;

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

export type DiscoveryJobStatus = 'Queued' | 'Researching' | 'AI Research Completed' | 'Approved for review' | 'Draft created' | 'Rejected' | 'Failed';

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
  /** The research result while it is reviewed. It joins a template only when an admin creates a draft from it. */
  findings?: BlueprintVersion;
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
