import { Module } from '@nestjs/common';
import { AcademyCertificationAssociationsController } from './academy-certification-associations.controller';
import { AcademyCertificationAssociationsService } from './academy-certification-associations.service';
import { AcademyCertificationsController } from './academy-certifications.controller';
import { AcademyCertificationsService } from './academy-certifications.service';
import { AuthoritySourcePoliciesController } from './authority-source-policies.controller';
import { AuthoritySourcePoliciesService } from './authority-source-policies.service';
import { CertificationAuthoritiesController } from './certification-authorities.controller';
import { CertificationAuthoritiesService } from './certification-authorities.service';
import { CertificationExamsController } from './certification-exams.controller';
import { CertificationExamsService } from './certification-exams.service';
import { CertificationsController } from './certifications.controller';
import { CertificationsService } from './certifications.service';
import { PlatformAdminCertificationsController } from './platform-admin-certifications.controller';
import { TaxonomyController } from './taxonomy.controller';
import { TaxonomyService } from './taxonomy.service';

/**
 * Milestone 06 — Certification Authority and Certification Catalog
 * Management. Replaces the Milestone 02 structural placeholder, filling
 * in the scope `BACKEND_MILESTONE_PLAN.md` originally assigned to "M04 —
 * Platform Governance (Taxonomy, Authorities, Certification Templates)"
 * before Milestone 04 was retasked to Platform Administration (see that
 * milestone's own report for the renumbering). Only the taxonomy +
 * authorities + unified-certification-catalog slice is implemented here;
 * `certification_templates`/AI Blueprint Discovery (the remaining third of
 * that original scope) stays deferred to its own future milestone, per
 * this brief's own explicit exclusion.
 *
 * Phase 1 adds `CertificationExamsService` (Task 1.2) and
 * `AuthoritySourcePoliciesService` (Task 1.3), per
 * `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` §1's "extend
 * `platform-governance`, not a new module" decision.
 * `AuthoritySourcePoliciesService` is exported so `AiModule` can replace
 * its Phase 0 hardcoded policy map with these DB-backed rows.
 *
 * `PrismaModule`/`AuditModule` are `@Global()` — no explicit import
 * needed.
 */
@Module({
  controllers: [
    CertificationAuthoritiesController,
    TaxonomyController,
    CertificationsController,
    PlatformAdminCertificationsController,
    CertificationExamsController,
    AuthoritySourcePoliciesController,
    AcademyCertificationsController,
    AcademyCertificationAssociationsController,
  ],
  providers: [
    CertificationAuthoritiesService,
    TaxonomyService,
    CertificationsService,
    CertificationExamsService,
    AuthoritySourcePoliciesService,
    AcademyCertificationsService,
    AcademyCertificationAssociationsService,
  ],
  exports: [AuthoritySourcePoliciesService],
})
export class PlatformGovernanceModule {}
