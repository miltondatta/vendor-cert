import { ConfigService } from '@nestjs/config';
import { type OrganizationKind, PrismaClient, type User } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationProviderRegistry } from '../../src/modules/notifications/notification-provider-registry.service';
import { NotificationTemplatesService } from '../../src/modules/notifications/notification-templates.service';
import type { NotificationDeliverJobData } from '../../src/modules/notifications/notifications.constants';
import { NotificationsProcessor } from '../../src/modules/notifications/notifications.processor';
import {
  NotificationsService,
  type SendNotificationParams,
} from '../../src/modules/notifications/notifications.service';
import { EmailNotificationProvider } from '../../src/modules/notifications/providers/email-notification-provider.service';
import { InAppNotificationProvider } from '../../src/modules/notifications/providers/in-app-notification-provider.service';
import { ApplicationDocuments } from '../../src/modules/organization-applications/application-documents.service';
import { ApplicationNotifier } from '../../src/modules/organization-applications/application-notifier.service';
import { ApplicationRecords } from '../../src/modules/organization-applications/application-records.service';
import { ApplicationReviewService } from '../../src/modules/organization-applications/application-review.service';
import { MyApplicationsService } from '../../src/modules/organization-applications/my-applications.service';
import { OrganizationActivationService } from '../../src/modules/organization-applications/organization-activation.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices, systemRoleId } from './identity';

const canRun = Boolean(
  process.env.APP_ADMIN_DATABASE_URL && process.env.APP_DATABASE_URL && process.env.DATABASE_URL,
);
const url = (value: string | undefined) => ({ get: () => value }) as never;
const PDF = { originalname: 'registration.pdf', buffer: Buffer.from('%PDF-1.7 registration') };

/**
 * User Management Milestone 07 against the real database: every rule about
 * who may move an application where, and what happens when two people, or
 * Keycloak, or the mail queue, get in the way. Only Keycloak, the queue and
 * the file store are stand-ins here; organization-applications.e2e-spec.ts
 * uses the real file store.
 */
