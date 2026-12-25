import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AssignTrainingDto } from './dto/assign-training.dto';
import { EmployeeAssignmentsService } from './employee-assignments.service';
import { CorporateTrainingProgressService } from './corporate-training-progress.service';

@ApiTags('corporate-training-assignments')
@Controller('corporate/:corporateId/assignments')
export class EmployeeAssignmentsController {
  constructor(
    private readonly assignments: EmployeeAssignmentsService,
    private readonly progress: CorporateTrainingProgressService,
  ) {}

  @Get()
  @RequirePermission('corp.monitor')
  @ApiOperation({ summary: 'List training assignments.' })
  list(
    @Param('corporateId') corporateId: string,
    @Query() query: PaginationQueryDto & { employeeId?: string; campaignId?: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.assignments.list(actor.id, corporateId, query);
  }

  @Get(':assignmentId')
  @RequirePermission('corp.monitor')
  @ApiOperation({ summary: 'Assignment detail.' })
  getById(
    @Param('corporateId') corporateId: string,
    @Param('assignmentId') assignmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.assignments.getById(actor.id, corporateId, assignmentId);
  }

  @Get('employees/:employeeId/progress')
  @RequirePermission('corp.monitor')
  @ApiOperation({
    summary:
      "An employee's training progress, read live from the Academy's own enrollment/attempt/result data.",
  })
  employeeProgress(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.progress.forEmployee(actor.id, corporateId, employeeId);
  }

  @Post()
  @RequirePermission('corp.assign')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Assign training to an employee — for assignmentType "examination", enrolls the employee via the existing exam engine.',
  })
  assign(
    @Param('corporateId') corporateId: string,
    @Body() dto: AssignTrainingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.assignments.assign(actor.id, corporateId, dto);
  }

  @Post(':assignmentId/cancel')
  @RequirePermission('corp.assign')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Cancel an assignment, releasing any consumed entitlement credit.' })
  cancel(
    @Param('corporateId') corporateId: string,
    @Param('assignmentId') assignmentId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.assignments.cancel(actor.id, corporateId, assignmentId, dto.reason);
  }
}
