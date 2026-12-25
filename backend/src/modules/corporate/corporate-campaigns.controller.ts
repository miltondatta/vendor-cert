import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CorporateCampaignsService } from './corporate-campaigns.service';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { UpdateCampaignDto } from './dto/update-campaign.dto';

@ApiTags('corporate-campaigns')
@Controller('corporate/:corporateId/campaigns')
@RequirePermission('corp.campaign')
export class CorporateCampaignsController {
  constructor(private readonly campaigns: CorporateCampaignsService) {}

  @Get()
  @ApiOperation({ summary: 'List training campaigns.' })
  list(
    @Param('corporateId') corporateId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.list(actor.id, corporateId, query);
  }

  @Get(':campaignId')
  @ApiOperation({ summary: 'Campaign detail with target departments/employees.' })
  getById(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.getById(actor.id, corporateId, campaignId);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a training campaign.' })
  create(
    @Param('corporateId') corporateId: string,
    @Body() dto: CreateCampaignDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.create(actor.id, corporateId, dto);
  }

  @Patch(':campaignId')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update a campaign (fields and/or status).' })
  update(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @Body() dto: UpdateCampaignDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.update(actor.id, corporateId, campaignId, dto);
  }

  @Post(':campaignId/departments/:departmentId')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Target a department.' })
  addDepartment(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @Param('departmentId') departmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.addDepartment(actor.id, corporateId, campaignId, departmentId);
  }

  @Post(':campaignId/employees/:employeeId')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add an employee to the campaign.' })
  addEmployee(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @Param('employeeId') employeeId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.addEmployee(actor.id, corporateId, campaignId, employeeId);
  }

  @Delete(':campaignId/employees/:employeeId')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Remove an employee from the campaign.' })
  removeEmployee(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @Param('employeeId') employeeId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.removeEmployee(actor.id, corporateId, campaignId, employeeId);
  }

  @Post(':campaignId/cancel')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Cancel a campaign.' })
  cancel(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.campaigns.cancel(actor.id, corporateId, campaignId, dto.reason);
  }
}
