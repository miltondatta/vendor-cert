import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { CorporateEmployeesService, type ListEmployeesQuery } from './corporate-employees.service';
import { AddEmployeeDto } from './dto/add-employee.dto';
import { InviteEmployeeDto } from './dto/invite-employee.dto';
import { TransferDepartmentDto, UpdateEmployeeDto } from './dto/update-employee.dto';

@ApiTags('corporate-employees')
@Controller('corporate/:corporateId/employees')
export class CorporateEmployeesController {
  constructor(private readonly employees: CorporateEmployeesService) {}

  @Get()
  @RequirePermission('corp.emp.view')
  @ApiOperation({ summary: 'List employees.' })
  list(
    @Param('corporateId') corporateId: string,
    @Query() query: ListEmployeesQuery,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.list(actor.id, corporateId, query);
  }

  @Get(':employeeId')
  @RequirePermission('corp.emp.view')
  @ApiOperation({ summary: 'Employee detail, with current roles.' })
  getById(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.getById(actor.id, corporateId, employeeId);
  }

  @Get(':employeeId/history')
  @RequirePermission('corp.emp.view')
  @ApiOperation({ summary: 'Audit history for this employee.' })
  history(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.history(actor.id, corporateId, employeeId);
  }

  @Post()
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Add an existing global user as an employee — never creates a new identity.',
  })
  add(
    @Param('corporateId') corporateId: string,
    @Body() dto: AddEmployeeDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.add(actor.id, corporateId, dto);
  }

  @Post('invite')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Invite a new user by email as an employee.' })
  invite(
    @Param('corporateId') corporateId: string,
    @Body() dto: InviteEmployeeDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.invite(actor.id, corporateId, dto);
  }

  @Patch(':employeeId')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update employee fields (title/employeeCode/reportsTo).' })
  update(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @Body() dto: UpdateEmployeeDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.update(actor.id, corporateId, employeeId, dto);
  }

  @Patch(':employeeId/department')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Transfer an employee to a different department.' })
  transferDepartment(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @Body() dto: TransferDepartmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.transferDepartment(actor.id, corporateId, employeeId, dto);
  }

  @Post(':employeeId/activate')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'invited/inactive/suspended → active.' })
  activate(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.setStatus(actor.id, corporateId, employeeId, 'activate', dto.reason);
  }

  @Post(':employeeId/suspend')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → suspended.' })
  suspend(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.setStatus(actor.id, corporateId, employeeId, 'suspend', dto.reason);
  }

  @Post(':employeeId/terminate')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Terminate employment (does not delete the global user) and revoke active roles.',
  })
  terminate(
    @Param('corporateId') corporateId: string,
    @Param('employeeId') employeeId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.employees.setStatus(actor.id, corporateId, employeeId, 'terminate', dto.reason);
  }
}
