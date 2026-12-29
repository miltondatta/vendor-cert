import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PermissionsService } from '../../auth/permissions.service';
import type { RequestWithUser } from '../../auth/request-with-user';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { OwnershipTransfersService } from './ownership-transfers.service';

export interface MyOrganization {
  type: 'academy' | 'corporate';
  id: string;
  name: string;
  roles: string[];
}

/** The caller's own side: which organizations they work in, and ownership offered to them. */
@ApiTags('me')
@Controller('me')
export class MyOrganizationsController {
  constructor(
    private readonly permissions: PermissionsService,
    private readonly transfers: OwnershipTransfersService,
    private readonly admin: AdminPrismaService,
  ) {}

  /** Only organizations the guards would let the caller into; the names are read for those alone. */
  @Get('organizations')
  @ApiOperation({ summary: 'Organizations the caller can work in, with name and roles.' })
  async organizations(@Req() request: RequestWithUser): Promise<MyOrganization[]> {
    const { academies, corporates } = await this.permissions.getUserContexts(
      request.user.id,
      request.authorization,
    );
    const academyNames = await this.admin.academy.findMany({
      where: { id: { in: academies.map(({ academyId }) => academyId) } },
      select: { id: true, name: true },
    });
    const corporateNames = await this.admin.corporateAccount.findMany({
      where: { id: { in: corporates.map(({ corporateId }) => corporateId) } },
      select: { id: true, legalName: true },
    });
    return [
      ...academyNames.map(({ id, name }) => ({
        type: 'academy' as const,
        id,
        name,
        roles: academies.find(({ academyId }) => academyId === id)?.roleNames ?? [],
      })),
      ...corporateNames.map(({ id, legalName }) => ({
        type: 'corporate' as const,
        id,
        name: legalName,
        roles: corporates.find(({ corporateId }) => corporateId === id)?.roleNames ?? [],
      })),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }

  @Get('ownership-transfers')
  @ApiOperation({ summary: 'Requests for the caller to become Owner.' })
  ownershipTransfers(@CurrentUser() user: AuthenticatedUser) {
    return this.transfers.listOwn(user.id);
  }

  @Post('ownership-transfers/:transferId/accept')
  @HttpCode(204)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Become Owner. All or nothing; can be repeated after a failure.' })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('transferId') transferId: string,
  ): Promise<void> {
    return this.transfers.accept(user.id, transferId);
  }

  @Post('ownership-transfers/:transferId/reject')
  @HttpCode(204)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Decline to become Owner.' })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('transferId') transferId: string,
  ): Promise<void> {
    return this.transfers.reject(user.id, transferId);
  }
}
