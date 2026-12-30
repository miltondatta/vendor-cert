import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AllocateQuestionDto } from './dto/allocate-question.dto';
import { AllocateQuestionsDto, AvailableQuestionsQueryDto } from './dto/question-choice.dto';
import { UpdateAllocationDto } from './dto/update-allocation.dto';
import { ExaminationAllocationsService } from './examination-allocations.service';
import { ExaminationBlueprintsService } from './examination-blueprints.service';

/**
 * Milestone 08 §11/§18 — "question allocation", one endpoint for both
 * manual pins and rule-based draw rules (`AllocateQuestionDto`'s
 * discriminated `selectionMethod` — `MILESTONE_08_REPORT.md §1`); no
 * separate `/pools` resource exists, since brief §18's own route list
 * never names one.
 */
@ApiTags('examination-allocations')
@Controller('academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions')
export class ExaminationAllocationsController {
  constructor(
    private readonly allocations: ExaminationAllocationsService,
    private readonly blueprints: ExaminationBlueprintsService,
  ) {}

  @Get()
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'List manual allocations and rule-based pools for this blueprint.' })
  list(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.list(actor.id, academyId, examinationId, blueprintId);
  }

  @Get('available')
  @RequirePermission('exam.manage')
  @ApiOperation({
    summary: 'Published questions of this Academy, and shared ones, that can still be added.',
  })
  available(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Query() query: AvailableQuestionsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.available(actor.id, academyId, examinationId, blueprintId, query);
  }

  @Get('sources')
  @RequirePermission('exam.manage')
  @ApiOperation({ summary: 'The question banks and domains to choose questions from.' })
  sources(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.sources(actor.id, academyId, examinationId, blueprintId);
  }

  @Post('bulk')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add several chosen questions to a section; all or none.' })
  createMany(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() dto: AllocateQuestionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.createMany(actor.id, academyId, examinationId, blueprintId, dto);
  }

  @Post()
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Allocate a question (selectionMethod: manual) or a draw rule (rule_based).',
  })
  create(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() dto: AllocateQuestionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.create(actor.id, academyId, examinationId, blueprintId, dto);
  }

  @Post('validate')
  @RequirePermission('examination.view')
  @ApiOperation({
    summary:
      'Alias of the blueprint-level validate — brief §18 lists both; same computation, same result.',
  })
  validate(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.validate(actor.id, academyId, examinationId, blueprintId);
  }

  @Patch(':allocationId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: "Edit an allocation's or a pool's own mutable fields." })
  update(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('allocationId') allocationId: string,
    @Body() dto: UpdateAllocationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.update(
      actor.id,
      academyId,
      examinationId,
      blueprintId,
      allocationId,
      dto,
    );
  }

  @Delete(':allocationId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Remove an allocation or pool.' })
  remove(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('allocationId') allocationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.remove(actor.id, academyId, examinationId, blueprintId, allocationId);
  }
}
