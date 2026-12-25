import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { AcademyRolesCatalogueService } from './academy-roles-catalogue.service';

@ApiTags('academy-roles')
@Controller('academies/:academyId/roles')
export class AcademyRolesCatalogueController {
  constructor(private readonly roles: AcademyRolesCatalogueService) {}

  @Get()
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'List the academy-scope role catalogue available in this academy.' })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.roles.list(actor.id, academyId);
  }

  @Get(':roleId/permissions')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'List the permissions granted by one academy role.' })
  permissions(
    @Param('academyId') academyId: string,
    @Param('roleId') roleId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roles.permissions(actor.id, academyId, roleId);
  }
}
