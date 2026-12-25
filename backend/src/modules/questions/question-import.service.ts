import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { parse } from 'csv-parse/sync';
import { QuestionType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { DuplicateDetectionService } from './duplicate-detection.service';
import { QuestionBanksService } from './question-banks.service';
import { validateQuestionContent } from './question-content.validator';
import type { CreateQuestionDto } from './dto/create-question.dto';
import {
  QUESTION_IMPORT_MAX_FILE_BYTES,
  QUESTION_IMPORT_MAX_ROWS,
  QUESTION_IMPORT_QUEUE,
  QuestionImportJobName,
  type QuestionImportProcessJobData,
} from './question-import.constants';

interface ParsedRow {
  rowNumber: number;
  dto?: CreateQuestionDto;
  error?: string;
  text: string;
}

/**
 * Milestone 07 §13 — CSV upload → synchronous row validation (parse,
 * per-type content validation, duplicate detection) → BullMQ-processed
 * confirmation, mirroring `BulkImportService`'s (Milestone 04) exact
 * upload/validate/confirm/retry shape. Always Academy-scoped — platform
 * bulk import is not built this milestone (no requirement calls for it).
 */
@Injectable()
export class QuestionImportService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly banks: QuestionBanksService,
    private readonly dup: DuplicateDetectionService,
    @InjectQueue(QUESTION_IMPORT_QUEUE) private readonly queue: Queue<QuestionImportProcessJobData>,
  ) {}

  async upload(
    actorUserId: string,
    academyId: string,
    bankId: string,
    file: { buffer: Buffer; originalname: string; size: number },
  ) {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Only .csv files are accepted.');
    }
    if (file.size > QUESTION_IMPORT_MAX_FILE_BYTES) {
      throw new BadRequestException(
        `File exceeds the ${QUESTION_IMPORT_MAX_FILE_BYTES / (1024 * 1024)} MiB limit.`,
      );
    }

    let rawRows: Record<string, string>[];
    try {
      rawRows = parse(file.buffer, {
        columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
        skip_empty_lines: true,
        trim: true,
      });
    } catch (error) {
      throw new BadRequestException(
        `Could not parse CSV: ${error instanceof Error ? error.message : 'invalid file'}`,
      );
    }
    if (rawRows.length === 0) throw new BadRequestException('CSV has no data rows.');
    if (rawRows.length > QUESTION_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`CSV exceeds the ${QUESTION_IMPORT_MAX_ROWS}-row limit.`);
    }

    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const bank = await this.banks.requireOwn(tx, { actorUserId, academyId }, bankId);
      if (bank.status !== 'active') {
        throw new BadRequestException('Cannot import into a bank that is not active.');
      }

      const job = await tx.questionImportJob.create({
        data: {
          academyId,
          bankId,
          createdByUserId: actorUserId,
          filename: file.originalname,
          status: 'validating',
          totalRows: rawRows.length,
        },
      });

      const existingHashes = new Set(
        (
          await tx.questionVersion.findMany({
            where: { question: { bankId, deletedAt: null } },
            select: { normalizedTextHash: true },
          })
        )
          .map((v) => v.normalizedTextHash)
          .filter((h): h is string => !!h),
      );

      const parsed = rawRows.map((r, i) => this.parseRow(r, i + 1));
      const seenHashesInFile = new Set<string>();
      let validCount = 0;
      let invalidCount = 0;
      let duplicateCount = 0;
      const rowsToInsert = parsed.map((row) => {
        if (row.error) {
          invalidCount += 1;
          return {
            jobId: job.id,
            rowNumber: row.rowNumber,
            rawData: row.dto ?? {},
            status: 'invalid' as const,
            errorMessage: row.error,
          };
        }
        const hash = row.text ? this.dup.hash(row.text) : null;
        if (hash && (existingHashes.has(hash) || seenHashesInFile.has(hash))) {
          duplicateCount += 1;
          return {
            jobId: job.id,
            rowNumber: row.rowNumber,
            rawData: row.dto as unknown as object,
            status: 'duplicate' as const,
            errorMessage: 'Matches an existing or already-imported question in this bank.',
          };
        }
        if (hash) seenHashesInFile.add(hash);
        validCount += 1;
        return {
          jobId: job.id,
          rowNumber: row.rowNumber,
          rawData: row.dto as unknown as object,
          status: 'valid' as const,
        };
      });

      await tx.questionImportRow.createMany({ data: rowsToInsert });

      const updated = await tx.questionImportJob.update({
        where: { id: job.id },
        data: {
          status: 'awaiting_confirmation',
          validRows: validCount,
          invalidRows: invalidCount,
          duplicateRows: duplicateCount,
        },
      });

      await this.audit.record({
        actorUserId,
        academyId,
        action: 'question_import.upload',
        targetType: 'question_import_job',
        targetId: job.id,
        metadata: {
          filename: file.originalname,
          totalRows: rawRows.length,
          validCount,
          invalidCount,
          duplicateCount,
        },
      });

      return updated;
    });
  }

  private parseRow(raw: Record<string, string>, rowNumber: number): ParsedRow {
    const type = raw.type?.trim() as QuestionType;
    if (!type || !Object.values(QuestionType).includes(type)) {
      return { rowNumber, error: `Row ${rowNumber}: missing or invalid "type".`, text: '' };
    }

    let options;
    let subQuestions;
    try {
      options = raw.options?.trim() ? JSON.parse(raw.options) : undefined;
      subQuestions = raw.subquestions?.trim() ? JSON.parse(raw.subquestions) : undefined;
    } catch {
      return {
        rowNumber,
        error: `Row ${rowNumber}: "options"/"subquestions" must be valid JSON.`,
        text: '',
      };
    }

    const dto: CreateQuestionDto = {
      bankId: '',
      type,
      title: raw.title?.trim() || undefined,
      text: raw.text?.trim() || undefined,
      scenarioContent: raw.scenariocontent?.trim() || undefined,
      options,
      correctAnswer: raw.correctanswer?.trim()
        ? raw.correctanswer.trim().toLowerCase() === 'true'
        : undefined,
      acceptedAnswers: this.pipeList(raw.acceptedanswers),
      rubric: raw.rubric?.trim() || undefined,
      subQuestions,
      explanation: raw.explanation?.trim() || undefined,
      referenceSource: raw.referencesource?.trim() || undefined,
      marks: raw.marks?.trim() ? Number(raw.marks) : undefined,
      difficulty: (raw.difficulty?.trim() as CreateQuestionDto['difficulty']) || undefined,
      tags: this.pipeList(raw.tags),
      mediaRefs: this.pipeList(raw.mediarefs),
      estimatedTimeSeconds: raw.estimatedtimeseconds?.trim()
        ? Number(raw.estimatedtimeseconds)
        : undefined,
      language: raw.language?.trim() || undefined,
      domainTag: raw.domaintag?.trim() || undefined,
    };

    try {
      validateQuestionContent(type, dto);
    } catch (error) {
      return {
        rowNumber,
        dto,
        error: `Row ${rowNumber}: ${error instanceof Error ? error.message : 'invalid content'}`,
        text: '',
      };
    }

    const text = (dto.text ?? dto.scenarioContent ?? '').trim();
    return { rowNumber, dto, text };
  }

  private pipeList(value: string | undefined): string[] | undefined {
    if (!value?.trim()) return undefined;
    return value
      .split('|')
      .map((v) => v.trim())
      .filter(Boolean);
  }

  async confirm(actorUserId: string, academyId: string, jobId: string) {
    const job = await this.getJobOrThrow(academyId, jobId, actorUserId);
    if (job.status !== 'awaiting_confirmation') {
      throw new BadRequestException(`Cannot confirm a job in status "${job.status}".`);
    }
    if (job.validRows === 0) throw new BadRequestException('No valid rows to process.');

    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.questionImportJob.update({ where: { id: jobId }, data: { status: 'processing' } }),
    );
    await this.queue.add(QuestionImportJobName.Process, { jobId });

    await this.audit.record({
      actorUserId,
      academyId,
      action: 'question_import.confirm',
      targetType: 'question_import_job',
      targetId: jobId,
    });
    return this.getJobOrThrow(academyId, jobId, actorUserId);
  }

  async retry(actorUserId: string, academyId: string, jobId: string) {
    const job = await this.getJobOrThrow(academyId, jobId, actorUserId);
    if (job.status !== 'completed_with_errors' && job.status !== 'failed') {
      throw new BadRequestException(`Cannot retry a job in status "${job.status}".`);
    }

    const retriable = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      (tx) => tx.questionImportRow.count({ where: { jobId, status: 'failed' } }),
    );
    if (retriable === 0) throw new BadRequestException('No failed rows to retry.');

    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await tx.questionImportRow.updateMany({
        where: { jobId, status: 'failed' },
        data: { status: 'valid', errorMessage: null },
      });
      await tx.questionImportJob.update({ where: { id: jobId }, data: { status: 'processing' } });
    });
    await this.queue.add(QuestionImportJobName.Process, { jobId });

    await this.audit.record({
      actorUserId,
      academyId,
      action: 'question_import.retry',
      targetType: 'question_import_job',
      targetId: jobId,
      metadata: { retriedRows: retriable },
    });
    return this.getJobOrThrow(academyId, jobId, actorUserId);
  }

  async listJobs(actorUserId: string, academyId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const [data, total] = await Promise.all([
        tx.questionImportJob.findMany({
          where: { academyId },
          skip,
          take,
          orderBy: { createdAt: 'desc' },
        }),
        tx.questionImportJob.count({ where: { academyId } }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getJobOrThrow(academyId: string, jobId: string, actorUserId: string) {
    const job = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      (tx) => tx.questionImportJob.findFirst({ where: { id: jobId, academyId } }),
    );
    if (!job) throw new NotFoundException('Import job not found.');
    return job;
  }

  async getErrors(actorUserId: string, academyId: string, jobId: string) {
    await this.getJobOrThrow(academyId, jobId, actorUserId);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.questionImportRow.findMany({
        where: { jobId, status: { in: ['invalid', 'failed', 'duplicate'] } },
        orderBy: { rowNumber: 'asc' },
      }),
    );
  }
}
