import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { BlueprintAnalysisService } from './blueprint-analysis.service';
import { CreateBlueprintAnalysisRunDto, FindingDecisionDto } from './dto/blueprint-analysis.dto';

/** Milestone 14 §6/§13 — AI-assisted analysis of an Academy's own certification blueprint. */
@ApiTags('ai-blueprint-analysis')
@Controller('academies/:academyId/ai/blueprint-analysis')
export class BlueprintAnalysisController {
  constructor(private readonly analysis: BlueprintAnalysisService) {}

  @Get()
  @RequirePermission('ai.use')
  @ApiOperation({ summary: "List this Academy's blueprint analysis runs." })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.analysis.list({ actorUserId: actor.id, academyId });
  }

  @Post()
  @RequirePermission('ai.use')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Request AI-assisted analysis of a certification blueprint against its source material.',
  })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateBlueprintAnalysisRunDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.analysis.create({ actorUserId: actor.id, academyId }, dto);
  }

  @Get(':runId')
  @RequirePermission('ai.use')
  @ApiOperation({ summary: 'Analysis run detail with findings.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('runId') runId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.analysis.getByIdOrThrow({ actorUserId: actor.id, academyId }, runId);
  }

  @Post(':runId/findings/decide')
  @RequirePermission('ai.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Accept or dismiss one AI-raised finding.' })
  decideFinding(
    @Param('academyId') academyId: string,
    @Param('runId') runId: string,
    @Body() dto: FindingDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.analysis.decideFinding({ actorUserId: actor.id, academyId }, runId, dto);
  }
}
