import { randomInt } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  type OrganizationApplication,
  type OrganizationApplicationDocument,
  type OrganizationApplicationStatus,
} from '@prisma/client';
import type { Tenant } from '../../common/security/keycloak-target';
import { AuditService } from '../audit/audit.service';
import { canMove, missingItems, snapshot, STATUS_LABEL } from './application-policy';

export type Tx = Prisma.TransactionClient;
export type Application = OrganizationApplication & {
  documents: OrganizationApplicationDocument[];
};

// No 0/O or 1/I, so a reference can be read out over the phone.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newReference = (): string =>
  `APP-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export const tenantOf = ({ academyId, corporateId }: OrganizationApplication): Tenant =>
  academyId ? { academyId } : corporateId ? { corporateId } : {};

export interface Move {
  to: OrganizationApplicationStatus;
  actorUserId: string;
  /** Timeline entry and audit action, for example `approved` and `application.approved`. */
  kind: string;
  /** Visible to the applicant. */
  text?: string;
  data?: Prisma.OrganizationApplicationUncheckedUpdateInput;
}

/** What applicant, reviewer and activation have in common: locking, status changes and the organization behind an application. */
@Injectable()
export class ApplicationRecords {
  constructor(private readonly audit: AuditService) {}

  /** Everything about one application happens one after the other, so every check below sees the final state. */
  async lock(tx: Tx, id: string): Promise<Application> {
    await tx.$queryRaw`SELECT id FROM academy_applications WHERE id = ${id} FOR UPDATE`;
    const application = await tx.organizationApplication.findUnique({
      where: { id },
      include: { documents: { orderBy: { createdAt: 'asc' } } },
    });
    if (!application) throw new NotFoundException('Application not found.');
    return application;
  }

  async move(tx: Tx, application: Application, move: Move): Promise<OrganizationApplication> {
    if (!canMove(application.status, move.to)) {
      throw new ConflictException(
        `This application is "${STATUS_LABEL[application.status]}", so it cannot become "${STATUS_LABEL[move.to]}".`,
      );
    }
    const updated = await tx.organizationApplication.update({
      where: { id: application.id },
      data: { ...move.data, status: move.to },
    });
    await tx.organizationApplicationEvent.create({
      data: {
        applicationId: application.id,
        actorUserId: move.actorUserId,
        kind: move.kind,
        text: move.text,
        previousStatus: application.status,
        newStatus: move.to,
      },
    });
    await this.recordAudit(tx, updated, move.kind, move.actorUserId, {
      previousStatus: application.status,
      newStatus: move.to,
      reason: move.text,
    });
    return updated;
  }

  recordAudit(
    tx: Tx,
    application: OrganizationApplication,
    kind: string,
    actorUserId: string | undefined,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    return this.audit.recordIn(tx, {
      actorUserId,
      action: `application.${kind}`,
      targetType: 'organization_application',
      targetId: application.id,
      academyId: application.academyId ?? undefined,
      corporateId: application.corporateId ?? undefined,
      metadata: {
        reference: application.reference,
        version: application.version,
        result: 'success',
        ...metadata,
      },
    });
  }

  /** First submission and every later one: keeps a copy, and brings the closed organization up to date. */
  async submit(
    tx: Tx,
    application: Application,
    actorUserId: string,
    message?: string,
  ): Promise<OrganizationApplication> {
    const version = application.version + 1;
    const now = new Date();
    const organization = await this.saveOrganization(tx, application);
    await tx.organizationApplicationDocument.updateMany({
      where: { applicationId: application.id, submittedInVersion: null, supersededAt: null },
      data: { submittedInVersion: version },
    });
    const current = application.documents.filter((d) => !d.supersededAt);
    await tx.organizationApplicationSubmission.create({
      data: {
        applicationId: application.id,
        version,
        data: snapshot(application),
        documents: current.map(({ id, name, category }) => ({ id, name, category })),
        message,
        submittedByUserId: actorUserId,
        submittedAt: now,
      },
    });
    const first = application.version === 0;
    return this.move(tx, application, {
      to: first ? 'pending_review' : 'resubmitted',
      actorUserId,
      kind: first ? 'submitted' : 'resubmitted',
      text: message,
      data: { ...organization, version, ...(first ? { submittedAt: now } : {}) },
    });
  }

  /** The organization exists from the first submission, but closed: only activation opens it. */
  private async saveOrganization(tx: Tx, a: Application): Promise<Tenant> {
    const contact = {
      contactEmail: a.contactEmail,
      contactPhone: a.contactPhone,
      addressLine: a.addressLine,
      city: a.city,
      region: a.region,
      country: a.country,
      postalCode: a.postalCode,
    };
    if (a.kind === 'academy') {
      const data = {
        ...contact,
        name: a.organizationName,
        academyType: a.academyType,
        website: a.website,
        primaryContactName: a.contactName,
        businessRegistrationRef: a.businessRegistrationRef,
        taxIdRef: a.taxIdRef,
      };
      if (a.academyId) {
        await tx.academy.update({ where: { id: a.academyId }, data });
        return { academyId: a.academyId };
      }
      const { id } = await tx.academy.create({ data: { ...data, status: 'pending' } });
      return { academyId: id };
    }
    const data = {
      ...contact,
      code: a.organizationCode ?? '',
      legalName: a.organizationName,
      organizationSize: a.organizationSize,
      primaryAdminUserId: a.applicantUserId,
    };
    try {
      if (a.corporateId) {
        await tx.corporateAccount.update({ where: { id: a.corporateId }, data });
        return { corporateId: a.corporateId };
      }
      const { id } = await tx.corporateAccount.create({
        data: { ...data, status: 'pending_approval' },
      });
      return { corporateId: id };
    } catch (error) {
      if (isDuplicate(error)) {
        throw new ConflictException(
          'This corporate code is already in use. Choose a different one.',
        );
      }
      throw error;
    }
  }

  /** After a rejection or withdrawal. The records stay; a Corporate gives its code back. */
  async closeOrganization(
    tx: Tx,
    application: OrganizationApplication,
    status: 'rejected' | 'withdrawn',
  ): Promise<void> {
    if (application.academyId) {
      await tx.academy.update({ where: { id: application.academyId }, data: { status } });
    } else if (application.corporateId) {
      await tx.corporateAccount.update({
        where: { id: application.corporateId },
        data: { status, code: `${application.organizationCode ?? ''}#${application.reference}` },
      });
    }
  }

  /** Everything that stands in the way of approval, in words for the reviewer. Empty when it can be approved. */
  async approvalBlockers(tx: Tx, application: Application): Promise<string[]> {
    const blockers = missingItems(application, application.documents).map(
      (item) => `Still needed from the applicant: ${item}.`,
    );
    blockers.push(
      ...application.documents
        .filter((d) => !d.supersededAt && d.status !== 'verified')
        .filter((d) => d.status !== 'needs_replacement')
        .map((d) => `Not verified yet: ${d.name}.`),
    );
    const applicant = application.applicantUserId
      ? await tx.user.findUnique({ where: { id: application.applicantUserId } })
      : null;
    if (!applicant) blockers.push('No applicant account is linked.');
    else {
      if (applicant.status !== 'active' || applicant.deletedAt) {
        blockers.push('The applicant’s account is not active.');
      }
      if (!applicant.emailVerifiedAt) blockers.push('The applicant’s email is not verified.');
      if (!applicant.authProviderId) blockers.push('The applicant has never signed in.');
    }
    if (await this.duplicateOrganization(tx, application)) {
      blockers.push(
        'An organization of this kind with the same name or registration number already exists.',
      );
    }
    return blockers;
  }

  private async duplicateOrganization(tx: Tx, a: Application): Promise<boolean> {
    const approved = {
      id: { not: a.id },
      kind: a.kind,
      status: 'approved' as const,
      OR: [
        { organizationName: { equals: a.organizationName, mode: 'insensitive' as const } },
        ...(a.businessRegistrationRef
          ? [
              {
                businessRegistrationRef: {
                  equals: a.businessRegistrationRef,
                  mode: 'insensitive' as const,
                },
              },
            ]
          : []),
      ],
      // A terminated organization no longer stands in the way.
      ...(a.kind === 'academy'
        ? { academy: { status: { not: 'terminated' as const } } }
        : { corporate: { status: { not: 'terminated' as const } } }),
    };
    if ((await tx.organizationApplication.count({ where: approved })) > 0) return true;
    // Also organizations that are older than applications.
    const open = { in: ['active' as const, 'suspended' as const] };
    const name = { equals: a.organizationName, mode: 'insensitive' as const };
    return a.kind === 'academy'
      ? (await tx.academy.count({
          where: { name, status: open, id: { not: a.academyId ?? '' } },
        })) > 0
      : (await tx.corporateAccount.count({
          where: { legalName: name, status: open, id: { not: a.corporateId ?? '' } },
        })) > 0;
  }
}

export const isDuplicate = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
