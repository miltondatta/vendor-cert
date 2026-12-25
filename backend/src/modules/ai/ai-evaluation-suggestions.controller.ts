import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AiEvaluationSuggestionsService } from './ai-evaluation-suggestions.service';
import {
  CreateEvaluationSuggestionDto,
  DecideEvaluationSuggestionDto,
} from './dto/evaluation-suggestion.dto';

/**
 * Milestone 14 §9/§13 — AI-assisted subjective evaluation suggestions.
 * `ai.use` gates every route here (including the decide action) rather
 * than `ai.review`, matching brief §9.4's own framing: this is advisory
 * input to the *same* human evaluator role Milestone 10's `result.evaluate`
 * already covers, not a separate approval tier — `ManualEvaluationService`
 * (invoked only on accept/modify) enforces its own authorization already.
 */
@ApiTags('ai-evaluation-suggestions')
@Controller('academies/:academyId/ai/evaluation-suggestions')
@RequirePermission('ai.use')
export class AiEvaluationSuggestionsController {
  constructor(private readonly suggestions: AiEvaluationSuggestionsService) {}

  @Get()
  @ApiOperation({ summary: "List this Academy's AI evaluation suggestions." })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.suggestions.list({ actorUserId: actor.id, academyId });
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Request an AI-assisted suggestion for a manually-reviewed result question.',
  })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateEvaluationSuggestionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.suggestions.create({ actorUserId: actor.id, academyId }, dto);
  }

  @Get(':suggestionId')
  @ApiOperation({
    summary: 'Suggestion detail (criterion-level suggestions, overall score, feedback draft).',
  })
  getById(
    @Param('academyId') academyId: string,
    @Param('suggestionId') suggestionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.suggestions.getByIdOrThrow({ actorUserId: actor.id, academyId }, suggestionId);
  }

  @Post(':suggestionId/decide')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Accept, modify or reject the suggestion. Accept/modify commit final marks through the existing Milestone 10 evaluation service.',
  })
  decide(
    @Param('academyId') academyId: string,
    @Param('suggestionId') suggestionId: string,
    @Body() dto: DecideEvaluationSuggestionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.suggestions.decide({ actorUserId: actor.id, academyId }, suggestionId, dto);
  }
}
