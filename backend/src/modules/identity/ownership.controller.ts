import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto';
import { RoleAssignmentService } from './role-assignment.service';

/**
 * Hands ownership to another member. The permission on these routes is
 * held by more than Owners; that the caller *is* the current Owner is
 * checked in RoleAssignmentService.transferOwnership.
 */
@ApiTags('ownership')
@Controller()
export class OwnershipController {
  constructor(private readonly roleAssignment: RoleAssignmentService) {}

  @Post('academies/:academyId/ownership/transfer')
  @HttpCode(204)
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Transfer Academy ownership. Current Owner only.' })
  transferAcademy(
    @Param('academyId') academyId: string,
    @Body() dto: TransferOwnershipDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.roleAssignment.transferOwnership(actor.id, dto.newOwnerUserId, { academyId });
  }

  @Post('corporate/:corporateId/ownership/transfer')
  @HttpCode(204)
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Transfer Corporate ownership. Current Owner only.' })
  transferCorporate(
    @Param('corporateId') corporateId: string,
    @Body() dto: TransferOwnershipDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.roleAssignment.transferOwnership(actor.id, dto.newOwnerUserId, { corporateId });
  }
}
