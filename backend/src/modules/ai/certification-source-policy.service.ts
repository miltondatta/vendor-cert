import { Injectable } from '@nestjs/common';
import { AuthoritySourcePoliciesService } from '../platform-governance/authority-source-policies.service';

export type SourceProcessing = 'manual' | 'automated';

export interface CertificationSourcePolicy {
  /** `manual`: a person reads the source and enters the structure; no AI provider may run on it. */
  processing: SourceProcessing;
  reason: string;
}

/**
 * Phase 1 Task 1.3 reconciliation — this used to be Phase 0's own
 * hardcoded `AUTHORITY_SOURCE_POLICIES` map (every authority listed by
 * hand, changed only by a reviewed code edit). It now reads
 * `authority_source_policies` (`AuthoritySourcePoliciesService`,
 * `platform-governance`) instead: the same manual-only/AI-disabled
 * default when no row exists, but a documented permission is now an
 * audited database row an authorized Platform Admin enters through the
 * admin screen, not a code change. `aiExtractionMode` — not
 * `collectionMode` — decides `processing`: this service answers "may AI
 * read this source," which is what blueprint discovery/analysis actually
 * gate on; `collectionMode` is about how the source document itself was
 * obtained, a separate question Task 1.4's source-document metadata
 * covers.
 */
@Injectable()
export class CertificationSourcePolicyService {
  constructor(private readonly policies: AuthoritySourcePoliciesService) {}

  async policyFor(authorityCode: string | null | undefined): Promise<CertificationSourcePolicy> {
    const effective = await this.policies.effectivePolicyForCode(authorityCode);
    if (effective.aiExtractionMode === 'not_allowed') {
      return {
        processing: 'manual',
        reason: effective.hasExplicitPolicy
          ? 'This authority’s source policy does not permit automated extraction.'
          : 'No documented permission to process this authority’s material automatically. Sources are read and entered by a person.',
      };
    }
    return {
      processing: 'automated',
      reason:
        effective.aiExtractionMode === 'with_permission'
          ? 'Automated extraction is permitted under this authority’s recorded permission.'
          : 'Automated extraction is permitted for this authority.',
    };
  }
}
