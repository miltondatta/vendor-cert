import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { NotificationEvent, OrganizationApplication, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  AWAITING_REVIEWER,
  DETAIL_FIELDS,
  EDITABLE,
  missingItems,
  STATUS_LABEL,
} from './application-policy';
import { ApplicationDocuments, type DownloadedDocument } from './application-documents.service';
import { ApplicationNotifier } from './application-notifier.service';
import {
  type Application,
  ApplicationRecords,
  isDuplicate,
  newReference,
  type Tx,
} from './application-records.service';
import type {
  CreateApplicationDto,
  RegisterForApplicantDto,
  SubmitApplicationDto,
  UpdateApplicationDto,
  UploadDocumentDto,
} from './dto/organization-applications.dto';

/**
 * The applicant's side. Every method finds the application by its id *and*
 * its applicant: anyone else gets 404, as if it did not exist. Nothing here
 * returns internal notes, reviewers' names or storage keys.
 */
@Injectable()
export class MyApplicationsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly records: ApplicationRecords,
    private readonly documents: ApplicationDocuments,
    private readonly notifier: ApplicationNotifier,
  ) {}

  async list(userId: string) {
    const rows = await this.admin.organizationApplication.findMany({
      where: { applicantUserId: userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(summary);
  }

  async get(userId: string, id: string) {
    const application = await this.admin.organizationApplication.findFirst({
      where: { id, applicantUserId: userId },
      include: {
        documents: { orderBy: { createdAt: 'asc' } },
        submissions: { orderBy: { version: 'asc' } },
        events: { where: { internal: false }, orderBy: { at: 'asc' } },
      },
    });
    if (!application) throw new NotFoundException('Application not found.');
    const details = Object.fromEntries(DETAIL_FIELDS.map((field) => [field, application[field]]));
    return {
      ...summary(application),
      ...details,
      decisionReason: application.status === 'rejected' ? application.decisionReason : null,
      editable: EDITABLE.includes(application.status),
      missing: missingItems(application, application.documents),
      documents: application.documents
        .filter((d) => !d.supersededAt)
        .map((d) => ({
          id: d.id,
          name: d.name,
          category: d.category,
          sizeBytes: d.sizeBytes,
          uploadedAt: d.createdAt,
          submitted: d.submittedInVersion !== null,
          needsReplacement: d.status === 'needs_replacement',
          note: d.status === 'needs_replacement' ? d.reviewNote : null,
        })),
      submissions: application.submissions.map(({ version, submittedAt, message, documents }) => ({
        version,
        submittedAt,
        message,
        documents: (documents as { name: string }[]).map(({ name }) => name),
      })),
      history: application.events.map(({ id: eventId, kind, text, at, actorUserId }) => ({
        id: eventId,
        kind,
        text,
        at,
        byYou: actorUserId === userId,
      })),
    };
  }

  async create(userId: string, { kind, ...details }: CreateApplicationDto) {
    const { id } = await this.admin.$transaction((tx) =>
      this.insert(tx, userId, userId, { ...details, kind }),
    );
    return this.get(userId, id);
  }

  /** Entered by platform staff: submitted at once, and reviewed like any other. */
  async registerFor(actorUserId: string, { applicantUserId, ...details }: RegisterForApplicantDto) {
    if (details.kind === 'corporate' && !details.organizationCode) {
      throw new BadRequestException('A corporate code is required.');
    }
    const { application, events } = await this.admin.$transaction(async (tx) => {
      const applicant = await tx.user.findUnique({ where: { id: applicantUserId } });
      if (!applicant || applicant.deletedAt || applicant.status !== 'active') {
        throw new BadRequestException('The applicant needs an active VCS account.');
      }
      const { id } = await this.insert(tx, actorUserId, applicantUserId, details);
      const submitted = await this.records.submit(tx, await this.records.lock(tx, id), actorUserId);
      return { application: submitted, events: await this.announce(tx, submitted) };
    });
    await this.notifier.deliver(events);
    return summary(application);
  }

  async update(userId: string, id: string, dto: UpdateApplicationDto) {
    await this.admin.$transaction(async (tx) => {
      const application = await this.own(tx, userId, id);
      assertEditable(application);
      await tx.organizationApplication.update({ where: { id }, data: dto });
      await this.records.recordAudit(tx, application, 'updated', userId, {
        fields: Object.keys(dto),
      });
    });
    return this.get(userId, id);
  }

  async submit(userId: string, id: string, { message }: SubmitApplicationDto) {
    const events = await this.admin.$transaction(async (tx) => {
      const application = await this.own(tx, userId, id);
      if (!EDITABLE.includes(application.status)) {
        throw new ConflictException(
          AWAITING_REVIEWER.includes(application.status)
            ? 'This application has already been submitted.'
            : `This application is "${STATUS_LABEL[application.status]}" and cannot be submitted.`,
        );
      }
      const applicant = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (!applicant.emailVerifiedAt) {
        throw new ForbiddenException('Verify your email address before submitting an application.');
      }
      const missing = missingItems(application, application.documents);
      if (missing.length > 0) {
        throw new BadRequestException({
          message: `The application is not complete. ${missing.join(', ')}`,
          missing,
        });
      }
      return this.announce(tx, await this.records.submit(tx, application, userId, message));
    });
    await this.notifier.deliver(events);
    return this.get(userId, id);
  }

  async withdraw(userId: string, id: string) {
    await this.admin.$transaction(async (tx) => {
      const application = await this.own(tx, userId, id);
      const withdrawn = await this.records.move(tx, application, {
        to: 'withdrawn',
        actorUserId: userId,
        kind: 'withdrawn',
        data: { withdrawnAt: new Date() },
      });
      await this.records.closeOrganization(tx, withdrawn, 'withdrawn');
    });
    return this.get(userId, id);
  }

  async addDocument(
    userId: string,
    id: string,
    file: { originalname: string; buffer: Buffer },
    dto: UploadDocumentDto,
  ) {
    // Before anything is stored, and again under the lock.
    const check = (application: OrganizationApplication): void => {
      if (application.applicantUserId !== userId) throw new NotFoundException();
      assertEditable(application);
    };
    const found = await this.admin.organizationApplication.findFirst({
      where: { id, applicantUserId: userId },
    });
    if (!found) throw new NotFoundException('Application not found.');
    check(found);
    await this.documents.add(id, userId, file, dto, check);
    return this.get(userId, id);
  }

  /** Taken out of the next submission. The file and earlier submissions keep it. */
  async removeDocument(userId: string, id: string, documentId: string) {
    await this.admin.$transaction(async (tx) => {
      const application = await this.own(tx, userId, id);
      assertEditable(application);
      const { count } = await tx.organizationApplicationDocument.updateMany({
        where: { id: documentId, applicationId: id, supersededAt: null },
        data: { supersededAt: new Date() },
      });
      if (count === 0) throw new NotFoundException('Document not found.');
      await this.records.recordAudit(tx, application, 'document_removed', userId, { documentId });
    });
    return this.get(userId, id);
  }

  async readDocument(userId: string, id: string, documentId: string): Promise<DownloadedDocument> {
    const document = await this.admin.organizationApplicationDocument.findFirst({
      where: { id: documentId, application: { id, applicantUserId: userId } },
    });
    if (!document) throw new NotFoundException('Document not found.');
    return this.documents.read(document);
  }

  private async insert(
    tx: Tx,
    actorUserId: string,
    applicantUserId: string,
    { kind, ...details }: CreateApplicationDto,
  ): Promise<OrganizationApplication> {
    const data: Prisma.OrganizationApplicationUncheckedCreateInput = {
      ...details,
      kind,
      applicantUserId,
      reference: newReference(),
      status: 'draft',
    };
    try {
      const application = await tx.organizationApplication.create({ data });
      await this.records.recordAudit(tx, application, 'created', actorUserId, { kind });
      return application;
    } catch (error) {
      if (isDuplicate(error)) {
        throw new ConflictException(
          `There is already an open ${kind === 'academy' ? 'Academy' : 'Corporate'} application for this account.`,
        );
      }
      throw error;
    }
  }

  private async own(tx: Tx, userId: string, id: string): Promise<Application> {
    const application = await this.records.lock(tx, id);
    if (application.applicantUserId !== userId) {
      await this.audit.record({
        actorUserId: userId,
        action: 'application.access.refused',
        targetType: 'organization_application',
        targetId: id,
      });
      throw new NotFoundException('Application not found.');
    }
    return application;
  }

  private async announce(
    tx: Tx,
    application: OrganizationApplication,
  ): Promise<NotificationEvent[]> {
    const notice = application.version === 1 ? 'submitted' : 'resubmitted';
    return [
      ...(await this.notifier.applicant(tx, application, notice)),
      ...(await this.notifier.superAdmins(tx, application, 'awaiting_review')),
    ];
  }
}

function assertEditable({ status }: OrganizationApplication): void {
  if (!EDITABLE.includes(status)) {
    throw new ConflictException(
      `This application is "${STATUS_LABEL[status]}" and cannot be changed now.`,
    );
  }
}

const summary = (a: OrganizationApplication) => ({
  id: a.id,
  reference: a.reference,
  kind: a.kind,
  organizationName: a.organizationName,
  status: a.status,
  version: a.version,
  submittedAt: a.submittedAt,
  decidedAt: a.decidedAt,
  updatedAt: a.updatedAt,
  /** Approved, but the workspace is not open yet. */
  activationPending: a.activationStatus === 'pending',
});
