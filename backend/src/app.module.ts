import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import configuration from './common/config/configuration';
import { validateEnvironment } from './common/config/env.validation';
import { HealthModule } from './common/health/health.module';
import { LoggerModule } from './common/logger/logger.module';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import { AcademiesModule } from './modules/academies/academies.module';
import { AiModule } from './modules/ai/ai.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { AuditModule } from './modules/audit/audit.module';
import { CandidatesModule } from './modules/candidates/candidates.module';
import { CertificationTemplatesModule } from './modules/certification-templates/certification-templates.module';
import { CommerceModule } from './modules/commerce/commerce.module';
import { CorporateModule } from './modules/corporate/corporate.module';
import { EvaluationModule } from './modules/evaluation/evaluation.module';
import { ExaminationsModule } from './modules/examinations/examinations.module';
import { FinanceModule } from './modules/finance/finance.module';
import { IdentityModule } from './modules/identity/identity.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrganizationApplicationsModule } from './modules/organization-applications/organization-applications.module';
import { OrganizationMembersModule } from './modules/organization-members/organization-members.module';
import { PlatformAdministrationModule } from './modules/platform-administration/platform-administration.module';
import { PlatformGovernanceModule } from './modules/platform-governance/platform-governance.module';
import { QuestionsModule } from './modules/questions/questions.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';
import { requestContext } from './common/request-context';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnvironment,
      envFilePath: ['.env', '../.env'],
    }),
    LoggerModule,
    PrismaModule,
    QueueModule,
    HealthModule,
    RateLimitModule,
    AuditModule,
    AuthModule,
    // Milestone 03: real identity/RBAC module. Milestone 04: real Platform
    // Administration module (not the originally-planned "Platform
    // Governance" scope — see MILESTONE_04_REPORT.md for the renumbering).
    // Milestone 06: real Platform Governance module (certification
    // authorities, the unified certification catalog, academy-owned
    // certifications/associations, taxonomy) — this is the scope
    // BACKEND_MILESTONE_PLAN.md originally assigned to "M04", minus
    // certification templates/AI discovery, which stay deferred.
    // Milestone 07: real Questions module (question banks, questions,
    // immutable versioning, review/publication workflow, bulk CSV import,
    // duplicate detection) — the scope BACKEND_MILESTONE_PLAN.md
    // originally assigned to "M06", before that number was retasked to
    // Certification Authority/Catalog management.
    // Milestone 14: real AI module (provider abstraction, blueprint
    // discovery, blueprint analysis, AI question generation, AI quality
    // review, AI-assisted evaluation, AI usage governance) — unlike every
    // module below, this had no Milestone 02 placeholder of any kind; see
    // schema.prisma's Milestone 14 header comment and
    // MILESTONE_14_REPORT.md §0 for the full renumbering/reconciliation
    // note.
    // The rest below remain Milestone 02 structural placeholders —
    // structure only, no routes or providers yet. Each is implemented in
    // its owning milestone per docs/backend/BACKEND_MILESTONE_PLAN.md.
    IdentityModule,
    PlatformAdministrationModule,
    PlatformGovernanceModule,
    AcademiesModule,
    QuestionsModule,
    ExaminationsModule,
    CandidatesModule,
    EvaluationModule,
    CommerceModule,
    FinanceModule,
    SubscriptionsModule,
    CorporateModule,
    NotificationsModule,
    AiModule,
    AnalyticsModule,
    IntegrationsModule,
    OrganizationMembersModule,
    OrganizationApplicationsModule,
    CertificationTemplatesModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(requestContext).forRoutes('*');
  }
}
