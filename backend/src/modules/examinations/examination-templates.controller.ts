import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import {
  CreateFromTemplateDto,
  PlanFromTemplateDto,
  SaveAsTemplateDto,
} from './dto/create-from-template.dto';
import { ExaminationTemplatesService } from './examination-templates.service';

/** Examinations from templates, and templates from examinations. No endpoint changes a snapshot. */
@ApiTags('examinations')
@Controller('academies/:academyId/examinations')
export class ExaminationTemplatesController {
  constructor(private readonly templates: ExaminationTemplatesService) {}

  @Get('from-template/:templateId/versions/:templateVersionId')
  @RequirePermission('examination.create')
  @ApiOperation({ summary: 'What a draft from exactly this template version starts with.' })
  preview(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Param('templateVersionId') templateVersionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.preview(actor.id, academyId, templateId, templateVersionId);
  }

  @Post('from-template/plan')
  @HttpCode(200)
  @RequirePermission('examination.create')
  @ApiOperation({
    summary:
      'Questions, marks and eligible questions by domain for these choices. Creates nothing.',
  })
  plan(
    @Param('academyId') academyId: string,
    @Body() dto: PlanFromTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.plan(actor.id, academyId, dto);
  }

  @Post('from-template')
  @RequirePermission('examination.create')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Create a draft from exactly this version of an official or an own template.',
  })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateFromTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.create(actor.id, academyId, dto);
  }

  @Get(':examinationId/blueprints/:blueprintId/template')
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'The template snapshot of a version, and the origin of each setting.' })
  source(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.source(actor.id, academyId, examinationId, blueprintId);
  }

  @Post(':examinationId/blueprints/:blueprintId/save-as-template')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'A new own template with the structure of this version, which stays as it is.',
  })
  saveAsTemplate(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() dto: SaveAsTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.saveAsTemplate(
      actor.id,
      academyId,
      examinationId,
      blueprintId,
      dto.title,
    );
  }
}
