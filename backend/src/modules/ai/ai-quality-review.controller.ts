import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AiQualityReviewService } from './ai-quality-review.service';
import { FindingDecisionDto } from './dto/blueprint-analysis.dto';
import { CreateQualityReviewDto } from './dto/quality-review.dto';

/** Milestone 14 §8/§13 — AI-assisted quality review of a draft question version. */
@ApiTags('ai-quality-review')
@Controller('academies/:academyId/ai/quality-review')
export class AiQualityReviewController {
  constructor(private readonly reviews: AiQualityReviewService) {}

  @Get()
  @RequirePermission('ai.use')
  @ApiOperation({ summary: "List this Academy's AI quality reviews." })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviews.list({ actorUserId: actor.id, academyId });
  }

  @Post()
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Request an AI-assisted quality review of a draft question version.' })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateQualityReviewDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reviews.create({ actorUserId: actor.id, academyId }, dto);
  }

  @Get(':reviewId')
  @RequirePermission('ai.use')
  @ApiOperation({ summary: 'Review detail with findings.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('reviewId') reviewId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reviews.getByIdOrThrow({ actorUserId: actor.id, academyId }, reviewId);
  }

  @Post(':reviewId/findings/decide')
  @RequirePermission('ai.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Accept or dismiss one AI-raised finding.' })
  decideFinding(
    @Param('academyId') academyId: string,
    @Param('reviewId') reviewId: string,
    @Body() dto: FindingDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reviews.decideFinding({ actorUserId: actor.id, academyId }, reviewId, dto);
  }
}
