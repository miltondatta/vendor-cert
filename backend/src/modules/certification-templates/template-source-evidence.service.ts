import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { BlueprintSourceDocument } from '@prisma/client';
import { BLUEPRINT_SOURCE_MAX_FILE_BYTES } from '../ai/ai.constants';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  cleanName,
  type DownloadedDocument,
} from '../organization-applications/application-documents.service';
import { AuthoritySourcePoliciesService } from '../platform-governance/authority-source-policies.service';
import { ObjectStorageService } from '../storage/object-storage.service';
import type { CreateSourceDocumentDto } from './dto/create-source-document.dto';
import type { SetFieldValueDto } from './dto/set-field-value.dto';
import { TEMPLATE_FIELD_PATHS } from './template-fields';
import { TemplateSharedQueries } from './template-shared-queries.service';

type UploadedFile = { originalname: string; size: number; buffer: Buffer };

/** By extension: the stored type, and whether the content is what the name claims. */
const FILE_TYPES: Record<string, { mimeType: string; matches: (body: Buffer) => boolean }> = {
  '.pdf': {
    mimeType: 'application/pdf',
    matches: (body) => body.subarray(0, 5).toString('latin1') === '%PDF-',
  },
  '.docx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    matches: (body) => body.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])),
  },
  '.txt': { mimeType: 'text/plain', matches: (body) => !body.includes(0) },
};

/** What platform staff see of a document: never its storage address or extracted text. */
export function documentView(d: BlueprintSourceDocument) {
  return {
    id: d.id,
    fileName: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    sourceType: d.sourceType,
    title: d.title ?? null,
    publisher: d.publisher ?? null,
    webAddress: d.webAddress ?? null,
    revisionLabel: d.revisionLabel ?? null,
    publishedOn: d.publishedOn ?? null,
    retrievedAt: d.retrievedAt ?? null,
    uploadedByUserId: d.uploadedByUserId,
    createdAt: d.createdAt,
  };
}

/**
 * Task 2.6 — source documents a person uploads for a template, and the
 * evidence that ties a declared field to one. A person's own upload is the
 * manual route every source policy allows; the policy in force is recorded
 * with the document. Nothing here reads a document's text or calls an AI
 * provider.
 */
@Injectable()
export class TemplateSourceEvidenceService {
  private readonly logger = new Logger(TemplateSourceEvidenceService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly storage: ObjectStorageService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
    private readonly policies: AuthoritySourcePoliciesService,
  ) {}

