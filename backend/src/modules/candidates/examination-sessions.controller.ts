import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CreateSessionDto } from './dto/create-session.dto';
import { NavigationDto } from './dto/navigation.dto';
import { ExaminationSessionsService } from './examination-sessions.service';

/** Brief §11/§12/§14/§15/§16/§18 — flat routes; see `EligibilityController`'s doc comment. */
@ApiTags('candidate-sessions')
@Controller()
@CandidateScope()
@RequirePermission('exam.attempt')
export class ExaminationSessionsController {
  constructor(private readonly sessions: ExaminationSessionsService) {}

  @Post('examinations/:examinationId/sessions')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create (start) an examination session.' })
  create(
    @Param('examinationId') examinationId: string,
    @Body() dto: CreateSessionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sessions.create(actor.id, examinationId, dto);
  }

  @Get('sessions/:sessionId')
  @ApiOperation({ summary: "View one of the caller's own sessions." })
  getById(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.sessions.getById(actor.id, sessionId);
  }

  @Get('sessions/:sessionId/delivery')
  @ApiOperation({ summary: 'Retrieve the content to render for this session (answer-key free).' })
  delivery(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.sessions.delivery(actor.id, sessionId);
  }

  @Post('sessions/:sessionId/resume')
  @ApiOperation({ summary: 'Resume an interrupted/paused session — never resets the timer.' })
  resume(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.sessions.resume(actor.id, sessionId);
  }

  @Post('sessions/:sessionId/submit')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Submit this session — idempotent.' })
  submit(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.sessions.submit(actor.id, sessionId);
  }

  @Get('sessions/:sessionId/time-remaining')
  @ApiOperation({ summary: 'Server-authoritative remaining time for this session.' })
  timeRemaining(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.sessions.timeRemaining(actor.id, sessionId);
  }

  @Post('sessions/:sessionId/navigation')
  @ApiOperation({ summary: "Record the caller's current navigation position." })
  navigate(
    @Param('sessionId') sessionId: string,
    @Body() dto: NavigationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sessions.navigate(actor.id, sessionId, dto);
  }

  @Get('candidates/me/attempts')
  @ApiOperation({ summary: "List the caller's own examination attempts/sessions." })
  myAttempts(
    @Query() query: PaginationQueryDto & { examinationId?: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sessions.myAttempts(actor.id, query);
  }
}
