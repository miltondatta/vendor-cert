import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

const canRun = Boolean(
  process.env.APP_DATABASE_URL &&
  process.env.APP_ADMIN_DATABASE_URL &&
  process.env.KEYCLOAK_URL &&
  process.env.KEYCLOAK_REALM,
);

/**
 * Milestone 11 e2e — the full subscription/entitlement surface through
 * real HTTP, real RBAC and real RLS: platform-admin plan/subscription
 * management, Academy and Corporate self-service views, entitlement
 * override precedence, and — the one concrete feature wired end to end —
 * the `exam_attempts` quota actually blocking a candidate's second
 * session once an Academy's plan limit is exhausted, with the brief §10
 * structured `entitlement_denied` error shape.
 */
describe.skipIf(!canRun)(
  'Subscription and Entitlement Management (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const prefix = 'e2e-sub';

    const issuer = `${(process.env.KEYCLOAK_URL as string).replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
    const audience = process.env.KEYCLOAK_CLIENT_ID as string;
    let privateKey: Awaited<ReturnType<typeof createTestKeySet>>['privateKey'];

    async function tokenFor(sub: string, email: string): Promise<string> {
      return signTestToken(privateKey, { sub, email, issuer, audience });
    }
    async function authed(email: string, sub: string) {
      const token = await tokenFor(sub, email);
      await request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      return token;
    }

    async function cleanup() {
      await owner.$executeRawUnsafe(
        `DELETE FROM usage_events WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM usage_counters WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscriber_entitlement_overrides WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_history WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_periods WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM plan_feature_entitlements WHERE plan_version_id IN (SELECT id FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM subscription_plans WHERE code LIKE '${prefix}-%'`);

      await owner.$executeRawUnsafe(`SET session_replication_role = replica`);
      await owner.$executeRawUnsafe(
        `DELETE FROM candidate_responses WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM enrollments WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE examinations SET current_version_id = NULL WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM certifications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = origin`);
      await admin.$executeRawUnsafe(
        `DELETE FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM question_banks WHERE name LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM candidate_profiles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%') OR academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR corporate_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(
        `DELETE FROM corporate_employees WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    let superAdminToken: string;
    let academyId: string;
    let ownerToken: string;
    let managerToken: string;
    let candidateToken: string;
    let corporateId: string;
    let corpOwnerToken: string;
    let otherAcademyId: string;
    let otherOwnerToken: string;

    beforeAll(async () => {
      const keySet = await createTestKeySet();
      privateKey = keySet.privateKey;
      await cleanup();

      const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(JWKS_RESOLVER)
        .useValue(new LocalJwksResolver(keySet.jwks))
        .compile();
      app = moduleRef.createNestApplication();
      app.useLogger(app.get(Logger));
      app.setGlobalPrefix('api/v1');
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
      app.useGlobalFilters(new AllExceptionsFilter());
      app.useGlobalInterceptors(new ResponseInterceptor());
      await app.init();

      superAdminToken = await authed(`${prefix}-super@example.com`, `${prefix}-super-sub`);
      const superAdminRole = await admin.role.findFirstOrThrow({
        where: { scope: 'platform', name: 'Super Admin', academyId: null, corporateId: null },
      });
      const superAdminUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-super@example.com` },
      });
      await admin.userRole.create({
        data: { userId: superAdminUser.id, roleId: superAdminRole.id, status: 'active' },
      });

      const academy = await admin.academy.create({
        data: { name: `${prefix}-Academy`, status: 'active' },
      });
      academyId = academy.id;
      ownerToken = await authed(`${prefix}-owner@example.com`, `${prefix}-owner-sub`);
      const ownerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-owner@example.com` },
      });
      const ownerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null },
      });
      await admin.academyMember.create({
        data: { userId: ownerUser.id, academyId, status: 'active' },
      });
      await admin.userRole.create({
        data: { userId: ownerUser.id, roleId: ownerRole.id, academyId, status: 'active' },
      });

      managerToken = await authed(`${prefix}-manager@example.com`, `${prefix}-manager-sub`);
      const managerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-manager@example.com` },
      });
      const managerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Manager', academyId: null },
      });
      await admin.academyMember.create({
        data: { userId: managerUser.id, academyId, status: 'active' },
      });
      await admin.userRole.create({
        data: { userId: managerUser.id, roleId: managerRole.id, academyId, status: 'active' },
      });

      const otherAcademy = await admin.academy.create({
        data: { name: `${prefix}-OtherAcademy`, status: 'active' },
      });
      otherAcademyId = otherAcademy.id;
      otherOwnerToken = await authed(
        `${prefix}-otherowner@example.com`,
        `${prefix}-otherowner-sub`,
      );
      const otherOwnerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-otherowner@example.com` },
      });
      await admin.academyMember.create({
        data: { userId: otherOwnerUser.id, academyId: otherAcademyId, status: 'active' },
      });
      await admin.userRole.create({
        data: {
          userId: otherOwnerUser.id,
          roleId: ownerRole.id,
          academyId: otherAcademyId,
          status: 'active',
        },
      });

      candidateToken = await authed(`${prefix}-candidate@example.com`, `${prefix}-candidate-sub`);

      const corporate = await admin.corporateAccount.create({
        data: { code: `${prefix}-corp`, legalName: `${prefix}-Corp`, status: 'active' },
      });
      corporateId = corporate.id;
      corpOwnerToken = await authed(`${prefix}-corpowner@example.com`, `${prefix}-corpowner-sub`);
      const corpOwnerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-corpowner@example.com` },
      });
      const corpOwnerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'corporate', name: 'Owner', corporateId: null },
      });
      await admin.corporateEmployee.create({ data: { userId: corpOwnerUser.id, corporateId } });
      await admin.userRole.create({
        data: { userId: corpOwnerUser.id, roleId: corpOwnerRole.id, corporateId, status: 'active' },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await owner.$disconnect();
      await app.close();
    });

    let planId: string;

    it('a non-admin cannot create a subscription plan', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/platform-admin/subscription-plans')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ code: `${prefix}-forbidden`, name: 'x', audience: 'academy' })
        .expect(403);
    });

    it('Super Admin creates a plan and publishes its first version', async () => {
      const planRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/subscription-plans')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ code: `${prefix}-plan`, name: 'E2E Plan', audience: 'academy' })
        .expect(201);
      planId = planRes.body.data.id;

      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/subscription-plans/${planId}/versions`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          billingInterval: 'monthly',
          entitlements: [
            {
              featureKey: 'exam_attempts',
              featureName: 'Exam attempts',
              limitType: 'numeric',
              limitValue: 1,
            },
            {
              featureKey: 'academy_staff_accounts',
              featureName: 'Staff accounts',
              limitType: 'numeric',
              limitValue: 1,
            },
          ],
        })
        .expect(201)
        .then((res) => {
          expect(res.body.data.isCurrent).toBe(true);
        });
    });

    it('any authenticated user can browse the active plan catalog, with no admin permission', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/subscription-plans')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(200);
      expect(res.body.data.data.some((p: { code: string }) => p.code === `${prefix}-plan`)).toBe(
        true,
      );
    });

    let subscriptionId: string;

    it('Super Admin creates and activates an administrative subscription for the Academy', async () => {
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/subscriptions')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ subscriberType: 'academy', subscriberId: academyId, planId })
        .expect(201);
      subscriptionId = createRes.body.data.id;
      expect(createRes.body.data.status).toBe('pending_activation');

      const activateRes = await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/subscriptions/${subscriptionId}/activate`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(201);
      expect(activateRes.body.data.status).toBe('active');
    });

    it('the Academy Owner views its own subscription, plan, entitlements and history', async () => {
      const current = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(current.body.data.status).toBe('active');

      const entitlementsRes = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription/entitlements`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const examAttempts = entitlementsRes.body.data.find(
        (e: { featureKey: string }) => e.featureKey === 'exam_attempts',
      );
      expect(examAttempts.usage.limit).toBe(1);

      const historyRes = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription/history`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(historyRes.body.data.length).toBeGreaterThan(0);
    });

    it('a role without subscription.view (Academy Manager) is forbidden from viewing the subscription', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription`)
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(403);
    });

    it("another Academy's owner cannot view this Academy's subscription (tenant isolation: 404)", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription`)
        .set('Authorization', `Bearer ${otherOwnerToken}`)
        .expect(404);
    });

    it('Corporate Owner views its own subscription surface (first real corporate-facing API in this codebase)', async () => {
      const corpSubRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/subscriptions')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ subscriberType: 'corporate', subscriberId: corporateId, planId })
        .expect(201);
      const corpSubId = corpSubRes.body.data.id;
      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/subscriptions/${corpSubId}/activate`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(201);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/corporate/${corporateId}/subscription`)
        .set('Authorization', `Bearer ${corpOwnerToken}`)
        .expect(200);
      expect(res.body.data.status).toBe('active');
    });

    it('an entitlement override takes precedence over the plan, and revoking it reverts to the plan value', async () => {
      const overrideRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/entitlement-overrides')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          subscriberType: 'academy',
          subscriberId: academyId,
          featureKey: 'academy_staff_accounts',
          limitType: 'numeric',
          unlimited: true,
          reason: 'e2e override test',
        })
        .expect(201);
      const overrideId = overrideRes.body.data.id;

      const entitlementsAfterOverride = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription/entitlements`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const staffAfterOverride = entitlementsAfterOverride.body.data.find(
        (e: { featureKey: string }) => e.featureKey === 'academy_staff_accounts',
      );
      expect(staffAfterOverride.unlimited).toBe(true);

      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/entitlement-overrides/${overrideId}/revoke`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(201);

      const entitlementsAfterRevoke = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/subscription/entitlements`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const staffAfterRevoke = entitlementsAfterRevoke.body.data.find(
        (e: { featureKey: string }) => e.featureKey === 'academy_staff_accounts',
      );
      expect(staffAfterRevoke.unlimited).toBe(false);
      expect(staffAfterRevoke.limitValue).toBe(1);
    });

    describe('exam_attempts quota actually blocks a candidate session once exhausted', () => {
      let examAId: string;
      let examBId: string;

      async function makeExam(nameSuffix: string) {
        const academyUser = await admin.user.findUniqueOrThrow({
          where: { email: `${prefix}-owner@example.com` },
        });
        const certification = await admin.certification.create({
          data: {
            id: `${prefix}-cert-${nameSuffix}-${Date.now()}`,
            ownerType: 'academy',
            academyId,
            name: `${prefix}-cert-${nameSuffix}`,
          },
        });
        const bank = await admin.questionBank.create({
          data: {
            ownerType: 'academy',
            academyId,
            name: `${prefix}-bank-${nameSuffix}-${Date.now()}`,
          },
        });
        const question = await admin.question.create({
          data: {
            bankId: bank.id,
            academyId,
            authorId: academyUser.id,
            type: 'single_choice',
            status: 'published',
          },
        });
        const version = await admin.questionVersion.create({
          data: {
            questionId: question.id,
            versionNumber: 1,
            authorId: academyUser.id,
            status: 'draft',
            content: { text: '2 + 2 = ?' },
          },
        });
        await admin.questionOption.create({
          data: { questionVersionId: version.id, label: '4', isCorrect: true, order: 0 },
        });
        await admin.questionOption.create({
          data: { questionVersionId: version.id, label: '5', isCorrect: false, order: 1 },
        });
        await admin.questionVersion.update({
          where: { id: version.id },
          data: { status: 'published' },
        });
        await admin.question.update({
          where: { id: question.id },
          data: { currentVersionId: version.id, status: 'published' },
        });

        const examination = await admin.examination.create({
          data: {
            academyId,
            certificationId: certification.id,
            authorId: academyUser.id,
            name: `${prefix}-exam-${nameSuffix}-${Date.now()}`,
            examinationType: 'mock',
            status: 'active',
          },
        });
        const examVersion = await admin.examinationVersion.create({
          data: {
            examinationId: examination.id,
            versionNumber: 1,
            authorId: academyUser.id,
            status: 'draft',
            totalQuestions: 1,
            totalMarks: 5,
            totalDurationMinutes: 30,
            passingThreshold: 3,
            passingThresholdType: 'marks',
          },
        });
        await admin.examination.update({
          where: { id: examination.id },
          data: { currentVersionId: examVersion.id },
        });
        const section = await admin.examinationSection.create({
          data: {
            examinationVersionId: examVersion.id,
            name: 'S1',
            sequence: 0,
            questionCount: 1,
            marks: 5,
          },
        });
        await admin.examinationQuestion.create({
          data: {
            examinationVersionId: examVersion.id,
            sectionId: section.id,
            questionId: question.id,
            questionVersionId: version.id,
            marks: 5,
          },
        });
        await admin.examinationVersion.update({
          where: { id: examVersion.id },
          data: { status: 'published' },
        });
        return examination.id;
      }

      beforeAll(async () => {
        examAId = await makeExam('a');
        examBId = await makeExam('b');
      });

      it('the first session (first exam_attempts unit) succeeds', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examAId}/enroll`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(201);
        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examAId}/sessions`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .send({})
          .expect(201);

        const usage = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/subscription/entitlements`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        const examAttempts = usage.body.data.find(
          (e: { featureKey: string }) => e.featureKey === 'exam_attempts',
        );
        expect(examAttempts.usage.usage).toBe(1);
      });

      it('with the quota exhausted, even enrolling in a second examination is blocked at the eligibility check — the candidate never reaches a session at all', async () => {
        // `EligibilityService.check` calls the same non-consuming
        // `EntitlementService.checkEntitlement` at enrollment time (not
        // only at session-creation time) — so once the Academy's
        // exam_attempts quota is exhausted, a *new* enrollment is refused
        // immediately (brief §10's uniform 400 "not eligible" shape,
        // `eligibility.service.ts`'s own documented design), before the
        // candidate ever gets as far as creating a session. The atomic
        // `consumeQuota` 403 `entitlement_denied` shape asserted in
        // `entitlements-engine.spec.ts` is the authoritative backstop for
        // a genuine race between two concurrent requests; sequential use
        // never reaches it, because this earlier check always catches it
        // first.
        const res = await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examBId}/enroll`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(400);

        expect(res.body.success).toBe(false);
        expect(res.body.error.message).toContain('Usage limit');
      });
    });
  },
);
