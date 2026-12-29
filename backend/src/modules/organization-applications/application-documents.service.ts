import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OrganizationApplicationDocument } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { ObjectStorageService } from '../storage/object-storage.service';
import type { DocumentCategory } from './application-policy';
import { type Application, ApplicationRecords } from './application-records.service';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_CURRENT_DOCUMENTS = 20;

export interface DownloadedDocument {
  name: string;
  contentType: string;
  body: Buffer;
}

/** The type comes from the file's first bytes; the name and type the browser sends are only claims. */
export function detectType(body: Buffer): string | null {
  if (body.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  return null;
}

/** Multer reads names as Latin-1. Control characters and path parts are dropped. */
export function cleanName(original: string): string {
  const name = Buffer.from(original, 'latin1').toString('utf8');
  const base = (name.split(/[\\/]/).pop() ?? '').replace(/\p{C}/gu, '').trim();
  return (base || 'document').slice(-200);
}

/** Files of an application, in the existing private bucket. Callers have checked who is asking. */
@Injectable()
export class ApplicationDocuments {
  private readonly logger = new Logger(ApplicationDocuments.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly storage: ObjectStorageService,
    private readonly records: ApplicationRecords,
  ) {}

  /** `check` runs under the application's lock, so the file cannot join an application that moved on. */
  async add(
    applicationId: string,
    userId: string,
    file: { originalname: string; buffer: Buffer },
    input: { category: DocumentCategory; replacesDocumentId?: string },
    check: (application: Application) => void,
  ): Promise<void> {
    const contentType = detectType(file.buffer);
    if (!contentType) throw new BadRequestException('Only PDF, PNG and JPEG files are accepted.');
    const storageKey = `organization-applications/${applicationId}/${randomUUID()}`;
    try {
      await this.storage.put(storageKey, file.buffer, contentType);
    } catch (error) {
      throw this.unavailable(error);
    }
    await this.admin.$transaction(async (tx) => {
      const application = await this.records.lock(tx, applicationId);
      check(application);
      const current = application.documents.filter((d) => !d.supersededAt);
      if (input.replacesDocumentId) {
        const replaced = current.find(({ id }) => id === input.replacesDocumentId);
        if (!replaced) throw new NotFoundException('The document to replace was not found.');
        await tx.organizationApplicationDocument.update({
          where: { id: replaced.id },
          data: { supersededAt: new Date() },
        });
      } else if (current.length >= MAX_CURRENT_DOCUMENTS) {
        throw new ConflictException(
          `An application can have at most ${MAX_CURRENT_DOCUMENTS} documents.`,
        );
      }
      const document = await tx.organizationApplicationDocument.create({
        data: {
          applicationId,
          name: cleanName(file.originalname),
          category: input.category,
          storageKey,
          contentType,
          sizeBytes: file.buffer.length,
          uploadedByUserId: userId,
        },
      });
      await this.records.recordAudit(tx, application, 'document_added', userId, {
        documentId: document.id,
        category: input.category,
        replaces: input.replacesDocumentId,
      });
    });
  }

  async read(document: OrganizationApplicationDocument): Promise<DownloadedDocument> {
    if (!document.storageKey) throw new NotFoundException('This document has no file.');
    try {
      return {
        name: document.name,
        contentType: document.contentType ?? 'application/octet-stream',
        body: await this.storage.get(document.storageKey),
      };
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  private unavailable(error: unknown): ServiceUnavailableException {
    this.logger.error({
      event: 'application.document.storage_failed',
      reason: error instanceof Error ? error.name : 'unknown',
    });
    return new ServiceUnavailableException(
      'Document storage is not available right now. Try again later.',
    );
  }
}
