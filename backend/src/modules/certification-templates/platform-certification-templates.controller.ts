import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { BLUEPRINT_SOURCE_MAX_FILE_BYTES } from '../ai/ai.constants';
import { CreateSourceDocumentDto } from './dto/create-source-document.dto';
import { CreateTemplateDto } from './dto/create-template.dto';
import { FieldDecisionDto } from './dto/field-decision.dto';
import { SetFieldValueDto } from './dto/set-field-value.dto';
import { TemplateQueryDto } from './dto/template-query.dto';
import { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import { WorkflowActionDto } from './dto/workflow-action.dto';
import { OfficialTemplatesService } from './official-templates.service';
import { TemplateSourceEvidenceService } from './template-source-evidence.service';
import { TemplateWorkflowService } from './template-workflow.service';

/**
 * Task 2.10 — `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` §3.2's
 * endpoint/permission table, applied exactly: reads use
 * `certification.template.view`; drafting uses `.create`; review
 * decisions use `.verify`; publish/suspend/reinstate/retire/return use
 * `.publish`. Every endpoint that changes a version's status delegates to
 * `TemplateWorkflowService`, which re-checks status and identity itself —
 * this controller never flips a status directly.
 */
@ApiTags('platform-admin-certification-templates')
@Controller('platform-admin/certification-templates')
export class PlatformCertificationTemplatesController {
  constructor(
    private readonly templates: OfficialTemplatesService,
    private readonly workflow: TemplateWorkflowService,
    private readonly evidence: TemplateSourceEvidenceService,
  ) {}

  @Get()
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'List official certification templates.' })
  list(@Query() query: TemplateQueryDto) {
    return this.templates.list(query);
  }

  @Get(':id')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'Template detail with its version list.' })
  getById(@Param('id') id: string) {
    return this.templates.getById(id);
  }

  @Get(':id/versions/:versionId')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'Full detail of one version: structure, fields, contributors, reviews.' })
  getVersion(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.templates.getVersionById(id, versionId);
  }

  @Get(':id/compare')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'Structural diff between two versions.' })
  compare(@Param('id') id: string, @Query('from') from: string, @Query('to') to: string) {
    if (!from || !to) throw new BadRequestException('Both "from" and "to" query parameters are required.');
    return this.templates.compare(id, from, to);
  }

  @Get(':id/versions/:versionId/blockers')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'What would currently block submitting, verifying or publishing this version.' })
  blockers(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.workflow.blockers(id, versionId).then((blockers) => ({ blockers }));
  }

  @Post()
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create an official template and its first draft version.' })
  create(@Body() dto: CreateTemplateDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.create(actor.id, dto);
  }

  @Post(':id/versions')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'New draft version, copied from an existing one (defaults to the latest).' })
  createVersion(
    @Param('id') id: string,
    @Body('fromVersionId') fromVersionId: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.createVersion(actor.id, id, fromVersionId);
  }

  @Patch(':id/versions/:versionId')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Edit a draft version\'s values and structure.' })
  updateVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: UpdateTemplateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.updateVersion(actor.id, id, versionId, dto);
  }

  @Get(':id/versions/:versionId/source-documents')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: "Source documents available as evidence for this template's exam." })
  listSourceDocuments(@Param('id') id: string) {
    return this.evidence.listUsableSourceDocuments(id);
  }

  @Put(':id/versions/:versionId/fields/:fieldPath/evidence')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Set a field\'s declared value and its source evidence.' })
  setFieldValue(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Param('fieldPath') fieldPath: string,
    @Body() dto: SetFieldValueDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.evidence.setFieldValue(actor.id, id, versionId, fieldPath, dto);
  }

  @Post(':id/versions/:versionId/source-documents')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: BLUEPRINT_SOURCE_MAX_FILE_BYTES } }))
  @ApiOperation({ summary: 'Upload a source document directly for this template (no discovery request).' })
  uploadSourceDocument(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: CreateSourceDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    return this.evidence.uploadSourceDocument(actor.id, id, versionId, file, dto);
  }

  @Post(':id/versions/:versionId/submit')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'draft -> in_review.' })
  submit(@Param('id') id: string, @Param('versionId') versionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workflow.submit(actor.id, id, versionId);
  }

  @Post(':id/versions/:versionId/field-decisions')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Reviewer decision on one field, while the version is in review.' })
  fieldDecision(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: FieldDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.fieldDecision(actor.id, id, versionId, dto);
  }

  @Post(':id/versions/:versionId/verify')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review -> verified.' })
  verify(@Param('id') id: string, @Param('versionId') versionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workflow.verify(actor.id, id, versionId);
  }

  @Post(':id/versions/:versionId/request-changes')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review -> changes_requested.' })
  requestChanges(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.requestChanges(actor.id, id, versionId, dto.reason);
  }

  @Post(':id/versions/:versionId/reject')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review -> rejected (terminal).' })
  reject(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.reject(actor.id, id, versionId, dto.reason);
  }

  @Post(':id/versions/:versionId/publish')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'verified -> published. Requires a distinct author, verifier and publisher.' })
  publish(@Param('id') id: string, @Param('versionId') versionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workflow.publish(actor.id, id, versionId);
  }

  @Post(':id/versions/:versionId/return')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'A publisher sends a verified version back for changes. verified -> changes_requested.' })
  returnForChanges(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.requestChanges(actor.id, id, versionId, dto.reason);
  }

  @Post(':id/versions/:versionId/suspend')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'published -> suspended.' })
  suspend(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.suspend(actor.id, id, versionId, dto.reason);
  }

  @Post(':id/versions/:versionId/reinstate')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'suspended -> published.' })
  reinstate(@Param('id') id: string, @Param('versionId') versionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workflow.reinstate(actor.id, id, versionId);
  }

  @Post(':id/versions/:versionId/retire')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'published/superseded/suspended -> retired (terminal).' })
  retire(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.retire(actor.id, id, versionId, dto.reason);
  }
}
