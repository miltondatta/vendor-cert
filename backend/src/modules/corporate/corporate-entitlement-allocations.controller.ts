import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CorporateEntitlementAllocationService } from './corporate-entitlement-allocation.service';

class RevokeEntitlementDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

/** Brief §10. Pools are created only by `OrderFulfillmentService` on a corporate purchase — no direct admin-facing "grant credits" endpoint here. */
@ApiTags('corporate-entitlement-allocations')
@Controller('corporate/:corporateId/entitlement-allocations')
@RequirePermission('corp.assign')
export class CorporateEntitlementAllocationsController {
  constructor(private readonly allocations: CorporateEntitlementAllocationService) {}

  @Get()
  @ApiOperation({
    summary:
      'List entitlement allocations (purchased exam-credit pools) with their available balance.',
  })
  list(
    @Param('corporateId') corporateId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.list(actor.id, corporateId, query);
  }

  @Get(':allocationId')
  @ApiOperation({ summary: 'Allocation detail with available balance.' })
  getById(
    @Param('corporateId') corporateId: string,
    @Param('allocationId') allocationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.getById(actor.id, corporateId, allocationId);
  }

  @Get(':allocationId/history')
  @ApiOperation({ summary: 'Consume/release/revoke ledger for this allocation.' })
  history(
    @Param('corporateId') corporateId: string,
    @Param('allocationId') allocationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.history(actor.id, corporateId, allocationId);
  }

  @Post(':allocationId/revoke')
  @RequirePermission('corp.fin.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Revoke unused credits from this allocation.' })
  revoke(
    @Param('corporateId') corporateId: string,
    @Param('allocationId') allocationId: string,
    @Body() dto: RevokeEntitlementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.allocations.revoke(actor.id, corporateId, allocationId, dto.amount, dto.note);
  }
}
