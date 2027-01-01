import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { FieldReviewWrite, SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { BLUEPRINT_SOURCE_MAX_FILE_BYTES } from '../ai/ai.constants';
import { CreateSourceDocumentDto } from './dto/create-source-document.dto';
import { sendDocument } from '../organization-applications/my-applications.controller';
import { CompleteReviewDto } from './dto/complete-review.dto';
import { CreateTemplateDto } from './dto/create-template.dto';
import { CreateVersionDto } from './dto/create-version.dto';
import { FieldDecisionDto } from './dto/field-decision.dto';
import { SetFieldValueDto } from './dto/set-field-value.dto';
import { SetReviewDateDto } from './dto/set-review-date.dto';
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
  @ApiOperation({
    summary: 'Full detail of one version: structure, fields, contributors, reviews.',
  })
  getVersion(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.templates.getVersionById(id, versionId);
  }

  @Get(':id/compare')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'Structural diff between two versions.' })
  compare(@Param('id') id: string, @Query('from') from: string, @Query('to') to: string) {
    if (!from || !to)
      throw new BadRequestException('Both "from" and "to" query parameters are required.');
    return this.templates.compare(id, from, to);
  }

  @Get(':id/versions/:versionId/blockers')
  @RequirePermission('certification.template.view')
  @ApiOperation({
    summary:
      'What blocks this version’s next step, and whether three separate people are available.',
  })
  blockers(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.readiness(actor.id, id, versionId);
  }

  @Get(':id/versions/:versionId/history')
  @RequirePermission('certification.template.view')
  @ApiOperation({
    summary: 'Audit entries of this version and its template, refused attempts included.',
  })
  history(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.templates.history(id, versionId);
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
  @ApiOperation({
    summary: 'New draft version, copied from an existing one (defaults to the latest).',
  })
  createVersion(
    @Param('id') id: string,
    @Body() dto: CreateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.createVersion(actor.id, id, dto.fromVersionId);
  }

  @Patch(':id/versions/:versionId')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: "Edit a draft version's values and structure." })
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

  @Get(':id/versions/:versionId/source-documents/:documentId/content')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'Download a source document, to compare a value with it.' })
  async downloadSourceDocument(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Param('documentId') documentId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    sendDocument(
      response,
      await this.evidence.readSourceDocument(actor.id, id, versionId, documentId),
    );
  }

  @Delete(':id/versions/:versionId/evidence/:evidenceId')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Remove one piece of evidence from a draft.' })
  removeEvidence(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Param('evidenceId') evidenceId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.evidence.removeEvidence(actor.id, id, versionId, evidenceId);
  }

  @Put(':id/versions/:versionId/fields/:fieldPath/evidence')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: "Set a field's declared value and its source evidence." })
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
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: BLUEPRINT_SOURCE_MAX_FILE_BYTES } }),
  )
  @ApiOperation({
    summary: 'Upload a source document directly for this template (no discovery request).',
  })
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
  submit(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.submit(actor.id, id, versionId);
  }

  @Post(':id/versions/:versionId/field-decisions')
  @RequirePermission('certification.template.verify')
  @FieldReviewWrite()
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
  verify(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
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
  @ApiOperation({
    summary: 'verified -> published. Requires a distinct author, verifier and publisher.',
  })
  publish(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.publish(actor.id, id, versionId);
  }

  @Post(':id/versions/:versionId/return')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'A publisher sends a verified version back for changes. verified -> changes_requested.',
  })
  returnForChanges(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.returnVerified(actor.id, id, versionId, dto.reason);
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
  reinstate(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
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

  @Get(':id/versions/:versionId/retirement-impact')
  @RequirePermission('certification.template.view')
  @ApiOperation({
    summary: 'What retiring this version would affect: existing examinations and adapted templates, by Academy.',
  })
  retirementImpact(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.templates.retirementImpact(id, versionId);
  }

  @Put(':id/versions/:versionId/review-date')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Phase 5A §5 — set or reschedule this published version’s next review date.' })
  setReviewDate(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: SetReviewDateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.scheduleReview(actor.id, id, versionId, new Date(dto.nextReviewOn));
  }

  @Post(':id/versions/:versionId/review')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Phase 5A §8 — record a completed human review of this published version.' })
  completeReview(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: CompleteReviewDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workflow.completeReview(actor.id, id, versionId, dto);
  }

  @Post(':id/archive')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Take a template out of use. Not while a version is under way or published.',
  })
  archive(
    @Param('id') id: string,
    @Body() dto: WorkflowActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.archive(actor.id, id, dto.reason);
  }

  @Post(':id/restore')
  @RequirePermission('certification.template.publish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Bring an archived template back into use.' })
  restore(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.restore(actor.id, id);
  }
}
