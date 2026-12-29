import { Injectable } from '@nestjs/common';

export type SourceProcessing = 'manual' | 'automated';

export interface CertificationSourcePolicy {
  /** `manual`: a person reads the source and enters the structure; no AI provider may run on it. */
  processing: SourceProcessing;
  reason: string;
}

const MANUAL_UNTIL_PERMITTED: CertificationSourcePolicy = {
  processing: 'manual',
  reason:
    'No documented permission to process this authority’s material automatically. Sources are read and entered by a person.',
};

/**
 * Which processing each Certification Authority's material may receive, keyed
 * by `certification_authorities.code`. Every authority is listed on purpose:
 * changing one is an explicit, reviewed edit, documented in
 * docs/CERTIFICATION_SOURCE_PROCESSING_POLICY.md.
 */
export const AUTHORITY_SOURCE_POLICIES: Readonly<Record<string, CertificationSourcePolicy>> = {
  PMI: MANUAL_UNTIL_PERMITTED,
  CISCO: MANUAL_UNTIL_PERMITTED,
  AWS: MANUAL_UNTIL_PERMITTED,
  MICROSOFT: MANUAL_UNTIL_PERMITTED,
  ISACA: MANUAL_UNTIL_PERMITTED,
  COMPTIA: MANUAL_UNTIL_PERMITTED,
  PEOPLECERT: MANUAL_UNTIL_PERMITTED,
  ISC2: MANUAL_UNTIL_PERMITTED,
  'EC-COUNCIL': MANUAL_UNTIL_PERMITTED,
};

/** Any other authority, and an Academy's own certification without one. */
export const DEFAULT_SOURCE_POLICY: CertificationSourcePolicy = {
  processing: 'manual',
  reason: 'Automated processing is switched off. Sources are read and entered by a person.',
};

@Injectable()
export class CertificationSourcePolicyService {
  policyFor(authorityCode: string | null | undefined): CertificationSourcePolicy {
    return authorityCode && Object.hasOwn(AUTHORITY_SOURCE_POLICIES, authorityCode)
      ? AUTHORITY_SOURCE_POLICIES[authorityCode]!
      : DEFAULT_SOURCE_POLICY;
  }
}
