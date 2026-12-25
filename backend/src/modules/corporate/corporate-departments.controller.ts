import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CorporateDepartmentsService } from './corporate-departments.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';

@ApiTags('corporate-departments')
@Controller('corporate/:corporateId/departments')
export class CorporateDepartmentsController {
  constructor(private readonly departments: CorporateDepartmentsService) {}

  @Get()
  @RequirePermission('corp.emp.view')
  @ApiOperation({ summary: 'List departments.' })
  list(
    @Param('corporateId') corporateId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.list(actor.id, corporateId, query);
  }

  @Get(':departmentId')
  @RequirePermission('corp.emp.view')
  @ApiOperation({ summary: 'Department detail.' })
  getById(
    @Param('corporateId') corporateId: string,
    @Param('departmentId') departmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.getById(actor.id, corporateId, departmentId);
  }

  @Post()
  @RequirePermission('corp.dept.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a department.' })
  create(
    @Param('corporateId') corporateId: string,
    @Body() dto: CreateDepartmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.create(actor.id, corporateId, dto);
  }

  @Patch(':departmentId')
  @RequirePermission('corp.dept.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update a department (name/description/parent/manager).' })
  update(
    @Param('corporateId') corporateId: string,
    @Param('departmentId') departmentId: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.update(actor.id, corporateId, departmentId, dto);
  }

  @Delete(':departmentId')
  @RequirePermission('corp.dept.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Deactivate a department (must have no active employees).' })
  deactivate(
    @Param('corporateId') corporateId: string,
    @Param('departmentId') departmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.deactivate(actor.id, corporateId, departmentId);
  }
}