export const organizationApplicationsSuite = (kind: OrganizationKind) =>
  describe.skipIf(!canRun)(`Organization applications: ${kind}`, { timeout: 30_000 }, () => {
    const tag = `it-orgapp-${kind}`;
    const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const admin = new AdminPrismaService(url(process.env.APP_ADMIN_DATABASE_URL));
    const tenantContext = new TenantContextService(
      new TenantPrismaService(url(process.env.APP_DATABASE_URL)),
    );
    const audit = new AuditService(admin);
    const identity = identityServices(admin, tenantContext, audit, 'keycloak');
    const { keycloak } = identity;

    const people: User[] = [];
    const jobs: string[] = [];
    let queueDown = false;
    /** Leaves the real Super Admins, and those of suites running now, alone. */
    class OwnNotifications extends NotificationsService {
      override async record(
        tx: Parameters<NotificationsService['record']>[0],
        p: SendNotificationParams,
      ) {
        return people.some(({ id }) => id === p.recipientUserId) ? super.record(tx, p) : [];
      }
    }
    const notifications = new OwnNotifications(
      admin,
      tenantContext,
      new NotificationPreferencesService(tenantContext),
      {
        add: async (_: string, data: NotificationDeliverJobData) => {
          if (queueDown) throw new Error('Redis is down');
          jobs.push(data.eventId);
        },
      } as never,
    );
    const files = new Map<string, Buffer>();
    const storage = {
      put: async (key: string, body: Buffer) => void files.set(key, body),
      get: async (key: string) => files.get(key),
    };
    const webhooks: { eventType: string }[] = [];
    let webhooksDown = false;

    const records = new ApplicationRecords(audit);
    const documents = new ApplicationDocuments(admin, storage as never, records);
    const notifier = new ApplicationNotifier(
      new ConfigService({ app: { corsOrigin: 'http://web.test/' } }),
      notifications,
    );
    const activation = new OrganizationActivationService(
      admin,
      identity.authority,
      keycloak as never,
      identity.sync,
      records,
      notifier,
    );
    const mine = new MyApplicationsService(admin, audit, records, documents, notifier);
    const review = new ApplicationReviewService(
      admin,
      audit,
      identity.roleAssignment,
      records,
      documents,
      notifier,
      activation,
      {
        dispatch: async (event: { eventType: string }) => {
          if (webhooksDown) throw new Error('no');
          webhooks.push(event);
        },
      } as never,
    );

    let count = 0;
    let superAdmin: User;
    let colleague: User;

    async function person(platformRole?: string, data: object = {}): Promise<User> {
      const name = `${tag}-${++count}`;
      const user = await db.user.create({
        data: {
          email: `${name}@example.com`,
          firstName: 'Ada',
          authProviderId: `${name}-sub`,
          emailVerifiedAt: new Date(),
          ...data,
        },
      });
      people.push(user);
      if (platformRole) {
        const roleId = await systemRoleId(db, 'platform', platformRole);
        await db.userRole.create({ data: { userId: user.id, roleId } });
        keycloak.held.set(user.authProviderId as string, new Set([platformRole]));
      }
      return user;
    }

    const details = () => {
      const n = ++count;
      return {
        kind,
        organizationName: `${tag}-Org ${n}`,
        organizationCode: kind === 'corporate' ? `${tag}-${n}` : undefined,
        contactName: 'Ada Lovelace',
        contactEmail: `contact-${n}@example.com`,
        contactPhone: '+31 20 000 0000',
        addressLine: 'Keizersgracht 1',
        country: 'Netherlands',
        businessRegistrationRef: `${tag}-REG-${n}`,
      };
    };
    async function draft(by: User, change: object = {}): Promise<string> {
      const { id } = await mine.create(by.id, { ...details(), ...change });
      await mine.addDocument(by.id, id, PDF, { category: 'registration' });
      return id;
    }
    async function submitted(by: User, change: object = {}): Promise<string> {
      const id = await draft(by, change);
      await mine.submit(by.id, id, {});
      return id;
    }
    async function verifyDocuments(id: string): Promise<void> {
      const { documents: rows } = await row(id);
      for (const d of rows.filter((x) => !x.supersededAt)) {
        await review.reviewDocument(superAdmin.id, id, d.id, { status: 'verified' });
      }
    }
    async function ready(by: User, change: object = {}): Promise<string> {
      const id = await submitted(by, change);
      await review.startReview(superAdmin.id, id);
      await verifyDocuments(id);
      return id;
    }
    const row = (id: string) =>
      db.organizationApplication.findUniqueOrThrow({
        where: { id },
        include: {
          documents: true,
          events: true,
          submissions: true,
          academy: true,
          corporate: true,
        },
      });
    const organization = async (id: string) => {
      const { academy, corporate } = await row(id);
      return academy ?? corporate;
    };
    const memberships = async (id: string) => {
      const { academyId, corporateId } = await row(id);
      return academyId
        ? db.academyMember.findMany({ where: { academyId } })
        : db.corporateEmployee.findMany({ where: { corporateId: corporateId as string } });
    };
    const roles = async (id: string) => {
      const { academyId, corporateId } = await row(id);
      return db.userRole.findMany({ where: { academyId, corporateId }, include: { role: true } });
    };
    const notices = async (id: string, user: User) =>
      (
        await db.notificationEvent.findMany({
          where: { referenceId: id, recipientUserId: user.id, channel: 'email' },
          orderBy: { createdAt: 'asc' },
        })
      ).map(({ eventType }) => eventType.replace('organization_application.', ''));
    const audited = async (id: string) =>
      (await db.auditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: 'asc' } })).map(
        ({ action }) => action,
      );
    const settled = async (work: Promise<unknown>[]) =>
      (await Promise.allSettled(work)).map(({ status }) => status).sort();

    async function cleanup(): Promise<void> {
      const users = `(SELECT id FROM users WHERE email LIKE '${tag}-%')`;
      const apps = `(SELECT id FROM academy_applications WHERE organization_name LIKE '${tag}-%')`;
      const academies = `(SELECT id FROM academies WHERE name LIKE '${tag}-%')`;
      const corporates = `(SELECT id FROM corporate_accounts WHERE legal_name LIKE '${tag}-%')`;
      for (const sql of [
        `DELETE FROM notification_events WHERE recipient_user_id IN ${users}`,
        `DELETE FROM academy_application_events WHERE application_id IN ${apps}`,
        `DELETE FROM academy_application_documents WHERE application_id IN ${apps}`,
        `DELETE FROM academy_application_submissions WHERE application_id IN ${apps}`,
        `DELETE FROM academy_applications WHERE id IN ${apps}`,
        `DELETE FROM user_roles WHERE user_id IN ${users}`,
        `DELETE FROM academy_members WHERE academy_id IN ${academies}`,
        `DELETE FROM corporate_employees WHERE corporate_id IN ${corporates}`,
        `DELETE FROM academies WHERE name LIKE '${tag}-%'`,
        `DELETE FROM corporate_accounts WHERE legal_name LIKE '${tag}-%'`,
        `DELETE FROM users WHERE email LIKE '${tag}-%'`,
      ]) {
        await db.$executeRawUnsafe(sql);
      }
    }

    beforeAll(async () => {
      await cleanup();
      superAdmin = await person('Super Admin');
      colleague = await person('Super Admin');
    }, 30_000);
    beforeEach(() => {
      keycloak.failing = false;
      keycloak.failingWrites = false;
      queueDown = false;
      webhooksDown = false;
    });
    afterAll(async () => {
      await cleanup();
      await db.$disconnect();
      await admin.$disconnect();
    }, 30_000);

    it('goes from draft to an open organization, step by step', async () => {
      const applicant = await person();
      const id = await draft(applicant);
      expect(await row(id)).toMatchObject({ status: 'draft', academyId: null, corporateId: null });

      const sent = await mine.submit(applicant.id, id, {});
      expect(sent).toMatchObject({ status: 'pending_review', version: 1, editable: false });
      const closed = kind === 'academy' ? 'pending' : 'pending_approval';
      expect((await organization(id))?.status).toBe(closed);
      expect(await memberships(id)).toHaveLength(0);

      await review.startReview(superAdmin.id, id);
      expect(await row(id)).toMatchObject({
        status: 'under_review',
        reviewerUserId: superAdmin.id,
        reviewStartedAt: expect.any(Date),
      });
      await expect(review.approve(superAdmin.id, id, 1)).rejects.toThrow(/not verified yet/i);
      await verifyDocuments(id);
      expect(await review.approve(superAdmin.id, id, 1)).toBe(true);

      expect(await row(id)).toMatchObject({
        status: 'approved',
        decidedByUserId: superAdmin.id,
        decidedAt: expect.any(Date),
        activationStatus: 'completed',
        activationError: null,
      });
      expect((await organization(id))?.status).toBe('active');
      expect(await memberships(id)).toMatchObject([
        { userId: applicant.id, status: 'active', provisioningStatus: 'confirmed' },
      ]);
      const held = await roles(id);
      expect(held.map(({ role, status }) => [role.name, status])).toEqual([
        [kind === 'academy' ? 'Academy Owner' : 'Owner', 'active'],
      ]);
      // Keycloak has the one group, and no platform role.
      const { academyId, corporateId } = await row(id);
      expect([...keycloak.held.get(applicant.authProviderId as string)!]).toEqual([
        academyId ? `/academies/${academyId}/Owner` : `/corporates/${corporateId}/Owner`,
      ]);
      expect(await db.userRole.count({ where: { userId: applicant.id } })).toBe(1);

      expect(await notices(id, applicant)).toEqual([
        'submitted',
        'under_review',
        'approved',
        'activated',
      ]);
      expect(await notices(id, colleague)).toEqual(['awaiting_review']);
      expect(webhooks.map(({ eventType }) => eventType)).toContain(`${kind}.approved`);
      expect(await audited(id)).toEqual(
        expect.arrayContaining([
          'application.created',
          'application.submitted',
          'application.review_started',
          'application.document_reviewed',
          'application.approved',
          'application.activated',
        ]),
      );
    });

    it('asks for information, keeps both versions, and returns to the queue', async () => {
      const applicant = await person();
      const id = await submitted(applicant);
      await review.startReview(superAdmin.id, id);
      const [first] = (await row(id)).documents;
      await review.reviewDocument(superAdmin.id, id, first!.id, {
        status: 'needs_replacement',
        note: 'The date cannot be read.',
      });
      await review.requestInformation(superAdmin.id, id, 1, 'Please send a readable extract.');

      const asked = await mine.get(applicant.id, id);
      expect(asked).toMatchObject({ status: 'more_info_required', editable: true });
      expect(asked.documents[0]).toMatchObject({ note: 'The date cannot be read.' });
      expect(asked.history.at(-1)).toMatchObject({ text: 'Please send a readable extract.' });
      await expect(mine.submit(applicant.id, id, {})).rejects.toThrow(/not complete/);

      await mine.update(applicant.id, id, { contactPhone: '+31 20 111 1111' });
      await mine.addDocument(
        applicant.id,
        id,
        { originalname: 'better.pdf', buffer: Buffer.from('%PDF-1.7 better') },
        { category: 'registration', replacesDocumentId: first!.id },
      );
      await mine.submit(applicant.id, id, { message: 'Here it is.' });

      const after = await row(id);
      expect(after).toMatchObject({ status: 'resubmitted', version: 2 });
      expect(after.submissions.map((s) => s.data as { contactPhone: string })).toMatchObject([
        { contactPhone: '+31 20 000 0000' },
        { contactPhone: '+31 20 111 1111' },
      ]);
      expect(after.documents.map((d) => [d.submittedInVersion, d.supersededAt !== null])).toEqual([
        [1, true],
        [2, false],
      ]);
      expect(files.has(first!.storageKey as string)).toBe(true);
      expect(await notices(id, colleague)).toEqual(['awaiting_review', 'awaiting_review']);

      // A decision needs a new review, and must be about what is there now.
      await expect(review.approve(superAdmin.id, id, 2)).rejects.toThrow(/cannot become/);
      await review.startReview(colleague.id, id);
      await verifyDocuments(id);
      await expect(review.approve(superAdmin.id, id, 1)).rejects.toThrow(/newer version/);
      await expect(review.reject(superAdmin.id, id, 1, 'Not suitable.')).rejects.toThrow(
        /newer version/,
      );
      expect(await review.approve(superAdmin.id, id, 2)).toBe(true);
    });

    it('rejects for good, keeps the data, and lets the applicant start again', async () => {
      const applicant = await person();
      const again = details();
      const id = await ready(applicant, again);
      await review.reject(superAdmin.id, id, 1, 'The registration number does not exist.');

      const after = await row(id);
      expect(after).toMatchObject({
        status: 'rejected',
        decisionReason: 'The registration number does not exist.',
        activationStatus: 'not_started',
      });
      expect(after.submissions).toHaveLength(1);
      expect((await organization(id))?.status).toBe('rejected');
      expect(await memberships(id)).toHaveLength(0);
      expect(await notices(id, applicant)).toContain('rejected');
      expect((await mine.get(applicant.id, id)).decisionReason).toMatch(/does not exist/);

      for (const forbidden of [
        () => review.approve(superAdmin.id, id, 1),
        () => review.startReview(superAdmin.id, id),
        () => review.requestInformation(superAdmin.id, id, 1, 'One more thing, please.'),
        () => mine.submit(applicant.id, id, {}),
        () => mine.withdraw(applicant.id, id),
        () => mine.update(applicant.id, id, { city: 'Utrecht' }),
        () => mine.addDocument(applicant.id, id, PDF, { category: 'other' }),
        () => review.retryActivation(superAdmin.id, id),
      ]) {
        await expect(forbidden()).rejects.toMatchObject({ status: 409 });
      }
      // Same name, number and code: the rejected organization is not in the way.
      expect(await review.approve(superAdmin.id, await ready(applicant, again), 1)).toBe(true);
    });

    it('can be withdrawn until the review starts, and then is out of reach', async () => {
      const applicant = await person();
      const id = await submitted(applicant);
      await mine.withdraw(applicant.id, id);
      expect((await organization(id))?.status).toBe('withdrawn');
      for (const forbidden of [
        () => review.startReview(superAdmin.id, id),
        () => review.approve(superAdmin.id, id, 1),
        () => review.reject(superAdmin.id, id, 1, 'Too late anyway.'),
        () => mine.submit(applicant.id, id, {}),
      ]) {
        await expect(forbidden()).rejects.toMatchObject({ status: 409 });
      }
      const next = await ready(applicant);
      await expect(mine.withdraw(applicant.id, next)).rejects.toMatchObject({ status: 409 });
    });

    it('takes a submission only when complete and from a verified address', async () => {
      const unverified = await person(undefined, { emailVerifiedAt: null });
      const id = await draft(unverified);
      await expect(mine.submit(unverified.id, id, {})).rejects.toMatchObject({ status: 403 });

      const applicant = await person();
      const bare = await mine.create(applicant.id, { kind, organizationName: `${tag}-Bare` });
      await expect(mine.submit(applicant.id, bare.id, {})).rejects.toThrow(
        /Contact name.*Business registration/,
      );
      expect((await row(bare.id)).status).toBe('draft');
      await expect(
        mine.addDocument(
          applicant.id,
          bare.id,
          { originalname: 'x.pdf', buffer: Buffer.from('<html>') },
          { category: 'registration' },
        ),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('survives double submissions and double starts', async () => {
      const applicant = await person();
      const starts = [1, 2, 3].map(() => mine.create(applicant.id, details()));
      expect(await settled(starts)).toEqual(['fulfilled', 'rejected', 'rejected']);
      const { id } = await db.organizationApplication.findFirstOrThrow({
        where: { applicantUserId: applicant.id },
      });
      await mine.addDocument(applicant.id, id, PDF, { category: 'registration' });
      const submits = [1, 2, 3].map(() => mine.submit(applicant.id, id, {}));
      expect(await settled(submits)).toEqual(['fulfilled', 'rejected', 'rejected']);
      expect((await row(id)).submissions).toHaveLength(1);
      expect(await notices(id, applicant)).toEqual(['submitted']);
      expect(
        kind === 'academy'
          ? await db.academy.count({ where: { applications: { some: { id } } } })
          : await db.corporateAccount.count({ where: { applications: { some: { id } } } }),
      ).toBe(1);
    });

    it('takes one decision when several arrive together', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      const outcomes = await settled([
        review.approve(superAdmin.id, id, 1),
        review.reject(colleague.id, id, 1, 'Decided at the same time.'),
        review.approve(colleague.id, id, 1),
        review.requestInformation(colleague.id, id, 1, 'Asked at the same time.'),
      ]);
      expect(outcomes).toEqual(['fulfilled', 'rejected', 'rejected', 'rejected']);
      const { status, events } = await row(id);
      expect(events.filter((e) => e.previousStatus === 'under_review')).toHaveLength(1);
      expect((await organization(id))?.status).toBe(
        status === 'approved' ? 'active' : status === 'rejected' ? 'rejected' : expect.any(String),
      );
      expect(await memberships(id)).toHaveLength(status === 'approved' ? 1 : 0);
    });

    it('approves two applications for the same organization only once', async () => {
      const same = {
        organizationName: `${tag}-Twin ${++count}`,
        businessRegistrationRef: `${tag}-twin`,
      };
      const a = await ready(await person(), same);
      const b = await ready(await person(), {
        ...same,
        organizationName: `${same.organizationName} BV`,
      });
      expect(
        await settled([review.approve(superAdmin.id, a, 1), review.approve(colleague.id, b, 1)]),
      ).toEqual(['fulfilled', 'rejected']);
      const left = (await row(a)).status === 'approved' ? b : a;
      await expect(review.approve(superAdmin.id, left, 1)).rejects.toThrow(/already exists/);
    });

    it('is decided by Super Admins only, and never about their own organization', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      const others = [
        applicant,
        await person('Platform Admin'),
        await person('Platform Support'),
        await person('Finance Administrator'),
      ];
      for (const { id: actor } of others) {
        for (const forbidden of [
          () => review.approve(actor, id, 1),
          () => review.reject(actor, id, 1, 'I should not be able to.'),
          () => review.requestInformation(actor, id, 1, 'I should not be able to.'),
          () => review.startReview(actor, id),
          () => review.addNote(actor, id, 'x'),
          () => review.retryActivation(actor, id),
          () => review.readDocument(actor, id, 'x'),
        ]) {
          await expect(forbidden()).rejects.toMatchObject({ status: 403 });
        }
      }
      expect((await row(id)).status).toBe('under_review');
      expect((await audited(id)).filter((a) => a === 'application.approve.refused')).toHaveLength(
        4,
      );

      // A Super Admin in VCS whose role Keycloak no longer has.
      const former = await person('Super Admin');
      keycloak.held.get(former.authProviderId as string)!.clear();
      await expect(review.approve(former.id, id, 1)).rejects.toMatchObject({ status: 403 });

      // Conflicts of interest: applicant, named contact, member of the organization.
      const own = await person('Super Admin');
      const ownId = await submitted(own);
      await expect(review.startReview(own.id, ownId)).rejects.toThrow(/part of/);
      const contact = await submitted(await person(), { contactEmail: own.email.toUpperCase() });
      await expect(review.startReview(own.id, contact)).rejects.toThrow(/part of/);
      expect(await review.get({ id: own.id, isSuperAdmin: true }, ownId)).toMatchObject({
        conflictOfInterest: true,
        canDecide: false,
      });
      expect(await notices(ownId, own)).toEqual(['submitted']); // not asked to review it
    });

    it('stays closed while Keycloak is down, says so, and opens by itself later', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      keycloak.failingWrites = true;
      expect(await review.approve(superAdmin.id, id, 1)).toBe(false);

      expect(await row(id)).toMatchObject({
        status: 'approved',
        activationStatus: 'pending',
        activationAttempts: 1,
        activationError: 'keycloak_unavailable',
      });
      expect((await organization(id))?.status).toMatch(/^pending/);
      expect((await mine.get(applicant.id, id)).activationPending).toBe(true);
      expect(JSON.stringify(await mine.get(applicant.id, id))).not.toContain('keycloak');
      expect(await notices(id, colleague)).toEqual(['awaiting_review', 'activation_failed']);

      // Still down: nothing changes, and nobody is told twice.
      expect(await review.retryActivation(superAdmin.id, id)).toBe(false);
      expect(await notices(id, colleague)).toEqual(['awaiting_review', 'activation_failed']);

      keycloak.failingWrites = false;
      // Old enough for the sweep, unlike what a suite running next to this one has waiting.
      await db.organizationApplication.update({
        where: { id },
        data: { decidedAt: new Date(Date.now() - 120_000) },
      });
      await activation.reconcile();
      expect((await organization(id))?.status).toBe('active');
      expect(await row(id)).toMatchObject({
        activationStatus: 'completed',
        activationAttempts: 2,
        activationError: null,
      });
      // Repeating it changes nothing.
      expect(await activation.activate(id)).toBe(true);
      expect(await settled([activation.activate(id), activation.activate(id)])).toEqual([
        'fulfilled',
        'fulfilled',
      ]);
      expect(await memberships(id)).toHaveLength(1);
      expect(await roles(id)).toHaveLength(1);
      expect((await notices(id, applicant)).filter((n) => n === 'activated')).toHaveLength(1);
    });

    it('opens once when two retries run together', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      keycloak.failingWrites = true;
      await review.approve(superAdmin.id, id, 1);
      keycloak.failingWrites = false;
      await Promise.all([
        review.retryActivation(superAdmin.id, id),
        activation.activate(id),
        activation.activate(id),
      ]);
      expect((await notices(id, applicant)).filter((n) => n === 'activated')).toHaveLength(1);
      expect((await row(id)).events.filter((e) => e.kind === 'activated')).toHaveLength(1);
      expect(await roles(id)).toHaveLength(1);
    });

    it('does not open for an Owner who was suspended in the meantime', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      keycloak.failingWrites = true;
      await review.approve(superAdmin.id, id, 1);
      await db.user.update({ where: { id: applicant.id }, data: { status: 'suspended' } });
      keycloak.failingWrites = false;
      expect(await review.retryActivation(superAdmin.id, id)).toBe(false);
      expect((await row(id)).activationError).toBe('owner_not_active');
      expect((await organization(id))?.status).toMatch(/^pending/);
      await db.user.update({ where: { id: applicant.id }, data: { status: 'active' } });
      expect(await review.retryActivation(superAdmin.id, id)).toBe(true);
    });

    it('decides although notifications and webhooks fail, and sends them later', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      // Nothing works through the queue here, so what earlier tests left counts as sent.
      await db.notificationEvent.updateMany({
        where: { recipientUserId: { in: people.map((p) => p.id) } },
        data: { status: 'sent' },
      });
      queueDown = true;
      webhooksDown = true;
      jobs.length = 0;
      expect(await review.approve(superAdmin.id, id, 1)).toBe(true);
      expect(jobs).toEqual([]);

      queueDown = false;
      await notifications.requeueStranded(new Date(Date.now() + 6 * 60_000));
      const events = await db.notificationEvent.findMany({
        where: { referenceId: id, eventType: { endsWith: '.approved' } },
      });
      expect(events).toHaveLength(2);
      expect(jobs).toEqual(expect.arrayContaining(events.map((e) => e.id)));
    });

    it('sends mail that names the application and links to it, without the reason', async () => {
      const applicant = await person();
      const id = await ready(applicant, { organizationName: `${tag}-Line\r\nBcc: x@example.com` });
      await review.reject(superAdmin.id, id, 1, 'A reason that stays in VCS.');
      const smtp = {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        user: process.env.SMTP_USER || undefined,
        password: process.env.SMTP_PASSWORD || undefined,
        from: process.env.SMTP_FROM,
      };
      const mailpit = process.env.MAILPIT_URL ?? `http://${process.env.SMTP_HOST}:8025`;
      // Mailpit keeps what earlier runs sent to the same address; newest first.
      const inbox = async () =>
        (await (
          await fetch(
            `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${applicant.email}"`)}`,
          )
        ).json()) as { messages: { ID: string; Subject: string; Bcc: unknown[] | null }[] };
      const before = (await inbox()).messages.length;
      const processor = new NotificationsProcessor(
        admin,
        new NotificationProviderRegistry(
          new InAppNotificationProvider(),
          new EmailNotificationProvider({ get: () => smtp } as never),
        ),
        new NotificationTemplatesService(admin, audit),
      );
      const event = await db.notificationEvent.findFirstOrThrow({
        where: { referenceId: id, eventType: { endsWith: '.rejected' }, channel: 'email' },
      });
      const job = { data: { eventId: event.id }, attemptsMade: 0, opts: { attempts: 5 } };
      await processor.process(job as Job<NotificationDeliverJobData>);
      await processor.process(job as Job<NotificationDeliverJobData>); // queued twice, sent once
      expect(
        await db.notificationEvent.findUniqueOrThrow({ where: { id: event.id } }),
      ).toMatchObject({ status: 'sent', attempts: 1 });

      const found = await inbox();
      expect(found.messages).toHaveLength(before + 1);
      expect(found.messages[0]!.Subject).toContain('Decision on your application');
      expect(found.messages[0]!.Bcc ?? []).toEqual([]);
      const mail = (await (
        await fetch(`${mailpit}/api/v1/message/${found.messages[0]!.ID}`)
      ).json()) as { Text: string };
      expect(mail.Text).toContain((await row(id)).reference);
      expect(mail.Text).toContain('http://web.test/apply/organization');
      expect(mail.Text).not.toMatch(/A reason that stays|\{\{/);
    });

    it('keeps internal notes, reviewers and file locations from the applicant', async () => {
      const applicant = await person();
      const id = await ready(applicant);
      await review.addNote(superAdmin.id, id, 'INTERNAL: check with the registry.');
      const seen = JSON.stringify(await mine.get(applicant.id, id));
      expect(seen).not.toMatch(/INTERNAL|storageKey|organization-applications\//);
      expect(seen).not.toContain(superAdmin.id);

      const full = JSON.stringify(await review.history({ isSuperAdmin: true }, id));
      expect(full).toContain('INTERNAL');
      const limited = await review.history({ isSuperAdmin: false }, id);
      expect(JSON.stringify(limited)).not.toContain('INTERNAL');
      expect(limited.audit).toEqual([]);
      // Nor does the note's text reach the audit trail.
      const trail = await db.auditLog.findMany({ where: { targetId: id } });
      expect(JSON.stringify(trail)).not.toContain('INTERNAL');
    });

    it("hides one applicant's application from another, and drafts from reviewers", async () => {
      const applicant = await person();
      const stranger = await person();
      const id = await draft(applicant);
      const [document] = (await row(id)).documents;
      for (const forbidden of [
        () => mine.get(stranger.id, id),
        () => mine.update(stranger.id, id, { city: 'x' }),
        () => mine.submit(stranger.id, id, {}),
        () => mine.withdraw(stranger.id, id),
        () => mine.addDocument(stranger.id, id, PDF, { category: 'other' }),
        () => mine.removeDocument(stranger.id, id, document!.id),
        () => mine.readDocument(stranger.id, id, document!.id),
        () => review.get({ id: superAdmin.id, isSuperAdmin: true }, id),
        () => review.history({ isSuperAdmin: true }, id),
        () => review.startReview(superAdmin.id, id),
        () => review.addNote(superAdmin.id, id, 'x'),
        () => review.readDocument(superAdmin.id, id, document!.id),
      ]) {
        await expect(forbidden()).rejects.toMatchObject({ status: 404 });
      }
      expect(await mine.list(stranger.id)).toEqual([]);
      expect((await mine.readDocument(applicant.id, id, document!.id)).body).toEqual(PDF.buffer);
    });

    it('finds, filters and sorts what has been submitted', async () => {
      const applicant = await person(undefined, { firstName: `${tag}-Zed`, lastName: 'Queue' });
      const id = await submitted(applicant);
      const { reference, organizationName } = await row(id);
      const list = async (query: object) =>
        (await review.list({ page: 1, pageSize: 50, ...query } as never)).data.map((a) => a.id);
      const today = new Date().toISOString().slice(0, 10);
      for (const search of [reference, organizationName, applicant.email, applicant.firstName]) {
        expect(await list({ search })).toEqual([id]);
      }
      const found = { search: reference };
      expect(await list({ ...found, kind, status: 'pending_review' })).toEqual([id]);
      expect(await list({ ...found, status: 'approved' })).toEqual([]);
      expect(await list({ ...found, submittedFrom: today, submittedTo: today })).toEqual([id]);
      expect(await list({ ...found, submittedFrom: '2099-01-01' })).toEqual([]);
      const names = async (order: string) =>
        (
          await review.list({
            page: 1,
            pageSize: 50,
            search: tag,
            sort: 'organizationName',
            order,
          } as never)
        ).data.map((a) => a.organizationName);
      const up = await names('asc');
      expect(up.length).toBeGreaterThan(3);
      expect((await names('desc'))[0]).not.toBe(up[0]);
      expect((await review.summary()).byStatus.pending_review).toBeGreaterThan(0);
    });

    it('registered for someone by staff, waits for the same decision', async () => {
      const applicant = await person();
      const entered = await mine.registerFor(superAdmin.id, {
        ...details(),
        applicantUserId: applicant.id,
      });
      expect(entered.status).toBe('pending_review');
      expect((await organization(entered.id))?.status).toMatch(/^pending/);
      await review.startReview(superAdmin.id, entered.id);
      await expect(review.approve(superAdmin.id, entered.id, 1)).rejects.toThrow(
        /Business registration/,
      );
      const gone = await person(undefined, { status: 'suspended' });
      await expect(
        mine.registerFor(superAdmin.id, { ...details(), applicantUserId: gone.id }),
      ).rejects.toMatchObject({ status: 400 });
    });
  });
