import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  type Type,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import type { Tenant } from '../../common/security/keycloak-target';
import {
  AddMemberByEmailDto,
  ChangeRoleDto,
  InvitePersonDto,
  ListInvitationsQueryDto,
  ListMembersQueryDto,
  MemberLookupDto,
  OptionalReasonDto,
  ReasonDto,
  StartTransferDto,
} from './dto/organization-members.dto';
import { OrganizationMembersService } from './organization-members.service';
import { OwnershipTransfersService } from './ownership-transfers.service';

interface Surface {
  path: string;
  param: 'academyId' | 'corporateId';
  view: string;
  manage: string;
}

/**
 * One set of routes, declared for each kind of organization. The id comes
 * from the path, where TenantGuard has already checked that the caller is
 * an active member; it is never taken from a body or query.
 */
function teamController({ path, param, view, manage }: Surface): Type<object> {
  @ApiTags('organization-members')
  @Controller(path)
  class TeamController {
    constructor(
      readonly members: OrganizationMembersService,
      readonly transfers: OwnershipTransfersService,
    ) {}

    @Get('members')
    @RequirePermission(view)
    @ApiOperation({ summary: 'Members, with their roles, status and provisioning state.' })
    list(
      @Param(param) id: string,
      @Query() query: ListMembersQueryDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.list(actor.id, tenant(id), query);
    }

    @Get('roles')
    @RequirePermission(view)
    @ApiOperation({ summary: 'The fixed role catalogue and which roles the caller may give.' })
    roles(@Param(param) id: string, @CurrentUser() actor: AuthenticatedUser) {
      return this.members.roles(actor.id, tenant(id));
    }

    @Post('members/lookup')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Whether the person with this exact address can be added.' })
    lookup(
      @Param(param) id: string,
      @Body() dto: MemberLookupDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.lookup(actor.id, tenant(id), dto.email);
    }

    @Post('members')
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Add someone who has a VCS account. They join once they accept.' })
    add(
      @Param(param) id: string,
      @Body() dto: AddMemberByEmailDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.addExisting(actor.id, tenant(id), dto);
    }

    @Get('members/:userId')
    @RequirePermission(view)
    @ApiOperation({ summary: 'One member.' })
    get(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.get(actor.id, tenant(id), userId);
    }

    @Get('members/:userId/history')
    @RequirePermission(manage)
    @ApiOperation({ summary: 'Changes made to one person in this organization.' })
    history(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Query() query: PaginationQueryDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.history(actor.id, tenant(id), userId, query);
    }

    @Patch('members/:userId/role')
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Give a member another role.' })
    changeRole(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Body() dto: ChangeRoleDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.changeRole(actor.id, tenant(id), userId, dto.roleId, dto.reason);
    }

    @Post('members/:userId/suspend')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Suspend a membership. The account itself is untouched.' })
    suspend(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Body() dto: ReasonDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.setStatus(actor.id, tenant(id), userId, 'suspend', dto.reason);
    }

    @Post('members/:userId/deactivate')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Deactivate a membership. The account itself is untouched.' })
    deactivate(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Body() dto: ReasonDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.setStatus(actor.id, tenant(id), userId, 'deactivate', dto.reason);
    }

    @Post('members/:userId/reactivate')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Restore a suspended or deactivated membership with its role.' })
    reactivate(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Body() dto: OptionalReasonDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.setStatus(actor.id, tenant(id), userId, 'reactivate', dto.reason);
    }

    @Post('members/:userId/remove')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'End a membership and its role. Never deletes the account.' })
    remove(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Body() dto: ReasonDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.remove(actor.id, tenant(id), userId, dto.reason);
    }

    @Post('members/:userId/provisioning/retry')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Try again now to bring the person’s access into line.' })
    retry(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.retryProvisioning(actor.id, tenant(id), userId);
    }

    @Get('invitations')
    @RequirePermission(manage)
    @ApiOperation({ summary: 'Invitations: pending, accepted, expired and revoked.' })
    invitations(
      @Param(param) id: string,
      @Query() query: ListInvitationsQueryDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.invitations(actor.id, tenant(id), query);
    }

    @Post('invitations')
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Invite a person by email address.' })
    invite(
      @Param(param) id: string,
      @Body() dto: InvitePersonDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.invitePerson(actor.id, tenant(id), dto);
    }

    @Post('invitations/:userId/resend')
    @HttpCode(200)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Send a new link. The previous one stops working.' })
    resend(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.members.resendInvitation(actor.id, tenant(id), userId);
    }

    @Post('invitations/:userId/revoke')
    @HttpCode(204)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Withdraw an invitation that has not been accepted.' })
    revoke(
      @Param(param) id: string,
      @Param('userId') userId: string,
      @Body() dto: OptionalReasonDto,
      @CurrentUser() actor: AuthenticatedUser,
    ): Promise<void> {
      return this.members.revokeInvitation(actor.id, tenant(id), userId, dto.reason);
    }

    @Get('ownership/transfer')
    @RequirePermission(manage)
    @ApiOperation({ summary: 'The transfer waiting for an answer, or null.' })
    currentTransfer(@Param(param) id: string) {
      return this.transfers.current(tenant(id));
    }

    @Post('ownership/transfer')
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({
      summary: 'Ask a member to become Owner. Current Owner only; changes nothing yet.',
    })
    startTransfer(
      @Param(param) id: string,
      @Body() dto: StartTransferDto,
      @CurrentUser() actor: AuthenticatedUser,
    ) {
      return this.transfers.start(actor.id, tenant(id), dto.newOwnerUserId, dto.reason);
    }

    @Delete('ownership/transfer/:transferId')
    @HttpCode(204)
    @RequirePermission(manage)
    @SensitiveWrite()
    @ApiOperation({ summary: 'Withdraw the request. Current Owner only.' })
    cancelTransfer(
      @Param(param) id: string,
      @Param('transferId') transferId: string,
      @CurrentUser() actor: AuthenticatedUser,
    ): Promise<void> {
      return this.transfers.cancel(actor.id, tenant(id), transferId);
    }
  }

  const tenant = (id: string): Tenant => ({ [param]: id });
  return TeamController;
}

@Controller('academies/:academyId/team')
export class AcademyTeamController extends teamController({
  path: 'academies/:academyId/team',
  param: 'academyId',
  view: 'team.view',
  manage: 'team.manage',
}) {}

@Controller('corporate/:corporateId/team')
export class CorporateTeamController extends teamController({
  path: 'corporate/:corporateId/team',
  param: 'corporateId',
  view: 'corp.emp.view',
  manage: 'corp.emp.manage',
}) {}
