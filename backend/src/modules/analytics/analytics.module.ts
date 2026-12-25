import { Module } from '@nestjs/common';
import { AcademyAnalyticsController } from './academy-analytics.controller';
import { AcademyAnalyticsService } from './academy-analytics.service';
import { CandidateAnalyticsController } from './candidate-analytics.controller';
import { CandidateAnalyticsService } from './candidate-analytics.service';
import { CorporateAnalyticsController } from './corporate-analytics.controller';
import { CorporateAnalyticsService } from './corporate-analytics.service';
import { PlatformAnalyticsController } from './platform-analytics.controller';
import { PlatformAnalyticsService } from './platform-analytics.service';

/**
 * Milestone 15 Part B — Analytics. `AdminPrismaService`/
 * `TenantContextService` come from the global `PrismaModule`, so this
 * module needs no `imports`.
 */
@Module({
  controllers: [
    PlatformAnalyticsController,
    AcademyAnalyticsController,
    CandidateAnalyticsController,
    CorporateAnalyticsController,
  ],
  providers: [
    PlatformAnalyticsService,
    AcademyAnalyticsService,
    CandidateAnalyticsService,
    CorporateAnalyticsService,
  ],
})
export class AnalyticsModule {}
