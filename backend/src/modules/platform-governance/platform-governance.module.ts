import { Module } from '@nestjs/common';
import { AcademyCertificationAssociationsController } from './academy-certification-associations.controller';
import { AcademyCertificationAssociationsService } from './academy-certification-associations.service';
import { AcademyCertificationsController } from './academy-certifications.controller';
import { AcademyCertificationsService } from './academy-certifications.service';
import { CertificationAuthoritiesController } from './certification-authorities.controller';
import { CertificationAuthoritiesService } from './certification-authorities.service';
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
 * `PrismaModule`/`AuditModule` are `@Global()` — no explicit import
 * needed.
 */
@Module({
  controllers: [
    CertificationAuthoritiesController,
    TaxonomyController,
    CertificationsController,
    PlatformAdminCertificationsController,
    AcademyCertificationsController,
    AcademyCertificationAssociationsController,
  ],
  providers: [
    CertificationAuthoritiesService,
    TaxonomyService,
    CertificationsService,
    AcademyCertificationsService,
    AcademyCertificationAssociationsService,
  ],
})
export class PlatformGovernanceModule {}
