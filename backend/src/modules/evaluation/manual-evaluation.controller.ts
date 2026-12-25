import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CreateCriterionDto, UpdateCriterionDto } from './dto/evaluation-criterion.dto';
import { SubmitCriterionMarksDto } from './dto/submit-criterion-marks.dto';
import { ManualEvaluationService } from './manual-evaluation.service';

/** Brief §4.3 — rubric authoring (`result.evaluate`) and marks entry, Academy-scoped. */
@ApiTags('manual-evaluation')
@Controller('academies/:academyId')
export class ManualEvaluationController {
  constructor(private readonly service: ManualEvaluationService) {}

  @Get('question-versions/:questionVersionId/criteria')
  @RequirePermission('result.evaluate')
  @ApiOperation({ summary: 'List the evaluation rubric for a subjective question version.' })
  listCriteria(
    @Param('academyId') academyId: string,
    @Param('questionVersionId') questionVersionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.listCriteria(actor.id, academyId, questionVersionId);
  }

  @Post('question-versions/:questionVersionId/criteria')
  @RequirePermission('result.evaluate')
  @SensitiveWrite()
  @ApiOperation({ summary: "Add a criterion to a question version's evaluation rubric." })
  createCriterion(
    @Param('academyId') academyId: string,
    @Param('questionVersionId') questionVersionId: string,
    @Body() dto: CreateCriterionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.createCriterion(actor.id, academyId, questionVersionId, dto);
  }

  @Patch('criteria/:criterionId')
  @RequirePermission('result.evaluate')
  @ApiOperation({ summary: 'Update a rubric criterion.' })
  updateCriterion(
    @Param('academyId') academyId: string,
    @Param('criterionId') criterionId: string,
    @Body() dto: UpdateCriterionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.updateCriterion(actor.id, academyId, criterionId, dto);
  }

  @Delete('criteria/:criterionId')
  @RequirePermission('result.evaluate')
  @ApiOperation({ summary: 'Remove a rubric criterion.' })
  deleteCriterion(
    @Param('academyId') academyId: string,
    @Param('criterionId') criterionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.deleteCriterion(actor.id, academyId, criterionId);
  }

  @Post('result-questions/:resultQuestionId/marks')
  @RequirePermission('result.evaluate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Submit criterion-level marks for one subjective result question.' })
  submitMarks(
    @Param('academyId') academyId: string,
    @Param('resultQuestionId') resultQuestionId: string,
    @Body() dto: SubmitCriterionMarksDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.submitMarks(actor.id, academyId, resultQuestionId, dto);
  }
}
