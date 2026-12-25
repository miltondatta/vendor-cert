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

/** Milestone 14 §5/§13 — Academy-owned certification blueprint discovery, nested for the same TenantGuard reason as every other Academy-scoped route. */
@ApiTags('ai-blueprint-discovery')
@Controller('academies/:academyId/ai/blueprint-discovery')
export class BlueprintDiscoveryController {
  constructor(private readonly discovery: BlueprintDiscoveryService) {}

  @Get()
  @RequirePermission('ai.use')
  @ApiOperation({ summary: "List this Academy's blueprint discovery requests." })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.discovery.list({ actorUserId: actor.id, academyId });
  }

  @Post()
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiOperation({
    summary: "Create a blueprint discovery request for one of this Academy's own certifications.",
  })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateBlueprintDiscoveryRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.create({ actorUserId: actor.id, academyId }, dto.certificationId);
  }

  @Get(':requestId')
  @RequirePermission('ai.use')
  @ApiOperation({ summary: 'Discovery request detail with sources and draft version history.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.getByIdOrThrow({ actorUserId: actor.id, academyId }, requestId);
  }

  @Post(':requestId/sources')
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload one source document (.pdf/.docx/.txt) for this discovery request.',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: BLUEPRINT_SOURCE_MAX_FILE_BYTES } }),
  )
  uploadSource(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @Body() dto: UploadBlueprintSourceDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    return this.discovery.uploadSource({ actorUserId: actor.id, academyId }, requestId, file, dto);
  }

  @Post(':requestId/start')
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Validate sources and enqueue the discovery job (brief §5.2).' })
  start(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.start({ actorUserId: actor.id, academyId }, requestId);
  }

  @Post(':requestId/regenerate')
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Re-run discovery, producing a new draft version.' })
  regenerate(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.requestRegeneration({ actorUserId: actor.id, academyId }, requestId);
  }

  @Post(':requestId/versions/:versionId/submit-for-review')
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Move a generated draft version into the review queue.' })
  submitForReview(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.submitForReview(
      { actorUserId: actor.id, academyId },
      requestId,
      versionId,
    );
  }

  @Post(':requestId/versions/:versionId/review')
  @RequirePermission('ai.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Approve or reject a draft version under review (brief §5.4).' })
  review(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @Param('versionId') versionId: string,
    @Body() dto: BlueprintReviewDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.reviewDecision(
      { actorUserId: actor.id, academyId },
      requestId,
      versionId,
      dto,
    );
  }

  @Post(':requestId/versions/:versionId/archive')
  @RequirePermission('ai.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Archive a previously approved draft version.' })
  archive(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @Param('versionId') versionId: string,
    @Body() dto: ArchiveBlueprintVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.discovery.archiveVersion(
      { actorUserId: actor.id, academyId },
      requestId,
      versionId,
      dto,
    );
  }
}
