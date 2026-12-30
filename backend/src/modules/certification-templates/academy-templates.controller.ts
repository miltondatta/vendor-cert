import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AcademyTemplatesService } from './academy-templates.service';
import {
  AcademyTemplateQueryDto,
  AdaptTemplateDto,
  CreateAcademyTemplateDto,
  DismissUpdateDto,
  RenameTemplateDto,
} from './dto/academy-template.dto';
import { CreateVersionDto } from './dto/create-version.dto';
import { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import { WorkflowActionDto } from './dto/workflow-action.dto';

/**
 * Phase 3B — an Academy's own templates. Reading needs `examination.view`,
 * every change `exam.manage`; no new permission (security doc §2.3). The
 * Academy comes from the route, never from the body. Official templates are
 * under `exam-templates` and have no write route for an Academy.
 */
@ApiTags('academy-templates')
@Controller('academies/:academyId/my-templates')
@RequirePermission('examination.view')
export class AcademyTemplatesController {
  constructor(private readonly templates: AcademyTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'The Academy’s own templates.' })
  list(
    @Param('academyId') academyId: string,
    @Query() query: AcademyTemplateQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.list(actor.id, academyId, query);
  }

  @Post()
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Start a custom template, without an official source.' })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateAcademyTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.create(actor.id, academyId, dto);
  }

  @Post('adapt')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Copy exactly this official version into a template of the Academy.' })
  adapt(
    @Param('academyId') academyId: string,
    @Body() dto: AdaptTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.adapt(actor.id, academyId, dto);
  }

  @Get(':templateId')
  @ApiOperation({ summary: 'One own template with its versions and its official source.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.getById(actor.id, academyId, templateId);
  }

  @Patch(':templateId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Rename an own template.' })
  rename(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Body() dto: RenameTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.rename(actor.id, academyId, templateId, dto.title);
  }

  @Get(':templateId/history')
  @ApiOperation({ summary: 'Who changed what in an own template, newest first.' })
  history(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.history(actor.id, academyId, templateId);
  }

  @Get(':templateId/comparison')
  @ApiOperation({ summary: 'An adapted template next to its official source and the newest one.' })
  compareWithOfficial(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.compareWithOfficial(actor.id, academyId, templateId);
  }

  @Post(':templateId/dismiss-update')
  @HttpCode(200)
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Stop the reminder of a newer official version.' })
  dismissUpdate(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Body() dto: DismissUpdateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.dismissUpdate(actor.id, academyId, templateId, dto.versionId);
  }

  @Post(':templateId/archive')
  @HttpCode(200)
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Take an own template out of use. Nothing is deleted.' })
  archive(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.archive(actor.id, academyId, templateId, dto.reason);
  }

  @Post(':templateId/restore')
  @HttpCode(200)
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Put an archived own template back into use.' })
  restore(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.restore(actor.id, academyId, templateId);
  }

  @Post(':templateId/versions')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Start a new draft from the latest or a named version.' })
  createVersion(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Body() dto: CreateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.createVersion(actor.id, academyId, templateId, dto.fromVersionId);
  }

  @Get(':templateId/versions/:versionId')
  @ApiOperation({ summary: 'One version with the origin of every value.' })
  getVersion(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.getVersion(actor.id, academyId, templateId, versionId);
  }

  @Patch(':templateId/versions/:versionId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Change a draft.' })
  updateVersion(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @Body() dto: UpdateTemplateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.updateVersion(actor.id, academyId, templateId, versionId, dto);
  }

  @Post(':templateId/versions/:versionId/publish')
  @HttpCode(200)
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Release a draft for new examinations. It is fixed from then on.' })
  publish(
    @Param('academyId') academyId: string,
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.publish(actor.id, academyId, templateId, versionId);
  }
}
