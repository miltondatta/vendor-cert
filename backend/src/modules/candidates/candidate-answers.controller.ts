import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CandidateAnswersService } from './candidate-answers.service';
import { SaveAnswerDto } from './dto/save-answer.dto';

/** Brief §13/§18 — autosave-friendly: `PUT` is the one idempotent save/update verb. */
@ApiTags('candidate-answers')
@Controller('sessions/:sessionId/answers')
@CandidateScope()
@RequirePermission('exam.attempt')
export class CandidateAnswersController {
  constructor(private readonly answers: CandidateAnswersService) {}

  @Get()
  @ApiOperation({ summary: 'List all saved answers for this session.' })
  list(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.answers.list(actor.id, sessionId);
  }

  @Put(':questionVersionId')
  @ApiOperation({
    summary: 'Save or update the answer for one question (idempotent, autosave-safe).',
  })
  save(
    @Param('sessionId') sessionId: string,
    @Param('questionVersionId') questionVersionId: string,
    @Body() dto: SaveAnswerDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.answers.save(actor.id, sessionId, questionVersionId, dto);
  }

  @Delete(':questionVersionId')
  @ApiOperation({ summary: 'Clear a saved answer, while the session is still live.' })
  clear(
    @Param('sessionId') sessionId: string,
    @Param('questionVersionId') questionVersionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.answers.clear(actor.id, sessionId, questionVersionId);
  }
}
