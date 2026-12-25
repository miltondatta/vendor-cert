import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AiTaskType } from '@prisma/client';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AiPromptTemplatesService } from './ai-prompt-templates.service';
import { CreatePromptTemplateDto, CreatePromptTemplateVersionDto } from './dto/prompt-template.dto';

/** Milestone 14 §11/§13 — platform-admin prompt/template management, never exposed to Academy/Corporate callers. */
@ApiTags('ai-prompt-templates')
@Controller('platform-admin/ai/prompt-templates')
@AllowCrossTenant()
@RequirePermission('ai.prompt_template.manage')
export class AiPromptTemplatesController {
  constructor(private readonly templates: AiPromptTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List prompt templates, optionally filtered by task type.' })
  list(@Query('taskType') taskType?: AiTaskType) {
    return this.templates.list(taskType);
  }

  @Get(':templateId')
  @ApiOperation({ summary: 'Template detail with full version history.' })
  getById(@Param('templateId') templateId: string) {
    return this.templates.getByIdOrThrow(templateId);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a new prompt template (one per task-type/purpose).' })
  create(@Body() dto: CreatePromptTemplateDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.create(actor.id, dto);
  }

  @Post(':templateId/versions')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add a new draft version to a template.' })
  addVersion(
    @Param('templateId') templateId: string,
    @Body() dto: CreatePromptTemplateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.addVersion(actor.id, templateId, dto);
  }

  @Post(':templateId/versions/:versionId/activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Make this version the one active/current version for its template.' })
  activate(
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.activateVersion(actor.id, templateId, versionId);
  }
}
