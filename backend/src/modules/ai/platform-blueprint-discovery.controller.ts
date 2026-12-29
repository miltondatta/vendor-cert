import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { BlueprintDiscoveryService } from './blueprint-discovery.service';
import { BLUEPRINT_SOURCE_MAX_FILE_BYTES } from './ai.constants';
import {
  ArchiveBlueprintVersionDto,
  BlueprintReviewDecisionDto,
  CreateBlueprintDiscoveryRequestDto,
  UploadBlueprintSourceDto,
} from './dto/blueprint-discovery.dto';

/**
 * Milestone 14 §5/§14 — platform-owned certification blueprint discovery (no
 * Academy membership applies to a platform-owned certification). Reading,
 * drafting and verifying are separate permissions; who prepared a version is
 * checked again in the service. Nothing here publishes a template.
 */
@ApiTags('platform-admin-ai-blueprint-discovery')
@Controller('platform-admin/ai/blueprint-discovery')
@RequirePermission('certification.template.view')
export class PlatformBlueprintDiscoveryController {
  constructor(private readonly discovery: BlueprintDiscoveryService) {}

  @Get()
  @ApiOperation({ summary: 'List platform-owned certification blueprint discovery requests.' })
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.discovery.list({ actorUserId: actor.id });
  }

  @Post()
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a discovery request for a platform-owned certification.' })
  create(@Body() dto: CreateBlueprintDiscoveryRequestDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.discovery.create({ actorUserId: actor.id }, dto.certificationId);
  }

  @Get(':requestId')
  @ApiOperation({ summary: 'Discovery request detail.' })
  getById(@Param('requestId') requestId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.discovery.getByIdOrThrow({ actorUserId: actor.id }, requestId);
  }

  @Post(':requestId/sources')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload one source document.' })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: BLUEPRINT_SOURCE_MAX_FILE_BYTES } }),
  )
  uploadSource(
    @Param('requestId') requestId: string,
    @Body() dto: UploadBlueprintSourceDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    return this.discovery.uploadSource({ actorUserId: actor.id }, requestId, file, dto);
  }

  @Post(':requestId/start')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Validate sources and enqueue the discovery job.' })
  start(@Param('requestId') requestId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.discovery.start({ actorUserId: actor.id }, requestId);
  }

  @Post(':requestId/regenerate')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Re-run discovery, producing a new draft version.' })
  regenerate(@Param('requestId') requestId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.discovery.requestRegeneration({ actorUserId: actor.id }, requestId);
  }

  @Post(':requestId/versions/:versionId/submit-for-review')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Move a generated draft version into the review queue.' })
  submitForReview(
    @Param('requestId') requestId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.submitForReview({ actorUserId: actor.id }, requestId, versionId);
  }

  @Post(':requestId/versions/:versionId/review')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Approve or reject a draft version under review.' })
  review(
    @Param('requestId') requestId: string,
    @Param('versionId') versionId: string,
    @Body() dto: BlueprintReviewDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.reviewDecision({ actorUserId: actor.id }, requestId, versionId, dto);
  }

  @Post(':requestId/versions/:versionId/archive')
  @RequirePermission('certification.template.verify')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Archive a previously approved draft version.' })
  archive(
    @Param('requestId') requestId: string,
    @Param('versionId') versionId: string,
    @Body() dto: ArchiveBlueprintVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.archiveVersion({ actorUserId: actor.id }, requestId, versionId, dto);
  }
}
