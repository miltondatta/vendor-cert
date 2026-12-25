import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CreateQuestionGenerationRequestDto } from './dto/question-generation.dto';
import { QuestionGenerationService } from './question-generation.service';

/**
 * Milestone 14 §7/§13 — request AI question generation into an existing
 * question bank. The generated drafts themselves are then edited/
 * reviewed/published through the **existing** `/academies/:academyId/
 * questions/...` endpoints (Milestone 07) — this controller never
 * duplicates that workflow.
 */
@ApiTags('ai-question-generation')
@Controller('academies/:academyId/ai/question-generation')
@RequirePermission('ai.use')
export class QuestionGenerationController {
  constructor(private readonly generation: QuestionGenerationService) {}

  @Get()
  @ApiOperation({ summary: "List this Academy's question generation requests." })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.generation.list({ actorUserId: actor.id, academyId });
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Request AI generation of draft questions into an existing bank.' })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateQuestionGenerationRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.generation.create({ actorUserId: actor.id, academyId }, dto);
  }

  @Get(':requestId')
  @ApiOperation({ summary: 'Generation request status/summary.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.generation.getByIdOrThrow({ actorUserId: actor.id, academyId }, requestId);
  }

  @Get(':requestId/generated-content')
  @ApiOperation({
    summary: 'The AI-generated drafts this request produced, with provenance (brief §7.2).',
  })
  listGenerated(
    @Param('academyId') academyId: string,
    @Param('requestId') requestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.generation.listGeneratedContent({ actorUserId: actor.id, academyId }, requestId);
  }
}
