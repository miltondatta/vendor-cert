import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { MembershipService } from './membership.service';

/**
 * Brief §10: "Academy staff/team management" — deliberately not a second
 * identity model or a separate staff table: "staff" is just the
 * already-implemented `AcademyMember` list, read-only here, scoped to
 * `active` memberships (an inactive/removed membership is not current
 * staff). Add/remove/deactivate staff all go through
 * `/academies/:academyId/members` — not duplicated here.
 */
@ApiTags('academy-staff')
@Controller('academies/:academyId/staff')
export class StaffController {
  constructor(private readonly membership: MembershipService) {}

  @Get()
  @RequirePermission('team.view')
  @ApiOperation({ summary: 'List current academy staff (active members).' })
  list(
    @Param('academyId') academyId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.list(actor.id, academyId, { ...query, status: 'active' });
  }

  @Get(':userId')
  @RequirePermission('team.view')
  @ApiOperation({ summary: 'View one staff member.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.getById(actor.id, academyId, userId);
  }
}
