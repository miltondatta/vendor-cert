import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './common/config/configuration';
import { validateEnvironment } from './common/config/env.validation';
import { HealthModule } from './common/health/health.module';
import { LoggerModule } from './common/logger/logger.module';
import { AcademiesModule } from './modules/academies/academies.module';
import { AuditModule } from './modules/audit/audit.module';
import { CandidatesModule } from './modules/candidates/candidates.module';
import { CommerceModule } from './modules/commerce/commerce.module';
import { CorporateModule } from './modules/corporate/corporate.module';
import { ExaminationsModule } from './modules/examinations/examinations.module';
import { FinanceModule } from './modules/finance/finance.module';
import { IdentityModule } from './modules/identity/identity.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PlatformGovernanceModule } from './modules/platform-governance/platform-governance.module';
import { QuestionsModule } from './modules/questions/questions.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';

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
    // Domain module placeholders (Milestone 02) — structure only, no routes
    // or providers yet. Each is implemented in its owning milestone per
    // docs/backend/BACKEND_MILESTONE_PLAN.md.
    IdentityModule,
    PlatformGovernanceModule,
    AcademiesModule,
    QuestionsModule,
    ExaminationsModule,
    CandidatesModule,
    CommerceModule,
    FinanceModule,
    SubscriptionsModule,
    CorporateModule,
    NotificationsModule,
    AuditModule,
  ],
})
export class AppModule {}
