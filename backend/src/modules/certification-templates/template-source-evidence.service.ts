import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { TemplateFieldState } from '@prisma/client';
import {
  BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS,
  BLUEPRINT_SOURCE_MAX_FILE_BYTES,
} from '../ai/ai.constants';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { ObjectStorageService } from '../storage/object-storage.service';
import { AuditService } from '../audit/audit.service';
import type { CreateSourceDocumentDto } from './dto/create-source-document.dto';
import type { SetFieldValueDto } from './dto/set-field-value.dto';
import { TemplateSharedQueries } from './template-shared-queries.service';

type UploadedFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

/**
 * Task 2.6 — standalone source documents (no discovery request) and the
 * evidence that ties a field's declared value to one. Reuses the existing
 * `BlueprintSourceDocument` table and `ObjectStorageService`/SeaweedFS, per
 * the brief's "Use existing storage and document services" and "do not
 * create replacement storage infrastructure." AI extraction stays off:
 * nothing here calls `DocumentExtractionService` or any AI provider.
 */
@Injectable()
export class TemplateSourceEvidenceService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly storage: ObjectStorageService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
  ) {}

  /**
   * What a reviewer can cite as evidence for this template's exam. There is
   * no direct document-to-version link in the schema (a document's real
   * link to a version is the `TemplateFieldEvidence` row that cites it, not
   * the document itself) — documents are scoped by the shared certification
   * exam instead, same as Phase 1's discovery flow already does.
   */
  async listUsableSourceDocuments(templateId: string) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    if (!template.certificationExamId) return [];
    return this.admin.blueprintSourceDocument.findMany({
      where: { certificationExamId: template.certificationExamId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async uploadSourceDocument(
    actorUserId: string,
    templateId: string,
    versionId: string,
    file: UploadedFile,
    dto: CreateSourceDocumentDto,
  ) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'draft') {
      throw new ConflictException('Source documents can only be added while a version is in draft.');
    }
    if (!file) throw new BadRequestException('A file is required.');

    const ext = extname(file.originalname).toLowerCase();
    if (!BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS.includes(ext as (typeof BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS)[number])) {
      throw new BadRequestException(`Unsupported file type "${ext}".`);
    }
    if (file.size > BLUEPRINT_SOURCE_MAX_FILE_BYTES) {
      throw new BadRequestException('File exceeds the maximum allowed size.');
    }

    const key = this.storage.buildKey(versionId, file.originalname);
    await this.storage.put(key, file.buffer, file.mimetype);
    const fileHash = createHash('sha256').update(file.buffer).digest('hex');

    return this.admin.$transaction(async (tx) => {
      const doc = await tx.blueprintSourceDocument.create({
        data: {
          authorityId: template.authorityId,
          certificationExamId: template.certificationExamId,
          uploadedByUserId: actorUserId,
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storageKey: key,
          sourceType: dto.sourceType,
          title: dto.title,
          publisher: dto.publisher,
          webAddress: dto.webAddress,
          revisionLabel: dto.revisionLabel,
          publishedOn: dto.publishedOn ? new Date(dto.publishedOn) : undefined,
          retrievedAt: new Date(),
          fileHash,
        },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_source_document.create',
        targetType: 'blueprint_source_document',
        targetId: doc.id,
        metadata: { templateId, versionId, sourceType: dto.sourceType },
      });
      return doc;
    });
  }

  async setFieldValue(
    actorUserId: string,
    templateId: string,
    versionId: string,
    fieldPath: string,
    dto: SetFieldValueDto,
  ) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'draft') {
      throw new ConflictException('Field values can only be set while a version is in draft.');
    }
    if (dto.state === TemplateFieldState.known && !dto.sourceDocumentId) {
      throw new BadRequestException('A source document is required when the state is "known".');
    }
    if (dto.sourceDocumentId) {
      const sourceDoc = await this.admin.blueprintSourceDocument.findFirst({
        where: { id: dto.sourceDocumentId },
      });
      if (!sourceDoc) throw new BadRequestException('Source document not found.');
    }

    return this.admin.$transaction(async (tx) => {
      const existing = await tx.templateFieldRecord.findFirst({
        where: { templateVersionId: versionId, fieldPath },
      });
      const field = existing
        ? await tx.templateFieldRecord.update({
            where: { id: existing.id },
            data: { state: dto.state, note: dto.note ?? existing.note },
          })
        : await tx.templateFieldRecord.create({
            data: {
              templateVersionId: versionId,
              fieldPath,
              state: dto.state,
              origin: 'official_source',
              verification: 'unverified',
              note: dto.note,
            },
          });

      if (dto.sourceDocumentId) {
        await tx.templateFieldEvidence.create({
          data: {
            fieldRecordId: field.id,
            sourceDocumentId: dto.sourceDocumentId,
            pageOrSection: dto.pageOrSection,
            quotation: dto.quotation,
            quotationFound: dto.quotationFound ?? false,
          },
        });
      }

      await this.shared.addContributor(tx, versionId, actorUserId, 'author');
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_field.set_value',
        targetType: 'template_field_record',
        targetId: field.id,
        metadata: { templateId, versionId, fieldPath, state: dto.state, hasEvidence: !!dto.sourceDocumentId },
      });
      return field;
    });
  }
}