  /**
   * Documents uploaded for this template's exam. Files that belong to a
   * discovery request are left out: they can come from an Academy.
   */
  async listUsableSourceDocuments(templateId: string) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    const documents = await this.admin.blueprintSourceDocument.findMany({
      where: { certificationExamId: template.certificationExamId, discoveryRequestId: null },
      orderBy: { createdAt: 'desc' },
    });
    return documents.map(documentView);
  }

  async uploadSourceDocument(
    actorUserId: string,
    templateId: string,
    versionId: string,
    file: UploadedFile,
    dto: CreateSourceDocumentDto,
  ) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    this.shared.assertEditable(
      template,
      await this.shared.getVersionOrThrow(templateId, versionId),
    );

    const ext = extname(file.originalname).toLowerCase();
    const type = FILE_TYPES[ext];
    if (!type) {
      throw new BadRequestException(
        `Unsupported file type "${ext}". Accepted: ${Object.keys(FILE_TYPES).join(', ')}.`,
      );
    }
    if (file.size > BLUEPRINT_SOURCE_MAX_FILE_BYTES) {
      throw new BadRequestException('File exceeds the maximum allowed size.');
    }
    if (!type.matches(file.buffer)) {
      throw new BadRequestException(`The file’s content is not that of a "${ext}" file.`);
    }
    const policy = template.authorityId
      ? await this.policies.getByAuthorityId(template.authorityId)
      : null;

    const key = this.storage.buildKey(versionId, file.originalname);
    try {
      await this.storage.put(key, file.buffer, type.mimeType);
    } catch (error) {
      throw this.unavailable(error);
    }

    return this.admin.$transaction(async (tx) => {
      await this.shared.lockForEditing(tx, templateId, versionId, actorUserId, 'editor');
      const document = await tx.blueprintSourceDocument.create({
        data: {
          authorityId: template.authorityId,
          certificationExamId: template.certificationExamId,
          sourcePolicyId: policy?.id,
          uploadedByUserId: actorUserId,
          fileName: cleanName(file.originalname),
          mimeType: type.mimeType,
          sizeBytes: file.size,
          storageKey: key,
          sourceType: dto.sourceType,
          title: dto.title,
          publisher: dto.publisher,
          webAddress: dto.webAddress,
          revisionLabel: dto.revisionLabel,
          publishedOn: dto.publishedOn ? new Date(dto.publishedOn) : undefined,
          retrievedAt: new Date(),
          fileHash: createHash('sha256').update(file.buffer).digest('hex'),
        },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_source_document.create',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, documentId: document.id, sourceType: dto.sourceType },
      });
      return documentView(document);
    });
  }

  /** The file itself, so a reviewer can compare a value with its source. */
  async readSourceDocument(
    actorUserId: string,
    templateId: string,
    versionId: string,
    documentId: string,
  ): Promise<DownloadedDocument> {
    const template = await this.shared.getTemplateOrThrow(templateId);
    await this.shared.getVersionOrThrow(templateId, versionId);
    const document = await this.documentOf(template.certificationExamId, documentId);
    if (!document) throw new NotFoundException('Source document not found.');
    let body: Buffer;
    try {
      body = await this.storage.get(document.storageKey);
    } catch (error) {
      throw this.unavailable(error);
    }
    await this.audit.record({
      actorUserId,
      action: 'certification_template_source_document.download',
      targetType: 'certification_template_version',
      targetId: versionId,
      metadata: { templateId, documentId },
    });
    return { name: document.fileName, contentType: document.mimeType, body };
  }

  /**
   * Declares where a field's value comes from, or why there is none, and adds
   * evidence for it. Any earlier decision on the field is dropped.
   */
  async setFieldValue(
    actorUserId: string,
    templateId: string,
    versionId: string,
    fieldPath: string,
    dto: SetFieldValueDto,
  ) {
    if (!(TEMPLATE_FIELD_PATHS as string[]).includes(fieldPath)) {
      throw new BadRequestException(
        `"${fieldPath}" is not a template field. Fields: ${TEMPLATE_FIELD_PATHS.join(', ')}.`,
      );
    }
    const origin = dto.origin ?? 'official_source';
    if (dto.sourceDocumentId && dto.state !== 'known') {
      throw new BadRequestException('Only a known value has evidence.');
    }

    return this.admin.$transaction(async (tx) => {
      const { template } = await this.shared.lockForEditing(
        tx,
        templateId,
        versionId,
        actorUserId,
        'editor',
      );
      const existing = await tx.templateFieldRecord.findFirst({
        where: { templateVersionId: versionId, fieldPath },
      });
      if (dto.sourceDocumentId) {
        const document = await this.documentOf(template.certificationExamId, dto.sourceDocumentId);
        if (!document) throw new BadRequestException('Source document not found for this exam.');
        if (origin === 'official_source' && document.sourceType !== 'official') {
          throw new BadRequestException(
            'Only an official document of the authority can support an official value. Record the value as a platform recommendation instead.',
          );
        }
      } else if (dto.state === 'known' && origin === 'official_source') {
        const evidence = existing
          ? await tx.templateFieldEvidence.findMany({ where: { fieldRecordId: existing.id } })
          : [];
        if (evidence.length === 0) {
          throw new BadRequestException('A known official value needs a source document.');
        }
      }

      const data = {
        state: dto.state,
        origin,
        note: dto.note ?? null,
        verification: 'unverified' as const,
        verifiedByUserId: null,
        verifiedAt: null,
      };
      const field = existing
        ? await tx.templateFieldRecord.update({ where: { id: existing.id }, data })
        : await tx.templateFieldRecord.create({
            data: { templateVersionId: versionId, fieldPath, ...data },
          });
      if (dto.state !== 'known') {
        await tx.templateFieldEvidence.deleteMany({ where: { fieldRecordId: field.id } });
      }
      if (dto.sourceDocumentId) {
        await tx.templateFieldEvidence.create({
          data: {
            fieldRecordId: field.id,
            sourceDocumentId: dto.sourceDocumentId,
            pageOrSection: dto.pageOrSection,
            quotation: dto.quotation,
          },
        });
      }
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_field.set_value',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: {
          templateId,
          fieldPath,
          state: dto.state,
          origin,
          documentId: dto.sourceDocumentId,
        },
      });
      return field;
    });
  }

  async removeEvidence(
    actorUserId: string,
    templateId: string,
    versionId: string,
    evidenceId: string,
  ): Promise<void> {
    await this.admin.$transaction(async (tx) => {
      await this.shared.lockForEditing(tx, templateId, versionId, actorUserId, 'editor');
      const evidence = await tx.templateFieldEvidence.findFirst({ where: { id: evidenceId } });
      const field =
        evidence &&
        (await tx.templateFieldRecord.findFirst({
          where: { id: evidence.fieldRecordId, templateVersionId: versionId },
        }));
      if (!field) throw new NotFoundException('Evidence not found.');
      await tx.templateFieldEvidence.deleteMany({ where: { id: evidenceId } });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_field.remove_evidence',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: {
          templateId,
          fieldPath: field.fieldPath,
          documentId: evidence.sourceDocumentId,
        },
      });
    });
  }

  private documentOf(certificationExamId: string | null, documentId: string) {
    return this.admin.blueprintSourceDocument.findFirst({
      where: { id: documentId, certificationExamId, discoveryRequestId: null },
    });
  }

  private unavailable(error: unknown): ServiceUnavailableException {
    this.logger.error({
      event: 'certification_template.document.storage_failed',
      reason: error instanceof Error ? error.name : 'unknown',
    });
    return new ServiceUnavailableException(
      'Document storage is not available right now. Try again later.',
    );
  }
}
