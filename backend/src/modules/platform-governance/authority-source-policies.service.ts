import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthoritySourcePolicy, SourceAiMode, SourceCollectionMode } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateAuthoritySourcePolicyDto } from './dto/update-authority-source-policy.dto';

export interface EffectiveSourcePolicy {
  collectionMode: SourceCollectionMode;
  aiExtractionMode: SourceAiMode;
  aiQuestionGenMode: SourceAiMode;
  monitoringAllowed: boolean;
  /** `false` when no row exists and this is the manual-only/AI-disabled default (Phase 0 Task 0.12). */
  hasExplicitPolicy: boolean;
}

const DEFAULT_POLICY: EffectiveSourcePolicy = {
  collectionMode: 'manual_only',
  aiExtractionMode: 'not_allowed',
  aiQuestionGenMode: 'not_allowed',
  monitoringAllowed: false,
  hasExplicitPolicy: false,
};

/**
 * Phase 1 Task 1.3 — `authority_source_policies`
 * (`CERTIFICATION_TEMPLATE_TARGET_DATABASE_DESIGN.md` §3.2). Always reads
 * and writes through `AdminPrismaService`: the migration grants no
 * privilege on this table to `app_user` at all, per the task's own
 * "Academies cannot read policies" — there is no tenant-scoped read path
 * to even offer. One row per authority; "no row" is never read as
 * "permitted" (`effectivePolicy` returns the same manual-only/AI-disabled
 * default Phase 0's hardcoded `AUTHORITY_SOURCE_POLICIES` map already
 * enforced).
 */
@Injectable()
export class AuthoritySourcePoliciesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async getByAuthorityId(authorityId: string): Promise<AuthoritySourcePolicy | null> {
    await this.getAuthorityOrThrow(authorityId);
    return this.admin.authoritySourcePolicy.findUnique({ where: { authorityId } });
  }

  /** What the platform is actually allowed to do — the enforcement-facing read, used by the `ai` module in place of its old hardcoded map. */
  async effectivePolicy(authorityId: string | null | undefined): Promise<EffectiveSourcePolicy> {
    if (!authorityId) return DEFAULT_POLICY;
    const row = await this.admin.authoritySourcePolicy.findUnique({ where: { authorityId } });
    if (!row) return DEFAULT_POLICY;
    return {
      collectionMode: row.collectionMode,
      aiExtractionMode: row.aiExtractionMode,
      aiQuestionGenMode: row.aiQuestionGenMode,
      monitoringAllowed: row.monitoringAllowed,
      hasExplicitPolicy: true,
    };
  }

  /**
   * Same as `effectivePolicy`, keyed by the authority's `code` instead of
   * its id — `CertificationSourcePolicyService` (the `ai` module's
   * enforcement path) only ever has the code on hand (its callers select
   * `authority: { select: { code: true } }`, not `id`), so the lookup is
   * done here rather than changing every one of those call sites' Prisma
   * `include`. An unknown code is treated exactly like no authority at
   * all: the manual-only/AI-disabled default, never an error — a typo or
   * a since-renamed code must not accidentally grant automated processing.
   */
  async effectivePolicyForCode(
    authorityCode: string | null | undefined,
  ): Promise<EffectiveSourcePolicy> {
    if (!authorityCode) return DEFAULT_POLICY;
    const authority = await this.admin.certificationAuthority.findUnique({
      where: { code: authorityCode },
    });
    return this.effectivePolicy(authority?.id);
  }

  async upsert(
    actorUserId: string,
    authorityId: string,
    dto: UpdateAuthoritySourcePolicyDto,
  ): Promise<AuthoritySourcePolicy> {
    await this.getAuthorityOrThrow(authorityId);
    const existing = await this.admin.authoritySourcePolicy.findUnique({ where: { authorityId } });

    const data = {
      ...dto,
      termsCheckedOn: dto.termsCheckedOn ? new Date(dto.termsCheckedOn) : undefined,
      nextCheckDue: dto.nextCheckDue ? new Date(dto.nextCheckDue) : undefined,
      policyExpiresOn: dto.policyExpiresOn ? new Date(dto.policyExpiresOn) : undefined,
    };

    const policy = existing
      ? await this.admin.authoritySourcePolicy.update({ where: { authorityId }, data })
      : await this.admin.authoritySourcePolicy.create({
          data: {
            collectionMode: DEFAULT_POLICY.collectionMode,
            aiExtractionMode: DEFAULT_POLICY.aiExtractionMode,
            aiQuestionGenMode: DEFAULT_POLICY.aiQuestionGenMode,
            monitoringAllowed: DEFAULT_POLICY.monitoringAllowed,
            ...data,
            authorityId,
            termsCheckedByUserId: actorUserId,
          },
        });

    await this.audit.record({
      actorUserId,
      action: existing ? 'authority_source_policy.update' : 'authority_source_policy.create',
      targetType: 'authority_source_policy',
      targetId: policy.id,
      metadata: {
        authorityId,
        previous: existing
          ? {
              collectionMode: existing.collectionMode,
              aiExtractionMode: existing.aiExtractionMode,
              aiQuestionGenMode: existing.aiQuestionGenMode,
            }
          : null,
        fields: Object.keys(dto),
      },
    });
    return policy;
  }

  private async getAuthorityOrThrow(authorityId: string) {
    const authority = await this.admin.certificationAuthority.findFirst({
      where: { id: authorityId, deletedAt: null },
    });
    if (!authority) throw new NotFoundException('Certification authority not found.');
    return authority;
  }
}
