import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AiPromptTemplateStatus, AiTaskType } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreatePromptTemplateDto,
  CreatePromptTemplateVersionDto,
} from './dto/prompt-template.dto';

/**
 * Milestone 14 §11 — centralized prompt/template management. Platform-
 * admin only (`ai.prompt_template.manage`). "At most one current version"
 * is enforced at the database level (a partial unique index on
 * `is_current`, see the migration) — this service's own check is a
 * friendlier 409 ahead of that, not the sole guarantee.
 */
@Injectable()
export class AiPromptTemplatesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(taskType?: AiTaskType) {
    return this.admin.aiPromptTemplate.findMany({
      where: taskType ? { taskType } : undefined,
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getByIdOrThrow(id: string) {
    const template = await this.admin.aiPromptTemplate.findUnique({
      where: { id },
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
    });
    if (!template) throw new NotFoundException('Prompt template not found.');
    return template;
  }

  async create(actorUserId: string, dto: CreatePromptTemplateDto) {
    const existing = await this.admin.aiPromptTemplate.findUnique({ where: { code: dto.code } });
    if (existing)
      throw new ConflictException(`A prompt template with code "${dto.code}" already exists.`);

    const template = await this.admin.aiPromptTemplate.create({
      data: {
        taskType: dto.taskType,
        code: dto.code,
        name: dto.name,
        description: dto.description,
      },
    });

    await this.audit.record({
      actorUserId,
      action: 'ai_prompt_template.create',
      targetType: 'ai_prompt_template',
      targetId: template.id,
      metadata: { taskType: dto.taskType, code: dto.code },
    });
    return template;
  }

  async addVersion(actorUserId: string, templateId: string, dto: CreatePromptTemplateVersionDto) {
    const template = await this.getByIdOrThrow(templateId);
    const nextVersionNumber = (template.versions[0]?.versionNumber ?? 0) + 1;

    const version = await this.admin.aiPromptTemplateVersion.create({
      data: {
        templateId,
        versionNumber: nextVersionNumber,
        status: AiPromptTemplateStatus.draft,
        systemInstructions: dto.systemInstructions,
        userInstructionsTemplate: dto.userInstructionsTemplate,
        expectedOutputSchema: dto.expectedOutputSchema as never,
        providerCompatibility: dto.providerCompatibility ?? [],
        changeSummary: dto.changeSummary,
        createdByUserId: actorUserId,
      },
    });

    await this.audit.record({
      actorUserId,
      action: 'ai_prompt_template.add_version',
      targetType: 'ai_prompt_template_version',
      targetId: version.id,
      metadata: { templateId, versionNumber: nextVersionNumber },
    });
    return version;
  }

  async activateVersion(actorUserId: string, templateId: string, versionId: string) {
    const version = await this.admin.aiPromptTemplateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) throw new NotFoundException('Prompt template version not found.');
    if (version.status === AiPromptTemplateStatus.retired) {
      throw new BadRequestException('Cannot activate a retired version.');
    }

    await this.admin.$transaction(async (tx) => {
      await tx.aiPromptTemplateVersion.updateMany({
        where: { templateId, isCurrent: true },
        data: { isCurrent: false },
      });
      await tx.aiPromptTemplateVersion.update({
        where: { id: versionId },
        data: { isCurrent: true, status: AiPromptTemplateStatus.active },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'ai_prompt_template.activate_version',
      targetType: 'ai_prompt_template_version',
      targetId: versionId,
      metadata: { templateId },
    });
    return this.getByIdOrThrow(templateId);
  }

  /** Resolved by every feature service before an AI call — the "explicit, auditable" model-selection pattern (brief §4.2/§11). */
  async resolveCurrentVersion(taskType: AiTaskType, code?: string) {
    return this.admin.aiPromptTemplateVersion.findFirst({
      where: {
        isCurrent: true,
        template: { taskType, ...(code ? { code } : {}) },
      },
      include: { template: true },
    });
  }
}
